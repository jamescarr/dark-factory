import { describe, expect, test } from 'bun:test';
import { describeClock } from '../../src/app/clock';
import { SPEEDS } from '../../src/app/ticker';

describe('the clock control', () => {
  test('a new run says it waits for the first move and offers Play', () => {
    expect(describeClock('waiting', 1)).toEqual({ state: 'Waiting for your first move', tone: 'waiting', verb: 'Play' });
  });

  test('a running clock says its speed at every speed, never Paused, and offers Pause', () => {
    for (const speed of SPEEDS) {
      expect(describeClock('running', speed)).toEqual({ state: `Running at ${speed}x`, tone: 'working', verb: 'Pause' });
    }
  });

  test('a paused clock says Paused at every speed and offers Resume', () => {
    for (const speed of SPEEDS) expect(describeClock('paused', speed)).toEqual({ state: 'Paused', tone: 'waiting', verb: 'Resume' });
  });
});
