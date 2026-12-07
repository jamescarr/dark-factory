/**
 * The news: one line in the top bar with the last few pieces of outside news, newest first, and the
 * News tab with the last thirty. An outside event opens an incident, so its row has a button that
 * takes the player to that incident in the production band while it is open; a model version or a
 * competitor opens none and its row has no button. Rows are built once per piece of news
 * and kept, and every text node is written only when it changes. Nothing here is hidden truth: an
 * outside event is announced when it lands, so no sensor is needed. It names no part kind.
 */
import type { NewsReading } from '../engine/readings';
import { describeOutside, keepOutside, lineOf, type OutsideNote } from './news';

export interface NewsHost {
  /** Whether an incident is still open. */
  open(incident: number): boolean;
  /** Takes the player to an open incident. */
  show(incident: number): void;
  /** Takes the player to the News tab. */
  tab(): void;
  /** Changes whenever the run changes. */
  stamp(): string;
  /** Announce to a screen reader. */
  say(text: string): void;
}

interface Row {
  readonly item: HTMLLIElement;
  /** The link to the incident the event opened; null for news that opened none. */
  readonly button: HTMLButtonElement | null;
  label: string;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, content?: string, className?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (content !== undefined) el.textContent = content;
  if (className) el.className = className;
  return el;
}

export class NewsPanel {
  private readonly list = element('ol', undefined, 'events');
  private readonly rows = new Map<string, Row>();
  private order = '';
  /** Newest first. */
  private kept: OutsideNote[] = [];
  private told = 0;
  private shown = '';
  private written = '';
  /** Set by the first render: until then what is told is what the page opened on, and nothing in it is announced. */
  private primed = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly line: HTMLButtonElement,
    private readonly host: NewsHost,
  ) {
    this.list.setAttribute('aria-label', 'Outside news, newest first');
    root.replaceChildren(element('h2', 'News'), this.list);
    root.hidden = true;
    line.hidden = true;
    line.addEventListener('click', () => host.tab());
  }

  /** Takes in what the engine announced since the last call, oldest first. */
  tell(news: readonly NewsReading[]): void {
    this.kept = keepOutside(this.kept, news);
    for (const item of news) {
      const note = describeOutside(item);
      if (!note) continue;
      this.told += 1;
      if (this.primed) this.host.say(`${note.when}: ${note.text}`);
    }
  }

  /** Draw again when the run, or what was announced, changed. */
  render(): void {
    const stamp = `${this.host.stamp()}|${this.told}`;
    if (stamp === this.shown) return;
    this.shown = stamp;
    this.primed = true;
    this.root.hidden = this.kept.length === 0;
    this.drawLine();
    if (this.root.hidden) return;
    this.reconcile();
  }

  /** The top bar line: the last few events in one row, cut at the edge of the bar when they are too long. */
  private drawLine(): void {
    const parts = lineOf(this.kept);
    const written = parts.join('\n');
    this.line.hidden = parts.length === 0;
    if (written === this.written) return;
    this.written = written;
    this.line.replaceChildren(...parts.map(part => element('span', part)));
  }

  /** One row for each kept piece of news, newest first; the incident button says whether the incident is still open. */
  private reconcile(): void {
    for (const note of this.kept) {
      let row = this.rows.get(note.key);
      if (!row) {
        row = this.row(note);
        this.rows.set(note.key, row);
      }
      if (!row.button) continue;
      const open = this.host.open(note.incident);
      const label = open ? `Incident ${note.incident}` : `Incident ${note.incident}, closed`;
      if (label === row.label) continue;
      row.label = label;
      row.button.textContent = label;
      row.button.setAttribute('aria-disabled', String(!open));
      row.button.title = open ? `Incident ${note.incident} is open` : `Incident ${note.incident} is closed`;
    }
    const order = this.kept.map(n => n.key).join(',');
    if (order === this.order) return;
    this.order = order;
    const keys = new Set(this.kept.map(n => n.key));
    for (const key of [...this.rows.keys()]) if (!keys.has(key)) this.rows.delete(key);
    this.list.replaceChildren(...this.kept.map(n => this.rows.get(n.key)!.item));
  }

  private row(note: OutsideNote): Row {
    const item = element('li');
    if (note.incident === 0) {
      item.append(element('time', note.when), ' ', element('span', note.text, 'what'));
      return { item, button: null, label: '' };
    }
    const button = element('button');
    button.type = 'button';
    const row: Row = { item, button, label: '' };
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') === 'true') {
        this.host.say(`Incident ${note.incident} is closed.`);
        return;
      }
      this.host.show(note.incident);
    });
    item.append(element('time', note.when), ' ', element('span', note.text, 'what'), ' ', button);
    return row;
  }
}
