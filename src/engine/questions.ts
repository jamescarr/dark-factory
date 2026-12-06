/**
 * Questions. A worker whose `tools` input reads `comment` access or more (see `tracker.ts`), taking
 * an item whose clarity is below its `ask below` setting, posts a question instead of starting the
 * run: a record of the item, the day and the one field of the item it is unsure of, drawn from
 * `QUALITY`. The item parks, held by nobody, and the worker takes the next ready item. An item is
 * asked about once; an answer that never comes, or comes late, leaves it as clear as it was.
 *
 *   ask below   a worker's setting: the clarity under which it asks, from 0 to 1; 0 never asks.
 *   wait        a worker's setting, in game hours: how long a question stays open. One still open
 *               then is withdrawn, and the item goes back to the head of the backlog as clear as it
 *               was.
 *
 * Who is asked. A question on a collected request goes to whoever sent it when a part that `chats`
 * is wired to the worker's `tools` input beside the tracker connector; any other question goes to
 * the player, who answers with the act `answer`, which makes the item fully clear. A requester
 * answers after a seeded delay with a seeded clarity gain, and a seeded share never answer. The
 * request keeps its hidden `injected` flag through an answer, so an answer about an injected
 * request leads the same hidden instruction on to the worker that takes it.
 *
 * `systems/questions.ts` keeps the open questions and the counts. Nothing here names a part kind: a
 * part chats because its row says so, and a worker asks because of what its `tools` input reads.
 * Placeholder numbers until the balance bullet.
 */
import { draw, drawKey } from './draw';
import type { Station } from './factory';
import { QUALITY, type QualityField, type Request, type Ticket } from './item';
import type { SettingRow } from './part';
import { commenting, TOOLS } from './tracker';
import type { World } from './world';

export const QUESTION = {
  /** The least a requester takes to answer, in game hours. */
  minDelay: 2,
  /** How much longer than that a requester may take, at the most, in game hours. */
  spanDelay: 28,
  /** The share of requesters that never answer. */
  never: 0.2,
  /** The least a requester's answer adds to the clarity of the item. */
  minGain: 0.2,
  /** How much more than that an answer may add, at the most. */
  spanGain: 0.4,
};

/** The clarity under which a worker with `comment` access asks before it starts; 0 never asks. */
export const ASK_BELOW: SettingRow = { name: 'ask below', min: 0, max: 1, step: 0.05, value: 0.6 };

/** Game hours a question stays open before it is withdrawn. */
export const WAIT: SettingRow = { name: 'wait', min: 1, max: 168, step: 1, value: 24 };

const FIELD = drawKey('question.field');
const DELAY = drawKey('question.delay');
const GAIN = drawKey('question.gain');
const NEVER = drawKey('question.never');

/** Who a question goes to. */
export type Asked = 'player' | 'requester';

/** A question that has no answer yet. */
export interface Open {
  /** The worker that asked. */
  readonly part: number;
  readonly day: number;
  /** The field of the item it is unsure of. */
  readonly field: QualityField;
  readonly to: Asked;
  /** The minute it was asked. */
  readonly t: number;
  /** The minute it is withdrawn. */
  readonly until: number;
  /** The minute a requester answers; null when the player is asked or the requester never answers. */
  readonly replyAt: number | null;
  /** What a requester's answer adds to the item's clarity. */
  readonly gain: number;
}

export interface Questions {
  /** The open questions by item, in the order they were asked. */
  readonly open: Map<number, Open>;
  /** Every item a question was ever asked about: it is asked about once. */
  readonly asked: Set<number>;
  total: number;
  byYou: number;
  byRequesters: number;
  /** Questions withdrawn with no answer. */
  unanswered: number;
  /** Minutes the closed questions were open. */
  waited: number;
  /** Items taken by a worker with a question of its own still open. */
  picked: number;
}

/** The field of an item a worker is unsure of, drawn from the seed and the item. */
export function fieldOf(seed: number, item: number): QualityField {
  return QUALITY[Math.floor(draw(seed, FIELD, item) * QUALITY.length)]!;
}

/** The `questions` system's state, or undefined when the rules have no such system. */
export function questionsOf(world: World): Questions | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'questions');
  return index < 0 ? undefined : (world.state[index] as Questions);
}

/** True when a part that chats is wired to the worker's `tools` input. */
export function chatted(world: World, part: number): boolean {
  for (const wire of world.wires.values()) {
    if (wire.to === part && wire.toPort === TOOLS.name && world.stations.get(wire.from)?.row.chats) return true;
  }
  return false;
}

/** Whom a worker asks about `item`: the sender of a request when a part that chats is wired to it, else the player. A request the player wrote is fully clear and is never asked about. */
export function askedOf(world: World, part: number, item: Ticket | Request): Asked {
  return item.type === 'request' && chatted(world, part) ? 'requester' : 'player';
}

/** True when the worker would post a question about `item` instead of starting it. */
export function asks(world: World, station: Station, item: Ticket | Request): boolean {
  const state = questionsOf(world);
  if (!state || !commenting(station) || state.asked.has(item.id)) return false;
  return item.clarity < (station.settings[ASK_BELOW.name] ?? ASK_BELOW.value);
}

/** The question just asked about `item` at minute `t` to `to` that is open until `until`, with the answer the seed holds for it. */
export function opened(seed: number, item: number, part: number, day: number, to: Asked, t: number, until: number): Open {
  const never = draw(seed, NEVER, item) < QUESTION.never;
  const delay = Math.round(60 * (QUESTION.minDelay + QUESTION.spanDelay * draw(seed, DELAY, item)));
  return {
    part,
    day,
    field: fieldOf(seed, item),
    to,
    t,
    until,
    replyAt: to === 'requester' && !never ? t + delay : null,
    gain: Math.round(100 * (QUESTION.minGain + QUESTION.spanGain * draw(seed, GAIN, item))) / 100,
  };
}

/** The items the player has open questions about, in the order they were asked. */
export function asking(world: World): number[] {
  const state = questionsOf(world);
  const out: number[] = [];
  if (state) for (const [id, open] of state.open) if (open.to === 'player') out.push(id);
  return out;
}
