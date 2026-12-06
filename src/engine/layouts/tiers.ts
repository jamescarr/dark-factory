import type { Command } from '../input';
import type { Layout } from '../layout';

const TIERS = ['worker cheap', 'worker mid', 'worker top'];

/** One lane: a worker of `kind`, fed a hard ticket and an easy ticket every 150 minutes. Parts take ids `first` to `first + 2`. */
function lane(kind: string, first: number, y: number): Command[] {
  const feed = (id: number, difficulty: number): Command[] => [
    { type: 'set', id, setting: 'difficulty', value: difficulty },
    { type: 'set', id, setting: 'every', value: 150 },
    { type: 'set', id, setting: 'count', value: 40 },
    { type: 'wire', from: id, fromPort: 'tickets', to: first, toPort: 'tickets' },
  ];
  return [
    { type: 'place', kind, x: 320, y },
    { type: 'place', kind: 'fixture', x: 0, y },
    { type: 'place', kind: 'fixture', x: 0, y: y + 80 },
    ...feed(first + 1, 0.9),
    ...feed(first + 2, 0.2),
  ];
}

/** Three workers, one per model tier, each fed the same mix of hard and easy tickets. Every change is held. */
export const tiers: Layout = {
  name: 'tiers',
  inputs: [{ type: 'open' }, ...TIERS.flatMap((kind, i) => lane(kind, 3 * i + 1, 200 * i))],
};
