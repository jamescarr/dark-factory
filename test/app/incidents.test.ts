import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { REASONS } from '../../src/engine/reasons';
import { describeIncident, describeLive, describeNews, NEWS, RESPOND } from '../../src/app/incidents';
import { bankReadings, STRIP_FIRST, stripReadings, written } from '../../src/app/money';
import { readings, type IncidentReading, type NewsReading } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';

const name = (part: number) => `responder ${part}`;

const incident = (over: Partial<IncidentReading>): IncidentReading => ({
  id: 3,
  stage: 'diagnose',
  event: '',
  inForce: false,
  release: 0,
  changes: 0,
  age: 200,
  minutes: 120,
  who: 'nobody',
  by: '',
  part: 0,
  left: null,
  ...over,
});

const news = (over: Partial<NewsReading>): NewsReading => ({ what: 'opened', incident: 3, event: '', tier: '', version: 0, stop: 0, release: 0, changes: 0, by: '', minutes: 0, milestone: '', parts: [], part: 0, item: '', thing: 0, day: 20, minute: 89, ...over });

describe('the words of an incident', () => {
  test('the five stages are listed in order with the current one marked and the earlier ones done', () => {
    const note = describeIncident(incident({ stage: 'fix' }), name);
    expect(note.stages.map(s => [s.name, s.state])).toEqual([
      ['Detect', 'done'],
      ['Diagnose', 'done'],
      ['Mitigate', 'done'],
      ['Fix', 'current'],
      ['Learn', 'to come'],
    ]);
    expect(describeIncident(incident({ stage: 'detect', who: 'churn', left: 10 }), name).stages.map(s => s.state)).toEqual(['current', 'to come', 'to come', 'to come', 'to come']);
  });

  test('what is known is the outside event, the release or nothing, and never more', () => {
    expect(describeIncident(incident({ event: 'expired certificate', inForce: true }), name).known).toBe('Expired certificate, in force');
    expect(describeIncident(incident({ event: 'cost spike', inForce: false }), name).known).toBe('Cost spike has ended; the incident is still open');
    expect(describeIncident(incident({ release: 7, changes: 4 }), name).known).toBe('Release 7, 4 changes');
    expect(describeIncident(incident({ release: 7, changes: 1 }), name).known).toBe('Release 7, 1 change');
    expect(describeIncident(incident({}), name).known).toBe('Cause not known');
  });

  test('who has the stage is told in words, with the time left where a clock runs', () => {
    const who = (over: Partial<IncidentReading>) => describeIncident(incident(over), name);
    expect(who({ stage: 'detect', who: 'detector', by: 'monitoring', left: 57 }).who).toBe('Monitoring finds it in 57 min');
    expect(who({ who: 'part', part: 8, by: 'responder', left: 90 }).who).toBe('responder 8, 90 min left');
    expect(who({ who: 'hand', left: 30 }).who).toBe('You, 30 min left');
    expect(who({ who: 'queued' }).who).toBe('You, queued');
    expect(who({ who: 'nobody' }).who).toBe('Waiting for you');
  });

  test('who will find an incident says when, in the units of its age, and a worked stage keeps its minutes', () => {
    const who = (over: Partial<IncidentReading>) => describeIncident(incident(over), name).who;
    expect([45, 543, 1560, 2880].map(left => who({ stage: 'detect', who: 'churn', left }))).toEqual(['Churn finds it in 45 min', 'Churn finds it in 9 h 3 min', 'Churn finds it in 1 d 2 h', 'Churn finds it in 2 d']);
    expect([15, 75, 1500].map(left => who({ stage: 'detect', who: 'detector', by: 'monitoring', left }))).toEqual(['Monitoring finds it in 15 min', 'Monitoring finds it in 1 h 15 min', 'Monitoring finds it in 1 d 1 h']);
    expect(who({ who: 'part', part: 8, by: 'responder', left: 1500 })).toBe('responder 8, 1,500 min left');
    expect(who({ who: 'hand', left: 90 })).toBe('You, 90 min left');
  });

  test('how long an incident has been open reads in minutes under an hour and in its two largest units from an hour up', () => {
    const age = (minutes: number) => describeIncident(incident({ age: minutes }), name).age;
    expect([45, 200, 180, 1234, 2880, 15296].map(age)).toEqual(['Open 45 min', 'Open 3 h 20 min', 'Open 3 h', 'Open 20 h 34 min', 'Open 2 d', 'Open 10 d 14 h']);
  });

  test('a part or the hand at work reads as working, and anything that waits reads as waiting', () => {
    const tone = (over: Partial<IncidentReading>) => describeIncident(incident(over), name).tone;
    expect(['detector', 'part', 'hand'].map(w => tone({ who: w as IncidentReading['who'], left: 1 }))).toEqual(['working', 'working', 'working']);
    expect(['churn', 'queued', 'nobody'].map(w => tone({ who: w as IncidentReading['who'] }))).toEqual(['waiting', 'waiting', 'waiting']);
  });

  test('Respond is offered only while nobody has the stage, and says what it would do', () => {
    expect(describeIncident(incident({ stage: 'mitigate', minutes: 180 }), name)).toMatchObject({ canRespond: true, respond: 'Respond: incident 3, mitigate, 180 min' });
    // Refused: the button says the engine's reason, whatever the incident reading says of who has the stage.
    expect(describeIncident(incident({ who: 'part', left: 1 }), name, REASONS.incidentWorked)).toMatchObject({ canRespond: false, respond: 'Respond: a part is working the stage of the incident' });
    expect(describeIncident(incident({ who: 'queued' }), name, REASONS.actInHand)).toMatchObject({ canRespond: false, respond: 'Respond: that act is already in the hand' });
    // The button's verb is the act the engine registers.
    expect(RULES.acts.has(RESPOND)).toBe(true);
  });
});

