/**
 * Items: what moves on a work wire. Tickets, changes and releases. A change carries four hidden
 * quality fields; they are state of the item, never a reading. A ticket and a change carry how
 * hard the work is, in [0, 1]: a run's result depends on it, and a player may not read it.
 */

/** How much work a ticket is, and how much code its change adds when it merges (see `codebase.ts`). */
export const SIZES = ['small', 'medium', 'large'] as const;
export type Size = (typeof SIZES)[number];

export const ITEM_TYPES = ['ticket', 'change', 'release'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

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
  /** The size of the ticket it came from. */
  readonly size: Size;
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
}

/** The changes merged since the last deploy, shipped together. A release holds them until production takes it live. */
export interface Release {
  readonly id: number;
  readonly type: 'release';
  readonly changes: readonly Change[];
  /** How it reaches the users, an index into `STRATEGIES`; absent means all at once. */
  readonly strategy?: number;
}

export type Item = { readonly id: number; readonly type: 'ticket'; readonly difficulty: number; readonly size: Size; readonly need?: number } | Change | Release;

/** An item before it has an id. A new change is on its first attempt, with no report, not merged. */
export type NewItem =
  | { readonly type: 'ticket'; readonly difficulty: number; readonly size: Size; readonly need?: number }
  | { readonly type: 'change'; readonly quality: Quality; readonly difficulty: number; readonly size: Size; readonly need?: number }
  | { readonly type: 'release' };

/**
 * A change on attempt `attempt`, with no report and not merged, answering `need` when it has one.
 * `removed` is the report whose failing checks the run removed, when it did.
 */
export function newChange(id: number, quality: Quality, difficulty: number, size: Size, attempt: number, need?: number, removed?: FailureReport): Change {
  return {
    id,
    type: 'change',
    quality,
    difficulty,
    size,
    attempt,
    report: null,
    merged: false,
    ...(need === undefined ? {} : { need }),
    ...(removed === undefined ? {} : { removed }),
  };
}
