import type { Command } from '../input';
import type { Layout } from '../layout';
import { loopStrictLargeTanks } from './loop-strict-large-tanks';

/** `loop-strict-large-tanks` with a tank of 15 tokens under the worker: a hard ticket runs dry after a few reworks and is handed to the player. */
export const loopStrictSmallTanks: Layout = {
  name: 'loop-strict-small-tanks',
  inputs: loopStrictLargeTanks.inputs.map((command): Command =>
    command.type === 'set' && command.setting === 'tank' ? { ...command, value: 15 } : command,
  ),
};
