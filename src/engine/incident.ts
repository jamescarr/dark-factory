/**
 * The arithmetic of incidents. A latent defect fires on a day with a chance that grows with the
 * users, with the features in the product (they interact) and with the size of the release that
 * carried it. A fired defect opens an incident. Each stage lasts a number of minutes that the
 * parts placed on the board can cut; the first stage ends by itself, the rest wait for a hand or for a part that responds.
 * Nothing here names a part kind: a part cuts a stage because its row says so.
 *
 * Placeholder numbers until the balance bullet.
 */
import { isDown, spike } from './effect';
import { QUALITY, type QualityField } from './item';
import { STAGES, defectKey, type Defect, type Incident, type Stage } from './production';
import { emit, type World } from './world';

export const INCIDENT = {
  /** Chance per user per day that a defect of weight 1 fires, before the product and the release add to it. */
  perUserDay: 0.000002,
  /** Added to the rate for each feature beyond the first. */
  perFeature: 0.02,
  /** Added to the rate for each change beyond the first in the release that carried the defect. */
  batchHazard: 0.05,
  /** Added to the diagnose stage for each change beyond the first in the release. */
  batchDiagnose: 0.1,
  /** Minutes each stage lasts with no part cutting it. Detect ends on its own; the others take a hand. */
  detect: 2880,
  diagnose: 120,
  mitigate: 180,
  fix: 240,
  learn: 60,
};

/** How readily a defect of each kind fires: a logic fault or an operational one fires far more than a fit or upkeep one. */
export const WEIGHT: Readonly<Record<QualityField, number>> = {
  correctness: 1,
  fit: 0.25,
  operability: 1,
  maintainability: 0.25,
};

/** `INCIDENT` and `WEIGHT` as one flat table of numbers, for the save revision. */
export const INCIDENT_TUNING: Readonly<Record<string, number>> = {
  ...INCIDENT,
  ...Object.fromEntries(QUALITY.map(field => [`weight.${field}`, WEIGHT[field]])),
};

/** The users now: the pinned count, or every segment's subscribers, times any spike in force. */
export function trafficOf(world: World): number {
  const { pinned, subscribers } = world.production;
  let users = pinned ?? 0;
  if (pinned === null) for (const count of subscribers.values()) users += count;
  const factor = spike(world);
  return factor === 1 ? users : Math.round(users * factor);
}

/** The chance, in [0, 1), that a latent defect fires on one day. */
export function fireChance(users: number, features: number, defect: Pick<Defect, 'field' | 'size'>): number {
  const rate =
    INCIDENT.perUserDay *
    users *
    WEIGHT[defect.field] *
    (1 + INCIDENT.perFeature * Math.max(0, features - 1)) *
    (1 + INCIDENT.batchHazard * (defect.size - 1));
  return 1 - Math.exp(-rate);
}

/** The first placed part, in the order they were placed, whose row cuts `stage`; null when none does. */
export function cutter(world: World, stage: Stage): string | null {
  for (const part of world.parts.values()) {
    if (world.rules.parts.get(part.kind)!.cuts[stage] !== undefined) return part.kind;
  }
  return null;
}

/**
 * Minutes the incident's current stage takes. Each kind of part that cuts the stage leaves its
 * share of the time once, however many of that kind are placed. Diagnosing takes longer for a
 * bigger release.
 */
export function stageMinutes(world: World, incident: Incident): number {
  const stage = STAGES[incident.stage]!;
  let minutes: number = INCIDENT[stage];
  if (stage === 'diagnose' && incident.defect) minutes *= 1 + INCIDENT.batchDiagnose * (incident.defect.size - 1);
  const seen = new Set<string>();
  for (const part of world.parts.values()) {
    if (seen.has(part.kind)) continue;
    seen.add(part.kind);
    minutes *= world.rules.parts.get(part.kind)!.cuts[stage] ?? 1;
  }
  return Math.max(1, Math.round(minutes));
}

/** An incident from a defect that fired takes production down until it is mitigated: while it is in a stage before this one. */
const OUTAGE_ENDS = STAGES.indexOf('mitigate') + 1;

/**
 * True when the users cannot use production now: inside a scripted outage, while an incident a
 * defect opened is unmitigated, or while an outside event's effect has it down (see `isDown`).
 * An outside event that does not take production down, such as a cost spike, leaves it up.
 */
export function down(world: World): boolean {
  const { scripted, incidents } = world.production;
  if (scripted !== null && world.t >= scripted.from && world.t < scripted.until) return true;
  for (const incident of incidents.values()) if (incident.defect !== null && incident.stage < OUTAGE_ENDS) return true;
  return world.outside.effects.size > 0 && isDown(world, trafficOf(world));
}

/** A latent defect fires: it leaves production's latent set and opens an incident in its first stage. */
export function open(world: World, defect: Defect): void {
  const { production } = world;
  production.latent.delete(defectKey(defect.change, defect.field));
  const id = production.nextIncident++;
  production.incidents.set(id, { id, defect, outside: null, opened: world.t, stage: 0, since: world.t, responder: null, until: 0 });
  production.opened += 1;
  emit(world, 'incident', {
    op: 'opened',
    id,
    change: defect.change,
    field: defect.field,
    release: defect.release,
    size: defect.size,
    users: trafficOf(world),
  });
}

/** An outside event lands: it opens an incident in its first stage. Returns its id. */
export function openOutside(world: World, kind: string): number {
  const { production } = world;
  const id = production.nextIncident++;
  production.incidents.set(id, { id, defect: null, outside: kind, opened: world.t, stage: 0, since: world.t, responder: null, until: 0 });
  production.opened += 1;
  emit(world, 'incident', { op: 'opened', id, outside: kind, users: trafficOf(world) });
  return id;
}

/** The incident finishes its stage, by `by`, and goes on to the next; after the last it closes. */
export function advance(world: World, id: number, by: string): void {
  const { production } = world;
  const incident = production.incidents.get(id)!;
  emit(world, 'incident', { op: 'stage', id, stage: STAGES[incident.stage]!, by, minutes: world.t - incident.since });
  if (incident.stage + 1 < STAGES.length) {
    incident.stage += 1;
    incident.since = world.t;
    incident.responder = null;
    return;
  }
  production.incidents.delete(id);
  production.closed += 1;
  const { defect } = incident;
  emit(
    world,
    'incident',
    defect
      ? { op: 'closed', id, change: defect.change, field: defect.field, minutes: world.t - incident.opened }
      : { op: 'closed', id, outside: incident.outside!, minutes: world.t - incident.opened },
  );
}
