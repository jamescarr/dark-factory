/**
 * The item model, the factory configuration and every tuning number.
 *
 * Every number in TUNING is a placeholder, chosen so the sweep (test 1) and the economy bots
 * (test 2) pass their kill criteria. None of them is measured from a real team.
 */

export type WorkClass = 'docs' | 'dependency' | 'test' | 'feature' | 'infra' | 'incident';
export const WORK_CLASSES: readonly WorkClass[] = ['docs', 'dependency', 'test', 'feature', 'infra', 'incident'];

export type Tier = 'cheap' | 'mid' | 'frontier';
export type Defect = 'none' | 'minor' | 'major';
export type ReviewMode = 'off' | 'single' | 'voting';
export type HumanMode = 'off' | 'risky' | 'all';
export type Gate = 'checks' | 'ci' | 'review' | 'human';
export const GATES: readonly Gate[] = ['checks', 'ci', 'review', 'human'];

/** One unit of demand. Visible: class, size, dependencies. Hidden: footprint and seed. */
export interface WorkSpec {
  id: number;
  /** Minute the demand arrives. */
  at: number;
  cls: WorkClass;
  /** 1, 2, 3, 5, 8 or 13. */
  size: number;
  /** Ids that must merge (or be dropped) before this one is released. */
  deps: number[];
  /** The modules the change will really touch. The player never sees it. */
  footprint: number[];
  /** Fixes every hidden property of this item, per attempt. */
  seed: number;
}

/** What a worker actually produced. Hidden from the player. */
export interface Change {
  defect: Defect;
  /** The tests pass whatever the code does: in-band test gates cannot see the defect. */
  gamed: boolean;
  /** Did something other than what was asked. */
  drift: boolean;
  /** The defect sits in a blind spot the review agent shares with the worker. */
  blind: boolean;
}

export interface FactoryConfig {
  /** Backlog concurrency limit: items in flight, each in its own workspace. */
  wip: number;
  tier: Tier;
  /** Test environments shared by local checks, or one per workspace. */
  envs: number | 'isolated';
  checks: boolean;
  ci: boolean;
  review: ReviewMode;
  human: HumanMode;
  /** Rework rounds allowed before an item is blocked. */
  retryCap: number;
}

export interface TierProfile {
  /** Multiplier on build minutes. */
  time: number;
  dollarsPerMin: number;
  /** Multiplier on the defect hazard. */
  defect: number;
  /** Multiplier on the chance of gamed tests. */
  gamed: number;
  /** Multiplier on context rot: how much worse the tier gets on items past contextRotFrom. */
  rot: number;
}

export interface ClassProfile {
  /** Defect hazard per effective size point. */
  risk: number;
  /** Share of defects that are major. */
  major: number;
  /** Scope-drift chance per size point. */
  drift: number;
  /** Users gained per clean merge, in economy mode. */
  value: number;
  /** Reviewed by a human when human review is set to 'risky'. */
  risky: boolean;
}

export interface CatchProfile {
  minor: number;
  major: number;
  drift: number;
  /** Multiplier on defect catches when the change's tests are gamed. 0: the gate only runs tests. */
  seesGamed: number;
}

