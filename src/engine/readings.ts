/**
 * The readings interface: the one place the UI and the reports get numbers from. `readings` returns
 * every number the engine keeps, hidden truth included. `seenReadings` returns only what the player
 * may see, by the rule in `sight.ts`: a number exists on screen only where a sensor reads it.
 */
import type { Act } from './act';
import { gauge } from './budget';
import { contextOf } from './codebase';
import { spent } from './error-budget';
import { dayOf, minuteOfDay, monthOf } from './clock';
import { load } from './factory';
import { halted } from './gateway';
import { retired, VERSION } from './versions';
import { handReadings } from './hand';
import { launching } from './effect';
import { cutter, down, outage, stageMinutes } from './incident';
import { knowledgeContext } from './knowledge';
import { writtenOf } from './backlog';
import { asking, questionsOf } from './questions';
import { held } from './held';
import { backlog } from './request';
import { BACKLOG_ACCESS, pullsOf, TOOLS } from './tracker';
import type { ActArgs } from './input';
import type { Item, ItemType, QualityField } from './item';
import type { PartRow } from './part';
import { plansOf } from './plan';
import { STAGES, type Incident } from './production';
import { REASONS, type Reason } from './reasons';
import { selected } from './route';
import { HOLD, LEVEL, compare, holding, triggered } from './signal';
import { TANK, TANKS } from './tank';
import { draw, drawKey, fingerprint } from './draw';
import { billedGates, sensing, sensorState, sightOf, signalReading, type Group, type Sample } from './sight';
import { awareOn, featuresOf, freshFeatures, launchCount, watchedDays } from './systems/market';
import { startRows, type StartRow } from './systems/ledger';
import type { World } from './world';
import { worthState } from './worth';

export interface Reading {
  readonly key: string;
  readonly value: number | string;
  /** Game minutes since the number was sampled; set only on a number a sensor shows. */
  readonly age?: number;
  /** The share of the truth the number may stray by, as its sensor says; set with `age`. */
  readonly noise?: number;
}

export function readings(world: World): Reading[] {
  const out: Reading[] = [
    { key: 'day', value: dayOf(world.t) },
    { key: 'minute', value: minuteOfDay(world.t) },
    { key: 'month', value: monthOf(world.t) },
    { key: 'cost', value: world.money.cost },
    { key: 'revenue', value: world.money.revenue },
    { key: 'ended', value: world.ended ?? 'no' },
  ];
  out.push(...handReadings(world));
  world.rules.systems.forEach((system, i) => {
    const own = system.readings?.(world, world.state[i]);
    if (own) out.push(...own);
  });
  return out;
}

const NOISE = drawKey('sensor.noise');

/** What a sensor with this `noise` says of a number whose truth was sampled at minute `t`: off by up to `noise` of itself, by a draw keyed by the reading and the minute. */
export function said(world: World, key: string, truth: number, t: number, noise: number): number {
  if (!(noise > 0)) return truth;
  const stray = 1 + noise * (2 * draw(world.seed, NOISE, fingerprint(key), t) - 1);
  return Number.isInteger(truth) ? Math.round(truth * stray) : truth * stray;
}

/**
 * What a sensor with this `lag` and `noise` says of `key` now: the newest sample at least `lag` old,
 * as `said` roughens it, and the minute it was sampled. Undefined while no sample is old enough, or
 * the sample holds no such number.
 */
export function sensed(world: World, samples: readonly Sample[] | undefined, key: string, lag: number, noise: number): { value: number; t: number } | undefined {
  for (let i = (samples?.length ?? 0) - 1; i >= 0; i--) {
    const sample = samples![i]!;
    if (sample.t > world.t - lag) continue;
    const truth = sample.values.get(key);
    return truth === undefined ? undefined : { value: said(world, key, truth, sample.t, noise), t: sample.t };
  }
  return undefined;
}

/**
 * What the player may see of `readings`, in the same order. The always-visible readings and the text
 * readings of a reported group pass through as they are. A number in a reported group is the newest
 * sample of it that is at least the group's lag old, off from the truth sampled by up to the group's
 * noise, a share of that truth drawn from the seed by the reading and the minute it was sampled; it
 * says how old it is (`age`) and how rough (`noise`). A number with no sample old enough yet, such
 * as one from a sensor placed a moment ago, is not shown. Hidden truth is never in it. This is the
 * list the UI reads; `readings` is the truth, for reports and tests. A world whose rules have no
 * `sensors` system shows a reported group's numbers as they are.
 */
export function seenReadings(world: World): Reading[] {
  const groups = sensing(world);
  const state = sensorState(world);
  const out: Reading[] = [];
  for (const reading of readings(world)) {
    const sight = sightOf(reading.key);
    if (sight === 'always') {
      out.push(reading);
      continue;
    }
    if (sight === 'never') continue;
    const how = groups.get(sight);
    if (!how) continue;
    if (typeof reading.value !== 'number' || !state) {
      out.push(reading);
      continue;
    }
    const heard = sensed(world, state.samples.get(sight), reading.key, how.lag, how.noise);
    if (heard) out.push({ key: reading.key, value: heard.value, age: world.t - heard.t, noise: how.noise });
  }
  return out;
}

/** One placed sensor as an instrument: what it reports, how late and rough it reads, what it bills, and what it says of each number. */
export interface InstrumentReading {
  readonly part: number;
  readonly kind: string;
  readonly groups: readonly Group[];
  /** Game minutes: the sensor's own lag, from its row. */
  readonly lag: number;
  /** A share: the sensor's own noise, from its row. Never the truth. */
  readonly noise: number;
  /** Dollars a month the sensor bills regardless of traffic: its rent and its bill for the gates placed. */
  readonly monthly: number;
  /** Dollars a month for each 1,000 users the factory serves. */
  readonly perUser: number;
  /** Each reading of the groups it reports, as this sensor alone says it (late, rough, with its age); a number no sample is old enough for yet is left out. */
  readonly readings: readonly Reading[];
}

/**
 * Each placed sensor as an instrument, in the order they were placed. Its readings are those of the
 * groups it reports, said as this sensor says them: the newest sample at least its `lag` old, with its
 * `noise` on it, and how old that sample is. A world with no `sensors` system shows the truth.
 */
export function instrumentReadings(world: World): InstrumentReading[] {
  const state = sensorState(world);
  const gates = billedGates(world);
  const all = readings(world);
  const out: InstrumentReading[] = [];
  for (const [id, station] of world.stations) {
    const { row } = station;
    if (row.reports.length === 0) continue;
    const said: Reading[] = [];
    for (const reading of all) {
      const sight = sightOf(reading.key);
      if (sight === 'always' || sight === 'never' || !row.reports.includes(sight)) continue;
      if (typeof reading.value !== 'number' || !state) {
        said.push(reading);
        continue;
      }
      const heard = sensed(world, state.samples.get(sight), reading.key, row.lag, row.noise);
      if (heard) said.push({ key: reading.key, value: heard.value, age: world.t - heard.t, noise: row.noise });
    }
    out.push({ part: id, kind: row.kind, groups: row.reports, lag: row.lag, noise: row.noise, monthly: row.rent + row.perGate * gates, perUser: row.perUser, readings: said });
  }
  return out;
}

/**
 * What a sensor says of one number now, as `seenReadings` would show it: the newest sample at least the
 * group's lag old, off by up to its noise. Null for a number no sensor reports, or one no sample is old
 * enough for yet. A world with no `sensors` system says the truth where a sensor reports it.
 */
