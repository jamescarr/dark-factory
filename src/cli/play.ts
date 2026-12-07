/**
 * Run the engine with no UI and print `key: value` lines.
 *
 *   bun run play [--layout <name>] [--bot <name>] --days <n> --seed <n> [--start <name>] [--users <n>] [--no-deck] [--seen] [--why <act>]
 *   bun run play [--layout <name>] [--bot <name>] --days <n> --seeds <a>-<b> [--start <name>] [--users <n>] [--no-deck] [--seen]
 *
 * Without `--seen` the summary prints every number the engine keeps; with it, only what the layout's
 * sensors report, as the player would see it. With `--why <act>` the last line says whether that act
 * is possible when the run stops, and the reason when it is not. `--start` names the starting cash
 * (lean, standard or flush); a run names `standard` when it is absent.
 */
import { parseArgs } from 'node:util';
import { ACTS } from '../engine/acts';
import { BOTS } from '../engine/bots';
import { RULES } from '../engine/catalog';
import { LAYOUTS } from '../engine/layouts';
import { parseSeeds, play, playSeeds } from '../engine/play';
import { isStart, STARTS } from '../engine/systems/ledger';

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}

const { values } = parseArgs({
  options: {
    layout: { type: 'string', default: 'empty' },
    bot: { type: 'string', default: 'idle' },
    days: { type: 'string', default: '30' },
    seed: { type: 'string' },
    seeds: { type: 'string' },
    users: { type: 'string' },
    'no-deck': { type: 'boolean', default: false },
    seen: { type: 'boolean', default: false },
    why: { type: 'string' },
    start: { type: 'string' },
  },
});

const layout = LAYOUTS.find(l => l.name === values.layout);
if (!layout) fail(`unknown layout ${values.layout}; one of ${LAYOUTS.map(l => l.name).join(', ')}`);
const bot = BOTS.find(b => b.name === values.bot);
if (!bot) fail(`unknown bot ${values.bot}; one of ${BOTS.map(b => b.name).join(', ')}`);
const days = Number(values.days);
if (!Number.isInteger(days) || days < 0) fail(`--days must be a whole number, got ${values.days}`);
if (values.seed !== undefined && values.seeds !== undefined) fail('give --seed or --seeds, not both');
const seed = Number(values.seed ?? '1');
if (!Number.isInteger(seed)) fail(`--seed must be a whole number, got ${values.seed}`);
const seeds = values.seeds === undefined ? undefined : parseSeeds(values.seeds);
if (values.seeds !== undefined && !seeds) fail(`--seeds must be two whole numbers, a-b, with a no greater than b, got ${values.seeds}`);
const users = values.users === undefined ? undefined : Number(values.users);
if (users !== undefined && (!Number.isInteger(users) || users < 0)) fail(`--users must be a whole number, got ${values.users}`);
const { start } = values;
if (start !== undefined && !isStart(start)) fail(`unknown start ${start}; one of ${Object.keys(STARTS).join(', ')}`);

if (values.why !== undefined && !ACTS.some(a => a.name === values.why)) fail(`unknown act ${values.why}; one of ${ACTS.map(a => a.name).join(', ')}`);
if (values.why !== undefined && values.seeds !== undefined) fail('--why asks about one run: give --seed, not --seeds');

const deck = values['no-deck'] ? false : undefined;
const seen = values.seen;
const { lines, replayMatches } = seeds
  ? playSeeds(RULES, { layout, bot, days, seeds, users, deck, seen, start })
  : play(RULES, { layout, bot, days, seed, users, deck, seen, why: values.why, start });
console.log(lines.join('\n'));
if (!replayMatches) process.exit(1);
