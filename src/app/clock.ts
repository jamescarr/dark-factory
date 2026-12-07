/**
 * What the clock control says: what the clock is doing now, and the verb on its button. Pure: the
 * clock's state and speed in, words out. A new run waits for its first move; after that the clock
 * runs at its speed or is paused, and the line says which.
 */
import type { Speed } from './ticker';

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
