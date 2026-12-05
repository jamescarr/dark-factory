import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { LAYOUTS } from '../../src/engine/layouts';
import { incidentReadings, newsReadings, productionReadings, readings, type IncidentReading } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';

function started(name: string, extra: Parameters<Run['submit']>[0][] = []): Run {
  const run = new Run(RULES, 1);
  for (const command of [...LAYOUTS.find(l => l.name === name)!.inputs, ...extra]) expect(run.submit(command)).toBe(true);
  return run;
}

const find = (run: Run, id: number): IncidentReading | undefined => incidentReadings(run.world).find(i => i.id === id);

/** The incident an outside event opened. A deploy that crashed can open incidents before it, so its id is not fixed. */
const landed = (run: Run): IncidentReading | undefined => incidentReadings(run.world).find(i => i.event !== '');

/** Steps until `done` holds, for at most `days` days. */
function until(run: Run, days: number, done: () => boolean): void {
  for (let i = 0; i < days * CLOCK.minutesPerDay && !done(); i++) run.step();
  expect(done()).toBe(true);
}

const KEYS = ['age', 'by', 'changes', 'event', 'id', 'inForce', 'left', 'minutes', 'part', 'release', 'stage', 'who'];

describe('production and incidents as readings', () => {
  test('an empty board has no production, no incident and nothing announced', () => {
    const run = new Run(RULES, 1);
    expect(productionReadings(run.world)).toEqual([]);
    expect(incidentReadings(run.world)).toEqual([]);
    expect(newsReadings(run.world, 0)).toEqual([]);
  });

  test('an outside event opens an incident that churn finds; the player responds by hand and it closes', () => {
    const run = started('live');
    until(run, 30, () => landed(run) !== undefined);
    const { id } = landed(run)!;
    const opened = find(run, id)!;
    expect(Object.keys(opened).sort()).toEqual(KEYS);
    expect(opened).toMatchObject({ stage: 'detect', event: 'bad dependency', inForce: true, release: 0, changes: 0, who: 'churn', by: '', part: 0 });
    expect(opened.left).toBeGreaterThan(0);
    expect(opened.minutes).toBe(2880);

    const seen: string[] = [];
    const states = new Set<string>();
    while (find(run, id)) {
      const now = find(run, id)!;
      if (seen.at(-1) !== now.stage) seen.push(now.stage);
      states.add(now.who);
      if (now.who === 'nobody') {
        expect(run.submit({ type: 'act', act: 'respond', args: { incident: id } })).toBe(true);
        // Issued and not yet in hand: the player has it, with no clock on it yet.
        expect(find(run, id)).toMatchObject({ who: 'queued', left: null });
      }
      run.step();
      expect(run.world.t).toBeLessThan(60 * CLOCK.minutesPerDay);
    }
    expect(seen).toEqual(['detect', 'diagnose', 'mitigate', 'fix', 'learn']);
    expect(states).toEqual(new Set(['churn', 'nobody', 'hand']));

    const news = newsReadings(run.world, 0).filter(n => n.incident === id);
    expect(news.map(n => [n.what, n.by])).toEqual([['landed', ''], ['found', 'churn'], ['closed', 'hand']]);
    expect(run.world.hand.issued).toBe(4);
  });

  test('a wired responder takes the same incident from found to closed with no act', () => {
    const run = started('live-responder');
    until(run, 30, () => landed(run) !== undefined);
    const { id } = landed(run)!;
    expect(find(run, id)).toMatchObject({ event: 'bad dependency', who: 'detector', by: 'monitoring' });
    const who = new Set<string>();
    while (find(run, id)) {
      const now = find(run, id)!;
      who.add(now.who);
      if (now.who === 'part') {
        expect(now.by).toBe('responder');
        expect(run.world.stations.get(now.part)?.row.kind).toBe('responder');
        expect(now.left).toBeGreaterThanOrEqual(0);
      }
      run.step();
    }
    expect(who.has('part')).toBe(true);
    expect(who.has('hand')).toBe(false);
    expect(run.world.hand.issued).toBe(0);
    expect(newsReadings(run.world, 0).filter(n => n.incident === id).map(n => [n.what, n.by])).toEqual([['landed', ''], ['found', 'monitoring'], ['closed', 'responder']]);
  });

  test('an incident names no release until diagnosed, and production reads down exactly while it is unmitigated', () => {
    const run = started('live', [{ type: 'deck', dealt: false }, { type: 'traffic', users: 10000 }]);
    until(run, 30, () => find(run, 1) !== undefined);
    expect(find(run, 1)).toMatchObject({ event: '', inForce: false });
    // A defect that fired and a deploy that crashed are both known by the release that carried them.
    until(run, 30, () => [...run.world.production.incidents.values()].some(i => i.defect !== null));

    const unmitigated = ['detect', 'diagnose', 'mitigate'];
    for (let i = 0; i < 20 * CLOCK.minutesPerDay; i++) {
      run.step();
      if (i % 30 !== 0) continue;
      const open = incidentReadings(run.world);
      expect(productionReadings(run.world)[0]).toEqual({ key: 'production', value: open.some(o => unmitigated.includes(o.stage)) ? 'down' : 'up' });
      for (const o of open) {
        const incident = run.world.production.incidents.get(o.id)!;
        const carried = incident.defect ?? incident.crash!;
        const known = !['detect', 'diagnose'].includes(o.stage);
        expect([o.release, o.changes]).toEqual(known ? [carried.release, carried.size] : [0, 0]);
      }
      for (const o of open) if (o.who === 'nobody') run.submit({ type: 'act', act: 'respond', args: { incident: o.id } });
    }
    expect(run.world.production.closed).toBeGreaterThan(0);
  });

  test('what is live and the announcements of releases agree with the deploy readings', () => {
    const run = started('live', [{ type: 'deck', dealt: false }]);
    for (let i = 0; i < 10 * CLOCK.minutesPerDay; i++) run.step();
    const all = readings(run.world);
    const get = (key: string) => all.find(r => r.key === key)!.value;
    expect(productionReadings(run.world).find(r => r.key === 'changes live')!.value).toBe(get('changes deployed'));
    const live = newsReadings(run.world, 0).filter(n => n.what === 'live');
    expect(live.length).toBe(get('deploys') as number);
    expect(live.reduce((sum, n) => sum + n.changes, 0)).toBe(get('changes deployed') as number);
    expect(live.length).toBeGreaterThan(0);
  });

  test('news read in windows joins up to the whole', () => {
    const run = started('live-responder');
    for (let i = 0; i < 30 * CLOCK.minutesPerDay; i++) run.step();
    const whole = newsReadings(run.world, 0);
    expect(whole.some(n => n.what === 'closed')).toBe(true);
    const cut = 21 * CLOCK.minutesPerDay;
    const early = whole.filter(n => n.day * CLOCK.minutesPerDay + n.minute < cut);
    expect([...early, ...newsReadings(run.world, cut)]).toEqual(whole);
    expect(newsReadings(run.world, run.world.t + 1)).toEqual([]);
  });
});
