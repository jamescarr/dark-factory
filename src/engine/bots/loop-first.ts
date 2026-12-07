import type { Bot } from '../bot';
import { ships } from './ships';

/**
 * Builds the whole loop before its first ticket: a cheap worker, a deploy and production at the
 * first minute, and unit tests, review, merge, monitoring and a responder, wired, at the next. Then
 * it plays as `ships-fit` does once its loop is wired.
 */
export const loopFirst: Bot = {
  name: 'loop-first',
  start: () => ships({ worker: 'worker cheap', loopFirst: true }),
};
