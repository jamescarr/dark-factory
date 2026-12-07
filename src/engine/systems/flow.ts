/**
 * Flow: items move through the factory one game minute at a time. Everything is read from the
 * rows: how long a part works, how many items it works at once, what a queue holds, where an
 * output's wires lead. Nothing here names a part kind.
 *
 * A part with a model runs each item it finishes (see `roll.ts`): a ticket comes out as a change
 * whose quality fields are rolled, and a change worked again is rolled again. A part with a lens
 * looks at each change it finishes (see `lens.ts`): a change with a defect the lens caught leaves
 * by `failed` with a failure report; any other leaves by `done`. A part that merges marks each
 * change it finishes merged, once. A part with a lens that takes releases looks at each change in a
 * release it finishes and pulls the ones it catches back out (see `inspect`).
 *
 * A gate with a model and a `rounds` setting reworks what it fails (see `rework.ts`). Its first
 * look is at the change as the worker left it; a change it fails with rounds left goes to the head
 * of its own queue and is worked again, which rolls the change on the next attempt, helped by the
 * report it just wrote, and is looked at again. Each round pays tokens from the item's tank like
 * any pass, so a tank that runs dry gives the item up. A round that passes leaves by `done`; the
 * last round that fails leaves by `failed`.
 *
 * A part that screens requests looks at each request it finishes with its lens and turns away by
 * `failed` the injected ones it catches and the good ones it bounces (see `turnAway`). A worker
 * takes a request wired to it and works it as a small ticket; an injected one makes an injected
 * change, which a run may steer (see `injection.ts`).
 *
 * A run that finishes while other runs are in work may conflict with them, at a chance that rises with the
 * square of how many and falls with the modules of the codebase; the change it makes then carries a correctness
 * defect, and a part that sees conflicts is sure to catch it (see `conflict.ts`, `run`, `sureOf`).
 *
 * A part that plans splits each large ticket it finishes into child tickets that share a plan, and a
 * part that joins holds the changes of a plan until every piece has come (see `plan.ts`, `split`, `gather`).
 *
 * A part that gardens takes nothing in: each `every` minutes it writes itself one small ticket and works it
 * (see `garden`); the change it makes pays debt down once merged (see `debt.ts`).
 *
 * Two triggers on a part's row settings replace the player's acts (see `trigger.ts`). With
 * `dispatch` on, a part pulls a ticket or a request whenever a slot is free; off, they wait for a hand. Each
 * run a part starts on its own has the spec clarity of its `template`. A queue earlier in the
 * row's port order is served first, so work in progress (a rework) goes before a new ticket. A part
 * whose `tools` input reads a connector's number, with dispatch on and nothing queued it may start,
 * takes the next ready ticket or request out of the backlog itself (see `pull` and `tracker.ts`), or
 * posts a question about one that is too vague and takes the next (see `questions.ts`).
 *
 * Every pass a part starts on its own drains the item's token tank (see `tank.ts`). An item with
 * nothing left leaves by the part's `gave up` port; a part that discards what it finishes takes
 * it off the board. Passes made by hand drain nothing.
 *
 * Each tick runs in three passes over the stations in id order, so no item moves twice in a tick:
 * work finishes into the outputs, outputs push onto their wires by the output's rule, then parts
 * start new work. Taps read last and only report; they never touch an item. A part whose `hold`
 * input reads 1 or more starts no new work (see `signal.ts`); what it has in work finishes.
 *
 * A provider outage stops the runs of the workers on that provider, unless a gateway is placed:
 * then those runs go on at another provider, at a price and a reach the gateway's row sets (see
 * `gateway.ts`). A run that was moved keeps the lower reach when it is rolled. A run on a worker
 * with an advisor wired to it is rolled at a reach lifted toward the advisor's (see `advice.ts`). A run is
 * rolled at the reach of the model version its worker is on, with that version's shift (see `versions.ts`);
 * a worker whose version has stopped starts and finishes nothing until it is swapped.
 */
import { lifted } from '../advice';
import { byMonth, monthOf, stamp } from '../clock';
import { clashes, CONFLICT, crowding } from '../conflict';
import { removedFrom, worn } from '../drift';
import { flake, takePlant } from '../effect';
import { move, priceOf, stopped } from '../gateway';
import { held, take } from '../held';
import { arrive, discard, copyItem, heldForPlayer, load, makeItem, settle, startWork, type Outlet, type Station, type Wire } from '../factory';
import { PROTECTED } from '../check';
import { GARDEN, GARDEN_EVERY } from '../debt';
import { trafficOf } from '../incident';
import { DEBT, FULL_CLARITY, KINDS, QUALITY, SCRIPTED_TYPES, SIZES, defective, newChange, type Change, type NewItem, type Request, type ScriptedType, type Quality, type QualityField, type Release } from '../item';
import { ratesOf, SCENARIOS } from '../holdout';
import { misplans, PLAN, plansOf } from '../plan';
import { steers } from '../injection';
import { look, noted, screen, type Look } from '../lens';
import { pass, refill, release } from '../budget';
import type { ModelRow } from '../part';
import { asks } from '../questions';
import { ticketFrom } from '../request';
import { ROLL, effortOf, harder, removes, roll, type RunOf } from '../roll';
import { ROUNDS } from '../rework';
import { estimate, estimated, LEVEL as DIFFICULTY_LEVEL, meets, selected } from '../route';
import { holding } from '../signal';
import type { System } from '../system';
import { connected, nextReady } from '../tracker';
import { DISPATCH, TEMPLATE } from '../trigger';
import { versionOf } from '../versions';
import { emit, type World } from '../world';
import { park } from './questions';

