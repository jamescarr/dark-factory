/**
 * The Market tab: the segments a sensor on the market has found, awareness with the way it is
 * going, the marketing budget and the tier that writes it, and a Launch verb that says how much is
 * new since the last launch. The number fields and the select are inputs to the run, so they show
 * without a sensor; every number read from the market shows only while a sensor reports it. The
 * budget is the same field the price is. It names no act but launch and no part kind. Elements are
 * built once and kept, and every text node is written only when it changes.
 */
import { MARKETING, WRITERS } from '../engine/marketing';
import type { LaunchReading, Reading, TrendReading } from '../engine/readings';
import { describeAwareness, describeLaunch, describeNew, describeSegment, foundSegments, noSegments, underWay } from './market';
import { describeWhy, writeNote } from './note';
import { PriceControl } from './price';
import { queuedNote, refused } from './queue';
import { refusedSentence } from './refusal';

export interface MarketHost {
  /** What the player may see of the readings. */
  seen(): readonly Reading[];
  /** Which way awareness is going and over what span, or null while no sensor says. */
  trend(): TrendReading | null;
  launch(): LaunchReading;
  /** The marketing budget the run holds, in dollars a month. */
  budget(): number;
  /** Give the run a new budget; the engine's reason when it refused, null when it took it. */
  setBudget(value: number): string | null;
  /** The tier that writes the marketing now. */
  writer(): string;
  setWriter(tier: string): string | null;
  /** Issue the launch; the engine's reason when the run refused it, null when it took it. */
  issueLaunch(): string | null;
  /** Changes whenever the run changes. */
  stamp(): string;
  /** Announce to a screen reader. */
  say(text: string): void;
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

export class MarketPanel {
  private readonly segments = element('ul', undefined, 'segments');
  private readonly rows = new Map<string, { item: HTMLLIElement; words: Text }>();
  private order = '';
  private readonly noSegments = element('p', undefined, 'empty');
  private readonly aware = element('p', undefined, 'aware');
  private readonly awareWords = document.createTextNode('');
  private readonly awareEmpty = element('p', 'No sensor reports the market.', 'empty');
  private readonly budget: PriceControl;
  private readonly writer = element('select');
  private readonly writerNote = element('p', undefined, 'why');
  private readonly news = element('p', undefined, 'new');
  private readonly newWords = document.createTextNode('');
  private readonly under = element('p', undefined, 'under');
  private readonly underWords = document.createTextNode('');
  private readonly button = element('button', 'Launch');
  private readonly reason = element('span', undefined, 'sr-only');
  private readonly launchNote = element('p', undefined, 'why');
  private shown = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly host: MarketHost,
  ) {
    this.segments.setAttribute('aria-label', 'Segments found');
    this.aware.append(this.awareWords);
    this.news.append(this.newWords);
    this.under.append(this.underWords);

    const field = element('input');
    field.id = 'marketing';
    field.type = 'number';
    field.inputMode = 'numeric';
    const label = element('label', 'budget');
    label.htmlFor = field.id;
    const budgetNote = element('p', undefined, 'why');
    budgetNote.setAttribute('role', 'status');
    budgetNote.hidden = true;
    this.budget = new PriceControl(field, MARKETING, {
      value: () => host.budget(),
      set: value => {
        const why = host.setBudget(value);
        if (why === null) host.say(`Marketing budget set to $${value} a month.`);
        return why;
      },
    }, budgetNote, 'Marketing budget');
    const budgetRow = element('p', undefined, 'price');
    budgetRow.append(label, field, element('span', 'a month'));

    this.writer.id = 'writer';
    for (const row of WRITERS) this.writer.append(new Option(row.name, row.name));
    const writerLabel = element('label', 'written by');
    writerLabel.htmlFor = this.writer.id;
    const writerRow = element('p', undefined, 'price');
    writerRow.append(writerLabel, this.writer);
    this.writerNote.setAttribute('role', 'status');
    this.writerNote.hidden = true;
    this.writer.addEventListener('change', () => {
      const why = host.setWriter(this.writer.value);
      writeNote(this.writerNote, why === null ? null : refusedSentence('Written by', why));
      if (why === null) host.say(`Marketing is written by the ${this.writer.value} tier.`);
      else this.writer.value = host.writer();
    });

    this.button.type = 'button';
    this.button.id = 'launch';
    this.button.setAttribute('aria-disabled', 'true');
    this.reason.id = 'launch-why';
    this.launchNote.setAttribute('role', 'status');
    this.launchNote.hidden = true;
    this.button.addEventListener('click', () => this.press());
    const verbs = element('p', undefined, 'verbs');
    verbs.append(this.button, this.reason);

    root.replaceChildren(
      element('h2', 'Market'),
      element('h3', 'Segments'),
      this.segments,
      this.noSegments,
      element('h3', 'Awareness'),
      this.aware,
      this.awareEmpty,
      element('h3', 'Marketing'),
      budgetRow,
      budgetNote,
      writerRow,
      this.writerNote,
      element('h3', 'Launch'),
      this.news,
      this.under,
      verbs,
      this.launchNote,
    );
  }

