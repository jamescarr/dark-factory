/**
 * The note beside an item the player points at or has chosen: what it is, where it is and the few
 * facts a player may know of it. Built from the item's readings, so it shows nothing the readings
 * interface did not give. It never takes the pointer.
 */
import type { Reading } from '../engine/readings';
import { text } from './format';
import { describeItem, type ItemNote } from './items';

/** Screen pixels between the glyph and the note. */
const OFFSET = 14;

export class ItemTip {
  private note: ItemNote | null = null;
  private shown = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly stage: HTMLElement,
    private readonly nameOf: (part: number) => string,
  ) {
    root.hidden = true;
  }

  /** The note as one line, for a status announcement; empty when nothing is shown. */
  get summary(): string {
    return this.note ? `${this.note.title}. ${this.note.where}.` : '';
  }

  /** Show the item whose readings these are, above the glyph at (x, y) on the stage; hide the note when they say nothing. */
  show(readings: readonly Reading[], x: number, y: number): void {
    const note = describeItem(readings, this.nameOf);
    this.note = note;
    if (!note) {
      this.hide();
      return;
    }
    const key = JSON.stringify(note);
    if (key !== this.shown) {
      this.shown = key;
      const title = document.createElement('p');
      const where = document.createElement('p');
      const facts = document.createElement('dl');
      title.className = 'title';
      title.textContent = note.title;
      where.textContent = note.where;
      for (const fact of note.facts) {
        const row = document.createElement('div');
        const name = document.createElement('dt');
        const value = document.createElement('dd');
        name.textContent = fact.key;
        value.textContent = text(fact.value);
        row.append(name, value);
        facts.append(row);
      }
      this.root.replaceChildren(title, where, facts);
    }
    this.root.hidden = false;
    const room = this.stage.getBoundingClientRect();
    const own = this.root.getBoundingClientRect();
    const above = y - OFFSET - own.height;
    const top = above >= 0 ? above : y + OFFSET;
    this.root.style.left = `${Math.max(0, Math.min(x - own.width / 2, room.width - own.width))}px`;
    this.root.style.top = `${Math.max(0, Math.min(top, room.height - own.height))}px`;
  }

  hide(): void {
    this.note = null;
    this.shown = '';
    this.root.hidden = true;
  }
}
