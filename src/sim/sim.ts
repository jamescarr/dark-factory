/**
 * The simulator: a fixed one-minute tick, no DOM, deterministic for a given seed and factory.
 *
 * The factory is a graph of parts and wires (`./graph`): work leaves the backlog, is built by a
 * WORKERS part, passes whatever gates the wires lead it through, and merges into main. A gate
 * that catches something sends the change back to the worker that built it; past the retry cap
 * the item is blocked until a human unblocks it. Whatever escapes either turns main red
 * (post-merge CI) or ships and may mature into an incident.
 */
import { draw, hash32, mulberry32, P } from './rng';
import { specFor, type Demand } from './demand';
import { compile, envsOf, type FactoryGraph, type FactoryNode, type NodeKind, type NodeOf, type Plan } from './graph';
import {
  changeSatisfaction,
  TUNING,
  type Change,
  type Defect,
  type Gate,
  type Tier,
  type WorkClass,
  type WorkSpec,
} from './model';

export type StationId = Exclude<NodeKind, 'router'>;
export type Place = StationId | 'blocked' | 'merged' | 'dropped';
export type WorkTask = 'build' | 'rework' | 'rebase';
export type HumanTaskKind = 'review' | 'unblock' | 'incident';
export type CatchKind = Defect | 'drift';
export type WaitReason =
  | 'dependency'
  | 'wip limit'
  | 'budget'
  | 'environment'
  | 'human busy'
  | 'attention'
  | 'blocked'
  | 'red main'
  | 'merge queue';

export interface Item {
  readonly id: number;
  readonly spec: WorkSpec;
  /** Part of the demand stream, as opposed to a fix or an incident follow-up. */
  readonly demanded: boolean;
  readonly urgent: boolean;
  /** Id of the merged change whose red main this item fixes; 0 if none. */
  readonly fixFor: number;
  readonly openedAt: number;
  place: Place;
  /** Id of the part the item is at; '' when blocked, merged or dropped. */
  at: string;
  /** Id of the WORKERS part that last built it; '' before the first build. */
  worker: string;
  /** The model tier that built the current change; null before the first build. */
  tier: Tier | null;
  /** Waiting in a queue (false) or being worked on (true). */
  active: boolean;
  workTask: WorkTask;
  /** Minutes left on, and total length of, the current job. */
  left: number;
  total: number;
  attempt: number;
  guided: boolean;
  unblocks: number;
  ciFlakes: number;
  ciRuns: number;
  rebases: number;
  /** Merge sequence number the workspace was cut from. */
  base: number;
  change: Change | null;
  /** After a rebase only the test gates run again. */
  recheck: boolean;
  mergedAt: number;
  blockedReason: string;
  /** Last gate that caught it, for the view. */
  lastCatch: Gate | null;
}

export interface HumanTask {
  kind: HumanTaskKind;
  item: Item;
  queuedAt: number;
}

/** Items at one WORKERS, LOCAL CHECKS, CI or REVIEW AGENT part. WORKERS and CI only use `active`. */
export interface Lane {
  readonly queue: Item[];
  readonly active: Item[];
}

export interface SimEvent {
  t: number;
  type:
    | 'arrive'
    | 'release'
    | 'start'
    | 'catch'
    | 'flake'
    | 'block'
    | 'unblock'
    | 'drop'
    | 'rebase'
    | 'merge'
    | 'red'
    | 'green'
    | 'escape'
    | 'incident'
    | 'budget-stop'
    | 'shift-end';
  id: number;
  station?: StationId | 'human';
  detail?: string;
}

export interface EconomyOptions {
  users: number;
  revenuePerUser: number;
  budgetFloor: number;
  /** Users gained per unit of delivered value. */
  userGain: number;
  /** Share of users lost every shift regardless. */
  baseChurn: number;
  /** Extra churn when the backlog is full of stale requests. */
  staleChurn: number;
  staleAgeMinutes: number;
  /** Stale items at which staleChurn applies in full. */
  staleNorm: number;
  /** Share of users lost per incident. */
  incidentChurn: number;
}

export const DEFAULT_ECONOMY: EconomyOptions = {
  users: 30,
  revenuePerUser: 4,
  budgetFloor: 60,
  userGain: 1,
  baseChurn: 0.04,
  staleChurn: 0.06,
  staleAgeMinutes: TUNING.shiftMinutes * 1.5,
  staleNorm: 20,
  incidentChurn: 0.08,
};

export interface SimOptions {
  graph: FactoryGraph;
  demand: Demand;
  seed: number;
  /** Fixed token budget per shift when there is no economy. */
  budgetPerShift?: number;
  economy?: EconomyOptions;
  log?: boolean;
}

