/** Turns wall-clock seconds into game minutes. No DOM: the page owns the frame loop and the buttons. */

export const SPEEDS = [1, 4, 16] as const;
export type Speed = (typeof SPEEDS)[number];

/** Placeholders until the balance bullet: game minutes per second at 1x, and how often the page repaints and saves. */
export const PACE = {
  minutesPerSecond: 4,
  /** A frame longer than this (a stalled page) counts as this long, so the clock never jumps. */
  maxFrameSeconds: 0.25,
  stripEveryMs: 100,
  saveEveryMs: 5000,
} as const;

export class Ticker {
  speed: Speed = 1;
  paused = false;
  private carry = 0;

  /** Whole game minutes to run for `seconds` of wall time. The fraction is kept for the next call. */
  advance(seconds: number): number {
    if (this.paused) return 0;
    this.carry += Math.max(0, Math.min(seconds, PACE.maxFrameSeconds)) * PACE.minutesPerSecond * this.speed;
    const whole = Math.floor(this.carry);
    this.carry -= whole;
    return whole;
  }
}
