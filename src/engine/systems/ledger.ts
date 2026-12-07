/**
 * The company ledger. The run starts with cash and credits for models, cloud and CI that expire.
 * The cash is one of three starts, `standard` unless a `start` command named another before the
 * first move; a start sets the opening cash and never the credits.
 * Every cost event is billed as it happens, credits first, the rest from cash. Funding a token tank
 * pays for its tokens when the player funds it: the cash leaves then, and later token costs draw on
 * what was paid before they touch cash. Rent and fixed overhead bill every day, a thirtieth of the
 * month's each, whatever the player does. Revenue lands in cash. A funding round's cash lands in
 * cash too, but it is not revenue. The run ends when cash goes below zero. Burn is cash out less
 * cash in over the last 30 days, scaled to a 30-day rate while the run is younger than that; runway is cash over burn.
 * Cash out also adds up for each calendar month, shown as `burn by month`: bills paid and tank
 * funding, which is cash out when it is funded. Revenue adds up the same way, and `first month in
 * profit` names the first whole month whose revenue was above nothing and covered that month's cash out.
 *
 * Placeholder numbers until the balance bullet. Money is in dollars.
 */
import { CLOCK, dayOf, minuteOfDay } from '../clock';
import { STRATEGY, strategyOf } from '../deploy';
import { cost } from '../money';
import { REASONS, type Reason } from '../reasons';
import type { System } from '../system';
import { end, type World } from '../world';

export const LEDGER = {
  /** The cash of the `standard` start, which a run has when it names none. */
  cash: 40000,
  /** The cash of the `lean` and the `flush` starts. */
  leanCash: 20000,
  flushCash: 80000,
  overheadPerMonth: 4000,
  /** Credits by cost account. They lapse after `creditDays` and never refill. */
  tokenCredit: 5000,
  cloudCredit: 3000,
  ciCredit: 1000,
  creditDays: 90,
};

export type LedgerTuning = typeof LEDGER;

/** The starts a run may name, smallest cash first, each with the tuning number that is its cash. */
export const STARTS = { lean: 'leanCash', standard: 'cash', flush: 'flushCash' } as const;
export type StartName = keyof typeof STARTS;
/** The start a run has when it names none. */
export const STANDARD: StartName = 'standard';

export const isStart = (name: unknown): name is StartName => typeof name === 'string' && Object.hasOwn(STARTS, name);

/** The cost accounts a credit can pay for. Every other account (rent, overhead) is cash only. */
const CREDIT_ACCOUNTS = { tokens: 'tokenCredit', cloud: 'cloudCredit', ci: 'ciCredit' } as const;
type CreditAccount = keyof typeof CREDIT_ACCOUNTS;

const isCreditAccount = (account: unknown): account is CreditAccount =>
  typeof account === 'string' && Object.hasOwn(CREDIT_ACCOUNTS, account);

const WINDOW = CLOCK.daysPerMonth;
/** One slot more than the window: a bill landing on the day after the last one billed must not reuse a day still in the window. */
const SLOTS = WINDOW + 1;

interface Ledger {
  /** The start in force: the last one taken, or `standard`. */
  start: StartName;
  cash: number;
  credits: Record<CreditAccount, number>;
  /** Tokens paid for by funding a tank, not yet spent. They pay for token costs once the credits are gone. */
  prepaid: number;
  /** Cash out and in by day, one slot per day of the trailing month and one spare. */
  out: number[];
  inn: number[];
  stamp: number[];
  /** Cash out by calendar month, indexed by how many whole months have passed. */
  months: number[];
  /** Revenue by calendar month, indexed like `months`. */
  earned: number[];
}

function slot(state: Ledger, day: number): number {
  const i = day % SLOTS;
  if (state.stamp[i] !== day) {
    state.stamp[i] = day;
    state.out[i] = 0;
    state.inn[i] = 0;
  }
  return i;
}

/** Cash out and in over the 30 days ending `last`, a day already billed. */
function month(state: Ledger, last: number): { out: number; inn: number } {
  let out = 0;
  let inn = 0;
  for (let i = 0; i < SLOTS; i++) {
    if (state.stamp[i]! > last - WINDOW && state.stamp[i]! <= last) {
      out += state.out[i]!;
      inn += state.inn[i]!;
    }
  }
  return { out, inn };
}

/** A day's share of a month's overhead, in whole dollars: any 30 days in a row add up to the month's. */
function overheadOn(day: number, perMonth: number): number {
  const k = day % WINDOW;
  return Math.floor((perMonth * (k + 1)) / WINDOW) - Math.floor((perMonth * k) / WINDOW);
}

/** The first whole month, counted from 1, whose revenue covered its cash out; `none` before there is one. */
function firstInProfit(t: number, state: Ledger): number | string {
  const whole = Math.floor(dayOf(t) / CLOCK.daysPerMonth);
  for (let index = 0; index < whole; index++) {
    const earned = state.earned[index] ?? 0;
    if (earned > 0 && earned >= (state.months[index] ?? 0)) return index + 1;
  }
  return 'none';
}

/** Cash out for each calendar month the run has reached, as the reading shows it. */
function burnByMonth(t: number, state: Ledger): string {
  const months = t === 0 ? 0 : Math.floor(dayOf(t) / CLOCK.daysPerMonth) + 1;
  if (months === 0) return 'none';
  return Array.from({ length: months }, (_, index) => Math.round(state.months[index] ?? 0)).join(', ');
}

/** What the placed parts cost per month: each row's rent, and the rent of the deploy strategy a part is set to. */
function monthlyRent(world: World): number {
  let rent = 0;
  for (const part of world.parts.values()) {
    rent += world.rules.parts.get(part.kind)!.rent;
    const strategy = world.stations.get(part.id)?.settings[STRATEGY.name];
    if (strategy !== undefined) rent += strategyOf(strategy).rent;
  }
  return rent;
}