/** Counters for one shift. */
export interface ShiftStats {
  shift: number;
  merged: number;
  mergedDemanded: number;
  leadTimes: number[];
  newlyBlocked: number;
  dropped: number;
  redMinutes: number;
  tokens: number;
  budget: number;
  attentionSpent: number;
  attentionCap: number;
  unblocks: number;
  incidentsHandled: number;
  incidents: number;
  escapes: number;
  catches: Record<Gate, number>;
  rebases: number;
  budgetStopAt: number;
  wait: Record<WaitReason, number>;
  value: number;
  satisfactionSum: number;
  usersStart: number;
  usersGained: number;
  usersLost: number;
  /** The parts of usersLost due to stale requests and to incidents; the rest is everyday churn. Display only. */
  usersLostStale: number;
  usersLostIncidents: number;
  /** Backlog and blocked items older than the economy's staleAgeMinutes at the close. */
  staleEnd: number;
  usersEnd: number;
  backlogEnd: number;
  inFlightEnd: number;
  blockedEnd: number;
}

/** Counters for the whole run. */
export interface RunTotals {
  tokens: number;
  attention: number;
  merged: number;
  mergedDemanded: number;
  demandedArrived: number;
  demandedLeadTimes: number[];
  demandedSatisfaction: number;
  dropped: number;
  blocks: number;
  escapes: number;
  incidents: number;
  redMinutes: number;
  redEpisodes: number[];
  fixMerges: number;
  changeFails: number;
  reworkRounds: number;
  rebases: number;
  catches: Record<Gate, Record<CatchKind, number>>;
}

const zeroKinds = (): Record<CatchKind, number> => ({ none: 0, minor: 0, major: 0, drift: 0 });

const GATE_PURPOSE = { checks: P.Checks, ci: P.Ci, review: P.Review, human: P.Human } as const;
const DYNAMIC_ID_BASE = 1_000_000;
const LANE_KINDS = ['work', 'checks', 'ci', 'review'] as const;

export class Sim {
  /** The layout being run. Replaced whole by `setGraph`. */
  plan: Plan;
  readonly demand: Demand;
  readonly seed: number;
  readonly economy: EconomyOptions | null;
  readonly budgetPerShift: number;

  /** Current minute. Shift k covers [k * shiftMinutes, (k + 1) * shiftMinutes). */
  t = 0;
  shift = -1;

  readonly items = new Map<number, Item>();
  readonly backlog: Item[] = [];
  /** One lane per live WORKERS, LOCAL CHECKS, CI and REVIEW AGENT part, by id. */
  readonly lanes = new Map<string, Lane>();
  readonly humanQueue: HumanTask[] = [];
  humanActive: HumanTask | null = null;
  humanLeft = 0;
  readonly mergeQueue: Item[] = [];
  mergeActive: Item | null = null;
  readonly blocked: Item[] = [];

  inFlight = 0;
  mergeSeq = 0;
  readonly mergedFootprints: number[][] = [];
  readonly redCauses = new Set<number>();
  redSince = -1;
  users: number;
  budget = 0;
  spent = 0;
  attention = 0;

  readonly totals: RunTotals;
  current: ShiftStats;
  readonly reports: ShiftStats[] = [];
  readonly log: SimEvent[] | null;

  private pendingArrivals: WorkSpec[] = [];
  private arrivalCursor = 0;
  private readonly incidents: { at: number; cause: number }[] = [];
  private nextDynamicId = DYNAMIC_ID_BASE;
  private budgetStopped = false;

  constructor(opts: SimOptions) {
    this.plan = compile(opts.graph);
    this.addLanes();
    this.demand = opts.demand;
    this.seed = opts.seed;
    this.economy = opts.economy ?? null;
    this.budgetPerShift = opts.budgetPerShift ?? 500;
    this.users = this.economy?.users ?? 0;
    this.log = opts.log ? [] : null;
    this.totals = {
      tokens: 0,
      attention: 0,
      merged: 0,
      mergedDemanded: 0,
      demandedArrived: 0,
      demandedLeadTimes: [],
      demandedSatisfaction: 0,
      dropped: 0,
      blocks: 0,
      escapes: 0,
      incidents: 0,
      redMinutes: 0,
      redEpisodes: [],
      fixMerges: 0,
      changeFails: 0,
      reworkRounds: 0,
      rebases: 0,
      catches: { checks: zeroKinds(), ci: zeroKinds(), review: zeroKinds(), human: zeroKinds() },
    };
    this.current = this.freshStats(0);
    this.beginShift(0);
  }

  get mainRed(): boolean {
    return this.redCauses.size > 0;
  }

  get shiftMinute(): number {
    return this.t - this.shift * TUNING.shiftMinutes;
  }

