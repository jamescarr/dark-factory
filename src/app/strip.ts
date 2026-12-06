/**
 * The clock and the readout. The readout is one cell per reading it is given, in the order given,
 * each written with its unit. It names no reading itself, so a reading added to the engine shows up
 * with no change; the strip adds the clock's two, and the bank line and the score are more readouts.
 * The strip has the clock's two readings and, in the Readings tab, one block per group a placed sensor
 * reports, headed by that sensor's name: a few readings in its line and the rest folded under one
 * control. With no sensor placed the tab has no block.
 */
import type { Reading } from '../engine/readings';
import { clockTime } from './format';
import { foldStrip, written } from './money';
import type { SensorGroup } from './sensors';

interface Cell {
  key: string;
  value: Text;
}

export class Readout {
  private readonly cells: Cell[] = [];

  constructor(private readonly list: HTMLElement) {}

  render(readings: readonly Reading[]): void {
    let at = 0;
    for (const reading of readings) {
      const shown = written(reading);
      const cell = this.cells[at];
      if (cell && cell.key === reading.key) {
        if (cell.value.data !== shown) cell.value.data = shown;
      } else {
        this.drop(at);
        this.cells.push(this.append(reading.key, shown));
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

  private append(key: string, shown: string): Cell {
    const row = document.createElement('div');
    const name = document.createElement('dt');
    const value = document.createElement('dd');
    const node = document.createTextNode(shown);
    name.textContent = key;
    value.append(node);
    row.append(name, value);
    this.list.append(row);
    return { key, value: node };
  }
}

interface Block {
  key: string;
  root: HTMLElement;
  lead: Readout;
  more: HTMLDetailsElement;
  fold: Readout;
}

function build(group: SensorGroup): Block {
  const root = document.createElement('div');
  root.className = 'group';
  const heading = document.createElement('h2');
  const label = document.createElement('span');
  label.className = 'group-name';
  label.textContent = group.sensor;
  const reports = document.createElement('span');
  reports.className = 'group-reports';
  reports.textContent = group.group;
  heading.append(label, ' ', reports);
  const lead = document.createElement('dl');
  lead.className = 'readings';
  const more = document.createElement('details');
  more.className = 'more';
  const summary = document.createElement('summary');
  summary.textContent = `More from ${group.sensor}`;
  const folded = document.createElement('dl');
  folded.className = 'readings';
  more.append(summary, folded);
  root.append(heading, lead, more);
  return { key: group.key, root, lead: new Readout(lead), more, fold: new Readout(folded) };
}

export class Strip {
  private readonly blocks: Block[] = [];

  constructor(
    private readonly day: HTMLElement,
    private readonly time: HTMLElement,
    private readonly groups: HTMLElement,
  ) {}

  /** The clock from `clock`, and a block for each of `groups` in order; a block whose sensor is gone is removed. */
  render(clock: readonly Reading[], groups: readonly SensorGroup[]): void {
    for (const reading of clock) {
      if (reading.key === 'day') set(this.day, `Day ${written(reading)}`);
      else if (reading.key === 'minute') set(this.time, clockTime(reading.value));
    }
    groups.forEach((group, at) => {
      if (this.blocks[at]?.key !== group.key) {
        this.drop(at);
        const block = build(group);
        this.blocks.push(block);
        this.groups.append(block.root);
      }
      const block = this.blocks[at]!;
      const { view, fold } = foldStrip(group.readings);
      block.lead.render(view);
      block.fold.render(fold);
      block.more.hidden = fold.length === 0;
    });
    this.drop(groups.length);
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
