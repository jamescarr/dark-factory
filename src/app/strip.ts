/**
 * The clock and the readout. The readout is one cell per reading it is given, in the order given,
 * each written with its unit. It names no reading itself, so a reading added to the engine shows up
 * with no change; the strip adds the clock's two, and the score is another readout. The top bar's
 * readings sit in slots of their own, which keep their width whatever they show.
 * The strip has the clock's two readings and, in the Readings tab, one instrument per placed sensor:
 * its icon and name, how late and how rough it reads and what it bills, then a few of its readings in
 * its line, each with how old it is, and the rest folded under one control. The stocks it reports
 * (codebase size, debt, knowledge freshness) come first, each as a gauge: a bar, the number and how old
 * it is. A sensor that is removed takes its instrument away at once. With no sensor placed the tab has
 * no instrument and so no gauge.
 */
import type { Reading } from '../engine/readings';
import { ago, clockTime } from './format';
import { iconSvg } from './icon-draw';
import { foldStrip, written, type BarSlot } from './money';
import type { Instrument } from './sensors';
import type { StockGauge } from './stocks';

interface Cell {
  key: string;
  value: Text;
  /** How old the number is, when the readout shows ages. */
  age: Text | null;
}

export class Readout {
  private readonly cells: Cell[] = [];

  /** With `ages` set, each number is followed by how old it is. */
  constructor(
    private readonly list: HTMLElement,
    private readonly ages = false,
  ) {}

  render(readings: readonly Reading[]): void {
    let at = 0;
    for (const reading of readings) {
      const shown = written(reading);
      const old = this.ages && reading.age !== undefined ? ago(reading.age) : '';
      const cell = this.cells[at];
      if (cell && cell.key === reading.key) {
        if (cell.value.data !== shown) cell.value.data = shown;
        if (cell.age && cell.age.data !== old) cell.age.data = old;
      } else {
        this.drop(at);
        this.cells.push(this.append(reading.key, shown, old));
      }
      at++;
    }
    this.drop(at);
  }

  /** Remove every cell from position `from` on. */
  private drop(from: number): void {
    if (from >= this.cells.length) return;
    this.cells.length = from;
    while (this.list.children.length > from) this.list.lastElementChild?.remove();
  }

  private append(key: string, shown: string, old: string): Cell {
    const row = document.createElement('div');
    const name = document.createElement('dt');
    const value = document.createElement('dd');
    const node = document.createTextNode(shown);
    name.textContent = key;
    value.append(node);
    let age: Text | null = null;
    if (this.ages) {
      const span = document.createElement('span');
      span.className = 'age';
      age = document.createTextNode(old);
      span.append(age);
      value.append(' ', span);
    }
    row.append(name, value);
    this.list.append(row);
    return { key, value: node, age };
  }
}

/**
 * The top bar's readings: one cell per slot, built once and kept, each as wide as its widest value,
 * so a value that appears or grows moves nothing beside it. A slot with nothing to show keeps its
 * room and shows nothing.
 */
export class Slots {
  private readonly cells: { row: HTMLElement; value: Text }[];

  constructor(list: HTMLElement, slots: readonly BarSlot[]) {
    this.cells = slots.map(slot => {
      const row = document.createElement('div');
      const name = document.createElement('dt');
      const value = document.createElement('dd');
      const node = document.createTextNode('');
      name.textContent = slot.key;
      // A pixel over the characters' width, so rounding in the font never lets the widest value grow its slot.
      value.style.minWidth = `calc(${slot.width}ch + 1px)`;
      value.append(node);
      row.append(name, value);
      list.append(row);
      return { row, value: node };
    });
    this.render(slots);
  }

  /** `slots` in the order the cells were built with. */
  render(slots: readonly BarSlot[]): void {
    slots.forEach((slot, at) => {
      const cell = this.cells[at]!;
      if (cell.value.data !== slot.shown) cell.value.data = slot.shown;
      const visibility = slot.shown === '' ? 'hidden' : '';
      if (cell.row.style.visibility !== visibility) cell.row.style.visibility = visibility;
    });
  }
}

interface Meter {
  key: string;
  root: HTMLElement;
  fill: HTMLElement;
  value: Text;
  age: Text;
}

/** One meter per stock gauge it is given, in the order given. A meter keeps its element while its stock stays at its place. */
export class Gauges {
  private readonly meters: Meter[] = [];

  constructor(private readonly list: HTMLElement) {}

