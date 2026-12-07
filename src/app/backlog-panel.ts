/**
 * The backlog tab: every request that waits for the player, each with the icon of its source, its
 * kind, how much users seem to want it and how long it has waited, and the verbs that work on a
 * request: Write ticket, Refine and Drop. One request is chosen at a time (the oldest until the
 * player picks another) and the verbs act on it, each taking the way the engine says that act
 * could be issued on that request now. Above them are the questions workers have posted for the
 * player, each in one sentence with an Answer button of its own, so a keyboard player tabs to it
 * and presses Enter. Below the list are the other items of the backlog with where each stands
 * (ready, taken by a worker, waiting on an answer, done, closed by an agent) and the agent that
 * filed it when one did, and then the features shipped from requests, each with what the request
 * was truly worth only while a sensor has revealed it. Under the requests it says where collected
 * requests go instead when a wire takes them before they reach it. A pressed verb says beside the
 * verbs, at once, that it was queued. It names no act but the three verbs and
 * Answer, no part kind and reads no hidden field of a request. Rows and buttons are built once and
 * kept, and every text node is written only when it changes.
 */
import type { BacklogReading, BuiltRequest, OfferReading, QuestionReading, StatusReading, WaitingReading } from '../engine/readings';
import { BACKLOG_KEPT, BACKLOG_VERBS, describeQuestion, describeRequest, describeRoutes, describeShipped, describeStatus, filers, itemsOf, narrow, narrowAsked, offerOn } from './backlog';
import { text } from './format';
import { iconSvg } from './icon-draw';
import type { Icon } from './icons';
import { describeWhy } from './note';
import { describeOffer, queuedNote, refused, verb } from './queue';
import type { WireInfo } from './wiring';

