import type { Bot } from '../bot';

/** Issues nothing. */
export const idle: Bot = {
  name: 'idle',
  start: () => () => [],
};
