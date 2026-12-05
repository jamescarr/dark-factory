import { describe, expect, test } from 'bun:test';
import { partName, reachable, type PortEnd, type WireInfo } from '../../src/app/wiring';
import { partRow, passPorts } from '../../src/engine/part';

const gate = partRow({ kind: 'gate', role: 'gate', ports: passPorts('change', 4, true) });
const bin = partRow({
  kind: 'bin',
  role: 'worker',
  ports: [
    { name: 'tickets', dir: 'in', carries: 'ticket', queue: 2 },
    { name: 'alerts', dir: 'in', carries: 'signal', queue: 1 },
    { name: 'done', dir: 'out', carries: 'ticket' },
  ],
});
const rows = new Map([gate, bin].map(r => [r.kind, r]));
const rowOf = (kind: string) => rows.get(kind);
const parts = [
  { id: 1, kind: 'gate' },
  { id: 2, kind: 'bin' },
  { id: 3, kind: 'gate' },
];
const wire = (id: number, from: number, fromPort: string, to: number, toPort: string): WireInfo => ({ id, from, fromPort, to, toPort, carries: 'change' });
const done: PortEnd = { part: 1, port: 'done', dir: 'out', carries: 'change' };

describe('what a port may join', () => {
  test('an output reaches the inputs of its own type on every part, its own included, and nothing else', () => {
    expect(reachable(parts, rowOf, [], done)).toEqual([
      { part: 1, port: 'in' },
      { part: 3, port: 'in' },
    ]);
  });

  test('an input reaches the outputs of its own type', () => {
    const into: PortEnd = { part: 2, port: 'tickets', dir: 'in', carries: 'ticket' };
    expect(reachable(parts, rowOf, [], into)).toEqual([{ part: 2, port: 'done' }]);
    const signal: PortEnd = { part: 2, port: 'alerts', dir: 'in', carries: 'signal' };
    expect(reachable(parts, rowOf, [], signal)).toEqual([]);
  });

  test('a pair already joined is not offered again, while another wire at the same port is', () => {
    const wires = [wire(1, 1, 'done', 3, 'in')];
    expect(reachable(parts, rowOf, wires, done)).toEqual([{ part: 1, port: 'in' }]);
    expect(reachable(parts, rowOf, wires, { part: 1, port: 'failed', dir: 'out', carries: 'change' })).toEqual([
      { part: 1, port: 'in' },
      { part: 3, port: 'in' },
    ]);
    expect(reachable(parts, rowOf, wires, { part: 3, port: 'in', dir: 'in', carries: 'change' }).some(r => r.part === 1 && r.port === 'done')).toBe(false);
  });

  test('a part is named by its kind and number', () => {
    expect(partName('unit tests', 4)).toBe('unit tests 4');
  });
});
