import type { Layout } from '../layout';
import { live } from './live';

/**
 * The `live` factory with a feedback collector and a tracker connector with `read` access wired to
 * its worker, which is set to take requests too. Pin traffic with `--users`. Once users are served
 * the collector files requests into the backlog and the worker takes them itself, with no act;
 * without the connector they would wait there for the player.
 */
export const backlogPull: Layout = {
  name: 'backlog-pull',
  inputs: [
    ...live.inputs,
    { type: 'place', kind: 'feedback collector', x: 0, y: 320 },
    { type: 'place', kind: 'tracker connector', x: 240, y: 240 },
    { type: 'wire', from: 8, fromPort: 'tools', to: 3, toPort: 'tools' },
    { type: 'set', id: 3, setting: 'takes', value: 1 },
  ],
};