export interface BacklogHost {
  /** The requests that wait for the player, oldest first. */
  requests(): readonly BacklogReading[];
  /** The features shipped from requests, in the order they shipped. */
  shipped(): readonly BuiltRequest[];
  /** The questions workers have posted for the player to answer, in the order they were asked. */
  questions(): readonly QuestionReading[];
  /** Where each item of the backlog stands. */
  statuses(): readonly StatusReading[];
  /** Every wire on the board, to say where the requests one carries go. */
  wires(): Iterable<WireInfo>;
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

interface Asked {
  readonly item: HTMLLIElement;
  readonly button: HTMLButtonElement;
  /** Holds the reason the button is refused for, as its description. */
  readonly reason: HTMLElement;
  /** What the button says it would do now; empty before the first render. */
  label: string;
  offer: OfferReading | null;
}

interface Stand {
  readonly item: HTMLLIElement;
  readonly title: Text;
  readonly detail: Text;
}

interface Shipped {
  readonly item: HTMLLIElement;
  readonly worth: Text;
}

/** The act that answers a question a worker posted. */
const ANSWER = 'answer';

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
  private readonly asked = new Map<number, Asked>();
  private readonly stands = new Map<number, Stand>();
  /** The questions already announced to a screen reader; the first ones, seen when the page opens, are not. */
  private readonly told = new Set<number>();
  private primed = false;
  private order = '';
  private doneOrder = '';
  private askedOrder = '';
  private standOrder = '';
  private readonly questionList = element('ul', undefined, 'asked');
  private readonly questionHeading = element('h3');
  private readonly questionCount = document.createTextNode('');
  private readonly itemsHeading = element('h3', 'Items');
  private readonly itemList = element('ul', undefined, 'items');
  private readonly list = element('ul', undefined, 'waiting');
  private readonly shippedList = element('ol', undefined, 'shipped');
  private readonly empty = element('p', 'No request waits.', 'empty');
  private readonly routes = element('ul', undefined, 'routes');
  private routeOrder = '';
  private readonly more = element('p', undefined, 'more');
  private readonly count = document.createTextNode('');
  private readonly detail = element('p', undefined, 'detail');
  /** What the last press said beside the verbs: kept there until another verb is pointed at, focused or pressed. */
  private said: string | null = null;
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
      button.addEventListener('click', () => this.issue(entry));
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
    const heading = element('h3', 'Ready');
    const total = element('span', undefined, 'waiting');
    total.append(this.count);
    heading.append(' ', total);
    this.detail.setAttribute('aria-hidden', 'true');
    this.shippedList.setAttribute('aria-label', 'Shipped from requests, newest first');
    const asks = element('span', undefined, 'waiting');
    asks.append(this.questionCount);
    this.questionHeading.append('Questions for you', ' ', asks);
    this.questionList.setAttribute('aria-label', 'Questions for you, oldest first');
    this.itemList.setAttribute('aria-label', 'Items by status');
    this.routes.setAttribute('aria-label', 'Where requests go');
    root.replaceChildren(element('h2', 'Backlog'), this.questionHeading, this.questionList, buttons, this.detail, heading, this.list, this.more, this.empty, this.routes, this.itemsHeading, this.itemList, this.shippedHeading, this.shippedList);
  }

  /** Draw again when the run, or what the player has chosen, changed. */
  render(): void {
    const stamp = `${this.host.stamp()}|${this.chosen ?? ''}`;
    if (stamp === this.shown) return;
    const requests = this.host.requests();
    const statuses = this.host.statuses();
    const questions = this.host.questions();
    if (this.chosen === null || !requests.some(r => r.id === this.chosen)) this.chosen = requests[0]?.id ?? null;
    this.shown = `${this.host.stamp()}|${this.chosen ?? ''}`;
    this.questionRows(questions);
    this.rows(requests, filers(statuses));
    this.standing(itemsOf(statuses, questions));
    this.finished(this.host.shipped());
    this.routing();
    setText(this.count, text(requests.length));
    this.offers();
  }

  /** Reconcile the list of waiting requests, oldest first: elements are kept by request and written only when their words change. */
  private rows(requests: readonly BacklogReading[], filed: ReadonlyMap<number, number>): void {
    const shown = requests.slice(0, BACKLOG_KEPT.waiting);
    this.empty.hidden = requests.length > 0;
    this.list.hidden = requests.length === 0;
    const behind = requests.length - shown.length;
    this.more.hidden = behind <= 0;
    this.more.textContent = behind > 0 ? `${text(behind)} more wait behind these.` : '';
    for (const request of shown) {
      let line = this.lines.get(request.id);
      const note = describeRequest(request, filed.get(request.id), part => this.host.name(part));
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

  /** The questions the player is asked, oldest first, each with an Answer button that says what it would do now. */
  private questionRows(questions: readonly QuestionReading[]): void {
    const shown = questions.slice(0, BACKLOG_KEPT.questions);
    const name = (part: number) => this.host.name(part);
    this.questionHeading.hidden = questions.length === 0;
    this.questionList.hidden = questions.length === 0;
    setText(this.questionCount, text(questions.length));
    const fresh = shown.filter(q => !this.told.has(q.item));
    for (const q of fresh) this.told.add(q.item);
    if (this.primed && fresh.length > 0) this.host.say(`${fresh.map(q => describeQuestion(q, name)).join('. ')}.`);
    this.primed = true;
    const waiting = this.host.waiting();
    for (const q of shown) {
      let line = this.asked.get(q.item);
      if (!line) {
        line = this.asking(q.item);
        this.asked.set(q.item, line);
      }
      const words = describeQuestion(q, name);
      const what = line.item.firstElementChild!.firstChild as Text;
      setText(what, words);
      const rows = narrowAsked(waiting, q.item);
      const offer = offerOn(this.host.offers(rows), ANSWER, q.item);
      line.offer = offer;
      const why = offer ? null : this.host.refusal(ANSWER, rows);
      const label = offer ? describeOffer(offer, rows, name) : refused(ANSWER, why!);
      describeWhy(line.button, line.reason, why);
      if (label !== line.label) {
        line.label = label;
        line.button.title = label;
        line.button.setAttribute('aria-label', label);
        if (this.said === null && (document.activeElement === line.button || line.button.matches(':hover'))) this.detail.textContent = label;
      }
      const disabled = String(offer === null);
      if (line.button.getAttribute('aria-disabled') !== disabled) line.button.setAttribute('aria-disabled', disabled);
    }
    const keys = shown.map(q => q.item);
    const order = keys.join(',');
    if (order === this.askedOrder) return;
    this.askedOrder = order;
    const focus = document.activeElement;
    const had = focus instanceof HTMLElement && this.questionList.contains(focus);
    for (const key of [...this.asked.keys()]) if (!keys.includes(key)) this.asked.delete(key);
    this.questionList.replaceChildren(...keys.map(key => this.asked.get(key)!.item));
    // The question answered is gone with its button: the focus goes to the next one, else to the first verb.
    if (had && !this.root.contains(document.activeElement)) (this.asked.get(keys[0]!)?.button ?? this.verbs[0]?.button)?.focus();
  }

  private asking(id: number): Asked {
    const item = element('li');
    const what = element('span', undefined, 'what');
    what.append(document.createTextNode(''));
    const button = element('button', verb(ANSWER, this.host.names()));
    button.type = 'button';
    button.id = `${this.root.id}-answer-${id}`;
    button.setAttribute('aria-disabled', 'true');
    const reason = element('span', undefined, 'sr-only');
    reason.id = `${button.id}-why`;
    const entry: Asked = { item, button, reason, label: '', offer: null };
    button.addEventListener('click', () => this.issue(entry));
    const describe = () => {
      this.said = null;
      this.detail.textContent = entry.label;
    };
    const clear = () => (this.detail.textContent = this.said ?? '');
    button.addEventListener('mouseenter', describe);
    button.addEventListener('focus', describe);
    button.addEventListener('mouseleave', clear);
    button.addEventListener('blur', clear);
    item.append(what, button, reason);
    return entry;
  }

  /** The items that are not ready requests, each with where it stands. */
  private standing(statuses: readonly StatusReading[]): void {
    const shown = statuses.slice(0, BACKLOG_KEPT.items);
    this.itemsHeading.hidden = shown.length === 0;
    this.itemList.hidden = shown.length === 0;
    for (const status of shown) {
      const note = describeStatus(status, part => this.host.name(part));
      let line = this.stands.get(status.id);
      if (!line) {
        const item = element('li');
        const title = document.createTextNode('');
        const detail = document.createTextNode('');
        const name = element('span', undefined, 'what');
        const place = element('span', undefined, 'where');
        name.append(title);
        place.append(detail);
        item.append(name, place);
        line = { item, title, detail };
        this.stands.set(status.id, line);
      }
      setText(line.title, note.title);
      setText(line.detail, note.detail);
    }
    const keys = shown.map(s => s.id);
    const order = keys.join(',');
    if (order === this.standOrder) return;
    this.standOrder = order;
    for (const key of [...this.stands.keys()]) if (!keys.includes(key)) this.stands.delete(key);
    this.itemList.replaceChildren(...keys.map(key => this.stands.get(key)!.item));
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
        if (this.said === null && (document.activeElement === entry.button || entry.button.matches(':hover'))) this.detail.textContent = label;
      }
      const disabled = String(offer === null);
      if (entry.button.getAttribute('aria-disabled') !== disabled) entry.button.setAttribute('aria-disabled', disabled);
    }
  }

  /** Where the requests a wire carries go instead of the backlog, one line for each such wire. */
  private routing(): void {
    const lines = describeRoutes(this.host.wires(), part => this.host.name(part));
    const order = lines.join('\n');
    if (order === this.routeOrder) return;
    this.routeOrder = order;
    this.routes.hidden = lines.length === 0;
    this.routes.replaceChildren(...lines.map(line => element('li', line)));
  }

  /** Says beside the verbs, at once and until another verb is pointed at, what a press did: queued its act, or why not. */
  private tell(text: string): void {
    this.said = text;
    this.detail.textContent = text;
    this.host.say(text);
  }

  /**
   * Issues the act a button offers; a refused one says why beside the verbs, and to a screen reader. The panel is drawn
   * again before the note, so a focus the drawing moves cannot clear it.
   */
  private issue(entry: Pick<Verb, 'offer' | 'label' | 'button'>): void {
    const { offer } = entry;
    if (!offer || entry.button.getAttribute('aria-disabled') === 'true') {
      this.tell(entry.label);
      return;
    }
    const why = this.host.issue(offer);
    if (why !== null) {
      this.tell(refused(offer.act, why));
      return;
    }
    this.shown = '';
    this.render();
    this.tell(queuedNote(offer.act));
  }
}
