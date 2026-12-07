import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import type { Request } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { Run } from '../../src/engine/run';
import { MIX, ORDER, TAKES, TOOLS } from '../../src/engine/tracker';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const row = (kind: string) => RULES.parts.get(kind)!;
const act = (name: string, args: Record<string, number | string> = {}): Command => ({ type: 'act', act: name, args });
const idle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;
const taken = (run: Run) => run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'taken');
const requestsOf = (run: Run): Request[] => [...run.world.items.values()].filter((item): item is Request => item.type === 'request');

function doAct(run: Run, name: string): void {
  expect(run.submit(act(name))).toBe(true);
  do run.step();
  while (!idle(run));
}

function submit(run: Run, commands: readonly Command[]): void {
  for (const command of commands) expect(run.submit(command)).toBe(true);
}

function stepTo(run: Run, minute: number): void {
  while (run.world.t < minute) run.step();
}

const COLLECTOR: Command = { type: 'place', kind: 'feedback collector', x: 0, y: 0 };

describe('the rows', () => {
  const connector = row('tracker connector');
  const worker = row('worker mid');

  test('the three workers list a tools input, takes and order, and nothing else does', () => {
    const tooled = [...RULES.parts.values()].filter(r => r.ports.some(p => p.dir === 'in' && p.name === TOOLS.name)).map(r => r.kind);
    expect(tooled.sort()).toEqual(['worker cheap', 'worker mid', 'worker top']);
    for (const r of RULES.parts.values()) {
      const has = (name: string) => r.settings.some(s => s.name === name);
      expect([has(TAKES.name), has(ORDER.name), has(MIX.name)]).toEqual([tooled.includes(r.kind), tooled.includes(r.kind), tooled.includes(r.kind)]);
    }
  });

  test('a worker starts taking tickets only, oldest first', () => {
    expect([TAKES, ORDER, MIX].map(s => s.options![s.value])).toEqual(['tickets', 'oldest first', 'as it comes']);
  });

  test('only the tracker connector connects, and it is a controller with rent, a tools output and an access setting', () => {
    expect([...RULES.parts.values()].filter(r => r.connects).map(r => r.kind)).toEqual(['tracker connector']);
    expect(connector).toMatchObject({ role: 'controller', unlock: 'ten merges' });
    expect(connector.rent).toBeGreaterThan(0);
    expect(connector.ports).toEqual([{ name: 'tools', dir: 'out', carries: 'signal' }]);
    expect(connector.settings.map(s => [s.name, s.options])).toEqual([['access', ['read', 'comment', 'write']]]);
  });

  test('a row that breaks the rules of the connector is refused', () => {
    const bad = (spec: Partial<typeof worker>) => () => checkRow(partRow({ ...worker, ...spec }));
    expect(bad({ settings: worker.settings.filter(s => s.name !== TAKES.name) })).toThrow('has a takes setting');
    expect(bad({ settings: worker.settings.filter(s => s.name !== ORDER.name) })).toThrow('input has a order setting');
    expect(bad({ settings: worker.settings.filter(s => s.name !== MIX.name) })).toThrow('input has a mix setting');
    expect(bad({ ports: worker.ports.filter(p => p.name !== TOOLS.name) })).toThrow('only a part with a tools input has a takes setting');
    expect(bad({ ports: worker.ports.map(p => (p.name === TOOLS.name ? { ...p, carries: 'ticket' as const } : p)) })).toThrow('signal input');
    expect(bad({ role: 'gate', settings: worker.settings.filter(s => s.name !== 'version') })).toThrow('only a worker that rolls changes');
    expect(bad({ ports: worker.ports.filter(p => p.name !== 'requests') })).toThrow('takes tickets and requests');
    const connects = (spec: Partial<typeof connector>) => () => checkRow(partRow({ ...connector, ...spec }));
    expect(connects({ settings: [] })).toThrow('has an access setting');
    expect(connects({ role: 'worker' })).toThrow('is a controller');
    expect(connects({ ports: [] })).toThrow('one signal output');
    expect(() => checkRow(partRow({ ...connector, connects: false }))).toThrow('only a part that connects has an access setting');
  });
});

describe('what a connector sends', () => {
  test('a wired worker reads one more than the access level, and an unwired one reads nothing', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, [
      { type: 'place', kind: 'worker mid', x: 0, y: 0 },
      { type: 'place', kind: 'worker mid', x: 0, y: 240 },
      { type: 'place', kind: 'tracker connector', x: 240, y: 0 },
      { type: 'wire', from: 3, fromPort: 'tools', to: 1, toPort: 'tools' },
    ]);
    const reads: (number | undefined)[] = [];
    for (const access of [0, 1, 2]) {
      if (access > 0) submit(run, [{ type: 'set', id: 3, setting: 'access', value: access }]);
      run.step();
      run.step();
      reads.push(run.world.stations.get(1)!.signals.get('tools'));
      expect(run.world.stations.get(2)!.signals.get('tools')).toBeUndefined();
    }
    expect(reads).toEqual([1, 2, 3]);
  });
});

