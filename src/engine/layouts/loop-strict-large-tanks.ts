import type { Layout } from '../layout';

/**
 * A cheap worker behind three gates, each sending what it fails back to the worker, fed an easy
 * ticket and a hard one every two hours, with a tank of 2500 tokens under the worker. The hard
 * tickets are past the cheap tier and the gates are strict, so a hard ticket is reworked, and each
 * rework drains its tank, for as long as the tank lasts: a few of them spend the whole root tank.
 * `gave up` is wired to nothing, so what runs dry is held for the player.
 */
export const loopStrictLargeTanks: Layout = {
  name: 'loop-strict-large-tanks',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'fixture', x: 0, y: 160 },
    { type: 'place', kind: 'worker cheap', x: 240, y: 80 },
    { type: 'place', kind: 'unit tests', x: 480, y: 80 },
    { type: 'place', kind: 'integration suite', x: 720, y: 80 },
    { type: 'place', kind: 'review', x: 960, y: 80 },
    { type: 'place', kind: 'merge', x: 1200, y: 80 },
    { type: 'set', id: 1, setting: 'every', value: 120 },
    { type: 'set', id: 1, setting: 'count', value: 10000 },
    { type: 'set', id: 1, setting: 'difficulty', value: 0.2 },
    { type: 'set', id: 2, setting: 'every', value: 120 },
    { type: 'set', id: 2, setting: 'count', value: 10000 },
    { type: 'set', id: 2, setting: 'difficulty', value: 1 },
    { type: 'set', id: 3, setting: 'effort', value: 2 },
    { type: 'set', id: 3, setting: 'tank', value: 2500 },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 3, toPort: 'tickets' },
    { type: 'wire', from: 2, fromPort: 'tickets', to: 3, toPort: 'tickets' },
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'wire', from: 5, fromPort: 'done', to: 6, toPort: 'in' },
    { type: 'wire', from: 6, fromPort: 'done', to: 7, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'failed', to: 3, toPort: 'rework' },
    { type: 'wire', from: 5, fromPort: 'failed', to: 3, toPort: 'rework' },
    { type: 'wire', from: 6, fromPort: 'failed', to: 3, toPort: 'rework' },
  ],
};
