import { partRow } from '../part';
import { TOOLS } from '../tracker';

/**
 * Plugs a worker into the people who wrote to it. Wired from its `tools` output to a worker's
 * `tools` input beside a tracker connector with `comment` access, it sends the questions that worker
 * posts about a collected request to whoever sent the request, rather than to the player (see
 * `questions.ts`). It sends no number of its own and takes no item; alone it does nothing. It costs
 * rent.
 */
export const chatConnector = partRow({
  kind: 'chat connector',
  role: 'controller',
  icon: 'chat-connector',
  says: 'Lets a wired worker ask a requester, and work on while it waits.',
  unlock: 'first subscriber',
  ports: [{ name: TOOLS.name, dir: 'out', carries: 'signal' }],
  rent: 20,
  chats: true,
});
