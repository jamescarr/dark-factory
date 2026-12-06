import type { Layout } from '../layout';
import { allFeatures } from './all-features';

/**
 * `all-features` with the worker's `mix` set to take every kind in equal shares: the reliability
 * tickets lower the chance that defects fire, and the bug requests that closed incidents file
 * remove defects when they ship, at the price of fewer features. Pin traffic with `--users`.
 */
export const mixedWork: Layout = {
  name: 'mixed-work',
  inputs: [...allFeatures.inputs, { type: 'set', id: 4, setting: 'mix', value: 2 }],
};
