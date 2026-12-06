import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { defective } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { WIP } from '../../src/engine/systems/wip';
import { openRun } from '../open';

function started(commands: readonly Command[]): Run {
  const run = openRun(new Run(RULES, 1));
  for (const c of commands) expect(run.submit(c)).toBe(true);
  return run;
}

function summary(layout: string): Record<string, string> {
  const { lines, replayMatches } = play(RULES, { layout: LAYOUTS.find(l => l.name === layout)!, bot: BOTS.find(b => b.name === 'idle')!, days: 60, seed: 1 });
  expect(replayMatches).toBe(true);
  return Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(': ') + 2)]));
}

describe('work in progress rots', () => {
  test('a change the player holds loses a step of correctness for every set number of merges that pass it, and a merged change loses none', () => {
    const merges = 7 * WIP.every;
    const run = started([
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'place', kind: 'fixture', x: 240, y: 0 },
      // One held change, made before the first merge.
      { type: 'set', id: 1, setting: 'item', value: 1 },
      { type: 'set', id: 1, setting: 'every', value: 1 },
      { type: 'set', id: 1, setting: 'count', value: 1 },
      { type: 'set', id: 1, setting: 'correctness', value: 0.8 },
      // Changes that count as merged the minute they are made.
      { type: 'set', id: 2, setting: 'item', value: 1 },
      { type: 'set', id: 2, setting: 'every', value: 10 },
      { type: 'set', id: 2, setting: 'count', value: merges },
      { type: 'set', id: 2, setting: 'merged', value: 1 },
    ]);
    while (run.world.t < 10 * merges + 100) run.step();
    const held = run.world.items.get(1)!;
    if (held.type !== 'change') throw new Error('not a change');
    expect(held.quality.correctness).toBeCloseTo(0.8 - 7 * WIP.step, 9);
    expect(defective(held.quality, 'correctness')).toBe(true);
    expect(readings(run.world).find(r => r.key === 'rotted while waiting')!.value).toBe(7);
    for (const item of run.world.items.values()) if (item.id !== 1 && item.type === 'change') expect(item.quality.correctness).toBe(1);
  });

  test('capacity ahead of the bottleneck turns into waiting work that rots, not into more merges', () => {
    const wide = summary('wide-front-narrow-gate');
    const loop = summary('loop');
    expect(Number(wide['rotted while waiting'])).toBeGreaterThan(0);
    expect(Number(wide.merged)).toBeLessThanOrEqual(Number(loop.merged));
    expect(Number(wide['work in progress'])).toBeGreaterThan(Number(loop['work in progress']));
    expect(Number(wide.reworks) / Number(wide.merged)).toBeGreaterThan(Number(loop.reworks) / Number(loop.merged));
  });
});