export function seenValue(world: World, key: string): number | null {
  const group = sightOf(key);
  if (group === 'always' || group === 'never') return null;
  const how = sensing(world).get(group);
  if (!how) return null;
  const state = sensorState(world);
  if (!state) {
    const truth = readings(world).find(r => r.key === key)?.value;
    return typeof truth === 'number' ? truth : null;
  }
  return sensed(world, state.samples.get(group), key, how.lag, how.noise)?.value ?? null;
}

/**
 * The number a signal wire carries now, or null when no such signal wire is placed, or when the wire
 * leaves a sensor's reading port and the sensor has read nothing yet (the wire holds its starting 0,
 * which no sensor said).
 */
export function signalValueReading(world: World, wire: number): number | null {
  const found = world.wires.get(wire);
  if (!found || found.carries !== 'signal') return null;
  const row = world.stations.get(found.from)?.row;
  const group = row && signalReading(row, found.fromPort);
  const state = sensorState(world);
  if (row && group && state && !sensed(world, state.samples.get(group), found.fromPort, row.lag, row.noise)) return null;
  return found.value;
}

/** One placed part's settings as readings, in its row's order. Empty when no such part is placed. */
export function partReadings(world: World, id: number): Reading[] {
  const station = world.stations.get(id);
  if (!station) return [];
  return station.row.settings.map(s => ({ key: s.name, value: station.settings[s.name]! }));
}

/** Each work output port of a placed part and the rule it picks a wire by, in port order. Signal outputs have no rule. */
export function ruleReadings(world: World, id: number): Reading[] {
  const station = world.stations.get(id);
  if (!station) return [];
  const out: Reading[] = [];
  for (const port of station.row.ports) {
    const outlet = port.dir === 'out' && port.carries !== 'signal' ? station.outlets.get(port.name) : undefined;
    if (outlet) out.push({ key: port.name, value: outlet.rule });
  }
  return out;
}

/** What a wire takes when its output picks by condition: `fact`, `test` and `value`. Empty when it takes every item or no such wire exists. */
export function conditionReadings(world: World, wire: number): Reading[] {
  const condition = world.wires.get(wire)?.condition;
  if (!condition) return [];
  return [
    { key: 'fact', value: condition.fact },
    { key: 'test', value: condition.test },
    { key: 'value', value: condition.value },
  ];
}

/**
 * Where an item is on the board. A `held` item waits at an output nothing is wired to; a `leaving` one waits at an output that has a wire.
 * A `joining` one is a change held by a part that joins, until the rest of its plan arrives.
 */
export type Place = 'queued' | 'in work' | 'leaving' | 'held' | 'joining';

/**
 * The plan a ticket or a change is a piece of: the number every piece shares and how many there are.
 * `stale` is true while a sensor that reports delivery is placed and a merge that was not one of the
 * plan's own has landed since the plan was made. Never whether the plan is wrong.
 */
export interface PlanMark {
  readonly id: number;
  readonly pieces: number;
  readonly stale: boolean;
}

export interface LineItem {
  readonly id: number;
  readonly type: ItemType;
  /** Set on a ticket or a change that is a piece of a plan. */
  readonly plan?: PlanMark;
}

/** One line of items: a queue at an input, the changes of a plan a part joins, the work in a part, or the items at an output. */
export interface LineReading {
  readonly part: number;
  /** The port the line belongs to; empty for work and for a plan being joined. */
  readonly port: string;
  readonly place: Place;
  /** Items in the line, all of them; at a `joining` line, the pieces that have arrived. */
  readonly count: number;
  /** What the line holds at most: a queue's size or a part's capacity; the pieces in the plan at a `joining` line; 0 at an output, which never fills. */
  readonly size: number;
  /** The oldest `limit` of them. */
  readonly items: readonly LineItem[];
}

/** The plan mark of an item; none for an item that is not a piece of a plan. */
function markerOf(world: World): (item: Item) => PlanMark | undefined {
  const group = sightOf('stale plans');
  const watching = group === 'always' || (group !== 'never' && sensing(world).has(group));
  const open = plansOf(world)?.open;
  return item => {
    const plan = item.type === 'ticket' || item.type === 'change' ? item.plan : undefined;
    return plan && { id: plan.id, pieces: plan.pieces, stale: watching && (open?.get(plan.id)?.unrelated ?? 0) > 0 };
  };
}

function firstOf(world: World, mark: (item: Item) => PlanMark | undefined, ids: readonly number[], limit: number): LineItem[] {
  return ids.slice(0, limit).map(id => {
    const item = world.items.get(id)!;
    const plan = mark(item);
    return plan ? { id, type: item.type, plan } : { id, type: item.type };
  });
}

/**
 * Every line that holds an item, as the board draws it: parts in the order they were placed; in
 * each, its queues, then the plans it holds for a join, then its work, then its outputs, ports in row order.
 * Each line names its oldest `limit` items.
 */
export function lineReadings(world: World, limit: number): LineReading[] {
  const out: LineReading[] = [];
  const mark = markerOf(world);
  for (const [part, station] of world.stations) {
    for (const port of station.row.ports) {
      const queue = port.dir === 'in' ? station.queues.get(port.name) : undefined;
      if (queue && queue.items.length > 0) {
        out.push({ part, port: port.name, place: 'queued', count: queue.items.length, size: queue.size, items: firstOf(world, mark, queue.items, limit) });
      }
    }
    for (const ids of station.pieces.values()) {
      const pieces = mark(world.items.get(ids[0]!)!)?.pieces ?? ids.length;
      out.push({ part, port: '', place: 'joining', count: ids.length, size: pieces, items: firstOf(world, mark, ids, limit) });
    }
    if (station.work.length > 0) {
      const ids = station.work.map(w => w.item);
      out.push({ part, port: '', place: 'in work', count: ids.length, size: station.row.capacity, items: firstOf(world, mark, ids, limit) });
    }
    for (const port of station.row.ports) {
      const outlet = port.dir === 'out' ? station.outlets.get(port.name) : undefined;
      if (outlet && outlet.items.length > 0) {
        const place = outlet.wires.length > 0 ? 'leaving' : 'held';
        out.push({ part, port: port.name, place, count: outlet.items.length, size: 0, items: firstOf(world, mark, outlet.items, limit) });
      }
    }
  }
  return out;
}

/**
 * What a player may know of an item on the board: what it is, its number, where it is and which
 * attempt it is on, and for a piece of a plan, the plan, how many pieces it has and whether it has
 * gone stale (see `PlanMark`). Never a change's quality fields, how hard the work is, the need it
 * answers or whether its plan is wrong. Empty when the item is not on the board.
 */
