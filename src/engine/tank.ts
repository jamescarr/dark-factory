/**
 * Token tanks. The root tank is the token budget: the player funds it from cash, and nothing else
 * refills it, revenue included. A part with a `tank` setting holds a tank under it, topped up from
 * the root. An item holds a tank under the parts it has been through: its first pass through a part
 * fills it from that part's tank (or, in a part with no tank of its own, from the root, once). Every
 * automated pass drains the item's tank; an item whose tank is empty leaves by `gave up`. The reserve
 * tank is held back for incident response and no flow draws on it. A part held by a signal is not
 * topped up. A `fuel stop` gauges the root against its `floor` share of what the root has been filled
 * with, and tells the parts wired to it to stop before the root is dry.
 *
 * Pure numbers and records: the mechanics are in `budget.ts`.
 */
import type { SettingRow } from './part';

/** Every number is a placeholder until a balance bullet tunes it. */
export const TANKS = {
  /** Tokens in the root tank when a run starts. */
  start: 5000,
  /** What a fresh item draws from the root in a part that has no tank of its own, at most. */
  item: 40,
  /** The least a pass drains from an item that has been through the part before, so no loop runs forever. */
  pass: 1,
} as const;

/** The setting of a part that holds a tank: how many tokens the part keeps topped up from the root. */
export const TANK: SettingRow = { name: 'tank', min: 0, max: 5000, step: 5, value: 40 };

/**
 * The setting of a part that gauges the root tank: the share of what the root has been filled with
 * (the start and every fund since) under which the part's output reads 1.
 */
export const FLOOR: SettingRow = { name: 'floor', min: 0.02, max: 0.5, step: 0.01, value: 0.1 };

/** The tanks a player funds. */
export const TANK_NAMES = ['root', 'reserve'] as const;
export type TankName = (typeof TANK_NAMES)[number];

export const isTank = (value: unknown): value is TankName => TANK_NAMES.includes(value as TankName);

/** An item's tank, and where it has been. */
export interface ItemTank {
  level: number;
  /** Parts the item has passed through. */
  readonly through: Set<number>;
  /** Parts that have filled the item's tank. A part fills it once. */
  readonly fills: Set<number>;
}

export interface Tanks {
  root: number;
  /** Everything the root has been filled with: the start and every fund since. */
  filled: number;
  reserve: number;
  /** Tokens in each part's tank, by part id; a part with nothing in it has no entry. */
  readonly parts: Map<number, number>;
  readonly items: Map<number, ItemTank>;
  /** Tokens drained for good: passes made, whatever came of them. */
  spent: number;
  /** Items that left a part by `gave up`. */
  gaveUp: number;
}

export function newTanks(): Tanks {
  return { root: TANKS.start, filled: TANKS.start, reserve: 0, parts: new Map(), items: new Map(), spent: 0, gaveUp: 0 };
}
