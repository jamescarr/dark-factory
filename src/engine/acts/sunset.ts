import type { Act } from '../act';
import { REASONS } from '../reasons';
import { featuresOf } from '../systems/market';
import { emit } from '../world';

const TUNING = { minutes: 60 };

/**
 * The player takes a feature out of the product, naming it by its change as `feature`. Its upkeep
 * and its share of the load that makes failures likelier stop, and where nothing else answers the
 * need it did, some of the people who needed it leave (see `systems/market.ts`). It takes an hour.
 */
export const sunset: Act = {
  name: 'sunset',
  tuning: TUNING,
  refuses(world, args) {
    if (typeof args.feature !== 'number') return REASONS.noFeatureNamed;
    return featuresOf(world).includes(args.feature) ? null : REASONS.notAFeature;
  },
  blocked: world => (featuresOf(world).length === 0 ? REASONS.noFeatures : REASONS.notGivenWhatItNeeds),
  minutes: () => TUNING.minutes,
  apply: (world, args) => emit(world, 'sunset', { feature: args.feature as number }),
};
