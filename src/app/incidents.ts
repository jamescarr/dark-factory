/**
 * The words of production and its incidents: what is live, what is known of an open incident, who
 * has its stage, and what is announced as it happens. Pure: readings in, strings out. It names no
 * part kind; a part is called by the name the engine gives its row or by its number on the board.
 */
import { STAGES } from '../engine/production';
import type { IncidentReading, NewsReading, Reading } from '../engine/readings';
import { clockTime, elapsed, sentence, text } from './format';
import { refused } from './queue';

/** The act that works an incident's stage. */
export const RESPOND = 'respond';

/** Placeholder until the balance bullet: how many announcements stay on screen. */
export const NEWS = { lines: 4 } as const;

export type StageState = 'done' | 'current' | 'to come';

export interface IncidentNote {
  readonly title: string;
  /** What is known of the cause: the outside event, the release, or nothing yet. */
  readonly known: string;
  /** The five stages in order, each marked. */
  readonly stages: readonly { readonly name: string; readonly state: StageState }[];
  readonly who: string;
  /** `working` when a part or the player is on the stage; `waiting` when it waits for someone. */
  readonly tone: 'working' | 'waiting';
  readonly age: string;
  /** What the Respond button says it would do now, or that it cannot. */
  readonly respond: string;
  readonly canRespond: boolean;
}

/** The time left on a stage someone works, and the time an act takes, stay in minutes; how long an incident has lasted, and the time until it is found, are `elapsed`. */
function minutes(value: number): string {
  return `${text(value)} min`;
}

/** `why` is the engine's reason the Respond act is refused for this incident now, or null when it would be taken. */
export function describeIncident(incident: IncidentReading, nameOf: (part: number) => string, why: string | null = null): IncidentNote {
  const known =
    incident.event !== ''
      ? incident.inForce
        ? `${sentence(incident.event)}, in force`
        : `${sentence(incident.event)} has ended; the incident is still open`
      : incident.release > 0
        ? `Release ${incident.release}, ${incident.changes} ${incident.changes === 1 ? 'change' : 'changes'}`
        : 'Cause not known';
  const left = incident.left === null ? '' : minutes(incident.left);
  const found = incident.left === null ? '' : elapsed(incident.left);
  let who: string;
  switch (incident.who) {
    case 'churn':
      who = `Churn finds it in ${found}`;
      break;
    case 'detector':
      who = `${sentence(incident.by)} finds it in ${found}`;
      break;
    case 'part':
      who = `${nameOf(incident.part)}, ${left} left`;
      break;
    case 'hand':
      who = `You, ${left} left`;
      break;
    case 'queued':
      who = 'You, queued';
      break;
    case 'nobody':
      who = 'Waiting for you';
  }
  const canRespond = why === null;
  const at = STAGES.indexOf(incident.stage as (typeof STAGES)[number]);
  return {
    title: `Incident ${incident.id}`,
    known,
    stages: STAGES.map((name, i) => ({ name: sentence(name), state: i < at ? 'done' : i === at ? 'current' : 'to come' })),
    who,
    tone: incident.who === 'detector' || incident.who === 'part' || incident.who === 'hand' ? 'working' : 'waiting',
    age: `Open ${elapsed(incident.age)}`,
    respond: canRespond ? `${sentence(RESPOND)}: incident ${incident.id}, ${incident.stage}, ${minutes(incident.minutes)}` : refused(RESPOND, why),
    canRespond,
  };
}

export interface NewsNote {
  readonly when: string;
  readonly text: string;
}

/**
 * One announcement, or null for news that is not announced as a line: a release going live is shown
 * in the list of deploys, and an incident a defect or a crashed deploy opened is not known to anyone
 * until it is found. A model version or a competitor is told on the news line, not here.
 */
export function describeNews(news: NewsReading, nameOf: (part: number) => string): NewsNote | null {
  const when = `Day ${text(news.day)} ${clockTime(news.minute)}`;
  switch (news.what) {
    case 'landed':
      return { when, text: `Outside event: ${news.event}. Incident ${news.incident} is open.` };
    case 'found': {
      const by = news.by === 'churn' ? 'through churn' : `by ${news.by}`;
      const failed = news.release > 0 ? `Release ${news.release} failed. ` : '';
      return { when, text: `${failed}Incident ${news.incident} found ${by}.` };
    }
    case 'closed':
      return { when, text: `Incident ${news.incident} closed by ${news.by === 'hand' ? 'you' : news.by} after ${elapsed(news.minutes)}.` };
    case 'unlocked':
      return { when, text: `${sentence(news.milestone)} reached. On the shelf: ${news.parts.join(', ')}.` };
    case 'dropped':
      return { when, text: `${sentence(news.item)} ${text(news.thing)} was taken off the board by ${nameOf(news.part)}.` };
    case 'opened':
    case 'live':
    case 'model':
    case 'competitor':
      return null;
  }
}

export interface LiveNote {
  /** `Production up`, `Production down`, or empty when nothing is placed to serve users. */
  readonly state: string;
  readonly down: boolean;
  /** What is live, as readings the readout writes. */
  readonly facts: readonly Reading[];
}

/** The name a reading of what is live goes by on screen: each change that went live is a feature. */
const LIVE_NAMES: Readonly<Record<string, string>> = { 'changes live': 'features live' };

/** What production is doing now, and how many features it carries. */
export function describeLive(production: readonly Reading[]): LiveNote {
  const state = production.find(r => r.key === 'production')?.value;
  if (typeof state !== 'string') return { state: '', down: false, facts: [] };
  const facts = production.filter(r => r.key !== 'production').map(r => ({ key: LIVE_NAMES[r.key] ?? r.key, value: r.value }));
  return { state: `Production ${state}`, down: state === 'down', facts };
}
