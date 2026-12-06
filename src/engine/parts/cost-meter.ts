import { partRow } from '../part';

/** Reads the money going out: cost, burn, runway, credits and tanks. It changes nothing in the run unless a wire carries a figure to a controller, and costs money. Its figures are a few hours old and a little rough, and so are its `burn` and `cost per merge` outputs. */
export const costMeter = partRow({
  kind: 'cost meter',
  role: 'sensor',
  icon: 'cost-meter',
  says: 'Reads the money going out: cost, burn, runway and tanks.',
  unlock: 'first subscriber',
  ports: [
    { name: 'burn', dir: 'out', carries: 'signal' },
    { name: 'cost per merge', dir: 'out', carries: 'signal' },
  ],
  rent: 30,
  reports: ['spend'],
  lag: 240,
  noise: 0.03,
  perUser: 10,
});
