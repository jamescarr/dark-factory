import type { Layout } from '../layout';

/**
 * The backlog holds three kinds of work: a feature ticket every twelve hours, and a reliability and
 * a debt ticket a day for the first month or so. One worker, with a tracker connector, takes from it
 * itself, set to take features only; its changes go through `merge` and a nightly deploy into
 * production, watched by `monitoring` and a funded `responder`, so incidents close and each files a
 * bug request that waits unworked. Pin traffic with `--users`. `mixed-work` is this with the worker
 * taking every kind in turn.
 */
export const allFeatures: Layout = {
  name: 'all-features',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'set', id: 1, setting: 'every', value: 720 },
    { type: 'set', id: 1, setting: 'count', value: 360 },
    { type: 'set', id: 1, setting: 'difficulty', value: 0.3 },
    { type: 'place', kind: 'fixture', x: 0, y: 160 },
    { type: 'set', id: 2, setting: 'every', value: 1440 },
    { type: 'set', id: 2, setting: 'count', value: 30 },
    { type: 'set', id: 2, setting: 'difficulty', value: 0.3 },
    { type: 'set', id: 2, setting: 'kind', value: 3 },
    { type: 'place', kind: 'fixture', x: 0, y: 320 },
    { type: 'set', id: 3, setting: 'every', value: 1440 },
    { type: 'set', id: 3, setting: 'count', value: 15 },
    { type: 'set', id: 3, setting: 'difficulty', value: 0.3 },
    { type: 'set', id: 3, setting: 'kind', value: 2 },
    { type: 'place', kind: 'worker mid', x: 240, y: 80 },
    { type: 'place', kind: 'merge', x: 480, y: 80 },
    { type: 'place', kind: 'deploy', x: 720, y: 80 },
    { type: 'place', kind: 'production', x: 960, y: 80 },
    { type: 'place', kind: 'tracker connector', x: 240, y: 240 },
    { type: 'place', kind: 'monitoring', x: 960, y: 240 },
    { type: 'place', kind: 'responder', x: 1200, y: 240 },
    { type: 'wire', from: 8, fromPort: 'tools', to: 4, toPort: 'tools' },
    { type: 'wire', from: 4, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'wire', from: 5, fromPort: 'done', to: 6, toPort: 'in' },
    { type: 'wire', from: 6, fromPort: 'done', to: 7, toPort: 'in' },
    { type: 'wire', from: 9, fromPort: 'alert', to: 10, toPort: 'alert' },
    { type: 'set', id: 4, setting: 'takes', value: 1 },
    { type: 'set', id: 4, setting: 'mix', value: 1 },
    { type: 'set', id: 6, setting: 'fires', value: 2 },
    { type: 'fund', tank: 'reserve', amount: 3000 },
  ],
};
