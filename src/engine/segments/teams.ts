import type { SegmentRow } from '../market';

export const teams: SegmentRow = {
  name: 'teams',
  size: 600,
  needs: [
    { need: 1, value: 0.8, minimum: true },
    { need: 2, value: 0.8, minimum: true },
    { need: 3, value: 1, minimum: true },
    { need: 4, value: 0.5, minimum: false },
  ],
  price: 80,
  patience: 0.25,
  appetite: 3,
};