export function itemReadings(world: World, id: number): Reading[] {
  const item = world.items.get(id);
  if (!item) return [];
  const line = lineReadings(world, Infinity).find(l => l.items.some(i => i.id === id));
  if (!line) return [];
  const out: Reading[] = [
    { key: 'type', value: item.type },
    { key: 'number', value: id },
    { key: 'place', value: line.place },
    { key: 'part', value: line.part },
    { key: 'port', value: line.port },
  ];
  if (line.place === 'in work') {
    const entry = world.stations.get(line.part)!.work.find(w => w.item === id)!;
    out.push({ key: 'minutes left', value: Math.max(0, entry.until - world.t) });
  }
  if (item.type === 'change') {
    out.push({ key: 'attempt', value: item.attempt }, { key: 'merged', value: item.merged ? 'yes' : 'no' });
    // The part whose gate failed this attempt; 0 when the player's own read did.
    if (item.report?.attempt === item.attempt) out.push({ key: 'failed at', value: item.report.gates?.[0] ?? 0 });
  }
  if (item.type === 'ticket' || item.type === 'change') out.push({ key: 'kind', value: item.kind });
  if ((item.type === 'ticket' || item.type === 'change') && item.modules !== undefined) out.push({ key: 'modules', value: item.modules });
  if (item.type === 'release') out.push({ key: 'changes', value: item.changes.length });
  if (item.type === 'request') out.push({ key: 'kind', value: item.kind }, { key: 'source', value: item.source }, { key: 'wanted', value: item.wanted }, { key: 'arrived', value: item.arrived });
  const plan = line.items.find(i => i.id === id)?.plan;
  if (plan) out.push({ key: 'plan', value: plan.id }, { key: 'plan pieces', value: plan.pieces }, ...(plan.stale ? [{ key: 'stale', value: 'yes' }] : []));
  const tank = itemTankReading(world, id);
  if (tank) out.push({ key: 'tank', value: tank.level }, { key: 'tank size', value: tank.size });
  return out;
}

/** A request in the backlog: only what a player may see of it. Never its true value, whether it repeats another, whether it is really a bug or whether it is injected. */
export interface BacklogReading {
  readonly id: number;
  readonly kind: string;
  /** `hand` for the player's own idea, else the kind of part that collected it. */
  readonly source: string;
  /** How much users seem to want it, in [0, 1]. */
  readonly wanted: number;
  /** The day it arrived. */
  readonly arrived: number;
  /** Days it has waited. */
  readonly waited: number;
}

/** The requests waiting for the player, oldest first: on the desk, then at each output nothing is wired to. */
export function backlogReadings(world: World): BacklogReading[] {
  const today = dayOf(world.t);
  return backlog(world).map(r => ({ id: r.id, kind: r.kind, source: r.source, wanted: r.wanted, arrived: r.arrived, waited: today - r.arrived }));
}

/** The true value of a feature that was built from a request, as a sensor that reports the market says it. */
export interface RevealedValue {
  /** The request, and the ticket and change made from it, share this number. */
  readonly id: number;
  /** In [0, 1], to two decimals, off the truth by up to the sensor's noise. */
  readonly value: number;
}

/**
 * The features built from requests whose true value is now a reading, in the order they shipped. A
 * value is revealed once a sensor that reports the market has been placed for the days the market
 * system says, in a row, since the feature shipped. Those days stand in for the sensor's lag: once
 * revealed, a value shows at once. It is shown only while such a sensor is placed, as rough
 * as the best one is. Empty with no sensor, and for a feature whose days have not passed. A world
 * whose rules have no `sensors` system shows the truth.
 */
export function revealedValues(world: World): RevealedValue[] {
  const worth = worthState(world);
  const how = sensing(world).get('market');
  if (!worth || !how) return [];
  const out: RevealedValue[] = [];
  for (const built of worth.built) {
    if (built.revealed === null) continue;
    const value = sensorState(world) ? said(world, `value ${built.id}`, built.value, built.revealed, how.noise) : built.value;
    out.push({ id: built.id, value: Math.round(Math.min(1, Math.max(0, value)) * 100) / 100 });
  }
  return out;
}

/** A feature the player shipped from a request: what the request looked like when it arrived, and what it was truly worth only where a sensor has revealed that. */
export interface BuiltRequest {
  /** The request, and the ticket and change made from it, share this number. */
  readonly id: number;
  readonly kind: string;
  /** `hand` for the player's own idea, else the kind of part that collected it. */
  readonly source: string;
  /** How much users seemed to want it when it arrived, in [0, 1]. */
  readonly wanted: number;
  /** The day it arrived. */
  readonly arrived: number;
  /** The true value as `revealedValues` gives it; null while it is not revealed, and while no sensor that reports the market is placed. */
  readonly value: number | null;
}

/** The features built from requests, in the order they shipped, each with its value when a sensor has revealed it and none otherwise. */
export function builtRequests(world: World): BuiltRequest[] {
  const worth = worthState(world);
  if (!worth) return [];
  const values = new Map(revealedValues(world).map(r => [r.id, r.value]));
  return worth.built.map(({ id, of }) => ({ id, kind: of.kind, source: of.source, wanted: of.wanted, arrived: of.arrived, value: values.get(id) ?? null }));
}

/** Where an item of the backlog stands: ready to be taken, taken by a worker, waiting on an answer to a question, marked done by an agent, or closed by one. */
export type BacklogStatus = 'ready' | 'taken' | 'asked' | 'done' | 'closed';

/**
 * One item of the backlog and where it stands. `what` is what the player calls it: a request stays
 * one until it is made a ticket or a worker takes it. `part` is the worker the status is about: the
 * one that took it, asked about it, marked it done or closed it; 0 for a ready item. `filedBy` is the
 * part that filed it as a follow-up; 0 for an item nobody filed. Never why an agent closed an item,
 * and never anything of its hidden quality.
 */
export interface StatusReading {
  readonly id: number;
  readonly what: 'request' | 'ticket';
  readonly kind: string;
  readonly status: BacklogStatus;
  readonly part: number;
  readonly filedBy: number;
}

/**
 * Every item of the backlog by status: what has a question open, what workers have taken out of it
 * and still hold, the last `kept` marked done by an agent and the last `kept` closed by one, newest
 * first, and last of all what waits there ready, so a long line of ready items never crowds the rest out. The items a worker took are those it pulled itself, for as long as that worker has them in work.
 */
export function statusReadings(world: World, kept: number): StatusReading[] {
  const written = writtenOf(world);
  const filed = (id: number) => written?.filedBy.get(id) ?? 0;
  const out: StatusReading[] = [];
  for (const [id, open] of questionsOf(world)?.open ?? []) {
    const item = world.items.get(id);
    if (item?.type === 'request' || item?.type === 'ticket') out.push({ id, what: item.type, kind: item.kind, status: 'asked', part: open.part, filedBy: filed(id) });
  }
  const pulls = pullsOf(world);
  for (const [part, station] of world.stations) {
    for (const { item: id } of station.work) {
      const item = world.items.get(id);
      if (pulls?.by.get(id) === part && (item?.type === 'ticket' || item?.type === 'change' || item?.type === 'request')) out.push({ id, what: 'ticket', kind: item.kind, status: 'taken', part, filedBy: filed(id) });
    }
  }
  if (written) {
    for (const [id, done] of [...written.finished].reverse().slice(0, kept)) out.push({ id, what: 'ticket', kind: done.kind, status: 'done', part: done.part, filedBy: filed(id) });
    for (const [id, closed] of [...written.closed].reverse().slice(0, kept)) out.push({ id, what: closed.what, kind: closed.kind, status: 'closed', part: closed.part, filedBy: filed(id) });
  }
  for (const id of held(world)) {
    const item = world.items.get(id);
    if (item?.type === 'request' || item?.type === 'ticket') out.push({ id, what: item.type, kind: item.kind, status: 'ready', part: 0, filedBy: filed(id) });
  }
  return out;
}

/** A question a worker posted and nobody has answered yet: its item, the worker that asked and the field of the item it is unsure of. */
export interface QuestionReading {
  readonly item: number;
  readonly what: 'request' | 'ticket';
  readonly part: number;
  readonly field: QualityField;
}

