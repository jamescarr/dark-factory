import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { readings } from '../../src/engine/readings';
import { parseSave, restore, Run } from '../../src/engine/run';
import { bankReadings, ending, priceOf, stripReadings, written } from '../../src/app/money';

const keys = (list: readonly { key: string }[]) => list.map(r => r.key);

function runUntilEnd(): Run {
  const run = new Run(RULES, 1);
  while (run.world.ended === null) run.step();
  return run;
}

describe('the money on screen', () => {
  test('balance and runway are the bank line; burn, revenue and subscribers lead the strip; the price has a control of its own', () => {
    const all = readings(new Run(RULES, 1).world);
    expect(keys(bankReadings(all))).toEqual(['balance', 'runway']);
    const strip = keys(stripReadings(all));
    expect(strip.slice(0, 3)).toEqual(['burn', 'revenue', 'subscribers']);
    for (const key of ['balance', 'runway', 'price']) expect(strip).not.toContain(key);
    // Everything else the engine returns is still there.
    expect(strip.length).toBe(all.length - 3);
    expect(keys(stripReadings(all.filter(r => r.key !== 'subscribers'))).slice(0, 2)).toEqual(['burn', 'revenue']);
  });

  test('each money reading is written with its unit, below zero too', () => {
    expect(written({ key: 'balance', value: 36000 })).toBe('$36,000');
    expect(written({ key: 'balance', value: -3900.4 })).toBe('-$3,900');
    expect(written({ key: 'revenue', value: 0 })).toBe('$0');
    expect(written({ key: 'burn', value: 11100 })).toBe('$11,100 a month');
    expect(written({ key: 'runway', value: 9 })).toBe('9 months');
    expect(written({ key: 'runway', value: 1 })).toBe('1 month');
    expect(written({ key: 'runway', value: 0 })).toBe('0 months');
    expect(written({ key: 'runway', value: Infinity })).toBe('\u221e months');
    expect(written({ key: 'subscribers', value: 1200 })).toBe('1,200');
    expect(written({ key: 'ended', value: 'no' })).toBe('no');
  });

  test('a run left alone ends below zero, and the end says so; mid-run it says nothing', () => {
    const run = new Run(RULES, 1);
    for (let i = 0; i < 1000; i++) run.step();
    expect(ending(readings(run.world))).toBeNull();

    const over = runUntilEnd();
    const all = readings(over.world);
    expect(all.find(r => r.key === 'balance')!.value).toBeLessThan(0);
    const end = ending(all)!;
    expect(end.title).toBe('Out of cash');
    expect(end.detail).toMatch(/^Day \d+\. Balance -\$[\d,]+\.$/);
  });

  test('an ended run is saved and comes back ended, so a reload shows the end again', () => {
    const over = runUntilEnd();
    const again = restore(RULES, parseSave(JSON.stringify(over.save()))!);
    expect(again?.digest).toBe(over.digest);
    expect(ending(readings(again!.world))?.title).toBe('Out of cash');
  });

  test('a price set by the player is an input that survives a save and a reload', () => {
    const run = new Run(RULES, 1);
    for (let i = 0; i < 90; i++) run.step();
    expect(priceOf(readings(run.world))).toBe(20);
    expect(run.submit({ type: 'price', value: 35 })).toBe(true);
    expect(run.submit({ type: 'price', value: 35 })).toBe(false);
    expect(run.submit({ type: 'price', value: 20.5 })).toBe(false);
    for (let i = 0; i < 30; i++) run.step();
    expect(run.inputs.map(i => i.command)).toEqual([{ type: 'price', value: 35 }]);

    const again = restore(RULES, parseSave(JSON.stringify(run.save()))!);
    expect(again?.digest).toBe(run.digest);
    expect(priceOf(readings(again!.world))).toBe(35);
  });
});
