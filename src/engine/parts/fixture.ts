import { CONFLICT } from '../conflict';
import { KINDS, SCRIPTED_TYPES, SIZES } from '../item';
import { NEEDS } from '../market';
import { partRow, type SettingRow } from '../part';

const quality = (name: string): SettingRow => ({ name, min: 0, max: 1, step: 0.05, value: 1 });

/**
 * Emits scripted items from its own settings: `item` picks the type, `every` is the minutes
 * between items, `count` how many in all, and a change gets the four quality settings. `size` is
 * the size of each ticket and change, and `kind` its kind of work. `modules` is how many modules each debt ticket and change adds when its change merges (0 adds none; other kinds add none). `need` is the need a change answers, or -1 for none;
 * `merged` set to 1 has each change count as merged the minute it is made. With `count` at 0 it
 * only receives. For headless layouts only; a palette never lists it.
 */
export const fixture = partRow({
  kind: 'fixture',
  role: 'source',
  icon: 'fixture',
  says: 'Emits scripted work for a headless layout.',
  scripted: true,
  // A fixture also takes tickets, one at a time, so a headless layout can use one as a receiver.
  capacity: 1,
  time: 1,
  ports: [
    { name: 'tickets', dir: 'out', carries: 'ticket' },
    { name: 'changes', dir: 'out', carries: 'change' },
    { name: 'releases', dir: 'out', carries: 'release' },
    { name: 'in', dir: 'in', carries: 'ticket', queue: 4 },
    { name: 'done', dir: 'out', carries: 'ticket' },
  ],
  settings: [
    { name: 'item', min: 0, max: SCRIPTED_TYPES.length - 1, step: 1, value: 0, options: SCRIPTED_TYPES },
    { name: 'every', min: 1, max: 1440, step: 1, value: 60 },
    { name: 'count', min: 0, max: 10000, step: 1, value: 12 },
    quality('correctness'),
    quality('fit'),
    quality('operability'),
    quality('maintainability'),
    { name: 'difficulty', min: 0, max: 1, step: 0.05, value: 0.5 },
    { name: 'size', min: 0, max: SIZES.length - 1, step: 1, value: 0, options: SIZES },
    { name: 'kind', min: 0, max: KINDS.length - 1, step: 1, value: 0, options: KINDS },
    { name: 'modules', min: 0, max: CONFLICT.split, step: 1, value: 0 },
    { name: 'need', min: -1, max: NEEDS - 1, step: 1, value: -1 },
    { name: 'merged', min: 0, max: 1, step: 1, value: 0, options: ['no', 'yes'] },
  ],
});
