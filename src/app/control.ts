/**
 * What a part says of the signals that steer it: what holds it, which output a router has open, and
 * where a controller's input stands against its level. A line for the tile (short) and a sentence for
 * the inspector. Pure: a control reading and a way to name a part in, strings out. It names no part kind.
 */
import type { ControlReading, LevelReading } from '../engine/readings';
import { text } from './format';

/** What a part is called on screen. */
export type Namer = (part: number) => string;

const SIDE = { over: 'over', at: 'at', under: 'under' } as const;

/** The one line a tile shows under its state word, or null when the part has nothing to say. A part held by a model version that stopped names the version; a part held by a signal names what holds it. */
export function tileLine(control: ControlReading | null, name: Namer): string | null {
  if (!control) return null;
  if (control.stopped !== null) return `version ${text(control.stopped)} stopped`;
  if (control.heldBy.length > 0) return `held by ${control.heldBy.map(name).join(', ')}`;
  if (control.live) return `sends out of ${control.live}`;
  const { level } = control;
  if (!level) return null;
  return level.input === null || level.side === null ? `level ${text(level.level)}, no input` : `${text(level.input)} ${SIDE[level.side]} level ${text(level.level)}`;
}

function levelSentence(level: LevelReading): string {
  if (level.input === null || level.side === null) return `Nothing has reached its input yet; its level is ${text(level.level)}.`;
  const against = level.side === 'at' ? 'exactly at' : `${SIDE[level.side]}`;
  return `Its input reads ${text(level.input)}, ${against} its level of ${text(level.level)}.`;
}

/** The sentences the inspector shows under a part's role: what holds it, which output is open, where its input stands. Empty when there is nothing to say. */
export function inspectorLines(control: ControlReading | null, name: Namer): string[] {
  if (!control) return [];
  const out: string[] = [];
  if (control.stopped !== null) out.push(`Held: version ${text(control.stopped)} of its model has stopped. It runs again once it is swapped to a version that is out.`);
  if (control.heldBy.length > 0) out.push(`Held by ${control.heldBy.map(name).join(', ')}: it starts no new work until the signal drops.`);
  if (control.live) out.push(`Work goes out of ${control.live} now.`);
  if (control.level) out.push(levelSentence(control.level));
  return out;
}

/** What a signal input does, by the name of the port; empty for a signal input without a standing meaning. */
const MEANING: Readonly<Record<string, string>> = {
  hold: 'While it reads 1 or more the part starts no new work.',
  select: 'While it reads 1 or more work goes out of b, else out of a.',
  trigger: 'While it reads 1 or more the part ends an incident’s mitigate stage at once.',
  scale: 'While it reads 1 or more the part has more headroom, for a bill.',
};

/** One line for a signal input port saying what a signal on it does, or empty. */
export function portMeaning(port: string): string {
  return MEANING[port] ?? '';
}
