import type { Bot } from '../bot';
import { minutesLeft } from '../hand';
import { findWorker, held } from '../held';
import type { Command } from '../input';
import type { World } from '../world';

const act = (name: string, args: Record<string, number | string>): Command => ({ type: 'act', act: name, args });

/** What a player at the desk would do next, or null when the hand is busy or the day is spent. */
function next(world: World): Command | null {
  const { hand } = world;
  if (hand.queue.length > 0 || hand.current !== null || minutesLeft(world) <= 0) return null;
  let ticket: number | null = null;
  let failed: number | null = null;
  let unread: number | null = null;
  for (const id of held(world)) {
    const item = world.items.get(id)!;
    if (item.type === 'ticket') ticket ??= id;
    if (item.type !== 'change' || item.merged) continue;
    if (hand.read.get(id) !== item.attempt) unread ??= id;
    else if (item.report?.attempt === item.attempt) failed ??= id;
    else return act('merge', { item: id });
  }
  if (failed !== null) {
    const part = findWorker(world, 'change');
    if (part !== null) return act('re-prompt', { item: failed, part });
  }
  if (ticket !== null) {
    const part = findWorker(world, 'ticket');
    if (part !== null) return act('prompt', { item: ticket, part });
  }
  if (unread !== null) return act('read result', { item: unread });
  return act('write ticket', {});
}

/**
 * Does every job by hand and nothing else, one act at a time and in this order: merge a change it
 * has read and found clean; prompt a failed change again; prompt the oldest ticket on a worker
 * with a free place; read the oldest change it has not read; and, with nothing else to do, write
 * a ticket. It issues an act only while the day has hours left.
 */
export const hand: Bot = {
  name: 'hand',
  start: () => world => {
    const command = next(world);
    return command ? [command] : [];
  },
};
