import type { Layout } from '../layout';

/** Fixture `id` writes a ticket of `difficulty` every 6 hours for 30 tickets and sends it to the model router, part 4. */
const feed = (id: number, difficulty: number) => [
  { type: 'set', id, setting: 'difficulty', value: difficulty },
  { type: 'set', id, setting: 'every', value: 360 },
  { type: 'set', id, setting: 'count', value: 30 },
  { type: 'wire', from: id, fromPort: 'tickets', to: 4, toPort: 'in' },
] as const;

/**
 * A `model router` (part 4) in front of `worker cheap` (part 5) and `worker top` (part 6): easy
 * tickets go to the cheap tier and hard ones to the top. Three fixtures feed it a hard, a middling
 * and an easy ticket in turn; the middling ones sit near the router's level, so some are sent the
 * wrong way. Every change is held.
 */
export const routedTiers: Layout = {
  name: 'routed-tiers',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'fixture', x: 0, y: 160 },
    { type: 'place', kind: 'fixture', x: 0, y: 320 },
    { type: 'place', kind: 'model router', x: 240, y: 160 },
    { type: 'place', kind: 'worker cheap', x: 480, y: 80 },
    { type: 'place', kind: 'worker top', x: 480, y: 240 },
    ...feed(1, 0.9),
    ...feed(2, 0.6),
    ...feed(3, 0.2),
    { type: 'wire', from: 4, fromPort: 'easy', to: 5, toPort: 'tickets' },
    { type: 'wire', from: 4, fromPort: 'hard', to: 6, toPort: 'tickets' },
  ],
};
