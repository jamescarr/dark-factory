/**
 * The sweep: every layout marked `compared`, run for the same days on the same seed at each of three
 * pinned sizes, and ranked by margin at each size. A factory that works at one size loses to another
 * at the next, so the front changes with the size. A layout that earned nothing has no margin and
 * ranks below every layout that did, by what it lost. Only numbers are printed.
 */
import type { Bot } from './bot';
import { fingerprint } from './draw';
import type { Layout } from './layout';
import { LAYOUTS } from './layouts';
import { runOne } from './play';
import type { Rules } from './rules';
import { formatDigest } from './run';
import { marginOf, scaleTierOf } from './scores';

/** The users pinned for each size the sweep runs at. */
export const SWEEP_SIZES: readonly number[] = [100, 2000, 20000];

/** How many layouts each size prints. */
const FRONT = 3;

/** The layouts marked for comparison, in registry order. */
export const comparedLayouts = (): Layout[] => LAYOUTS.filter(layout => layout.compared === true);

export interface SweepOptions {
  readonly bot: Bot;
  readonly days: number;
  readonly seed: number;
  /** The layouts to run; the compared ones when absent. */
  readonly layouts?: readonly Layout[];
  /** The users to pin, one size each; `SWEEP_SIZES` when absent. */
  readonly sizes?: readonly number[];
}

/** What one layout did at one size. */
export interface Outcome {
  readonly layout: string;
  /** Revenue less cost as a share of revenue; null while the run earned nothing. */
  readonly margin: number | null;
  /** Revenue less cost, in dollars. */
  readonly net: number;
  /** The scale tier the run reached; 0 for none. */
  readonly tier: number;
}

/** Best first: a margin beats no margin, a larger margin beats a smaller one, and among equals the larger net wins. */
export function byMargin(a: Outcome, b: Outcome): number {
  if (a.margin !== null && b.margin !== null && a.margin !== b.margin) return b.margin - a.margin;
  if ((a.margin === null) !== (b.margin === null)) return a.margin === null ? 1 : -1;
  return b.net - a.net;
}

const percent = (margin: number | null) => (margin === null ? 'none' : `${Math.round(margin * 100)}%`);

/** The outcome of every compared layout at each size, ranked best first at each size, and whether every run's save replays. */
export function sweepOutcomes(rules: Rules, { bot, days, seed, layouts = comparedLayouts(), sizes: pinned = SWEEP_SIZES }: SweepOptions): { sizes: { users: number; ranked: Outcome[] }[]; digest: number; replayMatches: boolean } {
  let digest = 0;
  let replayMatches = true;
  const sizes = pinned.map(users => {
    const ranked = layouts.map((layout): Outcome => {
      const one = runOne(rules, { layout, bot, days, seed, users });
      const { money } = one.run.world;
      digest = fingerprint(formatDigest(one.run.digest), digest);
      replayMatches &&= one.replayMatches;
      return { layout: layout.name, margin: marginOf(one.run.world), net: money.revenue - money.cost, tier: scaleTierOf(one.run.world) };
    });
    return { users, ranked: ranked.sort(byMargin) };
  });
  return { sizes, digest, replayMatches };
}

/**
 * The sweep as `key: value` lines. For each size a `tier:` line with the users pinned, then the
 * layouts with the best margin, then how many of the compared layouts lost money; it ends with
 * `digest:` and `replay:` as `play` does.
 */
export function sweep(rules: Rules, options: SweepOptions): { lines: string[]; replayMatches: boolean } {
  const { sizes, digest, replayMatches } = sweepOutcomes(rules, options);
  const lines = [`bot: ${options.bot.name}`, `days: ${options.days}`, `seed: ${options.seed}`, `layouts compared: ${sizes[0]?.ranked.length ?? 0}`];
  for (const { users, ranked } of sizes) {
    lines.push('', `tier: ${users}`);
    ranked.slice(0, FRONT).forEach((outcome, i) => {
      lines.push(`  ${i + 1}. ${outcome.layout}: margin ${percent(outcome.margin)}, net ${Math.round(outcome.net)}, scale tier ${outcome.tier}`);
    });
    lines.push(`  losing money: ${ranked.filter(outcome => outcome.net < 0).length} of ${ranked.length}`);
  }
  lines.push('', `digest: ${formatDigest(digest)}`, `replay: ${replayMatches ? 'match' : 'differs'}`);
  return { lines, replayMatches };
}
