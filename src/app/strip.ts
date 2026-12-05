/**
 * The clock and the readout. The readout is one cell per reading it is given, in the order given,
 * each written with its unit. It names no reading itself, so a reading added to the engine shows up
 * with no change; the strip adds the clock's two, and the bank line is a second readout.
 */
import type { Reading } from '../engine/readings';
import { written } from './money';

function clockTime(value: number | string): string {
  if (typeof value !== 'number') return String(value);
  const hours = Math.floor(value / 60);
  return `${String(hours).padStart(2, '0')}:${String(value - hours * 60).padStart(2, '0')}`;
}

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

export class Strip {
  private readonly readout: Readout;

  constructor(
    private readonly day: HTMLElement,
    private readonly time: HTMLElement,
    list: HTMLElement,
  ) {
    this.readout = new Readout(list);
  }

  render(readings: readonly Reading[]): void {
    const rest: Reading[] = [];
    for (const reading of readings) {
      if (reading.key === 'day') set(this.day, `Day ${written(reading)}`);
      else if (reading.key === 'minute') set(this.time, clockTime(reading.value));
      else rest.push(reading);
    }
    this.readout.render(rest);
  }
}

function set(el: HTMLElement, shown: string): void {
  if (el.textContent !== shown) el.textContent = shown;
}
