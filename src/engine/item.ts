/**
 * Items: what moves on a work wire. Tickets, changes and releases. A change carries four hidden
 * quality fields; they are state of the item, never a reading.
 */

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
}

export interface Change {
  readonly id: number;
  readonly type: 'change';
  readonly quality: Quality;
  /** The need it answers, a hidden number like the quality fields; absent when it answers none. */
  readonly need?: number;
  /** Counts from 1; a rework that rolls the change again starts the next one. */
  attempt: number;
  /** The failure report of the latest attempt a gate failed, or null. */
  report: FailureReport | null;
  merged: boolean;
}

export type Item = { readonly id: number; readonly type: 'ticket' } | Change | { readonly id: number; readonly type: 'release' };
