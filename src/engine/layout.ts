import type { Command } from './input';

/** A named factory: the layout edits that build it, applied at minute 0. */
export interface Layout {
  readonly name: string;
  readonly inputs: readonly Command[];
}