/** The questions the player is asked, in the order they were asked: the ones a requester is asked are not the player's to answer. */
export function questionReadings(world: World): QuestionReading[] {
  const out: QuestionReading[] = [];
  for (const [id, open] of questionsOf(world)?.open ?? []) {
    const item = world.items.get(id);
    if (open.to === 'player' && (item?.type === 'request' || item?.type === 'ticket')) out.push({ item: id, what: item.type, part: open.part, field: open.field });
  }
  return out;
}

/** What a worker is plugged into through its `tools` input, and how many of its items wait on answers. */
export interface ToolsReading {
  /** One word for each part wired to `tools`: the access of a connector (`read`, `comment` or `write`), or `chat`. */
  readonly access: readonly string[];
  /** The items this worker has a question open about. */
  readonly asking: number;
}

/** A worker's connectors and open questions. Null when no part is placed there, or it has neither. */
export function toolsReading(world: World, id: number): ToolsReading | null {
  const station = world.stations.get(id);
  if (!station || !station.row.ports.some(p => p.dir === 'in' && p.name === TOOLS.name)) return null;
  const access: string[] = [];
  for (const wire of world.wires.values()) {
    if (wire.to !== id || wire.toPort !== TOOLS.name) continue;
    const from = world.stations.get(wire.from);
    if (from?.row.connects) access.push(BACKLOG_ACCESS.options![from.settings[BACKLOG_ACCESS.name] ?? BACKLOG_ACCESS.value]!);
    if (from?.row.chats) access.push('chat');
  }
  let asking = 0;
  for (const open of questionsOf(world)?.open.values() ?? []) if (open.part === id) asking += 1;
  return access.length === 0 && asking === 0 ? null : { access, asking };
}

/** Tokens in a tank, and what it holds when full. */
export interface TankReading {
  readonly level: number;
  readonly size: number;
}

/** A placed part's tank against the `tank` setting that sizes it. Null when no such part is placed or its row holds no tank. */
export function partTankReading(world: World, id: number): TankReading | null {
  const size = world.stations.get(id)?.settings[TANK.name];
  return size === undefined ? null : { level: world.tanks.parts.get(id) ?? 0, size };
}

/** How full a worker's context is: what a run on it carries of the codebase, and the ceiling of its model, in the units of `codebase.ts`. */
export interface ContextReading {
  readonly context: number;
  readonly ceiling: number;
}

/**
 * What a placed part with a model carries of the codebase against its model's ceiling, as the codebase
 * size a sensor says gives it (with what a knowledge base adds). Null when no such part is placed, its
 * row has no model, or no sensor reports the codebase size: the gauge shows only what a sensor sees.
 */
export function contextReading(world: World, id: number): ContextReading | null {
  const row = world.stations.get(id)?.row;
  if (!row?.model) return null;
  const size = seenValue(world, 'codebase size');
  return size === null ? null : { context: contextOf(size) + knowledgeContext(world, row), ceiling: row.model.context };
}

/** A conflict a gate caught: the change, the part that caught it and the minute. */
export interface CaughtConflict {
  readonly item: number;
  readonly part: number;
  readonly t: number;
}

/** Every conflict a gate caught from minute `since` on, oldest first. */
export function conflictReadings(world: World, since: number): CaughtConflict[] {
  const events = world.log.events;
  const out: CaughtConflict[] = [];
  for (let i = events.length - 1; i >= 0 && events[i]!.t >= since; i--) {
    const { data, t } = events[i]!;
    switch (events[i]!.kind) {
      case 'item':
        if (data.op === 'caught' && data.conflict === true) out.push({ item: data.id as number, part: data.part as number, t });
    }
  }
  return out.reverse();
}

/**
 * An item's tank, against what the parts that filled it poured in: the `tank` setting of each part
 * that has one, `TANKS.item` for each that drew from the root. Null until a part has filled it, and
 * for an item that is gone. The size never reads below the level.
 */
export function itemTankReading(world: World, id: number): TankReading | null {
  const tank = world.tanks.items.get(id);
  if (!tank || tank.fills.size === 0 || !world.items.has(id)) return null;
  let size = 0;
  for (const part of tank.fills) {
    const station = world.stations.get(part);
    if (station) size += station.settings[TANK.name] ?? TANKS.item;
  }
  return { level: tank.level, size: Math.max(size, tank.level) };
}

/** Where a controller's input stands against its level: strictly over, exactly at, or strictly under. */
export type Side = 'over' | 'at' | 'under';

/** What a controller's tile shows of the number it is fed: the level, and where the input stands against it. */
export interface LevelReading {
  readonly level: number;
  /** The number on its signal input, as the wires and taps into it say it; null while none of them has said anything. */
  readonly input: number | null;
  readonly side: Side | null;
}

/** What a part shows of the signals that steer it. Every number is one the wire into the part carries. */
export interface ControlReading {
  /** The parts whose signal wires or taps hold this part, by `hold`, while it is held; empty when it is not held. */
  readonly heldBy: readonly number[];
  /** The output a part that switches sends its items out of now (`a` or `b`); null for any other part. */
  readonly live: 'a' | 'b' | null;
  /** The level of a part that compares or autoscales; null for any other part. */
  readonly level: LevelReading | null;
  /** The signal inputs that read 1 or more now, in port order. */
  readonly on: readonly string[];
  /** The version of its model the part runs on, while that version has stopped and so holds the part; null otherwise. */
  readonly stopped: number | null;
}

/**
 * The signals that steer a placed part: what holds it, which output a router has open, and where a
 * controller's input stands against its level. A signal wire out of a sensor counts only once the
 * sensor has said something (see `signalValueReading`). Null when no such part is placed.
 */
export function controlReading(world: World, id: number): ControlReading | null {
  const station = world.stations.get(id);
  if (!station) return null;
  const { row } = station;
  const feeding = (port: string): number[] => {
    const values: number[] = [];
    for (const wire of world.wires.values()) {
      if (wire.carries !== 'signal' || wire.to !== id || wire.toPort !== port) continue;
      const value = signalValueReading(world, wire.id);
      if (value !== null) values.push(value);
    }
    for (const tap of world.taps.values()) if (tap.to === id && tap.toPort === port && tap.sent >= 0) values.push(tap.sent);
    return values;
  };
  const heldBy: number[] = [];
  if (holding(station)) {
    for (const wire of world.wires.values()) {
      if (wire.carries !== 'signal' || wire.to !== id || wire.toPort !== HOLD.name || heldBy.includes(wire.from)) continue;
      if ((signalValueReading(world, wire.id) ?? 0) >= 1) heldBy.push(wire.from);
    }
    for (const tap of world.taps.values()) {
      if (tap.to !== id || tap.toPort !== HOLD.name || tap.sent < 1) continue;
      // A tap on a work wire reads that wire; the part it names is the one the wire leads into.
      const from = tap.on === 'part' ? tap.target : world.wires.get(tap.target)?.to;
      if (from !== undefined && !heldBy.includes(from)) heldBy.push(from);
    }
  }
  let level: LevelReading | null = null;
  if (row.compares || row.autoscales) {
    const port = row.ports.find(p => p.dir === 'in' && p.carries === 'signal');
    const values = port ? feeding(port.name) : [];
    const input = values.length === 0 ? null : Math.max(...values);
    const at = station.settings[LEVEL.name] ?? LEVEL.value;
    level = { level: at, input, side: input === null ? null : input > at ? 'over' : input < at ? 'under' : 'at' };
  }
  const on = row.ports.filter(p => p.dir === 'in' && p.carries === 'signal' && (station.signals.get(p.name) ?? 0) >= 1).map(p => p.name);
  const stopped = retired(world, station) ? (station.settings[VERSION.name] ?? null) : null;
  return { heldBy, live: row.switches ? selected(station.signals) : null, level, on, stopped };
}

