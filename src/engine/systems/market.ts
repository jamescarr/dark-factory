/**
 * The market. The product is the set of features shipped so far (a bug, debt or reliability change is not one); a change ships when the release
 * that carries it goes live, never when it merges. Each segment is a funnel of people: unaware,
 * aware, signed up, active and paying. Nobody signs up until the product covers every minimum
 * need of the segment, and the people of a segment only move between stages, so paying never
 * passes its size. A day's movement is computed from the stocks the day began with. Subscribers
 * bill monthly as revenue; features cost upkeep every day.
 *
 * A feature built from a request carries the request's value: it sets how much of its need the
 * feature answers (see `Feature.value`). The system hears each request arrive and keeps what it is
 * worth and the day it came. Value has a half-life from that day: it fades while the work waits,
 * so a feature carries what the request was worth less what the wait cost, and more slowly once the
 * feature has shipped. The true value, as it was the day the request arrived, is what a sensor that
 * reports the market reveals, and a competitor shipping what a request asked for takes most of it. The value of a feature
 * that shipped becomes a reading in the `market` group once a sensor that reports the market has been placed for `revealDays` days in a row since it shipped (see `worth.ts`).
 * The market has an appetite: each segment takes up only `appetite` new features a month, of those
 * that answer a need it has. A feature past that costs upkeep from the day it ships and brings
 * that segment no users; it waits, and is taken up in a month with room, oldest first.
 * Awareness fades. The aware forget at a set share a day, and the news of a product is loudest the
 * day it first ships and halves every `buzzHalfLifeDays` after: with nobody paying for marketing,
 * the people who hear of it peak and fall back. Marketing spend buys the unaware's ear on top of
 * that news, with falling returns: each extra dollar a day reaches fewer people, up to a cap, and the
 * tier writing the work keeps only its `pull` of each dollar.
 *
 * Retention follows reputation after a lag. The market hears each `reputation` event and keeps
 * its newest value that is at least `reputationLagDays` old; the subscribers leave at a rate that
 * grows with what that value lacks. So an outage costs nothing on the day and a great deal weeks
 * later, and the subscribers are slow to return because reputation is.
 *
 * A segment with an SLA is promised uptime. The market sums the outage minutes of each month, as
 * `outage` reads them from the truth, and when the month's bill goes out a minute past the SLA
 * refunds a share of one month's bill to each of the segment's subscribers, as a `penalty` cost.
 *
 * A feature costs upkeep for as long as it stays in the product, and counts towards the features
 * that make every defect and every release likelier to fail (see `incident.ts`), whether or not
 * anyone uses it. The `sunset` event takes one out: its upkeep and its share of that load go, and
 * where the need it answered is no longer answered as well, a seeded share of the people the
 * segment holds go back to aware, as the people who churn do. A feature that has been live a while and that no segment with
 * people in it needs is unused; `features unused` counts them and `unusedFeatures` names them.
 *
 * A launch (the `launch` event) tells the unaware at once: of the unaware of each segment a share of
 * `launchBurst` hears, scaled by how new the product is to that segment since the last launch (see
 * `noveltyOf`), down to `launchStale` of it when nothing is. `launch lift` lists the people each
 * launch made aware.
 *
 * Placeholder numbers until the balance bullet. Money is in dollars.
 */
import { CLOCK, dayOf, minuteOfDay } from '../clock';
import { writerOf } from '../marketing';
import { draw, drawKey } from '../draw';
import { bestFits, defectsOf, fitOf, checkSegment, noveltyOf, NEEDS, type Feature, type SegmentRow } from '../market';
import { outage } from '../incident';
import { FEATURE } from '../item';
import { cost, revenue } from '../money';
import { SEGMENTS } from '../segments';
import { sensing } from '../sight';
import type { System } from '../system';
import { emit, type World } from '../world';
import { newWorth, type Worth } from '../worth';

