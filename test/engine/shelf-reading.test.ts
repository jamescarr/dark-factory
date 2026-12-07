import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { partRow } from '../../src/engine/part';
import { shelfReading } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';

const rows = [...RULES.parts.values()].filter(row => !row.scripted);
const part = (kind: string) => RULES.parts.get(kind)!;
/** The order a card names work types in: the way work runs through the factory. */
const ORDER = ['ticket', 'request', 'change', 'release'];

describe('what a player may know of a part before placing it', () => {
  const world = new Run(RULES, 1).world;

  test('the cheap worker takes tickets, requests and changes, gives changes, takes three signals and bills tokens for each item', () => {
    const row = part('worker cheap');
    expect(shelfReading(world, row)).toEqual({
      kind: row.kind,
      takes: ['ticket', 'request', 'change'],
      gives: ['change'],
      signalsIn: ['hold', 'advice', 'tools'],
      signalsOut: [],
      rent: row.rent,
      bills: 'tokens',
      perUser: 0,
      placed: 0,
    });
  });

  test('deploy turns changes into releases and bills CI; production takes releases and bills nothing for an item', () => {
    expect(shelfReading(world, part('deploy'))).toMatchObject({ takes: ['change'], gives: ['release'], bills: 'ci', rent: part('deploy').rent });
    expect(shelfReading(world, part('production'))).toMatchObject({ takes: ['release'], gives: [], signalsIn: ['scale'], bills: '' });
  });

  test('a sensor names its signal outputs and its bill for users, from its row', () => {
    const row = part('monitoring');
    expect(row.perUser).toBeGreaterThan(0);
    expect(shelfReading(world, row)).toMatchObject({ takes: [], gives: [], signalsOut: ['alert', 'outage minutes today'], rent: row.rent, perUser: row.perUser, bills: '' });
  });

  test('a part that responds bills for a stage of an incident, not for an item', () => {
    const row = part('responder');
    expect(row.cost).toBeGreaterThan(0);
    expect(shelfReading(world, row).bills).toBe('');
  });

  test('every port of every row is named once: a work type in takes or gives, a signal by its name', () => {
    for (const row of rows) {
      const read = shelfReading(world, row);
      const work = (dir: 'in' | 'out'): string[] => [...new Set(row.ports.filter(p => p.dir === dir && p.carries !== 'signal').map(p => p.carries))].sort();
      expect<string[]>([...read.takes].sort()).toEqual(work('in'));
      expect<string[]>([...read.gives].sort()).toEqual(work('out'));
      for (const types of [read.takes, read.gives]) expect(types).toEqual([...types].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)));
      expect([...read.signalsIn, ...read.signalsOut].sort()).toEqual(row.ports.filter(p => p.carries === 'signal').map(p => p.name).sort());
    }
  });

  test('the count on the board changes in the step a part is placed or removed, and counts only its kind', () => {
    const run = new Run(RULES, 1);
    const row = part('deploy');
    expect(shelfReading(run.world, row).placed).toBe(0);
    expect(run.submit({ type: 'place', kind: row.kind, x: 0, y: 0 })).toBe(true);
    expect(shelfReading(run.world, row).placed).toBe(1);
    expect(run.submit({ type: 'place', kind: row.kind, x: 240, y: 0 })).toBe(true);
    expect(shelfReading(run.world, row).placed).toBe(2);
    expect(shelfReading(run.world, part('production')).placed).toBe(0);
    const id = [...run.world.parts.keys()][0]!;
    expect(run.submit({ type: 'remove', id })).toBe(true);
    expect(shelfReading(run.world, row).placed).toBe(1);
  });

  test('a row the catalog lacks is read from the row alone', () => {
    const row = partRow({
      kind: 'some part',
      role: 'gate',
      ports: [
        { name: 'in', dir: 'in', carries: 'release', queue: 1 },
        { name: 'done', dir: 'out', carries: 'release' },
        { name: 'failed', dir: 'out', carries: 'change' },
      ],
      cost: 2,
      account: 'cloud',
      rent: 70,
    });
    expect(shelfReading(world, row)).toEqual({ kind: 'some part', takes: ['release'], gives: ['change', 'release'], signalsIn: [], signalsOut: [], rent: 70, bills: 'cloud', perUser: 0, placed: 0 });
  });
});
