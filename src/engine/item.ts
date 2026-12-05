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

export type Item =
  | { readonly id: number; readonly type: 'ticket' }
  | { readonly id: number; readonly type: 'change'; readonly quality: Quality; readonly need?: number }
  | { readonly id: number; readonly type: 'release' };
