import type { Act } from '../act';
import { launching } from '../effect';
import { REASONS } from '../reasons';
import { featuresOf } from '../systems/market';
import { emit } from '../world';

const TUNING = { minutes: 120 };

/**
 * The player launches the product: the people who have not heard of it hear at once, the more so the
 * more is new since the last launch, and for some days traffic multiplies (see `systems/launches.ts`
 * and `systems/market.ts`). It needs a feature in the product and no launch under way. It takes two hours.
 */
export const launch: Act = {
  name: 'launch',
  tuning: TUNING,
  refuses(world) {
    if (featuresOf(world).length === 0) return REASONS.noFeatures;
    return launching(world) ? REASONS.launchUnderWay : null;
  },
  minutes: () => TUNING.minutes,
  apply: world => emit(world, 'launch', {}),
};