  /**
   * Run another layout from this minute on. Throws, and changes nothing, on an invalid layout.
   * Items at parts that survive stay put and follow the new wires when they finish. Work at a
   * removed WORKERS part goes back to the front of the backlog; changes at a removed gate move on
   * along that gate's old output when it is still live, else back to the backlog as well.
   */
  setGraph(graph: FactoryGraph): void {
    const next = compile(graph);
    const prev = this.plan;
    this.plan = next;
    const gone = (id: string) => !next.live.has(id) || next.nodes.get(id)!.kind !== prev.nodes.get(id)!.kind;
    const detached: [Item, FactoryNode][] = [];
    for (const [id, lane] of this.lanes) {
      if (!gone(id)) continue;
      this.lanes.delete(id);
      const from = prev.nodes.get(id)!;
      for (const item of lane.queue) detached.push([item, from]);
      for (const item of lane.active) detached.push([item, from]);
    }
    const human = prev.of('human')[0];
    if (human && gone(human.id)) {
      if (this.humanActive?.kind === 'review') {
        detached.push([this.humanActive.item, human]);
        this.humanActive = null;
      }
      const reviews = this.humanQueue.filter(task => task.kind === 'review');
      removeAll(this.humanQueue, reviews);
      for (const task of reviews) detached.push([task.item, human]);
    }
    this.addLanes();
    const back: Item[] = [];
    for (const [item, from] of detached) {
      const to = from.kind === 'work' ? undefined : prev.next(from.id, 'out');
      if (to !== undefined && next.live.has(to)) this.enter(item, to);
      else back.push(item);
    }
    this.requeue(back);
    for (const item of this.backlog) item.at = next.backlog.id;
    for (const item of this.mergeQueue) item.at = next.merge.id;
    if (this.mergeActive) this.mergeActive.at = next.merge.id;
  }

  private addLanes(): void {
    for (const kind of LANE_KINDS) {
      for (const node of this.plan.of(kind)) if (!this.lanes.has(node.id)) this.lanes.set(node.id, { queue: [], active: [] });
    }
  }

  /** Advance one minute. */
  step(): void {
    this.admitArrivals();
    this.matureIncidents();
    this.dispatch();
    this.advance();
    this.accountWaits();
    this.t++;
    if (this.t % TUNING.shiftMinutes === 0) {
      this.endShift();
      this.beginShift(this.shift + 1);
    }
  }

  /** Run to the end of the current shift and return its report. */
  runShift(): ShiftStats {
    const shift = this.shift;
    while (this.shift === shift) this.step();
    return this.reports[this.reports.length - 1]!;
  }

  /** True when no demanded work, follow-up, or pending incident remains. */
  get idle(): boolean {
    return this.inFlight === 0 && this.backlog.length === 0 && this.incidents.length === 0 && this.arrivalCursor >= this.pendingArrivals.length;
  }

  // ---------- shifts ----------

  private freshStats(shift: number): ShiftStats {
    return {
      shift,
      merged: 0,
      mergedDemanded: 0,
      leadTimes: [],
      newlyBlocked: 0,
      dropped: 0,
      redMinutes: 0,
      tokens: 0,
      budget: 0,
      attentionSpent: 0,
      attentionCap: 0,
      unblocks: 0,
      incidentsHandled: 0,
      incidents: 0,
      escapes: 0,
      catches: { checks: 0, ci: 0, review: 0, human: 0 },
      rebases: 0,
      budgetStopAt: -1,
      wait: {
        dependency: 0,
        'wip limit': 0,
        budget: 0,
        environment: 0,
        'human busy': 0,
        attention: 0,
        blocked: 0,
        'red main': 0,
        'merge queue': 0,
      },
      value: 0,
      satisfactionSum: 0,
      usersStart: this.users,
      usersGained: 0,
      usersLost: 0,
      usersLostStale: 0,
      usersLostIncidents: 0,
      staleEnd: 0,
      usersEnd: this.users,
      backlogEnd: 0,
      inFlightEnd: 0,
      blockedEnd: 0,
    };
  }

  private beginShift(shift: number): void {
    this.shift = shift;
    this.current = this.freshStats(shift);
    const eco = this.economy;
    this.budget = eco ? eco.budgetFloor + this.users * eco.revenuePerUser : this.budgetPerShift;
    this.spent = 0;
    this.budgetStopped = false;
    // An incident handled into debt last shift comes out of this one, up to one whole shift.
    this.attention = TUNING.attentionPerShift + Math.max(-TUNING.attentionPerShift, Math.min(0, this.attention));
    this.current.budget = this.budget;
    this.current.attentionCap = this.attention;
    let envs = 0;
    for (const node of this.plan.of('checks')) envs += envsOf(node, this.plan.backlog.wip);
    this.charge(Math.max(0, envs - 1) * TUNING.envDollarsPerShift);
    this.pendingArrivals = this.demand.arrivals(shift, this.users);
    this.arrivalCursor = 0;
  }

