/**
 * The factory as a graph of parts and wires: what the player builds and the simulator runs.
 *
 * No DOM and no simulator here. A layout is checked by `validate` and turned into a `Plan` the
 * simulator follows by `compile`. Wires describe the forward path only: a caught change goes
 * back to the worker that built it whatever the wires say.
 */
import { TUNING, WORK_CLASSES, type FactoryConfig, type Tier, type WorkClass } from './model';

export type NodeKind = 'backlog' | 'work' | 'router' | 'checks' | 'ci' | 'review' | 'human' | 'merge';
export type Port = 'out' | 'match' | 'else';

interface At {
  id: string;
  /** Grid cells of the top-left corner. The simulator ignores them. */
  x: number;
  y: number;
}

export type FactoryNode =
  | (At & { kind: 'backlog'; wip: number })
  | (At & { kind: 'work'; tier: Tier; retryCap: number })
  | (At & { kind: 'router'; classes: WorkClass[] })
  | (At & { kind: 'checks'; envs: number | 'isolated' })
  | (At & { kind: 'review'; voting: boolean })
  | (At & { kind: 'ci' })
  | (At & { kind: 'human' })
  | (At & { kind: 'merge' });

export type NodeOf<K extends NodeKind> = Extract<FactoryNode, { kind: K }>;

export interface Wire {
  from: string;
  port: Port;
  to: string;
}

export interface FactoryGraph {
  nodes: FactoryNode[];
  wires: Wire[];
}

export interface KindSpec {
  label: string;
  outputs: readonly Port[];
  input: boolean;
  /** 1 or Infinity. */
  max: number;
  /** Cannot be added or deleted. */
  fixed: boolean;
}

export const KINDS: Record<NodeKind, KindSpec> = {
  backlog: { label: 'BACKLOG', outputs: ['out'], input: false, max: 1, fixed: true },
  work: { label: 'WORKERS', outputs: ['out'], input: true, max: Infinity, fixed: false },
  router: { label: 'ROUTER', outputs: ['match', 'else'], input: true, max: Infinity, fixed: false },
  checks: { label: 'LOCAL CHECKS', outputs: ['out'], input: true, max: Infinity, fixed: false },
  ci: { label: 'CI', outputs: ['out'], input: true, max: Infinity, fixed: false },
  review: { label: 'REVIEW AGENT', outputs: ['out'], input: true, max: Infinity, fixed: false },
  human: { label: 'HUMAN REVIEW', outputs: ['out'], input: true, max: 1, fixed: false },
  merge: { label: 'MERGE', outputs: [], input: true, max: 1, fixed: true },
};

export const LIMITS = { wip: [1, 8], retryCap: [0, 5], envs: [1, 8] } as const;

export interface Problem {
  node: string;
  message: string;
}

export interface Plan {
  /** Every node, live or not; deep copies of the source graph. */
  readonly nodes: ReadonlyMap<string, FactoryNode>;
  readonly live: ReadonlySet<string>;
  readonly backlog: NodeOf<'backlog'>;
  readonly merge: NodeOf<'merge'>;
  /** Live nodes of a kind, in graph order. */
  of<K extends NodeKind>(kind: K): readonly NodeOf<K>[];
  /** The node an output port is wired to. */
  next(id: string, port: Port): string | undefined;
}

const RISKY = WORK_CLASSES.filter(c => TUNING.classes[c].risky);

/** A node with the defaults a new part gets. */
export function newNode(kind: NodeKind, id: string, x: number, y: number): FactoryNode {
  switch (kind) {
    case 'backlog':
      return { id, kind, x, y, wip: 2 };
    case 'work':
      return { id, kind, x, y, tier: 'mid', retryCap: 2 };
    case 'router':
      return { id, kind, x, y, classes: [...RISKY] };
    case 'checks':
      return { id, kind, x, y, envs: 1 };
    case 'review':
      return { id, kind, x, y, voting: false };
    default:
      return { id, kind, x, y };
  }
}

