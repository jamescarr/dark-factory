/**
 * Production and its incidents: whether production is up and how many features are live, the last
 * few deploys and how each went (live, or failed once its incident is found), one row for each open
 * incident (what is known of it, its five stages with the current one marked, who or what has the
 * stage, and a Respond button), and the last few announcements: an outside event landing, an
 * incident being found, being closed. Rows are built once per incident and kept, and every text
 * node is written only when it changes. The announcements are a log a screen reader hears as it
 * grows. It names no part kind and no act but the one Respond issues.
 */
import type { IncidentReading, NewsReading, Reading } from '../engine/readings';
import { describeDeploy, deploysAfter, visibleDeploys, type Deploy } from './deploys';
import { describeIncident, describeLive, describeNews, NEWS, RESPOND, type IncidentNote, type NewsNote } from './incidents';
import { sentence } from './format';
import { describeWhy, writeNote } from './note';
import { queuedNote } from './queue';
import { refusedSentence } from './refusal';
import { Readout } from './strip';

export interface ProductionHost {
  production(): readonly Reading[];
  incidents(): readonly IncidentReading[];
  /** What a part is called on screen. */
  name(part: number): string;
  /** Why the respond act is refused for an incident now, or null when it would be taken. */
  refusal(incident: number): string | null;
  /** Issue the respond act for an incident; the engine's reason when the run refused it, null when it took it. */
  respond(incident: number): string | null;
  /** Changes whenever the run changes. */
  stamp(): string;
  /** Announce to a screen reader. */
  say(text: string): void;
}

const SVG = 'http://www.w3.org/2000/svg';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, content?: string, className?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (content !== undefined) el.textContent = content;
  if (className) el.className = className;
  return el;
}

function setText(node: Text, value: string): void {
  if (node.data !== value) node.data = value;
}

function setAttr(el: Element, name: string, value: string | null): void {
  if (value === null) el.removeAttribute(name);
  else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/** A circle, the same mark the queue gives an incident. */
function mark(): SVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 10 10');
  svg.setAttribute('width', '10');
  svg.setAttribute('height', '10');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'mark');
  const circle = document.createElementNS(SVG, 'circle');
  for (const [name, value] of Object.entries({ cx: '5', cy: '5', r: '4' })) circle.setAttribute(name, value);
  svg.append(circle);
  return svg;
}

interface Row {
  readonly item: HTMLLIElement;
  readonly known: Text;
  readonly who: Text;
  readonly age: Text;
  readonly stages: readonly { readonly item: HTMLLIElement; readonly hint: Text }[];
  readonly button: HTMLButtonElement;
  /** Holds the reason the button is refused for, as its description. */
  readonly reason: HTMLElement;
  /** Beside the button: what a press was refused for, or that the response was queued. */
  readonly note: HTMLElement;
  label: string;
  /** The stage the incident stands at, and the stage a response was queued at while the note says so. */
  stage: string;
  queuedAt: string | null;
}

