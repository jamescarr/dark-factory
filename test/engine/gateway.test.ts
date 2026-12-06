import { describe, expect, test } from 'bun:test';
import { ACTS } from '../../src/engine/acts';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { halted, reroute } from '../../src/engine/gateway';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { effectRow, type OutsideRow } from '../../src/engine/outside';
import { PARTS } from '../../src/engine/parts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { SYSTEMS } from '../../src/engine/systems';
import { deckOf } from '../../src/engine/systems/deck';
import { outsideOf } from '../../src/engine/systems/outside';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const GATEWAY = RULES.parts.get('gateway')!.gateway!;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string, op?: string) => run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};
const place = (kind: string, x = 0): Command => ({ type: 'place', kind, x, y: 0 });
const set = (id: number, setting: string, value: number): Command => ({ type: 'set', id, setting, value });
const wire = (from: number, fromPort: string, to: number, toPort: string): Command => ({ type: 'wire', from, fromPort, to, toPort });

const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
/** `live-gateway` with or without the gateway: the same line, the same tickets. */
const inputs = (withGateway: boolean) => layout('live-gateway').inputs.filter(c => withGateway || !(c.type === 'place' && c.kind === 'gateway'));
function ran(seed: number, days: number, withGateway: boolean): Run {
  const run = new Run(RULES, seed);
  send(run, ...inputs(withGateway));
  while (run.world.t < days * DAY && run.world.ended === null) run.step();
  return run;
}

/** The catalog with the deck replaced by one provider outage that lands every day, and the outside system made for the same row. */
const OUTAGE: OutsideRow = { kind: 'provider outage', perDay: 1, effect: effectRow({ minutes: 720, stopsRuns: true }) };
const rules = makeRules({
  parts: PARTS,
  systems: SYSTEMS.map(s => (s.name === 'deck' ? deckOf([OUTAGE]) : s.name === 'outside' ? outsideOf([OUTAGE]) : s)),
  acts: ACTS,
});

/** A cheap worker and a mid worker, each fed tickets, with or without a gateway; runs until the outage lands, then turns the deck off so exactly one lands. */
function landed(withGateway: boolean) {
  const run = openRun(new Run(rules, 1));
  send(run, place('fixture'), place('fixture'), place('worker cheap', 240), place('worker mid', 240));
  if (withGateway) send(run, place('gateway', 480));
  for (const id of [1, 2]) send(run, set(id, 'count', 400), set(id, 'every', 10));
  send(run, wire(1, 'tickets', 3, 'tickets'), wire(2, 'tickets', 4, 'tickets'));
  while (events(run, 'outside').length === 0) run.step();
  const at = events(run, 'outside')[0]!.t;
  send(run, { type: 'deck', dealt: false });
  const provider = events(run, 'effect', 'began')[0]!.data.provider as string;
  return { run, at, stopped: provider === 'north' ? 3 : 4, other: provider === 'north' ? 4 : 3 };
}

