import { describe, expect, test } from 'bun:test';
import { describeOutside, keepOutside, lineOf, NEWS_KEPT, OUTSIDE_WORDS, type OutsideNote } from '../../src/app/news';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { DECK } from '../../src/engine/deck';
import { opensIncident } from '../../src/engine/outside';
import { LAYOUTS } from '../../src/engine/layouts';
import { newsReadings, readings, type NewsReading } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';

const news = (over: Partial<NewsReading>): NewsReading => ({ what: 'landed', incident: 3, event: 'provider outage', tier: '', version: 0, stop: 0, release: 0, changes: 0, by: '', minutes: 0, milestone: '', parts: [], part: 0, item: '', thing: 0, day: 20, minute: 89, ...over });

describe('the words of the news line', () => {
  test('every outside event of the deck has its own plain line, and none asks the player for anything', () => {
    expect(Object.keys(OUTSIDE_WORDS).sort()).toEqual(DECK.filter(opensIncident).map(row => row.kind));
    for (const words of Object.values(OUTSIDE_WORDS)) expect(words).toMatch(/^[A-Z][^!?:]*\.$/);
  });

  test('a landing reads as its day, its time and its line, and an event with no line is told by its name', () => {
    expect(describeOutside(news({ event: 'provider outage', incident: 2, day: 21, minute: 123 }))).toEqual({ key: 'incident 2', day: 21, when: 'Day 21 02:03', text: 'A provider is down.', incident: 2 });
    expect(describeOutside(news({ event: 'sea change' }))?.text).toBe('Sea change.');
  });

  test('only a landing is news here: an incident opening, being found or closing is told in production', () => {
    for (const what of ['opened', 'found', 'closed', 'live', 'unlocked', 'dropped'] as const) expect(describeOutside(news({ what }))).toBeNull();
  });
});

describe('what the news keeps', () => {
  const landed = (n: number) => news({ incident: n, day: n, event: DECK.filter(opensIncident)[n % 6]!.kind });

  test('the newest event comes first, and one that is not a landing is left out', () => {
    const kept = keepOutside([], [landed(1), news({ what: 'found', incident: 1 }), landed(2)]);
    expect(kept.map(n => n.incident)).toEqual([2, 1]);
    expect(keepOutside(kept, [landed(3)]).map(n => n.incident)).toEqual([3, 2, 1]);
  });

  test('only the last thirty are kept, the line shows the last three, and the line has no more than the tab', () => {
    const kept = keepOutside([], Array.from({ length: 40 }, (_, i) => landed(i + 1)));
    expect(kept).toHaveLength(NEWS_KEPT.tab);
    expect(NEWS_KEPT.tab).toBe(30);
    expect(kept[0]!.incident).toBe(40);
    expect(kept.at(-1)!.incident).toBe(11);
    expect(lineOf(kept)).toHaveLength(NEWS_KEPT.line);
    expect(lineOf(kept)[0]).toBe(`Day 40: ${kept[0]!.text}`);
    expect(lineOf([])).toEqual([]);
  });
});

describe('the news on a live run', () => {
  test('every event the outside events line names is in the news on its day, with the incident it opened', () => {
    const run = new Run(RULES, 1);
    for (const command of LAYOUTS.find(l => l.name === 'live')!.inputs) expect(run.submit(command)).toBe(true);
    let kept: OutsideNote[] = [];
    const seenOn = new Map<number, string[]>();
    for (let day = 0; day < 120; day++) {
      const from = run.world.t;
      for (let i = 0; i < CLOCK.minutesPerDay; i++) run.step();
      const told = newsReadings(run.world, from);
      kept = keepOutside(kept, told);
      for (const item of told) if (item.what === 'landed') seenOn.set(item.day, [...(seenOn.get(item.day) ?? []), item.event]);
    }

    const line = String(readings(run.world).find(r => r.key === 'outside events')!.value);
    const named = [...line.matchAll(/day (\d+) ([a-z ]+?)(?:,|\))/g)].map(m => ({ day: Number(m[1]), kind: m[2]! }));
    expect(named.length).toBeGreaterThan(0);
    expect(line).toStartWith(`${named.length} (`);
    // The same events, in the same order, newest first, each on the day the line gives and with the words of its kind.
    const opened = kept.filter(n => n.incident > 0);
    expect(opened.map(n => [n.day, n.text])).toEqual(named.map(e => [e.day, OUTSIDE_WORDS[e.kind]!]).reverse());
    for (const e of named) expect(seenOn.get(e.day)).toContain(e.kind);
    expect(new Set(opened.map(n => n.incident)).size).toBe(opened.length);
  });
});
