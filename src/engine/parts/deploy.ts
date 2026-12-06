import { EVERY, FIRES, STRATEGY } from '../deploy';
import { partRow } from '../part';
import { HOLD } from '../signal';

/**
 * Ships every change that reached it since the last deploy as one release. A change that arrives
 * unmerged is merged on arrival. Changes queue here and wait; a deploy takes all of them at once,
 * works for a few minutes and sends the release out of `done`. It fires by hand, on merge or on a
 * schedule, as `fires` says. Its `strategy` says how the release reaches the users: all at once, a
 * canary first, or blue-green; the safer ones cost rent.
 */
export const deploy = partRow({
  kind: 'deploy',
  role: 'controller',
  icon: 'deploy',
  says: 'Ships the merged changes that wait as one release.',
  ports: [
    { name: 'in', dir: 'in', carries: 'change', queue: 20 },
    { name: 'done', dir: 'out', carries: 'release' },
    HOLD,
  ],
  capacity: 1,
  time: 10,
  cost: 5,
  account: 'ci',
  rent: 20,
  deploys: true,
  settings: [FIRES, EVERY, STRATEGY],
});