/** What a part is doing, in the words a tile shows. */
export type PartState = 'idle' | 'working' | 'waiting' | 'full' | 'held' | 'failed';

export interface StateReading {
  readonly state: PartState;
  /** How far the item furthest along has come in its work, from 0 to 1; 0 while nothing is in work. */
  readonly progress: number;
}

/**
 * What a placed part is doing now, first match wins. `failed`: its model's provider is out, or it
 * serves the users while production is down by an incident that is found. `held`: the model version it
 * runs on has stopped, or a signal on its `hold` input stops it. `full`: an input queue holds all it can. `working`: an item is in work, a
 * responder is on an incident, a sensor is reporting, a controller sends 1, or what it serves is up
 * with features live. `waiting`: it holds items and none is in work. Else `idle`. Null when no such part is placed.
 */
export function partStateReading(world: World, id: number): StateReading | null {
  const station = world.stations.get(id);
  if (!station) return null;
  const { row } = station;
  let progress = 0;
  for (const w of station.work) progress = Math.max(progress, Math.min(1, Math.max(0, (world.t - w.start) / Math.max(1, w.until - w.start))));
  const state = (s: PartState): StateReading => ({ state: s, progress });
  const serving = row.serves;
  if (retired(world, station)) return state('held');
  if (halted(world, station) || (serving && down(world, true))) return state('failed');
  if (holding(station)) return state('held');
  for (const queue of station.queues.values()) if (queue.size > 0 && queue.items.length >= queue.size) return state('full');
  if (station.work.length > 0 || row.reports.length > 0) return state('working');
  for (const incident of world.production.incidents.values()) if (incident.responder === id) return state('working');
  if (serving && world.production.features > 0) return state('working');
  if ((row.compares && compare(station) >= 1) || (row.gauges && gauge(world, station) >= 1) || (row.budgets && spent(world, station)) || (row.rollsBack && triggered(station))) return state('working');
  return state(load(station) > 0 ? 'waiting' : 'idle');
}

/** An item that went down a wire into a queue. */
export interface Arrival {
  readonly item: number;
  readonly type: ItemType;
  readonly wire: number;
  /** The minute it arrived. */
  readonly t: number;
}

/** Every arrival from minute `since` on, oldest first, for the items still on the board. */
export function arrivalReadings(world: World, since: number): Arrival[] {
  const events = world.log.events;
  const out: Arrival[] = [];
  for (let i = events.length - 1; i >= 0 && events[i]!.t >= since; i--) {
    const event = events[i]!;
    switch (event.kind) {
      case 'item': {
        const { data } = event;
        const item = data.op === 'queued' && typeof data.wire === 'number' ? world.items.get(data.id as number) : undefined;
        if (item) out.push({ item: item.id, type: item.type, wire: data.wire as number, t: event.t });
      }
    }
  }
  return out.reverse();
}

/** An act in the hand: the one being worked, with the minutes it still needs, or one queued behind it. */
export interface ActReading {
  readonly id: number;
  readonly act: string;
  /** Working minutes left on the act in hand; null for an act still waiting its turn. */
  readonly left: number | null;
}

/** The act in hand first, then the acts queued behind it, oldest first. */
export function actReadings(world: World): ActReading[] {
  const { hand } = world;
  const out: ActReading[] = [];
  if (hand.current) out.push({ id: hand.current.id, act: hand.current.act, left: hand.current.left });
  for (const job of hand.queue) out.push({ id: job.id, act: job.act, left: null });
  return out;
}

/** What waits for a hand: a thing the player holds, or an incident that waits for a response. */
export type Waiting = ItemType | 'incident';

/**
 * Things of one kind in one state that wait for the player in one place. `desk` is the player's own
 * desk, `held` an output nothing is wired to, `production` the running product, `asked` the items a
 * worker has posted a question about for the player to answer (their `state` is `asked`, and they are
 * in no line of the backlog while the question is open). `arg` is the name of the act argument that
 * takes one of `ids`. `state` is what the player knows of the thing: for a change `unread`, `read`,
 * `failed` or `merged`; for an incident the stage it waits in; `asked` for an item with a question
 * open; empty for the rest. `gate` is the placed part whose gate failed the changes of a `failed` row, 0 when the
 * player's own read did (no gate looked at it) and for every other row. Never a hidden quality, how hard the work is, the need it answers or a report's fields.
 */
export interface WaitingReading {
  readonly what: Waiting;
  readonly arg: 'item' | 'incident';
  readonly place: 'desk' | 'held' | 'production' | 'asked';
  /** The part an output belongs to; 0 on the desk and in production. */
  readonly part: number;
  readonly port: string;
  readonly state: string;
  readonly gate: number;
  /** True for a failed change whose gate caught it as a conflict between changes; such a change is listed apart. */
  readonly conflict: boolean;
  /** Oldest first. */
  readonly ids: readonly number[];
}

function changeState(world: World, id: number, change: { readonly attempt: number; readonly merged: boolean; readonly report: { readonly attempt: number } | null }): string {
  if (change.merged) return 'merged';
  if (change.report?.attempt === change.attempt) return 'failed';
  return world.hand.read.get(id) === change.attempt ? 'read' : 'unread';
}

/** Splits one line of held items into rows by kind and state, in the order each first appears. */
function rows(world: World, ids: readonly number[], place: 'desk' | 'held', part: number, port: string): WaitingReading[] {
  const out: { reading: WaitingReading; ids: number[] }[] = [];
  for (const id of ids) {
    const item = world.items.get(id);
    if (!item) continue;
    const state = item.type === 'change' ? changeState(world, id, item) : '';
    const gate = state === 'failed' && item.type === 'change' ? (item.report?.gates?.[0] ?? 0) : 0;
    const conflict = state === 'failed' && item.type === 'change' && item.conflict === true && item.report?.fields.includes('correctness') === true && (item.report.gates?.length ?? 0) > 0;
    let row = out.find(r => r.reading.what === item.type && r.reading.state === state && r.reading.gate === gate && r.reading.conflict === conflict);
    if (!row) {
      const list: number[] = [];
      row = { reading: { what: item.type, arg: 'item', place, part, port, state, gate, conflict, ids: list }, ids: list };
      out.push(row);
    }
    row.ids.push(id);
  }
  return out.map(r => r.reading);
}

/**
 * Everything that waits for a hand, and where: the desk, then each output nothing is wired to, in
 * placement and port order, then the incidents that are past detection and wait for a response from the player: one a part is working is not listed.
 */
