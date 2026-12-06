import type { Command } from '../input';
import type { Layout } from '../layout';

/** Fixture `id` writes a ticket for `need` every 6 hours for ten days and sends it to the worker, part 3. */
const feed = (id: number, need: number): Command[] => [
  { type: 'set', id, setting: 'every', value: 360 },
  { type: 'set', id, setting: 'count', value: 40 },
  { type: 'set', id, setting: 'difficulty', value: 0.3 },
  { type: 'set', id, setting: 'need', value: need },
  { type: 'wire', from: id, fromPort: 'tickets', to: 3, toPort: 'tickets' },
];

/**
 * Tickets for needs 0 and 1 go through a worker and merge, and a deploy fires once a day. Changes
 * pile up between deploys and ship together, so every release holds several.
 */
export const deployNightly: Layout = {
  name: 'deploy-nightly',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'fixture', x: 0, y: 160 },
    { type: 'place', kind: 'worker mid', x: 240, y: 80 },
    { type: 'place', kind: 'merge', x: 480, y: 80 },
    { type: 'place', kind: 'deploy', x: 720, y: 80 },
    { type: 'place', kind: 'production', x: 960, y: 80 },
    ...feed(1, 0),
    ...feed(2, 1),
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'wire', from: 5, fromPort: 'done', to: 6, toPort: 'in' },
    { type: 'set', id: 5, setting: 'fires', value: 2 },
  ],
};
