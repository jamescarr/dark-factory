import { describe, expect, test } from 'bun:test';
import { Game, parseSave } from '../src/sim/game';
import { addNode, connect, disconnect, removeNode } from '../src/sim/graph';

function playTo(game: Game, t: number): void {
  expect(game.playable).toBe(true);
  while (game.sim.t < t) game.step();
}

function setWip(game: Game, wip: number): void {
  const backlog = game.draft.nodes.find(n => n.kind === 'backlog')!;
  if (backlog.kind === 'backlog') backlog.wip = wip;
}

const reload = (game: Game, seed = 1) => new Game(seed, parseSave(JSON.stringify(game.toSave())));

describe('game', () => {
  test('a saved run replays to the same state', () => {
    const game = new Game(1, null);
    playTo(game, 100);
    setWip(game, 2);
    game.commit();
    playTo(game, 250);
    const ci = addNode(game.draft, 'ci', 0, 0);
    connect(game.draft, 'work', 'out', ci.id);
    connect(game.draft, ci.id, 'out', 'human');
    game.commit();
    playTo(game, 430);
    removeNode(game.draft, 'human');
    connect(game.draft, ci.id, 'out', 'merge');
    game.commit();
    playTo(game, 700);
    expect(game.edits.map(e => e.t)).toEqual([0, 100, 250, 430]);

    const again = reload(game);
    expect(again.restored).toBe(true);
    expect(again.sim.t).toBe(game.sim.t);
    expect(again.sim.users).toBe(game.sim.users);
    expect(again.sim.totals).toEqual(game.sim.totals);
    expect(again.sim.reports).toEqual(game.sim.reports);
  });

  test('edits before the first minute rebuild the run', () => {
    const game = new Game(1, null);
    const checks = addNode(game.draft, 'checks', 0, 0);
    if (checks.kind === 'checks') checks.envs = 3;
    connect(game.draft, 'work', 'out', checks.id);
    connect(game.draft, checks.id, 'out', 'human');
    game.commit();
    expect(game.edits.length).toBe(1);
    expect(game.sim.current.tokens).toBe(50);
  });

  test('an invalid draft is never applied', () => {
    const game = new Game(1, null);
    playTo(game, 60);
    const plan = game.sim.plan;
    const edits = game.edits.length;
    disconnect(game.draft, 'work', 'out');
    game.commit();
    expect(game.playable).toBe(false);
    expect(game.step()).toBe(false);
    expect(game.sim.t).toBe(60);
    expect(game.sim.plan).toBe(plan);
    connect(game.draft, 'work', 'out', 'human');
    game.commit();
    expect(game.playable).toBe(true);
    expect(game.edits.length).toBe(edits);
  });

  test('moving a part or adding an unconnected one leaves the run alone', () => {
    const game = new Game(1, null);
    playTo(game, 30);
    game.draft.nodes[1]!.x += 3;
    game.commit();
    addNode(game.draft, 'ci', 0, 0);
    game.commit();
    expect(game.edits.length).toBe(1);
  });

  test('a save from other rules or another seed keeps the factory and restarts the run', () => {
    const game = new Game(1, null);
    setWip(game, 3);
    game.commit();
    playTo(game, 100);
    const save = game.toSave();
    for (const other of [new Game(1, parseSave(JSON.stringify({ ...save, rules: save.rules + 1 }))), reload(game, 2)]) {
      expect(other.restored).toBe(false);
      expect(other.sim.t).toBe(0);
      expect(other.draft).toEqual(game.draft);
    }
  });

  test('parseSave refuses what is not a save', () => {
    expect(parseSave(null)).toBeNull();
    expect(parseSave('{')).toBeNull();
  });
});