describe('the gateway', () => {
  test('on seed 4, which deals an outage to the provider of the line’s worker, the line stalls without a gateway and not with one', () => {
    const bare = ran(4, 180, false);
    const gated = ran(4, 180, true);
    expect(events(bare, 'effect', 'began').some(e => e.data.provider === 'south')).toBe(true);
    expect(Number(read(bare)['run minutes stalled'])).toBeGreaterThan(0);
    expect(read(bare)['runs on fallback']).toBe(0);
    expect(read(gated)['run minutes stalled']).toBe(0);
    expect(Number(read(gated)['runs on fallback'])).toBeGreaterThan(0);
  });

  test('outside an outage it bills fewer tokens for each run than the same line without it, for the same runs', () => {
    const bare = ran(1, 60, false);
    const gated = ran(1, 60, true);
    expect(events(gated, 'effect', 'began').some(e => e.data.provider)).toBe(false);
    expect(read(gated).runs).toBe(read(bare).runs);
    expect(read(gated).merged).toBe(read(bare).merged);
    expect(Number(read(gated)['tank spend']) / Number(read(gated).runs)).toBeLessThan(Number(read(bare)['tank spend']) / Number(read(bare).runs));
    expect(read(gated)['runs on fallback']).toBe(0);
  });

  test('the first run bills in full; a run from the same template after it is cached', () => {
    const run = ran(1, 3, true);
    const bills = events(run, 'item', 'started').filter(e => e.data.part === 3).map(e => e.data.tokens as number);
    const mid = RULES.parts.get('worker mid')!.cost;
    expect(bills[0]).toBe(mid);
    expect(bills.length).toBeGreaterThan(2);
    for (const tokens of bills.slice(1)) expect(tokens).toBeCloseTo(mid * (1 - GATEWAY.cache), 9);
  });

  test('a hand prompt is never cached', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, place('worker mid'), place('gateway', 240), { type: 'act', act: 'write ticket', args: {} });
    while (run.world.hand.desk.length === 0) run.step();
    const item = run.world.hand.desk[0]!;
    send(run, { type: 'act', act: 'prompt', args: { item, part: 1 } });
    while (events(run, 'item', 'started').length === 0) run.step();
    expect(events(run, 'item', 'started')[0]!.data.tokens).toBe(RULES.parts.get('worker mid')!.cost);
  });

  test('while a provider is out, with a gateway its worker goes on at a premium and a lower reach, and the other worker is as it was', () => {
    const { run, at, stopped, other } = landed(true);
    const ranIn = (part: number, from: number, to: number) => events(run, 'run').filter(e => e.data.part === part && e.t >= from && e.t < to);
    while (run.world.t < at + 3 * DAY) run.step();
    expect(read(run)['run minutes stalled']).toBe(0);
    const during = ranIn(stopped, at + 1, at + 720);
    expect(during.length).toBeGreaterThan(0);
    expect(during.every(e => e.data.fallback === true)).toBe(true);
    // A run that started before the outage ended finishes on the fallback; the ones after it are at the worker's own provider.
    expect(ranIn(stopped, at + 720 + 240, at + 3 * DAY).some(e => e.data.fallback === true)).toBe(false);
    expect(ranIn(other, at, at + 720).some(e => e.data.fallback === true)).toBe(false);
    const row = RULES.parts.get(stopped === 3 ? 'worker cheap' : 'worker mid')!;
    const starts = events(run, 'item', 'started').filter(e => e.data.part === stopped);
    const billed = (from: number, to: number) => starts.filter(e => e.t >= from && e.t < to).map(e => e.data.tokens as number);
    for (const tokens of billed(at + 1, at + 720)) expect(tokens).toBeGreaterThanOrEqual(row.cost * GATEWAY.premium * (1 - GATEWAY.cache) - 1e-9);
    for (const tokens of billed(at + 721, at + 3 * DAY)) expect(tokens).toBeLessThanOrEqual(row.cost + 1e-9);
  });

  test('without a gateway the same outage stops that worker’s runs', () => {
    const { run, at, stopped } = landed(false);
    while (run.world.t < at + 3 * DAY) run.step();
    expect(events(run, 'run').filter(e => e.data.part === stopped && e.t >= at + 1 && e.t < at + 720)).toHaveLength(0);
    expect(Number(read(run)['run minutes stalled'])).toBeGreaterThan(0);
    expect(read(run)['runs on fallback']).toBe(0);
  });

  test('a run in work when the outage lands moves at once, and the premium comes out of its item’s tank', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, place('fixture'), place('worker mid', 240), place('gateway', 480), set(1, 'count', 1), set(1, 'every', 1), wire(1, 'tickets', 2, 'tickets'));
    while (run.world.stations.get(2)!.work.length === 0) run.step();
    const entry = run.world.stations.get(2)!.work[0]!;
    expect(entry.reach).toBe(1);
    const until = entry.until;
    const before = run.world.tanks.spent;
    const provider = RULES.parts.get('worker mid')!.model!.provider;
    run.world.outside.effects.set(99, { incident: 99, kind: 'provider outage', fx: effectRow({ minutes: 720, stopsRuns: true }), since: run.world.t, provider, plants: 0, nextBill: run.world.t });
    run.step();
    expect(entry.reach).toBe(GATEWAY.reach);
    expect(entry.until).toBe(until);
    expect(run.world.tanks.spent - before).toBeCloseTo(RULES.parts.get('worker mid')!.cost * (GATEWAY.premium - 1), 9);
    while (events(run, 'run').length === 0) run.step();
    expect(events(run, 'run')[0]!.data.fallback).toBe(true);
  });

  test('with every provider out there is nowhere to move a run, and the outage stops it', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, place('worker mid'), place('gateway', 240));
    const station = run.world.stations.get(1)!;
    const out = (id: number, provider: string) =>
      run.world.outside.effects.set(id, { incident: id, kind: 'provider outage', fx: effectRow({ minutes: 720, stopsRuns: true }), since: 0, provider, plants: 0, nextBill: 0 });
    expect(halted(run.world, station)).toBe(false);
    out(90, 'south');
    expect(reroute(run.world, station)).toBe(GATEWAY);
    expect(halted(run.world, station)).toBe(false);
    out(91, 'north');
    expect(reroute(run.world, station)).toBeNull();
    expect(halted(run.world, station)).toBe(true);
    run.world.outside.effects.delete(91);
    expect(halted(run.world, station)).toBe(false);
  });

  test('with no gateway placed an outage stops its provider’s worker', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, place('worker mid'));
    run.world.outside.effects.set(90, { incident: 90, kind: 'provider outage', fx: effectRow({ minutes: 720, stopsRuns: true }), since: 0, provider: 'south', plants: 0, nextBill: 0 });
    expect(halted(run.world, run.world.stations.get(1)!)).toBe(true);
  });

  test('the row: a controller on the shelf after the first provider outage, with a rent and no ports', () => {
    const row = RULES.parts.get('gateway')!;
    expect(row.role).toBe('controller');
    expect(row.unlock).toBe('first provider outage');
    expect(row.rent).toBeGreaterThan(0);
    expect(row.ports).toEqual([]);
    expect(GATEWAY.premium).toBeGreaterThan(1);
    expect(GATEWAY.reach).toBeLessThan(1);
  });

  test('a gateway row must premium at least 1, keep a share of reach below 1 and save less than all tokens', () => {
    const row = (gateway: { premium: number; reach: number; cache: number }, role: 'controller' | 'gate' = 'controller') => partRow({ kind: 'k', role, gateway });
    expect(() => checkRow(row({ premium: 2, reach: 0.7, cache: 0.3 }))).not.toThrow();
    expect(() => checkRow(row({ premium: 0.9, reach: 0.7, cache: 0.3 }))).toThrow(/premium/);
    expect(() => checkRow(row({ premium: 2, reach: 1, cache: 0.3 }))).toThrow(/reach/);
    expect(() => checkRow(row({ premium: 2, reach: 0, cache: 0.3 }))).toThrow(/reach/);
    expect(() => checkRow(row({ premium: 2, reach: 0.7, cache: 1 }))).toThrow(/tokens/);
    expect(() => checkRow(row({ premium: 2, reach: 0.7, cache: 0.3 }, 'gate'))).toThrow(/controller/);
  });

  test('the summary line, and a replay', () => {
    const idle = BOTS.find(b => b.name === 'idle')!;
    const { lines, replayMatches } = play(RULES, { layout: layout('live-gateway'), bot: idle, days: 180, seed: 4 });
    expect(replayMatches).toBe(true);
    expect(lines).toContain('run minutes stalled: 0');
    expect(lines.some(line => /^runs on fallback: [1-9]\d*$/.test(line))).toBe(true);
  });
});
