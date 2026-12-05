/**
 * Items: what moves on a work wire. Tickets, changes and releases. A change carries four hidden
 * quality fields; they are state of the item, never a reading. A ticket and a change carry how
 * hard the work is, in [0, 1]: a run's result depends on it, and a player may not read it.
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

/** An item before it has an id. */
export type NewItem =
  | { readonly type: 'ticket'; readonly difficulty: number }
  | {
      readonly type: 'change';
      readonly quality: Quality;
      readonly difficulty: number;
      /** Runs that have worked on it: 0 for a change nobody ran. */
      readonly attempt: number;
    }
  | { readonly type: 'release' };

export type Item = NewItem & { readonly id: number };
