/**
 * The backlog tab: every request that waits for the player, each with the icon of its source, its
 * kind, how much users seem to want it and how long it has waited, and the verbs that work on a
 * request: Write ticket, Refine and Drop. One request is chosen at a time (the oldest until the
 * player picks another) and the verbs act on it, each taking the way the engine says that act
 * could be issued on that request now. Below the list are the features shipped from requests,
 * each with what the request was truly worth only while a sensor has revealed it. It names no act
 * but the three verbs, no part kind and reads no hidden field of a request. Rows and buttons are
 * built once and kept, and every text node is written only when it changes.
 */
import type { BacklogReading, BuiltRequest, OfferReading, WaitingReading } from '../engine/readings';
import { BACKLOG_KEPT, BACKLOG_VERBS, describeRequest, describeShipped, narrow, offerOn } from './backlog';
import { sentence, text } from './format';
import { iconSvg } from './icon-draw';
import type { Icon } from './icons';
import { describeWhy } from './note';
import { describeOffer, refused, verb } from './queue';

export interface BacklogHost {
  /** The requests that wait for the player, oldest first. */
  requests(): readonly BacklogReading[];
  /** The features shipped from requests, in the order they shipped. */
  shipped(): readonly BuiltRequest[];
  /** Everything that waits for a hand. */
  waiting(): readonly WaitingReading[];
  /** The ways to issue each act on the rows given. */
  offers(rows: readonly WaitingReading[]): readonly OfferReading[];
  /** Why the engine offers no `act` on the rows given. */
  refusal(act: string, rows: readonly WaitingReading[]): string;
  /** Every act's name, in the registry's order. */
  names(): Iterable<string>;
  /** What a part is called on screen. */
  name(part: number): string;
  /** The icon a request's source shows. */
  icon(source: string): Icon;
  /** Issue the act; the engine's reason when the run refused it, null when it took it. */
  issue(offer: OfferReading): string | null;
  /** Changes whenever the run changes. */
  stamp(): string;
  /** Announce to a screen reader. */
  say(text: string): void;
}

interface Line {
  readonly item: HTMLLIElement;
  readonly button: HTMLButtonElement;
  readonly title: Text;
  readonly detail: Text;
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

interface Shipped {
  readonly item: HTMLLIElement;
  readonly worth: Text;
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

export class BacklogPanel {
  private readonly verbs: Verb[] = [];
  private readonly lines = new Map<number, Line>();
  private readonly done = new Map<number, Shipped>();
  private order = '';
  private doneOrder = '';
  private readonly list = element('ul', undefined, 'waiting');
  private readonly shippedList = element('ol', undefined, 'shipped');
  private readonly empty = element('p', 'No request waits.', 'empty');
  private readonly more = element('p', undefined, 'more');
  private readonly count = document.createTextNode('');
  private readonly detail = element('p', undefined, 'detail');
  private readonly shippedHeading = element('h3', 'Shipped from requests');
  /** The request the verbs act on: the player's choice, else the oldest. */
  private chosen: number | null = null;
  private shown = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly host: BacklogHost,
  ) {
    const buttons = element('div', undefined, 'verbs');
    buttons.setAttribute('role', 'group');
    buttons.setAttribute('aria-label', 'Acts on the chosen request');
    const all = [...host.names()];
    for (const act of BACKLOG_VERBS.filter(name => all.includes(name))) {
      const button = element('button', verb(act, all));
      button.type = 'button';
      button.id = `${root.id}-act-${act.replace(/ /g, '-')}`;
      button.setAttribute('aria-disabled', 'true');
      const reason = element('span', undefined, 'sr-only');
      reason.id = `${button.id}-why`;
      const entry: Verb = { act, button, label: '', offer: null, reason };
      button.addEventListener('click', () => this.press(entry));
      const describe = () => (this.detail.textContent = entry.label);
      const clear = () => (this.detail.textContent = '');
      button.addEventListener('mouseenter', describe);
      button.addEventListener('focus', describe);
      button.addEventListener('mouseleave', clear);
      button.addEventListener('blur', clear);
      this.verbs.push(entry);
      buttons.append(button, reason);
    }
    const heading = element('h3', 'Waiting');
    const total = element('span', undefined, 'waiting');
    total.append(this.count);
    heading.append(' ', total);
    this.detail.setAttribute('aria-hidden', 'true');
    this.shippedList.setAttribute('aria-label', 'Shipped from requests, newest first');
    root.replaceChildren(element('h2', 'Backlog'), buttons, this.detail, heading, this.list, this.more, this.empty, this.shippedHeading, this.shippedList);
  }

  /** Draw again when the run, or what the player has chosen, changed. */
  render(): void {
    const stamp = `${this.host.stamp()}|${this.chosen ?? ''}`;
    if (stamp === this.shown) return;
    const requests = this.host.requests();
    if (this.chosen === null || !requests.some(r => r.id === this.chosen)) this.chosen = requests[0]?.id ?? null;
    this.shown = `${this.host.stamp()}|${this.chosen ?? ''}`;
    this.rows(requests);
    this.finished(this.host.shipped());
    setText(this.count, text(requests.length));
    this.offers();
  }

