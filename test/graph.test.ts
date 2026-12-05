import { describe, expect, test } from 'bun:test';
import { addNode, connect, graphFromConfig, newNode, parseGraph, removeNode, validate, type FactoryGraph } from '../src/sim/graph';
import { PRESETS } from '../src/sim/presets';
import { build } from './layout';

const problemsOf = (g: FactoryGraph) => validate(g).map(p => [p.node, p.message]);

describe('factory graph', () => {
  test('every preset is a valid layout', () => {
    for (const config of Object.values(PRESETS)) expect(validate(graphFromConfig(config))).toEqual([]);
  });

  test('an unwired output is a problem only on a live part', () => {
    const g = graphFromConfig(PRESETS['by-hand']);
    const ci = addNode(g, 'ci', 0, 0);
    expect(validate(g)).toEqual([]);
    connect(g, 'work', 'out', ci.id);
    expect(problemsOf(g)).toEqual([[ci.id, 'CI: output is not connected']]);
  });

  test('reports a loop between two gates', () => {
    const g = build(['backlog', 'work', 'ci', 'checks', 'merge'], ['backlog>work', 'work>ci', 'ci>checks', 'checks>ci']);
    expect(problemsOf(g)).toEqual([['ci', 'CI: part of a loop (CI → LOCAL CHECKS → CI); work flows one way, from BACKLOG to MERGE']]);
  });

  test('work is built exactly once on every path', () => {
    const unbuilt = 'CI: gets work no worker has built yet; put WORKERS before it';
    expect(problemsOf(build(['backlog', 'ci', 'work', 'merge'], ['backlog>ci', 'ci>work', 'work>merge']))).toEqual([['ci', unbuilt]]);
    expect(problemsOf(build(['backlog', 'ci', 'merge'], ['backlog>ci', 'ci>merge']))).toEqual([['ci', unbuilt]]);
    expect(problemsOf(build(['backlog', 'work', 'work-2:work', 'merge'], ['backlog>work', 'work>work-2', 'work-2>merge']))).toEqual([
      ['work-2', 'WORKERS 2: gets changes that are already built; a worker only takes work that has not been built'],
    ]);
  });

  test('no path passes the same gate twice', () => {
    expect(problemsOf(build(['backlog', 'work', 'ci', 'ci-2:ci', 'merge'], ['backlog>work', 'work>ci', 'ci>ci-2', 'ci-2>merge']))).toEqual([
      ['ci-2', 'CI 2: changes arriving here already passed CI 1; the same gate twice finds nothing new'],
    ]);
    const lanes = build(
      ['backlog', 'work', 'split:router', 'ci', 'ci-2:ci', 'merge'],
      ['backlog>work', 'work>split', 'split.match>ci', 'split.else>ci-2', 'ci>merge', 'ci-2>merge'],
    );
    expect(validate(lanes)).toEqual([]);
  });

  test('parseGraph rejects bad shapes and keeps good ones', () => {
    const good = graphFromConfig(PRESETS['spec-writer']);
    expect(parseGraph(JSON.parse(JSON.stringify(good)))).toEqual(good);
    const json = () => JSON.parse(JSON.stringify(graphFromConfig(PRESETS.manager))) as FactoryGraph;
    const missing = json();
    missing.wires.push({ from: 'ci', port: 'out', to: 'nowhere' });
    const twoBacklogs = json();
    twoBacklogs.nodes.push(newNode('backlog', 'backlog-2', 0, 0));
    const badPort = json();
    badPort.wires.find(w => w.from === 'ci')!.port = 'match';
    const noWip = json();
    const backlog = noWip.nodes[0]!;
    if (backlog.kind === 'backlog') backlog.wip = 0;
    for (const bad of [missing, twoBacklogs, badPort, noWip]) expect(parseGraph(bad)).toBeNull();
  });

  test('editing keeps one wire per port and the fixed parts in place', () => {
    const g = graphFromConfig(PRESETS.manager);
    expect(connect(g, 'work', 'out', 'ci')).toBe(true);
    expect(g.wires.filter(w => w.from === 'work' && w.port === 'out')).toEqual([{ from: 'work', port: 'out', to: 'ci' }]);
    expect(connect(g, 'ci', 'out', 'ci')).toBe(false);
    expect(connect(g, 'ci', 'out', 'backlog')).toBe(false);
    expect(removeNode(g, 'checks')).toBe(true);
    expect(g.wires.some(w => w.from === 'checks' || w.to === 'checks')).toBe(false);
    expect(removeNode(g, 'backlog')).toBe(false);
    expect(g.nodes.some(n => n.id === 'backlog')).toBe(true);
  });
});