  private endShift(): void {
    const s = this.current;
    const eco = this.economy;
    if (eco) {
      const isStale = (i: Item) => this.t - i.openedAt > eco.staleAgeMinutes;
      const stale = this.backlog.filter(isStale).length + this.blocked.filter(isStale).length;
      s.usersGained = eco.userGain * s.value;
      s.usersLost =
        this.users * (eco.baseChurn + eco.staleChurn * Math.min(1, stale / eco.staleNorm)) +
        this.users * Math.min(1, eco.incidentChurn * s.incidents);
      s.staleEnd = stale;
      s.usersLostStale = this.users * eco.staleChurn * Math.min(1, stale / eco.staleNorm);
      s.usersLostIncidents = this.users * Math.min(1, eco.incidentChurn * s.incidents);
      this.users = Math.max(0, this.users + s.usersGained - s.usersLost);
    }
    s.usersEnd = this.users;
    s.backlogEnd = this.backlog.length;
    s.inFlightEnd = this.inFlight;
    s.blockedEnd = this.blocked.length;
    this.reports.push(s);
    this.emit('shift-end', 0, undefined, String(s.shift));
  }

  // ---------- arrivals and incidents ----------

  private admitArrivals(): void {
    const list = this.pendingArrivals;
    while (this.arrivalCursor < list.length && list[this.arrivalCursor]!.at <= this.t) {
      const spec = list[this.arrivalCursor++]!;
      this.totals.demandedArrived++;
      this.addItem(spec, true, false, 0);
    }
  }

  private addItem(spec: WorkSpec, demanded: boolean, urgent: boolean, fixFor: number): Item {
    const item: Item = {
      id: spec.id,
      spec,
      demanded,
      urgent,
      fixFor,
      openedAt: this.t,
      place: 'backlog',
      at: this.plan.backlog.id,
      worker: '',
      tier: null,
      active: false,
      workTask: 'build',
      left: 0,
      total: 0,
      attempt: 0,
      guided: false,
      unblocks: 0,
      ciFlakes: 0,
      ciRuns: 0,
      rebases: 0,
      base: 0,
      change: null,
      recheck: false,
      mergedAt: -1,
      blockedReason: '',
      lastCatch: null,
    };
    this.items.set(item.id, item);
    this.backlog.push(item);
    this.emit('arrive', item.id, 'backlog', spec.cls);
    return item;
  }

  private spawn(cls: WorkClass, size: number, fixFor: number): Item {
    const id = this.nextDynamicId++;
    const spec = specFor(mulberry32(hash32(this.seed, id)), this.seed, id, this.t, cls, size);
    return this.addItem(spec, false, true, fixFor);
  }

  private matureIncidents(): void {
    const list = this.incidents;
    for (let i = 0; i < list.length; ) {
      const inc = list[i]!;
      if (inc.at > this.t) {
        i++;
        continue;
      }
      list.splice(i, 1);
      this.current.incidents++;
      this.totals.incidents++;
      const item = this.spawn('incident', TUNING.incidentSize, 0);
      this.humanQueue.push({ kind: 'incident', item, queuedAt: this.t });
      this.emit('incident', item.id, 'backlog', `caused by ${inc.cause}`);
    }
  }

  // ---------- dispatch ----------

  private dispatch(): void {
    this.release();
    for (const node of this.plan.of('checks')) this.startChecks(node);
    for (const node of this.plan.of('review')) this.startReviews(node);
    this.startHuman();
    this.startMerge();
  }

  private depsMet(item: Item): boolean {
    for (const d of item.spec.deps) {
      const dep = this.items.get(d);
      if (dep && dep.place !== 'merged' && dep.place !== 'dropped') return false;
    }
    return true;
  }

  /**
   * Urgent work (red-main fixes, incident follow-ups) is the expedite lane: it may exceed the WIP
   * limit, or a full line waiting on a red main could never take the fix that turns it green.
   */
  private release(): void {
    if (this.backlog.some(it => it.urgent)) {
      for (let i = 0; i < this.backlog.length; ) {
        const it = this.backlog[i]!;
        if (it.urgent && this.depsMet(it)) this.launch(this.backlog.splice(i, 1)[0]!);
        else i++;
      }
    }
    while (this.inFlight < this.plan.backlog.wip) {
      const i = this.backlog.findIndex(it => this.depsMet(it));
      if (i < 0) return;
      this.launch(this.backlog.splice(i, 1)[0]!);
    }
  }

  private launch(item: Item): void {
    this.inFlight++;
    item.base = this.mergeSeq;
    this.emit('release', item.id, 'backlog');
    this.send(item);
  }

  private startWork(item: Item, node: NodeOf<'work'>, task: WorkTask): void {
    const tier = TUNING.tiers[node.tier];
    const size = item.spec.size;
    const minutes =
      task === 'rebase'
        ? size * TUNING.rebasePerPoint
        : size * TUNING.buildPerPoint * tier.time * (task === 'rework' ? TUNING.reworkShare : 1);
    item.place = 'work';
    item.at = item.worker = node.id;
    item.active = true;
    item.workTask = task;
    item.total = item.left = Math.max(1, Math.round(minutes));
    this.lanes.get(node.id)!.active.push(item);
    this.emit('start', item.id, 'work', task);
  }

