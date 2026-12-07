import { partRow } from '../part';
import { BACKLOG_ACCESS, TOOLS } from '../tracker';

/**
 * Plugs a worker into the backlog. Wired from its `tools` output to a worker's `tools` input, it
 * lets that worker take the next ready ticket, or request when its `takes` setting says so, out of
 * the backlog by itself whenever it has a free place (see `tracker.ts`). It takes no item. Its
 * `access` setting names what the worker may do there: read, comment or write. It costs rent.
 */
export const trackerConnector = partRow({
  kind: 'tracker connector',
  role: 'controller',
  icon: 'tracker-connector',
  says: 'Lets a wired worker take, ask about and update backlog items.',
  unlock: 'ten merges',
  ports: [{ name: TOOLS.name, dir: 'out', carries: 'signal' }],
  rent: 30,
  settings: [BACKLOG_ACCESS],
  connects: true,
});
