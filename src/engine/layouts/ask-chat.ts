import type { Layout } from '../layout';
import { askTracker } from './ask-tracker';

/**
 * `ask-tracker` with a chat connector wired to the worker's `tools` beside the tracker connector:
 * each question on a collected request goes to whoever sent it, who answers on their own time or
 * never, so the factory needs no act from the player. Pin traffic with `--users`.
 */
export const askChat: Layout = {
  name: 'ask-chat',
  inputs: [
    ...askTracker.inputs,
    { type: 'place', kind: 'chat connector', x: 240, y: 400 },
    { type: 'wire', from: 9, fromPort: 'tools', to: 3, toPort: 'tools' },
  ],
};
