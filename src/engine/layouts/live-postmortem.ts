import type { Command } from '../input';
import type { Layout } from '../layout';

/** Fixture `id` writes a ticket every 12 hours for 40 tickets and sends it to the worker, part 3. */
const feed = (id: number, need: number): Command[] => [
  { type: 'set', id, setting: 'every', value: 720 },
  { type: 'set', id, setting: 'count', value: 40 },
  { type: 'set', id, setting: 'difficulty', value: 0.3 },
  { type: 'set', id, setting: 'need', value: need },
  { type: 'wire', from: id, fromPort: 'tickets', to: 3, toPort: 'tickets' },
];

/**
 * The `live` factory with an integration suite between the worker and merge, its failures going
 * back to the worker, its `protected paths` on, plus `monitoring` and a `postmortem`. Each incident
 * that closes becomes a permanent check, so that defect class stops reaching production and the
 * suite takes longer and costs more on every change. Pin traffic with `--users`, and close incidents
 * with `--bot on-call`.
 */
export const livePostmortem: Layout = {
  name: 'live-postmortem',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'fixture', x: 0, y: 160 },
    { type: 'place', kind: 'worker mid', x: 240, y: 80 },
    { type: 'place', kind: 'integration suite', x: 480, y: 80 },
    { type: 'place', kind: 'merge', x: 720, y: 80 },
    { type: 'place', kind: 'deploy', x: 960, y: 80 },
    { type: 'place', kind: 'production', x: 1200, y: 80 },
    { type: 'place', kind: 'monitoring', x: 960, y: 240 },
    { type: 'place', kind: 'postmortem', x: 1200, y: 240 },
    ...feed(1, 0),
    ...feed(2, 1),
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'failed', to: 3, toPort: 'rework' },
    { type: 'wire', from: 5, fromPort: 'done', to: 6, toPort: 'in' },
    { type: 'wire', from: 6, fromPort: 'done', to: 7, toPort: 'in' },
    { type: 'set', id: 4, setting: 'protected paths', value: 1 },
    { type: 'set', id: 6, setting: 'fires', value: 2 },
  ],
};