export function waitingReadings(world: World): WaitingReading[] {
  const out = rows(world, world.hand.desk, 'desk', 0, '');
  for (const [part, station] of world.stations) {
    for (const port of station.row.ports) {
      const outlet = port.dir === 'out' ? station.outlets.get(port.name) : undefined;
      if (outlet && outlet.wires.length === 0 && outlet.items.length > 0) out.push(...rows(world, outlet.items, 'held', part, port.name));
    }
  }
  for (const what of ['ticket', 'request'] as const) {
    const ids = asking(world).filter(id => world.items.get(id)?.type === what);
    if (ids.length > 0) out.push({ what, arg: 'item', place: 'asked', part: 0, port: '', state: 'asked', gate: 0, conflict: false, ids });
  }
  for (let stage = 1; stage < STAGES.length; stage++) {
    const ids = [...world.production.incidents.values()].filter(i => i.stage === stage && i.responder === null).map(i => i.id);
    if (ids.length > 0) out.push({ what: 'incident', arg: 'incident', place: 'production', part: 0, port: '', state: STAGES[stage]!, gate: 0, conflict: false, ids });
  }
  return out;
}

/** An act the player could issue now, with the arguments it would take and the working minutes it needs. */
export interface OfferReading {
  readonly act: string;
  readonly args: ActArgs;
  readonly minutes: number;
}

/**
 * The ways to issue `act` to try, in order: no arguments, then what waits, then each part; `chosen` limits the ports tried,
 * `wide` tries every waiting thing with every port. An act that can also run on nothing waiting is tried on a waiting item
 * first, so a held ticket is used before a new one is written, and a held request before a ticket from nothing; such an act
 * takes no incident, so it is never offered on one.
 */
function ways(world: World, act: Act, waiting: readonly WaitingReading[], parts: readonly number[], chosen: number | null, wide: boolean): ActArgs[] {
  const jobs = [...(world.hand.current ? [world.hand.current] : []), ...world.hand.queue];
  const own: ActArgs[] = [];
  for (const row of act.prefersWaiting ? waiting.filter(r => r.arg === 'item') : waiting) {
    const named = new Set(wide ? [] : jobs.filter(j => j.act === act.name).map(j => j.args[row.arg]));
    for (const id of wide ? row.ids : row.ids.filter(i => !named.has(i)).slice(0, 1)) {
      own.push({ [row.arg]: id }, ...parts.map(p => ({ [row.arg]: id, part: p })));
      for (const part of wide ? parts : chosen === null ? [] : [chosen]) {
        for (const port of world.stations.get(part)!.row.ports) if (port.dir === 'in') own.push({ [row.arg]: id, part, port: port.name });
      }
    }
  }
  const bare = parts.map(p => ({ part: p }));
  return act.prefersWaiting ? [...own, {}, ...bare] : [{}, ...bare, ...own];
}

/**
 * For each act, the first way it could be issued now, or nothing when there is none. The ways are
 * tried in this order: no arguments; then, for each of `waiting` in order, its first thing
 * that no act of the same name already in the hand names, alone, with a part, and with a part's
 * input port; and a part alone, which for an act without `prefersWaiting` comes before the
 * waiting things. `part` is the part the player has chosen: it is tried first, and only with it
 * is a port tried. One offer per act, in the order of the act registry. Nothing is offered once
 * the run has ended.
 */
export function offerReadings(world: World, waiting: readonly WaitingReading[], part: number | null): OfferReading[] {
  if (world.ended !== null) return [];
  const parts = [...world.stations.keys()];
  if (part !== null && world.stations.has(part)) parts.splice(0, parts.length, part, ...parts.filter(p => p !== part));
  const chosen = part !== null && world.stations.has(part) ? part : null;
  const out: OfferReading[] = [];
  for (const act of world.rules.acts.values()) {
    const args = ways(world, act, waiting, parts, chosen, false).find(t => act.refuses(world, t) === null);
    if (args) out.push({ act: act.name, args, minutes: act.minutes(world, args) });
  }
  return out;
}

/** True when a job of `act` in the hand, the one being worked or one queued, holds every argument of `args`. */
function inHand(world: World, act: string, args: ActArgs): boolean {
  const jobs = [...(world.hand.current ? [world.hand.current] : []), ...world.hand.queue];
  return jobs.some(job => job.act === act && Object.keys(args).every(key => job.args[key] === args[key]));
}

/** Why no act of this name is on offer for `waiting` and the chosen `part`, said as the engine's reason. Asked only for an act `offerReadings` gave nothing for. */
export function offerRefusal(world: World, name: string, waiting: readonly WaitingReading[], part: number | null): Reason {
  if (world.ended !== null) return REASONS.runEnded;
  const act = world.rules.acts.get(name);
  if (!act) return REASONS.noSuchAct;
  const all = [...world.stations.keys()];
  // Nothing in the world would do: the act's own reason, as `whyReadings` gives it.
  if (!ways(world, act, waitingReadings(world), all, null, true).some(t => act.refuses(world, t) === null)) return act.blocked?.(world) ?? act.refuses(world, {}) ?? REASONS.notGivenWhatItNeeds;
  const chosen = part !== null && world.stations.has(part) ? part : null;
  const parts = chosen === null ? all : [chosen, ...all.filter(p => p !== chosen)];
  const tries = ways(world, act, waiting, parts, chosen, true);
  const way = tries.find(t => act.refuses(world, t) === null);
  // A way that would do, which the offers skipped: the hand already holds it, or it needs a part's port the player has not chosen.
  if (way) return inHand(world, act.name, way) ? REASONS.actInHand : REASONS.noPortNamed;
  // Something would do elsewhere, not on what the player chose: say what stops the first thing chosen.
  return act.refuses(world, tries.find(t => Object.keys(t).length > 0) ?? {}) ?? REASONS.notGivenWhatItNeeds;
}

/**
 * The placed parts an act could be issued on now, in the order they were placed: those for which a way of issuing it
 * that names the part, on what waits or on nothing, would be taken. A player chooses among them which part the act goes to.
 */
export function actTargets(world: World, name: string): number[] {
  const act = world.rules.acts.get(name);
  if (world.ended !== null || !act) return [];
  const waiting = waitingReadings(world);
  return [...world.stations.keys()].filter(id => ways(world, act, waiting, [id], id, false).some(args => args.part === id && act.refuses(world, args) === null));
}

/** Why an act with these arguments is refused now: the engine's reason, or that the hand already holds it. Null when it would be taken. */
export function actRefusal(world: World, name: string, args: ActArgs): Reason | null {
  if (world.ended !== null) return REASONS.runEnded;
  const act = world.rules.acts.get(name);
  if (!act) return REASONS.noSuchAct;
  return act.refuses(world, args) ?? (inHand(world, name, args) ? REASONS.actInHand : null);
}

/** Whether an act could be issued now, and why not when it could not. */
export interface WhyReading {
  readonly act: string;
  readonly possible: boolean;
  /** Why no arguments would do; null when the act is possible. */
  readonly reason: Reason | null;
}

/**
 * For each act, in the order of the act registry, whether any way of issuing it would be taken now,
 * and the act's reason when none would. Unlike the offers, it does not skip a thing an act in the
 * hand already names and it tries every port of every part, so it answers for the world and not for
 * what the player has chosen. When the run has ended every act is refused for that.
 */
export function whyReadings(world: World): WhyReading[] {
  const waiting = waitingReadings(world);
  const parts = [...world.stations.keys()];
  const out: WhyReading[] = [];
  for (const act of world.rules.acts.values()) {
    if (world.ended !== null) {
      out.push({ act: act.name, possible: false, reason: REASONS.runEnded });
      continue;
    }
    const tries = ways(world, act, waiting, parts, null, true);
    const possible = tries.some(t => act.refuses(world, t) === null);
    out.push({ act: act.name, possible, reason: possible ? null : (act.blocked?.(world) ?? act.refuses(world, {})) });
  }
  return out;
}