/** The ledger of a world and the tuning it was made with, or undefined when the rules have no ledger. */
function ledgerOf(world: World): { readonly state: Ledger; readonly tuning: LedgerTuning } | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'ledger');
  return index < 0 ? undefined : { state: world.state[index] as Ledger, tuning: world.rules.systems[index]!.tuning as LedgerTuning };
}

/** Why a `start` naming `name` would change nothing: a name the table lacks, or a run that has moved. It is taken at minute 0 before any command but a `start`, any number of times. */
export function startRefusal(world: World, name: string): Reason | null {
  if (!isStart(name) || !ledgerOf(world)) return REASONS.noSuchStart;
  return world.t === 0 && !world.moved ? null : REASONS.runStarted;
}

/** One row of the starts: its name, its cash, and whether it is the one in force. */
export interface StartRow {
  readonly name: StartName;
  readonly cash: number;
  readonly chosen: boolean;
}

/** Every start, smallest cash first, with the one in force marked; none when the rules have no ledger. */
export function startRows(world: World): StartRow[] {
  const ledger = ledgerOf(world);
  if (!ledger) return [];
  return Object.entries(STARTS).map(([name, key]) => ({ name: name as StartName, cash: ledger.tuning[key], chosen: name === ledger.state.start }));
}

export function ledgerSystem(tuning: LedgerTuning = LEDGER): System<Ledger> {
  const creditsEnd = tuning.creditDays * CLOCK.minutesPerDay;
  return {
    name: 'ledger',
    tuning,
    init: () => ({
      start: STANDARD,
      cash: tuning[STARTS[STANDARD]],
      credits: { tokens: tuning.tokenCredit, cloud: tuning.cloudCredit, ci: tuning.ciCredit },
      prepaid: 0,
      out: new Array<number>(SLOTS).fill(0),
      inn: new Array<number>(SLOTS).fill(0),
      stamp: new Array<number>(SLOTS).fill(-SLOTS),
      months: [],
      earned: [],
    }),
    tick(world, state) {
      if (minuteOfDay(world.t) !== 0) return;
      const day = dayOf(world.t);
      const overhead = overheadOn(day, tuning.overheadPerMonth);
      if (overhead > 0) cost(world, 'overhead', overhead, 'ledger');
      if (world.ended !== null) return;
      const rent = monthlyRent(world);
      if (rent > 0) cost(world, 'rent', rent / CLOCK.daysPerMonth, 'ledger');
    },
    on(world, state, event) {
      switch (event.kind) {
        case 'start':
          // Taken only before the first move, so nothing has been billed or paid yet: the cash is the start's.
          state.start = event.data.name as StartName;
          state.cash = tuning[STARTS[state.start]];
          break;
        case 'revenue': {
          const amount = event.data.amount as number;
          state.cash += amount;
          state.inn[slot(state, dayOf(event.t))]! += amount;
          const month = Math.floor(dayOf(event.t) / CLOCK.daysPerMonth);
          state.earned[month] = (state.earned[month] ?? 0) + amount;
          break;
        }
        case 'investment':
          state.cash += event.data.amount as number;
          break;
        case 'cost': {
          let owed = event.data.amount as number;
          const { account } = event.data;
          if (isCreditAccount(account) && event.t < creditsEnd) {
            const used = Math.min(state.credits[account], owed);
            state.credits[account] -= used;
            owed -= used;
          }
          if (account === 'tokens') {
            const used = Math.min(state.prepaid, owed);
            state.prepaid -= used;
            owed -= used;
          }
          state.cash -= owed;
          state.out[slot(state, dayOf(event.t))]! += owed;
          const index = Math.floor(dayOf(event.t) / CLOCK.daysPerMonth);
          state.months[index] = (state.months[index] ?? 0) + owed;
          if (state.cash < 0) end(world, 'out of cash');
          break;
        }
        case 'tank': {
          if (event.data.op !== 'fund') break;
          // Funding a tank pays for its tokens now: the cash leaves, and the tokens are billed to what was paid.
          const amount = event.data.amount as number;
          state.cash -= amount;
          state.prepaid += amount;
          state.out[slot(state, dayOf(event.t))]! += amount;
          const month = Math.floor(dayOf(event.t) / CLOCK.daysPerMonth);
          state.months[month] = (state.months[month] ?? 0) + amount;
          if (state.cash < 0) end(world, 'out of cash');
          break;
        }
      }
    },
    readings(world, state) {
      // Bills land at the start of a day, so the last day billed is the one before `t`.
      const last = world.t === 0 ? -1 : dayOf(world.t - 1);
      const { out, inn } = month(state, last);
      const net = Math.max(0, ((out - inn) * WINDOW) / Math.min(WINDOW, Math.max(last + 1, 1)));
      const credit = (account: CreditAccount) => (world.t < creditsEnd ? state.credits[account] : 0);
      return [
        { key: 'start', value: state.start },
        { key: 'balance', value: state.cash },
        { key: 'burn', value: Math.round(net) },
        { key: 'rent', value: monthlyRent(world) },
        { key: 'runway', value: state.cash < 0 ? 0 : net === 0 ? Infinity : Math.round((state.cash / net) * 10) / 10 },
        { key: 'model credits', value: credit('tokens') },
        { key: 'cloud credits', value: credit('cloud') },
        { key: 'ci credits', value: credit('ci') },
        { key: 'prepaid tokens', value: state.prepaid },
        { key: 'burn by month', value: burnByMonth(world.t, state) },
        { key: 'first month in profit', value: firstInProfit(world.t, state) },
      ];
    },
  };
}

export const ledger = ledgerSystem();
