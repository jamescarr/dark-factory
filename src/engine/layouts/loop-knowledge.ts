import type { Layout } from '../layout';

/**
 * `loop` with a knowledge base placed and left alone: runs start with better context at first, then
 * every merge makes the knowledge staler, until it does more harm than none. No act is ever issued.
 */
export const loopKnowledge: Layout = {
  name: 'loop-knowledge',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'worker mid', x: 240, y: 0 },
    { type: 'place', kind: 'unit tests', x: 480, y: 0 },
    { type: 'place', kind: 'merge', x: 720, y: 0 },
    { type: 'place', kind: 'knowledge base', x: 240, y: 200 },
    { type: 'set', id: 1, setting: 'every', value: 90 },
    { type: 'set', id: 1, setting: 'count', value: 10000 },
    { type: 'set', id: 1, setting: 'difficulty', value: 0.7 },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'failed', to: 2, toPort: 'rework' },
  ],
};
