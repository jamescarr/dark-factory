/**
 * The words of the news line: what the outside world did, in the third person and plain. Pure:
 * news readings in, strings out. Only an outside event landing is news here; what happens to the
 * incident it opens is told in the production band. Nothing in it needs a sensor, because an
 * outside event is announced when it lands.
 */
import type { NewsReading } from '../engine/readings';
import { clockTime, sentence, text } from './format';

/** Placeholder until the balance bullet: how many events the News tab keeps, and how many the top bar line shows. */
export const NEWS_KEPT = { tab: 30, line: 3 } as const;

/** What each event of the deck says when it lands; an event with no line here is told by its name. */
export const OUTSIDE_WORDS: Readonly<Record<string, string>> = {
  'bad dependency': 'A dependency went bad.',
  'cost spike': 'Cloud costs spiked.',
  'expired certificate': 'A certificate expired.',
  'flaky ci': 'CI turned flaky.',
  'provider outage': 'A provider is down.',
  'traffic spike': 'Traffic spiked.',
};

export interface OutsideNote {
  readonly day: number;
  /** `Day 21 02:03`. */
  readonly when: string;
  readonly text: string;
  /** The incident the event opened. */
  readonly incident: number;
}

/** One outside event landing as a line, or null for any other news. */
export function describeOutside(news: NewsReading): OutsideNote | null {
  if (news.what !== 'landed') return null;
  return {
    day: news.day,
    when: `Day ${text(news.day)} ${clockTime(news.minute)}`,
    text: OUTSIDE_WORDS[news.event] ?? `${sentence(news.event)}.`,
    incident: news.incident,
  };
}

/** `kept` with the events in `news` (oldest first) put in front, newest first, and only the last thirty kept. */
export function keepOutside(kept: readonly OutsideNote[], news: readonly NewsReading[]): OutsideNote[] {
  const added: OutsideNote[] = [];
  for (const item of news) {
    const note = describeOutside(item);
    if (note) added.unshift(note);
  }
  return [...added, ...kept].slice(0, NEWS_KEPT.tab);
}

/** The pieces of the top bar line, newest first: `Day 21: A provider is down.` */
export function lineOf(kept: readonly OutsideNote[]): string[] {
  return kept.slice(0, NEWS_KEPT.line).map(note => `Day ${text(note.day)}: ${note.text}`);
}