describe('a worker with a connector', () => {
  const worker: Command = { type: 'place', kind: 'worker mid', x: 240, y: 0 };
  const connector: Command = { type: 'place', kind: 'tracker connector', x: 480, y: 0 };

  test('takes the tickets the player writes with no prompt, and without one they wait for the player', () => {
    const wired = openRun(new Run(RULES, 1));
    submit(wired, [worker, connector, { type: 'wire', from: 2, fromPort: 'tools', to: 1, toPort: 'tools' }]);
    doAct(wired, 'write ticket');
    doAct(wired, 'write ticket');
    stepTo(wired, DAY);
    expect(taken(wired)).toHaveLength(2);
    expect(wired.world.hand.byAct.get('prompt')).toBeUndefined();
    expect([...wired.world.items.values()].map(i => i.type)).toEqual(['change', 'change']);

    const bare = openRun(new Run(RULES, 1));
    submit(bare, [worker]);
    doAct(bare, 'write ticket');
    doAct(bare, 'write ticket');
    stepTo(bare, DAY);
    expect(taken(bare)).toHaveLength(0);
    expect([...bare.world.items.values()].map(i => i.type)).toEqual(['ticket', 'ticket']);
  });

  test('takes a request only while its takes setting says so, and runs a request as a ticket', () => {
    const wire: Command[] = [{ type: 'wire', from: 3, fromPort: 'tools', to: 2, toPort: 'tools' }];
    const play3 = (takes: number) => {
      const run = openRun(new Run(RULES, 1));
      submit(run, [COLLECTOR, { ...worker }, { ...connector }, ...wire, ...(takes === 0 ? [] : [{ type: 'set' as const, id: 2, setting: 'takes', value: takes }]), { type: 'traffic', users: 1000 }]);
      stepTo(run, 3 * DAY);
      return run;
    };
    const tickets = play3(0);
    expect(requestsOf(tickets).length).toBeGreaterThan(0);
    expect(taken(tickets)).toHaveLength(0);

    const both = play3(1);
    const ids = taken(both).map(e => e.data.id as number);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.some(id => both.world.items.get(id)?.type === 'change')).toBe(true);
    expect(ids.every(id => both.world.items.get(id)?.type !== 'ticket')).toBe(true);
    expect(both.world.stations.get(2)!.settings.takes).toBe(1);
  });

  test('takes the oldest first, or the most wanted first, from the same backlog', () => {
    const first = (order: number) => {
      const run = openRun(new Run(RULES, 1));
      submit(run, [COLLECTOR, { type: 'traffic', users: 1000 }]);
      stepTo(run, 3 * DAY);
      const waiting = requestsOf(run);
      submit(run, [
        { type: 'place', kind: 'worker mid', x: 240, y: 0 },
        { type: 'place', kind: 'tracker connector', x: 480, y: 0 },
        { type: 'set', id: 2, setting: 'takes', value: 1 },
        ...(order === 0 ? [] : [{ type: 'set' as const, id: 2, setting: 'order', value: order }]),
        { type: 'wire', from: 3, fromPort: 'tools', to: 2, toPort: 'tools' },
      ]);
      stepTo(run, run.world.t + 5);
      return { waiting, id: taken(run)[0]!.data.id as number };
    };
    const oldest = first(0);
    const wanted = first(1);
    const loudest = oldest.waiting.reduce((best, r) => (r.wanted > best.wanted ? r : best));
    expect(oldest.id).toBe(Math.min(...oldest.waiting.map(r => r.id)));
    expect(wanted.id).toBe(loudest.id);
    expect(wanted.id).not.toBe(oldest.id);
  });

  test('takes nothing while its dispatch is off', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, [worker, connector, { type: 'wire', from: 2, fromPort: 'tools', to: 1, toPort: 'tools' }, { type: 'set', id: 1, setting: 'dispatch', value: 0 }]);
    doAct(run, 'write ticket');
    stepTo(run, DAY);
    expect(taken(run)).toHaveLength(0);
    expect([...run.world.items.values()].map(i => i.type)).toEqual(['ticket']);
  });
});

describe('the backlog-pull layout', () => {
  const layout = LAYOUTS.find(l => l.name === 'backlog-pull')!;
  const idleBot = BOTS.find(b => b.name === 'idle')!;
  const line = (lines: readonly string[], key: string) => Number(lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2));

  test('workers pull with no act and ship; unplugged, the requests wait for the player', () => {
    const plugged = play(RULES, { layout, bot: idleBot, days: 30, seed: 1, users: 1000 });
    expect(plugged.replayMatches).toBe(true);
    expect(line(plugged.lines, 'pulled by workers')).toBeGreaterThan(0);
    expect(line(plugged.lines, 'merged')).toBeGreaterThan(0);
    expect(line(plugged.lines, 'acts')).toBe(0);

    const unplugged = { ...layout, inputs: layout.inputs.filter(c => !(c.type === 'wire' && c.fromPort === 'tools')) };
    const bare = play(RULES, { layout: unplugged, bot: idleBot, days: 30, seed: 1, users: 1000 });
    expect(line(bare.lines, 'pulled by workers')).toBe(0);
    expect(line(bare.lines, 'backlog')).toBeGreaterThan(0);
    expect(line(bare.lines, 'backlog')).toBeGreaterThan(line(plugged.lines, 'backlog'));
  });
});
