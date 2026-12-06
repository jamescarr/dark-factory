import { partRow } from '../part';
import { LEVEL, TEST } from '../signal';

/**
 * Turns a number on a signal wire into on or off. Its output is 1 while its input is at least its
 * `level` (or below it, by `test`), else 0. With nothing wired to its input it sends 0.
 */
export const threshold = partRow({
  kind: 'threshold',
  role: 'controller',
  icon: 'threshold',
  says: 'Turns a number on a signal wire into on or off.',
  unlock: 'ten merges',
  ports: [
    { name: 'in', dir: 'in', carries: 'signal', queue: 1 },
    { name: 'out', dir: 'out', carries: 'signal' },
  ],
  rent: 10,
  settings: [LEVEL, TEST],
  compares: true,
});
