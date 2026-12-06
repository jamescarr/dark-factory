import type { Act } from '../act';
import { isKind } from '../item';
import { fileRequest, isNeed, ownRequest } from '../request';
import { REASONS } from '../reasons';

const TUNING = { minutes: 15 };

/**
 * The player puts an idea of their own in the backlog. It takes a quarter of an hour. The idea
 * is a request of `kind` (a feature unless the act names another) that answers `need` when the act
 * names one, wanted by nobody yet, worth what the seed says, and never injected. A `kind` or a
 * `need` that does not exist refuses the act. The request lands on the desk.
 */
export const addIdea: Act = {
  name: 'add idea',
  tuning: TUNING,
  refuses(_world, args) {
    if (args.kind !== undefined && !isKind(args.kind)) return REASONS.noSuchWorkKind;
    return args.need === undefined || isNeed(args.need) ? null : REASONS.noSuchNeed;
  },
  minutes: () => TUNING.minutes,
  apply(world, args) {
    const kind = isKind(args.kind) ? args.kind : 'feature';
    const need = isNeed(args.need) ? args.need : undefined;
    fileRequest(world, id => ownRequest(world, id, kind, need), world.hand.desk);
  },
};
