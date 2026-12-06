/**
 * Lenses: what a part sees with. A look is fixed by the seed, the lens, the change and its attempt,
 * and by nothing else, so two parts on one lens see the same thing: the second finds nothing new.
 * A part's catch rates only decide which of the lens's draws count as caught, so a part with higher
 * rates on the same lens catches everything a weaker one does, and more.
 */
import { draw, drawKey, type DrawKey } from './draw';
import { QUALITY, defective, type Change, type QualityField, type Quality, type Request } from './item';

export interface Look {
  /** Hidden defects seen, in quality order. */
  readonly fields: readonly QualityField[];
  /** True when nothing real was seen and the lens failed the change anyway. */
  readonly falsePositive: boolean;
}

const keys = new Map<string, { catch: DrawKey; flake: DrawKey }>();

function keysOf(lens: string) {
  let found = keys.get(lens);
  if (!found) keys.set(lens, (found = { catch: drawKey(`lens.catch.${lens}`), flake: drawKey(`lens.flake.${lens}`) }));
  return found;
}

/**
 * What `lens` sees in `change`'s current attempt, for a part with these rates. A defective field in
 * `sure` is seen without a draw: a permanent check never misses its class. A defect the outside
 * planted is never seen by the lens it is unseen by, whatever the rates.
 */
export function look(
  seed: number,
  lens: string,
  catchRates: Quality,
  falsePositiveRate: number,
  change: Change,
  sure?: ReadonlySet<QualityField>,
): Look {
  const key = keysOf(lens);
  const blind = change.planted?.unseenBy === lens ? change.planted.field : null;
  const fields = QUALITY.filter(
    (field, i) =>
      field !== blind &&
      defective(change.quality, field) &&
      (sure?.has(field) === true || draw(seed, key.catch, change.id, change.attempt, i) < catchRates[field]),
  );
  if (fields.length > 0) return { fields, falsePositive: false };
  return { fields, falsePositive: draw(seed, key.flake, change.id, change.attempt) < falsePositiveRate };
}

/**
 * Writes what a look saw into the change's failure report for its current attempt: the report
 * grows by the fields seen and keeps the best precision of those who wrote it. `check` is the lens
 * of a gate that has a `protected paths` setting, and joins the report's checks. `gate` is the placed
 * part that looked, and joins the report's gates; the player's own read has none. Returns the fields
 * the report now names.
 */
export function noted(change: Change, precision: number, seen: Look, check?: string, gate?: number): ReadonlySet<QualityField> {
  const before = change.report?.attempt === change.attempt ? change.report : null;
  const named = new Set([...(before?.fields ?? []), ...seen.fields]);
  const checks = [...(before?.checks ?? [])];
  if (check !== undefined && !checks.includes(check)) checks.push(check);
  const gates = [...(before?.gates ?? [])];
  if (gate !== undefined && !gates.includes(gate)) gates.push(gate);
  change.report = {
    attempt: change.attempt,
    precision: Math.max(before?.precision ?? 0, precision),
    fields: QUALITY.filter(field => named.has(field)),
    ...(checks.length > 0 ? { checks } : {}),
    ...(gates.length > 0 ? { gates } : {}),
  };
  return named;
}

const screens = new Map<string, { catch: DrawKey; flake: DrawKey }>();

/**
 * What `lens` sees in a request, for a part that screens requests: an injected one is caught when
 * the lens's draw for it falls under `catches`, a good one is bounced when the lens's other draw
 * falls under `falsePositiveRate`. Both draws are fixed by the seed, the lens and the request, so
 * two parts on one lens see the same thing, and the part with the higher rates catches all the
 * weaker one does. `'caught'` is a real catch, `'bounced'` a good request turned away; null passes.
 */
export function screen(seed: number, lens: string, catches: number, falsePositiveRate: number, request: Request): 'caught' | 'bounced' | null {
  let key = screens.get(lens);
  if (!key) screens.set(lens, (key = { catch: drawKey(`lens.screen.catch.${lens}`), flake: drawKey(`lens.screen.flake.${lens}`) }));
  if (request.injected) return draw(seed, key.catch, request.id) < catches ? 'caught' : null;
  return draw(seed, key.flake, request.id) < falsePositiveRate ? 'bounced' : null;
}
