/**
 * The parts shelf: every part row on offer, grouped by role, as a list of one line per part: its
 * icon, its kind in full and, at the right, its rent in dollars under one head that names the unit
 * for the column. It reads the rows and nothing else, so a row added to the catalog shows up with
 * no change here. A group folds. A filter box narrows the list as the player types, and `/` takes
 * the focus to it; while it holds text every group with a match is open and cannot be folded. A
 * part the company has not unlocked is a dashed outline that reads `locked` in place of its rent,
 * is named by what unlocks it, and cannot be picked up; once unlocked it reads `new` until it is
 * first selected or picked up.
 *
 * One entry at a time is selected: a click or a tap on it, or the arrow keys, Home or End moving the
 * focus to it. The selected entry is marked in the focus color and by a bar at its left edge, and
 * its card shows at the foot of the rail, under the list, which scrolls in what is left and keeps
 * the entry in view. The card says what the part is: its icon, its kind, its role, what it says, what
 * a sensor reveals, what it takes and gives, its signal ports, the account each item it works bills,
 * its rent with its unit (and its bill for users), how many are on the board, and for a locked part
 * what unlocks it. Its lines scroll inside the card, between its heading and its buttons. Its `Place`
 * holds the part for the board and its `Close` closes the card. An entry's rent and its card's lines
 * come from one engine reading of the row, so the count changes in the frame a part is placed. A
 * click with a mouse beside the board also
 * holds the part; a tap, or a click where the rails are drawers, only selects it, and a mouse drag
 * off the entry carries the part to the board in one gesture. Enter on an entry holds it at the middle
 * of the view; on a locked entry it says what unlocks the part, holds nothing and leaves the focus on
 * the entry. Escape with no part held closes the card before it closes a drawer. With the keyboard
 * the entries, locked ones too, are one stop in the Tab order that the arrow keys, Home and End move
 * through (Up from the first goes back to the filter), and Enter in the filter picks up the unlocked
 * part it keeps whose kind is nearest what was typed (see `pickOf`).
 */
import type { PartRow, Role } from '../engine/part';
import type { ShelfReading } from '../engine/readings';
import type { Grip } from './board';
import { sentence } from './format';
import { iconSvg } from './icon-draw';
import { iconFor } from './icons';
import { cardLines, entryName, gripOf, matches, pickOf, rentCell, standing, unlockClause, type CardLines, type Press, type Standing } from './shelf';
import { stripeSvg } from './stripe';

/** Screen pixels a pressed mouse may move and still be a click on the button. */
const DRAG_SLOP = 4;

/** An entry's icon, in pixels across. */
const ICON_SIZE = 16;

/** The icon on a card, in pixels across. */
const CARD_ICON_SIZE = 24;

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
  /** What a player may know of the row before placing it: the engine's shelf reading. */
  reading(row: PartRow): ShelfReading;
  /** True when a part of this kind may be placed now. */
  unlocked(kind: string): boolean;
  /** True when the run is open: every part is on the shelf from the start, so none is new. */
  open(): boolean;
  /** True when the rails are drawers over the board. */
  drawers(): boolean;
  /** True while a part is held over the board. */
  held(): boolean;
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

/** The card of the selected part, at the foot of the rail. */
class Card {
  readonly root = element('section', 'card');
  private readonly heading = element('h3');
  /** Every line the card says, which is the selected entry's description. It scrolls when the lines pass the card's height. */
  readonly text = element('div', 'text');
  /** Each line by its name in `CardLines`, in the order shown. */
  private readonly lines: Record<keyof CardLines, HTMLParagraphElement> = {
    role: element('p', 'role'),
    says: element('p', 'says'),
    reveals: element('p', 'reveals'),
    takes: element('p', 'takes'),
    gives: element('p', 'gives'),
    signalsIn: element('p', 'signals-in'),
    signalsOut: element('p', 'signals-out'),
    bills: element('p', 'bills'),
    rent: element('p', 'rent'),
    placed: element('p', 'placed'),
    unlock: element('p', 'unlock'),
  };
  readonly place = element('button', undefined, 'Place');
  readonly close = element('button', undefined, 'Close');