export const MARKET = {
  /** Share of the unaware who hear of the product each day, on the day it first ships and before the news fades. */
  awarenessPerDay: 0.01,
  /** Days after the first ship in which the news is half as loud. */
  buzzHalfLifeDays: 180,
  /** Share of the aware who forget the product each day. */
  awarenessFadePerDay: 0.005,
  /** Share of the unaware that marketing reaches each day at most, however much is spent. */
  reachCapPerDay: 0.05,
  /** Dollars a day, after the tier's pull, that reach half of `reachCapPerDay`. */
  reachHalfDollarsPerDay: 10,
  /** Share of the aware who visit each day. */
  visitPerDay: 0.1,
  /** Share of visitors who sign up, at full fit. */
  signupRate: 0.2,
  /** Share of the signed up who activate each day, at full fit. */
  activationPerDay: 0.2,
  /** Share of the active who decide to pay or leave each day. */
  decidePerDay: 0.1,
  /** How sharply conversion falls as the price passes what the segment bears. */
  priceCurve: 3,
  /** Share of subscribers who leave in a month, whatever the product does. */
  churnPerMonth: 0.03,
  /** Extra monthly churn for each unit of defects past the segment's patience. */
  defectChurnPerMonth: 0.5,
  /** Days before the market feels a change in reputation. */
  reputationLagDays: 21,
  /** Extra monthly churn at a reputation of 0, falling in proportion as reputation rises to 1. */
  reputationChurnPerMonth: 3,
  /**
   * Monthly upkeep of a feature of the worst maintainability; the best costs half of it. Low enough
   * that a handful of features nobody needs costs less over the months a company lasts than the
   * overhead the company would have paid anyway, so shipping a misfit never ends a run sooner than
   * shipping nothing, and low enough that the hundreds of features one click a day ships in a
   * season weigh on the bank without ending the run on their own.
   */
  upkeepPerMonth: 5,
  /** Days in a row a sensor that reports the market must be placed after a feature ships before the true value of the request it was built from is a reading. */
  revealDays: 14,
  /** Days in which the value of a request that waits for work is half of what it was. */
  waitingHalfLifeDays: 90,
  /** Days in which the value of a feature that has shipped is half of what it was; slower than waiting. */
  shippedHalfLifeDays: 360,
  /** Days a feature must have been live before nobody using it makes it unused. */
  unusedAfterDays: 14,
  /**
   * The most of a segment's people who leave when a sunset takes away everything that answered a
   * need of theirs; the share that does is a draw from this, in proportion to how much of the
   * segment's fit the sunset took.
   */
  sunsetChurn: 0.3,
  /** Share of the unaware who hear at once at a launch, when everything the segment needs is new. */
  launchBurst: 0.3,
  /** Share of that burst a launch with nothing new still reaches. */
  launchStale: 0.05,
};

export type MarketTuning = typeof MARKET;

interface Stock {
  /** The segment this is the stock of. */
  readonly name: string;
  aware: number;
  signedUp: number;
  active: number;
  /** Subscribers; whole people only when counted. */
  paying: number;
  /** `fitOf` and `defectsOf` for the features shipped now. */
  fit: number;
  defects: number;
  /** Whole subscribers last announced. */
  counted: number;
  /** New features the segment has taken up this month. */
  taken: number;
  /** The features past its appetite, oldest first: in the product, and bringing it no users yet. */
  readonly waiting: Set<number>;
}

interface Heard {
  readonly day: number;
  readonly value: number;
}

export interface Market {
  readonly features: Feature[];
  /** Every change that ever shipped, sunset ones too, so a change is never a feature twice. */
  readonly shipped: Set<number>;
  /** The day each live feature went live, by change. */
  readonly liveSince: Map<number, number>;
  /** The live features nobody uses, as of the last day's end. */
  unused: number[];
  /** Features taken out by a sunset. */
  sunset: number;
  /** Features that shipped past the appetite of a segment that needs them, each counted once. */
  past: number;
  /** What requests lost to waiting, summed over the features built from them: their value on arrival less their value on the day they shipped. */
  lostWaiting: number;
  readonly stocks: Stock[];
  visits: number;
  churned: number;
  /** Reputation as announced, by the day it settled; the next one the lag has not yet reached. */
  readonly heard: Heard[];
  next: number;
  /** The reputation the market feels now. */
  felt: number;
  /** What requests are truly worth and when they came, and which features were built from them. */
  readonly worth: Worth;
  /** Subscribers at the end of each whole month so far. */
  readonly months: number[];
  /** Outage minutes so far this month. */
  down: number;
  /** Dollars paid out in SLA penalties. */
  penalties: number;
  /** The aware at the end of each whole month so far, all segments together. */
  readonly awareness: number[];
  /** The day the product first shipped, or -1 before it did. */
  since: number;
  /** The best fit the product had for each need when the last launch went out; all 0 before the first. */
  launched: number[];
  /** The people each launch made aware, in order. */
  readonly lifts: number[];
  /** The most subscribers the run has had at the end of any day, all segments together. */
  peak: number;
  /** The aware at the start of each day so far, all segments together, indexed by day. */
  readonly byDay: number[];
  /** Features that shipped since the last launch. */
  fresh: number;
  /** Days in a row, as of the last day's start, that a sensor has reported the market. */
  watching: number;
}

