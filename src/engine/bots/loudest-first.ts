import type { Bot } from '../bot';
import { fromRequests } from './from-requests';

/**
 * Builds the request users seem to want most, whatever it turns out to be worth: the highest
 * `wanted` in the backlog, the oldest first among equals. It reads no sensor.
 */
export const loudestFirst: Bot = {
  name: 'loudest-first',
  start: () =>
    fromRequests({
      pick(_world, requests) {
        let best: (typeof requests)[number] | null = null;
        for (const r of requests) if (best === null || r.wanted > best.wanted) best = r;
        return best === null ? null : best.id;
      },
    }),
};
