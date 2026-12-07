import type { SegmentRow } from '../market';

export const hobbyists: SegmentRow = {
  name: 'hobbyists',
  size: 2000,
  needs: [
    { need: 0, value: 1, minimum: true },
    { need: 1, value: 0.6, minimum: true },
    { need: 2, value: 0.4, minimum: false },
  ],
  price: 20,
  patience: 0.5,
  appetite: 4,
};
