/**
 * A part is a row of numbers and names. The engine reads behavior from the row: ports, capacity,
 * time, cost and the rest. No code branches on a part's kind.
 */
import { ADVICE, TIER } from './advice';
import { GARDEN_EVERY } from './debt';
import { EVERY, FIRES, STRATEGY } from './deploy';
import { OUTCOMES, QUALITY, SCRIPTED_TYPES, type Carries, type ItemType, type Quality } from './item';
import { STAGES } from './production';
import { ACCESS } from './access';
import { RATE } from './chaos';
import { PROTECTED } from './check';
import { ROUNDS } from './rework';
import { SCENARIOS } from './holdout';
import { ESTIMATE_OUTS, LEVEL as DIFFICULTY_LEVEL, SELECT, SWITCH_OUTS } from './route';
import { OBJECTIVE } from './error-budget';
import { COOLDOWN, HOLD, LEVEL, SCALE, TEST, TRIGGER } from './signal';
import { GROUPS, signalReading, type Group } from './sight';
import { DEPTH, EFFORT } from './roll';
import { VERSION } from './versions';
import { FLOOR } from './tank';
import { ASK_BELOW, WAIT } from './questions';
import { BACKLOG_ACCESS, MIX, ORDER, TAKES, TOOLS } from './tracker';
import { TEMPLATE } from './trigger';

export type Role = 'source' | 'worker' | 'gate' | 'sensor' | 'controller';

/** An input port. Items queue here; a full queue holds work upstream. */
export interface InPort {
  readonly name: string;
  readonly dir: 'in';
  readonly carries: Carries;
  /** Items the queue holds. */
  readonly queue: number;
}

export interface OutPort {
  readonly name: string;
  readonly dir: 'out';
  readonly carries: Carries;
}

export type PortRow = InPort | OutPort;

/**
 * A setting the player may change: a number on a grid. `options` names the values, when it picks
 * one. A setting with an `act` is changed only by that act, one step up at a time, never by an edit.
 */
export interface SettingRow {
  readonly name: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  readonly options?: readonly string[];
  /** The act that raises this setting. */
  readonly act?: string;
}

/** What a part's model brings to a run. A better tier reaches harder work. */
export interface ModelRow {
  /** What the tier is called. One row per tier. */
  readonly tier: string;
  /** The difficulty, in [0, 1], up to which a run gets the full mean; above it the mean falls. */
  readonly reach: number;
  /** Who serves the model. An outage of a provider stops every run on its rows. */
  readonly provider: string;
  /** The context, in the units of `codebase.ts`, up to which a run keeps its quality; a run with more falls short. */
  readonly context: number;
}

/** What a gateway does while it is placed; see `gateway.ts`. */
export interface GatewayRow {
  /** Tokens a run that moved to another provider bills, as a multiple of what it would have billed. At least 1. */
  readonly premium: number;
  /** The share of its model's reach such a run keeps, above 0 and below 1. */
  readonly reach: number;
  /** The share of tokens a run from an unchanged template saves, from 0 up to but not including 1. */
  readonly cache: number;
}

/** What a part that collects requests does while users are served; see `systems/requests.ts`. Each share is of the requests it files, from 0 to 1. */
export interface CollectsRow {
  /** Requests filed for each user each day. */
  readonly perUserPerDay: number;
  /** The share that repeat an earlier request. */
  readonly duplicates: number;
  /** The share that are loud: wanted far more than they are worth. */
  readonly loud: number;
  /** The share that are really bugs, filed as requests. */
  readonly bugs: number;
  /** The share that carry a hidden instruction: injected; see `injection.ts`. */
  readonly injected: number;
}

/** What a gate that screens requests does; see `lens.ts`. Its `falsePositiveRate` is the share of good requests it bounces. */
export interface ScreensRow {
  /** The chance that it catches an injected request, from 0 to 1. */
  readonly catches: number;
}

/** What a part that answers support does; see `support.ts`. */
export interface AnswersRow {
  /** The share of answers, at medium effort, that file a bug that is none or let a real one go, from 0 to 1. */
  readonly misfile: number;
}

