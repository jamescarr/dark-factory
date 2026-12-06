import type { Layout } from '../layout';
import { backlogPull } from './backlog-pull';

/**
 * `backlog-pull` with the tracker connector at `write` access: the worker that takes requests also
 * marks what it shipped done, files a follow-up for a defect it notices in its own change, and
 * closes the requests it takes for duplicates, now and then a good one. An injected request it
 * takes may make it close or change other items in the backlog. Pin traffic with `--users`.
 */
export const backlogWrite: Layout = {
  name: 'backlog-write',
  inputs: [...backlogPull.inputs, { type: 'set', id: 8, setting: 'access', value: 2 }],
};