export class ProductionPanel {
  private readonly state = element('p', undefined, 'state');
  private readonly facts = element('dl', undefined, 'readings');
  private readonly readout = new Readout(this.facts);
  private readonly list = element('ul', undefined, 'incidents');
  private readonly news = element('ol', undefined, 'news');
  private readonly deployList = element('ol', undefined, 'deploys');
  private readonly rows = new Map<number, Row>();
  private order = '';
  /** Announcements not yet written to the log, oldest first. */
  private pending: NewsNote[] = [];
  private told = 0;
  private deploys: readonly Deploy[] = [];
  /** The deploys as last written, to write them again only when they changed. */
  private drawn = '';
  private shown = '';
  /** Set by the first render: until then what is told is what the page opened on, and nothing in it is announced. */
  private primed = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly host: ProductionHost,
  ) {
    this.news.setAttribute('role', 'log');
    this.news.setAttribute('aria-label', 'Announcements');
    this.deployList.setAttribute('aria-label', 'Deploys');
    this.list.setAttribute('aria-label', 'Open incidents');
    root.replaceChildren(element('h2', 'Production'), this.state, this.facts, this.deployList, this.list, this.news);
  }

  /** Takes in what the engine announced since the last call, oldest first. */
  tell(news: readonly NewsReading[]): void {
    this.deploys = deploysAfter(this.deploys, news);
    for (const item of news) {
      // What was already live when the page opened is not announced again.
      if (item.what === 'live' && this.primed) this.host.say(`Release ${item.release} is live.`);
      const note = describeNews(item, part => this.host.name(part));
      if ((item.what === 'unlocked' || item.what === 'dropped') && this.primed && note) this.host.say(note.text);
      if (note) this.pending.push(note);
      this.told += 1;
    }
    if (this.pending.length > NEWS.lines) this.pending = this.pending.slice(-NEWS.lines);
  }

  /** The row of an open incident, drawn now so it is there to take the focus; null when the incident is not open. */
  reveal(incident: number): HTMLElement | null {
    this.shown = '';
    this.render();
    return this.rows.get(incident)?.item ?? null;
  }

  /** Draw again when the run, or what was announced, changed. */
  render(): void {
    const stamp = `${this.host.stamp()}|${this.told}`;
    if (stamp === this.shown) return;
    this.shown = stamp;
    this.primed = true;
    const live = describeLive(this.host.production());
    const incidents = this.host.incidents();
    this.root.hidden = live.state === '' && incidents.length === 0 && this.deploys.length === 0 && this.pending.length === 0 && this.news.children.length === 0;
    if (this.root.hidden) return;
    const focused = this.root.contains(document.activeElement);

    if (this.state.textContent !== live.state) this.state.textContent = live.state;
    this.state.hidden = live.state === '';
    this.state.classList.toggle('down', live.down);
    this.facts.hidden = live.facts.length === 0;
    this.readout.render(live.facts);
    this.drawDeploys();
    this.reconcile(incidents);
    this.log();
    // The row the focus was on has closed: the section holds it, so a keyboard player is not sent back to the top of the page.
    if (focused && !this.root.contains(document.activeElement)) this.root.focus();
  }

  /** The last few deploys with how each went; written again only when a word of them changed. */
  private drawDeploys(): void {
    const notes = visibleDeploys(this.deploys).map(describeDeploy);
    this.deployList.hidden = notes.length === 0;
    const drawn = notes.map(n => `${n.title}|${n.detail}|${n.when}`).join('\n');
    if (drawn === this.drawn) return;
    this.drawn = drawn;
    this.deployList.replaceChildren(
      ...notes.map(note => {
        const item = element('li', undefined, note.outcome);
        item.append(element('span', note.title, 'what'), ' ', element('span', note.detail, 'outcome'), ' ', element('time', note.when));
        return item;
      }),
    );
  }

  /** One row for each open incident, kept by id, oldest first. */
  private reconcile(incidents: readonly IncidentReading[]): void {
    const ids = incidents.map(i => i.id);
    this.list.hidden = incidents.length === 0;
    for (const incident of incidents) {
      let row = this.rows.get(incident.id);
      if (!row) {
        row = this.row(incident.id);
        this.rows.set(incident.id, row);
      }
      this.write(row, describeIncident(incident, part => this.host.name(part), this.host.refusal(incident.id)));
    }
    const order = ids.join(',');
    if (order === this.order) return;
    this.order = order;
    for (const id of [...this.rows.keys()]) if (!ids.includes(id)) this.rows.delete(id);
    this.list.replaceChildren(...ids.map(id => this.rows.get(id)!.item));
  }

  private row(id: number): Row {
    const item = element('li');
    item.id = `${this.root.id}-incident-${id}`;
    item.tabIndex = -1;
    const title = element('p', undefined, 'title');
    const known = document.createTextNode('');
    const who = document.createTextNode('');
    const age = document.createTextNode('');
    const stages = element('ol', undefined, 'stages');
    stages.setAttribute('aria-label', 'Stages');
    const marks = ['', '', '', '', ''].map(() => ({ item: element('li'), hint: document.createTextNode('') }));
    for (const stage of marks) {
      const hint = element('span', undefined, 'sr-only');
      hint.append(stage.hint);
      stage.item.append(document.createTextNode(''), hint);
      stages.append(stage.item);
    }
    const button = element('button', sentence(RESPOND));
    button.type = 'button';
    button.id = `${this.root.id}-respond-${id}`;
    button.setAttribute('aria-disabled', 'true');
    const reason = element('span', undefined, 'sr-only');
    reason.id = `${button.id}-why`;
    const note = element('p', undefined, 'why');
    note.setAttribute('role', 'status');
    note.hidden = true;
    const row: Row = { item, known, who, age, stages: marks, button, reason, note, label: '', stage: '', queuedAt: null };
    button.addEventListener('click', () => this.press(id, row));
    const name = element('strong');
    name.textContent = `Incident ${id}`;
    title.append(mark(), name, ' ', element('span', undefined, 'known'));
    title.lastElementChild!.append(known);
    const where = element('p', undefined, 'who');
    where.append(who);
    const open = element('p', undefined, 'age');
    open.append(age);
    item.append(title, stages, where, open, button, reason, note);
    return row;
  }

  private write(row: Row, note: IncidentNote): void {
    setText(row.known, note.known);
    setText(row.who, note.who);
    setText(row.age, note.age);
    row.item.className = note.tone;
    note.stages.forEach((stage, i) => {
      const slot = row.stages[i]!;
      const label = slot.item.firstChild as Text;
      setText(label, stage.name);
      setText(slot.hint, stage.state === 'current' ? '' : `, ${stage.state}`);
      setAttr(slot.item, 'aria-current', stage.state === 'current' ? 'step' : null);
      const state = stage.state === 'to come' ? 'later' : stage.state;
      if (slot.item.className !== state) slot.item.className = state;
    });
    // A queued response is said beside the button until the incident moves to another stage.
    row.stage = note.stages.find(s => s.state === 'current')?.name ?? '';
    if (row.queuedAt !== null && row.queuedAt !== row.stage) {
      row.queuedAt = null;
      writeNote(row.note, null);
    }
    if (note.respond !== row.label) {
      row.label = note.respond;
      if (row.queuedAt === null) writeNote(row.note, null);
      describeWhy(row.button, row.reason, note.canRespond ? null : note.respond);
      row.button.title = note.respond;
      row.button.setAttribute('aria-label', note.respond);
    }
    setAttr(row.button, 'aria-disabled', String(!note.canRespond));
  }

  private press(id: number, row: Row): void {
    // A refused response says why beside its button, and to a screen reader.
    const why = row.button.getAttribute('aria-disabled') === 'true' ? row.label : this.host.respond(id);
    if (why !== null) {
      const said = why === row.label ? why : refusedSentence(sentence(RESPOND), why);
      writeNote(row.note, said);
      this.host.say(said);
      return;
    }
    this.shown = '';
    this.render();
    row.queuedAt = row.stage;
    const said = queuedNote(RESPOND);
    writeNote(row.note, said, true);
    this.host.say(said);
  }

  /** Writes what was announced since the last draw at the end of the log, and keeps the last few. */
  private log(): void {
    for (const note of this.pending) {
      const line = element('li');
      line.append(element('time', note.when), ' ', note.text);
      this.news.append(line);
    }
    this.pending = [];
    while (this.news.children.length > NEWS.lines) this.news.firstElementChild!.remove();
  }
}