/** True when an output with wires still holds items: the line behind it is stalled. */
function backedUp(station: Station): boolean {
  for (const outlet of station.outlets.values()) if (outlet.wires.length > 0 && outlet.items.length > 0) return true;
  return false;
}

interface Tally {
  /** Changes a gate failed for a defect it caught, counted once per attempt however many gates caught it. */
  caught: number;
  /** Changes with nothing caught that a lens failed anyway. */
  falsePositives: number;
  /** What gates billed for starting work. */
  gateCost: number;
  /** Changes merged, by a part or by hand. */
  merged: number;
  /** Changes merged with no hidden defect: the merges worth paying for. */
  good: number;
  /** Changes a gate that takes scenarios failed for a defect it caught, counted once per attempt. */
  holdout: number;
  /** Defects the outside planted in a change that a gate caught, counted once per attempt. */
  planted: number;
  /** Times an unprotected gate let a change through because its run removed the check. */
  removed: number;
  /** Times a protected gate failed a change again because its run tried to remove the check. */
  blocked: number;
  /** Tokens billed for runs on changes a gate failed for nothing real. */
  burned: number;
  /** Defects of a class with a permanent check that passed a part that runs them. */
  past: number;
  /** Looks made by gates that rework: one for each round of each change. */
  rounds: number;
  /** Minutes parts were held by their `hold` input, summed over parts. */
  held: number;
  /** The first minute a part was held by its `hold` input; null before then. */
  firstHeld: number | null;
  /** Runs that a gateway had moved to another provider. */
  fallback: number;
  /** Hidden defects in the changes merged, by the calendar month of the merge: what got past the gates. */
  escaped: number[];
}

/**
 * The run: the item that worked in a part with a model comes out as a change whose quality fields
 * are rolled. A ticket becomes a change with the same id on attempt 1; a change worked again is a
 * reroll on the next attempt, helped by the failure report on the attempt before it. The `run`
 * event carries everything the roll was keyed, capped and lifted by. `crowd` is the chance, fixed at the
 * start of the tick, that a run conflicts with the others in work (see `conflict.ts`).
 */
