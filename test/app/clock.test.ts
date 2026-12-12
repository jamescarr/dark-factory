import { describe, expect, test } from 'bun:test';
import { CLOCK_SLOTS, describeClock, type ClockState } from '../../src/app/clock';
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

  test('the slots fit the longest state word and verb, so a change of state moves no button', () => {
    expect(CLOCK_SLOTS).toEqual({ day: 'Day 999'.length, state: 'Waiting for your first move'.length, verb: 'Resume'.length });
    for (const state of ['waiting', 'running', 'paused'] as ClockState[]) {
      for (const speed of SPEEDS) {
        const note = describeClock(state, speed);
        expect([state, speed, note.state.length <= CLOCK_SLOTS.state, note.verb.length <= CLOCK_SLOTS.verb]).toEqual([state, speed, true, true]);
      }
    }
  });
});
