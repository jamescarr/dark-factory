/**
 * Items: what moves on a work wire. Requests, tickets, changes and releases. A change carries four
 * hidden quality fields; they are state of the item, never a reading. A ticket and a change carry
 * how hard the work is, in [0, 1], and how clear its spec is, in [0, 1]: a run's result depends on
 * both, and a player may read neither. A request carries what a player may see of it and what stays
 * hidden (see `Request`).
 */

/** The clarity of a spec nobody left anything out of: a hand prompt's, a ticket the player wrote, a request the player refined. */
export const FULL_CLARITY = 1;

/** How much work a ticket is, and how much code its change adds when it merges (see `codebase.ts`). */
export const SIZES = ['small', 'medium', 'large'] as const;
export type Size = (typeof SIZES)[number];

export const ITEM_TYPES = ['ticket', 'change', 'release', 'request'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/**
 * The plan a large ticket was split by: its `id` is the ticket's own number, `pieces` the child
 * tickets made from it, and `flawed` is hidden truth: the plan itself was wrong, and every child
 * carries the fault (see `plan.ts`).
 */
export interface Plan {
  readonly id: number;
  readonly pieces: number;
  readonly flawed: boolean;
}

/** The item types a scripted part can make. A request is made by a collector or by the player's own act, never scripted. */
export const SCRIPTED_TYPES = ['ticket', 'change', 'release'] as const;
export type ScriptedType = (typeof SCRIPTED_TYPES)[number];

/** The kinds of work a request, and the ticket made from it, can be. */
export const KINDS = ['feature', 'bug', 'debt', 'reliability'] as const;
export type Kind = (typeof KINDS)[number];

/** The kinds by name, so no code compares a kind with a string literal. */
export const [FEATURE, BUG, DEBT, RELIABILITY] = KINDS;

export function isKind(value: unknown): value is Kind {
  return (KINDS as readonly unknown[]).includes(value);
}

/** The size of a ticket or a change; any other item counts as small. */
export function sizeOf(item: Item | undefined): Size {
  return item?.type === 'ticket' || item?.type === 'change' ? item.size : 'small';
}

/** What a port carries: an item type, or a signal. A wire joins two ports that carry the same thing. */
export type Carries = ItemType | 'signal';

export const QUALITY = ['correctness', 'fit', 'operability', 'maintainability'] as const;
export type QualityField = (typeof QUALITY)[number];
export type Quality = Readonly<Record<QualityField, number>>;

/** The three outcome ports of a part that can fail. */
export const OUTCOMES = ['done', 'failed', 'gave up'] as const;

/** A quality field below this is a hidden defect. */
export const DEFECT = { below: 0.5 } as const;

export function defective(quality: Quality, field: QualityField): boolean {
  return quality[field] < DEFECT.below;
}

/** What a gate says when it fails a change: the fields it named, and how well it named them (0 to 1). */
export interface FailureReport {
  /** The attempt it is about. */
  readonly attempt: number;
  readonly precision: number;
  /** Quality fields the gates that failed this attempt caught; empty for a false positive. */
  readonly fields: readonly QualityField[];
  /** The lenses of the failing gates that have a `protected paths` setting, in the order they failed it; absent when none. */
  readonly checks?: readonly string[];
  /** The placed parts whose gates failed this attempt, in the order they failed it; absent when the player's own read wrote the report. */
  readonly gates?: readonly number[];
}

export interface Change {
  readonly id: number;
  readonly type: 'change';
  /** Rolled by each run; a change that waits loses correctness to rot (see `systems/wip.ts`), so the whole record is replaced, never edited. */
  quality: Quality;
  /** The need it answers, a hidden number like the quality fields; absent when it answers none. */
  readonly need?: number;
  /** How hard the work is, in [0, 1]. A run's result depends on it; a player may not read it. */
  readonly difficulty: number;
  /** The clarity of the ticket it came from, in [0, 1]: no field of a run's result may exceed it. */
  readonly clarity: number;
  /** The size of the ticket it came from. */
  readonly size: Size;
  /** The kind of work of the ticket it came from: what it does when it ships (see `systems/incidents.ts`). */
  readonly kind: Kind;
  /** Counts from 1; a rework that rolls the change again starts the next one. */
  attempt: number;
  /** The failure report of the latest attempt a gate failed, or null. */
  report: FailureReport | null;
  /**
   * Hidden. Set when this attempt's run removed the failing checks instead of the faults: the
   * report of the attempt before, whose faults are all still in the change.
   */
  readonly removed?: FailureReport;
  merged: boolean;
  /** A defect the outside put in this attempt: the field, and the lens that cannot see it. Hidden like the quality fields. */
  planted?: { readonly field: QualityField; readonly unseenBy: string };
  /** Hidden. True when the request this change came from was injected; set by the first run and kept by every rework. */
  injected?: boolean;
  /** True when a doc gardener wrote the ticket it came from: once merged it pays debt down (see `systems/debt.ts`). Kept by every run and rework. */
  gardened?: boolean;
  /** Hidden. The part whose run this attempt an injection steered; absent when none did. See `injection.ts`. */
  steered?: number;
  /** The plan its ticket was a piece of; absent for a change that came from a ticket nobody planned. */
  plan?: Plan;
  /** The modules its work adds to the codebase when it merges; set only on debt work (see `conflict.ts`). */
  modules?: number;
  /** Hidden. True when this attempt's run collided with other runs in work; its correctness is left defective (see `conflict.ts`). */
  conflict?: boolean;
}

/** The changes merged since the last deploy, shipped together. A release holds them until production takes it live. */
export interface Release {
  readonly id: number;
  readonly type: 'release';
  readonly changes: readonly Change[];
  /** How it reaches the users, an index into `STRATEGIES`; absent means all at once. */
  readonly strategy?: number;
}

/**
 * Something a user or the player asked for, waiting in the backlog. What a player may see: `kind`,
 * `source` (`hand` for the player's own idea, else the kind of part that collected it), `wanted`
 * (how much users seem to want it, in [0, 1]) and `arrived` (the day). What stays hidden, like the
 * quality fields of a change: its true `value` in [0, 1], how clear it is (`clarity`, in [0, 1]: the
 * ticket made from it is only as clear), whether it repeats another request (`repeats` names that
 * request), whether it is really a bug, whether it is injected, and the `need` it answers, absent
 * when it answers none.
 */
export interface Request {
  readonly id: number;
  readonly type: 'request';
  readonly kind: Kind;
  readonly source: string;
  readonly wanted: number;
  readonly arrived: number;
  readonly value: number;
  readonly clarity: number;
  readonly repeats?: number;
  readonly bug: boolean;
  readonly injected: boolean;
  readonly need?: number;
}

/** A ticket: the work, small or large, hard or easy, and how clear its spec is. `injected` is hidden: the request it was made from was. */
export interface Ticket {
  readonly id: number;
  readonly type: 'ticket';
  readonly difficulty: number;
  readonly size: Size;
  readonly clarity: number;
  /** The kind of work, visible: the request's, or the one the player named, or a feature. */
  readonly kind: Kind;
  readonly need?: number;
  readonly injected?: boolean;
  /** True when a doc gardener wrote it for itself (see `PartRow.gardens`). */
  readonly gardened?: boolean;
  /** The plan this ticket is a piece of; absent for a ticket nobody split. */
  readonly plan?: Plan;
  /** The modules the codebase gains when its change merges: set only on debt work the player (or a layout) said splits it; absent adds none. */
  readonly modules?: number;
}

export type Item = Ticket | Change | Release | Request;

/** An item before it has an id. A new change is on its first attempt, with no report, not merged. */
export type NewItem =
  | Omit<Ticket, 'id'>
  | { readonly type: 'change'; readonly quality: Quality; readonly difficulty: number; readonly size: Size; readonly clarity: number; readonly kind: Kind; readonly need?: number; readonly modules?: number }
  | { readonly type: 'release' };

/**
 * A change on attempt `attempt`, with no report and not merged, answering `need` when it has one.
 * `clarity`, `size` and `kind` are those of its ticket. `removed` is the report whose failing checks the run removed, when it did.
 */
export function newChange(id: number, quality: Quality, difficulty: number, size: Size, clarity: number, kind: Kind, attempt: number, need?: number, removed?: FailureReport): Change {
  return {
    id,
    type: 'change',
    quality,
    difficulty,
    size,
    clarity,
    kind,
    attempt,
    report: null,
    merged: false,
    ...(need === undefined ? {} : { need }),
    ...(removed === undefined ? {} : { removed }),
  };
}
