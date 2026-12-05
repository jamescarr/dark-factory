/**
 * How an output port with several wires picks where an item goes. The rule is the port's; a
 * condition belongs to a wire and is read only under `by condition`.
 *
 *   first free      the first wire, in the order they were drawn, whose queue has room
 *   in turn         the wires one after another, round and round; a full queue holds the line
 *   by condition    the first wire whose condition the item meets and whose queue has room
 *   copy to each    a copy down every wire, all at once, once every queue has room
 */
import type { Item } from './item';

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

/** What a condition may ask about an item. Never one of a change's hidden quality fields. */
export const FACTS: Readonly<Record<string, (item: Item) => number>> = { number: item => item.id };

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
