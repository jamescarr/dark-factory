/**
 * Run the engine with no UI and print `key: value` lines.
 *
 *   bun run play [--layout <name>] [--bot <name>] --days <n> --seed <n> [--users <n>] [--no-deck]
 */
import { parseArgs } from 'node:util';
import { BOTS } from '../engine/bots';
import { RULES } from '../engine/catalog';
import { LAYOUTS } from '../engine/layouts';
import { play } from '../engine/play';

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}

const { values } = parseArgs({
  options: {
    layout: { type: 'string', default: 'empty' },
    bot: { type: 'string', default: 'idle' },
    days: { type: 'string', default: '30' },
    seed: { type: 'string', default: '1' },
    users: { type: 'string' },
    'no-deck': { type: 'boolean', default: false },
  },
});

const layout = LAYOUTS.find(l => l.name === values.layout);
if (!layout) fail(`unknown layout ${values.layout}; one of ${LAYOUTS.map(l => l.name).join(', ')}`);
const bot = BOTS.find(b => b.name === values.bot);
if (!bot) fail(`unknown bot ${values.bot}; one of ${BOTS.map(b => b.name).join(', ')}`);
const days = Number(values.days);
if (!Number.isInteger(days) || days < 0) fail(`--days must be a whole number, got ${values.days}`);
const seed = Number(values.seed);
if (!Number.isInteger(seed)) fail(`--seed must be a whole number, got ${values.seed}`);
const users = values.users === undefined ? undefined : Number(values.users);
if (users !== undefined && (!Number.isInteger(users) || users < 0)) fail(`--users must be a whole number, got ${values.users}`);

const { lines, replayMatches } = play(RULES, { layout, bot, days, seed, users, deck: values['no-deck'] ? false : undefined });
console.log(lines.join('\n'));
if (!replayMatches) process.exit(1);
