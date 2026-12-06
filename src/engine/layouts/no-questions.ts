import type { Layout } from '../layout';
import { backlogPull } from './backlog-pull';

/**
 * `backlog-pull` with the worker's `ask below` at 0: it never asks, and starts every item at the
 * clarity it has. The baseline for `ask-tracker` and `ask-chat`. Pin traffic with `--users`.
 */
export const noQuestions: Layout = {
  name: 'no-questions',
  inputs: [...backlogPull.inputs, { type: 'set', id: 3, setting: 'ask below', value: 0 }],
};
