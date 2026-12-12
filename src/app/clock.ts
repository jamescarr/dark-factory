/**
 * What the clock control says: what the clock is doing now, and the verb on its button. Pure: the
 * clock's state and speed in, words out. A new run waits for its first move; after that the clock
 * runs at its speed or is paused, and the line says which.
 */
import { SPEEDS, type Speed } from './ticker';

export type ClockState = 'waiting' | 'running' | 'paused';

export interface ClockNote {
  /** The line beside the day and the time. */
  readonly state: string;
  /** `working` while the clock runs, `waiting` while it stands. */
  readonly tone: 'working' | 'waiting';
  /** The verb on the button that starts or stops it. */
  readonly verb: string;
}

export function describeClock(state: ClockState, speed: Speed): ClockNote {
  switch (state) {
    case 'waiting':
      return { state: 'Waiting for your first move', tone: 'waiting', verb: 'Play' };
    case 'running':
      return { state: `Running at ${speed}x`, tone: 'working', verb: 'Pause' };
    case 'paused':
      return { state: 'Paused', tone: 'waiting', verb: 'Resume' };
  }
}

const STATES: readonly ClockState[] = ['waiting', 'running', 'paused'];

/** How many characters the longest of the clock's words takes, over every state at every speed. */
function widest(pick: (note: ClockNote) => string): number {
  return Math.max(...STATES.flatMap(state => SPEEDS.map(speed => pick(describeClock(state, speed)).length)));
}

/**
 * How many characters wide the page keeps the day, the state word and the verb on the clock button,
 * so a change of state never moves the button or the speed buttons beside it. The day keeps room to
 * `Day 999`.
 */
export const CLOCK_SLOTS = {
  day: 'Day 999'.length,
  state: widest(note => note.state),
  verb: widest(note => note.verb),
} as const;
