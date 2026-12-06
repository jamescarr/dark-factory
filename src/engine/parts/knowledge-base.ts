import { partRow } from '../part';

/**
 * Gives every run context, and goes stale. It has no ports: while it is placed, each run on a part
 * with a model starts with more context, so it bills more tokens and takes more minutes, and rolls its
 * fit around a better mean. Its freshness falls with every change that merges. Under `stale` it
 * lowers the fit of a run below what no knowledge base would, until the act `update knowledge` or a
 * change from a doc gardener restores it (see `knowledge.ts`). It costs rent.
 */
export const knowledgeBase = partRow({
  kind: 'knowledge base',
  role: 'controller',
  icon: 'knowledge-base',
  says: 'Gives every run context, and goes stale.',
  unlock: 'fifty merges',
  rent: 100,
  knows: { stale: 0.5, lift: 0.2, harm: 0.2 },
});
