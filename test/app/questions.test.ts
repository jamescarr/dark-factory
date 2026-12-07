import { describe, expect, test } from 'bun:test';
import { askingWord, describeQuestion, describeRequest, describeStatus, filers, itemsOf, narrowAsked, offerOn, toolsWord } from '../../src/app/backlog';
import { partName } from '../../src/app/wiring';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { LAYOUTS } from '../../src/engine/layouts';
import { offerReadings, questionReadings, statusReadings, toolsReading, waitingReadings, type QuestionReading, type StatusReading } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';

const DAY = CLOCK.minutesPerDay;
const name = (part: number) => `worker mid ${part}`;

const question = (over: Partial<QuestionReading> = {}): QuestionReading => ({ item: 12, what: 'ticket', part: 3, field: 'fit', ...over });
const status = (over: Partial<StatusReading> = {}): StatusReading => ({ id: 12, what: 'ticket', kind: 'feature', status: 'ready', part: 0, filedBy: 0, ...over });

/** A named layout with 1,000 users pinned (5,000 for the ones that write), run until `until` says stop or `days` pass. */
function played(layout: string, users: number, days: number, until: (run: Run) => boolean = () => false): Run {
  const run = new Run(RULES, 1);
  for (const command of LAYOUTS.find(l => l.name === layout)!.inputs) expect(run.submit(command)).toBe(true);
  expect(run.submit({ type: 'traffic', users })).toBe(true);
  while (run.world.t < days * DAY && !until(run)) run.step();
  return run;
}

const has = (run: Run, wanted: string) => statusReadings(run.world, 5).some(s => s.status === wanted);

describe('the words of a question and of a status', () => {
  test('a question says who asks, about which field of which item, in the third person, and nothing else', () => {
    expect(describeQuestion(question(), name)).toBe('Worker mid 3 asks about the fit of ticket 12');
    expect(describeQuestion(question({ what: 'request', item: 7, field: 'maintainability', part: 9 }), name)).toBe('Worker mid 9 asks about the maintainability of request 7');
  });

  test('each status reads as its word and the worker it is about, and a filed item says who filed it', () => {
    const words = (over: Partial<StatusReading>) => describeStatus(status(over), name).detail;
    expect(words({})).toBe('Ready');
    expect(words({ status: 'taken', part: 3 })).toBe('Taken by worker mid 3');
    expect(words({ status: 'asked', part: 3 })).toBe('Waiting on an answer, asked by worker mid 3');
    expect(words({ status: 'done', part: 3 })).toBe('Done, marked by worker mid 3');
    expect(words({ status: 'closed', part: 3 })).toBe('Closed by worker mid 3');
    expect(words({ status: 'done', part: 3, filedBy: 4 })).toBe('Done, marked by worker mid 3, filed by worker mid 4');
    expect(describeStatus(status({ what: 'request', kind: 'bug' }), name).title).toBe('Request 12, bug');
  });

  test('a ready request names its filer, and one nobody filed names none', () => {
    const request = { id: 3, kind: 'bug', source: 'worker mid', wanted: 0.5, arrived: 1, waited: 2 };
    expect(describeRequest(request).detail).toBe('From worker mid, wanted 50%, waited 2 d');
    expect(describeRequest(request, 4, name).detail).toBe('From worker mid, wanted 50%, waited 2 d, filed by worker mid 4');
  });

  test('the items list leaves out the ready requests and the items the player is asked about', () => {
    const all = [status({ id: 1, what: 'request' }), status({ id: 2 }), status({ id: 3, what: 'request', status: 'asked', part: 3 }), status({ id: 4, status: 'asked', part: 3 }), status({ id: 5, status: 'taken', part: 3, filedBy: 6 })];
    expect(itemsOf(all, [question({ item: 3 })]).map(s => s.id)).toEqual([2, 4, 5]);
    expect([...filers(all)]).toEqual([[5, 6]]);
  });

  test('a tile names its connectors and counts its open questions, and says nothing when it has neither', () => {
    expect(toolsWord(null)).toBe('');
    expect(askingWord(null)).toBe('');
    expect(toolsWord({ access: ['comment', 'chat'], asking: 0 })).toBe('comment+chat');
    expect(askingWord({ access: ['write'], asking: 0 })).toBe('');
    expect(askingWord({ access: ['write'], asking: 2 })).toBe('2 asked');
  });
});

