import { CLOCK } from '../clock';
import type { Layout } from '../layout';
import { deployNightly } from './deploy-nightly';

/**
 * The same factory as deploy-nightly, but the deploy fires every second day, so half as many
 * releases carry twice as many changes each.
 */
export const deployEvery2Days: Layout = {
  name: 'deploy-every-2-days',
  inputs: [...deployNightly.inputs, { type: 'set', id: 5, setting: 'every', value: 2 * CLOCK.minutesPerDay }],
};
