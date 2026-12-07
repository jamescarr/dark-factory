import type { Command } from '../input';
import type { Layout } from '../layout';

const WORKERS = 8;

/**
 * Tickets from a fixture into eight workers, their changes into one unit-tests gate, and what passes
 * to merge; with `queued`, through a merge queue first. A failed change goes back to a worker. Parts
 * take ids 1 (the fixture), 2 to 9 (the workers), 10 (unit tests), then the queue (11) when there is
 * one, and merge. The tickets come often enough to keep every worker busy, so runs overlap.
 */
export function wideLoopOf(queued: boolean): Command[] {
  const gate = WORKERS + 2;
  const queue = gate + 1;
  const merge = queued ? queue + 1 : queue;
  const workers = Array.from({ length: WORKERS }, (_, i) => 2 + i);
  const rework = (from: number): Command[] => workers.map(worker => ({ type: 'wire', from, fromPort: 'failed', to: worker, toPort: 'rework' }));
  return [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    ...workers.map((_, i): Command => ({ type: 'place', kind: 'worker mid', x: 240, y: i * 120 })),
    { type: 'place', kind: 'unit tests', x: 480, y: 0 },
    ...(queued ? [{ type: 'place', kind: 'merge queue', x: 720, y: 0 } satisfies Command] : []),
    { type: 'place', kind: 'merge', x: 720 + (queued ? 240 : 0), y: 0 },
    { type: 'set', id: 1, setting: 'every', value: 6 },
    { type: 'set', id: 1, setting: 'count', value: 10000 },
    { type: 'set', id: 1, setting: 'difficulty', value: 0.7 },
    ...workers.flatMap((worker): Command[] => [
      { type: 'wire', from: 1, fromPort: 'tickets', to: worker, toPort: 'tickets' },
      { type: 'wire', from: worker, fromPort: 'done', to: gate, toPort: 'in' },
    ]),
    ...rework(gate),
    { type: 'wire', from: gate, fromPort: 'done', to: queued ? queue : merge, toPort: 'in' },
    ...(queued ? [{ type: 'wire', from: queue, fromPort: 'done', to: merge, toPort: 'in' } satisfies Command, ...rework(queue)] : []),
  ];
}

/** The `loop` layout with eight workers in front of one unit-tests gate: their runs overlap, so changes conflict on a codebase of one module. */
export const wideLoop: Layout = { name: 'wide-loop', compared: true, inputs: wideLoopOf(false) };