  private startChecks(node: NodeOf<'checks'>): void {
    const cap = envsOf(node, this.plan.backlog.wip);
    const lane = this.lanes.get(node.id)!;
    while (lane.active.length < cap && lane.queue.length > 0) {
      const item = lane.queue.shift()!;
      this.activate(item, TUNING.checksBase + TUNING.checksPerPoint * item.spec.size);
      lane.active.push(item);
      this.emit('start', item.id, 'checks');
    }
  }

  private reviewCost(item: Item, voting: boolean): number {
    const minutes = TUNING.reviewBase + TUNING.reviewPerPoint * item.spec.size;
    return minutes * TUNING.tiers[item.tier!].dollarsPerMin * (voting ? 3 : 1);
  }

  private startReviews(node: NodeOf<'review'>): void {
    const lane = this.lanes.get(node.id)!;
    while (lane.queue.length > 0) {
      const item = lane.queue[0]!;
      const cost = this.reviewCost(item, node.voting);
      if (this.spent + cost > this.budget) {
        this.noteBudgetStop();
        return;
      }
      lane.queue.shift();
      this.charge(cost);
      this.activate(item, TUNING.reviewBase + TUNING.reviewPerPoint * item.spec.size);
      lane.active.push(item);
      this.emit('start', item.id, 'review');
    }
  }

  humanCost(task: HumanTask): number {
    switch (task.kind) {
      case 'review':
        return TUNING.humanReviewAttentionBase + TUNING.humanReviewAttentionPerPoint * task.item.spec.size;
      case 'unblock':
        return TUNING.unblockAttention;
      case 'incident':
        return TUNING.incidentAttention;
    }
  }

  /** The task the human takes next: incidents, then unblocks, then reviews, each oldest first. */
  nextHumanTask(): number {
    let best = -1;
    let bestRank = 9;
    const rank = { incident: 0, unblock: 1, review: 2 } as const;
    for (let i = 0; i < this.humanQueue.length; i++) {
      const r = rank[this.humanQueue[i]!.kind];
      if (r < bestRank) {
        best = i;
        bestRank = r;
        if (r === 0) break;
      }
    }
    return best;
  }

  /** True when the human is idle only because attention ran out. */
  get outOfAttention(): boolean {
    if (this.humanActive) return false;
    const i = this.nextHumanTask();
    if (i < 0) return false;
    const task = this.humanQueue[i]!;
    return task.kind !== 'incident' && this.humanCost(task) > this.attention;
  }

  private startHuman(): void {
    if (this.humanActive) return;
    const i = this.nextHumanTask();
    if (i < 0) return;
    const task = this.humanQueue[i]!;
    const cost = this.humanCost(task);
    if (task.kind !== 'incident' && cost > this.attention) return;
    this.humanQueue.splice(i, 1);
    this.attention -= cost;
    this.current.attentionSpent += cost;
    this.totals.attention += cost;
    const size = task.item.spec.size;
    this.humanLeft =
      task.kind === 'review'
        ? TUNING.humanReviewBase + TUNING.humanReviewPerPoint * size
        : task.kind === 'unblock'
          ? TUNING.unblockMinutes
          : TUNING.incidentMinutes;
    this.humanActive = task;
    if (task.kind === 'review') this.activate(task.item, this.humanLeft);
    this.emit('start', task.item.id, 'human', task.kind);
  }

  private conflicts(item: Item): boolean {
    const fp = item.spec.footprint;
    for (let s = item.base; s < this.mergeSeq; s++) {
      const other = this.mergedFootprints[s]!;
      for (const m of fp) if (other.includes(m)) return true;
    }
    return false;
  }

  private startMerge(): void {
    if (this.mergeActive) return;
    for (let i = 0; i < this.mergeQueue.length; ) {
      const item = this.mergeQueue[i]!;
      if (this.mainRed && !this.redCauses.has(item.fixFor)) {
        i++;
        continue;
      }
      this.mergeQueue.splice(i, 1);
      if (this.conflicts(item)) {
        item.rebases++;
        item.base = this.mergeSeq;
        this.current.rebases++;
        this.totals.rebases++;
        this.emit('rebase', item.id, 'merge');
        const worker = this.workerOf(item);
        if (worker) this.startWork(item, worker, 'rebase');
        else this.requeue([item]);
        continue;
      }
      this.activate(item, TUNING.mergeMinutes);
      this.mergeActive = item;
      this.emit('start', item.id, 'merge');
      return;
    }
  }

  private activate(item: Item, minutes: number): void {
    item.active = true;
    item.total = item.left = Math.max(1, Math.round(minutes));
  }

  // ---------- advancing jobs ----------

  private charge(dollars: number): void {
    this.spent += dollars;
    this.current.tokens += dollars;
    this.totals.tokens += dollars;
  }

  private noteBudgetStop(): void {
    if (this.budgetStopped) return;
    this.budgetStopped = true;
    this.current.budgetStopAt = this.shiftMinute;
    this.emit('budget-stop', 0);
  }

