import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { instrumentReadings, readings, seenReadings, signalValueReading } from '../../src/engine/readings';
import { LAYOUTS } from '../../src/engine/layouts';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';
import { seenScores } from '../../src/engine/scores';
import { GROUPS, reported, sightOf } from '../../src/engine/sight';
import { bankReadings, stripReadings, written } from '../../src/app/money';
import { ago } from '../../src/app/format';
import { bill, carried, instruments, reveals, spread, type Instrument } from '../../src/app/sensors';

const keys = (list: readonly { key: string }[]) => list.map(r => r.key);

/** What the strip, the bank line and the score panel show of a run: the same reads `paint` makes. */
function screen(run: Run) {
  const seen = seenReadings(run.world);
  return {
    bank: keys(bankReadings(seen)),
    instruments: instruments(instrumentReadings(run.world), kind => RULES.parts.get(kind)),
    scores: keys(seenScores(run.world)),
  };
}

function runWith(...kinds: string[]): { run: Run; ids: number[] } {
  const run = openRun(new Run(RULES, 1));
  const ids: number[] = [];
  kinds.forEach((kind, i) => {
    expect(run.submit({ type: 'place', kind, x: 100 + 240 * i, y: 100 })).toBe(true);
    ids.push(run.world.nextPartId - 1);
  });
  for (let i = 0; i < 600; i++) run.step();
  return { run, ids };
}

const instrument = (shown: readonly Instrument[], name: string) => shown.find(i => i.name === name)!;

describe('the strip and the score panel read only what a sensor reports', () => {
  test('an empty board shows the balance, no instrument and the dark days only', () => {
    const shown = screen(runWith().run);
    expect(shown.bank).toEqual(['balance']);
    expect(shown.instruments).toEqual([]);
    expect(shown.scores).toEqual(['longest run of dark days']);
  });

  test('monitoring is one instrument of the health group and nothing else', () => {
    const { run } = runWith('monitoring');
    const shown = screen(run);
    expect(shown.instruments.map(i => [i.name, i.reports])).toEqual([['monitoring 1', 'health']]);
    const shownKeys = keys(shown.instruments[0]!.readings);
    expect(shownKeys).toContain('incidents');
    expect(shownKeys).toContain('outage minutes');
    expect(shownKeys).toContain('reputation');
    expect(shown.bank).toEqual(['balance']);
    expect(shown.scores).toEqual(['longest run of dark days']);
  });

  test('a cost meter adds burn under it and runway to the bank line, and the score of runway', () => {
    const { run } = runWith('monitoring', 'cost meter');
    const shown = screen(run);
    expect(shown.instruments.map(i => i.name)).toEqual(['monitoring 1', 'cost meter 2']);
    const spend = keys(shown.instruments[1]!.readings);
    expect(spend).toContain('burn');
    expect(spend).not.toContain('runway');
    expect(spend).not.toContain('root tank');
    expect(shown.bank).toEqual(['balance', 'runway']);
    expect(shown.scores).toEqual(['longest run of dark days', 'months of runway']);
  });

  test('margin and token spend per revenue dollar need both the market and the spend', () => {
    expect(screen(runWith('analytics').run).scores).toEqual(['longest run of dark days', 'scale tier reached']);
    expect(screen(runWith('analytics', 'cost meter').run).scores).toEqual([
      'longest run of dark days',
      'months of runway',
      'margin',
      'token spend per revenue dollar',
      'scale tier reached',
    ]);
  });

  test('with all four sensors every instrument shows, and each reading sits in the group of its sensor only', () => {
    const { run } = runWith('monitoring', 'metrics', 'analytics', 'cost meter');
    const shown = screen(run);
    expect(shown.instruments.map(i => i.reports)).toEqual(['health', 'delivery', 'market', 'spend']);
    for (const it of shown.instruments) for (const reading of it.readings) expect(sightOf(reading.key) as string).toBe(it.reports);
    const all = shown.instruments.flatMap(i => keys(i.readings));
    expect(new Set(all).size).toBe(all.length);
    for (const key of keys(readings(run.world))) {
      if (sightOf(key) === 'never') expect(all).not.toContain(key);
    }
  });

  test('removing a sensor removes its instrument and its numbers at once, with no restart', () => {
    const { run, ids } = runWith('monitoring', 'cost meter');
    expect(screen(run).instruments.flatMap(i => keys(i.readings))).toContain('burn');
    expect(run.submit({ type: 'remove', id: ids[1]! })).toBe(true);
    let shown = screen(run);
    expect(shown.instruments.map(i => i.name)).toEqual(['monitoring 1']);
    expect(shown.instruments.flatMap(i => keys(i.readings))).not.toContain('burn');
    expect(shown.bank).toEqual(['balance']);
    expect(shown.scores).toEqual(['longest run of dark days']);
    expect(run.submit({ type: 'remove', id: ids[0]! })).toBe(true);
    shown = screen(run);
    expect(shown.instruments).toEqual([]);
  });

  test('two sensors of one kind are two instruments, each with its own key', () => {
    const { run } = runWith('monitoring', 'monitoring');
    const shown = screen(run).instruments;
    expect(shown.map(i => i.name)).toEqual(['monitoring 1', 'monitoring 2']);
    expect(new Set(shown.map(i => i.key)).size).toBe(2);
  });

  test('the instruments agree with the groups the engine says are reported', () => {
    const { run } = runWith('metrics', 'analytics');
    expect(new Set(screen(run).instruments.map(i => i.reports))).toEqual(new Set(reported(run.world)));
  });
});

