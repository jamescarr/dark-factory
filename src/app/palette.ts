/**
 * The parts shelf: every part row on offer, grouped by role, as a list of one line per part: its
 * icon, its kind in full and, at the right, its rent in dollars under one head that names the unit
 * for the column. It reads the rows and nothing else, so a row added to the catalog shows up with
 * no change here. A group folds. A filter box narrows the list as the player types, and `/` takes
 * the focus to it; while it holds text every group with a match is open and cannot be folded. A
 * part the company has not unlocked is a dashed outline that reads `locked` in place of its rent and
 * cannot be picked up; once unlocked it reads `new` until it is first picked up. What a part says,
 * what a sensor reveals, its rent with its unit and what unlocks it are the entry's description
 * and its title. A button picks its part up: a click or Enter holds it for the board to place, and
 * a mouse drag off the button carries it to the board in one gesture. With the keyboard the entries
 * are one stop in the Tab order: the arrow keys, Home and End move between them (Up from the first
 * goes back to the filter), and Enter in the filter picks up the first part it keeps that is unlocked.
 */
import type { PartRow, Role } from '../engine/part';
import type { Grip } from './board';
import { sentence } from './format';
import { iconSvg } from './icon-draw';
import { iconFor } from './icons';
import { described, matches, rentCell, standing, unlockClause, type Standing } from './shelf';
import { stripeSvg } from './stripe';

/** Screen pixels a pressed mouse may move and still be a click on the button. */
const DRAG_SLOP = 4;

/** An entry's icon, in pixels across. */
const ICON_SIZE = 16;

/** The stripe of a role beside its heading, in pixels tall. */
const HEADING_STRIPE = 12;

/** Every role's heading. Typed by role, so a new role cannot ship without one; the order is the order shown. */
const ROLES: Record<Role, string> = {
  source: 'Sources',
  worker: 'Workers',
  gate: 'Gates',
  sensor: 'Sensors',
  controller: 'Controllers',
};

/** What the shelf asks of the page. */
export interface ShelfHost {
  /** True when a part of this kind may be placed now. */
  unlocked(kind: string): boolean;
  /** True when the run is open: every part is on the shelf from the start, so none is new. */
  open(): boolean;
  pickUp(kind: string, grip: Grip): void;
  say(text: string): void;
}

interface Entry {
  readonly row: PartRow;
  readonly item: HTMLLIElement;
  readonly button: HTMLButtonElement;
  readonly mark: HTMLElement;
  readonly rent: HTMLElement;
  standing: Standing;
}

