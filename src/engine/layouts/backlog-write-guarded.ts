import type { Layout } from '../layout';
import { backlogWrite } from './backlog-write';

/**
 * `backlog-write` with a `guardrail` between the collector and the backlog: it turns away most of
 * the injected requests, and a worker never takes what it turned away. Pin traffic with `--users`.
 */
export const backlogWriteGuarded: Layout = {
  name: 'backlog-write-guarded',
  inputs: [
    ...backlogWrite.inputs,
    { type: 'place', kind: 'guardrail', x: 240, y: 400 },
    { type: 'wire', from: 7, fromPort: 'requests', to: 9, toPort: 'in' },
  ],
};