  /** A WORKERS part is paused when its next minute would overrun the budget. */
  workerPaused(id: string): boolean {
    const node = this.plan.nodes.get(id);
    return node?.kind === 'work' && this.spent + TUNING.tiers[node.tier].dollarsPerMin > this.budget;
  }

  private advance(): void {
    for (const node of this.plan.of('work')) {
      const rate = TUNING.tiers[node.tier].dollarsPerMin;
      const working = this.lanes.get(node.id)!.active;
      for (let i = 0; i < working.length; ) {
        const item = working[i]!;
        if (this.spent + rate > this.budget) {
          this.noteBudgetStop();
          i++;
          continue;
        }
        this.charge(rate);
        if (--item.left > 0) {
          i++;
          continue;
        }
        working.splice(i, 1);
        this.finishWork(item, node);
      }
    }
    for (const node of this.plan.of('checks')) tickList(this.lanes.get(node.id)!.active, item => this.finishGate(item, node));
    for (const node of this.plan.of('ci')) tickList(this.lanes.get(node.id)!.active, item => this.finishCi(item, node));
    for (const node of this.plan.of('review')) tickList(this.lanes.get(node.id)!.active, item => this.finishGate(item, node));
    if (this.humanActive && --this.humanLeft <= 0) {
      const task = this.humanActive;
      this.humanActive = null;
      this.finishHuman(task);
    } else if (this.humanActive?.kind === 'review') {
      this.humanActive.item.left = this.humanLeft;
    }
    const m = this.mergeActive;
    if (m && --m.left <= 0) {
      this.mergeActive = null;
      this.finishMerge(m);
    }
  }

  private finishWork(item: Item, node: NodeOf<'work'>): void {
    item.active = false;
    if (item.workTask === 'rebase') {
      const c = item.change!;
      if (c.defect === 'none' && draw(item.spec.seed, P.RebaseDefect, item.rebases) < TUNING.rebaseDefect) {
        item.change = { ...c, defect: 'minor' };
      }
      item.recheck = true;
    } else {
      item.change = this.drawChange(item, node.tier);
      item.tier = node.tier;
      item.recheck = false;
      item.ciFlakes = 0;
    }
    this.send(item);
  }

  /** What the worker produced on this attempt. Fixed by the item's seed, the attempt and the tier. */
  private drawChange(item: Item, tierName: Tier): Change {
    const spec = item.spec;
    const tier = TUNING.tiers[tierName];
    const cls = TUNING.classes[spec.cls];
    const a = item.attempt + item.unblocks * 8;
    const rot = 1 + Math.max(0, spec.size - TUNING.contextRotFrom) * TUNING.contextRotSlope * tier.rot;
    const hazard =
      cls.risk *
      tier.defect *
      spec.size *
      rot *
      Math.pow(TUNING.reworkDefect, item.attempt) *
      (item.guided ? TUNING.guidedDefect : 1);
    const pDefect = 1 - Math.exp(-hazard);
    let defect: Defect = 'none';
    if (draw(spec.seed, P.Defect, a) < pDefect) {
      defect = draw(spec.seed, P.Severity, a) < cls.major ? 'major' : 'minor';
    }
    const pGamed = Math.min(0.95, (TUNING.gamedBase + TUNING.gamedPerRetry * item.attempt) * tier.gamed);
    const pDrift = Math.min(0.9, cls.drift * spec.size * rot * Math.pow(TUNING.reworkDefect, item.attempt));
    return {
      defect,
      gamed: draw(spec.seed, P.Gamed, a) < pGamed,
      drift: draw(spec.seed, P.Drift, a) < pDrift,
      blind: draw(spec.seed, P.Blind, a) < TUNING.blindShare,
    };
  }

  /**
   * Put an item on part `id`. A router passes it on at once by its class; after a rebase, review
   * and human review pass it on too (only the test gates run again).
   */
  private enter(item: Item, id: string): void {
    item.active = false;
    for (;;) {
      const node = this.plan.nodes.get(id)!;
      switch (node.kind) {
        case 'router':
          id = this.plan.next(id, node.classes.includes(item.spec.cls) ? 'match' : 'else')!;
          continue;
        case 'review':
        case 'human':
          if (item.recheck) {
            id = this.plan.next(id, 'out')!;
            continue;
          }
      }
      item.at = id;
      item.place = node.kind;
      switch (node.kind) {
        case 'work':
          this.startWork(item, node, item.change ? 'rework' : 'build');
          return;
        case 'checks':
        case 'review':
          this.lanes.get(id)!.queue.push(item);
          return;
        case 'ci':
          this.charge(TUNING.ciRunDollars);
          this.activate(item, TUNING.ciBase + TUNING.ciPerPoint * item.spec.size);
          this.lanes.get(id)!.active.push(item);
          this.emit('start', item.id, 'ci');
          return;
        case 'human':
          this.humanQueue.push({ kind: 'review', item, queuedAt: this.t });
          return;
        case 'merge':
          this.mergeQueue.push(item);
          return;
      }
      return;
    }
  }

