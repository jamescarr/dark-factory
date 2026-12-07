/**
 * The player's queue: the act in hand with its time left and what is queued behind it, one button
 * per act, and everything that waits for a hand and
 * where. A button takes the first way its act could be issued now, from the engine's offers; the
 * thing chosen in the list, and the part chosen on the board, narrow that. Above the buttons the
 * first verb names the part it goes to, and while more than one part could take it the player
 * chooses which, in that list or by choosing the part on the board, the later choice winning. While no
 * part can take it the list keeps the parts it last named, so the buttons under it do not move.
 * A Need list names the need a new idea or a new ticket answers, by number, or none; it says nothing of which need earns anything.
 * A pressed verb says beside the buttons, at once, that it was queued. It names no act but the
 * first verb and no part kind. The buttons are built once and kept, so a click never lands on a
 * node that was swapped under it, and every text node is written only when it changes.
 */
import type { ActReading, OfferReading, Waiting, WaitingReading } from '../engine/readings';
import { describeWhy } from './note';
import { FIRST_VERB, describeGaveUp, describeHand, describeOffer, describeWaiting, keptTargets, needChoices, queuedNote, refused, verb, verbOrder, withNeed, type WaitingNote } from './queue';

export interface QueueHost {
  acts(): readonly ActReading[];
  waiting(): readonly WaitingReading[];
  offers(waiting: readonly WaitingReading[], part: number | null): readonly OfferReading[];
  /** Every act's name, in the registry's order. */
  names(): Iterable<string>;
  /** What a part is called on screen. */
  name(part: number): string;
  /** The part chosen on the board, or none. */
  part(): number | null;
  /** The placed parts `act` could be issued on now, in the order they were placed. */
  targets(act: string): readonly number[];
  /** Why the engine offers no `act` for these rows and the chosen part. */
  refusal(act: string, waiting: readonly WaitingReading[], part: number | null): string;
  /** Issue the act; the engine's reason when the run refused it, null when it took it. */
  issue(offer: OfferReading): string | null;
  /** Changes whenever the run, or what the player has chosen in it, changes. */
  stamp(): string;
  /** Announce to a screen reader. */
  say(text: string): void;
}

const SVG = 'http://www.w3.org/2000/svg';

/** One shape per kind of thing, so the mark says what it is without its color. Typed by kind, so a new kind cannot ship without one. */
const MARKS: Record<Waiting, (el: SVGElement) => void> = {
  ticket: el => el.append(shape('rect', { x: '1.5', y: '1.5', width: '7', height: '7' })),
  change: el => el.append(shape('path', { d: 'M5 0.5 L9.5 5 L5 9.5 L0.5 5 Z' })),
  release: el => el.append(shape('path', { d: 'M5 0.5 L9.5 9 L0.5 9 Z' })),
  request: el => el.append(shape('circle', { cx: '5', cy: '5', r: '4' }), shape('circle', { cx: '5', cy: '5', r: '1.2', class: 'dot' })),
  incident: el => el.append(shape('circle', { cx: '5', cy: '5', r: '4' })),
};

function shape(tag: string, attrs: Record<string, string>): SVGElement {
  const el = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  return el;
}

/** An item that gave up is struck through, so the mark says so without its color. */
const STRIKE = 'M1 1 L9 9 M9 1 L1 9';

function mark(what: Waiting, gaveUp: boolean): SVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 10 10');
  svg.setAttribute('width', '10');
  svg.setAttribute('height', '10');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `mark mark-${what}`);
  MARKS[what](svg);
  if (gaveUp) svg.append(shape('path', { d: STRIKE, class: 'strike' }));
  return svg;
}

interface Line {
  readonly key: string;
  readonly item: HTMLLIElement;
  readonly button: HTMLButtonElement;
  readonly title: Text;
  readonly where: Text;
}

interface Verb {
  readonly act: string;
  readonly button: HTMLButtonElement;
  /** What the button says it would do now; empty before the first render. */
  label: string;
  offer: OfferReading | null;
  /** Holds the reason the button is refused for, as its description. */
  readonly reason: HTMLElement;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, content?: string, className?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (content !== undefined) el.textContent = content;
  if (className) el.className = className;
  return el;
}

function setText(node: Text, value: string): void {
  if (node.data !== value) node.data = value;
}