/** Add a part of `kind` at cell (x, y) with a fresh id. Throws for fixed kinds or past the kind's max. */
export function addNode(graph: FactoryGraph, kind: NodeKind, x: number, y: number): FactoryNode {
  const spec = KINDS[kind];
  if (spec.fixed) throw new Error(`${spec.label} cannot be added`);
  if (graph.nodes.filter(n => n.kind === kind).length >= spec.max) throw new Error(`at most ${spec.max} ${spec.label}`);
  const ids = new Set(graph.nodes.map(n => n.id));
  let n = 1;
  while (ids.has(`${kind}-${n}`)) n++;
  const node = newNode(kind, `${kind}-${n}`, x, y);
  graph.nodes.push(node);
  return node;
}

/** Remove a part and every wire from or to it. False, and no change, for fixed kinds and unknown ids. */
export function removeNode(graph: FactoryGraph, id: string): boolean {
  const i = graph.nodes.findIndex(n => n.id === id);
  if (i < 0 || KINDS[graph.nodes[i]!.kind].fixed) return false;
  graph.nodes.splice(i, 1);
  graph.wires = graph.wires.filter(w => w.from !== id && w.to !== id);
  return true;
}

export function canConnect(graph: FactoryGraph, from: string, port: Port, to: string): boolean {
  if (from === to) return false;
  const a = graph.nodes.find(n => n.id === from);
  const b = graph.nodes.find(n => n.id === to);
  return !!a && !!b && KINDS[b.kind].input && KINDS[a.kind].outputs.includes(port);
}

/** Wire `(from, port)` to `to`, replacing the port's wire. False, and no change, when not allowed. */
export function connect(graph: FactoryGraph, from: string, port: Port, to: string): boolean {
  if (!canConnect(graph, from, port, to)) return false;
  const wire = { from, port, to };
  const i = graph.wires.findIndex(w => w.from === from && w.port === port);
  if (i < 0) graph.wires.push(wire);
  else graph.wires[i] = wire;
  return true;
}

export function disconnect(graph: FactoryGraph, from: string, port: Port): boolean {
  const i = graph.wires.findIndex(w => w.from === from && w.port === port);
  if (i < 0) return false;
  graph.wires.splice(i, 1);
  return true;
}

/** The part's label, numbered when the graph holds more than one of its kind. */
export function nodeName(graph: FactoryGraph, id: string): string {
  const node = graph.nodes.find(n => n.id === id);
  if (!node) return id;
  const same = graph.nodes.filter(n => n.kind === node.kind);
  const label = KINDS[node.kind].label;
  return same.length > 1 ? `${label} ${same.indexOf(node) + 1}` : label;
}

function outgoing(graph: FactoryGraph): Map<string, Wire[]> {
  const out = new Map<string, Wire[]>();
  for (const w of graph.wires) {
    const list = out.get(w.from);
    if (list) list.push(w);
    else out.set(w.from, [w]);
  }
  return out;
}

function reachFrom(out: Map<string, Wire[]>, start: string): Set<string> {
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length > 0) {
    for (const w of out.get(stack.pop()!) ?? []) {
      if (seen.has(w.to)) continue;
      seen.add(w.to);
      stack.push(w.to);
    }
  }
  return seen;
}

/** Ids reachable from the backlog by wires, backlog included. */
export function reachable(graph: FactoryGraph): Set<string> {
  const backlog = graph.nodes.find(n => n.kind === 'backlog');
  return backlog ? reachFrom(outgoing(graph), backlog.id) : new Set();
}

const UNBUILT = 1;
const BUILT = 2;
const REPORTED = 4;

