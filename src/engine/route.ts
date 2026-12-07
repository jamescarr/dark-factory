/**
 * How an output port with several wires picks where an item goes. The rule is the port's; a
 * condition belongs to a wire and is read only under `by condition`.
 *
 *   first free      the first wire, in the order they were drawn, whose queue has room
 *   in turn         the wires one after another, round and round; a full queue holds the line
 *   by condition    the first wire whose condition the item meets and whose queue has room
 *   copy to each    a copy down every wire, all at once, once every queue has room
 *
 * Two kinds of controller pick the output of an item themselves, by what their row says:
 *
 *   switches    a work input `in`, outputs `a` and `b` and a signal input `select`: an item goes out
 *               of `b` while `select` reads 1 or more, else out of `a`.
 *   estimates   a ticket input `in`, outputs `easy` and `hard` and a `level` setting: the part
 *               guesses the ticket's difficulty, off by up to the row's noise, and sends it out of
 *               `hard` when the guess reaches the level. The guess is a number a player may see; the
 *               ticket's real difficulty stays hidden.
 *
 * Placeholder numbers until the balance bullet.
 */
import { draw, drawKey } from './draw';
import { KINDS, type Item } from './item';
import type { PortRow, SettingRow } from './part';

export const ROUTE_RULES = ['first free', 'in turn', 'by condition', 'copy to each'] as const;
export type RouteRule = (typeof ROUTE_RULES)[number];

export const TESTS = ['below', 'at least'] as const;
export type Test = (typeof TESTS)[number];

/** A wire takes an item when `fact` of the item passes `test` against `value`. */
export interface Condition {
  readonly fact: string;
  readonly test: Test;
  readonly value: number;
}

/**
 * What a condition may ask about an item: what a player may know of it. Never a hidden number: not
 * a change's quality fields and not the difficulty of the work. `attempt` is the run a change is on,
 * 0 for any other item; `changes` is how many changes a release carries, 0 for any other item; `kind` is
 * where the kind of work of a request, a ticket or a change falls in `KINDS` (feature 0, bug 1, debt 2,
 * reliability 3), and -1 for a release.
 */
export const FACTS: Readonly<Record<string, (item: Item) => number>> = {
  attempt: item => (item.type === 'change' ? item.attempt : 0),
  changes: item => (item.type === 'release' ? item.changes.length : 0),
  kind: item => (item.type === 'release' ? -1 : KINDS.indexOf(item.kind)),
  number: item => item.id,
};

export const isRule = (value: unknown): value is RouteRule => ROUTE_RULES.includes(value as RouteRule);
export const isTest = (value: unknown): value is Test => TESTS.includes(value as Test);
export const isFact = (value: string): boolean => Object.hasOwn(FACTS, value);

export function sameCondition(a: Condition | null, b: Condition | null): boolean {
  if (a === null || b === null) return a === b;
  return a.fact === b.fact && a.test === b.test && a.value === b.value;
}

/** True when the item passes the condition; a wire with none takes every item. */
export function meets(item: Item, condition: Condition | null): boolean {
  if (condition === null) return true;
  if (!isFact(condition.fact)) return false;
  const value = FACTS[condition.fact]!(item);
  return condition.test === 'below' ? value < condition.value : value >= condition.value;
}

/** The signal input of a part that switches. */
export const SELECT: PortRow = { name: 'select', dir: 'in', carries: 'signal', queue: 1 };

/** The outputs of a part that switches, and of a part that estimates. */
export const SWITCH_OUTS = ['a', 'b'] as const;
export const ESTIMATE_OUTS = ['easy', 'hard'] as const;

/** The setting of a part that estimates: a ticket whose estimate reaches it goes out of `hard`. */
export const LEVEL: SettingRow = { name: 'level', min: 0, max: 1, step: 0.05, value: 0.5 };

/** The output of a part that switches: `b` while its `select` input reads 1 or more, else `a`. */
export function selected(signals: ReadonlyMap<string, number>): 'a' | 'b' {
  return (signals.get(SELECT.name) ?? 0) >= 1 ? 'b' : 'a';
}

const ESTIMATE = drawKey('route.estimate');

/** A guess at a difficulty: the truth plus up to `noise` either way, held in [0, 1]. The draw is keyed by the item and the part, so two parts guess apart. */
export function estimate(seed: number, noise: number, item: number, part: number, difficulty: number): number {
  return Math.min(1, Math.max(0, difficulty + noise * (2 * draw(seed, ESTIMATE, item, part) - 1)));
}

/** The output of a part that estimates, for an estimate and the part's level. */
export const estimated = (guess: number, level: number): 'easy' | 'hard' => (guess >= level ? 'hard' : 'easy');
