/**
 * The deploys a player sees: the last few releases that went live, newest first, and how each went.
 * A release shows as live the moment it goes live. It shows as failed only once its incident is
 * found, which is when nobody could know sooner: at once with a part that cuts detect, after the
 * detect stage without one. Pure: announcements in, a list and its words out. It names no part kind.
 */
import type { NewsReading } from '../engine/readings';
import { clockTime, text } from './format';

/** Placeholders until the balance bullet: how many of the last releases stay on screen, and how many are remembered so a failure found late can still be marked. */
export const DEPLOYS = { lines: 3, keep: 100 } as const;

export interface Deploy {
  readonly release: number;
  readonly changes: number;
  readonly day: number;
  readonly minute: number;
  /** The incident that found the release failed; 0 while it is not known to have failed. */
  readonly incident: number;
  readonly closed: boolean;
}

/** The list after `news` is told: a release going live joins the front, a failure found marks its release, a close marks its incident. Only the last `DEPLOYS.keep` releases are remembered. */
export function deploysAfter(list: readonly Deploy[], news: readonly NewsReading[]): readonly Deploy[] {
  let out = list;
  for (const item of news) {
    switch (item.what) {
      case 'live':
        out = [{ release: item.release, changes: item.changes, day: item.day, minute: item.minute, incident: 0, closed: false }, ...out].slice(0, DEPLOYS.keep);
        break;
      case 'found':
        if (item.release > 0) out = out.map(d => (d.release === item.release ? { ...d, incident: item.incident } : d));
        break;
      case 'closed':
        out = out.map(d => (d.incident === item.incident ? { ...d, closed: true } : d));
    }
  }
  return out;
}

/**
 * What is on screen: the last `DEPLOYS.lines` releases, and a failed release for as long as its
 * incident is open, however many releases went live since. A crash is found a long way after it
 * happens when no part cuts detect, so the last few alone would hide it by then.
 */
export function visibleDeploys(list: readonly Deploy[]): Deploy[] {
  return list.filter((d, i) => i < DEPLOYS.lines || (d.incident > 0 && !d.closed));
}

export interface DeployNote {
  readonly title: string;
  readonly outcome: 'live' | 'failed';
  /** The outcome in words: `Live`, `Failed, incident 3`, `Failed, incident 3, closed`. */
  readonly detail: string;
  readonly when: string;
}

export function describeDeploy(deploy: Deploy): DeployNote {
  const failed = deploy.incident > 0;
  const closed = deploy.closed ? ', closed' : '';
  return {
    title: `Release ${deploy.release}, ${text(deploy.changes)} ${deploy.changes === 1 ? 'change' : 'changes'}`,
    outcome: failed ? 'failed' : 'live',
    detail: failed ? `Failed, incident ${deploy.incident}${closed}` : 'Live',
    when: `Day ${text(deploy.day)} ${clockTime(deploy.minute)}`,
  };
}
