import { describe, expect, test } from 'bun:test';
import { ACCESS } from '../../src/engine/access';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { STAGES } from '../../src/engine/production';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { readings } from '../../src/engine/readings';
import { restore, Run } from '../../src/engine/run';

const DAY = CLOCK.minutesPerDay;

const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));

/** `live-responder` with its responder (part 8) at `access`, and the same reserve whatever the access. */
function ran(name: string, days: number, seed = 1, access?: number): Run {
  const run = new Run(RULES, seed);
  for (const c of layout(name).inputs) expect(run.submit(c)).toBe(true);
  if (access !== undefined) {
    // A setting already at its value is refused, and none is where the responder starts.
    if (access > 0) expect(run.submit({ type: 'set', id: 8, setting: 'production access', value: access })).toBe(true);
    expect(run.submit({ type: 'fund', tank: 'reserve', amount: 4000 })).toBe(true);
  }
  while (run.world.t < days * DAY) run.step();
  return run;
}

const incidents = (run: Run, op: string) => run.world.log.events.filter(e => e.kind === 'incident' && e.data.op === op);
const caused = (run: Run) => incidents(run, 'opened').filter(e => e.data.agent !== undefined);

describe('the rows', () => {
  const responder = { kind: 'x', role: 'controller', responds: true, capacity: 1, cost: 1, ports: [{ name: 'alert', dir: 'in', carries: 'signal', queue: 1 }], settings: [ACCESS] } as const;
  const ok = (row: Parameters<typeof partRow>[0]) => () => checkRow(partRow(row));

  test('only a part that responds has a production access setting, on the grid the setting names', () => {
    expect(ok(responder)).not.toThrow();
    expect(ok({ ...responder, responds: false })).toThrow('only a part that responds');
    expect(ok({ ...responder, settings: [{ ...ACCESS, max: 3 }] })).toThrow('production access runs from');
    expect(ok({ ...responder, settings: [{ ...ACCESS, options: ['none', 'read'] }] })).toThrow('production access picks one of');
  });

  test('a part that contains is a controller with no ports', () => {
    expect(ok({ kind: 'x', role: 'controller', contains: true })).not.toThrow();
    expect(ok({ kind: 'x', role: 'gate', contains: true })).toThrow('no ports');
    expect(ok({ kind: 'x', role: 'controller', contains: true, ports: [{ name: 'out', dir: 'out', carries: 'signal' }] })).toThrow('no ports');
  });

  test('the responder takes none, read or write, starting at none; the sandbox has a rent and unlocks with a hundred subscribers', () => {
    const responderRow = RULES.parts.get('responder')!;
    const access = responderRow.settings.find(s => s.name === 'production access')!;
    expect([access.options, access.value]).toEqual([['none', 'read', 'write'], 0]);
    const sandbox = RULES.parts.get('sandbox')!;
    expect([sandbox.role, sandbox.contains, sandbox.unlock]).toEqual(['controller', true, 'hundred subscribers']);
    expect(sandbox.rent).toBeGreaterThan(0);
  });
});

describe('production access', () => {
  test('more access restores faster, and only write causes incidents', () => {
    const none = ran('live-responder', 180, 1, 0);
    const readOnly = ran('live-responder', 180, 1, 1);
    const write = ran('live-responder', 180, 1, 2);
    const toRestore = (run: Run) => read(run)['time to restore'] as number;
    expect(toRestore(readOnly)).toBeLessThan(toRestore(none));
    expect(toRestore(write)).toBeLessThan(toRestore(readOnly));
    expect(read(none)['incidents caused by agents']).toBe(0);
    expect(read(readOnly)['incidents caused by agents']).toBe(0);
    expect(read(write)['incidents caused by agents']).toBeGreaterThan(0);
    expect(caused(none)).toHaveLength(0);
    expect(caused(write)).toHaveLength(read(write)['incidents caused by agents'] as number);
  });

  test('access cuts diagnose and mitigate and leaves the other stages as they were', () => {
    const minutes = (run: Run, stage: string) => {
      const taken = incidents(run, 'response').filter(e => STAGES[e.data.stage as number] === stage).map(e => e.data.minutes as number);
      return taken.reduce((a, b) => a + b, 0) / taken.length;
    };
    const none = ran('live-responder', 120, 1, 0);
    const readOnly = ran('live-responder', 120, 1, 1);
    for (const stage of ['diagnose', 'mitigate']) expect(minutes(readOnly, stage)).toBeLessThan(minutes(none, stage));
    for (const stage of ['fix', 'learn']) expect(minutes(readOnly, stage)).toBe(minutes(none, stage));
  });

  test('an incident an agent caused opens in the first stage, takes production down until mitigated, and is counted apart', () => {
    const run = ran('live-responder-write', 180);
    const [first] = caused(run);
    expect(first).toBeDefined();
    expect(first!.data.agent).toBe(8);
    expect(first!.data.contained).toBeUndefined();
    expect(read(run)['outage minutes from agents']).toBeGreaterThan(0);
    expect(read(run)['outage minutes from agents'] as number).toBeLessThanOrEqual(read(run)['outage minutes'] as number);
    expect(read(run)['incidents']).toBeGreaterThan(read(ran('live-responder', 180))['incidents'] as number);
  });

  test('the same seed always causes the same incidents', () => {
    const a = ran('live-responder-write', 90);
    const b = ran('live-responder-write', 90);
    expect(caused(a).map(e => [e.t, e.data.id])).toEqual(caused(b).map(e => [e.t, e.data.id]));
    const again = restore(RULES, JSON.parse(JSON.stringify(a.save())));
    expect(again!.digest).toBe(a.digest);
  });
});

describe('the sandbox', () => {
  test('keeps the speed of write access and removes the outage minutes of what agents cause', () => {
    const write = ran('live-responder-write', 180);
    const boxed = ran('live-responder-sandboxed', 180);
    expect(read(write)['outage minutes from agents']).toBeGreaterThan(0);
    expect(read(boxed)['incidents caused by agents']).toBeGreaterThan(0);
    expect(read(boxed)['outage minutes from agents']).toBe(0);
    expect(read(boxed)['outage minutes'] as number).toBeLessThan(read(write)['outage minutes'] as number);
    expect(read(boxed)['reputation'] as number).toBeGreaterThanOrEqual(read(write)['reputation'] as number);
    expect(read(boxed)['time to restore'] as number).toBeLessThanOrEqual(read(write)['time to restore'] as number);
  });

  test('every incident agents caused opens already mitigated, in the stage after mitigate', () => {
    const run = ran('live-responder-sandboxed', 180);
    const opened = caused(run);
    expect(opened.length).toBeGreaterThan(0);
    for (const e of opened) expect(e.data.contained).toBe(true);
    const stages = incidents(run, 'stage').filter(e => opened.some(o => o.data.id === e.data.id));
    expect(stages.length).toBeGreaterThan(0);
    for (const e of stages) expect(['fix', 'learn']).toContain(e.data.stage as string);
  });

  test('a sandbox that is not placed contains nothing', () => {
    const run = ran('live-responder-write', 180);
    for (const e of caused(run)) expect(e.data.contained).toBeUndefined();
  });
});
