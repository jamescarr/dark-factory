import type { Bot } from '../bot';

/** Does nothing, ever: places nothing, writes nothing, ships nothing. */
export const neverShips: Bot = {
  name: 'never-ships',
  start: () => () => [],
};
