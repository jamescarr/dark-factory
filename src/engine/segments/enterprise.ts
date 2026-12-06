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
  // 99.9% of a 30-day month; past it a minute refunds a hundredth of a month's bill.
  sla: { minutes: 43, refundPerMinute: 0.01 },
};
