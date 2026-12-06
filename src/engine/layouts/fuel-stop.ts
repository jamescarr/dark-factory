import type { Command } from '../input';
import type { Layout } from '../layout';
import { loopStrictLargeTanks } from './loop-strict-large-tanks';

/**
 * `loop-strict-large-tanks` with a tank of 1000 tokens under the worker and a `fuel stop` (part 8)
 * wired to the worker's `hold` (part 3), at the part's default floor of a tenth of what the root
 * tank was filled with. A tank of 2500 takes half the root at once and the rest with the first
 * ticket, so no floor above 0 is ever seen from the root; 1000 leaves the root to run down by the
 * reworks. While the root is under 500 the worker starts nothing and draws nothing from it; what the
 * tickets in flight hold stays with them until they finish, and the player may fund the root.
 */
export const fuelStopLayout: Layout = {
  name: 'fuel-stop',
  inputs: [
    ...loopStrictLargeTanks.inputs.map((command): Command =>
      command.type === 'set' && command.setting === 'tank' ? { ...command, value: 1000 } : command,
    ),
    { type: 'place', kind: 'fuel stop', x: 240, y: 240 },
    { type: 'wire', from: 8, fromPort: 'stop', to: 3, toPort: 'hold' },
  ],
};