describe('an instrument says how late, how rough and what it bills, from its row', () => {
  test('monitoring: five minutes late, two percent, rent and a bill for traffic', () => {
    const shown = instrument(screen(runWith('monitoring').run).instruments, 'monitoring 1');
    expect(shown.late).toBe('5 min late');
    expect(shown.spread).toBe('\u00b1 2%');
    expect(shown.bill).toBe('$60 a month + $30 per 1,000 users');
  });

  test('cost meter: four hours late', () => {
    const shown = instrument(screen(runWith('cost meter').run).instruments, 'cost meter 1');
    expect(shown.late).toBe('4 h late');
    expect(shown.spread).toBe('\u00b1 3%');
  });

  test('a sensor that bills for its gates says the bill for the gates placed now', () => {
    const empty = instrumentReadings(runWith('mutation testing').run.world)[0]!;
    const gated = instrumentReadings(runWith('mutation testing', 'unit tests', 'lint').run.world)[0]!;
    expect(empty.monthly).toBe(RULES.parts.get('mutation testing')!.rent);
    expect(gated.monthly).toBeGreaterThan(empty.monthly);
    expect(bill(gated.monthly, gated.perUser)).toBe(`$${gated.monthly} a month`);
  });

  test('an exact sensor has no spread', () => {
    expect(spread(0)).toBe('');
  });
});

describe('a reading says how old it is, and that matches the sensor\'s lag', () => {
  test('every number of a monitoring is at least its lag old and less than a sample step more', () => {
    const { run } = runWith('monitoring');
    const row = RULES.parts.get('monitoring')!;
    for (let i = 0; i < 200; i++) {
      run.step();
      const [it] = instrumentReadings(run.world);
      expect(it!.lag).toBe(row.lag);
      const aged = it!.readings.filter(r => typeof r.value === 'number');
      expect(aged.length).toBeGreaterThan(0);
      for (const reading of aged) {
        expect(reading.age!).toBeGreaterThanOrEqual(row.lag);
        expect(reading.age!).toBeLessThan(row.lag + 30 + 1);
      }
    }
  });

  test('a cost meter reads as of hours ago, written as such', () => {
    const { run } = runWith('cost meter');
    for (let i = 0; i < 600; i++) run.step();
    const [it] = instrumentReadings(run.world);
    const burn = it!.readings.find(r => r.key === 'burn')!;
    expect(burn.age!).toBeGreaterThanOrEqual(240);
    expect(ago(burn.age!)).toMatch(/^as of [4-5] h ago$/);
  });

  test('an age is written as of now, minutes, hours or days', () => {
    expect(ago(0)).toBe('as of now');
    expect(ago(5)).toBe('as of 5 min ago');
    expect(ago(120)).toBe('as of 2 h ago');
    expect(ago(2 * 1440 + 10)).toBe('as of 2 d ago');
  });

  test('a sensor placed a moment ago shows no number until a sample is old enough', () => {
    const run = openRun(new Run(RULES, 1));
    expect(run.submit({ type: 'place', kind: 'cost meter', x: 100, y: 100 })).toBe(true);
    const [it] = instrumentReadings(run.world);
    expect(it!.readings.filter(r => typeof r.value === 'number')).toEqual([]);
  });
});

