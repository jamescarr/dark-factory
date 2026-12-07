import type { Command } from './input';

/** A named factory: the layout edits that build it, applied at minute 0. */
export interface Layout {
  readonly name: string;
  /** True for a layout the sweep (`bun run sweep`) compares: a factory that stands on its own, so the layouts it is set against differ by design and not by what one lacks. */
  readonly compared?: boolean;
  readonly inputs: readonly Command[];
}
