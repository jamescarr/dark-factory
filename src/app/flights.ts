/**
 * Items riding a belt. The engine moves an item into the next queue in one minute; the board
 * shows it riding its wire for a moment of the time the clock has run, and the queue shows it only once it lands.
 * No DOM, no clock of its own: the caller says what time it is, and holds it still while the clock is paused.
 */
import type { ItemType } from '../engine/item';

/** Placeholders until the balance bullet: how long, in milliseconds, an item is seen on its wire, and how many are tracked at once. */
export const FLIGHT = { ms: 450, max: 64 } as const;

export interface Flying {
  readonly item: number;
  readonly type: ItemType;
  readonly wire: number;
}

export interface InFlight extends Flying {
  /** 0 at the output, 1 at the input. */
  readonly progress: number;
}

export class Flights {
  private list: (Flying & { start: number })[] = [];

  /** Starts a flight for each arrival. An item flies once at a time; the newest flights are kept when there are too many. */
  launch(arrivals: readonly Flying[], now: number): void {
    for (const arrival of arrivals) {
      this.list = this.list.filter(f => f.item !== arrival.item);
      this.list.push({ item: arrival.item, type: arrival.type, wire: arrival.wire, start: now });
    }
    if (this.list.length > FLIGHT.max) this.list.splice(0, this.list.length - FLIGHT.max);
  }

  /** The flights still under way at `now`; those that have landed are dropped. */
  active(now: number): InFlight[] {
    this.list = this.list.filter(f => now - f.start < FLIGHT.ms);
    return this.list.map(f => ({ item: f.item, type: f.type, wire: f.wire, progress: Math.max(0, now - f.start) / FLIGHT.ms }));
  }
}
