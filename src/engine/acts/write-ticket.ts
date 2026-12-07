import type { Act } from '../act';
import { isModules } from '../conflict';
import { heldItem, heldRefusal, take } from '../held';
import type { ActArgs } from '../input';
import { DEBT, FEATURE, FULL_CLARITY, SIZES, isKind, type Kind, type Request, type Size } from '../item';
import { REASONS } from '../reasons';
import { difficultyOf, isNeed } from '../request';
import { emit, type World } from '../world';

const TUNING = { minutes: 30 };

/** True when `size` names one of the sizes of a ticket. */
const isSize = (size: unknown): size is Size => typeof size === 'string' && (SIZES as readonly string[]).includes(size);

/** The kind of work a ticket written with these arguments is: its request's, else the one named, else a feature. */
function kindOf(request: Request | null, args: ActArgs): Kind {
  return request ? request.kind : isKind(args.kind) ? args.kind : FEATURE;
}

/**
 * Puts a new ticket on the desk, held, and returns its id. With `item`, a held request, the ticket
 * is that request turned into work: it keeps the request's number, answers the need the request
 * does and is as clear as the request is. Otherwise the player may say which need the ticket
 * answers, as `need`; without one the ticket answers none. The player may say how big it is, as
 * `size`; without one it is small, and as `kind`; without one it is a feature (a ticket made from a
 * request is of the request's kind). A debt ticket may carry `modules`, how many modules the codebase
 * gains when its change merges; no other kind may (see `conflict.ts`). How hard its work is, is drawn from the seed and the ticket and
 * is never shown. A ticket made from an injected request carries the flag, hidden, like the request
 * did. A ticket is a record of numbers.
 */
export function makeTicket(world: World, args: ActArgs): number {
  const found = args.item === undefined ? null : heldItem(world, args);
  const request = found?.type === 'request' ? found : null;
  if (request) take(world, request.id);
  const id = request ? request.id : world.nextItemId++;
  const difficulty = difficultyOf(world.seed, id);
  const size = isSize(args.size) ? args.size : 'small';
  const clarity = request ? request.clarity : FULL_CLARITY;
  const kind = kindOf(request, args);
  const modules = kind === DEBT && isModules(args.modules) ? args.modules : undefined;
  const need = request ? request.need : isNeed(args.need) ? args.need : undefined;
  const answers: Record<string, number> = need === undefined ? {} : { need };
  const injected: { injected?: true } = request?.injected === true ? { injected: true } : {};
  const splits: { modules?: number } = modules === undefined ? {} : { modules };
  world.items.set(id, { id, type: 'ticket', difficulty, size, clarity, kind, ...splits, ...answers, ...injected });
  world.hand.desk.push(id);
  emit(world, 'ticket written', { by: 'hand', id, difficulty, size, clarity, kind, ...splits, ...(request ? { request: true } : {}), ...injected, ...answers });
  return id;
}

/**
 * The player writes a ticket by hand, from a held request when the act names one with `item`. It
 * takes half an hour. A `need` that does not exist, a `size` that is not small, medium or large, a `kind` that is not a kind of work,
 * `modules` that is not a whole number from 1 to the most one piece of work adds, `modules` on work that is not debt, or
 * an `item` that is not a held request refuses the act. The ticket lands on the desk, held. A ticket
 * the player writes from nothing is fully clear; one made from a request is as clear as the request.
 */
export const writeTicket: Act = {
  name: 'write ticket',
  tuning: TUNING,
  prefersWaiting: true,
  refuses(world, args) {
    if (args.size !== undefined && !isSize(args.size)) return REASONS.noSuchSize;
    if (args.kind !== undefined && !isKind(args.kind)) return REASONS.noSuchWorkKind;
    if (args.item !== undefined) {
      const why = heldRefusal(world, args) ?? (heldItem(world, args)!.type === 'request' ? null : REASONS.notARequest);
      if (why) return why;
    } else if (args.need !== undefined && !isNeed(args.need)) return REASONS.noSuchNeed;
    if (args.modules === undefined) return null;
    if (!isModules(args.modules)) return REASONS.noSuchModules;
    const found = args.item === undefined ? null : heldItem(world, args);
    return kindOf(found?.type === 'request' ? found : null, args) === DEBT ? null : REASONS.modulesNeedDebt;
  },
  minutes: () => TUNING.minutes,
  apply: (world, args) => void makeTicket(world, args),
};
