import { ACCESS } from '../access';
import { partRow } from '../part';

/**
 * Works an incident's stages in the player's place when an alert reaches its `alert` port: one
 * incident at a time, each stage billing tokens drawn from the reserve tank. With the reserve empty
 * it does nothing and the incident waits for the player. Its `production access` setting cuts its
 * diagnose and mitigate time, and at `write` its work may cause incidents of its own.
 */
export const responder = partRow({
  kind: 'responder',
  role: 'controller',
  icon: 'responder',
  says: 'Works the stages of an incident when an alert reaches it.',
  unlock: 'first incident',
  ports: [{ name: 'alert', dir: 'in', carries: 'signal', queue: 1 }],
  capacity: 1,
  cost: 20,
  rent: 80,
  responds: true,
  settings: [ACCESS],
});