  /** On along the `out` wire of the part the item is at. */
  private send(item: Item): void {
    this.enter(item, this.plan.next(item.at, 'out')!);
  }

  /** Back to the front of the backlog, in order, giving up their workspaces. */
  private requeue(items: Item[]): void {
    for (const item of items) {
      item.active = false;
      item.place = 'backlog';
      item.at = this.plan.backlog.id;
      this.inFlight--;
    }
    this.backlog.unshift(...items);
  }

  /** The live WORKERS part that built the item, if it is still on the line. */
  private workerOf(item: Item): NodeOf<'work'> | undefined {
    const node = this.plan.nodes.get(item.worker);
    return node?.kind === 'work' && this.plan.live.has(node.id) ? node : undefined;
  }

  /** Does `gate` catch something in the item's change? Records the catch. */
  private detect(item: Item, gate: Gate, multiplier: number, voting: boolean): boolean {
    const c = item.change!;
    const prof = TUNING.gates[gate];
    const seed = item.spec.seed;
    const boost = (p: number) => (voting ? 1 - Math.pow(1 - p, TUNING.votingPower) : p);
    let kind: CatchKind | null = null;
    if (c.defect !== 'none') {
      let p = prof[c.defect] * multiplier;
      if (c.gamed) p *= prof.seesGamed;
      if (gate === 'review' && c.blind) p *= TUNING.blindSpotCatch;
      if (draw(seed, GATE_PURPOSE[gate], item.attempt + item.unblocks * 8, item.rebases + item.ciRuns * 32) < boost(p)) kind = c.defect;
    }
    if (!kind && c.drift && prof.drift > 0) {
      const purpose = gate === 'human' ? P.HumanDrift : P.ReviewDrift;
      if (draw(seed, purpose, item.attempt + item.unblocks * 8, item.rebases) < boost(prof.drift * multiplier)) kind = 'drift';
    }
    if (!kind) return false;
    item.lastCatch = gate;
    this.current.catches[gate]++;
    this.totals.catches[gate][kind]++;
    this.emit('catch', item.id, gate, kind);
    return true;
  }

  private finishGate(item: Item, node: NodeOf<Gate>, multiplier = 1): void {
    if (this.detect(item, node.kind, multiplier, node.kind === 'review' && node.voting)) this.rework(item);
    else this.send(item);
  }

  private finishCi(item: Item, node: NodeOf<'ci'>): void {
    item.ciRuns++;
    if (draw(item.spec.seed, P.Flake, item.ciRuns) < TUNING.ciFlake) {
      item.ciFlakes++;
      this.emit('flake', item.id, 'ci');
      if (item.ciFlakes > TUNING.ciFlakeCap) this.block(item, 'flaky CI');
      else this.enter(item, item.at);
      return;
    }
    this.finishGate(item, node);
  }

  private finishHuman(task: HumanTask): void {
    const item = task.item;
    switch (task.kind) {
      case 'review': {
        const waiting = this.humanQueue.reduce((n, t) => n + (t.kind === 'review' ? 1 : 0), 0);
        const fatigue = Math.max(TUNING.fatigueFloor, 1 - TUNING.fatiguePerQueued * waiting);
        this.finishGate(item, this.plan.of('human')[0]!, fatigue);
        return;
      }
      case 'unblock':
        // Back to the front of the backlog, re-scoped with a human's help.
        removeAll(this.blocked, [item]);
        item.attempt = 0;
        item.guided = true;
        item.unblocks++;
        item.place = 'backlog';
        item.at = this.plan.backlog.id;
        this.backlog.unshift(item);
        this.current.unblocks++;
        this.emit('unblock', item.id, 'human');
        return;
      case 'incident':
        this.current.incidentsHandled++;
        return;
    }
  }

  private rework(item: Item): void {
    item.attempt++;
    this.totals.reworkRounds++;
    const worker = this.workerOf(item);
    if (!worker) {
      this.requeue([item]);
      return;
    }
    if (item.attempt > worker.retryCap) {
      this.block(item, 'retry cap');
      return;
    }
    item.ciFlakes = 0;
    this.startWork(item, worker, 'rework');
  }

  /** Park an item off the line. It gives up its workspace; a second block drops it. */
  private block(item: Item, reason: string): void {
    item.active = false;
    item.at = '';
    item.blockedReason = reason;
    this.inFlight--;
    this.totals.blocks++;
    if (item.unblocks > 0 && !item.urgent) {
      item.place = 'dropped';
      this.current.dropped++;
      this.totals.dropped++;
      this.emit('drop', item.id, undefined, reason);
      return;
    }
    item.place = 'blocked';
    this.blocked.push(item);
    this.current.newlyBlocked++;
    this.humanQueue.push({ kind: 'unblock', item, queuedAt: this.t });
    this.emit('block', item.id, undefined, reason);
  }