  render(gauges: readonly StockGauge[]): void {
    gauges.forEach((gauge, at) => {
      if (this.meters[at]?.key !== gauge.key) {
        this.drop(at);
        this.meters.push(this.append(gauge.key));
      }
      const meter = this.meters[at]!;
      const percent = Math.round(gauge.fill * 100);
      const old = gauge.age === undefined ? '' : ago(gauge.age);
      const width = `${percent}%`;
      if (meter.fill.style.width !== width) meter.fill.style.width = width;
      if (meter.value.data !== gauge.shown) meter.value.data = gauge.shown;
      if (meter.age.data !== old) meter.age.data = old;
      meter.root.setAttribute('aria-valuenow', String(percent));
      meter.root.setAttribute('aria-valuetext', old === '' ? gauge.shown : `${gauge.shown}, ${old}`);
    });
    this.drop(gauges.length);
    this.list.hidden = gauges.length === 0;
  }

  private drop(from: number): void {
    if (from >= this.meters.length) return;
    for (const meter of this.meters.splice(from)) meter.root.remove();
  }

  private append(key: string): Meter {
    const root = document.createElement('div');
    root.className = 'stock';
    root.setAttribute('role', 'meter');
    root.setAttribute('aria-label', key);
    root.setAttribute('aria-valuemin', '0');
    root.setAttribute('aria-valuemax', '100');
    const name = document.createElement('span');
    name.className = 'stock-name';
    name.textContent = key;
    const track = document.createElement('span');
    track.className = 'stock-track';
    const fill = document.createElement('span');
    fill.className = 'stock-fill';
    track.append(fill);
    const reading = document.createElement('span');
    reading.className = 'stock-value';
    const value = document.createTextNode('');
    const age = document.createTextNode('');
    const old = document.createElement('span');
    old.className = 'age';
    old.append(age);
    reading.append(value, ' ', old);
    root.append(name, track, reading);
    this.list.append(root);
    return { key, root, fill, value, age };
  }
}

interface Block {
  key: string;
  root: HTMLElement;
  late: HTMLElement;
  spread: HTMLElement;
  bill: HTMLElement;
  stocks: Gauges;
  lead: Readout;
  more: HTMLDetailsElement;
  fold: Readout;
}

function build(instrument: Instrument): Block {
  const root = document.createElement('div');
  root.className = 'group instrument';
  root.dataset.instrument = instrument.key;
  const heading = document.createElement('h2');
  const icon = document.createElement('span');
  icon.className = 'instrument-icon';
  icon.append(iconSvg(instrument.icon, 20));
  const label = document.createElement('span');
  label.className = 'group-name';
  label.textContent = instrument.name;
  const reports = document.createElement('span');
  reports.className = 'group-reports';
  reports.textContent = instrument.reports;
  heading.append(icon, label, ' ', reports);
  const meta = document.createElement('p');
  meta.className = 'instrument-meta';
  const late = document.createElement('span');
  const spread = document.createElement('span');
  const bill = document.createElement('span');
  meta.append(late, spread, bill);
  const stocks = document.createElement('div');
  stocks.className = 'stocks';
  stocks.hidden = true;
  const lead = document.createElement('dl');
  lead.className = 'readings';
  const more = document.createElement('details');
  more.className = 'more';
  const summary = document.createElement('summary');
  summary.textContent = `More from ${instrument.name}`;
  const folded = document.createElement('dl');
  folded.className = 'readings';
  more.append(summary, folded);
  root.append(heading, meta, stocks, lead, more);
  return { key: instrument.key, root, late, spread, bill, stocks: new Gauges(stocks), lead: new Readout(lead, true), more, fold: new Readout(folded, true) };
}

export class Strip {
  private readonly blocks: Block[] = [];

  constructor(
    private readonly day: HTMLElement,
    private readonly time: HTMLElement,
    private readonly groups: HTMLElement,
  ) {}

  /** The clock from `clock`, and an instrument for each of `instruments` in order; one whose sensor is gone is removed. */
  render(clock: readonly Reading[], instruments: readonly Instrument[]): void {
    for (const reading of clock) {
      if (reading.key === 'day') set(this.day, `Day ${written(reading)}`);
      else if (reading.key === 'minute') set(this.time, clockTime(reading.value));
    }
    instruments.forEach((instrument, at) => {
      if (this.blocks[at]?.key !== instrument.key) {
        this.drop(at);
        const block = build(instrument);
        this.blocks.push(block);
        this.groups.append(block.root);
      }
      const block = this.blocks[at]!;
      set(block.late, instrument.late);
      set(block.spread, instrument.spread);
      block.spread.hidden = instrument.spread === '';
      set(block.bill, instrument.bill);
      block.stocks.render(instrument.stocks);
      const { view, fold } = foldStrip(instrument.readings);
      block.lead.render(view);
      block.fold.render(fold);
      block.more.hidden = fold.length === 0;
    });
    this.drop(instruments.length);
  }

  /** Remove every block from position `from` on. */
  private drop(from: number): void {
    if (from >= this.blocks.length) return;
    for (const block of this.blocks.splice(from)) block.root.remove();
  }
}

function set(el: HTMLElement, shown: string): void {
  if (el.textContent !== shown) el.textContent = shown;
}