const DAYS = CLOCK.daysPerMonth;
const MONTH_MINUTES = DAYS * CLOCK.minutesPerDay;
const SUNSET = drawKey('market.sunset');
const hundredths = (n: number) => Math.round(n * 100) / 100;

const whole = (n: number) => Math.floor(n + 1e-9);

/** Dollars a month the features in the product cost to keep. */
const monthlyUpkeep = (state: Market) => state.features.reduce((sum, f) => sum + f.upkeep, 0);

/** True when a segment with people in it needs what the feature answers. */
const used = (row: SegmentRow, feature: Feature, stock: Stock) =>
  feature.need !== undefined &&
  row.needs.some(n => n.need === feature.need) &&
  !stock.waiting.has(feature.id) &&
  whole(stock.signedUp + stock.active + stock.paying) > 0;

function tuningOf(rows: readonly SegmentRow[], numbers: MarketTuning): Record<string, number> {
  const flat: Record<string, number> = { ...numbers };
  for (const row of rows) {
    flat[`${row.name}.size`] = row.size;
    flat[`${row.name}.price`] = row.price;
    flat[`${row.name}.patience`] = row.patience;
    flat[`${row.name}.appetite`] = row.appetite;
    for (const n of row.needs) {
      flat[`${row.name}.need.${n.need}.value`] = n.value;
      flat[`${row.name}.need.${n.need}.minimum`] = n.minimum ? 1 : 0;
    }
    if (row.sla) {
      flat[`${row.name}.sla.minutes`] = row.sla.minutes;
      flat[`${row.name}.sla.refundPerMinute`] = row.sla.refundPerMinute;
    }
  }
  return flat;
}

/** The mean true value of the features built from requests, to two decimals; `none` before the first. */
function valueBuilt({ built }: Worth): number | string {
  if (built.length === 0) return 'none';
  return Math.round((built.reduce((sum, b) => sum + b.value, 0) / built.length) * 100) / 100;
}

/** The `market` system's state, or undefined when the rules have no such system. */
export function marketState(world: World): Market | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'market');
  return index < 0 ? undefined : (world.state[index] as Market);
}

/** The ids of the features in the product now, oldest first. */
export function featuresOf(world: World): number[] {
  return marketState(world)?.features.map(f => f.id) ?? [];
}

/** The ids of the live features that nobody uses, as of the last day's end. The truth: a player learns the count from `analytics`. */
export function unusedFeatures(world: World): readonly number[] {
  return marketState(world)?.unused ?? [];
}

/** How many features shipped since the last launch; 0 in a world with no market. */
export function freshFeatures(world: World): number {
  return marketState(world)?.fresh ?? 0;
}

/** How many launches have gone out. */
export function launchCount(world: World): number {
  return marketState(world)?.lifts.length ?? 0;
}

/** The people aware of the product at the start of `day`, all segments together; the first day's when `day` is before it, 0 where the run has not been. The truth: a player learns of it from `analytics`. */
export function awareOn(world: World, day: number): number {
  return marketState(world)?.byDay[Math.max(0, day)] ?? 0;
}

/** Days in a row a sensor has reported the market, as of the last day's start; 0 in a world with no market. */
export function watchedDays(world: World): number {
  return marketState(world)?.watching ?? 0;
}

