import { expect, test } from 'bun:test';
import { partReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { box, fixtureRules } from '../engine/fixture';
import { partRow } from '../../src/engine/part';
import { makeRules } from '../../src/engine/rules';

const dial = partRow({ kind: 'dial', role: 'gate', settings: [{ name: 'level', min: 0, max: 10, step: 1, value: 3 }] });

test('a placed part reads its settings from its row, and follows a set input', () => {
  const run = new Run(makeRules({ parts: [box, dial], systems: [], acts: [] }), 1);
  expect(run.submit({ type: 'place', kind: 'dial', x: 0, y: 0 })).toBe(true);
  expect(partReadings(run.world, 1)).toEqual([{ key: 'level', value: 3 }]);
  expect(run.submit({ type: 'set', id: 1, setting: 'level', value: 8 })).toBe(true);
  expect(partReadings(run.world, 1)).toEqual([{ key: 'level', value: 8 }]);
  expect(partReadings(run.world, 99)).toEqual([]);
});

test('a part with no settings reads nothing', () => {
  const run = new Run(fixtureRules(), 1);
  run.submit({ type: 'place', kind: 'box', x: 0, y: 0 });
  expect(partReadings(run.world, 1)).toEqual([]);
});
