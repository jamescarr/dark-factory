/**
 * Run every layout marked for comparison at three pinned sizes and print the best three at each.
 *
 *   bun run sweep [--days <n>] [--seed <n>]
 *
 * The sizes are 100, 2,000 and 20,000 users. Each size prints a `tier:` line and the three layouts
 * with the best margin; the run is the idle bot's, so no act is ever issued.
 */
import { parseArgs } from 'node:util';
import { BOTS } from '../engine/bots';
import { RULES } from '../engine/catalog';
import { sweep } from '../engine/sweep';

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}

const { values } = parseArgs({
  options: {
    days: { type: 'string', default: '180' },
    seed: { type: 'string', default: '1' },
  },
});

const days = Number(values.days);
if (!Number.isInteger(days) || days < 0) fail(`--days must be a whole number, got ${values.days}`);
const seed = Number(values.seed);
if (!Number.isInteger(seed)) fail(`--seed must be a whole number, got ${values.seed}`);
const bot = BOTS.find(b => b.name === 'idle');
if (!bot) fail('no idle bot');

const { lines, replayMatches } = sweep(RULES, { bot, days, seed });
console.log(lines.join('\n'));
if (!replayMatches) process.exit(1);
