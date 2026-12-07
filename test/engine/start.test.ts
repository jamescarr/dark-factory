import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { parseCommand, refusal, type Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { play, playSeeds } from '../../src/engine/play';
import { readings, startReadings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { parseSave, restore, Run } from '../../src/engine/run';
import { LEDGER } from '../../src/engine/systems/ledger';

const empty = LAYOUTS.find(l => l.name === 'empty')!;
const bot = (name: string) => BOTS.find(b => b.name === name)!;
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const credits = (run: Run) => {
  const all = read(run);
  return [all['model credits'], all['cloud credits'], all['ci credits']];
};
const start = (name: string): Command => ({ type: 'start', name });
const dayOf = (lines: readonly string[]) => Number(lines.find(l => l.startsWith('day: '))!.slice(5));

describe('the starting cash', () => {
  test('a run that names no start opens on the standard one', () => {
    const run = new Run(RULES, 1);
    expect(read(run).start).toBe('standard');
    expect(read(run).balance).toBe(LEDGER.cash);
    expect(startReadings(run.world)).toEqual([
      { name: 'lean', cash: LEDGER.leanCash, chosen: false },
      { name: 'standard', cash: LEDGER.cash, chosen: true },
      { name: 'flush', cash: LEDGER.flushCash, chosen: false },
    ]);
  });

  test('a start at minute 0 sets the opening cash, leaves the credits alone, and the last one taken stands', () => {
    const run = new Run(RULES, 1);
    const before = credits(run);
    expect(run.submit(start('lean'))).toBe(true);
    expect(read(run).balance).toBe(LEDGER.leanCash);
    expect(read(run).start).toBe('lean');
    expect(run.submit(start('flush'))).toBe(true);
    expect(read(run).balance).toBe(LEDGER.flushCash);
    expect(credits(run)).toEqual(before);
    expect(startReadings(run.world).filter(row => row.chosen).map(row => row.name)).toEqual(['flush']);
    expect(run.inputs.map(input => input.command)).toEqual([start('lean'), start('flush')]);
  });

  test('a start after the first move is refused because the run has started', () => {
    const run = new Run(RULES, 1);
    expect(run.submit({ type: 'open' })).toBe(true);
    expect(run.submit({ type: 'place', kind: 'worker mid', x: 0, y: 0 })).toBe(true);
    expect(refusal(run.world, start('lean'))).toBe(REASONS.runStarted);
    expect(run.submit(start('lean'))).toBe(false);
    expect(read(run).balance).toBe(LEDGER.cash);
  });

  test('a start once the clock has moved is refused, though nothing was done', () => {
    const run = new Run(RULES, 1);
    run.step();
    expect(refusal(run.world, start('flush'))).toBe(REASONS.runStarted);
  });

  test('a name the table lacks is refused for that', () => {
    const run = new Run(RULES, 1);
    expect(refusal(run.world, start('huge'))).toBe(REASONS.noSuchStart);
    expect(run.submit(start('huge'))).toBe(false);
    expect(() => play(RULES, { layout: empty, bot: bot('idle'), days: 1, seed: 1, start: 'huge' })).toThrow(REASONS.noSuchStart);
  });

  test('a run with a start replays from its save to the same digest', () => {
    const run = new Run(RULES, 3);
    expect(run.submit(start('lean'))).toBe(true);
    const policy = bot('never-ships').start();
    while (run.world.t < 3 * 1440) {
      for (const command of policy(run.world)) run.submit(command);
      run.step();
    }
    const saved = parseSave(JSON.stringify(run.save()))!;
    expect(saved.inputs[0]).toEqual({ t: 0, command: start('lean') });
    const again = restore(RULES, saved)!;
    expect(again.digest).toBe(run.digest);
    expect(read(again).balance).toBe(read(run).balance);
  });

  test('a stored start keeps its name and nothing else', () => {
    expect(parseCommand({ type: 'start', name: 'lean', cash: 1 })).toEqual(start('lean'));
    expect(parseCommand({ type: 'start', name: 20000 })).toBeNull();
  });

  test('an idle run lasts its starting cash over the overhead, longer on a larger start', () => {
    const days = (name: string) => {
      const { lines, replayMatches } = play(RULES, { layout: empty, bot: bot('idle'), days: 720, seed: 1, deck: false, start: name });
      expect(lines).toContain(`start: ${name}`);
      expect(lines).toContain('ended: out of cash');
      expect(replayMatches).toBe(true);
      return dayOf(lines);
    };
    expect(days('lean')).toBe(Math.floor(LEDGER.leanCash / LEDGER.overheadPerMonth) * 30);
    expect(days('standard')).toBe(Math.floor(LEDGER.cash / LEDGER.overheadPerMonth) * 30);
    expect(days('flush')).toBe(Math.floor(LEDGER.flushCash / LEDGER.overheadPerMonth) * 30);
  });

  test('a range of seeds names its start once, after the seeds, and each seed ends sooner on a lean start', () => {
    const run = (name?: string) => playSeeds(RULES, { layout: empty, bot: bot('idle'), days: 720, seeds: { from: 1, to: 2 }, deck: false, start: name }).lines;
    const lean = run('lean');
    const standard = run();
    expect(lean.slice(0, 4)).toEqual(['layout: empty', 'bot: idle', 'seeds: 1-2', 'start: lean']);
    expect(standard[3]).toBe('start: standard');
    expect(lean.filter(l => l.startsWith('start: '))).toHaveLength(1);
    const ends = (lines: readonly string[]) => lines.filter(l => l.startsWith('seed ')).map(l => Number(/ on day (\d+),/.exec(l)![1]));
    const [a, b] = [ends(lean), ends(standard)];
    expect(a).toHaveLength(2);
    a.forEach((day, i) => expect(day).toBeLessThan(b[i]!));
  });
});
