import { describe, expect, test } from 'bun:test';
import { RATE } from '../../src/engine/chaos';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { HOURLY, QUIET_HOUR, hourOf, quiet } from '../../src/engine/incident';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { readings } from '../../src/engine/readings';
import { restore, Run } from '../../src/engine/run';

const DAY = CLOCK.minutesPerDay;
const QUIET_MINUTE = QUIET_HOUR * 60;

const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));

function started(name: string, seed = 1): Run {
  const run = new Run(RULES, seed);
  for (const c of layout(name).inputs) expect(run.submit(c)).toBe(true);
  return run;
}

function ran(name: string, days: number, seed = 1): Run {
  const run = started(name, seed);
  while (run.world.t < days * DAY) run.step();
  return run;
}

describe('the chaos row', () => {
  const spec = { kind: 'x', role: 'controller', provokes: true, settings: [RATE] } as const;
  const ok = (row: Parameters<typeof partRow>[0]) => () => checkRow(partRow(row));

  test('provokes with a rate setting and no ports', () => {
    expect(ok(spec)).not.toThrow();
    expect(ok({ ...spec, settings: [] })).toThrow('has a rate setting');
    expect(ok({ ...spec, settings: [{ ...RATE, max: 2 }] })).toThrow('has a rate setting');
    expect(ok({ ...spec, ports: [{ name: 'out', dir: 'out', carries: 'signal' }] })).toThrow('has no ports');
  });

  test('is a controller on the shelf after a hundred subscribers, with a rate from 0.05 to 1', () => {
    const row = RULES.parts.get('chaos')!;
    expect(row.role).toBe('controller');
    expect(row.unlock).toBe('hundred subscribers');
    expect(row.settings.map(s => [s.name, s.min, s.max])).toEqual([['rate', 0.05, 1]]);
  });
});

describe('the hours of the day', () => {
  test('traffic is lowest at the quiet hour and highest by day', () => {
    expect(HOURLY).toHaveLength(24);
    expect(HOURLY[QUIET_HOUR]).toBe(Math.min(...HOURLY));
    expect(HOURLY.reduce((a, b) => a + b, 0) / 24).toBeCloseTo(1, 2);
    expect(quiet(QUIET_MINUTE)).toBe(true);
    expect(quiet(12 * 60)).toBe(false);
    expect(hourOf(3 * DAY + 12 * 60 + 59)).toBe(12);
  });
});

describe('the live-chaos layout', () => {
  test('fires defects, leaves fewer latent defects than live-responder, and replays', () => {
    const chaos = ran('live-chaos', 180);
    const base = ran('live-responder', 180);
    expect(read(base)['fired by chaos']).toBe(0);
    expect(read(chaos)['fired by chaos']).toBeGreaterThan(0);
    expect(read(chaos)['latent defects'] as number).toBeLessThan(read(base)['latent defects'] as number);
    const again = restore(RULES, JSON.parse(JSON.stringify(chaos.save())));
    expect(again!.digest).toBe(chaos.digest);
  });

  test('every incident chaos opens opens at the quiet hour, at that hour`s traffic, and no defect opens twice', () => {
    const run = ran('live-chaos', 120);
    const opened = run.world.log.events.filter(e => e.kind === 'incident' && e.data.op === 'opened' && e.data.field !== undefined);
    const chaos = opened.filter(e => e.data.by === 'chaos');
    expect(chaos.length).toBeGreaterThan(0);
    expect(chaos).toHaveLength(read(run)['fired by chaos'] as number);
    for (const e of chaos) expect(e.t % DAY).toBe(QUIET_MINUTE);
    const keys = opened.map(e => `${e.data.change}/${e.data.field}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('chaos reaches the users of the hour: fewer than the day`s, and a pinned crowd is scaled by the hour`s share', () => {
    const run = started('live-chaos');
    expect(run.submit({ type: 'traffic', users: 1000 })).toBe(true);
    while (run.world.t < 60 * DAY) run.step();
    const chaos = run.world.log.events.filter(e => e.kind === 'incident' && e.data.op === 'opened' && e.data.by === 'chaos');
    expect(chaos.length).toBeGreaterThan(0);
    for (const e of chaos) expect(e.data.users).toBe(Math.round(1000 * HOURLY[QUIET_HOUR]!));
  });

  test('fires with no users at all, which no defect does on its own', () => {
    const run = started('live-chaos');
    expect(run.submit({ type: 'traffic', users: 0 })).toBe(true);
    while (run.world.t < 90 * DAY) run.step();
    expect(read(run)['fired by chaos']).toBeGreaterThan(0);
    const bare = started('live-responder');
    expect(bare.submit({ type: 'traffic', users: 0 })).toBe(true);
    while (bare.world.t < 90 * DAY) bare.step();
    const fired = bare.world.log.events.filter(e => e.kind === 'incident' && e.data.op === 'opened' && e.data.field !== undefined);
    expect(fired).toHaveLength(0);
  });

  test('at a rate of 1 no defect from an earlier day is left latent once the quiet hour has passed', () => {
    const run = started('live-chaos');
    expect(run.submit({ type: 'set', id: 9, setting: 'rate', value: 1 })).toBe(true);
    for (let day = 1; day <= 60; day++) {
      while (run.world.t < day * DAY + QUIET_MINUTE + 1) run.step();
      for (const defect of run.world.production.latent.values()) expect(defect.day).toBeGreaterThanOrEqual(day);
    }
    expect(read(run)['fired by chaos']).toBeGreaterThan(0);
  });

  test('its outage minutes fall in the quiet hours more than those of the incidents that fire on their own', () => {
    for (const seed of [1, 2, 3]) {
      const run = ran('live-chaos', 180, seed);
      const opened = new Map<number, { t: number; chaos: boolean }>();
      const minutes = { chaos: [0, 0], own: [0, 0] };
      for (const e of run.world.log.events) {
        if (e.kind !== 'incident') continue;
        if (e.data.op === 'opened') opened.set(e.data.id as number, { t: e.t, chaos: e.data.by === 'chaos' });
        // Production is down from the minute an incident opens until its mitigate stage ends.
        if (e.data.op === 'stage' && e.data.stage === 'mitigate') {
          const from = opened.get(e.data.id as number)!;
          const tally = from.chaos ? minutes.chaos : minutes.own;
          for (let t = from.t; t < e.t; t++) tally[quiet(t) ? 0 : 1]! += 1;
        }
      }
      const share = (m: number[]) => m[0]! / (m[0]! + m[1]!);
      expect(minutes.chaos[0]! + minutes.chaos[1]!).toBeGreaterThan(0);
      expect(share(minutes.chaos)).toBeGreaterThan(0.6);
      expect(share(minutes.chaos)).toBeGreaterThan(share(minutes.own));
    }
  });
});
