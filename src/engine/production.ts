/**
 * What runs for the users: the defects that escaped into it and the incidents they open. A change
 * that goes live carries each of its hidden defects into production, where it sits latent until it
 * fires. A firing opens an incident that runs through five stages in order. These are plain
 * records; `incident.ts` has the arithmetic and `systems/incidents.ts` runs them.
 */
import { QUALITY, type QualityField } from './item';

/** The stages of an incident, in order. */
export const STAGES = ['detect', 'diagnose', 'mitigate', 'fix', 'learn'] as const;
export type Stage = (typeof STAGES)[number];

/** A hidden defect in a change that went live. */
export interface Defect {
  readonly change: number;
  readonly field: QualityField;
  /** The release that carried it, and how many changes were in that release. */
  readonly release: number;
  readonly size: number;
  /** The day it went live. It is first dealt a chance to fire the day after. */
  readonly day: number;
  /** How the release that carried it reached the users, an index into `STRATEGIES`. */
  readonly strategy: number;
}

/** A release that failed the moment it went live: no defect of its own, only the release that crashed and how many changes it held. */
export interface Crash {
  readonly release: number;
  readonly size: number;
  /** How the release reached the users, an index into `STRATEGIES`. */
  readonly strategy: number;
}

export interface Incident {
  readonly id: number;
  /** The defect that fired; null for an incident an outside event or a crashed deploy opened. */
  readonly defect: Defect | null;
  /** The release that crashed on going live; null for any other incident. */
  readonly crash: Crash | null;
  /** The kind of outside event that opened it; null for a defect that fired or a deploy that crashed. */
  readonly outside: string | null;
  /** The part whose work caused it; null for any incident nobody's work caused. */
  readonly agent: number | null;
  /** The minute it opened. */
  readonly opened: number;
  /** An index into `STAGES`: the stage it is in now. */
  stage: number;
  /** The minute that stage began. */
  since: number;
  /** The part working the current stage, when one is; null while it waits for a hand. */
  responder: number | null;
  /** The minute that part finishes the stage; meaningful only while `responder` is set. */
  until: number;
}

/** A launch the player made: for these minutes traffic is multiplied. */
export interface Launch {
  /** The minute it began, and the minute it ends. */
  readonly from: number;
  readonly until: number;
  /** What traffic is multiplied by while it lasts. */
  readonly traffic: number;
}

export interface Production {
  /** Users pinned by the `traffic` input, for headless runs; null while traffic follows the subscribers. */
  pinned: number | null;
  /** An outage the `outage` input scripted, for headless runs: production is down from minute `from` until minute `until`. */
  scripted: { readonly from: number; readonly until: number } | null;
  /** The launch in force or last made, or null before the first; see `launching` in `effect.ts`. */
  launch: Launch | null;
  /** Subscribers by segment, as the `subscribers` events announced them. */
  readonly subscribers: Map<string, number>;
  /** Changes shipped so far. */
  features: number;
  /** Reliability changes shipped so far: each lowers the chance that a latent defect fires (see `fireChance`). */
  reliability: number;
  /** Defects that have not fired, by `defectKey`, oldest first. */
  readonly latent: Map<number, Defect>;
  /** Incidents that have not closed, by id. */
  readonly incidents: Map<number, Incident>;
  nextIncident: number;
  opened: number;
  closed: number;
}

export function newProduction(): Production {
  return {
    pinned: null,
    scripted: null,
    launch: null,
    subscribers: new Map(),
    features: 0,
    reliability: 0,
    latent: new Map(),
    incidents: new Map(),
    nextIncident: 1,
    opened: 0,
    closed: 0,
  };
}

/** One number for a change's defect in a field. */
export function defectKey(change: number, field: QualityField): number {
  return change * QUALITY.length + QUALITY.indexOf(field);
}
