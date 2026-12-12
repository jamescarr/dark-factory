import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { HAND } from '../../src/engine/hand';
import { readings, seenReadings } from '../../src/engine/readings';
import { parseSave, restore, Run } from '../../src/engine/run';
import { sightOf } from '../../src/engine/sight';
import { BAR_WIDEST, bankReadings, barSlots, ending, priceOf, stripReadings, written } from '../../src/app/money';

const keys = (list: readonly { key: string }[]) => list.map(r => r.key);

function runUntilEnd(): Run {
  const run = new Run(RULES, 1);
  while (run.world.ended === null) run.step();
  return run;
}

describe('the money on screen', () => {
  test('balance and runway are the bank line; the strip holds no always-visible reading, nor the price or the root tank', () => {
    const all = readings(new Run(RULES, 1).world);
    expect(keys(bankReadings(all))).toEqual(['balance', 'runway']);
    const strip = keys(stripReadings(all));
    for (const key of ['balance', 'runway', 'price', 'root tank', 'day', 'minute', 'month', 'ended', 'hours left', 'dark days in a row', 'held for player']) {
      expect(strip).not.toContain(key);
    }
    for (const key of strip) expect(sightOf(key)).not.toBe('always');
    // Everything else the engine returns is still there, in the engine's order.
    expect(strip).toEqual(keys(all).filter(k => strip.includes(k)));
    expect(strip).toContain('burn');
    expect(strip).toContain('subscribers');
  });

  test('on an empty board the player sees the balance and nothing the strip would show', () => {
    const seen = seenReadings(new Run(RULES, 1).world);
    expect(keys(bankReadings(seen))).toEqual(['balance']);
    expect(stripReadings(seen)).toEqual([]);
    expect(priceOf(seen)).toBe(20);
  });

  test('the top bar keeps a slot for the bank line, the hand and what waits, each with its unit, and runway stays empty with no sensor', () => {
    const seen = seenReadings(new Run(RULES, 1).world);
    const bar = barSlots(seen, 3);
    expect(keys(bar)).toEqual(['balance', 'runway', 'hours left', 'dark days in a row', 'waiting for you']);
    expect(bar.map(slot => slot.shown).slice(1)).toEqual(['', '8 h', '0 days', '3']);
    expect(written({ key: 'dark days in a row', value: 1 })).toBe('1 day');
  });

  test('each slot of the top bar is as wide as its widest value, and runway fills its own slot when it is seen', () => {
    expect(BAR_WIDEST.map(written)).toEqual(['$9,999,999', '99.99 months', '7.99 h', '999 days', '99']);
    const all = readings(new Run(RULES, 1).world);
    const bar = barSlots(all, 99);
    expect(bar.map(slot => slot.width)).toEqual([10, 12, 6, 8, 2]);
    expect(keys(bar)).toEqual(keys(BAR_WIDEST));
    expect(bar[1]!.shown).toBe(written(all.find(r => r.key === 'runway')!));
    for (const slot of bar) expect([slot.key, slot.shown.length <= slot.width]).toEqual([slot.key, true]);
  });

  test('the hours left fit their slot at every minute of the day, once an act has taken some of them', () => {
    const width = barSlots([], 0).find(slot => slot.key === 'hours left')!.width;
    const over: string[] = [];
    for (let spent = 0; spent <= HAND.workMinutesPerDay; spent++) {
      const shown = written({ key: 'hours left', value: (HAND.workMinutesPerDay - spent) / 60 });
      if (shown.length > width) over.push(shown);
    }
    expect(over).toEqual([]);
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
    expect(written({ key: 'rent', value: 90 })).toBe('$90 a month');
    expect(written({ key: 'model credits', value: 5000 })).toBe('$5,000');
    expect(written({ key: 'time to restore', value: 4.5 })).toBe('4.5 min');
    expect(written({ key: 'deploy frequency', value: 0.5 })).toBe('0.5 a day');
    expect(written({ key: 'prepaid tokens', value: 1 })).toBe('1 token');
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
