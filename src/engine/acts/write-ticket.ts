import type { Act } from '../act';
import { emit } from '../world';

const TUNING = { minutes: 30 };

/** The player writes a ticket by hand. It takes half an hour and has no preconditions. */
export const writeTicket: Act = {
  name: 'write ticket',
  tuning: TUNING,
  accepts: () => true,
  minutes: () => TUNING.minutes,
  apply: world => emit(world, 'ticket written', { by: 'hand' }),
};