export interface PartRow {
  readonly kind: string;
  readonly role: Role;
  /** The name of the part's icon: its kind with hyphens for spaces. Empty means the icon of its role. */
  readonly icon: string;
  /** One sentence in the third person saying what the part does for the factory, at most `SAYS_MAX` characters. It describes and never instructs. */
  readonly says: string;
  /** The milestone that puts the part on the shelf. Empty means from the start. */
  readonly unlock: string;
  /** In port order: the order a part takes from its queues and pushes from its outputs. */
  readonly ports: readonly PortRow[];
  /** Items in work at once. */
  readonly capacity: number;
  /** Game minutes an item spends in work. */
  readonly time: number;
  /** Billed when an item enters work. */
  readonly cost: number;
  /** What `cost` is spent on. */
  readonly account: string;
  /** Per month, while the part is placed. */
  readonly rent: number;
  /** What the part sees with; parts that share a lens share a draw. */
  readonly lens: string | null;
  /** Chance of catching a defect, per quality field. */
  readonly catchRates: Quality;
  /** What each catch rate gains for every scenario written into the part's `scenarios` setting; see `holdout.ts`. */
  readonly perScenario: Quality;
  /** Chance of failing a change on this lens when it caught nothing. */
  readonly falsePositiveRate: number;
  /** How well a failure report from this part names the fault, 0 to 1. */
  readonly precision: number;
  /** Merges the changes it finishes. */
  readonly merges: boolean;
  /** Discards the items it finishes: work taken off the board, for good. */
  readonly drops: boolean;
  /** Merges the unmerged changes that reach it and ships the changes that wait in its queue as one release; see `deploy.ts`. */
  readonly deploys: boolean;
  /** Takes the releases that reach it live: what it receives is what runs for the users. */
  readonly serves: boolean;
  /** The users a part that serves can take at once. A traffic spike that carries traffic past the headroom of what serves the users is an outage. */
  readonly headroom: number;
  /**
   * While the part's `scale` input reads 1 or more, its headroom is multiplied by `factor` and
   * `cloud` is billed `perDay` dollars for each day of it, by the minute; see `systems/headroom.ts`.
   */
  readonly scaleUp: { readonly factor: number; readonly perDay: number } | null;
  /** While the part is placed, the share of an incident stage's time left, by stage name. A part of the same kind placed twice cuts no more. */
  readonly cuts: Readonly<Record<string, number>>;
  readonly settings: readonly SettingRow[];
  /** Emits items from its own settings, for headless layouts. Never offered in a palette. */
  readonly scripted: boolean;
  /** The model that does the work, for a part whose runs are dice rolls. */
  readonly model: ModelRow | null;
  /** Runs the factory's permanent checks: sure to catch a class that has one, and each check adds this much time and cost to every item it works. */
  readonly perCheck: { readonly time: number; readonly cost: number } | null;
  /** Looks with copies of the outside services: a defect the outside planted in a change is seen without a draw. */
  readonly seesPlanted: boolean;
  /** While placed, turns every incident that closes into a permanent check for its defect class. */
  readonly learns: boolean;
  /** While placed, each signal output carries the number of incidents that are detected and still open: the alert. */
  readonly alerts: boolean;
  /**
   * Works the stages of incidents in the player's place while an alert reaches it on a signal wire:
   * up to `capacity` incidents at once, each stage billing `cost` tokens, drawn from the reserve tank.
   */
  readonly responds: boolean;
  /** While placed, the groups of readings the player may see; see `sight.ts`. Reporting changes nothing in the run. */
  readonly reports: readonly Group[];
  /** Game minutes a reading is old when this sensor shows it: a sensor shows the newest sample at least this old. */
  readonly lag: number;
  /** The share of a reading's truth, in [0, 1), that its noise may add or take away. */
  readonly noise: number;
  /** Dollars per 1,000 users per month, billed each day to `cloud` while the sensor is placed. */
  readonly perUser: number;
  /** Dollars per month for each gate with a lens placed, billed each day to `ci` while the sensor is placed. */
  readonly perGate: number;
  /** Sends 1 down its signal output while its signal input passes its `test` against its `level`, else 0; see `signal.ts`. */
  readonly compares: boolean;
  /** Sends 1 down its signal output from the minute its signal input reaches its `level` until its `cooldown` after the input falls under it; see `signal.ts`. */
  readonly autoscales: boolean;
  /** While placed, runs on a worker whose provider is out go on at another provider, and runs from an unchanged template bill less. */
  readonly gateway: GatewayRow | null;
  /** Sends 1 down its signal output while the root tank holds less than its `floor` share of what it was filled with, else 0; see `budget.ts`. */
  readonly gauges: boolean;
  /** Sends 1 down its signal output while production has used up the outage its `objective` allows over the last 30 days, else 0; see `error-budget.ts`. */
  readonly budgets: boolean;
  /** While its `trigger` input reads 1 or more, ends the mitigate stage of an incident a release opened, at once; see `systems/response.ts`. */
  readonly rollsBack: boolean;
  /** Fires the latent defects in production on purpose, each night at the quietest hour, each at the chance its `rate` setting names; see `chaos.ts`. */
  readonly provokes: boolean;
  /** While placed, an incident an agent caused opens already mitigated: no outage, no reputation lost; see `access.ts`. */
  readonly contains: boolean;
  /** Sends each item it finishes out of `b` while its `select` input reads 1 or more, else out of `a`; see `route.ts`. */
  readonly switches: boolean;
  /**
   * Bills tokens for each ticket and guesses its difficulty, off by up to `noise`, then sends it out
   * of `hard` when the guess reaches its `level` setting, else out of `easy`; see `route.ts`.
   */
  readonly estimates: { readonly noise: number } | null;
  /**
   * Sends the reach of the model tier its `tier` setting names down its signal output `advice`; a worker
   * whose `advice` input it is wired to runs lifted and bills the advisor's tokens; see `advice.ts`.
   */
  readonly advises: boolean;
  /** While users are served, files requests at the output port that carries them, at the rate and with the shares its row names; see `systems/requests.ts`. */
  readonly collects: CollectsRow | null;
  /**
   * Turns each request it takes into a ticket that keeps the request's id and the clarity named for
   * the part's `depth` setting, by index (never lower than the request's own), instead of rolling a
   * change; see `systems/flow.ts`.
   */
  readonly refines: { readonly clarity: readonly number[] } | null;
  /**
   * Runs the fixed set of tickets on every model tier each `every` days and bills `tokens` for each
   * version measured; its `models` group reports what that measures; see `versions.ts`.
   */
  readonly measures: { readonly tokens: number; readonly every: number } | null;
  /**
   * Splits each large ticket it takes into `PLAN.pieces` child tickets, one size smaller, that share
   * a plan, and rolls no change; a ticket that is not large passes on as it was; see `plan.ts`.
   */
  readonly plans: boolean;
  /** Holds the changes of a plan until every piece has arrived, then passes them on together; a change with no plan passes at once; see `plan.ts`. */
  readonly joins: boolean;
  /** Looks at each request it finishes with its lens and bounces out of `failed` an injected one it catches, and a good one at its false positive rate; see `lens.ts`. */
  readonly screens: ScreensRow | null;
  /**
   * Lets the workers whose `tools` input it is wired to take work out of the backlog themselves, with
   * the access its `access` setting names; see `tracker.ts`.
   */
  readonly connects: boolean;
  /**
   * Lets the workers whose `tools` input it is wired to ask a collected request's sender, rather than
   * the player, the questions they post; see `questions.ts`.
   */
  readonly chats: boolean;
  /** Is sure to catch a conflict between changes, as a correctness defect, in every change it looks at; see `conflict.ts`. */
  readonly seesConflicts: boolean;
  /**
   * Answers the support requests waiting for an answer, for tokens drawn from the root tank and time,
   * and files the real bugs among them at its `done` output as bug requests; see `support.ts`.
   */
  readonly answers: AnswersRow | null;
  /**
   * Takes no work in. Each `every` minutes, when it has a free place, it writes itself one small debt
   * ticket marked as its own and runs it like any worker; the change goes out of `done`, and once
   * merged pays debt down; see `debt.ts`, `systems/debt.ts` and `systems/flow.ts`.
   */
  readonly gardens: boolean;
  /**
   * While placed, every run on a part with a model starts with more context and rolls its fit around
   * a better mean while the knowledge is fresher than `stale`, and a worse one below it: `lift` is
   * what a fresh knowledge adds to the mean, `harm` what an empty one takes off; see `knowledge.ts`.
   */
  readonly knows: { readonly stale: number; readonly lift: number; readonly harm: number } | null;
  /**
   * While placed, a medium or large ticket runs as several sessions that hand off: each carries
   * only its share of the codebase and the ticket, and `context` more for the notes, and each
   * handoff adds `minutes` of the run's time; see `ceiling.ts`.
   */
  readonly notes: { readonly context: number; readonly minutes: number } | null;
  /**
   * While placed, a run whose context passes its model's ceiling goes on instead of falling short:
   * it is compacted down to the ceiling as many times as it needs, each billing `tokens` and
   * dropping a seeded share, up to `loss`, of the change's correctness; see `ceiling.ts`.
   */
  readonly compacts: { readonly tokens: number; readonly loss: number } | null;
}

