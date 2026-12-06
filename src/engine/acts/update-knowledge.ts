import type { Act } from '../act';
import { freshness, knowsOf } from '../knowledge';
import { REASONS } from '../reasons';
import { emit } from '../world';

const TUNING = { minutes: 240 };

/**
 * The player brings the knowledge a placed knowledge base holds up to date with the codebase: its
 * freshness goes back to 1. It takes four hours. It refuses while no knowledge base is placed and
 * while the knowledge is already fresh (see `knowledge.ts`).
 */
export const updateKnowledge: Act = {
  name: 'update knowledge',
  tuning: TUNING,
  refuses(world) {
    if (!knowsOf(world)) return REASONS.noKnowledgeBase;
    return freshness(world) < 1 ? null : REASONS.knowledgeFresh;
  },
  blocked: world => (knowsOf(world) ? REASONS.knowledgeFresh : REASONS.noKnowledgeBase),
  minutes: () => TUNING.minutes,
  apply: world => emit(world, 'knowledge', { op: 'updated', by: 'hand' }),
};