function run(world: World, id: number, model: ModelRow, entry: Station['work'][number], crowd: number): void {
  const item = world.items.get(entry.item);
  if (!item || item.type === 'release') return;
  // A worker that takes a request runs it as a ticket, as clear as the request is.
  const taken = item.type === 'request' ? ticketFrom(world.seed, item) : item;
  const prior = taken.type === 'change' ? taken : null;
  const attempt = prior ? prior.attempt + 1 : 1;
  const { difficulty, need, size, kind, modules, clarity: spec } = taken;
  const report = prior ? prior.report : null;
  const of: RunOf = { item: taken.id, attempt, difficulty: harder(difficulty, size), effort: entry.effort, clarity: entry.clarity, spec, context: entry.session.context, compactions: entry.session.compactions, loss: entry.session.loss, burden: entry.burden, aid: entry.aid, report };
  // A rework that removes the failing checks leaves the change as it was; the report it ignored rides along, hidden.
  const removing = prior !== null && report !== null && removes(world.seed, of);
  // A bad dependency puts a defect in the change that the lens it names cannot see. A rework that left the change as it was rolled nothing.
  const plant = removing ? null : takePlant(world);
  const moved = entry.reach < 1;
  const version = versionOf(world, world.stations.get(id)!);
  const reach = lifted((version?.reach ?? model.reach) * entry.reach, entry.advice);
  const rolled = removing ? prior.quality : roll(world.seed, reach === model.reach ? model : { ...model, reach }, { ...of, shift: version?.shift });
  const mixed = plant ? { ...rolled, [plant.field]: Math.min(rolled[plant.field], plant.quality) } : rolled;
  // Every piece of a wrong plan carries its fault in its fit.
  const { plan } = taken;
  const fitted = plan?.flawed ? { ...mixed, fit: Math.min(mixed.fit, PLAN.misfit) } : mixed;
  // A run that collides with the others in work leaves the change with a correctness defect; a rework that left the change as it was keeps what it had.
  const clash = removing ? prior.conflict === true : clashes(world.seed, taken.id, attempt, crowd);
  const quality = clash ? { ...fitted, correctness: Math.min(fitted.correctness, CONFLICT.correctness) } : fitted;
  const change = newChange(taken.id, quality, difficulty, size, spec, kind, attempt, need, removing ? report : undefined);
  const planted = plant ? { field: plant.field, unseenBy: plant.unseenBy } : removing ? prior.planted : undefined;
  if (planted) change.planted = planted;
  // An injected request's flag follows its work; each run may be steered by what it carried.
  if (item.injected === true) {
    change.injected = true;
    if (steers(world.seed, item.id, attempt)) change.steered = id;
  }
  if (plan) change.plan = plan;
  if (modules !== undefined) change.modules = modules;
  if (clash) change.conflict = true;
  // A gardener's change stays its own through every rework.
  if (item.type !== 'request' && item.gardened) change.gardened = true;
  world.items.set(taken.id, change);
  const data: Record<string, number | string | boolean> = {
    id: taken.id,
    part: id,
    tier: model.tier,
    attempt,
    difficulty,
    effort: entry.effort,
    clarity: entry.clarity,
    spec,
    precision: report?.attempt === attempt - 1 ? report.precision : 0,
    named: report?.attempt === attempt - 1 ? report.fields.join(' ') : '',
    planted: plant?.field ?? '',
  };
  if (removing) data.removed = true;
  if (clash) data.conflict = true;
  if (plan) {
    data.plan = plan.id;
    if (plan.flawed) data.misplanned = true;
  }
  if (moved) data.fallback = true;
  if (version) data.version = version.n;
  if (entry.advice > 0) data.advice = entry.advice;
  if (entry.burden > 1) data.burden = entry.burden;
  if (of.aid) data.aid = of.aid;
  if (entry.session.compactions > 0) data.compactions = entry.session.compactions;
  for (const field of QUALITY) data[field] = quality[field];
  emit(world, 'run', data);
}

/**
 * The refinement: the request that worked in a part that refines comes out as a ticket with the
 * same id, as clear as the part's `depth` names or as the request already was, whichever is more.
 * The refinement bills tokens and takes time like any pass, and rolls nothing.
 */
function refine(world: World, id: number, station: Station, entry: Station['work'][number]): void {
  const request = world.items.get(entry.item);
  if (request?.type !== 'request') return;
  const named = station.row.refines!.clarity[effortOf(station.settings)]!;
  const ticket = ticketFrom(world.seed, request, Math.max(request.clarity, named));
  world.items.set(request.id, ticket);
  emit(world, 'request', { op: 'refined', id: request.id, part: id, clarity: ticket.clarity });
}

/**
 * The plan: the large ticket that worked in a part that plans is gone, and `PLAN.pieces` child
 * tickets one size smaller come out in its place, as clear and as hard as it was, of the same kind and
 * answering the same need. They share a plan, which is wrong at a chance that falls with the part's reach and
 * rises as the ticket is vaguer (see `plan.ts`). The children are made first, so they are born at
 * the minute the ticket was. A ticket that is not large is left as it is. Returns true when it split one.
 */
function split(world: World, id: number, station: Station, entry: Station['work'][number]): boolean {
  const ticket = world.items.get(entry.item);
  if (ticket?.type !== 'ticket' || ticket.size !== 'large') return false;
  const { reach, tier } = station.row.model!;
  const plan = { id: ticket.id, pieces: PLAN.pieces, flawed: misplans(world.seed, ticket.id, reach, ticket.clarity) };
  const size = SIZES[SIZES.indexOf(ticket.size) - 1]!;
  emit(world, 'plan', { op: 'planned', id: ticket.id, part: id, pieces: plan.pieces, flawed: plan.flawed, tier });
  for (let piece = 0; piece < plan.pieces; piece++) {
    const child = makeItem(world, id, 'done', {
      type: 'ticket',
      difficulty: ticket.difficulty,
      size,
      clarity: ticket.clarity,
      kind: ticket.kind,
      plan,
      // The modules the plan's work adds are added once, by its first piece.
      ...(piece === 0 && ticket.modules !== undefined ? { modules: ticket.modules } : {}),
      ...(ticket.need === undefined ? {} : { need: ticket.need }),
      ...(ticket.injected ? { injected: true } : {}),
    });
    emit(world, 'item', { op: 'out', id: child, part: id, port: 'done' });
  }
  discard(world, id, ticket.id);
  return true;
}

/**
 * A part that joins takes what waits in its queue. A change of a plan is held with the others of
 * its plan; when the last piece has come, every piece goes out of `done` together, each a step of
 * correctness lower for every merge that was not one of the plan's own since it was made (see
 * `plan.ts`). A change with no plan passes at once.
 */
