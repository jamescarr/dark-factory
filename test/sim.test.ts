import { describe, expect, test } from 'bun:test';
import { economyDemand, makeContract } from '../src/sim/demand';
import { envCount, TUNING, type FactoryConfig } from '../src/sim/model';
import { BOARD_FACTORY, PRESETS } from '../src/sim/presets';
import { runContract } from '../src/sim/score';
import { DEFAULT_ECONOMY, Sim, type Item } from '../src/sim/sim';

const contract = makeContract({ seed: 7 });

function contractSim(config: FactoryConfig, budgetPerShift = contract.budgetPerShift): Sim {
  return new Sim({ config, demand: contract, seed: contract.seed, budgetPerShift, log: true });
}

/** Every live item sits in exactly the list its place says. */
function placementErrors(sim: Sim): string[] {
  const where = new Map<Item, string[]>();
  const note = (list: readonly Item[], name: string) => list.forEach(i => where.set(i, [...(where.get(i) ?? []), name]));
  note(sim.backlog, 'backlog');
  note(sim.working, 'work');
  note([...sim.checksQueue, ...sim.checksActive], 'checks');
  note(sim.ciActive, 'ci');
  note([...sim.reviewQueue, ...sim.reviewActive], 'review');
  note(sim.humanQueue.filter(t => t.kind === 'review').map(t => t.item), 'human');
  if (sim.humanActive?.kind === 'review') note([sim.humanActive.item], 'human');
  note([...sim.mergeQueue, ...(sim.mergeActive ? [sim.mergeActive] : [])], 'merge');
  note(sim.blocked, 'blocked');
  const errors: string[] = [];
  for (const item of sim.items.values()) {
    const lists = where.get(item) ?? [];
    const terminal = item.place === 'merged' || item.place === 'dropped';
    if (terminal ? lists.length !== 0 : lists.length !== 1 || lists[0] !== item.place) {
      errors.push(`item ${item.id} place ${item.place} in [${lists.join(', ')}]`);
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
    for (const config of [PRESETS.manager, PRESETS['ci-only'], PRESETS['spec-writer'], PRESETS.yolo]) {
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
        expect(sim.checksActive.length).toBeLessThanOrEqual(envCount(config));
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

  test('a knob turned mid-shift reroutes waiting work at once', () => {
    const sim = contractSim(BOARD_FACTORY);
    while (sim.humanQueue.filter(t => t.kind === 'review').length < 2) sim.step();
    const waiting = sim.humanQueue.filter(t => t.kind === 'review').map(t => t.item);
    sim.setConfig({ human: 'off' });
    expect(sim.humanQueue.some(t => t.kind === 'review')).toBe(false);
    for (const item of waiting) expect(item.place).toBe('merge');
    expect(placementErrors(sim)).toEqual([]);

    sim.setConfig({ envs: 2, wip: 6 });
    let peak = 0;
    for (let tick = 0; tick < TUNING.shiftMinutes; tick++) {
      sim.step();
      peak = Math.max(peak, sim.checksActive.length);
    }
    expect(peak).toBe(2);
  });

  test('economy: users, revenue and budget move together', () => {
    const sim = new Sim({ config: PRESETS['ci-only'], demand: economyDemand({ seed: 3 }), seed: 3, economy: DEFAULT_ECONOMY });
    for (let s = 0; s < 12; s++) {
      const before = sim.users;
      const report = sim.runShift();
      expect(report.usersEnd).toBeCloseTo(Math.max(0, before + report.usersGained - report.usersLost), 9);
      expect(sim.budget).toBeCloseTo(DEFAULT_ECONOMY.budgetFloor + sim.users * DEFAULT_ECONOMY.revenuePerUser, 9);
    }
  });
});
