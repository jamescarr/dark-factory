import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { PARTS } from '../../src/engine/parts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { signalReading } from '../../src/engine/sight';

const row = (kind: string) => PARTS.find(part => part.kind === kind)!;

/** `loop`, with a `deploy` that waits for the player (part 5), a `metrics` (part 6) and a `threshold` at 1 (part 7) fed by the number of changes waiting. */
function bench(): Run {
  const run = new Run(RULES, 1);
  const loop = LAYOUTS.find(l => l.name === 'loop')!;
  const extra: Command[] = [
    { type: 'place', kind: 'deploy', x: 960, y: 0 },
    { type: 'place', kind: 'metrics', x: 240, y: 240 },
    { type: 'place', kind: 'threshold', x: 480, y: 240 },
    { type: 'wire', from: 4, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'wire', from: 6, fromPort: 'changes waiting', to: 7, toPort: 'in' },
  ];
  for (const command of [...loop.inputs, ...extra]) {
    expect(run.submit(command)).toBe(true);
  }
  return run;
}

const truth = (run: Run) => readings(run.world).find(r => r.key === 'changes waiting')!.value as number;

describe('a sensor sends what it says down a wire', () => {
  test('a controller hears a number a lag after it is true, never before', () => {
    const run = bench();
    const { lag } = row('metrics');
    let became = -1;
    let heard = -1;
    while (run.world.t < 1200 && heard < 0) {
      run.step();
      if (became < 0 && truth(run) >= 1) became = run.world.t;
      if (heard < 0 && (run.world.stations.get(7)!.signals.get('in') ?? 0) >= 1) heard = run.world.t;
    }
    expect(became).toBeGreaterThan(0);
    expect(heard).toBeGreaterThanOrEqual(became + lag);
    // A sample is taken every 30 minutes, so it is heard within one step of the lag.
    expect(heard).toBeLessThanOrEqual(became + lag + 30 + 1);
  });

  test('only a port named for a reading in a group the sensor reports carries a sensed number', () => {
    expect(signalReading(row('monitoring'), 'alert')).toBeNull();
    expect(signalReading(row('monitoring'), 'outage minutes today')).toBe('health');
    expect(signalReading(row('cost meter'), 'burn')).toBe('spend');
    expect(signalReading(row('metrics'), 'burn')).toBeNull();
  });

  test('a sensor lists signal outputs for its headline numbers', () => {
    const outs = (kind: string) => row(kind).ports.filter(p => p.dir === 'out' && p.carries === 'signal').map(p => p.name);
    expect(outs('monitoring')).toEqual(['alert', 'outage minutes today']);
    expect(outs('metrics')).toEqual(['lead time', 'changes waiting']);
    expect(outs('cost meter')).toEqual(['burn', 'cost per merge']);
    expect(outs('analytics')).toEqual(['subscribers', 'visits']);
  });

  test('a sensor row refuses a signal output that names no reading of its groups', () => {
    const port = { name: 'lead time', dir: 'out', carries: 'signal' } as const;
    expect(() => checkRow(partRow({ kind: 'good', role: 'sensor', reports: ['delivery'], ports: [port] }))).not.toThrow();
    expect(() => checkRow(partRow({ kind: 'bad', role: 'sensor', reports: ['spend'], ports: [port] }))).toThrow(/named for a reading/);
    expect(() => checkRow(partRow({ kind: 'worse', role: 'sensor', reports: ['spend'], ports: [{ ...port, name: 'tap' }] }))).toThrow(/named for a reading/);
  });
});

describe('hold-on-burn', () => {
  const value = (lines: readonly string[], key: string) => lines.find(line => line.startsWith(`${key}: `))!.slice(key.length + 2);
  const minutes = (text: string) => {
    const found = /^day (\d+) minute (\d+)$/.exec(text);
    return found ? Number(found[1]) * 1440 + Number(found[2]) : null;
  };

  test('the worker is held a lag after the meter first measures a burn over the level', () => {
    const lines = play(RULES, {
      layout: LAYOUTS.find(l => l.name === 'hold-on-burn')!,
      bot: BOTS.find(b => b.name === 'idle')!,
      days: 60,
      seed: 1,
    }).lines;
    const over = minutes(value(lines, 'first over the level'));
    const held = minutes(value(lines, 'first held'));
    expect(over).not.toBeNull();
    expect(held).not.toBeNull();
    expect(held! - over!).toBeGreaterThanOrEqual(row('cost meter').lag);
    expect(Number(value(lines, 'minutes held'))).toBeGreaterThan(0);
  });

  test('a factory with no controller on a wire never goes over the level and is never held', () => {
    const lines = play(RULES, {
      layout: LAYOUTS.find(l => l.name === 'loop')!,
      bot: BOTS.find(b => b.name === 'idle')!,
      days: 5,
      seed: 1,
    }).lines;
    expect(value(lines, 'first over the level')).toBe('never');
    expect(value(lines, 'first held')).toBe('never');
  });
});
