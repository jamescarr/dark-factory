/**
 * The readout strip: the clock and one cell per reading the engine returns, in the order it
 * returns them. It names no reading itself apart from the clock's two, so a reading added to the
 * engine shows up here with no change.
 */
import type { Reading } from '../engine/readings';

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

function text(value: number | string): string {
  return typeof value === 'number' ? NUMBER.format(value) : value;
}

function clockTime(value: number | string): string {
  if (typeof value !== 'number') return String(value);
  const hours = Math.floor(value / 60);
  return `${String(hours).padStart(2, '0')}:${String(value - hours * 60).padStart(2, '0')}`;
}

interface Cell {
  key: string;
  value: Text;
}

export class Strip {
  private readonly cells: Cell[] = [];

  constructor(
    private readonly day: HTMLElement,
    private readonly time: HTMLElement,
    private readonly list: HTMLElement,
  ) {}

  render(readings: readonly Reading[]): void {
    let at = 0;
    for (const { key, value } of readings) {
      if (key === 'day') {
        set(this.day, `Day ${text(value)}`);
        continue;
      }
      if (key === 'minute') {
        set(this.time, clockTime(value));
        continue;
      }
      const shown = text(value);
      const cell = this.cells[at];
      if (cell && cell.key === key) {
        if (cell.value.data !== shown) cell.value.data = shown;
      } else {
        this.drop(at);
        this.cells.push(this.append(key, shown));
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

function set(el: HTMLElement, shown: string): void {
  if (el.textContent !== shown) el.textContent = shown;
}
