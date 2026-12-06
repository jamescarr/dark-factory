import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { actRefusal, readings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { Run } from '../../src/engine/run';
import { featuresOf } from '../../src/engine/systems/market';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;

const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const summary = (lines: string[]) => Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(': ')), l.slice(l.indexOf(': ') + 2)]));

/** The inputs of a layout, then one more fixture sending one change that answers `need` to the layout's deploy. */
function withFeature(layout: string, need: number, quality: Record<string, number> = {}): Run {
  const run = openRun(new Run(RULES, 1));
  const inputs = LAYOUTS.find(l => l.name === layout)!.inputs;
  send(run, { type: 'deck', dealt: false }, ...inputs);
  const deploy = [...run.world.parts.values()].find(p => p.kind === 'deploy')!.id;
  const id = run.world.nextPartId;
  const set = (setting: string, value: number): Command => ({ type: 'set', id, setting, value });
  send(run, { type: 'place', kind: 'fixture', x: 0, y: 640 }, set('item', 1), set('count', 1), set('need', need), set('merged', 1));
  for (const [field, value] of Object.entries(quality)) send(run, set(field, value));
  send(run, { type: 'wire', from: id, fromPort: 'changes', to: deploy, toPort: 'in' });
  return run;
}

describe('upkeep and sunsetting', () => {
  test('sunsetting what nobody uses lowers burn, and the idle bot keeps paying for it', () => {
    const layout = LAYOUTS.find(l => l.name === 'ship-misfit')!;
    const run = (bot: string) => summary(play(RULES, { layout, bot: BOTS.find(b => b.name === bot)!, days: 180, seed: 1 }).lines);
    const idle = run('idle');
    const sunsetter = run('sunsetter');
    expect(Number(sunsetter['features sunset'])).toBeGreaterThan(0);
    expect(Number(sunsetter.burn)).toBeLessThan(Number(idle.burn));
    expect(Number(idle.upkeep)).toBeGreaterThan(0);
    expect(sunsetter.upkeep).toBe('0');
    expect(idle['features sunset']).toBe('0');
    // Sunsetting something nobody needed costs nobody.
    expect(sunsetter.subscribers).toBe(idle.subscribers);
  });

  test('the sunsetter leaves a feature a segment uses alone', () => {
    const layout = LAYOUTS.find(l => l.name === 'ship-fit')!;
    const out = summary(play(RULES, { layout, bot: BOTS.find(b => b.name === 'sunsetter')!, days: 180, seed: 1 }).lines);
    expect(out['features sunset']).toBe('0');
    expect(Number(out.subscribers)).toBeGreaterThan(0);
  });

  test('a sunset takes the feature out of the product, with its upkeep and its hidden defects', () => {
    const run = withFeature('ship-misfit', 7, { correctness: 0 });
    runTo(run, 2 * DAY);
    expect(featuresOf(run.world)).toHaveLength(2);
    expect(read(run)['latent defects']).toBe(1);
    const upkeep = Number(read(run).upkeep);
    const change = featuresOf(run.world)[1]!;
    send(run, { type: 'act', act: 'sunset', args: { feature: change } });
    runTo(run, 3 * DAY);
    expect(featuresOf(run.world)).toHaveLength(1);
    expect(read(run)['features sunset']).toBe(1);
    expect(read(run)['latent defects']).toBe(0);
    expect(run.world.production.features).toBe(1);
    expect(Number(read(run).upkeep)).toBeLessThan(upkeep);
  });

  test('sunsetting features that carry defects leaves fewer incidents', () => {
    const incidents = (sunsetting: boolean) => {
      const run = withFeature('ship-misfit', 7, { correctness: 0 });
      send(run, { type: 'deck', dealt: true }, { type: 'deck', dealt: false }, { type: 'traffic', users: 400000 });
      runTo(run, DAY / 2);
      const feature = featuresOf(run.world);
      expect(feature).toHaveLength(2);
      if (sunsetting) for (const id of feature) send(run, { type: 'act', act: 'sunset', args: { feature: id } });
      runTo(run, 60 * DAY);
      return read(run).incidents as number;
    };
    const kept = incidents(false);
    expect(kept).toBeGreaterThan(0);
    expect(incidents(true)).toBeLessThan(kept);
  });

  test('losing the only feature that answered a need costs a share of the segment, and no more', () => {
    const subscribers = (sunsetting: boolean) => {
      const r = withFeature('ship-fit', 7);
      runTo(r, 200 * DAY);
      // The first feature of ship-fit answers need 0, a minimum need of the hobbyists.
      if (sunsetting) send(r, { type: 'act', act: 'sunset', args: { feature: featuresOf(r.world)[0]! } });
      runTo(r, 200 * DAY + 60);
      return read(r).subscribers as number;
    };
    const kept = subscribers(false);
    const cut = subscribers(true);
    expect(kept).toBeGreaterThan(20);
    expect(cut).toBeLessThan(kept);
    expect(cut).toBeGreaterThan(kept * 0.6);
  });

  test('losing a feature nobody needed costs no subscribers', () => {
    const subscribers = (sunsetting: boolean) => {
      const r = withFeature('ship-fit', 7);
      runTo(r, 200 * DAY);
      if (sunsetting) send(r, { type: 'act', act: 'sunset', args: { feature: featuresOf(r.world).at(-1)! } });
      runTo(r, 201 * DAY);
      expect(read(r)['features sunset']).toBe(sunsetting ? 1 : 0);
      return read(r).subscribers;
    };
    expect(subscribers(true)).toBe(subscribers(false));
  });

  test('the act refuses a feature that is not in the product, and one nobody named', () => {
    const run = withFeature('ship-misfit', 7);
    runTo(run, 2 * DAY);
    expect(actRefusal(run.world, 'sunset', {})).toBe(REASONS.noFeatureNamed);
    expect(actRefusal(run.world, 'sunset', { feature: 9999 })).toBe(REASONS.notAFeature);
    const feature = featuresOf(run.world)[0]!;
    expect(actRefusal(run.world, 'sunset', { feature })).toBeNull();
    send(run, { type: 'act', act: 'sunset', args: { feature } });
    runTo(run, 3 * DAY);
    expect(actRefusal(run.world, 'sunset', { feature })).toBe(REASONS.notAFeature);
  });
});
