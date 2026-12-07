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

/** What a competitor's move says when it lands. */
export const COMPETITOR_WORDS = 'A competitor shipped what users asked for.';

/** What a model version coming out, being announced to stop and stopping say, by what happened to it. */
const MODEL_WORDS: Readonly<Record<string, (news: NewsReading) => string>> = {
  new: news => `Version ${text(news.version)} of the ${news.tier} model is out.`,
  notice: news => `Version ${text(news.version)} of the ${news.tier} model stops on day ${text(news.stop)}.`,
  retired: news => `Version ${text(news.version)} of the ${news.tier} model has stopped.`,
};

export interface OutsideNote {
  /** Stays the same for one event, so the page can keep its row. */
  readonly key: string;
  readonly day: number;
  /** `Day 21 02:03`. */
  readonly when: string;
  readonly text: string;
  /** The incident the event opened; 0 for news that opens none. */
  readonly incident: number;
}

/** One piece of outside news as a line, or null for any other news. */
export function describeOutside(news: NewsReading): OutsideNote | null {
  const when = `Day ${text(news.day)} ${clockTime(news.minute)}`;
  switch (news.what) {
    case 'landed':
      return { key: `incident ${news.incident}`, day: news.day, when, text: OUTSIDE_WORDS[news.event] ?? `${sentence(news.event)}.`, incident: news.incident };
    case 'model':
      return { key: `model ${news.day}/${news.minute}/${news.tier}/${news.version}/${news.event}`, day: news.day, when, text: (MODEL_WORDS[news.event] ?? (() => `${sentence(news.tier)} model changed.`))(news), incident: 0 };
    case 'competitor':
      return { key: `competitor ${news.day}/${news.minute}`, day: news.day, when, text: COMPETITOR_WORDS, incident: 0 };
    default:
      return null;
  }
}

/** `kept` with the news in `news` (oldest first) put in front, newest first, and only the last thirty kept. */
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
