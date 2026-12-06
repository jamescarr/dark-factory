/**
 * The deck: outside events dealt from the seed. Whether a row lands on a day, and the minute it
 * lands, are draws keyed by the row's kind and the day, so the same seed deals the same events on
 * the same days and minutes whatever the player built and whichever other systems are registered.
 * The system only emits events and changes nothing else: an `outside` event for a row that opens an
 * incident, a `model` event for a row of the model market (see `versions.ts`), and a `competitor` event
 * for a row in which a competitor ships (see `systems/competitors.ts`); the last two open none.
 */
import { CLOCK, dayOf, minuteOfDay } from '../clock';
import { DECK } from '../deck';
import { draw, drawKey } from '../draw';
import type { OutsideRow } from '../outside';
import type { System } from '../system';
import { emit } from '../world';

interface Landing {
  readonly day: number;
  readonly minute: number;
  readonly kind: string;
}

interface DeckState {
  /** The day `due` was dealt for. */
  day: number;
  /** Today's landings in minute order. */
  due: Landing[];
  /** How many of `due` have landed. */
  next: number;
  landed: Landing[];
}

export function deckOf(rows: readonly OutsideRow[]): System<DeckState> {
  const keys = rows.map(row => ({
    row,
    lands: drawKey(`deck.lands.${row.kind}`),
    minute: drawKey(`deck.minute.${row.kind}`),
  }));
  const market = new Set(rows.filter(row => row.market).map(row => row.kind));
  const competitor = new Set(rows.filter(row => row.competitor).map(row => row.kind));
  const dealt = (seed: number, day: number): Landing[] => {
    const list: Landing[] = [];
    for (const { row, lands, minute } of keys) {
      if (draw(seed, lands, day) >= row.perDay) continue;
      list.push({ day, minute: Math.floor(draw(seed, minute, day) * CLOCK.minutesPerDay), kind: row.kind });
    }
    // Array.prototype.sort is stable: events in one minute keep the registry's order.
    return list.sort((a, b) => a.minute - b.minute);
  };

  return {
    name: 'deck',
    tuning: Object.fromEntries(rows.map(row => [`${row.kind}.perDay`, row.perDay])),
    init: () => ({ day: -1, due: [], next: 0, landed: [] }),
    tick(world, state) {
      const day = dayOf(world.t);
      if (day !== state.day) {
        state.day = day;
        state.due = dealt(world.seed, day);
        state.next = 0;
      }
      const minute = minuteOfDay(world.t);
      while (state.next < state.due.length && state.due[state.next]!.minute <= minute) {
        const landing = state.due[state.next++]!;
        // The deal does not depend on the switch: with the deck off the day is dealt and nothing lands.
        if (!world.outside.dealt) continue;
        if (market.has(landing.kind)) {
          emit(world, 'model', { event: landing.kind });
          continue;
        }
        if (competitor.has(landing.kind)) {
          emit(world, 'competitor', { event: landing.kind });
          continue;
        }
        state.landed.push(landing);
        emit(world, 'outside', { event: landing.kind });
      }
    },
    readings(_world, state) {
      const { landed } = state;
      const value = landed.length === 0 ? '0' : `${landed.length} (${landed.map(l => `day ${l.day} ${l.kind}`).join(', ')})`;
      return [{ key: 'outside events', value }];
    },
  };
}

export const deck = deckOf(DECK);
