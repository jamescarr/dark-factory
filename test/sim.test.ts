import { describe, expect, test } from 'bun:test';
import { economyDemand, makeContract } from '../src/sim/demand';
import { connect, graphFromConfig, type FactoryGraph } from '../src/sim/graph';
import { TUNING, type FactoryConfig } from '../src/sim/model';
import { PRESETS } from '../src/sim/presets';
import { runContract } from '../src/sim/score';
import { DEFAULT_ECONOMY, Sim, type Item } from '../src/sim/sim';
import { build } from './layout';

const contract = makeContract({ seed: 7 });

function contractSim(factory: FactoryConfig | FactoryGraph, budgetPerShift = contract.budgetPerShift): Sim {
  const graph = 'nodes' in factory ? factory : graphFromConfig(factory);
  return new Sim({ graph, demand: contract, seed: contract.seed, budgetPerShift, log: true });
}

/** Every live item sits in exactly one list, the list of the part its `at` names, with its kind as place. */
function placementErrors(sim: Sim): string[] {
  const where = new Map<Item, string[]>();
  const note = (list: readonly Item[], id: string) => list.forEach(i => where.set(i, [...(where.get(i) ?? []), id]));
  for (const [id, lane] of sim.lanes) {
    note(lane.queue, id);
    note(lane.active, id);
  }
  note(sim.backlog, sim.plan.backlog.id);
  const reviews = sim.humanQueue.filter(t => t.kind === 'review').map(t => t.item);
  if (sim.humanActive?.kind === 'review') reviews.push(sim.humanActive.item);
  note(reviews, sim.plan.of('human')[0]?.id ?? '(no human review)');
  note([...sim.mergeQueue, ...(sim.mergeActive ? [sim.mergeActive] : [])], sim.plan.merge.id);
  note(sim.blocked, '');
  const errors: string[] = [];
  for (const item of sim.items.values()) {
    const lists = where.get(item) ?? [];
    const terminal = item.place === 'merged' || item.place === 'dropped';
    const id = lists[0];
    const kind = id === '' ? 'blocked' : sim.plan.nodes.get(id ?? '')?.kind;
    if (terminal ? lists.length !== 0 : lists.length !== 1 || item.at !== id || item.place !== kind) {
      errors.push(`item ${item.id} at '${item.at}' place ${item.place} in [${lists.join(', ')}]`);
    }
  }
  return errors;
}