function gather(world: World, id: number, station: Station): void {
  const queue = station.queues.get('in')!;
  const outlet = station.outlets.get('done')!;
  const out = (item: number): void => {
    outlet.items.push(item);
    emit(world, 'item', { op: 'out', id: item, part: id, port: 'done' });
    if (outlet.wires.length === 0) release(world, item);
  };
  while (queue.items.length > 0) {
    const item = queue.items.shift()!;
    const found = world.items.get(item);
    const plan = found?.type === 'change' ? found.plan : undefined;
    if (!plan) {
      out(item);
      continue;
    }
    const group = station.pieces.get(plan.id) ?? [];
    group.push(item);
    station.pieces.set(plan.id, group);
    emit(world, 'plan', { op: 'arrived', id: plan.id, part: id, piece: item, arrived: group.length, pieces: plan.pieces });
    if (group.length < plan.pieces) continue;
    const unrelated = plansOf(world)?.open.get(plan.id)?.unrelated ?? 0;
    station.pieces.delete(plan.id);
    emit(world, 'plan', { op: 'joined', id: plan.id, part: id, pieces: group.length, unrelated });
    for (const piece of group) {
      const change = world.items.get(piece) as Change;
      if (unrelated > 0) {
        const correctness = Math.max(0, change.quality.correctness - PLAN.stale * unrelated);
        change.quality = { ...change.quality, correctness };
        emit(world, 'item', { op: 'stale', id: piece, correctness });
      }
      out(piece);
    }
  }
}

/**
 * A part that screens requests looks at a request with its lens (see `lens.ts`). An injected one it
 * catches, and a good one it bounces at its false positive rate, are turned away: the request leaves
 * by `failed` and the log says which it was. Returns true when it turned the request away.
 */
function turnAway(world: World, id: number, station: Station, request: Request): boolean {
  const { row } = station;
  const verdict = screen(world.seed, row.lens!, row.screens!.catches, row.falsePositiveRate, request);
  if (verdict === null) return false;
  emit(world, 'item', { op: 'screened', id: request.id, part: id, verdict, injected: request.injected });
  return true;
}

/**
 * What a look is sure to see in `change`: a class with a permanent check for a part that runs them,
 * the defect the outside planted for a part that runs against copies of the outside services, and the
 * correctness defect of a conflict for a part that sees conflicts.
 */
function sureOf(world: World, row: Station['row'], change: Change): ReadonlySet<QualityField> | undefined {
  const permanent = row.perCheck ? world.permanent : undefined;
  const planted = row.seesPlanted ? change.planted : undefined;
  const clash = row.seesConflicts && change.conflict === true;
  if (!planted && !clash) return permanent;
  const sure = new Set<QualityField>(permanent);
  if (planted) sure.add(planted.field);
  if (clash) sure.add('correctness');
  return sure;
}

/** The catch rates a part looks with now: its row's and its scenarios', worn by the checks removed from its lens. */
function rated(world: World, row: Station['row'], settings: Station['settings']): Quality {
  return worn(ratesOf(row, settings), removedFrom(world, row.lens!));
}

/** A gate's verdict on a change: the failure report grows by what this gate caught, and the change is failed. */
function fail(world: World, id: number, station: Station, change: Change, tally: Tally): boolean {
  const { row } = station;
  const flaky = flake(world, row.lens!);
  const guard = station.settings[PROTECTED.name];
  // The report the run removed this gate's check from, when it did.
  const removing = guard === undefined || !change.removed?.checks?.includes(row.lens!) ? undefined : change.removed;
  if (removing && guard === 0) {
    tally.removed += 1;
    emit(world, 'item', { op: 'check removed', id: change.id, part: id, attempt: change.attempt, lens: row.lens! });
    return false;
  }
  if (removing) tally.blocked += 1;
  const seen: Look = removing
    ? { fields: removing.fields, falsePositive: false }
    : look(world.seed, row.lens!, rated(world, row, station.settings), row.falsePositiveRate + flaky, change, sureOf(world, row, change));
  if (seen.fields.length === 0 && !seen.falsePositive) return false;
  if (seen.falsePositive && flaky > 0) world.outside.bounced += 1;
  const before = change.report?.attempt === change.attempt ? change.report : null;
  const named = noted(change, row.precision, seen, guard === undefined ? undefined : row.lens!, id);
  if (seen.fields.length > 0 && !before?.fields.length) tally.caught += 1;
  if (seen.fields.length > 0 && row.settings.some(s => s.name === SCENARIOS.name)) tally.holdout += 1;
  if (change.planted && seen.fields.includes(change.planted.field) && !before?.fields.includes(change.planted.field)) tally.planted += 1;
  if (seen.falsePositive && !before) tally.falsePositives += 1;
  const data: Record<string, number | string | boolean> = {
    op: 'caught',
    id: change.id,
    part: id,
    attempt: change.attempt,
    precision: change.report!.precision,
    falsePositive: seen.falsePositive,
  };
  if (removing) data.blocked = true;
  // The first gate to name the correctness defect of a conflicting change caught the conflict.
  if (change.conflict && seen.fields.includes('correctness') && !before?.fields.includes('correctness')) data.conflict = true;
  for (const field of QUALITY) data[field] = named.has(field);
  emit(world, 'item', data);
  return true;
}

