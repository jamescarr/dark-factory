/** A headless run: a layout, a bot, some days, a seed. Prints `key: value` lines; a bullet adds lines and never renames one. */
import type { Bot } from './bot';
import { CLOCK } from './clock';
import type { Layout } from './layout';
import { readings } from './readings';
import type { Rules } from './rules';
import { formatDigest, parseSave, restore, Run } from './run';
import { scoreLine } from './scores';

export interface PlayOptions {
  readonly layout: Layout;
  readonly bot: Bot;
  readonly days: number;
  readonly seed: number;
  /** Pins the users production serves; traffic follows the subscribers when absent. */
  readonly users?: number;
  /** False switches the deck of outside events off; it is on when absent. */
  readonly deck?: boolean;
}

export function play(rules: Rules, { layout, bot, days, seed, users, deck }: PlayOptions): { lines: string[]; replayMatches: boolean } {
  const run = new Run(rules, seed);
  for (const command of layout.inputs) {
    if (!run.submit(command)) throw new Error(`layout ${layout.name}: an input was refused (${JSON.stringify(command)})`);
  }
  if (users !== undefined && !run.submit({ type: 'traffic', users })) throw new Error(`${users} is not a number of users`);
  if (deck === false && !run.submit({ type: 'deck', dealt: false })) throw new Error('the deck could not be switched off');
  const policy = bot.start();
  const end = days * CLOCK.minutesPerDay;
  while (run.world.t < end && run.world.ended === null) {
    // A refused command is a click that did nothing.
    for (const command of policy(run.world)) run.submit(command);
    run.step();
  }

  const saved = parseSave(JSON.stringify(run.save()));
  const again = saved ? restore(rules, saved) : null;
  const replayMatches = again !== null && again.digest === run.digest;

  const lines = [`layout: ${layout.name}`, `bot: ${bot.name}`, `seed: ${seed}`];
  for (const { key, value } of readings(run.world)) lines.push(`${key}: ${value}`);
  lines.push(scoreLine(run.world));
  lines.push(`digest: ${formatDigest(run.digest)}`, `replay: ${replayMatches ? 'match' : 'differs'}`);
  return { lines, replayMatches };
}
