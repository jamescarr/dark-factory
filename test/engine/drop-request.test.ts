import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { REASONS } from '../../src/engine/reasons';
import { actRefusal, backlogReadings, whyReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';

const DAY = CLOCK.minutesPerDay;
const act = (name: string, args: Record<string, number | string> = {}): Command => ({ type: 'act', act: name, args });
const idle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;

function collected(users: number, days: number): Run {
  const run = new Run(RULES, 1);
  for (const command of LAYOUTS.find(l => l.name === 'collector')!.inputs) expect(run.submit(command)).toBe(true);
  expect(run.submit({ type: 'traffic', users })).toBe(true);
  while (run.world.t < days * DAY) run.step();
  return run;
}

describe('the act drop request', () => {
  test('it takes a held request off the board for good, in five minutes, and out of the backlog', () => {
    const run = collected(1000, 10);
    const [first] = backlogReadings(run.world);
    expect(run.submit(act('drop request', { item: first!.id }))).toBe(true);
    const from = run.world.t;
    do run.step();
    while (!idle(run));
    expect(run.world.t - from).toBeLessThanOrEqual(6);
    expect(run.world.items.has(first!.id)).toBe(false);
    expect(backlogReadings(run.world).some(r => r.id === first!.id)).toBe(false);
  });

  test('it is refused for an item that is not held, one that is not a request, and none at all', () => {
    const run = collected(1000, 10);
    expect(actRefusal(run.world, 'drop request', {})).toBe(REASONS.noItemNamed);
    expect(actRefusal(run.world, 'drop request', { item: 999_999 })).toBe(REASONS.notHeld);
    const [first] = backlogReadings(run.world);
    expect(run.submit(act('write ticket', { item: first!.id }))).toBe(true);
    do run.step();
    while (!idle(run));
    expect(actRefusal(run.world, 'drop request', { item: first!.id })).toBe(REASONS.notARequest);
  });

  test('with nothing held it says so, and with only tickets held it says that no request is', () => {
    const empty = new Run(RULES, 1);
    expect(whyReadings(empty.world).find(r => r.act === 'drop request')).toEqual({ act: 'drop request', possible: false, reason: REASONS.nothingHeld });
    const run = collected(0, 1);
    expect(run.submit(act('write ticket'))).toBe(true);
    do run.step();
    while (!idle(run));
    expect(whyReadings(run.world).find(r => r.act === 'drop request')).toEqual({ act: 'drop request', possible: false, reason: REASONS.notARequest });
  });
});