/**
 * What runs for the users: whether production is up, and the changes that have gone live. Empty when nothing is placed to serve them.
 * With `known`, production reads as the player may know it: an outage nobody has found yet reads as up.
 */
export function productionReadings(world: World, known = false): Reading[] {
  let serves = false;
  for (const station of world.stations.values()) serves ||= station.row.serves;
  if (!serves) return [];
  return [
    { key: 'production', value: down(world, known) ? 'down' : outage(world, known) > 0 ? 'degraded' : 'up' },
    { key: 'changes live', value: world.production.features },
  ];
}

/**
 * Who has an incident's current stage: `churn` finds it when no part cuts detect, `detector` is a
 * part that does, `part` works a later stage, `hand` is the player (in hand now, or `queued`), and
 * `nobody` means it waits for a response.
 */
export type Who = 'churn' | 'detector' | 'part' | 'hand' | 'queued' | 'nobody';

/** What a player may know of an open incident. Never the change or the quality field behind a defect. */
export interface IncidentReading {
  readonly id: number;
  /** The name of the stage it is in, from `STAGES`. */
  readonly stage: string;
  /** The kind of outside event that opened it; empty for a defect that fired. */
  readonly event: string;
  /** True while that event's effect is in force. */
  readonly inForce: boolean;
  /** The release that carried the fault, and the changes in it: known only once diagnosing is done; 0 before. */
  readonly release: number;
  readonly changes: number;
  /** Minutes since it opened. */
  readonly age: number;
  /** Minutes the stage takes as the parts on the board leave it. */
  readonly minutes: number;
  readonly who: Who;
  /** The kind of part named by `who`: the detector or the part working the stage; empty otherwise. */
  readonly by: string;
  /** The placed part working the stage; 0 when it is not `part`. */
  readonly part: number;
  /** Minutes left on the stage for `churn`, `detector`, `part` and a `hand` act in hand; null when no clock runs on it. */
  readonly left: number | null;
}

function whoOf(world: World, incident: Incident, minutes: number): Pick<IncidentReading, 'who' | 'by' | 'part' | 'left'> {
  if (incident.stage === 0) {
    const kind = cutter(world, 'detect');
    return { who: kind === null ? 'churn' : 'detector', by: kind ?? '', part: 0, left: Math.max(0, minutes - (world.t - incident.since)) };
  }
  if (incident.responder !== null) {
    return { who: 'part', by: world.stations.get(incident.responder)?.row.kind ?? '', part: incident.responder, left: Math.max(0, incident.until - world.t) };
  }
  const { hand } = world;
  if (hand.current?.act === 'respond' && hand.current.args.incident === incident.id) return { who: 'hand', by: '', part: 0, left: hand.current.left };
  if (hand.queue.some(job => job.act === 'respond' && job.args.incident === incident.id)) return { who: 'queued', by: '', part: 0, left: null };
  return { who: 'nobody', by: '', part: 0, left: null };
}

/** Every open incident, oldest first. With `known`, an incident a defect or a crashed deploy opened is left out until it is found. */
export function incidentReadings(world: World, known = false): IncidentReading[] {
  const out: IncidentReading[] = [];
  for (const incident of world.production.incidents.values()) {
    if (known && incident.stage === 0 && incident.outside === null) continue;
    const minutes = stageMinutes(world, incident);
    const carried = incident.stage > STAGES.indexOf('diagnose') ? (incident.defect ?? incident.crash) : null;
    out.push({
      id: incident.id,
      stage: STAGES[incident.stage]!,
      event: incident.outside ?? '',
      inForce: world.outside.effects.has(incident.id),
      release: carried?.release ?? 0,
      changes: carried?.size ?? 0,
      age: world.t - incident.opened,
      minutes,
      ...whoOf(world, incident, minutes),
    });
  }
  return out;
}

/** Something the player is told as it happens: an outside event landing, an incident opening, being found or closing, a release going live. */
export interface NewsReading {
  readonly what: 'landed' | 'opened' | 'found' | 'closed' | 'live' | 'unlocked' | 'dropped' | 'model' | 'competitor';
  /** The incident it is about; 0 for a release. */
  readonly incident: number;
  /** The kind of outside event, for `landed` and `competitor`; what happened to a model version (`new`, `notice` or `retired`), for `model`. */
  readonly event: string;
  /** The model tier a version is of, for `model`; empty otherwise. */
  readonly tier: string;
  /** The version that came out, was announced to stop or stopped, for `model`; 0 otherwise. */
  readonly version: number;
  /** The day a version was announced to stop, for `model` with `notice`; 0 otherwise. */
  readonly stop: number;
  /** The release that went live, for `live`; the release that crashed, for `found` on an incident a crashed deploy opened. 0 otherwise. */
  readonly release: number;
  /** The changes in that release. */
  readonly changes: number;
  /** Who found or closed the incident: `churn`, `hand`, or the kind of the part that did. */
  readonly by: string;
  /** Minutes an incident was open, for `closed`. */
  readonly minutes: number;
  /** The milestone reached, for `unlocked`. */
  readonly milestone: string;
  /** The kinds of part it put on the shelf, for `unlocked`, in the order of the catalog. */
  readonly parts: readonly string[];
  /** The part that took work off the board, for `dropped`; 0 otherwise. */
  readonly part: number;
  /** What it took (`ticket`, `change`), for `dropped`; empty otherwise. */
  readonly item: string;
  /** The id of the thing it took, for `dropped`; 0 otherwise. */
  readonly thing: number;
  readonly day: number;
  readonly minute: number;
}

/** The release and size of the deploy that crashed and opened incident `id`, read back from the log before index `before`; null for any other incident. */
function crashOf(events: World['log']['events'], before: number, id: number): { release: number; size: number } | null {
  for (let i = before - 1; i >= 0; i--) {
    const { kind, data } = events[i]!;
    switch (kind) {
      case 'incident':
        if (data.op === 'opened' && data.id === id) return data.crash === true ? { release: data.release as number, size: data.size as number } : null;
    }
  }
  return null;
}

/** True when the run was opened before event `before`: nothing was locked, so no milestone put anything on the shelf. */
function openBefore(events: World['log']['events'], before: number): boolean {
  for (let i = before - 1; i >= 0; i--) {
    switch (events[i]!.kind) {
      case 'open':
        return true;
    }
  }
  return false;
}

