/**
 * The board's factory as one function, and scripted scenarios on it: seeded runs where the knobs
 * change at 09:00 of a shift. Shared by the game, the headless CLI and the GIF scene.
 */
import { economyDemand } from './demand';
import type { FactoryConfig } from './model';
import { BOARD_FACTORY } from './presets';
import { Sim } from './sim';

export type Knobs = Pick<FactoryConfig, 'wip' | 'envs' | 'human'>;
export const DEFAULT_KNOBS: Knobs = { wip: BOARD_FACTORY.wip, envs: BOARD_FACTORY.envs, human: BOARD_FACTORY.human };
export const BOARD_DEMAND_PER_SHIFT = 14;
export const BOARD_BUDGET_PER_SHIFT = 500;

/** The sim the board plays: the fixed factory with the three knobs set. */
export function boardSim(seed: number, knobs: Knobs, log = false): Sim {
  return new Sim({
    config: { ...BOARD_FACTORY, ...knobs },
    demand: economyDemand({ seed, base: BOARD_DEMAND_PER_SHIFT, perUser: 0 }),
    seed,
    budgetPerShift: BOARD_BUDGET_PER_SHIFT,
    log,
  });
}

/** Knob changes in `knobs` apply at 09:00 of that shift. Titles stay under 40 characters: the GIF draws them in 288 px. */
export interface ScenarioShift {
  title: string;
  knobs: Partial<Knobs>;
}

export interface Scenario {
  seed: number;
  shifts: ScenarioShift[];
}

export const SCENARIOS = {
  'three-knobs': {
    seed: 1,
    shifts: [
      { title: 'Pairing: you review everything', knobs: {} },
      { title: 'More workers, same reviewer', knobs: { wip: 6 } },
      { title: 'Review off, second environment', knobs: { envs: 2, human: 'off' } },
      { title: 'What escaped comes back', knobs: {} },
    ],
  },
  'red-main': {
    seed: 3,
    shifts: [
      { title: 'Pairing: you review everything', knobs: {} },
      { title: 'More workers, same reviewer', knobs: { wip: 6 } },
      { title: 'Review off: main goes red', knobs: { envs: 2, human: 'off' } },
    ],
  },
} satisfies Record<string, Scenario>;

export type ScenarioName = keyof typeof SCENARIOS;

/** A sim at 09:00 of `shift` (0-based): earlier shifts played, this shift's knob changes applied. */
export function simAtShift(scenario: Scenario, shift: number, log = false): Sim {
  if (!Number.isInteger(shift) || shift < 0 || shift >= scenario.shifts.length) {
    throw new RangeError(`shift ${shift} is outside the scenario's ${scenario.shifts.length} shifts`);
  }
  const sim = boardSim(scenario.seed, DEFAULT_KNOBS, log);
  for (let s = 0; s <= shift; s++) {
    sim.setConfig(scenario.shifts[s]!.knobs);
    if (s < shift) sim.runShift();
  }
  return sim;
}

/** Three lines for captions: ['concurrency 6', '2 test environments', 'human review off']. */
export function describeKnobs(c: FactoryConfig): [string, string, string] {
  const envs = c.envs === 'isolated' ? 'one environment per workspace' : c.envs === 1 ? '1 test environment' : `${c.envs} test environments`;
  const human = c.human === 'all' ? 'on' : c.human === 'off' ? 'off' : 'risky only';
  return [`concurrency ${c.wip}`, envs, `human review ${human}`];
}