export class QueuePanel {
  private readonly verbs: Verb[] = [];
  private readonly lines = new Map<string, Line>();
  private order = '';
  private readonly list = element('ul', undefined, 'waiting');
  private readonly empty = element('p', 'Nothing waits for you.', 'empty');
  private readonly count = document.createTextNode('');
  private readonly detail = element('p', undefined, 'detail');
  /** What the last press said beside the buttons: kept there until another verb is pointed at, focused or pressed. */
  private said: string | null = null;
  private readonly now = document.createTextNode('');
  private readonly next = document.createTextNode('');
  /** The part the first verb goes to, as the player last chose it, in the list or on the board; null for the first that can take it. */
  private aim: number | null = null;
  /** The parts the first verb's list names now. */
  private listed: readonly number[] = [];
  /** The part chosen on the board at the last render, and one chosen there since that the first verb may go to: a later choice than the list's. */
  private boardPart: number | null = null;
  private boardChoice: number | null = null;
  private readonly targetRow = element('p', undefined, 'target');
  private readonly target = element('select');
  private targetKeys = '';
  /** The need a new idea or ticket answers, as the player chose it in the Need list; null for none. */
  private need: number | null = null;
  private readonly needRow = element('p', undefined, 'target');
  private readonly needList = element('select');
  /** The key of the row the player chose to act on, or none. */
  private chosen: string | null = null;
  private shown = '';
  /** The things that gave up that the player has been told of, so each is announced once. */
  private readonly told = new Set<number>();
  /** The first render only takes note of what is already waiting; it announces nothing. */
  private primed = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly host: QueueHost,
  ) {
    const hand = element('dl', undefined, 'hand');
    for (const [name, node] of [['In hand', this.now], ['Next', this.next]] as const) {
      const row = element('div');
      const value = element('dd');
      value.append(node);
      row.append(element('dt', name), value);
      hand.append(row);
    }
    const buttons = element('div', undefined, 'verbs');
    buttons.setAttribute('role', 'group');
    buttons.setAttribute('aria-label', 'Acts');
    const names = verbOrder(host.names());
    for (const act of names) {
      const button = element('button', verb(act, names));
      button.type = 'button';
      button.id = `${root.id}-act-${act.replace(/ /g, '-')}`;
      button.setAttribute('aria-disabled', 'true');
      const reason = element('span', undefined, 'sr-only');
      reason.id = `${button.id}-why`;
      const entry: Verb = { act, button, label: '', offer: null, reason };
      button.addEventListener('click', () => this.press(entry));
      const describe = () => {
        this.said = null;
        this.detail.textContent = entry.label;
      };
      const clear = () => (this.detail.textContent = this.said ?? '');
      button.addEventListener('mouseenter', describe);
      button.addEventListener('focus', describe);
      button.addEventListener('mouseleave', clear);
      button.addEventListener('blur', clear);
      this.verbs.push(entry);
      buttons.append(button, reason);
    }
    const heading = element('h3', 'Waiting for you');
    const total = element('span', undefined, 'waiting');
    total.append(this.count);
    heading.append(' ', total);
    this.detail.setAttribute('aria-hidden', 'true');
    this.target.id = `${root.id}-target`;
    const label = element('label', `${verb(FIRST_VERB, names)} to`);
    label.htmlFor = this.target.id;
    this.targetRow.append(label, this.target);
    this.targetRow.hidden = true;
    this.target.addEventListener('change', () => {
      this.aim = Number(this.target.value);
      this.render();
    });
    this.needList.id = `${root.id}-need`;
    this.needList.replaceChildren(...needChoices().map(choice => new Option(choice.label, choice.value)));
    const needLabel = element('label', 'Need');
    needLabel.htmlFor = this.needList.id;
    this.needRow.append(needLabel, this.needList);
    this.needList.addEventListener('change', () => {
      this.need = this.needList.value === '' ? null : Number(this.needList.value);
      this.render();
    });
    root.replaceChildren(element('h2', 'Your queue'), hand, this.targetRow, this.needRow, buttons, this.detail, heading, this.list, this.empty);
  }

  /** Draw again when the run, or what the player has chosen, changed. */
  render(): void {
    const part = this.host.part();
    if (part !== this.boardPart) {
      this.boardPart = part;
      this.boardChoice = part;
    }
    const stamp = `${this.host.stamp()}|${this.chosen ?? ''}|${part ?? ''}|${this.aim ?? ''}|${this.need ?? ''}`;
    if (stamp === this.shown) return;
    this.shown = stamp;
    const hand = describeHand(this.host.acts());
    setText(this.now, hand.now);
    setText(this.next, hand.next);

    const waiting = this.host.waiting();
    const notes = waiting.map(row => describeWaiting(row, part => this.host.name(part)));
    if (this.chosen !== null && !notes.some(n => n.key === this.chosen)) this.chosen = null;
    this.rows(notes);
    this.announce(waiting, notes);
    setText(this.count, String(notes.reduce((sum, n) => sum + n.count, 0)));
    this.offers(waiting, notes);
  }

  /** Reconcile the list of what waits: elements are kept by key and written only when their words change. */
  private rows(notes: readonly WaitingNote[]): void {
    const keys = notes.map(n => n.key);
    this.empty.hidden = notes.length > 0;
    this.list.hidden = notes.length === 0;
    for (const note of notes) {
      let line = this.lines.get(note.key);
      if (!line) {
        line = this.line(note);
        this.lines.set(note.key, line);
      }
      setText(line.title, note.title);
      setText(line.where, note.where);
      const pressed = String(note.key === this.chosen);
      if (line.button.getAttribute('aria-pressed') !== pressed) line.button.setAttribute('aria-pressed', pressed);
    }
    const order = keys.join('\n');
    if (order === this.order) return;
    this.order = order;
    const focus = document.activeElement;
    for (const key of [...this.lines.keys()]) if (!keys.includes(key)) this.lines.delete(key);
    this.list.replaceChildren(...keys.map(key => this.lines.get(key)!.item));
    if (focus instanceof HTMLElement && this.root.contains(focus) && document.activeElement !== focus && focus.isConnected) focus.focus();
  }

  /** Tells a screen reader of items that have given up since the last render. */
  private announce(waiting: readonly WaitingReading[], notes: readonly WaitingNote[]): void {
    waiting.forEach((row, i) => {
      if (!notes[i]!.gaveUp) return;
      const fresh = row.ids.filter(id => !this.told.has(id));
      for (const id of fresh) this.told.add(id);
      if (this.primed && fresh.length > 0) this.host.say(describeGaveUp(row, fresh, part => this.host.name(part)));
    });
    this.primed = true;
  }

  private line(note: WaitingNote): Line {
    const item = element('li', undefined, note.gaveUp ? 'gave-up' : undefined);
    const button = element('button');
    const title = document.createTextNode('');
    const where = document.createTextNode('');
    const name = element('span', undefined, 'what');
    const place = element('span', undefined, 'where');
    name.append(title);
    place.append(where);
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
    button.append(mark(note.what, note.gaveUp), name, place);
    button.addEventListener('click', () => {
      this.chosen = this.chosen === note.key ? null : note.key;
      this.render();
    });
    item.append(button);
    return { key: note.key, item, button, title, where };
  }

  /** Each act's button says what it would do now, or that it cannot be taken; the first verb takes the part the player aims it at, when that part can take it. */
  private offers(waiting: readonly WaitingReading[], notes: readonly WaitingNote[]): void {
    const rows = this.chosen === null ? waiting : waiting.filter((_, i) => notes[i]!.key === this.chosen);
    const part = this.host.part();
    const targets = this.host.targets(FIRST_VERB);
    if (this.boardChoice !== null && targets.includes(this.boardChoice)) this.aim = this.boardChoice;
    this.boardChoice = null;
    const aim = this.aim !== null && targets.includes(this.aim) ? this.aim : null;
    const offers = new Map(this.host.offers(rows, part).map(o => [o.act, withNeed(o, this.need)]));
    if (aim !== null && aim !== part) {
      const aimed = this.host.offers(rows, aim).find(o => o.act === FIRST_VERB);
      if (aimed) offers.set(FIRST_VERB, aimed);
      else offers.delete(FIRST_VERB);
    }
    for (const entry of this.verbs) {
      const offer = offers.get(entry.act) ?? null;
      entry.offer = offer;
      const why = offer ? null : this.host.refusal(entry.act, rows, entry.act === FIRST_VERB && aim !== null ? aim : part);
      const label = offer ? describeOffer(offer, waiting, id => this.host.name(id)) : refused(entry.act, why!);
      describeWhy(entry.button, entry.reason, why);
      if (label !== entry.label) {
        entry.label = label;
        entry.button.title = label;
        entry.button.setAttribute('aria-label', label);
        if (this.said === null && (document.activeElement === entry.button || entry.button.matches(':hover'))) this.detail.textContent = label;
      }
      const disabled = String(offer === null);
      if (entry.button.getAttribute('aria-disabled') !== disabled) entry.button.setAttribute('aria-disabled', disabled);
    }
    this.aiming(targets, offers.get(FIRST_VERB) ?? null);
  }

  /**
   * The list of parts the first verb could go to, showing the one it goes to now; it is a choice only while there are two or more.
   * While none can take it, it keeps naming the placed parts it named last (a removed part has no name), so the row stays.
   */
  private aiming(targets: readonly number[], offer: OfferReading | null): void {
    const listed = keptTargets(targets, this.listed, id => this.host.name(id) !== '');
    this.listed = listed;
    this.targetRow.hidden = listed.length === 0;
    const keys = listed.join(',');
    if (keys !== this.targetKeys) {
      this.targetKeys = keys;
      this.target.replaceChildren(...listed.map(id => new Option(this.host.name(id), String(id))));
    }
    this.target.disabled = targets.length < 2;
    const named = offer && typeof offer.args.part === 'number' ? String(offer.args.part) : null;
    if (named !== null && this.target.value !== named && document.activeElement !== this.target) this.target.value = named;
  }

  /** Says beside the buttons, at once and until another verb is pointed at, what a press did: queued its act, or why not. */
  private tell(text: string): void {
    this.said = text;
    this.detail.textContent = text;
    this.host.say(text);
  }

  private press(entry: Verb): void {
    const offer = entry.offer;
    // A refused act says why beside its button, and to a screen reader.
    if (!offer || entry.button.getAttribute('aria-disabled') === 'true') {
      this.tell(entry.label);
      return;
    }
    const why = this.host.issue(offer);
    if (why !== null) {
      this.tell(refused(offer.act, why));
      return;
    }
    this.render();
    this.tell(queuedNote(offer.act));
  }
}