/** Everything announced from minute `since` on, oldest first. */
export function newsReadings(world: World, since: number): NewsReading[] {
  const events = world.log.events;
  let from = events.length;
  while (from > 0 && events[from - 1]!.t >= since) from--;
  const out: NewsReading[] = [];
  // The stage that ends an incident is logged just before it closes: it says who closed it.
  const last = new Map<number, string>();
  for (let i = from; i < events.length; i++) {
    const { t, kind, data } = events[i]!;
    const news = (what: NewsReading['what'], over: Partial<NewsReading>): void => {
      out.push({ what, incident: 0, event: '', tier: '', version: 0, stop: 0, release: 0, changes: 0, by: '', minutes: 0, milestone: '', parts: [], part: 0, item: '', thing: 0, day: dayOf(t), minute: minuteOfDay(t), ...over });
    };
    switch (kind) {
      case 'incident': {
        const id = data.id as number;
        switch (data.op) {
          case 'opened':
            if (typeof data.outside === 'string') news('landed', { incident: id, event: data.outside });
            else news('opened', { incident: id });
            break;
          case 'stage':
            last.set(id, data.by as string);
            if (data.stage === STAGES[0]) {
              // An incident a crashed deploy opened names its release once it is found; any other names none yet.
              const crashed = crashOf(events, i, id);
              news('found', { incident: id, by: data.by as string, ...(crashed ? { release: crashed.release, changes: crashed.size } : {}) });
            }
            break;
          case 'closed':
            news('closed', { incident: id, by: last.get(id) ?? '', minutes: data.minutes as number });
        }
        break;
      }
      case 'deploy':
        if (data.op === 'live') news('live', { release: data.id as number, changes: data.changes as number });
        break;
      case 'version':
        // A silent update (`drift`) is announced to no one.
        if (data.op === 'new' || data.op === 'notice' || data.op === 'retired') {
          news('model', { event: data.op, tier: data.tier as string, version: data.version as number, stop: data.op === 'notice' ? dayOf(data.stop as number) : 0 });
        }
        break;
      case 'competitor':
        news('competitor', { event: data.event as string });
        break;
      case 'item':
        if (data.op === 'dropped') news('dropped', { part: data.part as number, item: data.type as string, thing: data.id as number });
        break;
      case 'milestone': {
        // A milestone is announced for the parts it puts on the shelf; one on an open run, or one that unlocks nothing, is not.
        const name = data.name as string;
        const parts = [...world.rules.parts.values()].filter(row => row.unlock === name && !row.scripted).map(row => row.kind);
        if (parts.length > 0 && !openBefore(events, i)) news('unlocked', { milestone: name, parts });
      }
    }
  }
  return out;
}

/**
 * How awareness moves. The direction compares a day with the same day `days` earlier, so a sensor
 * reading it has `days` of samples to average: `perDay` of them a day (one every 30 minutes, see
 * `SENSORS.step`), which wears its noise down by the square root of their number. A move counts
 * when it is at least `share` of the count, or at least what is left of the sensor's noise after
 * that, whichever is larger. Placeholders until the balance bullet.
 */
export const TREND = { days: 7, share: 0.01, perDay: 48 } as const;

export type Trend = 'rising' | 'steady' | 'falling';

/** Which way awareness went from `before` to `now`, as a sensor of this `noise` can tell: by at least one person. */
export function trendOf(now: number, before: number, noise = 0): Trend {
  const room = Math.max(1, before * Math.max(TREND.share, noise / Math.sqrt(TREND.days * TREND.perDay)));
  return now - before > room ? 'rising' : before - now > room ? 'falling' : 'steady';
}

/** Which way awareness went over the span it names: from the start of `day - days` to the start of `day`. */
export interface TrendReading {
  readonly way: Trend;
  /** The span the way is read over, in days. */
  readonly days: number;
  /** The day it is read as of: the day of the newest sample a sensor shows. */
  readonly day: number;
}

/**
 * Which way awareness is going, as a sensor that reports the market says it, and over what span: the day of the newest
 * sample at least the sensor's lag old, against the same day `TREND.days` earlier. Null until a
 * sensor has reported the market for `TREND.days` days in a row, and while none has a sample old
 * enough. A word and its span, never the numbers it is made from.
 */
export function awarenessTrend(world: World): TrendReading | null {
  const how = sensing(world).get('market');
  if (!how || watchedDays(world) < TREND.days) return null;
  const state = sensorState(world);
  const at = state ? sensed(world, state.samples.get('market'), 'aware', how.lag, 0)?.t : world.t;
  if (at === undefined) return null;
  const day = dayOf(at);
  return { way: trendOf(awareOn(world, day), awareOn(world, day - TREND.days), how.noise), days: TREND.days, day };
}

/** The name of the act that launches the product. */
export const LAUNCH_ACT = 'launch';

/** What the player knows before a launch: what shipped since the last one, whether one is under way, and whether one could go now. */
export interface LaunchReading {
  /** Features that shipped since the last launch. */
  readonly fresh: number;
  /** Launches so far. */
  readonly launches: number;
  /** Features in the product. */
  readonly features: number;
  /** The day a launch under way ends; null while none is. */
  readonly until: number | null;
  /** Working minutes the act takes. */
  readonly minutes: number;
  /** Why a launch cannot be issued now; null when it can. */
  readonly refusal: Reason | null;
}

export function launchReading(world: World): LaunchReading {
  const under = launching(world);
  return {
    fresh: freshFeatures(world),
    launches: launchCount(world),
    features: featuresOf(world).length,
    until: under ? dayOf(world.production.launch!.until) : null,
    minutes: world.rules.acts.get(LAUNCH_ACT)?.minutes(world, {}) ?? 0,
    refusal: actRefusal(world, LAUNCH_ACT, {}),
  };
}

export type { StartRow };

/** The starts a new run may name, smallest cash first: each one's name, its cash in dollars, and whether it is in force. Always visible, like the balance; none when the rules have no ledger. */
export function startReadings(world: World): StartRow[] {
  return startRows(world);
}

/** The order work types are named in on a part's card: the way work runs through the factory. Typed by item type, so a new type cannot ship without a place. */
const WORK_ORDER: Readonly<Record<ItemType, number>> = { ticket: 0, request: 1, change: 2, release: 3 };

/** What a player may know of a part row before placing it: all from the row, but for how many of the kind are on the board. */
export interface ShelfReading {
  readonly kind: string;
  /** The work types its work inputs take, each once, in `WORK_ORDER`. */
  readonly takes: readonly ItemType[];
  /** The work types its work outputs give, each once, in `WORK_ORDER`. */
  readonly gives: readonly ItemType[];
  /** The names of its signal inputs, in port order. */
  readonly signalsIn: readonly string[];
  /** The names of its signal outputs, in port order. */
  readonly signalsOut: readonly string[];
  /** Dollars a month while it is placed. */
  readonly rent: number;
  /** The account each item it works bills, when its row bills one for each item; empty when it bills none. */
  readonly bills: string;
  /** Dollars a month it bills for each 1,000 users the factory serves; 0 for none. */
  readonly perUser: number;
  /** How many of the kind are on the board now. */
  readonly placed: number;
}

function workOf(row: PartRow, dir: 'in' | 'out'): ItemType[] {
  const types = new Set<ItemType>();
  for (const port of row.ports) if (port.dir === dir && port.carries !== 'signal') types.add(port.carries);
  return [...types].sort((a, b) => WORK_ORDER[a] - WORK_ORDER[b]);
}

/**
 * What the shelf's card says of a part row before it is placed: what it takes and gives, its signal
 * ports, its rent, the account each item it works bills, its bill for users, and how many of the kind
 * are on the board. Always visible: it reads the row and the board, never the run's hidden state.
 * A part that responds bills for each stage of an incident, not for an item, so it names no account.
 */
export function shelfReading(world: World, row: PartRow): ShelfReading {
  const signalsIn: string[] = [];
  const signalsOut: string[] = [];
  for (const port of row.ports) if (port.carries === 'signal') (port.dir === 'in' ? signalsIn : signalsOut).push(port.name);
  const perItem = row.cost > 0 || (row.perCheck?.cost ?? 0) > 0;
  let placed = 0;
  for (const station of world.stations.values()) if (station.row.kind === row.kind) placed += 1;
  return {
    kind: row.kind,
    takes: workOf(row, 'in'),
    gives: workOf(row, 'out'),
    signalsIn,
    signalsOut,
    rent: row.rent,
    bills: perItem && !row.responds ? row.account : '',
    perUser: row.perUser,
    placed,
  };
}
