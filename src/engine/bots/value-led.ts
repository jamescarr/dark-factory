import type { Bot } from '../bot';
import { revealedValues, type BacklogReading } from '../readings';
import { fromRequests } from './from-requests';

const TUNING = {
  /** How many bands of `wanted` it learns in, from 0 to 1. */
  bands: 10,
};

/**
 * Builds by what `analytics` has revealed. It remembers how much users seemed to want each request
 * it built, and once a feature's true value is a reading it learns what a band of `wanted` is worth
 * in fact: its guess for a request is the mean of the revealed values of the requests it built
 * from the same band, with the request's own `wanted` as one more vote. A band it has no reading
 * for is guessed at `wanted`. It builds the request with the best guess, the one users seem to want
 * more among equals. Before anything is revealed it builds what is wanted most, as `loudest-first`
 * does.
 */
export const valueLed: Bot = {
  name: 'value-led',
  start: () => {
    /** How much users seemed to want each request it built, by request. */
    const wanted = new Map<number, number>();
    const band = (w: number): number => Math.min(TUNING.bands - 1, Math.floor(w * TUNING.bands));
    return fromRequests({
      pick(world, requests: readonly BacklogReading[]) {
        const sum = new Array<number>(TUNING.bands).fill(0);
        const count = new Array<number>(TUNING.bands).fill(0);
        for (const { id, value } of revealedValues(world)) {
          const w = wanted.get(id);
          if (w === undefined) continue;
          sum[band(w)]! += value;
          count[band(w)]! += 1;
        }
        let best: BacklogReading | null = null;
        let most = -1;
        for (const r of requests) {
          const b = band(r.wanted);
          const guess = (r.wanted + sum[b]!) / (1 + count[b]!);
          if (guess > most || (guess === most && r.wanted > best!.wanted)) {
            best = r;
            most = guess;
          }
        }
        if (best === null) return null;
        wanted.set(best.id, best.wanted);
        return best.id;
      },
    });
  },
};
