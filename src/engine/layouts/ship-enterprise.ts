import { CLOCK } from '../clock';
import type { Command } from '../input';
import type { Layout } from '../layout';

/** Fixture `id` makes one merged change answering `need` and sends it to the deploy, part 7. */
const feature = (id: number, need: number): Command[] => [
  { type: 'place', kind: 'fixture', x: 0, y: (id - 1) * 160 },
  { type: 'set', id, setting: 'item', value: 1 },
  { type: 'set', id, setting: 'count', value: 1 },
  { type: 'set', id, setting: 'need', value: need },
  { type: 'set', id, setting: 'merged', value: 1 },
];

/**
 * Six merged changes answering needs 0 to 5: the minimum needs of the hobbyists and of the
 * enterprise, so both segments sign up. A deploy that fires on merge sends them to production on
 * day 0. Production goes down for a day from day 200, long past the enterprise's SLA for the month,
 * so the month's bill is refunded to the enterprise as a penalty.
 */
export const shipEnterprise: Layout = {
  name: 'ship-enterprise',
  inputs: [
    { type: 'open' },
    ...[0, 1, 2, 3, 4, 5].flatMap(need => feature(need + 1, need)),
    { type: 'place', kind: 'deploy', x: 240, y: 400 },
    { type: 'set', id: 7, setting: 'fires', value: 1 },
    { type: 'place', kind: 'production', x: 480, y: 400 },
    ...[1, 2, 3, 4, 5, 6].map((id): Command => ({ type: 'wire', from: id, fromPort: 'changes', to: 7, toPort: 'in' })),
    { type: 'wire', from: 7, fromPort: 'done', to: 8, toPort: 'in' },
    { type: 'outage', from: 200 * CLOCK.minutesPerDay, minutes: CLOCK.minutesPerDay },
  ],
};
