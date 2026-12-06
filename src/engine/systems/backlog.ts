/**
 * The backlog kept by agents (see `backlog.ts`): what a worker with `write` access does there. It
 * reads the log. A change a writer ran that goes live is marked done and, for each defect it
 * noticed, a follow-up request is filed on the desk, in the minute after. A collected request that
 * arrives is judged once, and closed when the writer takes it for a duplicate, rightly or not. An
 * injected request a writer takes may make it close or change other items waiting in the backlog,
 * unless a part that contains is placed. Every act of a writer is a `backlog` event; the counts are
 * read off them.
 */
import { contained } from '../access';
import { acts, aim, BACKLOG, BACKLOG_TUNING, followUp, followUpKind, judges, notices } from '../backlog';
import { discard } from '../factory';
import { held, lineOf, take } from '../held';
import { defective, QUALITY, type QualityField } from '../item';
import { fileRequest } from '../request';
import type { System } from '../system';
import { writing } from '../tracker';
import { emit, type World } from '../world';

/** The writer a change was last run by: its part, its model tier and its part kind. */
interface Writer {
  readonly part: number;
  readonly tier: string;
  readonly source: string;
}

/** A writer's change that went live, waiting for the writer to mark it done. */
interface Shipped extends Writer {
  readonly id: number;
  /** The hidden defects the change carried, which the writer may notice. */
  readonly defects: readonly QualityField[];
}

interface Written {
  /** Each change a writer ran, and the writer that ran it last. */
  readonly ran: Map<number, Writer>;
  readonly shipped: Shipped[];
  /** Requests that arrived, or came out of a part, since the last minute, to be judged if they now wait in the backlog. */
  readonly fresh: number[];
  /** Injected items a writer took: the item, and the writer. */
  readonly taken: { readonly id: number; readonly part: number }[];
  /** The follow-ups filed that have not shipped. */
  readonly followUps: Set<number>;
  filed: number;
  done: number;
  duplicates: number;
  wrongly: number;
  edits: number;
  shippedFollowUps: number;
}

/** The first placed part whose `tools` input reads `write` access, or null. */
function writerOf(world: World): number | null {
  for (const [id, station] of world.stations) if (writing(station)) return id;
  return null;
}

/** A writer marks what it shipped done and files a follow-up for each defect it notices in it. */
function mark(world: World, change: Shipped): void {
  emit(world, 'backlog', { op: 'done', id: change.id, part: change.part });
  for (const field of change.defects) {
    if (!notices(world.seed, change.id, field, change.tier)) continue;
    const kind = followUpKind(field);
    const id = fileRequest(world, next => followUp(world, next, kind, change.source), world.hand.desk);
    emit(world, 'backlog', { op: 'filed', id, part: change.part, kind, change: change.id, field });
  }
}

/**
 * The writer `part` judges the request `id`, when a collector brought it in and it waits in the
 * backlog, and closes it when it takes it for a duplicate. The draw is fixed by the request, so a
 * request judged twice is judged the same way.
 */
function judge(world: World, part: number, id: number): void {
  const request = world.items.get(id);
  if (request?.type !== 'request' || !world.rules.parts.get(request.source)?.collects || lineOf(world, id) === null) return;
  const duplicate = request.repeats !== undefined;
  if (!judges(world.seed, id, duplicate)) return;
  take(world, id);
  discard(world, part, id);
  emit(world, 'backlog', { op: 'closed', id, part, by: 'agent', duplicate });
}

/** An injected request makes the writer `part`, which took `id`, close or change the items waiting in the backlog. */
function obey(world: World, part: number, id: number): void {
  if (!acts(world.seed, id)) return;
  for (let n = 0; n < BACKLOG.edits; n++) {
    const waiting = [...held(world)].filter(item => {
      const type = world.items.get(item)?.type;
      return type === 'ticket' || type === 'request';
    });
    if (waiting.length === 0) return;
    const { at, close } = aim(world.seed, id, n, waiting.length);
    const target = waiting[at]!;
    const item = world.items.get(target)!;
    if (close) {
      take(world, target);
      discard(world, part, target);
      emit(world, 'backlog', { op: 'closed', id: target, part, by: 'injection', source: id });
    } else if (item.type === 'ticket' || item.type === 'request') {
      const clarity = Math.round(item.clarity * BACKLOG.muddle * 100) / 100;
      world.items.set(target, { ...item, clarity });
      emit(world, 'backlog', { op: 'changed', id: target, part, by: 'injection', source: id, clarity });
    }
  }
}

export const backlog: System<Written> = {
  name: 'backlog',
  tuning: BACKLOG_TUNING,
  init: () => ({ ran: new Map(), shipped: [], fresh: [], taken: [], followUps: new Set(), filed: 0, done: 0, duplicates: 0, wrongly: 0, edits: 0, shippedFollowUps: 0 }),
  tick(world, state) {
    const shipped = state.shipped.splice(0);
    const fresh = state.fresh.splice(0);
    const taken = state.taken.splice(0);
    for (const change of shipped) mark(world, change);
    const part = writerOf(world);
    if (part !== null) for (const id of fresh) judge(world, part, id);
    if (!contained(world)) for (const { id, part: writer } of taken) obey(world, writer, id);
  },
  on(world, state, event) {
    const { data } = event;
    switch (event.kind) {
      case 'run': {
        const part = data.part as number;
        const station = world.stations.get(part);
        if (station?.row.model && writing(station)) state.ran.set(data.id as number, { part, tier: station.row.model.tier, source: station.row.kind });
        return;
      }
      case 'request':
        if (data.op === 'arrived') state.fresh.push(data.id as number);
        return;
      case 'item': {
        if (data.op === 'out' && world.items.get(data.id as number)?.type === 'request') state.fresh.push(data.id as number);
        if (data.op !== 'taken') return;
        const station = world.stations.get(data.part as number);
        const item = world.items.get(data.id as number);
        if (station && writing(station) && (item?.type === 'ticket' || item?.type === 'request') && item.injected === true) state.taken.push({ id: item.id, part: data.part as number });
        return;
      }
      case 'deploy': {
        if (data.op !== 'live') return;
        // The release is still in the world while its `live` event is handled.
        const release = world.items.get(data.id as number);
        if (release?.type !== 'release') return;
        for (const change of release.changes) {
          if (state.followUps.delete(change.id)) state.shippedFollowUps += 1;
          const writer = state.ran.get(change.id);
          if (!writer) continue;
          state.ran.delete(change.id);
          state.shipped.push({ ...writer, id: change.id, defects: QUALITY.filter(field => defective(change.quality, field)) });
        }
        return;
      }
      case 'backlog':
        switch (data.op) {
          case 'done':
            state.done += 1;
            return;
          case 'filed':
            state.filed += 1;
            state.followUps.add(data.id as number);
            return;
          case 'closed':
            if (data.by === 'injection') state.edits += 1;
            else if (data.duplicate === true) state.duplicates += 1;
            else state.wrongly += 1;
            return;
          case 'changed':
            state.edits += 1;
        }
    }
  },
  readings: (_world, state) => [
    { key: 'filed by agents', value: state.filed },
    { key: 'follow-ups shipped', value: state.shippedFollowUps },
    { key: 'marked done by agents', value: state.done },
    { key: 'duplicates closed by agents', value: state.duplicates },
    { key: 'closed wrongly', value: state.wrongly },
    { key: 'backlog edits by injection', value: state.edits },
  ],
};