  /** Draw again when the run changed. */
  render(): void {
    this.budget.render();
    if (document.activeElement !== this.writer && this.writer.value !== this.host.writer()) this.writer.value = this.host.writer();
    const stamp = this.host.stamp();
    if (stamp === this.shown) return;
    this.shown = stamp;
    const seen = this.host.seen();
    this.found(seen);
    const awareness = describeAwareness(seen, this.host.trend());
    setText(this.awareWords, awareness.line);
    this.aware.hidden = awareness.line === '';
    this.aware.title = awareness.age;
    this.awareEmpty.hidden = awareness.line !== '';
    this.launching();
  }

  /** The segments a sensor has found: rows kept by name, written when their words change. */
  private found(seen: readonly Reading[]): void {
    const found = foundSegments(seen);
    this.noSegments.hidden = found.length > 0;
    this.segments.hidden = found.length === 0;
    if (found.length === 0) this.noSegments.textContent = noSegments(seen);
    for (const segment of found) {
      let row = this.rows.get(segment.name);
      if (!row) {
        const item = element('li');
        const words = document.createTextNode('');
        item.append(words);
        row = { item, words };
        this.rows.set(segment.name, row);
      }
      setText(row.words, describeSegment(segment));
    }
    const order = found.map(s => s.name).join(',');
    if (order === this.order) return;
    this.order = order;
    for (const name of [...this.rows.keys()]) if (!found.some(s => s.name === name)) this.rows.delete(name);
    this.segments.replaceChildren(...found.map(s => this.rows.get(s.name)!.item));
  }

  /** What is new since the last launch, and whether the button can be taken. */
  private launching(): void {
    const launch = this.host.launch();
    setText(this.newWords, describeNew(launch));
    const under = underWay(launch);
    setText(this.underWords, under);
    this.under.hidden = under === '';
    if (under !== '' && this.launchNote.classList.contains('done')) writeNote(this.launchNote, null);
    const label = launch.refusal === null ? describeLaunch(launch) : refused('launch', launch.refusal);
    describeWhy(this.button, this.reason, launch.refusal);
    if (this.button.title !== label) {
      this.button.title = label;
      this.button.setAttribute('aria-label', label);
    }
    const disabled = String(launch.refusal !== null);
    if (this.button.getAttribute('aria-disabled') !== disabled) this.button.setAttribute('aria-disabled', disabled);
  }

  private press(): void {
    const launch = this.host.launch();
    if (launch.refusal !== null) {
      const why = refused('launch', launch.refusal);
      writeNote(this.launchNote, why);
      this.host.say(why);
      return;
    }
    const why = this.host.issueLaunch();
    if (why !== null) {
      const sentence = refused('launch', why);
      writeNote(this.launchNote, sentence);
      this.host.say(sentence);
      return;
    }
    this.shown = '';
    this.render();
    // Said beside the button until the launch is under way.
    const said = queuedNote('launch');
    writeNote(this.launchNote, said, true);
    this.host.say(said);
  }
}
