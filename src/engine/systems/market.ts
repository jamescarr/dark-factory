/**
 * The market. The product is the set of features shipped so far; a change ships when the release
 * that carries it goes live, never when it merges. Each segment is a funnel of people: unaware,
 * aware, signed up, active and paying. Nobody signs up until the product covers every minimum
 * need of the segment, and the people of a segment only move between stages, so paying never
 * passes its size. A day's movement is computed from the stocks the day began with. Subscribers
 * bill monthly as revenue; features cost upkeep every day.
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
 * Placeholder numbers until the balance bullet. Money is in dollars.
 */
import { CLOCK, dayOf, minuteOfDay } from '../clock';
import { defectsOf, fitOf, checkSegment, type Feature, type SegmentRow } from '../market';
import { outage } from '../incident';
import { cost, revenue } from '../money';
import { SEGMENTS } from '../segments';
import type { System } from '../system';
import { emit } from '../world';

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
  /** Outage minutes so far this month. */
  down: number;
  /** Dollars paid out in SLA penalties. */
  penalties: number;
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
    if (row.sla) {
      flat[`${row.name}.sla.minutes`] = row.sla.minutes;
      flat[`${row.name}.sla.refundPerMinute`] = row.sla.refundPerMinute;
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
      down: 0,
      penalties: 0,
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
      }
      if (minuteOfDay(world.t) !== 0 || state.features.length === 0) return;

      const day = dayOf(world.t);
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
      { key: 'subscribers by segment', value: rows.map((row, i) => `${row.name} ${whole(state.stocks[i]!.paying)}`).join(', ') },
      { key: 'penalties', value: Math.round(state.penalties) },
      { key: 'subscribers by month', value: state.months.length === 0 ? 'none' : state.months.join(', ') },
    ],
  };
}

export const market = marketOf(SEGMENTS);