  constructor(id: string) {
    this.heading.id = `${id}-heading`;
    this.text.id = `${id}-text`;
    this.lines.unlock.id = `${id}-unlock`;
    this.root.id = id;
    this.root.hidden = true;
    this.root.setAttribute('aria-labelledby', this.heading.id);
    // A group named by the heading, so the lines have a name when they take the focus to scroll.
    this.text.setAttribute('role', 'group');
    this.text.setAttribute('aria-labelledby', this.heading.id);
    this.place.type = 'button';
    this.close.type = 'button';
    this.text.append(...Object.values(this.lines));
    const verbs = element('div', 'verbs');
    verbs.append(this.place, this.close);
    this.root.append(this.heading, this.text, verbs);
  }

  show(row: PartRow, offer: ShelfReading, locked: boolean): void {
    const lines = cardLines(row, offer, locked);
    this.heading.replaceChildren(iconSvg(iconFor(row), CARD_ICON_SIZE), element('span', undefined, row.kind));
    for (const key of Object.keys(this.lines) as (keyof CardLines)[]) {
      const line = this.lines[key];
      line.textContent = lines[key];
      line.hidden = lines[key] === '';
    }
    // A locked part cannot be placed: its Place stays reachable and is described by what unlocks it.
    if (locked) {
      this.place.setAttribute('aria-disabled', 'true');
      this.place.setAttribute('aria-describedby', this.lines.unlock.id);
    } else {
      this.place.removeAttribute('aria-disabled');
      this.place.removeAttribute('aria-describedby');
    }
    this.root.hidden = false;
    // Lines that scroll are one stop in the Tab order, so a keyboard can scroll them; lines that fit are none.
    if (this.text.scrollHeight > this.text.clientHeight) this.text.tabIndex = 0;
    else this.text.removeAttribute('tabindex');
  }
}

export class Palette {
  /** Everything above the card: the heading, the filter, the head of the rent column and the groups. It scrolls; the card does not move. */
  private readonly list = element('div', 'list');
  private readonly filter = element('input', 'filter');
  private readonly count = element('p', 'count');
  /** The head of the rent column: it carries the unit once, so an entry's number is dollars alone. */
  private readonly head = element('p', 'head', 'rent a month');
  private readonly card: Card;
  private readonly groups: Group[] = [];
  private readonly entries = new Map<HTMLButtonElement, Entry>();
  /** Every entry by the kind of its part, for the part that comes back from the board. */
  private readonly kinds = new Map<string, Entry>();
  /** The roles the player folded; a filter opens every group it keeps, and the folds come back when it is cleared. */
  private readonly folded = new Set<Role>();
  private readonly taken: Set<string>;
  /** A drag that ends back on its button still ends in a click on it: that click is not a pick up. */
  private dragged = false;
  /** What last pressed an entry, so the click that follows knows whether it was a mouse or a finger. */
  private pointer: Press = 'mouse';
  /** The entry button that is the shelf's one stop in the Tab order: the one last focused while it is shown, else the first shown. */
  private active: HTMLButtonElement | null = null;
  /** The entry whose card shows, or null with none open. */
  private selected: Entry | null = null;
  /** What the open card shows, so it is drawn again only when that changed: the kind, where it stands and how many are on the board. */
  private carded = '';
  private shown = '';

