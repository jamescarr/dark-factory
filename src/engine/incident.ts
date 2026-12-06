/**
 * The arithmetic of incidents. A latent defect fires on a day with a chance that grows with the
 * users, with the features in the product (they interact) and with the size of the release that
 * carried it. A release can also crash the moment it goes live, with a chance that grows with the
 * features already live, the size of the release and the hidden defects it carries, and with no
 * users in it. A fired defect or a crash opens an incident, and the release's deploy strategy says how
 * many users it harms until it is mitigated and how long mitigating takes. A release that goes live
 * puts right the detected incidents of the releases before it (see `redeployed`). Each stage lasts a number of minutes that the
 * parts placed on the board can cut; the first stage ends by itself, the rest wait for a hand or for a part that responds.
 *
 * Placeholder numbers until the balance bullet.
 */
import { strategyOf } from './deploy';
import { isDown, spike } from './effect';
import { QUALITY, defective, type Quality, type QualityField } from './item';
import { STAGES, defectKey, type Defect, type Incident, type Stage } from './production';
import { emit, type World } from './world';

export const INCIDENT = {
  /** Chance per user per day that a defect of weight 1 fires, before the product and the release add to it. */
  perUserDay: 0.000002,
  /** Added to the rate for each feature beyond the first, for a defect that fires and for a release that crashes alike. */
  perFeature: 0.1,
  /** Added to the rate for each change beyond the first in the release that carried the defect. */
  batchHazard: 0.05,
  /** Added to the diagnose stage for each change beyond the first in the release. */
  batchDiagnose: 0.1,
  /** The chance a release of one change with no defect crashes going live onto an empty product, as a rate per deploy. */
  crash: 0.002,
  /** Added to a crash's rate for each hidden correctness or operability defect the release carries. */
  crashPerDefect: 4,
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

/** Hidden defects in a release's changes that make it crash: the correctness and operability ones. */
export function crashDefects(changes: readonly { readonly quality: Quality }[]): number {
  let count = 0;
  for (const { quality } of changes) {
    if (defective(quality, 'correctness')) count += 1;
    if (defective(quality, 'operability')) count += 1;
  }
  return count;
}

/**
 * The chance, in [0, 1), that a release crashes the moment it goes live: `features` are live
 * already, it holds `size` changes and they carry `defects` crashing defects. The users do not enter it.
 */
export function crashChance(features: number, size: number, defects: number): number {
  const rate =
    INCIDENT.crash *
    (1 + INCIDENT.perFeature * features) *
    (1 + INCIDENT.batchHazard * Math.max(0, size - 1)) *
    (1 + INCIDENT.crashPerDefect * defects);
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
  const carried = incident.defect ?? incident.crash;
  if (stage === 'diagnose' && carried) minutes *= 1 + INCIDENT.batchDiagnose * (carried.size - 1);
  if (stage === 'mitigate' && carried) minutes *= strategyOf(carried.strategy).mitigate;
  const seen = new Set<string>();
  for (const part of world.parts.values()) {
    if (seen.has(part.kind)) continue;
    seen.add(part.kind);
    minutes *= world.rules.parts.get(part.kind)!.cuts[stage] ?? 1;
  }
  return Math.max(1, Math.round(minutes));
}

/** An incident an outside event opened ends production's outage by its own effect; every other one takes production down until mitigated. */
const OUTAGE_ENDS = STAGES.indexOf('mitigate') + 1;

/**
 * The share of the users who cannot use production now, in [0, 1]: all of them inside a scripted
 * outage or while an outside event's effect has it down (see `isDown`), and while an incident a
 * defect or a crashed deploy opened is unmitigated, the share its release's deploy strategy harms.
 * An outside event that does not take production down, such as a cost spike, leaves it up.
 * With `known`, an incident a defect or a crashed deploy opened that is still in its detect stage
 * counts for nothing: nobody has found it, so it is not something a player may see.
 */
export function outage(world: World, known = false): number {
  const { scripted, incidents } = world.production;
  if (scripted !== null && world.t >= scripted.from && world.t < scripted.until) return 1;
  if (world.outside.effects.size > 0 && isDown(world, trafficOf(world))) return 1;
  let share = 0;
  for (const incident of incidents.values()) {
    if (incident.outside !== null || incident.stage >= OUTAGE_ENDS || (known && incident.stage === 0)) continue;
    const carried = incident.defect ?? incident.crash;
    share = Math.max(share, strategyOf(carried?.strategy).share);
  }
  return share;
}

/** True when no user can use production now: see `outage`. */
export function down(world: World, known = false): boolean {
  return outage(world, known) >= 1;
}

/** The incidents that are found and still open: past detection, not yet closed. This is the number an alert carries. */
export function found(world: World): number {
  let count = 0;
  for (const incident of world.production.incidents.values()) if (incident.stage > 0) count += 1;
  return count;
}

/** The incidents the player has an act queued or in hand to respond to, by id. */
export function handled(world: World): Set<unknown> {
  const { hand } = world;
  const named = new Set<unknown>();
  for (const job of [...(hand.current ? [hand.current] : []), ...hand.queue]) {
    if (job.act === 'respond') named.add(job.args.incident);
  }
  return named;
}

/**
 * A release went live: every incident that a defect or a crash opened, that is detected and not yet
 * mitigated and that neither a part nor the player is working, has its diagnose and mitigate stages
 * finished by the new release, `by` redeploy, in the minute it lands. An undetected incident is not
 * known, so nothing is put right; fix and learn still wait for a hand.
 */
export function redeployed(world: World): void {
  const named = handled(world);
  for (const incident of [...world.production.incidents.values()]) {
    if (incident.outside !== null || incident.responder !== null || named.has(incident.id)) continue;
    while (incident.stage > 0 && incident.stage < OUTAGE_ENDS) advance(world, incident.id, 'redeploy');
  }
}

/** A latent defect fires: it leaves production's latent set and opens an incident in its first stage. */
export function open(world: World, defect: Defect): void {
  const { production } = world;
  production.latent.delete(defectKey(defect.change, defect.field));
  const id = production.nextIncident++;
  production.incidents.set(id, { id, defect, crash: null, outside: null, opened: world.t, stage: 0, since: world.t, responder: null, until: 0 });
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

/** A release crashes the moment it goes live: it opens an incident in its first stage, and production is down from now. */
export function openCrash(world: World, release: number, size: number, strategy: number): void {
  const { production } = world;
  const id = production.nextIncident++;
  production.incidents.set(id, { id, defect: null, crash: { release, size, strategy }, outside: null, opened: world.t, stage: 0, since: world.t, responder: null, until: 0 });
  production.opened += 1;
  emit(world, 'incident', { op: 'opened', id, release, size, crash: true, users: trafficOf(world), ...(strategy > 0 ? { strategy: strategyOf(strategy).name } : {}) });
}

/** An outside event lands: it opens an incident in its first stage. Returns its id. */
export function openOutside(world: World, kind: string): number {
  const { production } = world;
  const id = production.nextIncident++;
  production.incidents.set(id, { id, defect: null, crash: null, outside: kind, opened: world.t, stage: 0, since: world.t, responder: null, until: 0 });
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
  const { defect, crash } = incident;
  emit(
    world,
    'incident',
    defect
      ? { op: 'closed', id, change: defect.change, field: defect.field, minutes: world.t - incident.opened }
      : crash
        ? { op: 'closed', id, release: crash.release, crash: true, minutes: world.t - incident.opened }
        : { op: 'closed', id, outside: incident.outside!, minutes: world.t - incident.opened },
  );
}
