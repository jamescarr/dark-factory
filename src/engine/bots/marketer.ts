import type { Bot } from '../bot';
import type { Command } from '../input';

const TUNING = {
  /** Dollars a month it spends on marketing. */
  budget: 300,
  /** The tier that writes it. */
  writer: 'mid',
};

/** Spends a steady marketing budget on a middle tier from the first minute. Ships nothing. */
export const marketer: Bot = {
  name: 'marketer',
  start: () => world => {
    const out: Command[] = [];
    if (world.marketing.writer !== TUNING.writer) out.push({ type: 'writer', tier: TUNING.writer });
    if (world.marketing.budget !== TUNING.budget) out.push({ type: 'marketing', value: TUNING.budget });
    return out;
  },
};
