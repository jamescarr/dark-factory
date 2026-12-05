import type { FactoryConfig } from './model';

/** Scripted bot factories: one per era, plus the obvious mistakes. Used by test 2 and the CLI. */
export const PRESETS = {
  'by-hand': { wip: 1, tier: 'mid', envs: 1, checks: false, ci: false, review: 'off', human: 'all', retryCap: 2 },
  pairing: { wip: 1, tier: 'mid', envs: 1, checks: true, ci: false, review: 'off', human: 'all', retryCap: 2 },
  manager: { wip: 4, tier: 'mid', envs: 1, checks: true, ci: true, review: 'single', human: 'all', retryCap: 2 },
  'spec-writer': { wip: 6, tier: 'mid', envs: 2, checks: true, ci: true, review: 'single', human: 'risky', retryCap: 2 },
  'ci-only': { wip: 4, tier: 'mid', envs: 1, checks: false, ci: true, review: 'off', human: 'off', retryCap: 2 },
  yolo: { wip: 8, tier: 'cheap', envs: 1, checks: false, ci: false, review: 'off', human: 'off', retryCap: 1 },
  'cheap-auto': { wip: 6, tier: 'cheap', envs: 2, checks: true, ci: true, review: 'voting', human: 'off', retryCap: 3 },
  'frontier-auto': { wip: 6, tier: 'frontier', envs: 'isolated', checks: true, ci: true, review: 'voting', human: 'off', retryCap: 3 },
} satisfies Record<string, FactoryConfig>;

export type PresetName = keyof typeof PRESETS;

/** The one factory on screen in the prototype. Its three knobs: wip, envs (1 or 2), human (all or off). */
export const BOARD_FACTORY: FactoryConfig = {
  wip: 2,
  tier: 'mid',
  envs: 1,
  checks: true,
  ci: true,
  review: 'single',
  human: 'all',
  retryCap: 2,
};