/** True when a part's runs are dice rolls that make a change for a model tier of the market: it has a model and neither refines, plans nor gardens. */
export function rolls(row: PartRow): row is PartRow & { readonly model: ModelRow } {
  return row.model !== null && !row.refines && !row.plans && !row.gardens && !row.answers;
}

/** The most characters a row's `says` line may hold. */
export const SAYS_MAX = 70;

const NONE: Quality = { correctness: 0, fit: 0, operability: 0, maintainability: 0 };

/** A row with every field not given set to its idle value. */
export function partRow(spec: Pick<PartRow, 'kind' | 'role'> & Partial<PartRow>): PartRow {
  return {
    icon: '',
    says: '',
    unlock: '',
    ports: [],
    capacity: 0,
    time: 0,
    cost: 0,
    account: 'tokens',
    rent: 0,
    lens: null,
    catchRates: NONE,
    perScenario: NONE,
    falsePositiveRate: 0,
    precision: 0,
    merges: false,
    drops: false,
    deploys: false,
    serves: false,
    headroom: 0,
    scaleUp: null,
    cuts: {},
    settings: [],
    scripted: false,
    model: null,
    perCheck: null,
    seesPlanted: false,
    learns: false,
    alerts: false,
    responds: false,
    reports: [],
    lag: 0,
    noise: 0,
    perUser: 0,
    perGate: 0,
    compares: false,
    autoscales: false,
    gateway: null,
    gauges: false,
    budgets: false,
    rollsBack: false,
    provokes: false,
    contains: false,
    switches: false,
    estimates: null,
    advises: false,
    collects: null,
    refines: null,
    measures: null,
    screens: null,
    plans: false,
    joins: false,
    connects: false,
    chats: false,
    answers: null,
    seesConflicts: false,
    gardens: false,
    knows: null,
    notes: null,
    compacts: null,
    ...spec,
  };
}

/** The ports of a part that takes `carries` in and hands it on: `in`, and `done`, plus `failed` and `gave up` when `outcomes`. */
export function passPorts(carries: ItemType, queue: number, outcomes: boolean): PortRow[] {
  const ports: PortRow[] = [{ name: 'in', dir: 'in', carries, queue }];
  for (const name of outcomes ? OUTCOMES : OUTCOMES.slice(0, 1)) ports.push({ name, dir: 'out', carries });
  return ports;
}

/** True when `value` is on the setting's grid: in range and a whole number of steps from `min`. */
export function fits(setting: SettingRow, value: number): boolean {
  if (!Number.isFinite(value) || value < setting.min || value > setting.max) return false;
  const steps = (value - setting.min) / setting.step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}

/** The next value up the setting's grid from `value`, held at the setting's maximum. */
export function stepUp(setting: SettingRow, value: number): number {
  const decimals = (String(setting.step).split('.')[1] ?? '').length;
  return Math.min(setting.max, Number((value + setting.step).toFixed(decimals)));
}

