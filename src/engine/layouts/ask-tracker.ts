import type { Layout } from '../layout';
import { backlogPull } from './backlog-pull';

/**
 * `backlog-pull` with the tracker connector at `comment` access: the worker posts a question about
 * each request vague enough to ask about and takes another while it waits. Every question goes to
 * the player, and waits for an `answer` act until the worker's `wait` hours pass. Pin traffic with
 * `--users`.
 */
export const askTracker: Layout = {
  name: 'ask-tracker',
  inputs: [...backlogPull.inputs, { type: 'set', id: 8, setting: 'access', value: 1 }],
};
