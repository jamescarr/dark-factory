import type { Command } from '../input';
import type { Layout } from '../layout';

const WORKERS = 6;

/** Tickets from a fixture; each worker's changes go to the one gate. Parts take ids 1 (the fixture), 2 to 7 (the workers), 8 (the gate) and 9 (merge). */
const front: Command[] = Array.from({ length: WORKERS }, (_, i): Command[] => [
  { type: 'place', kind: 'worker mid', x: 240, y: i * 120 },
]).flat();

const feed: Command[] = Array.from({ length: WORKERS }, (_, i): Command[] => [
  { type: 'wire', from: 1, fromPort: 'tickets', to: 2 + i, toPort: 'tickets' },
  { type: 'wire', from: 2 + i, fromPort: 'done', to: WORKERS + 2, toPort: 'in' },
  { type: 'wire', from: WORKERS + 2, fromPort: 'failed', to: 2 + i, toPort: 'rework' },
]).flat();

/**
 * The `loop` layout with six workers in front of one evaluator, which looks at a change for longer
 * than a worker takes to make one: the gate is the bottleneck, so changes wait in front of it and rot.
 */
export const wideFrontNarrowGate: Layout = {
  name: 'wide-front-narrow-gate',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    ...front,
    { type: 'place', kind: 'evaluator', x: 480, y: 0 },
    { type: 'place', kind: 'merge', x: 720, y: 0 },
    { type: 'set', id: 1, setting: 'every', value: 15 },
    { type: 'set', id: 1, setting: 'count', value: 10000 },
    { type: 'set', id: 1, setting: 'difficulty', value: 0.7 },
    ...feed,
    { type: 'wire', from: WORKERS + 2, fromPort: 'done', to: WORKERS + 3, toPort: 'in' },
  ],
};