/** Throws when a row cannot be played. Run once for every row when the rules are made. */
export function checkRow(row: PartRow): void {
  const bad = (why: string): never => {
    throw new Error(`part ${row.kind}: ${why}`);
  };
  if (row.says.length > SAYS_MAX) bad(`a says line is at most ${SAYS_MAX} characters`);
  const ports = new Set<string>();
  for (const port of row.ports) {
    if (ports.has(port.name)) bad(`two ports named ${port.name}`);
    ports.add(port.name);
  }
  const outs = new Map(row.ports.filter(p => p.dir === 'out').map(p => [p.name, p]));
  if (outs.has('failed') && !OUTCOMES.every(name => outs.has(name))) {
    bad('a part that can fail has done, failed and gave up ports');
  }
  if (row.ports.some(p => p.dir === 'in' && p.carries !== 'signal') && !row.serves && !outs.has('done') && !row.drops && !row.switches && !row.estimates) {
    bad('a part that takes work has a done port');
  }
  if (row.role === 'gate' && row.lens !== null && !outs.has('failed')) bad('a gate with a lens has a failed port');
  for (const [name, value] of [['false positive rate', row.falsePositiveRate], ['precision', row.precision], ...QUALITY.map(f => [`${f} catch rate`, row.catchRates[f]] as const), ...QUALITY.map(f => [`${f} gain per scenario`, row.perScenario[f]] as const)] as const) {
    if (!(value >= 0 && value <= 1)) bad(`${name} is between 0 and 1`);
  }
  for (const [stage, share] of Object.entries(row.cuts)) {
    if (!(STAGES as readonly string[]).includes(stage)) bad(`a cut names a stage of an incident, not ${stage}`);
    if (!(share > 0 && share <= 1)) bad(`a cut on ${stage} leaves a share above 0 and up to 1`);
  }
  const settings = new Map<string, SettingRow>();
  for (const setting of row.settings) {
    if (settings.has(setting.name)) bad(`two settings named ${setting.name}`);
    settings.set(setting.name, setting);
    if (!(setting.step > 0) || !fits(setting, setting.value)) bad(`setting ${setting.name} starts off its grid`);
  }
  const template = settings.get(TEMPLATE.name);
  if (template && !(template.min > 0 && template.max < 1)) bad(`a ${TEMPLATE.name} runs below a hand prompt's clarity`);
  const protectedPaths = settings.get(PROTECTED.name);
  if (protectedPaths) {
    if (row.role !== 'gate' || row.lens === null) bad(`only a gate with a lens has a ${PROTECTED.name} setting`);
    if (protectedPaths.min !== PROTECTED.min || protectedPaths.max !== PROTECTED.max || protectedPaths.step !== PROTECTED.step) {
      bad(`${PROTECTED.name} runs from ${PROTECTED.min} to ${PROTECTED.max} in steps of ${PROTECTED.step}`);
    }
  }
  const rounds = settings.get(ROUNDS.name);
  if (rounds) {
    if (row.role !== 'gate' || row.lens === null || row.model === null) bad(`only a gate with a lens and a model has a ${ROUNDS.name} setting`);
    if (rounds.min !== ROUNDS.min || rounds.max !== ROUNDS.max || rounds.step !== ROUNDS.step) {
      bad(`${ROUNDS.name} runs from ${ROUNDS.min} to ${ROUNDS.max} in steps of ${ROUNDS.step}`);
    }
  }
  const scenarios = settings.get(SCENARIOS.name);
  if (scenarios) {
    if (row.role !== 'gate' || row.lens === null) bad(`only a gate with a lens has a ${SCENARIOS.name} setting`);
    if (protectedPaths) bad(`a gate with ${SCENARIOS.name} keeps its checks from the run and has no ${PROTECTED.name} setting`);
    for (const key of ['min', 'max', 'step', 'value', 'act'] as const) {
      if (scenarios[key] !== SCENARIOS[key]) bad(`${SCENARIOS.name} runs from ${SCENARIOS.min} to ${SCENARIOS.max} in steps of ${SCENARIOS.step}, raised by ${SCENARIOS.act}`);
    }
    for (const field of QUALITY) {
      if (row.catchRates[field] + row.perScenario[field] * scenarios.max > 1) bad(`${field} catch rate stays at most 1 with every scenario written`);
    }
  } else if (QUALITY.some(field => row.perScenario[field] > 0)) {
    bad(`a gain per scenario needs a ${SCENARIOS.name} setting`);
  }
  if (row.perCheck) {
    if (row.lens === null) bad('a part that runs permanent checks has a lens');
    if (!(row.perCheck.time >= 0 && row.perCheck.cost >= 0)) bad('a permanent check adds time and cost of at least 0');
  }
  if (row.scripted) {
    for (const name of ['item', 'every', 'count', ...QUALITY, 'difficulty', 'kind', 'modules', 'need', 'merged']) {
      if (!settings.has(name)) bad(`a scripted part has a ${name} setting`);
    }
    for (const type of SCRIPTED_TYPES) {
      if (![...outs.values()].some(p => p.carries === type)) bad(`a scripted part has an output that carries ${type}`);
    }
  }
  if (row.deploys) {
    if (!row.ports.some(p => p.dir === 'in' && p.carries === 'change')) bad('a part that deploys takes changes');
    if (outs.get('done')?.carries !== 'release') bad('a part that deploys sends releases out of done');
    if (!(row.capacity >= 1)) bad('a part that deploys works at least one release at a time');
    for (const wanted of [FIRES, EVERY]) {
      const own = settings.get(wanted.name);
      if (!own || own.min !== wanted.min || own.max !== wanted.max || own.step !== wanted.step) {
        bad(`a part that deploys has a ${wanted.name} setting from ${wanted.min} to ${wanted.max} in steps of ${wanted.step}`);
      }
    }
  }
  const strategy = settings.get(STRATEGY.name);
  if (strategy) {
    if (!row.deploys) bad(`only a part that deploys has a ${STRATEGY.name} setting`);
    if (strategy.min !== STRATEGY.min || strategy.max !== STRATEGY.max || strategy.step !== STRATEGY.step) {
      bad(`${STRATEGY.name} runs from ${STRATEGY.min} to ${STRATEGY.max} in steps of ${STRATEGY.step}`);
    }
  }
  if (row.lens !== null && row.ports.some(p => p.dir === 'in' && p.carries === 'release')) {
    if (outs.get('done')?.carries !== 'release') bad('a part that looks at releases sends releases out of done');
    if (outs.get('failed')?.carries !== 'change') bad('a part that looks at releases sends the changes it pulls out of failed');
  }
  if (row.reports.length > 0) {
    if (row.role !== 'sensor') bad('only a sensor reports a group');
    if (new Set(row.reports).size !== row.reports.length) bad('a group is reported once');
    for (const group of row.reports) if (!GROUPS.includes(group)) bad(`${group} is not a group of readings`);
  }
  if (row.role !== 'sensor' && (row.lag !== 0 || row.noise !== 0 || row.perUser !== 0 || row.perGate !== 0)) bad('only a sensor has a lag, a noise, a per-user bill or a per-gate bill');
  if (!(row.lag >= 0) || !Number.isFinite(row.lag)) bad('lag is a number of minutes of at least 0');
  if (!(row.noise >= 0 && row.noise < 1)) bad('noise is a share of at least 0 and below 1');
  if (!(row.perUser >= 0) || !Number.isFinite(row.perUser)) bad('perUser is a number of dollars of at least 0');
  if (!(row.perGate >= 0) || !Number.isFinite(row.perGate)) bad('perGate is a number of dollars of at least 0');
  if (row.seesPlanted && row.lens === null) bad('a part that sees planted defects has a lens');
  if (row.seesConflicts && (row.role !== 'gate' || row.lens === null)) bad('a part that sees conflicts is a gate with a lens');
  const hold = row.ports.find(p => p.name === HOLD.name);
  if (hold && (hold.dir !== 'in' || hold.carries !== 'signal')) bad(`${HOLD.name} is a signal input`);
  if (hold && !row.ports.some(p => p.dir === 'in' && p.carries !== 'signal')) bad(`only a part that takes work has a ${HOLD.name} input`);
  if (row.compares) {
    const ins = row.ports.filter(p => p.dir === 'in');
    if (row.ports.length !== 2 || ins.length !== 1 || ins[0]!.carries !== 'signal' || outs.size !== 1 || [...outs.values()][0]!.carries !== 'signal') {
      bad('a part that compares has one signal input and one signal output');
    }
    for (const wanted of [LEVEL, TEST]) {
      const own = settings.get(wanted.name);
      if (!own || own.min !== wanted.min || own.max !== wanted.max || own.step !== wanted.step) {
        bad(`a part that compares has a ${wanted.name} setting from ${wanted.min} to ${wanted.max} in steps of ${wanted.step}`);
      }
    }
  }
  if (row.autoscales) {
    const ins = row.ports.filter(p => p.dir === 'in');
    if (row.compares || row.ports.length !== 2 || ins.length !== 1 || ins[0]!.carries !== 'signal' || outs.size !== 1 || [...outs.values()][0]!.carries !== 'signal') {
      bad('a part that autoscales has one signal input and one signal output and does not compare');
    }
    for (const wanted of [LEVEL, COOLDOWN]) {
      const own = settings.get(wanted.name);
      if (!own || own.min !== wanted.min || own.max !== wanted.max || own.step !== wanted.step) {
        bad(`a part that autoscales has a ${wanted.name} setting from ${wanted.min} to ${wanted.max} in steps of ${wanted.step}`);
      }
    }
  }
  const scale = row.ports.find(p => p.name === SCALE.name);
  if (scale && (scale.dir !== 'in' || scale.carries !== 'signal')) bad(`${SCALE.name} is a signal input`);
  if (scale && !row.scaleUp) bad(`only a part with a scale-up has a ${SCALE.name} input`);
  if (row.scaleUp) {
    const { factor, perDay } = row.scaleUp;
    if (!row.serves || !scale) bad(`a part with a scale-up serves and has a ${SCALE.name} input`);
    if (!(factor > 1) || !Number.isFinite(factor)) bad('a scale-up multiplies headroom by more than 1');
    if (!(perDay >= 0) || !Number.isFinite(perDay)) bad('a scale-up bills at least 0 a day');
  }
  if (row.gateway) {
    const { premium, reach, cache } = row.gateway;
    if (row.role !== 'controller') bad('only a controller is a gateway');
    if (!(premium >= 1) || !Number.isFinite(premium)) bad('a gateway bills a premium of at least 1');
    if (!(reach > 0 && reach < 1)) bad('a gateway leaves a share of reach above 0 and below 1');
    if (!(cache >= 0 && cache < 1)) bad('a gateway saves a share of tokens from 0 up to below 1');
  }
  if (row.gauges) {
    if (row.ports.length !== 1 || outs.size !== 1 || [...outs.values()][0]!.carries !== 'signal') {
      bad('a part that gauges the root tank has one signal output and no input');
    }
    const own = settings.get(FLOOR.name);
    if (!own || own.min !== FLOOR.min || own.max !== FLOOR.max || own.step !== FLOOR.step) {
      bad(`a part that gauges the root tank has a ${FLOOR.name} setting from ${FLOOR.min} to ${FLOOR.max} in steps of ${FLOOR.step}`);
    }
  }
  if (row.budgets) {
    if (row.ports.length !== 1 || outs.size !== 1 || [...outs.values()][0]!.carries !== 'signal') {
      bad('a part that keeps an error budget has one signal output and no input');
    }
    const own = settings.get(OBJECTIVE.name);
    if (!own || own.min !== OBJECTIVE.min || own.max !== OBJECTIVE.max || own.step !== OBJECTIVE.step) {
      bad(`a part that keeps an error budget has an ${OBJECTIVE.name} setting from ${OBJECTIVE.min} to ${OBJECTIVE.max} in steps of ${OBJECTIVE.step}`);
    }
  }
  const trigger = row.ports.find(p => p.name === TRIGGER.name);
  if (trigger && (trigger.dir !== 'in' || trigger.carries !== 'signal')) bad(`${TRIGGER.name} is a signal input`);
  if (trigger && !row.rollsBack) bad(`only a part that rolls back has a ${TRIGGER.name} input`);
  if (row.rollsBack) {
    if (!trigger) bad(`a part that rolls back has a ${TRIGGER.name} input`);
    if (row.cuts.mitigate === undefined) bad('a part that rolls back cuts mitigate');
  }
  if (row.provokes) {
    if (row.ports.length !== 0) bad('a part that provokes has no ports');
    const own = settings.get(RATE.name);
    if (!own || own.min !== RATE.min || own.max !== RATE.max || own.step !== RATE.step) {
      bad(`a part that provokes has a ${RATE.name} setting from ${RATE.min} to ${RATE.max} in steps of ${RATE.step}`);
    }
  }
  if (row.contains && (row.ports.length !== 0 || row.role !== 'controller')) bad('a part that contains is a controller with no ports');
  const access = settings.get(ACCESS.name);
  if (access) {
    if (!row.responds) bad(`only a part that responds has a ${ACCESS.name} setting`);
    for (const key of ['min', 'max', 'step'] as const) {
      if (access[key] !== ACCESS[key]) bad(`${ACCESS.name} runs from ${ACCESS.min} to ${ACCESS.max} in steps of ${ACCESS.step}`);
    }
    if (access.options?.join() !== ACCESS.options!.join()) bad(`${ACCESS.name} picks one of ${ACCESS.options!.join(', ')}`);
  }
  if (row.switches) {
    const into = row.ports.filter(p => p.dir === 'in' && p.carries !== 'signal');
    const select = row.ports.find(p => p.name === SELECT.name);
    const carries = into[0]?.carries;
    if (
      row.estimates ||
      row.ports.length !== 4 ||
      into.length !== 1 ||
      into[0]!.name !== 'in' ||
      select?.dir !== 'in' ||
      select.carries !== 'signal' ||
      !SWITCH_OUTS.every(name => outs.get(name)?.carries === carries)
    ) {
      bad('a part that switches has one work input, a signal input select and outputs a and b that carry the same work');
    }
  }
  if (row.estimates) {
    const { noise } = row.estimates;
    if (!(noise >= 0 && noise <= 1)) bad('an estimate is off by a noise between 0 and 1');
    if (row.ports.length !== 3 || row.ports[0]!.dir !== 'in' || row.ports[0]!.name !== 'in' || row.ports[0]!.carries !== 'ticket' || !ESTIMATE_OUTS.every(name => outs.get(name)?.carries === 'ticket')) {
      bad('a part that estimates takes tickets in and sends them out of easy and hard');
    }
    const own = settings.get(DIFFICULTY_LEVEL.name);
    if (!own || own.min !== DIFFICULTY_LEVEL.min || own.max !== DIFFICULTY_LEVEL.max || own.step !== DIFFICULTY_LEVEL.step) {
      bad(`a part that estimates has a ${DIFFICULTY_LEVEL.name} setting from ${DIFFICULTY_LEVEL.min} to ${DIFFICULTY_LEVEL.max} in steps of ${DIFFICULTY_LEVEL.step}`);
    }
    if (!(row.cost > 0) || row.account !== 'tokens') bad('a part that estimates bills tokens for each ticket');
  }
  const tier = settings.get(TIER.name);
  if (tier && !row.advises) bad(`only a part that advises has a ${TIER.name} setting`);
  if (row.advises) {
    if (row.role !== 'controller' || row.ports.length !== 1 || outs.get(ADVICE.name)?.carries !== 'signal') {
      bad(`a part that advises is a controller with one signal output, ${ADVICE.name}`);
    }
    if (!tier) bad(`a part that advises has a ${TIER.name} setting`);
    else if (tier.min !== TIER.min || tier.max !== TIER.max || tier.step !== TIER.step || tier.options?.join() !== TIER.options!.join()) {
      bad(`${TIER.name} runs from ${TIER.min} to ${TIER.max} in steps of ${TIER.step}, picking one of ${TIER.options!.join(', ')}`);
    }
  }
  const advice = row.ports.find(p => p.dir === 'in' && p.name === ADVICE.name);
  if (advice && (advice.carries !== 'signal' || row.model === null)) bad(`only a part with a model has an ${ADVICE.name} input, and it is a signal input`);
  if (row.collects) {
    const { perUserPerDay, duplicates, loud, bugs, injected } = row.collects;
    if (row.role !== 'source' || row.ports.length !== 1 || row.ports[0]!.dir !== 'out' || row.ports[0]!.carries !== 'request') {
      bad('a part that collects is a source with one output that carries request');
    }
    if (!(perUserPerDay >= 0) || !Number.isFinite(perUserPerDay)) bad('a part that collects files at least 0 requests for each user each day');
    for (const [name, share] of [['duplicates', duplicates], ['loud', loud], ['bugs', bugs], ['injected', injected]] as const) {
      if (!(share >= 0 && share <= 1)) bad(`the share of ${name} is between 0 and 1`);
    }
  }
  if (row.refines) {
    const { clarity } = row.refines;
    if (row.role !== 'worker' || row.model === null) bad('a part that refines is a worker with a model');
    if (row.ports.some(p => p.dir === 'in' && p.carries !== 'request' && p.carries !== 'signal')) bad('a part that refines takes only requests, and signals');
    if (outs.get('gave up')?.carries !== 'request') bad('a part that refines gives requests up out of gave up');
    if (clarity.length !== DEPTH.options!.length || clarity.some((c, i) => !(c > 0 && c < 1) || (i > 0 && c < clarity[i - 1]!))) {
      bad(`a part that refines names a clarity above 0 and below 1 for each ${DEPTH.name}, none lower than the one before`);
    }
  }
  if (row.plans) {
    if (row.role !== 'worker' || row.model === null || row.refines) bad('a part that plans is a worker with a model that does not refine');
    if (row.ports.some(p => p.dir === 'in' && p.carries !== 'ticket' && p.carries !== 'signal')) bad('a part that plans takes only tickets, and signals');
    if (outs.get('gave up')?.carries !== 'ticket') bad('a part that plans gives tickets up out of gave up');
  }
  if (row.joins) {
    const into = row.ports.filter(p => p.dir === 'in' && p.carries !== 'signal');
    if (row.role !== 'controller' || row.model !== null || into.length !== 1 || into[0]!.carries !== 'change' || into[0]!.name !== 'in' || outs.get('done')?.carries !== 'change') {
      bad('a part that joins is a controller with no model, one work input in that carries change, and a done output that carries change');
    }
    if (row.capacity !== 0) bad('a part that joins works nothing: it holds');
  }
  if (row.answers) {
    if (row.role !== 'worker' || row.model === null || row.refines || row.plans || row.gardens) bad('a part that answers support is a worker with a model that neither refines, plans nor gardens');
    if (row.ports.length !== 1 || outs.get('done')?.carries !== 'request') bad('a part that answers support has no input and one output, done, that carries request');
    if (!(row.answers.misfile >= 0 && row.answers.misfile <= 1)) bad('the share of answers that misfile is between 0 and 1');
    if (!(row.capacity >= 1)) bad('a part that answers support works at least one request at a time');
    if (!(row.cost > 0) || row.account !== 'tokens') bad('a part that answers support bills tokens for each answer');
  }
  if (settings.has(DEPTH.name) && !row.refines) bad(`only a part that refines has a ${DEPTH.name} setting`);
  if (row.measures) {
    const { tokens, every } = row.measures;
    if (row.role !== 'sensor' || !row.reports.includes('models')) bad('a part that measures is a sensor that reports models');
    if (!(tokens > 0) || !Number.isFinite(tokens)) bad('a part that measures bills tokens above 0 for each version');
    if (!Number.isInteger(every) || every < 1) bad('a part that measures runs its set every whole number of days of at least 1');
  }
  const version = settings.get(VERSION.name);
  if (version) {
    if (row.role !== 'worker' || row.model === null) bad(`only a worker with a model has a ${VERSION.name} setting`);
    if (version.min !== VERSION.min || version.max !== VERSION.max || version.step !== VERSION.step) {
      bad(`${VERSION.name} runs from ${VERSION.min} to ${VERSION.max} in steps of ${VERSION.step}`);
    }
  }
  if (row.screens) {
    const into = row.ports.filter(p => p.dir === 'in');
    if (row.role !== 'gate' || row.lens === null || row.model !== null || into.length !== 1 || into[0]!.name !== 'in' || into[0]!.carries !== 'request' || !OUTCOMES.every(name => outs.get(name)?.carries === 'request')) {
      bad('a part that screens is a gate with a lens, no model, one input in that carries request and done, failed and gave up outputs that carry request');
    }
    if (!(row.screens.catches >= 0 && row.screens.catches <= 1)) bad('the chance of catching an injected request is between 0 and 1');
  }
  const tools = row.ports.find(p => p.dir === 'in' && p.name === TOOLS.name);
  if (tools && (tools.carries !== 'signal' || row.role !== 'worker' || row.model === null || row.refines)) {
    bad(`only a worker that rolls changes has a ${TOOLS.name} input, and it is a signal input`);
  }
  if (tools && !['ticket', 'request'].every(type => row.ports.some(p => p.dir === 'in' && p.carries === type))) {
    bad(`a part with a ${TOOLS.name} input takes tickets and requests`);
  }
  for (const wanted of [TAKES, ORDER, MIX, ASK_BELOW, WAIT]) {
    const own = settings.get(wanted.name);
    if (!tools && own) bad(`only a part with a ${TOOLS.name} input has a ${wanted.name} setting`);
    if (tools && (!own || own.min !== wanted.min || own.max !== wanted.max || own.step !== wanted.step || own.options?.join() !== wanted.options?.join())) {
      bad(`a part with a ${TOOLS.name} input has a ${wanted.name} setting from ${wanted.min} to ${wanted.max} in steps of ${wanted.step}${wanted.options ? `, picking one of ${wanted.options.join(', ')}` : ''}`);
    }
  }
  const backlogAccess = settings.get(BACKLOG_ACCESS.name);
  if (backlogAccess && !row.connects) bad(`only a part that connects has an ${BACKLOG_ACCESS.name} setting`);
  if (row.connects) {
    if (row.role !== 'controller' || row.ports.length !== 1 || outs.get(TOOLS.name)?.carries !== 'signal') {
      bad(`a part that connects is a controller with one signal output, ${TOOLS.name}`);
    }
    if (!backlogAccess || backlogAccess.min !== BACKLOG_ACCESS.min || backlogAccess.max !== BACKLOG_ACCESS.max || backlogAccess.step !== BACKLOG_ACCESS.step || backlogAccess.options?.join() !== BACKLOG_ACCESS.options!.join()) {
      bad(`a part that connects has an ${BACKLOG_ACCESS.name} setting from ${BACKLOG_ACCESS.min} to ${BACKLOG_ACCESS.max} in steps of ${BACKLOG_ACCESS.step}, picking one of ${BACKLOG_ACCESS.options!.join(', ')}`);
    }
  }
  if (row.chats && (row.connects || row.role !== 'controller' || row.ports.length !== 1 || outs.get(TOOLS.name)?.carries !== 'signal')) {
    bad(`a part that chats is a controller with one signal output, ${TOOLS.name}, and does not connect`);
  }
  if (row.gardens) {
    const every = settings.get(GARDEN_EVERY.name);
    if (row.role !== 'worker' || row.model === null || row.refines || row.plans) bad('a part that gardens is a worker with a model that neither refines nor plans');
    if (row.ports.length !== 1 || outs.get('done')?.carries !== 'change') bad('a part that gardens takes nothing in and has one output, done, that carries change');
    if (!every || every.min !== GARDEN_EVERY.min || every.max !== GARDEN_EVERY.max || every.step !== GARDEN_EVERY.step) {
      bad(`a part that gardens has an ${GARDEN_EVERY.name} setting from ${GARDEN_EVERY.min} to ${GARDEN_EVERY.max} in steps of ${GARDEN_EVERY.step}`);
    }
  }
  if (row.knows) {
    const { stale, lift, harm } = row.knows;
    if (row.role !== 'controller' || row.ports.length !== 0) bad('a part that knows is a controller with no ports');
    if (!(stale > 0 && stale < 1)) bad('the level under which knowledge is stale is above 0 and below 1');
    if (!(lift > 0 && harm > 0)) bad('knowledge lifts and harms by more than 0');
  }
  if (row.notes) {
    if (row.role !== 'controller' || row.ports.length !== 0) bad('a part that keeps notes is a controller with no ports');
    if (!(row.notes.context >= 0 && row.notes.minutes >= 0)) bad('notes add no less than 0 context and 0 minutes');
  }
  if (row.compacts) {
    if (row.role !== 'controller' || row.ports.length !== 0) bad('a part that compacts is a controller with no ports');
    if (!(row.compacts.tokens > 0)) bad('a compaction bills more than 0 tokens');
    if (!(row.compacts.loss > 0 && row.compacts.loss < 1)) bad('a compaction drops more than 0 and less than all of the correctness');
  }
  if (row.alerts && !row.ports.some(p => p.dir === 'out' && p.carries === 'signal')) bad('a part that alerts has a signal output');
  if (row.reports.length > 0) {
    for (const port of row.ports) {
      if (port.dir === 'out' && port.carries === 'signal' && signalReading(row, port.name) === null && !row.alerts) {
        bad(`${port.name} is a signal output of a sensor, so it is named for a reading in a group the sensor reports`);
      }
    }
  }
  if (row.responds) {
    if (!row.ports.some(p => p.dir === 'in' && p.carries === 'signal')) bad('a part that responds takes signals');
    if (!(row.capacity >= 1)) bad('a part that responds works at least one incident at a time');
    if (!(row.cost > 0) || row.account !== 'tokens') bad('a part that responds draws tokens for each stage');
  }
  if (row.serves) {
    if (row.deploys) bad('a part that serves does not also deploy');
    if (!row.ports.some(p => p.dir === 'in' && p.carries === 'release')) bad('a part that serves takes releases');
  }
  if (row.headroom > 0 && !row.serves) bad('only a part that serves has headroom');
  if (!(row.headroom >= 0) || !Number.isFinite(row.headroom)) bad('headroom is a number of users of at least 0');
  if (row.model) {
    const { reach, provider } = row.model;
    if (!provider) bad('a model has a provider');
    if (!(reach >= 0 && reach <= 1)) bad('a model reaches between 0 and 1');
    if (!(row.model.context > 0)) bad('a model has a context ceiling above 0');
    const level = row.refines ? DEPTH : EFFORT;
    const effort = settings.get(level.name);
    if (!effort || effort.min !== level.min || effort.max !== level.max || effort.step !== level.step) {
      bad(`a part with a model has ${level === DEPTH ? 'a' : 'an'} ${level.name} setting from ${level.min} to ${level.max} in steps of ${level.step}`);
    }
    if (row.ports.some(p => p.dir === 'in' && p.carries === 'release')) {
      bad('a part with a model takes tickets and changes');
    }
    const made = row.answers ? 'request' : row.refines || row.plans ? 'ticket' : 'change';
    if (outs.get('done')?.carries !== made) bad(`a part with a model sends ${made}s out of done`);
  }
}