describe('the words of the announcements', () => {
  test('each kind of news reads as one plain line with its day and time', () => {
    const line = (over: Partial<NewsReading>) => describeNews(news(over), name);
    expect(line({ what: 'landed', event: 'flaky ci', incident: 2, day: 21, minute: 123 })).toEqual({ when: 'Day 21 02:03', text: 'Outside event: flaky ci. Incident 2 is open.' });
    // A defect or a crashed deploy opens an incident nobody knows of; it is announced when found.
    expect(line({ what: 'opened' })).toBeNull();
    expect(line({ what: 'found', by: 'churn' })?.text).toBe('Incident 3 found through churn.');
    expect(line({ what: 'found', by: 'monitoring' })?.text).toBe('Incident 3 found by monitoring.');
    expect(line({ what: 'found', by: 'monitoring', release: 7, changes: 2 })?.text).toBe('Release 7 failed. Incident 3 found by monitoring.');
    expect(line({ what: 'closed', by: 'hand', minutes: 1500 })?.text).toBe('Incident 3 closed by you after 1 d 1 h.');
    expect(line({ what: 'closed', by: 'responder', minutes: 658 })?.text).toBe('Incident 3 closed by responder after 10 h 58 min.');
    expect(line({ what: 'closed', by: 'responder', minutes: 40 })?.text).toBe('Incident 3 closed by responder after 40 min.');
    expect(line({ what: 'live', release: 4, changes: 3 })).toBeNull();
    expect(line({ what: 'dropped', part: 5, item: 'change', thing: 12, day: 2, minute: 60 })).toEqual({ when: 'Day 2 01:00', text: 'Change 12 was taken off the board by responder 5.' });
  });

  test('what is live names the state and the features it carries, and says nothing with nothing placed to serve', () => {
    const up = [{ key: 'production', value: 'up' }, { key: 'changes live', value: 80 }];
    expect(describeLive(up)).toEqual({ state: 'Production up', down: false, facts: [{ key: 'features live', value: 80 }] });
    expect(describeLive([{ key: 'production', value: 'down' }, { key: 'changes live', value: 0 }])).toMatchObject({ state: 'Production down', down: true });
    expect(describeLive([])).toEqual({ state: '', down: false, facts: [] });
    expect(NEWS.lines).toBeGreaterThan(0);
  });
});

describe('reputation on screen', () => {
  test('it is written as a whole percent and is kept in the line of the sensor that reports it', () => {
    expect(written({ key: 'reputation', value: 1 })).toBe('100%');
    expect(written({ key: 'reputation', value: 0.974 })).toBe('97%');
    expect(written({ key: 'reputation', value: 0 })).toBe('0%');
    const all = readings(new Run(RULES, 1).world);
    expect(STRIP_FIRST).toContain('reputation');
    expect(stripReadings(all).map(r => r.key)).toContain('reputation');
    expect(bankReadings(all).map(r => r.key)).toEqual(['balance', 'runway']);
  });
});