  private finishMerge(item: Item): void {
    item.active = false;
    item.at = '';
    item.place = 'merged';
    item.mergedAt = this.t;
    this.inFlight--;
    this.mergedFootprints.push(item.spec.footprint);
    this.mergeSeq++;
    const s = this.current;
    s.merged++;
    this.totals.merged++;
    const lead = this.t - item.openedAt;
    if (item.demanded) {
      s.mergedDemanded++;
      s.leadTimes.push(lead);
      this.totals.mergedDemanded++;
      this.totals.demandedLeadTimes.push(lead);
    } else {
      this.totals.fixMerges++;
    }
    this.emit('merge', item.id, 'merge');
    if (item.fixFor && this.redCauses.delete(item.fixFor) && this.redCauses.size === 0) {
      this.totals.redEpisodes.push(this.t - this.redSince);
      this.redSince = -1;
      this.emit('green', item.id, 'merge');
    }
    this.afterMerge(item);
  }

  /** Escapes: post-merge CI may turn main red; otherwise the defect ships and may mature. */
  private afterMerge(item: Item): void {
    const c = item.change!;
    const seed = item.spec.seed;
    const a = item.attempt + item.unblocks * 8;
    let shipped = c;
    let failed = false;
    if (c.defect !== 'none') {
      const mainCatch = !c.gamed && this.plan.of('ci').length > 0 && draw(seed, P.MainCi, a, item.rebases) < TUNING.gates.ci[c.defect];
      if (mainCatch) {
        shipped = { ...c, defect: 'none' };
        failed = true;
        if (this.redCauses.size === 0) this.redSince = this.t;
        this.redCauses.add(item.id);
        this.spawn('incident', TUNING.fixSize, item.id);
        this.emit('red', item.id, 'merge', c.defect);
      } else {
        this.current.escapes++;
        this.totals.escapes++;
        this.emit('escape', item.id, 'merge', c.defect);
        failed = this.scheduleIncident(item, TUNING.mature[c.defect], 0);
      }
    }
    if (c.drift) failed = this.scheduleIncident(item, TUNING.matureDrift, 1) || failed;
    if (failed) this.totals.changeFails++;
    const sat = changeSatisfaction(shipped);
    this.current.satisfactionSum += sat;
    this.current.value += TUNING.classes[item.spec.cls].value * sat;
    if (item.demanded) this.totals.demandedSatisfaction += sat;
  }

  /** Maybe schedule an incident for a shipped problem. Returns whether one is coming. */
  private scheduleIncident(item: Item, chance: number, which: number): boolean {
    const seed = item.spec.seed;
    if (draw(seed, P.Mature, which) >= chance) return false;
    const span = TUNING.matureMaxShifts - TUNING.matureMinShifts;
    const delay = (TUNING.matureMinShifts + span * draw(seed, P.MatureDelay, which)) * TUNING.shiftMinutes;
    this.incidents.push({ at: this.t + Math.round(delay), cause: item.id });
    return true;
  }

  // ---------- accounting ----------

  private accountWaits(): void {
    const w = this.current.wait;
    for (const item of this.backlog) {
      if (this.depsMet(item)) w['wip limit']++;
      else w.dependency++;
    }
    for (const node of this.plan.of('work')) {
      const working = this.lanes.get(node.id)!.active.length;
      if (working > 0 && this.workerPaused(node.id)) w.budget += working;
    }
    for (const node of this.plan.of('checks')) w.environment += this.lanes.get(node.id)!.queue.length;
    for (const node of this.plan.of('review')) w.budget += this.lanes.get(node.id)!.queue.length;
    const humanReason: WaitReason = this.outOfAttention ? 'attention' : 'human busy';
    for (const task of this.humanQueue) if (task.kind === 'review') w[humanReason]++;
    w.blocked += this.blocked.length;
    for (const item of this.mergeQueue) {
      if (this.mainRed && !this.redCauses.has(item.fixFor)) w['red main']++;
      else w['merge queue']++;
    }
    if (this.mainRed) {
      this.current.redMinutes++;
      this.totals.redMinutes++;
    }
  }

  private emit(type: SimEvent['type'], id: number, station?: SimEvent['station'], detail?: string): void {
    this.log?.push({ t: this.t, type, id, station, detail });
  }
}

function tickList(list: Item[], done: (item: Item) => void): void {
  for (let i = 0; i < list.length; ) {
    const item = list[i]!;
    if (--item.left > 0) {
      i++;
      continue;
    }
    list.splice(i, 1);
    done(item);
  }
}

function removeAll<T>(list: T[], gone: readonly T[]): void {
  if (gone.length === 0) return;
  const set = new Set(gone);
  let w = 0;
  for (const x of list) if (!set.has(x)) list[w++] = x;
  list.length = w;
}
