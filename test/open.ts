import { expect } from 'bun:test';
import type { Run } from '../src/engine/run';

/** A fresh run with every part unlocked, for tests that place parts without playing up to their milestones. */
export function openRun(run: Run): Run {
  expect(run.submit({ type: 'open' })).toBe(true);
  return run;
}
