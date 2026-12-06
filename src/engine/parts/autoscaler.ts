import { partRow } from '../part';
import { COOLDOWN, LEVEL } from '../signal';

/**
 * Turns a number on a signal wire into headroom for a while. Its output is 1 from the minute its
 * input reaches its `level` until its `cooldown` minutes after the input falls under it. Wired to
 * production's `scale` input it multiplies production's headroom for that time, for a bill. With
 * nothing wired to its input it sends 0.
 */
export const autoscaler = partRow({
  kind: 'autoscaler',
  role: 'controller',
  icon: 'autoscaler',
  says: 'Adds headroom while traffic is high, for a bill.',
  unlock: 'first traffic spike',
  ports: [
    { name: 'in', dir: 'in', carries: 'signal', queue: 1 },
    { name: 'out', dir: 'out', carries: 'signal' },
  ],
  rent: 10,
  settings: [{ ...LEVEL, value: 350 }, COOLDOWN],
  autoscales: true,
});
