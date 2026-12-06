/**
 * The mark the pieces of one plan share. A bar runs over each unbroken run of pieces of a plan in
 * a line, so a plan reads as a bracket and not as a colour; a plan that has gone stale has an amber
 * bar and says stale over it where there is room. Pointing at a piece, or choosing it with the
 * keyboard, lights the rest of its plan: its bars turn cyan and name the plan, and its pieces are
 * ringed. Pure: spots in, bars and numbers out. It reads nothing of an item but its plan mark.
 */
import { ITEM, type Spot } from './items';

/** Placeholders until the balance bullet, in world pixels: how far above the line a bar rides. */
export const PLAN_MARK = { lift: 8.5 } as const;

/** A bar over the unbroken pieces of one plan in one line. */
export interface PlanBar {
  readonly plan: number;
  readonly stale: boolean;
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
  /** There is room over the bar for a word. The work in a part sits against its body, which has none. */
  readonly room: boolean;
}

/**
 * One bar for each run of neighbouring spots of one plan in one line. A join writes its own count
 * and has no bar. Spots come in the order they were laid, which is line by line.
 */
export function planBars(spots: readonly Spot[]): PlanBar[] {
  const bars: PlanBar[] = [];
  let run: Spot[] = [];
  const close = () => {
    const first = run[0];
    if (!first?.plan) return;
    const xs = run.map(s => s.x);
    const reach = ITEM.size / 2 + 1;
    bars.push({ plan: first.plan.id, stale: first.plan.stale, x0: Math.min(...xs) - reach, x1: Math.max(...xs) + reach, y: first.y - PLAN_MARK.lift, room: first.place !== 'in work' });
  };
  for (const spot of spots) {
    const last = run[run.length - 1];
    if (last && last.part === spot.part && last.port === spot.port && last.place === spot.place && last.plan?.id === spot.plan?.id) {
      run.push(spot);
      continue;
    }
    close();
    run = spot.plan && spot.place !== 'joining' ? [spot] : [];
  }
  close();
  return bars;
}

/** The plan of item `id`, as the board draws it now, or null when it is not a piece of one. */
export function planOf(spots: readonly Spot[], id: number): number | null {
  return spots.find(s => s.id === id)?.plan?.id ?? null;
}

/** The items of plan `plan`, wherever the board draws them. */
export function piecesOf(spots: readonly Spot[], plan: number): Set<number> {
  return new Set(spots.filter(s => s.plan?.id === plan).map(s => s.id));
}

/** What a bar says over itself: the plan when it is lit, and stale when it is; nothing where there is no room. */
export function barWords(bar: PlanBar, lit: boolean): string {
  if (!bar.room) return '';
  const words = [...(lit ? [`plan ${bar.plan}`] : []), ...(bar.stale ? ['stale'] : [])];
  return words.join(' ');
}
