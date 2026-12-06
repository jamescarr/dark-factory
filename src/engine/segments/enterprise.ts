import type { SegmentRow } from '../market';

export const enterprise: SegmentRow = {
  name: 'enterprise',
  size: 40,
  needs: [
    { need: 2, value: 0.7, minimum: true },
    { need: 3, value: 0.7, minimum: true },
    { need: 4, value: 1, minimum: true },
    { need: 5, value: 1, minimum: true },
  ],
  price: 500,
  patience: 0.1,
  appetite: 2,
};