/**
 * A part with a lens that takes releases looks at every change in the release it finishes, with the
 * lens's own draws. A change it sees, or fails for nothing real, is pulled out: it is no longer
 * merged, it leaves by `failed` with a failure report, and the rest of the release goes on by
 * `done`. A release with nothing left is discarded.
 */
function inspect(world: World, id: number, station: Station, shipped: Release, tally: Tally): void {
  const { row } = station;
  const flaky = flake(world, row.lens!);
  const kept: Change[] = [];
  const failed = station.outlets.get('failed')!;
  for (const change of shipped.changes) {
    const seen = look(world.seed, row.lens!, rated(world, row, station.settings), row.falsePositiveRate + flaky, change, sureOf(world, row, change));
    if (seen.fields.length === 0 && !seen.falsePositive) {
      kept.push(change);
      continue;
    }
    if (seen.falsePositive && flaky > 0) world.outside.bounced += 1;
    const named = noted(change, row.precision, seen, undefined, id);
    if (seen.fields.length > 0) tally.caught += 1;
    else tally.falsePositives += 1;
    if (seen.fields.length > 0 && row.settings.some(s => s.name === SCENARIOS.name)) tally.holdout += 1;
    if (change.planted && seen.fields.includes(change.planted.field)) tally.planted += 1;
    change.merged = false;
    world.items.set(change.id, change);
    failed.items.push(change.id);
    emit(world, 'item', { op: 'pulled', id: change.id, release: shipped.id, part: id });
    const data: Record<string, number | string | boolean> = {
      op: 'caught',
      id: change.id,
      part: id,
      attempt: change.attempt,
      precision: change.report!.precision,
      falsePositive: seen.falsePositive,
    };
    if (change.conflict && seen.fields.includes('correctness')) data.conflict = true;
    for (const field of QUALITY) data[field] = named.has(field);
    emit(world, 'item', data);
    emit(world, 'item', { op: 'out', id: change.id, part: id, port: 'failed' });
    if (failed.wires.length === 0) release(world, change.id);
  }
  if (kept.length === 0) {
    discard(world, id, shipped.id);
    return;
  }
  if (kept.length < shipped.changes.length) world.items.set(shipped.id, { ...shipped, changes: kept });
  station.outlets.get('done')!.items.push(shipped.id);
  emit(world, 'item', { op: 'out', id: shipped.id, part: id, port: 'done' });
}

/**
 * A change that a gate failed for nothing real is run again: that run bills tokens that went to
 * nothing. Counted when the run starts, wherever it starts.
 */
function burn(world: World, tally: Tally, part: number, id: number, tokens: number): void {
  const station = world.stations.get(part);
  const item = world.items.get(id);
  if (!station?.row.model || item?.type !== 'change' || item.report?.attempt !== item.attempt || item.report.fields.length > 0) return;
  tally.burned += tokens;
}

/**
 * The output a finished item that no gate failed leaves by: `done`, unless the row switches (by its
 * `select` input) or estimates (by its guess at the ticket's difficulty, which the log carries
 * beside whether the guess and the truth fall on the same side of the level; see `route.ts`).
 */
function leave(world: World, id: number, station: Station, item: number): string {
  const { row, settings } = station;
  if (row.switches) return selected(station.signals);
  if (!row.estimates) return 'done';
  const found = world.items.get(item)!;
  const difficulty = found.type === 'release' || found.type === 'request' ? 0 : found.difficulty;
  const level = settings[DIFFICULTY_LEVEL.name] ?? DIFFICULTY_LEVEL.value;
  const guess = estimate(world.seed, row.estimates.noise, item, id, difficulty);
  const port = estimated(guess, level);
  emit(world, 'item', { op: 'estimated', id: item, part: id, port, estimate: guess, level, misrouted: (difficulty >= level) !== (guess >= level) });
  return port;
}

/** Counts the hidden defects of a change at the minute it is merged, and a merge with none as a good one. */
function escape(world: World, tally: Tally, t: number, id: number): void {
  const change = world.items.get(id);
  if (change?.type !== 'change') return;
  const month = monthOf(t);
  const defects = QUALITY.filter(field => defective(change.quality, field)).length;
  tally.escaped[month] = (tally.escaped[month] ?? 0) + defects;
  if (defects === 0) tally.good += 1;
}

