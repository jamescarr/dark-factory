/**
 * Agents update the backlog. A worker whose `tools` input reads `write` access (see `tracker.ts`)
 * keeps the backlog up to date:
 *
 *   done        a change it ran that goes live is marked done.
 *   follow-ups  for each hidden defect in that change that it notices, at a seeded rate by its
 *               model tier, it files a request of kind bug, or debt for a maintainability
 *               defect, wanted as much as it is worth and clear (the fault is known).
 *   duplicates  it judges each collected request once, as it arrives. A request that repeats an
 *               earlier one is closed at the detection rate; one that does not is closed anyway at
 *               the wrong-closure rate, and what it was worth is never built. Which was which is
 *               hidden truth.
 *   injection   write access joins the lethal trifecta. A request that carries a hidden
 *               instruction, which a writer takes from the backlog, may make it close or change
 *               other items waiting there. A request the `guardrail` turned away is not taken (see
 *               `tracker.ts`), and a placed part that contains makes the injection harmless.
 *
 * `systems/backlog.ts` does it. Nothing here names a part kind. Placeholder numbers until the
 * balance bullet.
 */
import { dayOf } from './clock';
import { draw, drawKey } from './draw';
import { BUG, DEBT, FULL_CLARITY, QUALITY, type Kind, type QualityField } from './item';
import { valueOf, wantedOf, type Filing } from './request';
import type { World } from './world';

export const BACKLOG = {
  /** The share of the requests that repeat an earlier one that a writer closes. */
  detects: 0.6,
  /** The share of the requests that repeat none that a writer closes all the same. */
  wrongly: 0.03,
  /** The chance that an injected request a writer takes makes it act on the backlog. */
  acts: 0.5,
  /** How many other items it acts on. */
  edits: 2,
  /** The chance that an act on an item closes it; otherwise the item is changed. */
  closes: 0.5,
  /** The share of its clarity that a changed item keeps. */
  muddle: 0.5,
};

/** The chance that a writer on each model tier notices a hidden defect in its own change, by tier name. */
export const NOTICES: Readonly<Record<string, number>> = { cheap: 0.2, mid: 0.4, top: 0.6 };

/** `BACKLOG` and `NOTICES` as one flat table of numbers, for the save revision. */
export const BACKLOG_TUNING: Readonly<Record<string, number>> = {
  ...BACKLOG,
  ...Object.fromEntries(Object.entries(NOTICES).map(([tier, rate]) => [`notices.${tier}`, rate] as const)),
};

const NOTICE = drawKey('backlog.notices');
const DETECT = drawKey('backlog.detects');
const WRONG = drawKey('backlog.wrongly');
const ACT = drawKey('backlog.acts');
const TARGET = drawKey('backlog.target');
const CLOSE = drawKey('backlog.closes');

/** True when a writer on `tier` notices the defect in `field` of change `change`. */
export function notices(seed: number, change: number, field: QualityField, tier: string): boolean {
  return draw(seed, NOTICE, change, QUALITY.indexOf(field)) < NOTICES[tier]!;
}

/** True when a writer closes request `id`, which repeats an earlier one when `duplicate`. */
export function judges(seed: number, id: number, duplicate: boolean): boolean {
  return draw(seed, duplicate ? DETECT : WRONG, id) < (duplicate ? BACKLOG.detects : BACKLOG.wrongly);
}

/** True when the injected request `id` that a writer took makes it act on the backlog. */
export function acts(seed: number, id: number): boolean {
  return draw(seed, ACT, id) < BACKLOG.acts;
}

/** Which of `count` waiting items the `n`th act of the writer that took request `id` falls on, and whether it closes it. */
export function aim(seed: number, id: number, n: number, count: number): { readonly at: number; readonly close: boolean } {
  return { at: Math.floor(draw(seed, TARGET, id, n) * count), close: draw(seed, CLOSE, id, n) < BACKLOG.closes };
}

/** The kind of the follow-up a defect in `field` is filed as. */
export function followUpKind(field: QualityField): Kind {
  return field === 'maintainability' ? DEBT : BUG;
}

/** The request a writer files for a defect it noticed: of `kind`, sourced from the part kind that wrote it, wanted as much as it is worth, clear, never injected, answering no need. */
export function followUp(world: World, id: number, kind: Kind, source: string): Filing {
  const value = valueOf(world.seed, id);
  const spec = {
    kind,
    source,
    wanted: wantedOf(world.seed, id, value),
    arrived: dayOf(world.t),
    value,
    clarity: FULL_CLARITY,
    bug: kind === BUG,
    injected: false,
  };
  return { spec, loud: false };
}