describe('a worker parks a ticket on a question and takes another', () => {
  // `ask-tracker` sends every question to the player; stop on the first minute one is open while the worker works another item.
  const parked = (run: Run) => questionReadings(run.world).length > 0 && has(run, 'taken');

  test('the question, the item it is about, the other item the worker holds and the tile all say so', () => {
    const run = played('ask-tracker', 1000, 60, parked);
    expect(parked(run)).toBe(true);
    const [asked] = questionReadings(run.world);
    const statuses = statusReadings(run.world, 5);
    const parkedItem = statuses.find(s => s.id === asked!.item)!;
    const taken = statuses.find(s => s.status === 'taken')!;
    expect(parkedItem.status).toBe('asked');
    expect(taken.part).toBe(asked!.part);
    expect(taken.id).not.toBe(asked!.item);
    const tools = toolsReading(run.world, asked!.part)!;
    expect(tools.access).toEqual(['comment']);
    expect(tools.asking).toBe(questionReadings(run.world).length);
    expect(toolsReading(run.world, 1)).toBeNull();
  });

  test('the question counts in what waits for the player, and names only its item, worker and field', () => {
    const run = played('ask-tracker', 1000, 60, parked);
    const [asked] = questionReadings(run.world);
    expect(Object.keys(asked!).sort()).toEqual(['field', 'item', 'part', 'what']);
    const rows = waitingReadings(run.world).filter(r => r.place === 'asked');
    expect(rows.flatMap(r => r.ids)).toContain(asked!.item);
    for (const s of statusReadings(run.world, 5)) expect(Object.keys(s).sort()).toEqual(['filedBy', 'id', 'kind', 'part', 'status', 'what']);
  });

  test('the player answers with the Answer verb alone and the item goes back to ready', () => {
    const run = played('ask-tracker', 1000, 60, parked);
    const [asked] = questionReadings(run.world);
    const rows = narrowAsked(waitingReadings(run.world), asked!.item);
    expect(rows.map(r => r.ids)).toEqual([[asked!.item]]);
    const offer = offerOn(offerReadings(run.world, rows, null), 'answer', asked!.item);
    expect(offer).not.toBeNull();
    expect(run.submit({ type: 'act', act: offer!.act, args: offer!.args })).toBe(true);
    const open = () => questionReadings(run.world).some(q => q.item === asked!.item);
    while (open()) run.step();
    const after = statusReadings(run.world, 5).find(s => s.id === asked!.item)!;
    expect(after.status).toBe('ready');
  });

  test('with a requester to ask, the player is asked nothing, and the item still shows as waiting on an answer', () => {
    const run = played('ask-chat', 1000, 30, r => has(r, 'asked'));
    expect(has(run, 'asked')).toBe(true);
    expect(questionReadings(run.world)).toEqual([]);
    const waits = itemsOf(statusReadings(run.world, 5), []).filter(s => s.status === 'asked');
    expect(waits.length).toBeGreaterThan(0);
    expect(describeStatus(waits[0]!, id => partName('worker mid', id)).detail).toStartWith('Waiting on an answer, asked by worker mid ');
    expect(toolsReading(run.world, waits[0]!.part)!.access).toEqual(['comment', 'chat']);
  });
});

describe('what agents did to the backlog', () => {
  test('with write access items marked done and closed by an agent are listed with the agent, and a follow-up names who filed it', () => {
    const run = played('backlog-write', 5000, 40, r => has(r, 'done') && has(r, 'closed') && statusReadings(r.world, 5).some(s => s.filedBy > 0));
    const statuses = statusReadings(run.world, 5);
    const done = statuses.find(s => s.status === 'done')!;
    const closed = statuses.find(s => s.status === 'closed')!;
    expect(done.part).toBeGreaterThan(0);
    expect(closed.part).toBeGreaterThan(0);
    expect(statuses.some(s => s.filedBy > 0)).toBe(true);
    expect(describeStatus(closed, name).detail).toBe(`Closed by worker mid ${closed.part}`);
    // Ready items come last, so a long line of them never crowds the others out of a capped list.
    const ready = statuses.map(s => s.status === 'ready');
    expect(ready).toEqual([...ready].sort());
    expect(ready).toContain(true);
    expect(statuses.filter(s => s.status === 'done').length).toBeLessThanOrEqual(5);
    expect(statuses.filter(s => s.status === 'closed').length).toBeLessThanOrEqual(5);
  });

  test('with read access alone nothing is marked done or closed', () => {
    const run = played('backlog-pull', 1000, 30);
    const statuses = statusReadings(run.world, 5);
    expect(statuses.some(s => s.status === 'done' || s.status === 'closed' || s.status === 'asked')).toBe(false);
    expect(toolsReading(run.world, [...run.world.stations].find(([, s]) => s.row.model)![0])!.access).toEqual(['read']);
  });
});