describe('a signal output says what it carries, and a signal wire shows its value', () => {
  test('a reading port says it is as late and rough as its sensor', () => {
    const row = RULES.parts.get('cost meter')!;
    expect(carried(row, 'burn')).toBe('Carries burn as this cost meter reads it: 4 h late, \u00b1 3%.');
  });

  test('an alert says what it counts, and a part with no number to send says nothing', () => {
    const monitoring = RULES.parts.get('monitoring')!;
    expect(carried(monitoring, 'alert')).toBe('Carries the number of incidents found and still open.');
    expect(carried(RULES.parts.get('deploy')!, 'out')).toBe('');
  });

  test('on hold-on-burn the wire from the cost meter carries what the cost meter says, not the truth', () => {
    const run = new Run(RULES, 1);
    for (const command of LAYOUTS.find(l => l.name === 'hold-on-burn')!.inputs) expect(run.submit(command)).toBe(true);
    const early = [...run.world.wires.values()].find(w => w.fromPort === 'burn')!;
    expect(signalValueReading(run.world, early.id)).toBeNull();
    for (let i = 0; i < 2 * 1440; i++) run.step();
    const meter = [...run.world.stations].find(([, st]) => st.row.kind === 'cost meter')![0];
    const wire = [...run.world.wires.values()].find(w => w.from === meter && w.fromPort === 'burn')!;
    const burn = () => instrumentReadings(run.world).find(i => i.part === meter)!.readings.find(r => r.key === 'burn')?.value;
    // The wire is written in the tick, so it can be a minute behind the instrument read after the tick: it equals the instrument's figure now or at the minute before.
    let before = burn();
    let matched = 0;
    for (let i = 0; i < 600; i++) {
      run.step();
      const now = burn();
      const value = signalValueReading(run.world, wire.id);
      expect(value).not.toBeNull();
      expect([before, now]).toContain(value as number);
      if (value === now) matched++;
      before = now;
    }
    expect(matched).toBeGreaterThan(500);
    expect(signalValueReading(run.world, 9999)).toBeNull();
    const work = [...run.world.wires.values()].find(w => w.carries !== 'signal')!;
    expect(signalValueReading(run.world, work.id)).toBeNull();
  });
});

describe('a sensor in the palette says what it reveals', () => {
  test('every group has a phrase, and a sensor says one line naming each of its groups', () => {
    const sensors = [...RULES.parts.values()].filter(row => row.reports.length > 0);
    expect(new Set(sensors.flatMap(s => s.reports))).toEqual(new Set(GROUPS));
    for (const row of sensors) {
      const line = reveals(row);
      expect(line).toMatch(/^Shows .+\.$/);
      expect(line).not.toContain('\n');
    }
    expect(reveals(RULES.parts.get('monitoring')!)).toContain('outage minutes');
    expect(reveals(RULES.parts.get('cost meter')!)).toContain('runway');
  });

  test('a part that reports nothing says nothing', () => {
    for (const row of RULES.parts.values()) if (row.reports.length === 0) expect(reveals(row)).toBe('');
  });
});

describe('what a sensor shows is written with units', () => {
  test('the groups carry money, minutes and a rate with their units', () => {
    expect(written({ key: 'burn', value: 4000 })).toBe('$4,000 a month');
    expect(written({ key: 'change lead time', value: 12 })).toBe('12 min');
    expect(written({ key: 'outage minutes', value: 30 })).toBe('30');
  });
});
