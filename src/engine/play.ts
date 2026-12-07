/** A headless run: a layout, a bot, some days, a seed. Prints `key: value` lines; a bullet adds lines and never renames one. */
import type { Bot } from './bot';
import { CLOCK, dayOf } from './clock';
import { fingerprint } from './draw';
import { longestDarkRun } from './hand';
import { refusal } from './input';
import type { Layout } from './layout';
import { readings, seenReadings, whyReadings } from './readings';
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
  /** True prints only what the layout's sensors report, as the player would see it; every number is printed when absent. */
  readonly seen?: boolean;
  /** The name of an act: the run ends with a line saying whether that act is possible and, if not, why. */
  readonly why?: string;
  /** The name of the start the run opens with, submitted before the layout's inputs; `standard` when absent. */
  readonly start?: string;
}

/** Parts the `opening:` line names: the first this many placed. */
const OPENING = 6;

/** The first parts placed in a run, the layout's included, each with the day it was placed; `none` before any. */
function opening(run: Run): string {
  const placed: string[] = [];
  for (const { t, command } of run.inputs) {
    if (command.type !== 'place') continue;
    placed.push(`${command.kind} day ${dayOf(t)}`);
    if (placed.length === OPENING) break;
  }
  return placed.length === 0 ? 'none' : placed.join(', ');
}

/** One run to its end or its last day, and whether its save replays to the same digest. */
export function runOne(rules: Rules, { layout, bot, days, seed, users, deck, start }: PlayOptions): { run: Run; replayMatches: boolean } {
  const run = new Run(rules, seed);
  if (start !== undefined) {
    const command = { type: 'start', name: start } as const;
    const why = refusal(run.world, command);
    if (!run.submit(command)) throw new Error(`the start ${start} was refused, ${why}`);
  }
  for (const command of layout.inputs) {
    const why = refusal(run.world, command);
    if (!run.submit(command)) throw new Error(`layout ${layout.name}: an input was refused, ${why} (${JSON.stringify(command)})`);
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
  return { run, replayMatches: again !== null && again.digest === run.digest };
}

export function play(rules: Rules, options: PlayOptions): { lines: string[]; replayMatches: boolean } {
  const { run, replayMatches } = runOne(rules, options);
  const lines = [`layout: ${options.layout.name}`, `bot: ${options.bot.name}`, `seed: ${options.seed}`, `opening: ${opening(run)}`];
  const seen = options.seen === true;
  for (const { key, value } of seen ? seenReadings(run.world) : readings(run.world)) lines.push(`${key}: ${value}`);
  lines.push(scoreLine(run.world, seen));
  lines.push(`digest: ${formatDigest(run.digest)}`, `replay: ${replayMatches ? 'match' : 'differs'}`);
  if (options.why !== undefined) {
    const found = whyReadings(run.world).find(reading => reading.act === options.why);
    if (!found) throw new Error(`no act is named ${options.why}`);
    lines.push(`why ${found.act}: ${found.possible ? 'possible' : found.reason}`);
  }
  return { lines, replayMatches };
}

/** An inclusive range of seeds. */
export interface Seeds {
  readonly from: number;
  readonly to: number;
}

/** `a-b` as a range of whole seeds with `a` no greater than `b`, or null when the text is not one. */
export function parseSeeds(text: string): Seeds | null {
  const found = /^(-?\d+)-(\d+)$/.exec(text);
  if (!found) return null;
  const from = Number(found[1]);
  const to = Number(found[2]);
  return Number.isSafeInteger(from) && Number.isSafeInteger(to) && from <= to ? { from, to } : null;
}

export interface PlaySeedsOptions extends Omit<PlayOptions, 'seed'> {
  readonly seeds: Seeds;
}

/**
 * The same layout and bot on every seed of a range. After `seeds:` comes the start every seed opens
 * with. One line per seed says how the run ended, on
 * what day, the first month revenue covered burn, the longest run of dark days and the parts
 * unlocked; with `seen`, the first month shows only while a sensor reports spend. The digest folds the seeds' digests, and the
 * replay matches only when every seed's save does.
 */
export function playSeeds(rules: Rules, options: PlaySeedsOptions): { lines: string[]; replayMatches: boolean } {
  const { seeds } = options;
  const rows: string[] = [];
  let start: number | string | undefined;
  let digest = 0;
  let replayMatches = true;
  for (let seed = seeds.from; seed <= seeds.to; seed++) {
    const one = runOne(rules, { ...options, seed });
    const { world } = one.run;
    const truth = readings(world);
    const first = (options.seen === true ? seenReadings(world) : truth).find(reading => reading.key === 'first month in profit');
    const ended = world.ended === null ? 'alive' : world.ended;
    const profit = first === undefined && options.seen === true ? '' : `, first month in profit: ${first?.value ?? 'none'}`;
    const open = truth.find(reading => reading.key === 'parts unlocked')?.value;
    start ??= truth.find(reading => reading.key === 'start')?.value;
    rows.push(`seed ${seed}: ${ended} on day ${dayOf(world.t)}${profit}, longest run of dark days: ${longestDarkRun(world)}, parts unlocked: ${open}`);
    digest = fingerprint(formatDigest(one.run.digest), digest);
    replayMatches &&= one.replayMatches;
  }
  const lines = [`layout: ${options.layout.name}`, `bot: ${options.bot.name}`, `seeds: ${seeds.from}-${seeds.to}`];
  if (start !== undefined) lines.push(`start: ${start}`);
  lines.push(...rows, `digest: ${formatDigest(digest)}`, `replay: ${replayMatches ? 'match' : 'differs'}`);
  return { lines, replayMatches };
}