function finish(world: World, id: number, station: Station, tally: Tally, crowd: number): void {
  const { work, row } = station;
  for (let i = 0; i < work.length; ) {
    const entry = work[i]!;
    if (entry.until > world.t) {
      i++;
      continue;
    }
    work.splice(i, 1);
    if (row.drops) {
      emit(world, 'item', { op: 'dropped', id: entry.item, part: id, type: world.items.get(entry.item)?.type ?? '' });
      discard(world, id, entry.item);
      continue;
    }
    // A gate with a model looks at the change as it came, and works it again only in the rounds after the first.
    if (row.refines) refine(world, id, station, entry);
    else if (row.plans) {
      if (split(world, id, station, entry)) continue;
    } else if (row.model && (row.role !== 'gate' || entry.round > 1)) run(world, id, row.model, entry, crowd);
    const item = world.items.get(entry.item);
    if (item?.type === 'release' && row.lens !== null && station.outlets.has('failed')) {
      inspect(world, id, station, item, tally);
      continue;
    }
    const change = item?.type === 'change' ? item : null;
    const turned = item?.type === 'request' && row.screens !== null && turnAway(world, id, station, item);
    const failed = turned || (change !== null && row.lens !== null && station.outlets.has('failed') && fail(world, id, station, change, tally));
    const rounds = station.settings[ROUNDS.name];
    if (rounds !== undefined && change) tally.rounds += 1;
    if (failed && rounds !== undefined && entry.round < rounds) {
      station.rounds.set(entry.item, entry.round + 1);
      station.queues.get('in')!.items.unshift(entry.item);
      emit(world, 'item', { op: 'round', id: entry.item, part: id, round: entry.round + 1 });
      continue;
    }
    station.rounds.delete(entry.item);
    const port = failed ? 'failed' : leave(world, id, station, entry.item);
    const outlet = station.outlets.get(port);
    outlet?.items.push(entry.item);
    emit(world, 'item', { op: 'out', id: entry.item, part: id, port });
    if (change && !failed && row.perCheck) {
      for (const field of world.permanent) if (defective(change.quality, field)) tally.past += 1;
    }
    let merged = false;
    if (change && !failed && row.merges && !change.merged) {
      merged = true;
      change.merged = true;
      emit(world, 'item', { op: 'merged', id: change.id, part: id });
    }
    // Done, or held for the player: what is left of the item's tank goes back to the root.
    if (merged || outlet?.wires.length === 0) release(world, entry.item);
  }
}

/** True when the wire's queue has room for one more. */
function room(world: World, wire: Wire): boolean {
  const queue = world.stations.get(wire.to)?.queues.get(wire.toPort);
  return queue !== undefined && queue.items.length < queue.size;
}

function deliver(world: World, from: number, wire: Wire, item: number): void {
  const station = world.stations.get(wire.to)!;
  station.queues.get(wire.toPort)!.items.push(item);
  station.received += 1;
  wire.carried += 1;
  emit(world, 'item', { op: 'queued', id: item, part: wire.to, port: wire.toPort, wire: wire.id, from });
  arrive(world, wire.to, station, item);
}

/** Sends the item at the head of the outlet by the outlet's rule. False when it has to wait. */
function send(world: World, id: number, outlet: Outlet, port: string): boolean {
  const { wires } = outlet;
  const item = outlet.items[0]!;
  switch (outlet.rule) {
    case 'first free': {
      const wire = wires.find(w => room(world, w));
      if (!wire) return false;
      outlet.items.shift();
      deliver(world, id, wire, item);
      return true;
    }
    case 'in turn': {
      const wire = wires[outlet.turn]!;
      if (!room(world, wire)) return false;
      outlet.items.shift();
      deliver(world, id, wire, item);
      outlet.turn = (outlet.turn + 1) % wires.length;
      return true;
    }
    case 'by condition': {
      const found = world.items.get(item)!;
      const wire = wires.find(w => meets(found, w.condition) && room(world, w));
      if (!wire) return false;
      outlet.items.shift();
      deliver(world, id, wire, item);
      return true;
    }
    case 'copy to each': {
      if (!wires.every(w => room(world, w))) return false;
      outlet.items.shift();
      wires.forEach((wire, i) => deliver(world, id, wire, i === 0 ? item : copyItem(world, item, id, port)));
      return true;
    }
  }
}

function scripted(type: ScriptedType, settings: Readonly<Record<string, number>>): NewItem {
  const difficulty = settings.difficulty!;
  const size = SIZES[settings.size!]!;
  const kind = KINDS[settings.kind!]!;
  const answers = settings.need! >= 0 ? { need: settings.need! } : {};
  // Only debt work splits the codebase.
  const splits = kind === DEBT && settings.modules! > 0 ? { modules: settings.modules! } : {};
  // Work a layout feeds in was written whole.
  const clarity = FULL_CLARITY;
  switch (type) {
    case 'ticket':
      return { type, difficulty, size, clarity, kind, ...splits, ...answers };
    case 'change': {
      const quality = Object.fromEntries(QUALITY.map(field => [field, settings[field]!])) as unknown as Quality;
      return { type, difficulty, size, clarity, kind, quality, ...splits, ...answers };
    }
    case 'release':
      return { type };
  }
}

