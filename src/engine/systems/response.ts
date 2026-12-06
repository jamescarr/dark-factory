/**
 * Wired incident response. A part whose row `alerts` puts the number of incidents that are detected
 * and still open on each signal wire it feeds, whenever that number changes (see `found`); a port that
 * carries a sensor's reading instead (see `signalReading`) is the `sensors` system's. A part whose row
 * `responds` works the stages of incidents in the player's place while such an alert above zero
 * reaches it: it takes the oldest incident that is past detection and that nobody is working, draws
 * the row's `cost` in tokens from the reserve tank, and finishes the stage after the time the parts on the
 * board leave it (see `stageMinutes`), as many incidents at once as its `capacity`. With the reserve
 * short of a stage's cost it takes nothing and the incident waits for the player. An incident the
 * player has an act queued or in hand for is left to the player.
 *
 * A part whose row `rollsBack` and whose `trigger` input reads 1 or more ends the mitigate stage of
 * every incident a release opened (a defect that fired or a crashed deploy) the minute it is there,
 * with no hand and no tokens; a responder leaves that stage to it. An incident the player has an act
 * queued or in hand for is left to the player.
 *
 * A part's `production access` setting cuts its diagnose and mitigate stages, and with `write` each
 * stage it takes has a draw, keyed by the incident and the stage, that may cause a new incident (see
 * `access.ts`); those are counted, and so are the minutes production is down for them.
 *
 * It changes the world only by emitting events: `signal`, `incident` and `cost`, and the stage
 * events `advance` emits. Placeholder numbers live in the part rows.
 */
import { ACCESS_TUNING, PRODUCTION_ACCESS, accessCut, writes } from '../access';
import { drawReserve } from '../budget';
import { draw, drawKey } from '../draw';
import { sendSignal } from '../factory';
import { advance, agentOutage, found, handled, openCaused, stageMinutes } from '../incident';
import { cost } from '../money';
import { STAGES, type Incident } from '../production';
import { signalReading } from '../sight';
import { triggered } from '../signal';
import type { System } from '../system';
import { emit, type World } from '../world';

const CAUSES = drawKey('response.causes');

interface Response {
  /** The alert last sent; 0 before any, and again once every incident has closed. */
  level: number;
  /** Alerts sent: signal wires told a new number. */
  signals: number;
  /** Stages a part finished. */
  stages: number;
  /** Tokens parts drew from the reserve. */
  tokens: number;
  /** Mitigate stages a rollback ended on a signal. */
  rollbacks: number;
  /** Incidents the work of parts caused: a responder's own, and an injection that landed. */
  caused: number;
  /** Minutes of outage, summed over the users' share, that those incidents cost. */
  agentMinutes: number;
}

/** Tells every signal wire an alerting part feeds how many incidents are detected and open now. */
function alert(world: World, state: Response, level: number): void {
  for (const [id, station] of world.stations) {
    if (!station.row.alerts) continue;
    for (const port of station.row.ports) {
      if (port.dir === 'out' && port.carries === 'signal' && signalReading(station.row, port.name) === null) state.signals += sendSignal(world, id, port.name, level);
    }
  }
  state.level = level;
}

/** True when a signal input of the part reads an alert above zero. */
function alerted(world: World, id: number): boolean {
  const station = world.stations.get(id)!;
  for (const port of station.row.ports) {
    if (port.dir === 'in' && port.carries === 'signal' && (station.signals.get(port.name) ?? 0) > 0) return true;
  }
  return false;
}

/** The kind of the first part that rolls back while its trigger reads 1 or more; null when none does. */
function rollingBack(world: World): string | null {
  for (const station of world.stations.values()) if (station.row.rollsBack && triggered(station)) return station.row.kind;
  return null;
}

/** True for an incident a release opened that is in its mitigate stage: what a rollback ends. */
function rollable(incident: Incident): boolean {
  return incident.outside === null && STAGES[incident.stage] === 'mitigate';
}

/** A triggered rollback ends the mitigate stage of every incident a release opened that no responder is working and the player has no act for. */
function rollBack(world: World, state: Response, by: string): void {
  const named = handled(world);
  for (const incident of [...world.production.incidents.values()]) {
    if (!rollable(incident) || incident.responder !== null || named.has(incident.id)) continue;
    state.rollbacks += 1;
    advance(world, incident.id, by);
  }
}

function respond(world: World, state: Response, id: number, rolling: boolean): void {
  const station = world.stations.get(id)!;
  const { row } = station;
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
    else if (incident.stage > 0 && incident.responder === null && !(rolling && rollable(incident))) waiting.push(incident);
  }
  if (busy >= row.capacity || !alerted(world, id)) return;
  const named = handled(world);
  for (const incident of waiting) {
    if (busy >= row.capacity) return;
    if (named.has(incident.id)) continue;
    // Nobody responds without tokens: the incident waits for the player.
    if (!drawReserve(world, row.cost)) return;
    const minutes = Math.max(1, Math.round(stageMinutes(world, incident) * accessCut(station, STAGES[incident.stage]!)));
    incident.responder = id;
    incident.until = world.t + minutes;
    state.tokens += row.cost;
    busy += 1;
    emit(world, 'incident', { op: 'response', id: incident.id, stage: incident.stage, part: id, tokens: row.cost, minutes });
    cost(world, row.account, row.cost, row.kind);
    if (writes(station) && draw(world.seed, CAUSES, incident.id, incident.stage) < PRODUCTION_ACCESS.causes) {
      openCaused(world, id);
    }
  }
}

export const response: System<Response> = {
  name: 'response',
  tuning: ACCESS_TUNING,
  init: () => ({ level: 0, signals: 0, stages: 0, tokens: 0, rollbacks: 0, caused: 0, agentMinutes: 0 }),
  on(_world, state, event) {
    switch (event.kind) {
      case 'incident':
        if (event.data.op === 'opened' && event.data.agent !== undefined) state.caused += 1;
    }
  },
  tick(world, state) {
    const { incidents } = world.production;
    if (incidents.size === 0 && state.level === 0) return;
    alert(world, state, found(world));
    if (incidents.size === 0) return;
    state.agentMinutes += agentOutage(world);
    const by = rollingBack(world);
    for (const [id, station] of world.stations) if (station.row.responds) respond(world, state, id, by !== null);
    if (by !== null) rollBack(world, state, by);
  },
  readings(world, state) {
    let waiting = 0;
    for (const incident of world.production.incidents.values()) if (incident.stage > 0 && incident.responder === null) waiting += 1;
    return [
      { key: 'alerts sent', value: state.signals },
      { key: 'stages by responder', value: state.stages },
      { key: 'response tokens', value: state.tokens },
      { key: 'rollbacks by signal', value: state.rollbacks },
      { key: 'incidents waiting for a hand', value: waiting },
      { key: 'incidents caused by agents', value: state.caused },
      { key: 'outage minutes from agents', value: Math.round(state.agentMinutes) },
    ];
  },
};
