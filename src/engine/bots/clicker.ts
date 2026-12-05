import type { Bot } from '../bot';
import { canDeploy } from '../factory';
import { minutesLeft } from '../hand';
import { findWorker } from '../held';
import type { Command } from '../input';
import { NEEDS } from '../market';

/**
 * Clicks Prompt and Deploy and nothing else: whenever the hand is free and the day has hours left,
 * it deploys what waits at a part that deploys; failing that, it prompts a worker with a free
 * place, which writes its own ticket. Each prompt names the next need in turn, so the features
 * it ships answer every need in turn. It places no part, merges nothing and never responds.
 */
export const clicker: Bot = {
  name: 'clicker',
  start: () => {
    let prompted = 0;
    return world => {
      const { hand } = world;
      if (hand.queue.length > 0 || hand.current !== null || minutesLeft(world) <= 0) return [];
      for (const part of world.stations.keys()) {
        if (canDeploy(world, part)) return [{ type: 'act', act: 'deploy', args: { part } } satisfies Command];
      }
      const worker = findWorker(world, 'ticket');
      if (worker === null) return [];
      return [{ type: 'act', act: 'prompt', args: { part: worker, need: prompted++ % NEEDS } } satisfies Command];
    };
  },
};