export function marketOf(rows: readonly SegmentRow[], tuning: MarketTuning = MARKET): System<Market> {
  rows.forEach(checkSegment);

  /** What each segment is served by: the features in the product less those still waiting for its appetite. */
  const refit = (state: Market) => {
    rows.forEach((row, i) => {
      const stock = state.stocks[i]!;
      const served = stock.waiting.size === 0 ? state.features : state.features.filter(f => !stock.waiting.has(f.id));
      stock.fit = fitOf(row, served);
      stock.defects = defectsOf(row, served);
    });
  };

  const total = (state: Market, key: 'aware' | 'signedUp' | 'active' | 'paying') =>
    whole(state.stocks.reduce((sum, s) => sum + s[key], 0));
  const subscribers = (state: Market) => state.stocks.reduce((sum, s) => sum + whole(s.paying), 0);

  return {
    name: 'market',
    tuning: tuningOf(rows, tuning),
    init: () => ({
      features: [],
      shipped: new Set(),
      liveSince: new Map(),
      unused: [],
      sunset: 0,
      past: 0,
      lostWaiting: 0,
      stocks: rows.map(row => ({ name: row.name, aware: 0, signedUp: 0, active: 0, paying: 0, fit: 0, defects: 0, counted: 0, taken: 0, waiting: new Set() })),
      visits: 0,
      churned: 0,
      heard: [],
      next: 0,
      felt: 1,
      worth: newWorth(),
      months: [],
      down: 0,
      penalties: 0,
      awareness: [],
      since: -1,
      launched: new Array<number>(NEEDS).fill(0),
      lifts: [],
      peak: 0,
      byDay: [],
      fresh: 0,
      watching: 0,
    }),
    on(world, state, event) {
      switch (event.kind) {
        case 'reputation':
          state.heard.push({ day: dayOf(event.t), value: event.data.value as number });
          return;
        case 'request':
          if (event.data.op === 'arrived') {
            const { id, value, kind, source, wanted, day } = event.data;
            state.worth.asked.set(id as number, { value: value as number, kind: kind as string, source: source as string, wanted: wanted as number, arrived: day as number });
          }
          // A competitor shipping what a request asked for lowers what it is truly worth; a feature built from it afterwards carries the lowered value.
          if (event.data.op === 'devalued') {
            const was = state.worth.asked.get(event.data.id as number);
            if (was) state.worth.asked.set(event.data.id as number, { ...was, value: event.data.value as number });
          }
          return;
        case 'deploy': {
          if (event.data.op !== 'live') return;
          // The release is still in the world while its `live` event is handled.
          const release = world.items.get(event.data.id as number);
          if (release?.type !== 'release') return;
          for (const change of release.changes) {
            // Only a feature enters the product; a bug, debt or reliability change ships and answers no need.
            if (change.kind !== FEATURE || state.shipped.has(change.id)) continue;
            state.shipped.add(change.id);
            // A change keeps the number of the request it was built from, so the request's worth is found by it.
            const asked = state.worth.asked.get(change.id);
            let value: number | undefined;
            if (asked) {
              state.worth.built.push({ id: change.id, value: asked.value, of: asked, sensed: 0, revealed: null });
              value = asked.value * 0.5 ** (Math.max(0, dayOf(event.t) - asked.arrived) / tuning.waitingHalfLifeDays);
              state.lostWaiting += asked.value - value;
            }
            state.liveSince.set(change.id, dayOf(event.t));
            state.features.push({
              id: change.id,
              need: change.need,
              fit: change.quality.fit,
              ...(value === undefined ? {} : { value }),
              quality: change.quality.correctness,
              upkeep: tuning.upkeepPerMonth * (2 - change.quality.maintainability),
            });
            state.fresh += 1;
            // Each segment that has the need takes the feature up while it has room this month.
            let over = false;
            rows.forEach((row, i) => {
              const stock = state.stocks[i]!;
              if (change.need === undefined || !row.needs.some(n => n.need === change.need)) return;
              if (stock.taken < row.appetite) stock.taken += 1;
              else {
                stock.waiting.add(change.id);
                over = true;
              }
            });
            if (over) state.past += 1;
          }
          refit(state);
          if (state.since < 0 && state.features.length > 0) state.since = dayOf(event.t);
          return;
        }
        case 'launch': {
          // A burst of the unaware hear at once, in proportion to what is new since the last launch.
          const now = bestFits(state.features);
          let lift = 0;
          rows.forEach((row, i) => {
            const s = state.stocks[i]!;
            const unaware = Math.max(0, row.size - s.aware - s.signedUp - s.active - s.paying);
            const novelty = noveltyOf(row, state.launched, now);
            const heard = unaware * tuning.launchBurst * (tuning.launchStale + (1 - tuning.launchStale) * novelty);
            s.aware += heard;
            lift += heard;
          });
          state.launched = now;
          state.fresh = 0;
          state.lifts.push(Math.round(lift));
          return;
        }
        case 'sunset': {
          const id = event.data.feature as number;
          const at = state.features.findIndex(f => f.id === id);
          if (at < 0) return;
          const was = state.stocks.map(s => s.fit);
          state.features.splice(at, 1);
          state.liveSince.delete(id);
          state.unused = state.unused.filter(u => u !== id);
          for (const stock of state.stocks) stock.waiting.delete(id);
          state.sunset += 1;
          refit(state);
          rows.forEach((row, i) => {
            const s = state.stocks[i]!;
            if (!(was[i]! > 0) || s.fit >= was[i]!) return;
            const share = tuning.sunsetChurn * draw(world.seed, SUNSET, id, i) * ((was[i]! - s.fit) / was[i]!);
            const left = (s.signedUp + s.active + s.paying) * share;
            state.churned += s.paying * share;
            s.aware += left;
            s.signedUp -= s.signedUp * share;
            s.active -= s.active * share;
            s.paying -= s.paying * share;
            const count = whole(s.paying);
            if (count !== s.counted) {
              s.counted = count;
              emit(world, 'subscribers', { segment: row.name, count });
            }
          });
        }
      }
    },
    tick(world, state) {
      const last = (world.t + 1) % MONTH_MINUTES === 0;
      state.down += outage(world);
      if (last) {
        const amount = subscribers(state) * world.price;
        if (amount > 0) revenue(world, amount, 'subscriptions');
        state.months.push(subscribers(state));
        rows.forEach((row, i) => {
          const past = row.sla ? state.down - row.sla.minutes : 0;
          const count = whole(state.stocks[i]!.paying);
          if (!(past > 0) || count === 0) return;
          const penalty = count * world.price * Math.min(1, past * row.sla!.refundPerMinute);
          if (!(penalty > 0)) return;
          state.penalties += penalty;
          cost(world, 'penalty', penalty, row.name);
        });
        state.down = 0;
        state.awareness.push(total(state, 'aware'));
      }
      if (minuteOfDay(world.t) === 0) {
        state.byDay[dayOf(world.t)] = total(state, 'aware');
        state.watching = sensing(world).has('market') ? state.watching + 1 : 0;
      }
      if (minuteOfDay(world.t) !== 0 || state.shipped.size === 0) return;

      const day = dayOf(world.t);
      // A new month: every segment's room is back, and the features that waited for it are taken up, oldest first.
      if (day % DAYS === 0) {
        for (const [i, row] of rows.entries()) {
          const stock = state.stocks[i]!;
          stock.taken = 0;
          for (const id of stock.waiting) {
            if (stock.taken >= row.appetite) break;
            stock.waiting.delete(id);
            stock.taken += 1;
          }
        }
        refit(state);
      }
      // What the features that shipped are worth fades a little every day.
      const fade = 0.5 ** (1 / tuning.shippedHalfLifeDays);
      let faded = false;
      state.features.forEach((f, at) => {
        if (f.value === undefined) return;
        state.features[at] = { ...f, value: f.value * fade };
        faded = true;
      });
      if (faded) refit(state);
      if (state.worth.built.length > 0) {
        // A day with no sensor that reports the market starts the count again.
        const sensed = sensing(world).has('market');
        for (const built of state.worth.built) {
          if (built.revealed !== null) continue;
          built.sensed = sensed ? built.sensed + 1 : 0;
          if (built.sensed >= tuning.revealDays) {
            built.revealed = world.t;
            emit(world, 'market', { op: 'revealed', id: built.id, value: built.value });
          }
        }
      }
      while (state.next < state.heard.length && state.heard[state.next]!.day <= day - tuning.reputationLagDays) {
        state.felt = state.heard[state.next++]!.value;
      }
      const distrust = (1 - state.felt) * tuning.reputationChurnPerMonth;
      const buzz = tuning.awarenessPerDay * 0.5 ** ((day - state.since) / tuning.buzzHalfLifeDays);
      const dollars = (world.marketing.budget / DAYS) * (writerOf(world.marketing.writer)?.pull ?? 0);
      const reach = (tuning.reachCapPerDay * dollars) / (dollars + tuning.reachHalfDollarsPerDay);
      const hearing = Math.min(1, buzz + reach);

      rows.forEach((row, i) => {
        const s = state.stocks[i]!;
        const unaware = Math.max(0, row.size - s.aware - s.signedUp - s.active - s.paying);
        const heard = unaware * hearing;
        const forgot = s.aware * tuning.awarenessFadePerDay;
        const visits = s.aware * tuning.visitPerDay;
        const signups = visits * tuning.signupRate * s.fit;
        const activated = s.signedUp * tuning.activationPerDay * s.fit;
        const decided = s.active * tuning.decidePerDay;
        const paid = decided / (1 + (world.price / row.price) ** tuning.priceCurve);
        const forgiven = row.patience * Math.min(1, row.price / world.price);
        const leave = Math.min(
          1,
          (tuning.churnPerMonth + Math.max(0, s.defects - forgiven) * tuning.defectChurnPerMonth + distrust) / DAYS,
        );
        const churned = s.paying * leave;

        state.visits += visits;
        state.churned += churned;
        s.aware += heard - forgot - signups + churned + (decided - paid);
        s.signedUp += signups - activated;
        s.active += activated - decided;
        s.paying += paid - churned;

        const count = whole(s.paying);
        if (count !== s.counted) {
          s.counted = count;
          emit(world, 'subscribers', { segment: row.name, count });
        }
      });

      const upkeep = monthlyUpkeep(state) / DAYS;
      if (upkeep > 0) cost(world, 'upkeep', upkeep, 'product');

      state.peak = Math.max(state.peak, subscribers(state));
      state.unused = state.features
        .filter(f => day - state.liveSince.get(f.id)! >= tuning.unusedAfterDays && !rows.some((row, i) => used(row, f, state.stocks[i]!)))
        .map(f => f.id);
    },
    readings: (world, state) => [
      { key: 'price', value: world.price },
      { key: 'features', value: state.features.length },
      { key: 'features sunset', value: state.sunset },
      { key: 'features unused', value: state.unused.length },
      { key: 'features past appetite', value: state.past },
      { key: 'value lost waiting', value: hundredths(state.lostWaiting) },
      { key: 'upkeep', value: Math.round(monthlyUpkeep(state) * 100) / 100 },
      { key: 'aware', value: total(state, 'aware') },
      { key: 'awareness by month', value: state.awareness.length === 0 ? 'none' : state.awareness.join(', ') },
      { key: 'launch lift', value: state.lifts.length === 0 ? 'none' : state.lifts.join(', ') },
      { key: 'visits', value: whole(state.visits) },
      { key: 'signed up', value: total(state, 'signedUp') },
      { key: 'active', value: total(state, 'active') },
      { key: 'subscribers', value: subscribers(state) },
      { key: 'most subscribers', value: state.peak },
      { key: 'churned', value: whole(state.churned) },
      { key: 'subscribers by segment', value: rows.map((row, i) => `${row.name} ${whole(state.stocks[i]!.paying)}`).join(', ') },
      { key: 'penalties', value: Math.round(state.penalties) },
      { key: 'values revealed', value: state.worth.built.filter(b => b.revealed !== null).length },
      { key: 'value of requests built', value: valueBuilt(state.worth) },
      { key: 'subscribers by month', value: state.months.length === 0 ? 'none' : state.months.join(', ') },
    ],
  };
}

export const market = marketOf(SEGMENTS);
