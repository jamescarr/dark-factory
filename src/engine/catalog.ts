/** The rules the game runs under: every registry, together. */
import { ACTS } from './acts';
import { PARTS } from './parts';
import { makeRules } from './rules';
import { SYSTEMS } from './systems';

export const RULES = makeRules({ parts: PARTS, systems: SYSTEMS, acts: ACTS });
