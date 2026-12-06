/**
 * Funding rounds. A round is optional. The player asks for one with `raise`: it adds cash now and
 * sets growth targets for a date. On that date the targets are judged against the subscribers then
 * and the revenue taken in since the raise. A missed round closes the next raise, and a raise while
 * closed is refused and counted. A raise while a round is still open is not an input at all. Each
 * round's cash and targets are the previous round's times `step`.
 *
 * Placeholder numbers until the balance bullet. Money is in dollars.
 */
import { CLOCK, dayOf } from '../clock';
import { investment } from '../money';
import { REASONS, type Reason } from '../reasons';
import type { System } from '../system';
import { emit, type World } from '../world';

export const FUNDING = {
  /** Cash a round adds, in dollars. */
  cash: 100000,
  /** Days from the raise to the date its targets are judged. */
  days: 180,
  /** Subscribers the company must have on that date. */
  subscribers: 200,
  /** Revenue taken in between the raise and that date, in dollars. */
  revenue: 10000,
  /** Each round's cash and targets are the previous round's times this. */
  step: 3,
};

export type FundingTuning = typeof FUNDING;

/** The round open now: the minute its targets are judged, and the targets. */
export interface Round {
  readonly due: number;
  readonly subscribers: number;
  readonly revenue: number;
}

export interface Funding {
  readonly tuning: FundingTuning;
  /** Subscribers last announced, by segment. */
  counts: Map<string, number>;
  /** Revenue taken in since the open round was raised. */
  revenue: number;
  raised: number;
  refused: number;
  /** A missed round closes the next raise. */
  closed: boolean;
  round: Round | null;
}

export function fundingSystem(tuning: FundingTuning = FUNDING): System<Funding> {
  return {
    name: 'funding',
    tuning,
    init: () => ({ tuning, counts: new Map(), revenue: 0, raised: 0, refused: 0, closed: false, round: null }),
    on(_world, state, event) {
      switch (event.kind) {
        case 'subscribers':
          state.counts.set(event.data.segment as string, event.data.count as number);
          break;
        case 'revenue':
          state.revenue += event.data.amount as number;
          break;
      }
    },
    tick(world, state) {
      const round = state.round;
      if (round === null || world.t < round.due) return;
      const subscribers = [...state.counts.values()].reduce((sum, n) => sum + n, 0);
      const met = subscribers >= round.subscribers && state.revenue >= round.revenue;
      state.closed = !met;
      state.round = null;
      emit(world, 'round', { round: state.raised, outcome: met ? 'met' : 'missed', subscribers, revenue: state.revenue });
    },
    readings: (_world, state) => {
      const { round } = state;
      return [
        { key: 'rounds', value: `${state.raised} raised, ${state.refused} refused` },
        { key: 'round targets', value: round ? `${round.subscribers} subscribers, ${round.revenue} revenue, day ${dayOf(round.due)}` : 'none' },
        { key: 'funding', value: round ? 'waiting' : state.closed ? 'closed' : 'open' },
      ];
    },
  };
}

/** The funding state of a run, or undefined when its rules have no funding system. */
export function fundingOf(world: World): Funding | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'funding');
  return index < 0 ? undefined : (world.state[index] as Funding);
}

/** Why a round cannot be asked for: there must be a funding system and no round open. A raise after a missed round is not one of these: it is taken and counted as refused. */
export function raiseRefusal(world: World): Reason | null {
  const state = fundingOf(world);
  if (!state) return REASONS.noFunding;
  return state.round === null ? null : REASONS.roundOpen;
}

/** Asks for a round. The caller has checked `raiseRefusal`. After a missed round the ask is taken and counted as refused. */
export function raiseRound(world: World): void {
  const state = fundingOf(world)!;
  if (state.closed) {
    state.refused += 1;
    emit(world, 'round', { round: state.raised + 1, outcome: 'refused' });
    return;
  }
  const { tuning } = state;
  const scale = tuning.step ** state.raised;
  const cash = tuning.cash * scale;
  const subscribers = tuning.subscribers * scale;
  const revenue = tuning.revenue * scale;
  const due = world.t + tuning.days * CLOCK.minutesPerDay;
  state.raised += 1;
  state.revenue = 0;
  state.round = { due, subscribers, revenue };
  emit(world, 'round', { round: state.raised, outcome: 'raised', cash, subscribers, revenue, day: dayOf(due) });
  investment(world, cash, 'round');
}

export const funding = fundingSystem();
