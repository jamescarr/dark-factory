import type { Bot } from '../bot';
import { handwork, type Handwork } from '../handwork';
import { bare, FIRST_PARTS } from './first-parts';

const TUNING = {
  /** Tickets it writes, each answering `need`. */
  features: 6,
  /** A need no segment has. */
  need: 7,
};

/**
 * Builds a product no segment needs, by hand: it places a worker, a deploy and production, writes
 * tickets that answer a need nobody has, prompts, reads, merges and deploys each by hand, and
 * responds to every incident. Once its tickets are shipped it only responds.
 */
export const shipsMisfit: Bot = {
  name: 'ships-misfit',
  start: () => {
    let written = 0;
    return world => {
      if (bare(world)) return [...FIRST_PARTS];
      const how: Handwork = {
        ticket: written < TUNING.features ? { need: TUNING.need } : null,
        respond: true,
        ship: true,
        dispatch: false,
      };
      const command = handwork(world, how);
      if (command?.type === 'act' && command.act === 'write ticket') written += 1;
      return command ? [command] : [];
    };
  },
};
