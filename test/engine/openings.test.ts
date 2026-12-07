import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { LAYOUTS } from '../../src/engine/layouts';
import { partsUnlocked } from '../../src/engine/milestone';
import { play, runOne } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import type { Run } from '../../src/engine/run';

const DAY = CLOCK.minutesPerDay;
const empty = LAYOUTS.find(l => l.name === 'empty')!;
const bot = (name: string) => BOTS.find(b => b.name === name)!;
const summary = (lines: readonly string[]) => Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(': ')), l.slice(l.indexOf(': ') + 2)]));
const openingOf = (name: string, days = 60) => summary(play(RULES, { layout: empty, bot: bot(name), days, seed: 1 }).lines).opening!;
const kinds = (run: Run) => [...run.world.parts.values()].map(part => part.kind);

describe('the opening line', () => {
  test('a run that places nothing opens with none', () => {
    expect(openingOf('never-ships', 5)).toBe('none');
  });

  test('it names the first six parts placed with their days, the layout parts first', () => {
    const layout = LAYOUTS.find(l => l.name === 'prompt-deploy')!;
    const out = summary(play(RULES, { layout, bot: bot('idle'), days: 1, seed: 1 }).lines);
    const placed = layout.inputs.flatMap(command => (command.type === 'place' ? [`${command.kind} day 0`] : []));
    expect(placed.length).toBeGreaterThan(0);
    expect(out.opening).toBe(placed.slice(0, 6).join(', '));
    expect(openingOf('overbuilt', 1).split(', ')).toHaveLength(6);
  });

  test('on one seed the four openings differ', () => {
    const lines = ['ships-fit', 'loop-first', 'top-first', 'overbuilt'].map(name => openingOf(name));
    expect(new Set(lines).size).toBe(4);
    expect(lines[0]!.startsWith('worker cheap day 0, deploy day 0, production day 0')).toBe(true);
  });
});

describe('three more bots', () => {
  test('loop-first places and wires its loop on day 0, before its first ticket', () => {
    const { run } = runOne(RULES, { layout: empty, bot: bot('loop-first'), days: 1, seed: 1 });
    const at = new Map(run.inputs.flatMap(({ t, command }) => (command.type === 'place' ? [[command.kind, t] as const] : [])));
    expect([...at.keys()].sort()).toEqual(['deploy', 'merge', 'monitoring', 'production', 'responder', 'review', 'unit tests', 'worker cheap']);
    const loopDone = Math.max(...at.values());
    expect(loopDone).toBeLessThan(DAY);
    expect(run.world.wires.size).toBeGreaterThanOrEqual(8);
    const firstTicket = run.world.log.events.find(e => e.kind === 'ticket written');
    expect(firstTicket).toBeDefined();
    expect(firstTicket!.t).toBeGreaterThan(loopDone);
  });

  test('top-first opens with the top worker and no cheap one', () => {
    const { run } = runOne(RULES, { layout: empty, bot: bot('top-first'), days: 1, seed: 1 });
    expect(kinds(run)).toContain('worker top');
    expect(kinds(run)).not.toContain('worker cheap');
  });

  test('overbuilt places one of every part it may on day 0, wires nothing, does no act, and pays all their rent', () => {
    const { run } = runOne(RULES, { layout: empty, bot: bot('overbuilt'), days: 2, seed: 1 });
    const { world } = run;
    const placed = kinds(run);
    expect(placed).toHaveLength(partsUnlocked(world).unlocked);
    expect(placed).toHaveLength(46);
    expect(new Set(placed).size).toBe(placed.length);
    expect(run.inputs.every(({ t, command }) => command.type === 'place' && t === 0)).toBe(true);
    expect(world.wires.size).toBe(0);
    const rent = placed.reduce((sum, kind) => sum + RULES.parts.get(kind)!.rent, 0);
    expect(Number(readings(world).find(r => r.key === 'rent')!.value)).toBe(rent);
    for (const name of ['ships-fit', 'loop-first', 'top-first']) {
      const other = runOne(RULES, { layout: empty, bot: bot(name), days: 2, seed: 1 }).run;
      expect(Number(readings(other.world).find(r => r.key === 'rent')!.value)).toBeLessThan(rent);
    }
  });

  test('each plays 360 days and its save replays', () => {
    for (const name of ['loop-first', 'top-first', 'overbuilt']) {
      const { lines, replayMatches } = play(RULES, { layout: empty, bot: bot(name), days: 360, seed: 1 });
      expect(replayMatches).toBe(true);
      expect(lines.at(-1)).toBe('replay: match');
    }
  }, 120000);
});