  /** Reconcile the list of waiting requests, oldest first: elements are kept by request and written only when their words change. */
  private rows(requests: readonly BacklogReading[]): void {
    const shown = requests.slice(0, BACKLOG_KEPT.waiting);
    this.empty.hidden = requests.length > 0;
    this.list.hidden = requests.length === 0;
    const behind = requests.length - shown.length;
    this.more.hidden = behind <= 0;
    this.more.textContent = behind > 0 ? `${text(behind)} more wait behind these.` : '';
    for (const request of shown) {
      let line = this.lines.get(request.id);
      const note = describeRequest(request);
      if (!line) {
        line = this.line(request.id, request.source);
        this.lines.set(request.id, line);
      }
      setText(line.title, note.title);
      setText(line.detail, note.detail);
      const pressed = String(request.id === this.chosen);
      if (line.button.getAttribute('aria-pressed') !== pressed) line.button.setAttribute('aria-pressed', pressed);
    }
    const keys = shown.map(r => r.id);
    const order = keys.join(',');
    if (order === this.order) return;
    this.order = order;
    const focus = document.activeElement;
    for (const key of [...this.lines.keys()]) if (!keys.includes(key)) this.lines.delete(key);
    this.list.replaceChildren(...keys.map(key => this.lines.get(key)!.item));
    if (focus instanceof HTMLElement && this.root.contains(focus) && document.activeElement !== focus && focus.isConnected) focus.focus();
  }

  private line(id: number, source: string): Line {
    const item = element('li');
    const button = element('button');
    const title = document.createTextNode('');
    const detail = document.createTextNode('');
    const name = element('span', undefined, 'what');
    const place = element('span', undefined, 'where');
    name.append(title);
    place.append(detail);
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
    const icon = element('span', undefined, 'source');
    icon.append(iconSvg(this.host.icon(source), 16));
    button.append(icon, name, place);
    button.addEventListener('click', () => {
      this.chosen = id;
      this.render();
    });
    item.append(button);
    return { item, button, title, detail };
  }

  /** The shipped features, newest first: what the request looked like and what it was worth when a sensor has said. */
  private finished(shipped: readonly BuiltRequest[]): void {
    const newest = shipped.slice(-BACKLOG_KEPT.shipped).reverse();
    this.shippedHeading.hidden = newest.length === 0;
    this.shippedList.hidden = newest.length === 0;
    for (const built of newest) {
      const note = describeShipped(built);
      let row = this.done.get(built.id);
      if (!row) {
        const item = element('li');
        const worth = document.createTextNode('');
        const worthSpan = element('span', undefined, 'worth');
        worthSpan.append(worth);
        item.append(element('span', note.title, 'what'), element('span', note.detail, 'where'), worthSpan);
        row = { item, worth };
        this.done.set(built.id, row);
      }
      setText(row.worth, note.worth);
    }
    const keys = newest.map(b => b.id);
    const order = keys.join(',');
    if (order === this.doneOrder) return;
    this.doneOrder = order;
    for (const key of [...this.done.keys()]) if (!keys.includes(key)) this.done.delete(key);
    this.shippedList.replaceChildren(...keys.map(key => this.done.get(key)!.item));
  }

  /** Each verb's button says what it would do to the chosen request now, or why it cannot. */
  private offers(): void {
    const id = this.chosen;
    const rows = narrow(this.host.waiting(), id);
    const offers = id === null ? [] : this.host.offers(rows);
    for (const entry of this.verbs) {
      const offer = id === null ? null : offerOn(offers, entry.act, id);
      entry.offer = offer;
      const why = offer ? null : id === null ? 'no request waits' : this.host.refusal(entry.act, rows);
      const label = offer ? describeOffer(offer, rows, part => this.host.name(part)) : refused(entry.act, why!);
      describeWhy(entry.button, entry.reason, why);
      if (label !== entry.label) {
        entry.label = label;
        entry.button.title = label;
        entry.button.setAttribute('aria-label', label);
        if (document.activeElement === entry.button || entry.button.matches(':hover')) this.detail.textContent = label;
      }
      const disabled = String(offer === null);
      if (entry.button.getAttribute('aria-disabled') !== disabled) entry.button.setAttribute('aria-disabled', disabled);
    }
  }

  private press(entry: Verb): void {
    const offer = entry.offer;
    // A refused act says why beside its button, and to a screen reader.
    if (!offer || entry.button.getAttribute('aria-disabled') === 'true') {
      this.detail.textContent = entry.label;
      this.host.say(entry.label);
      return;
    }
    const why = this.host.issue(offer);
    if (why !== null) {
      const label = refused(offer.act, why);
      this.detail.textContent = label;
      this.host.say(label);
      return;
    }
    this.host.say(`${sentence(offer.act)} queued.`);
    this.shown = '';
    this.render();
  }
}
