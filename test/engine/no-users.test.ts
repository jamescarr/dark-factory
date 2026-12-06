import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';

const layout = (name: string) => LAYOUTS.find(l => l.name === name)!.inputs;
const idle = BOTS.find(b => b.name === 'idle')!;

/** The routed-tiers tickets sent straight to one worker of `kind`, in place of the router. */
function alone(kind: string): readonly Command[] {
  const inputs = layout('routed-tiers');
  return [
    { type: 'open' },
    ...inputs.filter(c => c.type === 'place' && c.kind === 'fixture'),
    { type: 'place', kind, x: 480, y: 80 },
    ...inputs.filter(c => c.type === 'set'),
    ...[1, 2, 3].map((from): Command => ({ type: 'wire', from, fromPort: 'tickets', to: 4, toPort: 'tickets' })),
  ];
}

/**
 * Dollars spent for each run of a worker, on a factory nobody uses: traffic is pinned at no users and
 * the price is past what any segment bears, so no one ever subscribes and nothing the part protects
 * is at stake. What is left is what the part costs and what it saves in running the line.
 */
function perRun(inputs: readonly Command[], days: number, seed: number): number {
  const priced = [...inputs, { type: 'price', value: 1000 } as const];
  const { lines, replayMatches } = play(RULES, { layout: { name: 'no users', inputs: priced }, bot: idle, days, seed, users: 0 });
  expect(replayMatches).toBe(true);
  const read = Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(': ')), l.slice(l.indexOf(': ') + 2)]));
  expect(read.subscribers).toBe('0');
  return Number(read.cost) / Number(read.runs);
}

/** Each new part against its own layout without it, with the days and seed its bullet named. */
const PARTS: readonly { part: string; days: number; seed: number; withIt: readonly Command[]; without: readonly Command[] }[] = [
  { part: 'threshold', days: 60, seed: 1, withIt: layout('freeze-on-alert'), without: layout('freeze-on-alert').slice(0, -3) },
  { part: 'change router', days: 30, seed: 1, withIt: layout('two-strikes'), without: layout('loop') },
  { part: 'model router', days: 30, seed: 1, withIt: layout('routed-tiers'), without: alone('worker top') },
  { part: 'error budget', days: 90, seed: 1, withIt: layout('budget-freeze'), without: layout('live-responder') },
  { part: 'fuel stop', days: 30, seed: 1, withIt: layout('fuel-stop'), without: layout('fuel-stop').slice(0, -2) },
  { part: 'mutation testing', days: 90, seed: 1, withIt: layout('loop-unprotected-mutation'), without: layout('loop-unprotected-mutation').slice(0, -2) },
  { part: 'holdout scenarios', days: 30, seed: 1, withIt: layout('loop-holdout'), without: layout('loop-unprotected') },
  { part: 'evaluator', days: 10, seed: 1, withIt: layout('loop-evaluator'), without: layout('loop') },
  { part: 'digital twin', days: 60, seed: 1, withIt: layout('live-twin'), without: layout('live') },
  { part: 'gateway', days: 60, seed: 1, withIt: layout('live-gateway'), without: layout('live-gateway').slice(0, -1) },
  { part: 'autoscaler', days: 60, seed: 1, withIt: layout('live-autoscaled'), without: layout('live') },
  { part: 'chaos', days: 180, seed: 1, withIt: layout('live-chaos'), without: layout('live-responder') },
  { part: 'sandbox', days: 180, seed: 1, withIt: layout('live-responder-sandboxed'), without: layout('live-responder-write') },
];

describe('on a factory with no users a new part costs more than it saves', () => {
  for (const { part, days, seed, withIt, without } of PARTS) {
    test(`${part}: each run costs more with it than in its own layout without it`, () => {
      expect(perRun(withIt, days, seed)).toBeGreaterThan(perRun(without, days, seed));
    }, 60000);
  }
});
