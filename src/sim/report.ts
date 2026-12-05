/** Plain-text shift reports and scorecards, for the CLI and for tests to read. */
import { GATES, describeConfig } from './model';
import { median, type Score } from './score';
import type { ShiftStats, WaitReason } from './sim';

export function minutes(m: number): string {
  if (!Number.isFinite(m)) return 'never';
  const h = Math.floor(m / 60);
  const r = Math.round(m % 60);
  return h > 0 ? `${h}h ${String(r).padStart(2, '0')}m` : `${r}m`;
}

/** Wall-clock time of a shift minute: the shift starts at 09:00. */
export function clock(shiftMinute: number): string {
  const total = 9 * 60 + shiftMinute;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function delta(now: number, before: number | undefined, fmt: (n: number) => string = n => String(Math.round(n * 10) / 10)): string {
  if (before === undefined || !Number.isFinite(now) || !Number.isFinite(before) || now === before) return '';
  return now > before ? `  (+${fmt(now - before)})` : `  (-${fmt(before - now)})`;
}

export function topWaits(s: ShiftStats, n = 3): [WaitReason, number][] {
  return (Object.entries(s.wait) as [WaitReason, number][])
    .filter(([, m]) => m > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n);
}

export function shiftLeadTime(s: ShiftStats): number {
  return median(s.leadTimes.slice().sort((a, b) => a - b));
}

/** The shift report: the day's scorecard and a diff against the previous one. */
export function formatShift(s: ShiftStats, prev?: ShiftStats): string {
  const lead = shiftLeadTime(s);
  const prevLead = prev ? shiftLeadTime(prev) : undefined;
  const rows: [string, string][] = [
    ['merged', `${s.merged}${delta(s.merged, prev?.merged)}`],
    ['blocked now', `${s.blockedEnd}${delta(s.blockedEnd, prev?.blockedEnd)}  (${s.newlyBlocked} new, ${s.dropped} dropped)`],
    ['median lead time', `${s.leadTimes.length ? minutes(lead) : '-'}${delta(lead, prevLead, minutes)}`],
    ['main red', minutes(s.redMinutes)],
    ['tokens spent', `$${Math.round(s.tokens)} of $${Math.round(s.budget)}${s.budgetStopAt >= 0 ? `  budget stop at ${minutes(s.budgetStopAt)}` : ''}`],
    ['attention', `${round1(s.attentionSpent)} of ${round1(s.attentionCap)}`],
    ['interventions', `${s.unblocks + s.incidentsHandled}  (${s.unblocks} unblocked, ${s.incidentsHandled} incidents handled)`],
    ['incidents', `${s.incidents}${delta(s.incidents, prev?.incidents)}`],
    ['users', `+${round1(s.usersGained)} / -${round1(s.usersLost)}  -> ${Math.round(s.usersEnd)}`],
    ['backlog / in flight', `${s.backlogEnd} / ${s.inFlightEnd}`],
    ['top waits', topWaits(s).map(([r, m]) => `${r} ${minutes(m)}`).join(' | ') || '-'],
    ['catches', GATES.map(g => `${g} ${s.catches[g]}`).join(' | ')],
    ['truth (hidden)', `${s.escapes} escaped, satisfaction ${s.merged ? (s.satisfactionSum / s.merged).toFixed(2) : '-'}`],
  ];
  const width = Math.max(...rows.map(([k]) => k.length));
  return [`SHIFT ${s.shift + 1}`, ...rows.map(([k, v]) => `  ${k.padEnd(width)}  ${v}`)].join('\n');
}

export function formatScore(s: Score): string {
  const d = s.dora;
  return [
    `${describeConfig(s.config)}`,
    `  merged ${s.merged}/${s.demanded} in ${s.shifts} shifts, ${s.scored ? 'scores' : 'does not score'} (satisfaction ${s.satisfaction.toFixed(3)})`,
    `  tokens/merge $${round1(s.tokensPerMerge)} | lead time ${minutes(s.leadTime)} | attention/merge ${s.attentionPerMerge.toFixed(2)}`,
    `  DORA: lead ${minutes(d.leadTime)}, ${round1(d.deploysPerShift)} deploys/shift, recovery ${minutes(d.recoveryMinutes)}, change fail ${pct(d.changeFailRate)}, rework ${pct(d.reworkRate)}`,
  ].join('\n');
}

function round1(n: number): string {
  return Number.isFinite(n) ? String(Math.round(n * 10) / 10) : 'inf';
}

function pct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}
