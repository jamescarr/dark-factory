/**
 * Competitors. When a `competitor` event lands (see `systems/deck.ts`) the request in the backlog
 * that users seem to want most loses most of its true value: it keeps the row's `keeps` share, to
 * two decimals and never below a hundredth. The request keeps its number, so a ticket and a change
 * made from it afterwards, and the feature that ships from them, carry the lowered value (see
 * `systems/market.ts`, which hears the `request` event `devalued`). A request that a competitor has
 * already taken from is not taken from twice: the next one lands on the next most wanted.
 *
 * Only a request users want at all can be taken, so the player's own ideas, which nobody asked
 * for yet, are safe, and with an empty backlog the event lands on nothing. What was lost is hidden
 * truth: `value lost to competitors` is a reading no sensor reports.
 *
 * Placeholder numbers until the balance bullet.
 */
import { DECK } from '../deck';
import { checkOutside, type OutsideRow } from '../outside';
import { backlog } from '../request';
import type { System } from '../system';
import { emit, type World } from '../world';

/** The least a request is worth once a competitor has shipped it: a hundredth, so it stays above 0. */
const FLOOR = 0.01;

interface Competitors {
  /** The requests a competitor has taken value from. */
  readonly hit: Set<number>;
  /** What competitors have taken, in total. */
  lost: number;
}

const hundredths = (n: number): number => Math.round(n * 100) / 100;

function tuningOf(rows: readonly OutsideRow[]): Record<string, number> {
  const flat: Record<string, number> = {};
  for (const { kind, competitor } of rows) if (competitor) flat[`${kind}.keeps`] = competitor.keeps;
  return flat;
}

/** The request in the backlog users seem to want most, the oldest among equals, that no competitor has taken from; null when there is none. */
function top(world: World, state: Competitors): number | null {
  let best: { id: number; wanted: number } | null = null;
  for (const request of backlog(world)) {
    if (!(request.wanted > 0) || state.hit.has(request.id)) continue;
    if (best === null || request.wanted > best.wanted) best = { id: request.id, wanted: request.wanted };
  }
  return best?.id ?? null;
}

export function competitorsOf(rows: readonly OutsideRow[]): System<Competitors> {
  rows.forEach(checkOutside);
  const byKind = new Map(rows.flatMap(row => (row.competitor ? [[row.kind, row.competitor] as const] : [])));

  return {
    name: 'competitors',
    tuning: tuningOf(rows),
    init: () => ({ hit: new Set(), lost: 0 }),
    on(world, state, event) {
      switch (event.kind) {
        case 'competitor': {
          const row = byKind.get(event.data.event as string);
          const id = row ? top(world, state) : null;
          if (!row || id === null) return;
          const request = world.items.get(id);
          if (request?.type !== 'request') return;
          const value = Math.min(request.value, Math.max(FLOOR, hundredths(request.value * row.keeps)));
          const lost = hundredths(request.value - value);
          state.hit.add(id);
          state.lost = hundredths(state.lost + lost);
          world.items.set(id, { ...request, value });
          emit(world, 'request', { op: 'devalued', id, value, lost });
        }
      }
    },
    readings: (_world, state) => [{ key: 'value lost to competitors', value: state.lost }],
  };
}

export const competitors = competitorsOf(DECK);