interface Group {
  readonly role: Role;
  readonly section: HTMLDetailsElement;
  readonly entries: Entry[];
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export class Palette {
  private readonly filter = element('input', 'filter');
  private readonly count = element('p', 'count');
  /** The head of the rent column: it carries the unit once, so an entry's number is dollars alone. */
  private readonly head = element('p', 'head', 'rent a month');
  private readonly groups: Group[] = [];
  /** The roles the player folded; a filter opens every group it keeps, and the folds come back when it is cleared. */
  private readonly folded = new Set<Role>();
  private readonly taken: Set<string>;
  /** A drag that ends back on its button still ends in a click on it: that click is not a pick up. */
  private dragged = false;
  /** The entry button that is the shelf's one stop in the Tab order: the one last focused while it is shown, else the first shown. */
  private active: HTMLButtonElement | null = null;
  private shown = '';

  /** `rows` are the parts on offer; a scripted row is for headless layouts and is never listed. `taken` are the kinds already picked up. */
  constructor(
    private readonly root: HTMLElement,
    rows: Iterable<PartRow>,
    private readonly host: ShelfHost,
    taken: Iterable<string>,
  ) {
    this.taken = new Set(taken);
    const offered = [...rows].filter(row => !row.scripted);
    root.replaceChildren();
    root.hidden = offered.length === 0;
    if (offered.length === 0) return;
    this.filter.type = 'search';
    this.filter.placeholder = 'Filter';
    this.filter.autocomplete = 'off';
    this.filter.setAttribute('aria-label', 'Filter parts');
    this.filter.setAttribute('aria-keyshortcuts', '/');
    this.filter.addEventListener('input', () => this.render());
    this.filter.addEventListener('keydown', e => {
      if (e.key === 'Enter' && this.query() !== '') {
        e.preventDefault();
        const first = this.groups.flatMap(group => group.entries).find(entry => !entry.item.hidden && entry.standing !== 'locked');
        if (first) this.choose(first, 'key');
        else this.host.say('No part that matches can be picked up.');
        return;
      }
      if (e.key === 'ArrowDown' && !e.shiftKey) {
        e.preventDefault();
        this.buttons()[0]?.focus();
        return;
      }
      if (e.key !== 'Escape' || this.filter.value === '') return;
      // The first Escape clears the filter; one more goes on to close a drawer.
      e.preventDefault();
      e.stopPropagation();
      this.filter.value = '';
      this.render();
    });
    this.count.setAttribute('role', 'status');
    this.count.hidden = true;
    // A screen reader hears the unit on every entry, in its description; the head is for the eye.
    this.head.setAttribute('aria-hidden', 'true');
    root.append(element('h2', undefined, 'Parts'), this.filter, this.count, this.head);
    for (const [role, label] of Object.entries(ROLES) as [Role, string][]) {
      const rowsOf = offered.filter(row => row.role === role);
      if (rowsOf.length === 0) continue;
      const section = element('details');
      const summary = element('summary');
      const heading = element('h3');
      const list = element('ul');
      heading.append(stripeSvg(role, HEADING_STRIPE), label);
      summary.append(heading);
      section.append(summary, list);
      section.open = true;
      // While the filter holds text every group with a match stays open, so no match hides in a fold.
      summary.addEventListener('click', e => {
        if (this.query() !== '') e.preventDefault();
      });
      section.addEventListener('toggle', () => {
        if (this.query() !== '') return;
        if (section.open) this.folded.delete(role);
        else this.folded.add(role);
      });
      section.addEventListener('toggle', () => this.roving());
      const group: Group = { role, section, entries: rowsOf.map(row => this.entry(row)) };
      for (const entry of group.entries) list.append(entry.item);
      this.groups.push(group);
      root.append(section);
    }
    this.render();
  }

  /** Takes the focus to the filter box, with what is typed there selected. */
  focusFilter(): void {
    this.filter.focus();
    this.filter.select();
  }

  /** Draws again when what is unlocked, what is new or what is typed changed. */
  render(): void {
    const query = this.query();
    const open = this.host.open();
    const parts = this.groups.flatMap(group => group.entries);
    const states = parts.map(entry => standing(entry.row, this.host.unlocked(entry.row.kind), open, this.taken.has(entry.row.kind)));
    const stamp = `${query}|${states.join()}`;
    if (stamp === this.shown) return;
    this.shown = stamp;
    parts.forEach((entry, i) => this.paint(entry, states[i]!));
    let found = 0;
    for (const group of this.groups) {
      let here = 0;
      for (const entry of group.entries) {
        const kept = matches(entry.row, query);
        entry.item.hidden = !kept;
        if (kept) here += 1;
      }
      group.section.hidden = here === 0;
      group.section.open = query !== '' || !this.folded.has(group.role);
      found += here;
    }
    this.roving();
    this.root.classList.toggle('filtering', query !== '');
    this.head.hidden = found === 0;
    this.count.hidden = query === '';
    this.count.textContent = found === 0 ? 'No part matches.' : `${found} ${found === 1 ? 'part matches' : 'parts match'}.`;
  }

  private query(): string {
    return this.filter.value.trim();
  }

  /** The entry buttons a player can reach now: not filtered out and not in a folded group. */
  private buttons(): HTMLButtonElement[] {
    return this.groups.filter(group => group.section.open && !group.section.hidden).flatMap(group => group.entries.filter(entry => !entry.item.hidden).map(entry => entry.button));
  }

  /** Makes one shown entry the shelf's stop in the Tab order: the one last focused while it is shown, else the first. */
  private roving(): void {
    const shown = this.buttons();
    this.active = this.active && shown.includes(this.active) ? this.active : (shown[0] ?? null);
    for (const group of this.groups) for (const entry of group.entries) entry.button.tabIndex = entry.button === this.active ? 0 : -1;
  }

  /** The button that takes the focus when the shelf is entered by its key, or null with nothing to pick. */
  stop(): HTMLButtonElement | null {
    this.roving();
    return this.active;
  }

  private paint(entry: Entry, now: Standing): void {
    const { row, item, button, mark, rent } = entry;
    entry.standing = now;
    const locked = now === 'locked';
    item.classList.toggle('locked', locked);
    mark.hidden = now !== 'new';
    rent.textContent = rentCell(row.rent, now);
    if (locked) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
    button.setAttribute('aria-label', locked ? `${sentence(row.kind)}, locked` : now === 'new' ? `Place ${row.kind}, new` : `Place ${row.kind}`);
    // With the name from aria-label, the title is the entry's accessible description as well as its tooltip.
    button.title = described(row, locked);
  }

  private entry(row: PartRow): Entry {
    const item = element('li');
    const button = element('button');
    const mark = element('span', 'mark', 'new');
    const rent = element('span', 'rent');
    button.type = 'button';
    button.append(iconSvg(iconFor(row), ICON_SIZE), element('span', 'kind', row.kind), mark, rent);
    item.append(button);
    const entry: Entry = { row, item, button, mark, rent, standing: 'ready' };
    button.addEventListener('focus', () => {
      this.active = button;
      this.roving();
    });
    button.addEventListener('keydown', e => {
      this.dragged = false;
      if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
      const list = this.buttons();
      const at = list.indexOf(button);
      const to = e.key === 'ArrowDown' ? list[at + 1] : e.key === 'ArrowUp' ? (at === 0 ? this.filter : list[at - 1]) : e.key === 'Home' ? list[0] : e.key === 'End' ? list[list.length - 1] : undefined;
      if (!to) return;
      e.preventDefault();
      to.focus();
    });
    button.addEventListener('click', e => {
      if (this.dragged) this.dragged = false;
      else this.choose(entry, e.detail === 0 ? 'key' : 'click');
    });
    button.addEventListener('pointerdown', down => {
      this.dragged = false;
      if (down.button !== 0 || down.pointerType === 'touch' || entry.standing === 'locked') return;
      const stop = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
      };
      const move = (e: PointerEvent) => {
        if (e.pointerId !== down.pointerId || Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) <= DRAG_SLOP) return;
        stop();
        this.dragged = true;
        this.choose(entry, { drag: down.pointerId });
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
    });
    return entry;
  }

  /** A part not yet unlocked says what unlocks it and is not picked up. */
  private choose(entry: Entry, grip: Grip): void {
    const { kind, unlock } = entry.row;
    if (entry.standing === 'locked') {
      this.host.say(`${sentence(kind)}: ${unlockClause(unlock)}.`);
      return;
    }
    this.taken.add(kind);
    this.host.pickUp(kind, grip);
    this.render();
  }
}
