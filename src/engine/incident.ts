/**
 * The arithmetic of incidents. A latent defect fires on a day with a chance that grows with the
 * users, with the features in the product (they interact) and with the size of the release that
 * carried it. A release can also crash the moment it goes live, with a chance that grows with the
 * features already live, the size of the release and the hidden defects it carries, and with no
 * users in it. A fired defect or a crash opens an incident, and the release's deploy strategy says how
 * many users it harms until it is mitigated and how long mitigating takes. Each reliability change
 * shipped lowers the chance that a defect fires; each bug change shipped removes a latent defect. A release that goes live
 * puts right the detected incidents of the releases before it (see `redeployed`). Each stage lasts a number of minutes that the
 * parts placed on the board can cut; the first stage ends by itself, the rest wait for a hand or for a part that responds.
 *
 * Placeholder numbers until the balance bullet.
 */
import { contained } from './access';
import { CLOCK, minuteOfDay } from './clock';
import { strategyOf } from './deploy';
import { isDown, launching, spike } from './effect';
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
  /** The share each reliability change shipped takes off the chance that a defect fires: the rate keeps `1 - perReliability` of itself for each. */
  perReliability: 0.05,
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

/**
 * How busy each hour of the day is, as a share of the day's average (0 is midnight). Traffic is
 * lowest at 03:00 and highest at midday. A defect that fires, and a part that fires one on purpose,
 * reaches the users of the hour it opens in; see `trafficNow`.
 */
export const HOURLY: readonly number[] = [
  0.7, 0.55, 0.45, 0.4, 0.45, 0.55, 0.75, 0.95, 1.15, 1.3, 1.4, 1.45, 1.45, 1.4, 1.35, 1.3, 1.25, 1.2, 1.2, 1.15, 1.05, 0.95, 0.85, 0.75,
];

/** `INCIDENT` and `WEIGHT` as one flat table of numbers, for the save revision. */
export const INCIDENT_TUNING: Readonly<Record<string, number>> = {
  ...INCIDENT,
  ...Object.fromEntries(QUALITY.map(field => [`weight.${field}`, WEIGHT[field]])),
  ...Object.fromEntries(HOURLY.map((share, hour) => [`hour.${hour}`, share])),
};

/** The hour of the day, 0 to 23, with the least traffic. */
export const QUIET_HOUR = HOURLY.indexOf(Math.min(...HOURLY));

/** The hour of the day minute `t` falls in. */
export function hourOf(t: number): number {
  return Math.floor(minuteOfDay(t) / (CLOCK.minutesPerDay / HOURLY.length));
}

/** True when traffic at minute `t` is under the day's average: the hours few users are watching. */
export function quiet(t: number): boolean {
  return HOURLY[hourOf(t)]! < 1;
}

/** The users now: the pinned count, or every segment's subscribers, times any spike in force. */
export function trafficOf(world: World): number {
  const { pinned, subscribers } = world.production;
  let users = pinned ?? 0;
  if (pinned === null) for (const count of subscribers.values()) users += count;
  const factor = spike(world);
  return factor === 1 ? users : Math.round(users * factor);
}

/** The users of the hour production is in now: `trafficOf`, scaled by that hour's share of the day. */
export function trafficNow(world: World): number {
  return Math.round(trafficOf(world) * HOURLY[hourOf(world.t)]!);
}

/** The chance, in [0, 1), that a latent defect fires on one day, with `reliable` reliability changes shipped. */
export function fireChance(users: number, features: number, defect: Pick<Defect, 'field' | 'size'>, reliable = 0): number {
  const rate =
    INCIDENT.perUserDay *
    users *
    WEIGHT[defect.field] *
    (1 - INCIDENT.perReliability) ** reliable *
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
  if ((world.outside.effects.size > 0 || launching(world)) && isDown(world, trafficOf(world))) return 1;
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

/**
 * A latent defect fires: it leaves production's latent set and opens an incident in its first
 * stage, at the traffic of the hour. `by` names a part that fired it on purpose; a defect that fires
 * on its own names none.
 */
export function open(world: World, defect: Defect, by = ''): void {
  const { production } = world;
  production.latent.delete(defectKey(defect.change, defect.field));
  const id = production.nextIncident++;
  production.incidents.set(id, { id, defect, crash: null, outside: null, agent: null, opened: world.t, stage: 0, since: world.t, responder: null, until: 0 });
  production.opened += 1;
  emit(world, 'incident', {
    op: 'opened',
    id,
    change: defect.change,
    field: defect.field,
    release: defect.release,
    size: defect.size,
    users: trafficNow(world),
    ...(by === '' ? {} : { by }),
  });
}

/** A release crashes the moment it goes live: it opens an incident in its first stage, and production is down from now. */
export function openCrash(world: World, release: number, size: number, strategy: number): void {
  const { production } = world;
  const id = production.nextIncident++;
  production.incidents.set(id, { id, defect: null, crash: { release, size, strategy }, outside: null, agent: null, opened: world.t, stage: 0, since: world.t, responder: null, until: 0 });
  production.opened += 1;
  emit(world, 'incident', { op: 'opened', id, release, size, crash: true, users: trafficNow(world), ...(strategy > 0 ? { strategy: strategyOf(strategy).name } : {}) });
}

/** An outside event lands: it opens an incident in its first stage. Returns its id. */
export function openOutside(world: World, kind: string): number {
  const { production } = world;
  const id = production.nextIncident++;
  production.incidents.set(id, { id, defect: null, crash: null, outside: kind, agent: null, opened: world.t, stage: 0, since: world.t, responder: null, until: 0 });
  production.opened += 1;
  emit(world, 'incident', { op: 'opened', id, outside: kind, users: trafficNow(world) });
  return id;
}

/**
 * A part's work on production causes an incident, which opens at that hour's traffic: in its first
 * stage, or, while a part that contains is placed, in the stage after mitigate, so production is
 * never down for it. `why` adds what the event says of the cause. Returns its id.
 */
export function openCaused(world: World, part: number, why: Readonly<Record<string, number | string | boolean>> = {}): number {
  const { production } = world;
  const id = production.nextIncident++;
  const safe = contained(world);
  production.incidents.set(id, {
    id,
    defect: null,
    crash: null,
    outside: null,
    agent: part,
    opened: world.t,
    stage: safe ? OUTAGE_ENDS : 0,
    since: world.t,
    responder: null,
    until: 0,
  });
  production.opened += 1;
  emit(world, 'incident', { op: 'opened', id, agent: part, users: trafficNow(world), ...(safe ? { contained: true } : {}), ...why });
  return id;
}

/** The share of the users that incidents agents caused keep from production now, in [0, 1]: the part of `outage` that agents are to blame for. */
export function agentOutage(world: World): number {
  for (const incident of world.production.incidents.values()) {
    if (incident.agent !== null && incident.stage < OUTAGE_ENDS) return strategyOf(undefined).share;
  }
  return 0;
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
        : incident.agent !== null
          ? { op: 'closed', id, agent: incident.agent, minutes: world.t - incident.opened }
          : { op: 'closed', id, outside: incident.outside!, minutes: world.t - incident.opened },
  );
}