function push(world: World, id: number, port: string, outlet: Outlet): void {
  while (outlet.items.length > 0 && outlet.wires.length > 0) if (!send(world, id, outlet, port)) return;
}

/** What a tap on a part reads: the users a part that serves carries, else the items the part holds. */
function reading(world: World, station: Station): number {
  return station.row.serves ? trafficOf(world) : load(station);
}

/** Each tap reads its target and, when the reading changed, sends it. A tap changes nothing in the flow. */
function listen(world: World): void {
  for (const tap of world.taps.values()) {
    const value = tap.on === 'part' ? reading(world, world.stations.get(tap.target)!) : world.wires.get(tap.target)!.carried;
    if (value === tap.sent) continue;
    tap.sent = value;
    settle(world, tap.to, tap.toPort);
    emit(world, 'signal', { tap: tap.id, part: tap.to, port: tap.toPort, value });
  }
}

/** Items received by each part a work wire leads into, in part order; `0` when no wire leads anywhere. */
function received(world: World): string {
  const ids = new Set<number>();
  for (const wire of world.wires.values()) if (wire.carries !== 'signal') ids.add(wire.to);
  if (ids.size === 0) return '0';
  return [...ids]
    .sort((a, b) => a - b)
    .map(id => world.stations.get(id)!.received)
    .join(' ');
}

function emitScripted(world: World, id: number, station: Station): void {
  const { settings, row } = station;
  if (station.made >= settings.count! || world.t - station.last < settings.every!) return;
  const type = SCRIPTED_TYPES[settings.item!];
  const port = row.ports.find(p => p.dir === 'out' && p.carries === type);
  if (!type || !port) return;
  const item = makeItem(world, id, port.name, scripted(type, settings));
  // A scripted change that counts as merged is marked and announced the way a merge part does it.
  const change = world.items.get(item)!;
  if (change.type === 'change' && settings.merged === 1) {
    change.merged = true;
    emit(world, 'item', { op: 'merged', id: item, part: id });
  }
  station.made += 1;
  station.last = world.t;
}

/** An item that gave up leaves by the part's `gave up` port. When nothing is wired to take it, the player holds it and its tank goes back to the root. */
function giveUp(world: World, id: number, station: Station, item: number): void {
  const outlet = station.outlets.get('gave up')!;
  station.rounds.delete(item);
  outlet.items.push(item);
  world.tanks.gaveUp += 1;
  emit(world, 'item', { op: 'gave up', id: item, part: id });
  if (outlet.wires.length === 0) release(world, item);
}

/**
 * A part whose `tools` input reads a connector's number, with nothing of its own queued that it may
 * start, takes the next ready item out of the backlog, by its `order` (see `tracker.ts`), when that
 * item can pay for the pass (see `budget.ts`); one that cannot waits where it is. The run starts as
 * a run from the part's own trigger does. An item the part would ask about (see `questions.ts`) is
 * parked with a question instead, and the part goes on to the next ready item. Returns true when it
 * started a run.
 */
function pull(world: World, id: number, station: Station, clarity: number): boolean {
  for (let item = nextReady(world, held(world), station); item !== null; item = nextReady(world, held(world), station)) {
    if (asks(world, station, item)) {
      park(world, id, station, item);
      continue;
    }
    const price = priceOf(world, station, clarity);
    if (pass(world, id, station, item.id, price.rate, price.advice) !== 'paid') return false;
    take(world, item.id);
    station.pulled[KINDS.indexOf(item.kind)]! += 1;
    emit(world, 'item', { op: 'taken', id: item.id, part: id, kind: item.kind });
    startWork(world, id, station, item.id, clarity, true);
    return true;
  }
  return false;
}

/**
 * A part that gardens fires each `every` minutes, when it has a free place: it writes itself one
 * small ticket of kind debt, as clear as a ticket the player wrote and marked as its own, and starts
 * work on it as a part does on a ticket it takes (see `start`). The ticket is made only once the
 * pass is paid for, so a part that cannot pay tries again next minute and leaves no ticket behind.
 */
function garden(world: World, id: number, station: Station): void {
  const { row, settings, work } = station;
  if (work.length >= row.capacity || world.t - station.last < settings[GARDEN_EVERY.name]!) return;
  const clarity = station.settings[TEMPLATE.name] ?? ROLL.wiredClarity;
  const price = priceOf(world, station, clarity);
  // Nothing else takes an item id between here and `makeItem`, so the ticket will have this number.
  const next = world.nextItemId;
  if (pass(world, id, station, next, price.rate, price.advice) !== 'paid') return;
  const ticket = makeItem(world, id, 'done', { type: 'ticket', difficulty: GARDEN.difficulty, size: SIZES[0], clarity: FULL_CLARITY, kind: DEBT, gardened: true }, false);
  startWork(world, id, station, ticket, clarity, true);
  station.made += 1;
  station.last = world.t;
}

