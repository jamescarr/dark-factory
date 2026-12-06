/**
 * The market. The product is the set of features shipped so far; a change ships when the release
 * that carries it goes live, never when it merges. Each segment is a funnel of people: unaware,
 * aware, signed up, active and paying. Nobody signs up until the product covers every minimum
 * need of the segment, and the people of a segment only move between stages, so paying never
 * passes its size. A day's movement is computed from the stocks the day began with. Subscribers
 * bill monthly as revenue; features cost upkeep every day.
 *
 * A feature built from a request carries the request's true value: it scales how well the feature
 * answers its need (see `Feature.value`). The system hears each request arrive and keeps what it is
 * worth. The value of a feature that shipped becomes a reading in the `market` group once a sensor
 * that reports the market has been placed for `revealDays` days in a row since it shipped (see `worth.ts`).
 *
 * Retention follows reputation after a lag. The market hears each `reputation` event and keeps
 * its newest value that is at least `reputationLagDays` old; the subscribers leave at a rate that
 * grows with what that value lacks. So an outage costs nothing on the day and a great deal weeks
 * later, and the subscribers are slow to return because reputation is.
 *
 * Placeholder numbers until the balance bullet. Money is in dollars.
 */
import { CLOCK, dayOf, minuteOfDay } from '../clock';
import { defectsOf, fitOf, checkSegment, type Feature, type SegmentRow } from '../market';
import { cost, revenue } from '../money';
import { SEGMENTS } from '../segments';
import { sensing } from '../sight';
import type { System } from '../system';
import { emit } from '../world';
import { newWorth, type Worth } from '../worth';

export const MARKET = {
  /** Share of the unaware who hear of the product each day. */
  awarenessPerDay: 0.01,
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
  /** Days a sensor that reports the market must be placed after a feature ships before the true value of the request it was built from is a reading. */
  revealDays: 14,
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
  /** What requests are truly worth, and which features were built from them. */
  readonly worth: Worth;
  /** Subscribers at the end of each whole month so far. */
  readonly months: number[];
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

/** The mean true value of the features built from requests, to two decimals; `none` before the first. */
function valueBuilt({ built }: Worth): number | string {
  if (built.length === 0) return 'none';
  return Math.round((built.reduce((sum, b) => sum + b.value, 0) / built.length) * 100) / 100;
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
      worth: newWorth(),
      months: [],
    }),
    on(world, state, event) {
      switch (event.kind) {
        case 'reputation':
          state.heard.push({ day: dayOf(event.t), value: event.data.value as number });
          return;
        case 'request':
          if (event.data.op === 'arrived') state.worth.asked.set(event.data.id as number, event.data.value as number);
          return;
        case 'deploy': {
          if (event.data.op !== 'live') return;
          // The release is still in the world while its `live` event is handled.
          const release = world.items.get(event.data.id as number);
          if (release?.type !== 'release') return;
          for (const change of release.changes) {
            if (state.shipped.has(change.id)) continue;
            state.shipped.add(change.id);
            // A change keeps the number of the request it was built from, so the request's worth is found by it.
            const value = state.worth.asked.get(change.id);
            if (value !== undefined) state.worth.built.push({ id: change.id, value, sensed: 0, revealed: null });
            state.features.push({
              id: change.id,
              need: change.need,
              fit: change.quality.fit,
              ...(value === undefined ? {} : { value }),
              quality: change.quality.correctness,
              upkeep: tuning.upkeepPerMonth * (2 - change.quality.maintainability),
            });
          }
          refit(state);
        }
      }
    },
    tick(world, state) {
      const last = (world.t + 1) % MONTH_MINUTES === 0;
      if (last) {
        const amount = subscribers(state) * world.price;
        if (amount > 0) revenue(world, amount, 'subscriptions');
        state.months.push(subscribers(state));
      }
      if (minuteOfDay(world.t) !== 0 || state.features.length === 0) return;

      const day = dayOf(world.t);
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

      rows.forEach((row, i) => {
        const s = state.stocks[i]!;
        const unaware = Math.max(0, row.size - s.aware - s.signedUp - s.active - s.paying);
        const heard = unaware * tuning.awarenessPerDay;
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
        s.aware += heard - signups + churned + (decided - paid);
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
      { key: 'visits', value: whole(state.visits) },
      { key: 'signed up', value: total(state, 'signedUp') },
      { key: 'active', value: total(state, 'active') },
      { key: 'subscribers', value: subscribers(state) },
      { key: 'churned', value: whole(state.churned) },
      { key: 'values revealed', value: state.worth.built.filter(b => b.revealed !== null).length },
      { key: 'value of requests built', value: valueBuilt(state.worth) },
      { key: 'subscribers by month', value: state.months.length === 0 ? 'none' : state.months.join(', ') },
    ],
  };
}

export const market = marketOf(SEGMENTS);
