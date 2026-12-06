/**
 * Incidents. A release that goes live carries every hidden defect of its changes into production,
 * where each sits latent. Each new day the system deals every latent defect a chance to fire, with
 * the traffic and the feature count the day began with; a defect that went live today is first
 * dealt tomorrow. Whether a defect fires, and the minute it does, are draws keyed by the change,
 * the field and the day, so a smaller run's firings are always among a larger one's. A bug change that goes live
 * removes the oldest latent defect, and each reliability change that goes live lowers every defect's chance. A firing opens
 * an incident. Its first stage, detect, ends by itself: a part that cuts detect finds it sooner,
 * and with none it is found through churn, which takes the full stage. Every other stage waits for
 * the `respond` act or for a part that responds (see `response.ts`), so an incident nobody responds to
 * stays open. Every incident that opens, a crashed deploy's and an outside event's too, is counted in
 * the month it opened in, for `incidents by month`.
 */
import { byMonth, CLOCK, dayOf, minuteOfDay, monthOf } from '../clock';
import { draw, drawKey } from '../draw';
import { INCIDENT_TUNING, advance, cutter, fireChance, open, stageMinutes, trafficOf } from '../incident';
import { BUG, QUALITY, RELIABILITY, defective } from '../item';
import { STAGES, defectKey, type Defect } from '../production';
import type { System } from '../system';
import type { World } from '../world';

const FIRES = drawKey('incident.fires');
const MINUTE = drawKey('incident.minute');

interface Dealt {
  /** The day `due` was dealt for. */
  day: number;
  /** Today's firings in minute order. */
  due: { readonly minute: number; readonly defect: Defect }[];
  next: number;
  /** Incidents opened in each calendar month, by how many whole months had passed. */
  readonly months: number[];
}

function deal(world: World, day: number): Dealt['due'] {
  const users = trafficOf(world);
  const { features, latent, reliability } = world.production;
  const due: Dealt['due'] = [];
  for (const defect of latent.values()) {
    if (defect.day >= day) continue;
    const at = [defect.change, QUALITY.indexOf(defect.field), day] as const;
    if (draw(world.seed, FIRES, ...at) >= fireChance(users, features, defect, reliability)) continue;
    due.push({ minute: Math.floor(draw(world.seed, MINUTE, ...at) * CLOCK.minutesPerDay), defect });
  }
  // Array.prototype.sort is stable: firings in one minute keep the order the defects went live in.
  return due.sort((a, b) => a.minute - b.minute);
}

export const incidents: System<Dealt> = {
  name: 'incidents',
  tuning: INCIDENT_TUNING,
  init: () => ({ day: -1, due: [], next: 0, months: [] }),
  on(world, state, event) {
    const { production } = world;
    switch (event.kind) {
      case 'deploy': {
        if (event.data.op !== 'live') return;
        // The release is still in the world while its `live` event is handled.
        const release = world.items.get(event.data.id as number);
        if (release?.type !== 'release') return;
        const size = release.changes.length;
        for (const change of release.changes) {
          production.features += 1;
          // A bug change puts right the oldest defect still latent; a reliability change makes every defect less likely to fire.
          if (change.kind === BUG) {
            const oldest = production.latent.keys().next();
            if (!oldest.done) production.latent.delete(oldest.value);
          }
          if (change.kind === RELIABILITY) production.reliability += 1;
          for (const field of QUALITY) {
            if (!defective(change.quality, field)) continue;
            const defect: Defect = { change: change.id, field, release: release.id, size, day: dayOf(event.t), strategy: release.strategy ?? 0 };
            production.latent.set(defectKey(change.id, field), defect);
          }
        }
        return;
      }
      case 'sunset': {
        // The feature leaves the product: it no longer counts towards the load, and its hidden defects go with it.
        const change = event.data.feature as number;
        production.features = Math.max(0, production.features - 1);
        for (const field of QUALITY) production.latent.delete(defectKey(change, field));
        return;
      }
      case 'incident':
        if (event.data.op === 'opened') {
          const month = monthOf(event.t);
          state.months[month] = (state.months[month] ?? 0) + 1;
        }
        return;
      case 'subscribers':
        production.subscribers.set(event.data.segment as string, event.data.count as number);
    }
  },
  tick(world, state) {
    const day = dayOf(world.t);
    if (day !== state.day) {
      state.day = day;
      state.due = deal(world, day);
      state.next = 0;
    }
    const minute = minuteOfDay(world.t);
    while (state.next < state.due.length && state.due[state.next]!.minute <= minute) {
      const { defect } = state.due[state.next++]!;
      // A part that fires defects on purpose may have fired this one already today.
      if (world.production.latent.has(defectKey(defect.change, defect.field))) open(world, defect);
    }
    // Detecting only moves an incident to its next stage; none leaves the map here.
    for (const incident of world.production.incidents.values()) {
      if (incident.stage === 0 && world.t - incident.since >= stageMinutes(world, incident)) {
        advance(world, incident.id, cutter(world, STAGES[0]) ?? 'churn');
      }
    }
  },
  readings: (world, state) => [
    { key: 'users', value: trafficOf(world) },
    { key: 'latent defects', value: world.production.latent.size },
    { key: 'incidents', value: world.production.opened },
    { key: 'incidents open', value: world.production.incidents.size },
    { key: 'incidents closed', value: world.production.closed },
    { key: 'incidents by month', value: byMonth(world.t, state.months) },
  ],
};
