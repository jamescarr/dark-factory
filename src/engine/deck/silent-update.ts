import { marketRow, type OutsideRow } from '../outside';

/** A provider changes a tier under every version in use, with no announcement: one quality field moves, up or down. */
export const silentUpdate: OutsideRow = {
  kind: 'silent update',
  perDay: 0.015,
  market: marketRow({ op: 'drift', by: 0.15 }),
};