/** Rules V1 to V4 over live parts, every problem in order. */
export function validate(graph: FactoryGraph): Problem[] {
  const problems: Problem[] = [];
  const live = reachable(graph);
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const out = outgoing(graph);
  const name = (id: string) => nodeName(graph, id);
  const wired = (id: string, port: Port) => out.get(id)?.find(w => w.port === port)?.to;

  // V1: every output of a live part is wired.
  for (const node of graph.nodes) {
    if (!live.has(node.id)) continue;
    for (const port of KINDS[node.kind].outputs) {
      if (wired(node.id, port) !== undefined) continue;
      const which = port === 'out' ? 'output' : `"${port}" output`;
      problems.push({ node: node.id, message: `${name(node.id)}: ${which} is not connected` });
    }
  }

  // V2: no loops. Depth first from the backlog; the post-order doubles as a topological order.
  const backlog = graph.nodes.find(n => n.kind === 'backlog');
  if (!backlog) return problems;
  const stack: string[] = [];
  const onStack = new Set<string>();
  const done = new Set<string>();
  const post: string[] = [];
  let looped = false;
  const visit = (id: string) => {
    stack.push(id);
    onStack.add(id);
    for (const port of KINDS[byId.get(id)!.kind].outputs) {
      const to = wired(id, port);
      if (to === undefined || done.has(to)) continue;
      if (onStack.has(to)) {
        const loop = stack.slice(stack.indexOf(to)).map(name);
        problems.push({
          node: to,
          message: `${name(to)}: part of a loop (${[...loop, name(to)].join(' → ')}); work flows one way, from BACKLOG to MERGE`,
        });
        looped = true;
        continue;
      }
      visit(to);
    }
    stack.pop();
    onStack.delete(id);
    done.add(id);
    post.push(id);
  };
  visit(backlog.id);
  if (looped) return problems;

  // V3: work is built exactly once on every path.
  const stages = new Map<string, number>([[backlog.id, 0]]);
  for (const id of post.reverse()) {
    const node = byId.get(id)!;
    const got = stages.get(id) ?? 0;
    let emit: number;
    switch (node.kind) {
      case 'backlog':
        emit = UNBUILT;
        break;
      case 'router':
        emit = got;
        break;
      case 'work':
        if (got & BUILT) {
          problems.push({ node: id, message: `${name(id)}: gets changes that are already built; a worker only takes work that has not been built` });
        }
        emit = BUILT;
        break;
      default:
        if (got & UNBUILT) problems.push({ node: id, message: `${name(id)}: gets work no worker has built yet; put WORKERS before it` });
        emit = (got & BUILT ? BUILT : 0) | (got & (UNBUILT | REPORTED) ? REPORTED : 0);
    }
    for (const w of out.get(id) ?? []) stages.set(w.to, (stages.get(w.to) ?? 0) | emit);
  }

  // V4: no path passes two gates of the same kind.
  const flagged = new Set<string>();
  for (const n of graph.nodes) {
    if (!live.has(n.id) || (n.kind !== 'checks' && n.kind !== 'ci' && n.kind !== 'review')) continue;
    for (const id of reachFrom(out, n.id)) {
      const m = byId.get(id)!;
      if (id === n.id || m.kind !== n.kind || flagged.has(id)) continue;
      flagged.add(id);
      problems.push({ node: id, message: `${name(id)}: changes arriving here already passed ${name(n.id)}; the same gate twice finds nothing new` });
    }
  }
  return problems;
}

/** The plan the simulator follows. Throws on an invalid layout. */
export function compile(graph: FactoryGraph): Plan {
  const problems = validate(graph);
  if (problems.length > 0) throw new Error(`invalid factory: ${problems[0]!.message}`);
  const nodes = new Map(graph.nodes.map(n => [n.id, structuredClone(n)]));
  const live = reachable(graph);
  const byKind = new Map<NodeKind, FactoryNode[]>();
  for (const node of nodes.values()) {
    if (!live.has(node.id)) continue;
    const list = byKind.get(node.kind);
    if (list) list.push(node);
    else byKind.set(node.kind, [node]);
  }
  const wires = new Map(graph.wires.map(w => [`${w.from}\0${w.port}`, w.to]));
  const one = <K extends 'backlog' | 'merge'>(kind: K) => byKind.get(kind)![0] as NodeOf<K>;
  return {
    nodes,
    live,
    backlog: one('backlog'),
    merge: one('merge'),
    of: <K extends NodeKind>(kind: K) => (byKind.get(kind) ?? []) as NodeOf<K>[],
    next: (id, port) => wires.get(`${id}\0${port}`),
  };
}

/** Two graphs with the same key run identically: live parts without positions, and their wires. */
export function graphKey(graph: FactoryGraph): string {
  const live = reachable(graph);
  const nodes = graph.nodes.filter(n => live.has(n.id)).map(({ x: _x, y: _y, ...rest }) => rest);
  const wires = graph.wires
    .filter(w => live.has(w.from))
    .map(w => [w.from, w.port, w.to])
    .sort();
  return JSON.stringify([nodes, wires]);
}

/** The one guard for untrusted JSON objects; fields stay unknown until checked. */
export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const intIn = (v: unknown, [lo, hi]: readonly [number, number]): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