  /** `rows` are the parts on offer; a scripted row is for headless layouts and is never listed. `taken` are the kinds already picked up. */
  constructor(
    private readonly root: HTMLElement,
    rows: Iterable<PartRow>,
    private readonly host: ShelfHost,
    taken: Iterable<string>,
  ) {
    this.taken = new Set(taken);
    this.card = new Card(`${root.id}-card`);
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
        const kept = this.groups.flatMap(group => group.entries).filter(entry => !entry.item.hidden && entry.standing !== 'locked');
        const first = pickOf(kept.map(entry => entry.row), this.query());
        const entry = first && this.kinds.get(first.kind);
        if (entry) this.press(entry, 'key');
        else this.host.say('No part that matches can be picked up.');
        return;
      }
      if (e.key === 'ArrowDown' && !e.shiftKey) {
        e.preventDefault();
        this.focusEntry(this.buttons()[0]);
        return;
      }
      if (e.key !== 'Escape' || this.filter.value === '') return;
      // The first Escape clears the filter; one more goes on to close the card, and one more a drawer.
      e.preventDefault();
      e.stopPropagation();
      this.filter.value = '';
      this.render();
    });
    this.count.setAttribute('role', 'status');
    this.count.hidden = true;
    // A screen reader hears the unit on every entry, in its name; the head is for the eye.
    this.head.setAttribute('aria-hidden', 'true');
    this.list.append(element('h2', undefined, 'Parts'), this.filter, this.count, this.head);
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
      this.list.append(section);
    }
    this.card.place.addEventListener('click', e => {
      const entry = this.selected;
      if (!entry) return;
      if (entry.standing === 'locked') this.refuse(entry);
      else this.host.pickUp(entry.row.kind, e.detail === 0 ? 'key' : 'click');
    });
    this.card.close.addEventListener('click', () => this.close());
    // With no part held, Escape in the rail closes the card first; the next one closes a drawer.
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || this.host.held() || !this.close()) return;
      e.preventDefault();
      e.stopPropagation();
    };
    this.list.addEventListener('keydown', escape);
    this.card.root.addEventListener('keydown', escape);
    root.append(this.list, this.card.root);
    this.render();
  }

  /** Takes the focus to the filter box, with what is typed there selected. */
  focusFilter(): void {
    this.filter.focus();
    this.filter.select();
  }

  /** Draws again when what is unlocked, what is new or what is typed changed, and the open card when what it shows changed. */
  render(): void {
    const query = this.query();
    const open = this.host.open();
    const parts = this.groups.flatMap(group => group.entries);
    const states = parts.map(entry => standing(entry.row, this.host.unlocked(entry.row.kind), open, this.taken.has(entry.row.kind)));
    const stamp = `${query}|${states.join()}`;
    if (stamp === this.shown) {
      this.showCard();
      return;
    }
    this.shown = stamp;
    parts.forEach((entry, i) => this.paint(entry, states[i]!));
    // A part that unlocks while its card is open says so on the card.
    this.showCard();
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

  /** Closes the card, and nothing is selected. The focus goes back to the entry when it was on the card. False when no card was open. */
  close(): boolean {
    const entry = this.selected;
    if (!entry) return false;
    const inside = this.card.root.contains(document.activeElement);
    this.selected = null;
    this.carded = '';
    this.mark(entry, false);
    this.card.root.hidden = true;
    if (inside) (this.buttons().includes(entry.button) ? entry.button : this.filter).focus();
    return true;
  }

  /** A part held over the board went back: the focus returns to its entry, where that is shown. */
  back(kind: string): void {
    const button = this.kinds.get(kind)?.button;
    if (button && this.buttons().includes(button)) button.focus();
  }

  private query(): string {
    return this.filter.value.trim();
  }

  /** Draws the selected entry's card again when what it shows changed: another part, one placed or removed, or one that unlocked. */
  private showCard(): void {
    const entry = this.selected;
    if (!entry) return;
    const offer = this.host.reading(entry.row);
    const stamp = `${entry.row.kind}|${entry.standing}|${offer.placed}`;
    if (stamp === this.carded) return;
    this.carded = stamp;
    this.card.show(entry.row, offer, entry.standing === 'locked');
  }

  /** The entry buttons a player can reach now: not filtered out and not in a folded group. */
  private buttons(): HTMLButtonElement[] {
    return this.groups.filter(group => group.section.open && !group.section.hidden).flatMap(group => group.entries.filter(entry => !entry.item.hidden).map(entry => entry.button));
  }

  /** Makes one shown entry the shelf's stop in the Tab order: the one last focused while it is shown, else the first. */
  private roving(): void {
    const shown = this.buttons();
    this.active = this.active && shown.includes(this.active) ? this.active : (shown[0] ?? null);
    for (const entry of this.entries.values()) entry.button.tabIndex = entry.button === this.active ? 0 : -1;
  }

  /** The button that takes the focus when the shelf is entered by its key, or null with nothing to pick. */
  stop(): HTMLButtonElement | null {
    this.roving();
    return this.active;
  }

  /** Moves the focus to an entry with the arrow keys, Home or End: it is selected, and nothing is held. */
  private focusEntry(button: HTMLButtonElement | undefined): void {
    const entry = button && this.entries.get(button);
    if (!entry) return;
    button.focus();
    this.select(entry);
  }

  /** Selects an entry and shows its card. A part that was new is not any more. */
  private select(entry: Entry): void {
    if (this.selected !== entry) {
      if (this.selected) this.mark(this.selected, false);
      this.selected = entry;
      this.mark(entry, true);
    }
    if (entry.standing !== 'locked') this.taken.add(entry.row.kind);
    this.render();
    // The card takes room from the list: the entry stays in what is left, below the head of the rent column.
    entry.button.scrollIntoView({ block: 'nearest' });
  }

  private mark(entry: Entry, on: boolean): void {
    entry.item.classList.toggle('selected', on);
    if (on) {
      entry.button.setAttribute('aria-current', 'true');
      entry.button.setAttribute('aria-describedby', this.card.text.id);
    } else {
      entry.button.removeAttribute('aria-current');
      entry.button.removeAttribute('aria-describedby');
    }
  }

  private paint(entry: Entry, now: Standing): void {
    const { row, item, button, mark, rent } = entry;
    // The entry's rent and the card's come from the same reading.
    const offer = this.host.reading(row);
    entry.standing = now;
    const locked = now === 'locked';
    item.classList.toggle('locked', locked);
    mark.hidden = now !== 'new';
    rent.textContent = rentCell(offer.rent, now);
    if (locked) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
    button.setAttribute('aria-label', entryName(offer, now, row.unlock));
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
    this.entries.set(button, entry);
    this.kinds.set(row.kind, entry);
    button.addEventListener('focus', () => {
      this.active = button;
      this.roving();
    });
    button.addEventListener('keydown', e => {
      this.dragged = false;
      if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
      const list = this.buttons();
      const at = list.indexOf(button);
      if (e.key === 'ArrowUp' && at === 0) {
        e.preventDefault();
        this.filter.focus();
        return;
      }
      const to = e.key === 'ArrowDown' ? list[at + 1] : e.key === 'ArrowUp' ? list[at - 1] : e.key === 'Home' ? list[0] : e.key === 'End' ? list[list.length - 1] : undefined;
      if (!to) return;
      e.preventDefault();
      this.focusEntry(to);
    });
    button.addEventListener('click', e => {
      if (this.dragged) this.dragged = false;
      else this.press(entry, e.detail === 0 ? 'key' : this.pointer);
    });
    button.addEventListener('pointerdown', down => {
      this.dragged = false;
      this.pointer = down.pointerType === 'touch' ? 'touch' : 'mouse';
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
        this.select(entry);
        this.host.pickUp(row.kind, { drag: down.pointerId });
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
    });
    return entry;
  }

  /** A press on an entry selects it, and picks its part up as `gripOf` says. A part not yet unlocked says what unlocks it and is not picked up. */
  private press(entry: Entry, how: Press): void {
    this.select(entry);
    if (entry.standing === 'locked') {
      this.refuse(entry);
      return;
    }
    const grip = gripOf(how, this.host.drawers());
    if (grip !== null) this.host.pickUp(entry.row.kind, grip);
  }

  private refuse(entry: Entry): void {
    this.host.say(`${sentence(entry.row.kind)}: ${unlockClause(entry.row.unlock)}.`);
  }
}