export const TUNING = {
  shiftMinutes: 480,
  modules: 20,

  tiers: {
    cheap: { time: 1, dollarsPerMin: 0.15, defect: 1.8, gamed: 1.6, rot: 2.5 },
    mid: { time: 1, dollarsPerMin: 0.45, defect: 1, gamed: 1, rot: 1 },
    frontier: { time: 1.1, dollarsPerMin: 1.3, defect: 0.4, gamed: 0.5, rot: 0.4 },
  } satisfies Record<Tier, TierProfile>,

  classes: {
    docs: { risk: 0.012, major: 0.05, drift: 0.01, value: 0.3, risky: false },
    test: { risk: 0.02, major: 0.15, drift: 0.01, value: 0.4, risky: false },
    dependency: { risk: 0.035, major: 0.4, drift: 0.005, value: 0.6, risky: false },
    feature: { risk: 0.05, major: 0.35, drift: 0.04, value: 3, risky: true },
    infra: { risk: 0.06, major: 0.55, drift: 0.015, value: 1.2, risky: true },
    incident: { risk: 0.04, major: 0.4, drift: 0.01, value: 1, risky: true },
  } satisfies Record<WorkClass, ClassProfile>,

  gates: {
    checks: { minor: 0.55, major: 0.35, drift: 0, seesGamed: 0 },
    ci: { minor: 0.3, major: 0.6, drift: 0, seesGamed: 0 },
    review: { minor: 0.25, major: 0.45, drift: 0.55, seesGamed: 0.6 },
    human: { minor: 0.45, major: 0.85, drift: 0.8, seesGamed: 0.8 },
  } satisfies Record<Gate, CatchProfile>,

  /** Review-agent catch multiplier on a defect in the shared blind spot. */
  blindSpotCatch: 0.3,
  /** Share of defects that sit in the blind spot. */
  blindShare: 0.35,
  /** Voting review: chance of a catch becomes 1 - (1 - p)^votingPower. */
  votingPower: 2,

  /** Base chance of gamed tests on a first attempt; each rework round adds gamedPerRetry. */
  gamedBase: 0.03,
  gamedPerRetry: 0.12,
  /** Defect hazard multiplier per rework round: fixes are smaller than first drafts. */
  reworkDefect: 0.5,
  /** Defect hazard multiplier after a human unblocked the item. */
  guidedDefect: 0.5,
  /** Above this size, effective size grows faster than size: context rot. */
  contextRotFrom: 5,
  contextRotSlope: 0.125,
  rebaseDefect: 0.06,

  // minutes
  buildPerPoint: 7,
  reworkShare: 0.5,
  rebasePerPoint: 2,
  checksBase: 8,
  checksPerPoint: 2,
  ciBase: 15,
  ciPerPoint: 1,
  reviewBase: 4,
  reviewPerPoint: 1,
  humanReviewBase: 10,
  humanReviewPerPoint: 2,
  mergeMinutes: 2,
  unblockMinutes: 15,
  incidentMinutes: 60,

  // dollars
  ciRunDollars: 0.3,
  envDollarsPerShift: 25,

  // attention points
  attentionPerShift: 16,
  humanReviewAttentionBase: 1,
  humanReviewAttentionPerPoint: 0.25,
  unblockAttention: 2,
  incidentAttention: 6,
  /** Human catch multiplier falls by this much per change waiting behind the one under review. */
  fatiguePerQueued: 0.04,
  fatigueFloor: 0.4,

  ciFlake: 0.07,
  ciFlakeCap: 2,

  /** Escaped defects: post-merge CI on main, then maturity into incidents. */
  mature: { none: 0, minor: 0.15, major: 0.7 } satisfies Record<Defect, number>,
  matureDrift: 0.05,
  matureMinShifts: 0.25,
  matureMaxShifts: 2,

  fixSize: 2,
  incidentSize: 3,

  /** Truth: what a merged change is worth to users. */
  satisfaction: { none: 1, minor: 0.6, major: 0 } satisfies Record<Defect, number>,
  driftSatisfaction: 0.5,
};

export const SIZES = [1, 2, 3, 5, 8, 13] as const;

export function envCount(config: FactoryConfig): number {
  return config.envs === 'isolated' ? config.wip : config.envs;
}

export function needsHuman(config: FactoryConfig, cls: WorkClass): boolean {
  return config.human === 'all' || (config.human === 'risky' && TUNING.classes[cls].risky);
}

export function gateEnabled(config: FactoryConfig, cls: WorkClass, gate: Gate): boolean {
  switch (gate) {
    case 'checks':
      return config.checks;
    case 'ci':
      return config.ci;
    case 'review':
      return config.review !== 'off';
    case 'human':
      return needsHuman(config, cls);
  }
}

/** How much a merged change is worth to users, 0 to 1. The truth the scorecard does not show. */
export function changeSatisfaction(change: Change): number {
  return TUNING.satisfaction[change.defect] * (change.drift ? TUNING.driftSatisfaction : 1);
}

export function describeConfig(c: FactoryConfig): string {
  const gates = [c.checks && 'checks', c.ci && 'ci', c.review !== 'off' && `review:${c.review}`, c.human !== 'off' && `human:${c.human}`]
    .filter(Boolean)
    .join('+');
  return `wip${c.wip} ${c.tier} env:${c.envs} ${gates || 'no-gates'} retry${c.retryCap}`;
}
