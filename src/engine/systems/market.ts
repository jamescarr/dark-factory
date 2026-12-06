/**
 * The market. The product is the set of features shipped so far; a change ships when the release
 * that carries it goes live, never when it merges. Each segment is a funnel of people: unaware,
 * aware, signed up, active and paying. Nobody signs up until the product covers every minimum
 * need of the segment, and the people of a segment only move between stages, so paying never
 * passes its size. A day's movement is computed from the stocks the day began with. Subscribers
 * bill monthly as revenue; features cost upkeep every day.
 *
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
 * Placeholder numbers until the balance bullet. Money is in dollars.
 */
import { CLOCK, dayOf, minuteOfDay } from '../clock';
import { writerOf } from '../marketing';
import { defectsOf, fitOf, checkSegment, type Feature, type SegmentRow } from '../market';
import { cost, revenue } from '../money';
import { SEGMENTS } from '../segments';
import type { System } from '../system';
import { emit } from '../world';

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
};

export type MarketTuning = typeof MARKET;

interface Stock {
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
}

interface Heard {
  readonly day: number;
  readonly value: number;
}

interface Market {
  readonly features: Feature[];
  readonly shipped: Set<number>;
  readonly stocks: Stock[];
  visits: number;
  churned: number;
  /** Reputation as announced, by the day it settled; the next one the lag has not yet reached. */
  readonly heard: Heard[];
  next: number;
  /** The reputation the market feels now. */
  felt: number;
  /** Subscribers at the end of each whole month so far. */
  readonly months: number[];
  /** The aware at the end of each whole month so far, all segments together. */
  readonly awareness: number[];
  /** The day the product first shipped, or -1 before it did. */
  since: number;
}

const DAYS = CLOCK.daysPerMonth;
const MONTH_MINUTES = DAYS * CLOCK.minutesPerDay;

const whole = (n: number) => Math.floor(n + 1e-9);

function tuningOf(rows: readonly SegmentRow[], numbers: MarketTuning): Record<string, number> {
  const flat: Record<string, number> = { ...numbers };
  for (const row of rows) {
    flat[`${row.name}.size`] = row.size;
    flat[`${row.name}.price`] = row.price;
    flat[`${row.name}.patience`] = row.patience;
    for (const n of row.needs) {
      flat[`${row.name}.need.${n.need}.value`] = n.value;
      flat[`${row.name}.need.${n.need}.minimum`] = n.minimum ? 1 : 0;
    }
  }
  return flat;
}

export function marketOf(rows: readonly SegmentRow[], tuning: MarketTuning = MARKET): System<Market> {
  rows.forEach(checkSegment);

  const refit = (state: Market) => {
    rows.forEach((row, i) => {
      state.stocks[i]!.fit = fitOf(row, state.features);
      state.stocks[i]!.defects = defectsOf(row, state.features);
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
      stocks: rows.map(() => ({ aware: 0, signedUp: 0, active: 0, paying: 0, fit: 0, defects: 0, counted: 0 })),
      visits: 0,
      churned: 0,
      heard: [],
      next: 0,
      felt: 1,
      months: [],
      awareness: [],
      since: -1,
    }),
    on(world, state, event) {
      switch (event.kind) {
        case 'reputation':
          state.heard.push({ day: dayOf(event.t), value: event.data.value as number });
          return;
        case 'deploy': {
          if (event.data.op !== 'live') return;
          // The release is still in the world while its `live` event is handled.
          const release = world.items.get(event.data.id as number);
          if (release?.type !== 'release') return;
          for (const change of release.changes) {
            if (state.shipped.has(change.id)) continue;
            state.shipped.add(change.id);
            state.features.push({
              id: change.id,
              need: change.need,
              fit: change.quality.fit,
              quality: change.quality.correctness,
              upkeep: tuning.upkeepPerMonth * (2 - change.quality.maintainability),
            });
          }
          refit(state);
          if (state.since < 0 && state.features.length > 0) state.since = dayOf(event.t);
        }
      }
    },
    tick(world, state) {
      const last = (world.t + 1) % MONTH_MINUTES === 0;
      if (last) {
        const amount = subscribers(state) * world.price;
        if (amount > 0) revenue(world, amount, 'subscriptions');
        state.months.push(subscribers(state));
        state.awareness.push(total(state, 'aware'));
      }
      if (minuteOfDay(world.t) !== 0 || state.features.length === 0) return;

      const day = dayOf(world.t);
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

      const upkeep = state.features.reduce((sum, f) => sum + f.upkeep, 0) / DAYS;
      if (upkeep > 0) cost(world, 'upkeep', upkeep, 'product');
    },
    readings: (world, state) => [
      { key: 'price', value: world.price },
      { key: 'features', value: state.features.length },
      { key: 'aware', value: total(state, 'aware') },
      { key: 'awareness by month', value: state.awareness.length === 0 ? 'none' : state.awareness.join(', ') },
      { key: 'visits', value: whole(state.visits) },
      { key: 'signed up', value: total(state, 'signedUp') },
      { key: 'active', value: total(state, 'active') },
      { key: 'subscribers', value: subscribers(state) },
      { key: 'churned', value: whole(state.churned) },
      { key: 'subscribers by month', value: state.months.length === 0 ? 'none' : state.months.join(', ') },
    ],
  };
}

export const market = marketOf(SEGMENTS);