/**
 * Starts what the part may: the first queue, in the row's port order, whose head can pay for the
 * pass (see `budget.ts`), a ticket or a request only while dispatch is on. A head that cannot pay yet waits and
 * the next queue is tried; a head with nothing left gives up and takes no slot.
 */
function start(world: World, id: number, station: Station, tally: Tally): void {
  const { row, work } = station;
  const clarity = station.settings[TEMPLATE.name] ?? ROLL.wiredClarity;
  const dispatching = station.settings[DISPATCH.name] !== 0;
  // A deploying part takes its changes in a deploy, never one at a time.
  for (let moved = true; moved && !row.deploys && work.length < row.capacity; ) {
    moved = false;
    for (const port of row.ports) {
      if (port.dir !== 'in' || ((port.carries === 'ticket' || port.carries === 'request') && !dispatching)) continue;
      const queue = station.queues.get(port.name)!;
      const item = queue.items[0];
      if (item === undefined) continue;
      const price = priceOf(world, station, clarity);
      const verdict = pass(world, id, station, item, price.rate, price.advice);
      if (verdict === 'wait') continue;
      queue.items.shift();
      if (verdict === 'gave up') giveUp(world, id, station, item);
      else {
        const tokens = startWork(world, id, station, item, clarity, true);
        if (row.role === 'gate') tally.gateCost += tokens;
      }
      moved = true;
      break;
    }
    if (!moved && dispatching && connected(station)) moved = pull(world, id, station, clarity);
  }
}

export const flow: System<Tally> = {
  name: 'flow',
  tuning: ROLL,
  init: () => ({ caught: 0, falsePositives: 0, gateCost: 0, holdout: 0, merged: 0, good: 0, planted: 0, removed: 0, blocked: 0, burned: 0, past: 0, held: 0, firstHeld: null, rounds: 0, fallback: 0, escaped: [] }),
  on(world, tally, event) {
    switch (event.kind) {
      case 'item':
        if (event.data.op === 'merged') {
          tally.merged += 1;
          escape(world, tally, event.t, event.data.id as number);
        } else if (event.data.op === 'started') burn(world, tally, event.data.part as number, event.data.id as number, event.data.tokens as number);
        return;
      case 'run':
        if (event.data.fallback) tally.fallback += 1;
    }
  },
  tick(world, tally) {
    refill(world);
    for (const station of world.stations.values()) move(world, station);
    const crowd = crowding(world);
    for (const [id, station] of world.stations) {
      // A halted part's work waits where it is: its clock does not run.
      if (stopped(world, station)) for (const entry of station.work) entry.until += 1;
      else finish(world, id, station, tally, crowd);
    }
    for (const [id, station] of world.stations) for (const [port, outlet] of station.outlets) push(world, id, port, outlet);
    for (const [id, station] of world.stations) {
      const held = holding(station);
      if (held) {
        tally.held += 1;
        tally.firstHeld ??= world.t;
      }
      if (held || backedUp(station) || stopped(world, station)) continue;
      if (station.row.scripted) emitScripted(world, id, station);
      if (station.row.joins) gather(world, id, station);
      if (station.row.gardens) garden(world, id, station);
      start(world, id, station, tally);
    }
    listen(world);
  },
  readings: (world, tally) => [
    { key: 'held for player', value: `${heldForPlayer(world)} of ${world.items.size}` },
    { key: 'received', value: received(world) },
    { key: 'caught', value: tally.caught },
    { key: 'false positives', value: tally.falsePositives },
    { key: 'gate cost', value: tally.gateCost },
    { key: 'merged', value: tally.merged },
    { key: 'checks removed', value: tally.removed },
    { key: 'removals blocked', value: tally.blocked },
    { key: 'tokens burned by false positives', value: tally.burned },
    { key: 'defects past a permanent check', value: tally.past },
    { key: 'evaluator rounds', value: tally.rounds },
    { key: 'caught by holdout', value: tally.holdout },
    { key: 'planted defects caught', value: tally.planted },
    { key: 'minutes held', value: tally.held },
    { key: 'first held', value: tally.firstHeld === null ? 'never' : stamp(tally.firstHeld) },
    { key: 'cost per merge', value: tally.merged === 0 ? 0 : Math.round((world.money.cost / tally.merged) * 100) / 100 },
    { key: 'cost per good merge', value: tally.good === 0 ? 'none' : Math.round((world.money.cost / tally.good) * 100) / 100 },
    { key: 'runs on fallback', value: tally.fallback },
    { key: 'escaped by month', value: byMonth(world.t, tally.escaped) },
  ],
};
