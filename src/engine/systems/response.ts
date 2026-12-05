/**
 * Wired incident response. A part whose row `alerts` puts the number of incidents that are detected
 * and still open on each signal wire it feeds, whenever that number changes. A part whose row
 * `responds` works the stages of incidents in the player's place while such an alert above zero
 * reaches it: it takes the oldest incident that is past detection and that nobody is working, draws
 * the row's `cost` in tokens from the reserve tank, and finishes the stage after the time the parts on the
 * board leave it (see `stageMinutes`), as many incidents at once as its `capacity`. With the reserve
 * short of a stage's cost it takes nothing and the incident waits for the player. An incident the
 * player has an act queued or in hand for is left to the player.
 *
 * It changes the world only by emitting events: `signal`, `incident` and `cost`, and the stage
 * events `advance` emits. Placeholder numbers live in the part rows.
 */
import { drawReserve } from '../budget';
import { advance, stageMinutes } from '../incident';
import { cost } from '../money';
import type { Incident } from '../production';
import type { System } from '../system';
import { emit, type World } from '../world';

interface Response {
  /** The alert last sent down each signal wire, by wire id; a wire not here has been told nothing, or told 0. */
  readonly sent: Map<number, number>;
  /** Alerts sent. */
  signals: number;
  /** Stages a part finished. */
  stages: number;
  /** Tokens parts drew from the reserve. */
  tokens: number;
}

/** Incidents the player has an act queued or in hand for. */
function handled(world: World): Set<unknown> {
  const { hand } = world;
  const named = new Set<unknown>();
  for (const job of [...(hand.current ? [hand.current] : []), ...hand.queue]) {
    if (job.act === 'respond') named.add(job.args.incident);
  }
  return named;
}

/** Tells every wire an alerting part feeds how many incidents are detected and open now. */
function alert(world: World, state: Response, level: number): void {
  for (const wire of world.wires.values()) {
    if (wire.carries !== 'signal' || !world.stations.get(wire.from)?.row.alerts) continue;
    if ((state.sent.get(wire.id) ?? 0) === level) continue;
    if (level === 0) state.sent.delete(wire.id);
    else state.sent.set(wire.id, level);
    state.signals += 1;
    world.stations.get(wire.to)!.signals.set(wire.toPort, level);
    emit(world, 'signal', { wire: wire.id, part: wire.to, port: wire.toPort, value: level });
  }
}

/** True when an alert above zero is on a wire that leads into the part. */
function alerted(world: World, state: Response, id: number): boolean {
  for (const wire of world.wires.values()) {
    if (wire.to === id && wire.carries === 'signal' && (state.sent.get(wire.id) ?? 0) > 0) return true;
  }
  return false;
}

function respond(world: World, state: Response, id: number): void {
  const { row } = world.stations.get(id)!;
  // A stage that is done moves its incident on, and the next stage can be taken this same minute.
  for (const incident of [...world.production.incidents.values()]) {
    if (incident.responder !== id || world.t < incident.until) continue;
    state.stages += 1;
    advance(world, incident.id, row.kind);
  }
  let busy = 0;
  const waiting: Incident[] = [];
  for (const incident of world.production.incidents.values()) {
    if (incident.responder === id) busy += 1;
    else if (incident.stage > 0 && incident.responder === null) waiting.push(incident);
  }
  if (busy >= row.capacity || !alerted(world, state, id)) return;
  const named = handled(world);
  for (const incident of waiting) {
    if (busy >= row.capacity) return;
    if (named.has(incident.id)) continue;
    // Nobody responds without tokens: the incident waits for the player.
    if (!drawReserve(world, row.cost)) return;
    const minutes = stageMinutes(world, incident);
    incident.responder = id;
    incident.until = world.t + minutes;
    state.tokens += row.cost;
    busy += 1;
    emit(world, 'incident', { op: 'response', id: incident.id, stage: incident.stage, part: id, tokens: row.cost, minutes });
    cost(world, row.account, row.cost, row.kind);
  }
}

export const response: System<Response> = {
  name: 'response',
  init: () => ({ sent: new Map(), signals: 0, stages: 0, tokens: 0 }),
  tick(world, state) {
    const { incidents } = world.production;
    if (incidents.size === 0 && state.sent.size === 0) return;
    let level = 0;
    for (const incident of incidents.values()) if (incident.stage > 0) level += 1;
    alert(world, state, level);
    if (incidents.size === 0) return;
    for (const [id, station] of world.stations) if (station.row.responds) respond(world, state, id);
  },
  readings(world, state) {
    let waiting = 0;
    for (const incident of world.production.incidents.values()) if (incident.stage > 0 && incident.responder === null) waiting += 1;
    return [
      { key: 'alerts sent', value: state.signals },
      { key: 'stages by responder', value: state.stages },
      { key: 'response tokens', value: state.tokens },
      { key: 'incidents waiting for a hand', value: waiting },
    ];
  },
};
