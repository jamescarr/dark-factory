import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';

const DAY = CLOCK.minutesPerDay;

function started(layout: string): Run {
  const run = new Run(RULES, 1);
  for (const command of LAYOUTS.find(l => l.name === layout)!.inputs) expect(run.submit(command)).toBe(true);
  return run;
}
function ran(layout: string, days: number): Run {
  const run = started(layout);
  while (run.world.t < days * DAY && run.world.ended === null) run.step();
  return run;
}
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));

/** True when a defect of this change went live and sits latent in production. */
const live = (run: Run, id: number) => [...run.world.production.latent.values()].some(d => d.change === id);

describe('the digital twin', () => {
  test('on seed 1, which deals a bad dependency, the twin pulls the planted defect out of its release and live ships it', () => {
    const planted = (run: Run) => run.world.log.events.filter(e => e.kind === 'run' && e.data.planted).map(e => e.data.id as number);
    const bare = ran('live', 60);
    const twin = ran('live-twin', 60);
    expect(planted(bare).length).toBeGreaterThan(0);
    expect(planted(twin)).toEqual(planted(bare));
    expect(read(bare)['planted defects caught']).toBe(0);
    for (const id of planted(bare)) expect(live(bare, id)).toBe(true);
    const pulled = twin.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'pulled').map(e => e.data.id);
    for (const id of planted(twin)) expect(pulled).toContain(id);
    expect(Number(read(twin)['planted defects caught'])).toBeGreaterThan(0);
    for (const id of planted(twin)) expect(live(twin, id)).toBe(false);
  });

  test('it leaves a smaller count of incidents than live', () => {
    expect(Number(read(ran('live-twin', 60))['incidents'])).toBeLessThan(Number(read(ran('live', 60))['incidents']));
  });

  test('it sees a planted defect with no draw, whatever its operability rate', () => {
    const row = RULES.parts.get('digital twin')!;
    expect(row.seesPlanted).toBe(true);
    expect(row.cost).toBe(0);
    expect(row.rent).toBeGreaterThan(RULES.parts.get('staging')!.rent);
    expect(row.catchRates.operability).toBeGreaterThan(RULES.parts.get('staging')!.catchRates.operability);
    expect(row.unlock).toBe('first bad dependency');
  });

  test('it adds its rent and leaves the merged count as it was', () => {
    const bare = read(ran('live', 60));
    const twin = read(ran('live-twin', 60));
    expect(twin.merged).toBe(bare.merged);
    expect(Number(twin.rent)).toBeGreaterThan(Number(bare.rent));
  });

  test('a row that sees planted defects has a lens', () => {
    expect(() => checkRow(RULES.parts.get('digital twin')!)).not.toThrow();
    expect(() => checkRow(partRow({ kind: 'k', role: 'gate', seesPlanted: true }))).toThrow(/has a lens/);
  });

  test('the summary line and a replay', () => {
    const { lines, replayMatches } = play(RULES, { layout: LAYOUTS.find(l => l.name === 'live-twin')!, bot: BOTS.find(b => b.name === 'idle')!, days: 60, seed: 1 });
    expect(replayMatches).toBe(true);
    expect(lines.some(line => /^planted defects caught: [1-9]\d*$/.test(line))).toBe(true);
  });
});