function parseNode(raw: unknown): FactoryNode | null {
  if (!isRecord(raw)) return null;
  const { id, kind, x, y } = raw;
  if (typeof id !== 'string' || id === '' || !Number.isInteger(x) || !Number.isInteger(y)) return null;
  if (typeof kind !== 'string' || !Object.hasOwn(KINDS, kind)) return null;
  const node = newNode(kind as NodeKind, id, x as number, y as number);
  switch (node.kind) {
    case 'backlog':
      if (!intIn(raw.wip, LIMITS.wip)) return null;
      node.wip = raw.wip;
      break;
    case 'work':
      if (typeof raw.tier !== 'string' || !Object.hasOwn(TUNING.tiers, raw.tier) || !intIn(raw.retryCap, LIMITS.retryCap)) return null;
      node.tier = raw.tier as Tier;
      node.retryCap = raw.retryCap;
      break;
    case 'router': {
      const classes = raw.classes;
      if (!Array.isArray(classes) || new Set(classes).size !== classes.length) return null;
      if (!classes.every(c => WORK_CLASSES.includes(c))) return null;
      node.classes = classes as WorkClass[];
      break;
    }
    case 'checks':
      if (raw.envs !== 'isolated' && !intIn(raw.envs, LIMITS.envs)) return null;
      node.envs = raw.envs;
      break;
    case 'review':
      if (typeof raw.voting !== 'boolean') return null;
      node.voting = raw.voting;
      break;
  }
  return node;
}

/** Shape check for untrusted JSON. A fresh graph holding only the known fields, or null. */
export function parseGraph(value: unknown): FactoryGraph | null {
  if (!isRecord(value) || !Array.isArray(value.nodes) || !Array.isArray(value.wires)) return null;
  const graph: FactoryGraph = { nodes: [], wires: [] };
  const counts = new Map<NodeKind, number>();
  for (const raw of value.nodes) {
    const node = parseNode(raw);
    if (!node || graph.nodes.some(n => n.id === node.id)) return null;
    const count = (counts.get(node.kind) ?? 0) + 1;
    if (count > KINDS[node.kind].max) return null;
    counts.set(node.kind, count);
    graph.nodes.push(node);
  }
  if (counts.get('backlog') !== 1 || counts.get('merge') !== 1) return null;
  const ports = new Set<string>();
  for (const raw of value.wires) {
    if (!isRecord(raw)) return null;
    const { from, port, to } = raw;
    if (typeof from !== 'string' || typeof port !== 'string' || typeof to !== 'string') return null;
    if (!canConnect(graph, from, port as Port, to) || ports.has(`${from}\0${port}`)) return null;
    ports.add(`${from}\0${port}`);
    graph.wires.push({ from, port: port as Port, to });
  }
  return graph;
}

export function envsOf(node: NodeOf<'checks'>, wip: number): number {
  return node.envs === 'isolated' ? wip : node.envs;
}

/** The linear factory a `FactoryConfig` describes. */
export function graphFromConfig(config: FactoryConfig): FactoryGraph {
  const nodes: FactoryNode[] = [
    { id: 'backlog', kind: 'backlog', x: 0, y: 6, wip: config.wip },
    { id: 'work', kind: 'work', x: 0, y: 6, tier: config.tier, retryCap: config.retryCap },
  ];
  if (config.checks) nodes.push({ id: 'checks', kind: 'checks', x: 0, y: 6, envs: config.envs });
  if (config.ci) nodes.push({ id: 'ci', kind: 'ci', x: 0, y: 6 });
  if (config.review !== 'off') nodes.push({ id: 'review', kind: 'review', x: 0, y: 6, voting: config.review === 'voting' });
  if (config.human === 'risky') nodes.push({ id: 'risky', kind: 'router', x: 0, y: 6, classes: [...RISKY] });
  if (config.human !== 'off') nodes.push({ id: 'human', kind: 'human', x: 0, y: config.human === 'risky' ? 0 : 6 });
  nodes.push({ id: 'merge', kind: 'merge', x: 0, y: 6 });
  const wires: Wire[] = [];
  nodes.forEach((node, i) => {
    node.x = 1 + 9 * i;
    const next = nodes[i + 1];
    if (node.kind === 'router') wires.push({ from: node.id, port: 'match', to: 'human' }, { from: node.id, port: 'else', to: 'merge' });
    else if (next) wires.push({ from: node.id, port: 'out', to: next.id });
  });
  return { nodes, wires };
}
