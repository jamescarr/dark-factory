/**
 * Advice. A worker row may list an `advice` signal input. A part whose row `advises` has one signal
 * output, `advice`, and a `tier` setting that names a model tier. While it is wired to a worker's
 * `advice` input it sends that tier's reach down the wire (see `systems/advice.ts`), and every run
 * the worker starts is lifted and billed:
 *
 *   lift   the run's reach grows by `lift` of the gap between the advisor's reach and the worker's,
 *          so the advice counts only where the advisor reaches further; with no gap it lifts nothing
 *   bill   each run bills the advisor `tokens` times the price of one run on its tier's worker row,
 *          gap or no gap, to the advisor's own kind
 *
 * Nothing here names a part kind: the row says it advises, and the setting says by which tier.
 *
 * Placeholder numbers until the balance bullet.
 */
import type { Station } from './factory';
import type { PartRow, PortRow, SettingRow } from './part';
import type { World } from './world';

/** The signal input of a worker, and the output of an advisor, that a wire joins. */
export const ADVICE: PortRow = { name: 'advice', dir: 'in', carries: 'signal', queue: 1 };

/** The model tier an advisor advises with. Each option names the tier of a worker row. */
export const TIER: SettingRow = { name: 'tier', min: 0, max: 2, step: 1, value: 2, options: ['cheap', 'mid', 'top'] };

/** Every number is a placeholder until a balance bullet tunes it. */
export const ADVISE = {
  /** The share of the gap between the advisor's reach and the worker's that a run's reach gains. */
  lift: 0.6,
  /** What one run bills the advisor, as a share of the price of a run on its tier's worker row. */
  tokens: 0.4,
} as const;

/** The worker row of the tier an advisor's `tier` setting names; undefined when no row has it. */
function tierRow(world: World, advisor: Station): PartRow | undefined {
  const tier = TIER.options![advisor.settings[TIER.name] ?? TIER.value];
  for (const row of world.rules.parts.values()) if (row.model?.tier === tier) return row;
  return undefined;
}

/** The reach an advisor sends: that of the tier it advises with. */
export function reachOf(world: World, advisor: Station): number {
  return tierRow(world, advisor)?.model?.reach ?? 0;
}

/** What each advisor wired to the worker's `advice` input bills for one run: its kind and its tokens. */
export function bills(world: World, worker: Station): { readonly kind: string; readonly tokens: number }[] {
  const out: { kind: string; tokens: number }[] = [];
  if (!worker.row.model) return out;
  for (const wire of world.wires.values()) {
    if (wire.carries !== 'signal' || wire.toPort !== ADVICE.name || world.stations.get(wire.to) !== worker) continue;
    const advisor = world.stations.get(wire.from);
    if (!advisor?.row.advises) continue;
    out.push({ kind: advisor.row.kind, tokens: ADVISE.tokens * (tierRow(world, advisor)?.cost ?? 0) });
  }
  return out;
}

/** What every advisor wired to the worker bills for one run, in all. */
export function billed(world: World, worker: Station): number {
  let tokens = 0;
  for (const bill of bills(world, worker)) tokens += bill.tokens;
  return tokens;
}

/** The reach of a run whose worker reaches `reach` when the best advisor wired to it reaches `advice` (0 when none is). */
export function lifted(reach: number, advice: number): number {
  return reach + ADVISE.lift * Math.max(0, advice - reach);
}