describe('simulator', () => {
  test('is deterministic for a seed and a factory', () => {
    const a = runContract(PRESETS.manager, contract, true);
    const b = runContract(PRESETS.manager, contract, true);
    expect(b.sim.log).toEqual(a.sim.log!);
    expect(b.score.totals).toEqual(a.score.totals);
  });

  test('the same demand lies the same way whatever the concurrency', () => {
    // No gates: every first attempt ships, so the escaped majors are exactly the items whose
    // first draft hides one. Rebases only ever add minor defects.
    const bare: FactoryConfig = { wip: 1, tier: 'mid', envs: 1, checks: false, ci: false, review: 'off', human: 'off', retryCap: 1 };
    const majors = (config: FactoryConfig) =>
      runContract(config, contract, true)
        .sim.log!.filter(e => e.type === 'escape' && e.detail === 'major' && e.id < 1_000_000)
        .map(e => e.id)
        .sort((x, y) => x - y);
    const serial = majors(bare);
    expect(serial.length).toBeGreaterThan(0);
    expect(majors({ ...bare, wip: 8 })).toEqual(serial);
  });

  test('keeps every capacity, lane and placement rule on every tick', () => {
    const configs: FactoryConfig[] = [PRESETS.manager, PRESETS['ci-only'], PRESETS['spec-writer'], PRESETS.yolo];
    for (const config of configs) {
      const sim = contractSim(config);
      let urgentWaiting = new Set<Item>();
      for (let tick = 0; tick < 6 * TUNING.shiftMinutes; tick++) {
        const redBefore = sim.mainRed;
        const mergedBefore = sim.totals.merged;
        const merging = sim.mergeActive;
        sim.step();
        const urgentInFlight = [...sim.items.values()].filter(
          i => i.urgent && i.place !== 'backlog' && i.place !== 'blocked' && i.place !== 'merged' && i.place !== 'dropped',
        ).length;
        expect(sim.inFlight).toBeLessThanOrEqual(config.wip + urgentInFlight);
        expect(sim.lanes.get('checks')?.active.length ?? 0).toBeLessThanOrEqual(config.envs === 'isolated' ? config.wip : config.envs);
        expect(sim.attention).toBeGreaterThanOrEqual(-TUNING.attentionPerShift - TUNING.incidentAttention * 4);
        if (redBefore && sim.totals.merged > mergedBefore) expect(merging?.fixFor ?? 0).not.toBe(0);
        // The expedite lane: urgent work never waits in the backlog for two ticks running.
        const urgentNow = new Set(sim.backlog.filter(i => i.urgent));
        for (const i of urgentNow) expect(urgentWaiting.has(i)).toBe(false);
        urgentWaiting = urgentNow;
      }
      expect(placementErrors(sim)).toEqual([]);
    }
  });

  test('releases nothing before its dependencies merge or drop', () => {
    const { sim } = runContract(PRESETS['spec-writer'], contract, true);
    const firstRelease = new Map<number, number>();
    for (const e of sim.log!) if (e.type === 'release' && !firstRelease.has(e.id)) firstRelease.set(e.id, e.t);
    let checked = 0;
    for (const spec of contract.specs) {
      const released = firstRelease.get(spec.id);
      if (released === undefined) continue;
      for (const d of spec.deps) {
        const dep = sim.items.get(d)!;
        const settled = dep.place === 'merged' ? dep.mergedAt : sim.log!.find(e => e.type === 'drop' && e.id === d)?.t;
        expect(settled).toBeDefined();
        expect(settled!).toBeLessThanOrEqual(released);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  test('pauses agents when the token budget runs out, until the next shift', () => {
    const budget = 40;
    const sim = contractSim(PRESETS.manager, budget);
    for (let s = 0; s < 3; s++) {
      const report = sim.runShift();
      expect(report.budgetStopAt).toBeGreaterThanOrEqual(0);
      // Only CI runs (not an agent) may spend past the budget.
      const ciRuns = sim.log!.filter(e => e.type === 'start' && e.station === 'ci' && Math.floor(e.t / TUNING.shiftMinutes) === s).length;
      expect(report.tokens).toBeLessThanOrEqual(budget + ciRuns * TUNING.ciRunDollars + 1e-9);
    }
    expect(sim.reports[1]!.merged + sim.reports[2]!.merged).toBeGreaterThan(0);
  });

  test('bypassing a gate hands its waiting changes to the next part', () => {
    const sim = contractSim(PRESETS.manager);
    while (sim.humanQueue.filter(t => t.kind === 'review').length < 2) sim.step();
    const waiting = sim.humanQueue.filter(t => t.kind === 'review').map(t => t.item);
    const graph = graphFromConfig(PRESETS.manager);
    connect(graph, 'review', 'out', 'merge');
    sim.setGraph(graph);
    expect(sim.humanQueue.some(t => t.kind === 'review')).toBe(false);
    expect(sim.humanActive?.kind).not.toBe('review');
    for (const item of waiting) expect(item.place).toBe('merge');
    expect(placementErrors(sim)).toEqual([]);

    sim.setGraph(graphFromConfig({ ...PRESETS.manager, human: 'off', envs: 2, wip: 6 }));
    let peak = 0;
    for (let tick = 0; tick < TUNING.shiftMinutes; tick++) {
      sim.step();
      peak = Math.max(peak, sim.lanes.get('checks')!.active.length);
    }
    expect(peak).toBe(2);
  });

  test('routes each class down its own lane', () => {
    const cheapClasses = ['docs', 'test', 'dependency'];
    const sim = contractSim(
      build(
        [['backlog', { wip: 4 }], ['split:router', { classes: cheapClasses }], ['cheap:work', { tier: 'cheap' }], ['strong:work', { tier: 'frontier' }], 'ci', 'ci-2:ci', 'merge'],
        ['backlog>split', 'split.match>cheap', 'split.else>strong', 'cheap>ci', 'strong>ci-2', 'ci>merge', 'ci-2>merge'],
      ),
    );
    for (let s = 0; s < 4; s++) sim.runShift();
    const built = [...sim.items.values()].filter(i => i.worker !== '');
    for (const item of built) expect(item.worker === 'cheap').toBe(cheapClasses.includes(item.spec.cls));
    const merged = built.filter(i => i.place === 'merged');
    expect(merged.some(i => i.worker === 'cheap')).toBe(true);
    expect(merged.some(i => i.worker === 'strong')).toBe(true);
  });

  test('runs gates in the order they are wired', () => {
    const sim = contractSim(build(['backlog', 'work', 'review', 'ci', 'merge'], ['backlog>work', 'work>review', 'review>ci', 'ci>merge']));
    for (let s = 0; s < 3; s++) sim.runShift();
    const first = (station: 'review' | 'ci') => {
      const at = new Map<number, number>();
      for (const e of sim.log!) if (e.type === 'start' && e.station === station && !at.has(e.id)) at.set(e.id, e.t);
      return at;
    };
    const review = first('review');
    let both = 0;
    for (const [id, t] of first('ci')) {
      const r = review.get(id);
      if (r === undefined) continue;
      both++;
      expect(r).toBeLessThan(t);
    }
    expect(both).toBeGreaterThan(0);
  });

  test('a part nothing feeds costs nothing', () => {
    const checks: [string, object] = ['checks', { envs: 4 }];
    expect(contractSim(build(['backlog', 'work', 'merge', checks], ['backlog>work', 'work>merge'])).current.tokens).toBe(0);
    expect(contractSim(build(['backlog', 'work', 'merge', checks], ['backlog>work', 'work>checks', 'checks>merge'])).current.tokens).toBe(75);
  });

  test('removing a worker sends its work back to the backlog', () => {
    const sim = contractSim(PRESETS.manager);
    while (sim.lanes.get('work')!.active.length < 2) sim.step();
    const moved = [...sim.lanes.get('work')!.active];
    const inFlight = sim.inFlight;
    const graph = graphFromConfig(PRESETS.manager);
    for (const node of graph.nodes) if (node.id === 'work') node.id = 'work-2';
    for (const wire of graph.wires) {
      if (wire.from === 'work') wire.from = 'work-2';
      if (wire.to === 'work') wire.to = 'work-2';
    }
    sim.setGraph(graph);
    expect(sim.backlog.slice(0, moved.length)).toEqual(moved);
    expect(sim.inFlight).toBe(inFlight - moved.length);
    expect(placementErrors(sim)).toEqual([]);
    const merged = sim.totals.merged;
    sim.runShift();
    sim.runShift();
    expect(sim.totals.merged).toBeGreaterThan(merged);
    expect(placementErrors(sim)).toEqual([]);
  });

  test('an invalid layout is refused whole', () => {
    const sim = contractSim(PRESETS.manager);
    for (let tick = 0; tick < 60; tick++) sim.step();
    const plan = sim.plan;
    const graph = graphFromConfig(PRESETS.manager);
    graph.wires = graph.wires.filter(w => w.from !== 'work');
    expect(() => sim.setGraph(graph)).toThrow('invalid factory');
    expect(sim.plan).toBe(plan);
  });

  test('economy: users, revenue and budget move together', () => {
    const sim = new Sim({ graph: graphFromConfig(PRESETS['ci-only']), demand: economyDemand({ seed: 3 }), seed: 3, economy: DEFAULT_ECONOMY });
    for (let s = 0; s < 12; s++) {
      const before = sim.users;
      const report = sim.runShift();
      expect(report.usersEnd).toBeCloseTo(Math.max(0, before + report.usersGained - report.usersLost), 9);
      expect(sim.budget).toBeCloseTo(DEFAULT_ECONOMY.budgetFloor + sim.users * DEFAULT_ECONOMY.revenuePerUser, 9);
      expect(report.usersLostStale + report.usersLostIncidents).toBeLessThanOrEqual(report.usersLost + 1e-9);
      expect(report.usersLostIncidents > 0).toBe(report.incidents > 0 && report.usersStart > 0);
    }
  });
});
