/**
 * The codebase: a stock of code that grows with every merged change, by the size of its ticket,
 * and shrinks again when a change is pulled back out of a release (see `codebase.ts`). It changes
 * only by the events it sees. It also counts the tokens billed for the runs that began in each
 * month, so the player can see what a growing codebase does to the price of a run.
 */
import { byMonth, monthOf } from '../clock';
import { CODEBASE, type Codebase } from '../codebase';
import { rolls } from '../part';
import type { System } from '../system';

export const codebase: System<Codebase> = {
  name: 'codebase',
  tuning: CODEBASE,
  init: () => ({ size: 0, tokens: [], runs: [] }),
  on(world, state, event) {
    switch (event.kind) {
      case 'item':
        switch (event.data.op) {
          case 'merged':
          case 'pulled': {
            const change = world.items.get(event.data.id as number);
            if (change?.type !== 'change') return;
            state.size += (event.data.op === 'merged' ? 1 : -1) * CODEBASE[change.size];
            return;
          }
          case 'started': {
            const row = world.stations.get(event.data.part as number)?.row;
            if (!row || !rolls(row)) return;
            const month = monthOf(event.t);
            state.tokens[month] = (state.tokens[month] ?? 0) + (event.data.tokens as number);
            state.runs[month] = (state.runs[month] ?? 0) + 1;
          }
        }
    }
  },
  readings(world, state) {
    const average: number[] = [];
    state.runs.forEach((runs, month) => {
      average[month] = Math.round(((state.tokens[month] ?? 0) / runs) * 100) / 100;
    });
    return [
      { key: 'codebase size', value: state.size },
      { key: 'tokens per run by month', value: byMonth(world.t, average) },
    ];
  },
};
