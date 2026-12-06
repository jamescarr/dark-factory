/**
 * An outside event is a row in the deck. `perDay` is the chance, in [0, 1], that the event lands
 * on any one game day. Which days it lands on comes from the seed alone (see `systems/deck.ts`),
 * so a seed deals the same deck whatever the player builds.
 *
 * A landing opens an incident (see `incident.ts`), unless the row has a `market`: an event of the
 * model market (see `versions.ts`) changes what a model tier is and opens nothing, and so does a row
 * with a `competitor` (see `systems/competitors.ts`), which takes value from a request. A row's `effect`
 * is what the event does to the world while it is in force; a row with no effect only opens the
 * incident. An effect ends by itself after `minutes`, or when the incident's mitigate stage is done,
 * whichever comes first; with `minutes` at 0 only a response ends it, so an event nobody responds to
 * keeps going. `systems/outside.ts` runs the effects and `effect.ts` has the arithmetic.
 */
import { DEFECT, QUALITY, type QualityField } from './item';

/** Changes a worker finishes while the event is in force carry a defect that one lens cannot see. */
export interface Plant {
  /** How many changes carry it. */
  readonly count: number;
  readonly field: QualityField;
  /** What the field is set to, below `DEFECT.below`. */
  readonly quality: number;
  /** The lens that cannot see it: a look on this lens catches nothing of the planted field. */
  readonly unseenBy: string;
}

/** Bills the ledger once when the event lands and again every day it is still in force. */
export interface Bill {
  readonly account: string;
  readonly perDay: number;
}

/** Adds to a lens's false positive rate. */
export interface Flake {
  readonly lens: string;
  readonly add: number;
}

export interface EffectRow {
  /** Minutes the effect lasts if nobody responds; 0 lasts until the incident's mitigate stage is done. */
  readonly minutes: number;
  /** Stops every run on the worker rows of one provider, drawn from the seed. */
  readonly stopsRuns: boolean;
  readonly plant: Plant | null;
  /** Multiplies traffic; 1 leaves it alone. Past the headroom of what serves the users it is an outage. */
  readonly traffic: number;
  /** Takes production down. */
  readonly down: boolean;
  readonly bill: Bill | null;
  readonly flake: Flake | null;
}

/** What an event of the model market does to one model tier, which the seed picks. */
export interface MarketRow {
  /** `new`: the tier gets a new version. `notice`: its oldest version in use is announced to stop. `drift`: every version in use shifts a quality field, with no announcement. */
  readonly op: 'new' | 'notice' | 'drift';
  /** `new`: what the new version adds to the newest version's reach. */
  readonly reach: number;
  /** `new`: the new version's price as a multiple of the newest version's, above 0 and at most 1. */
  readonly price: number;
  /** `new`: the chance, in [0, 1], that one quality field of the new version is worse. */
  readonly worse: number;
  /** `new`: how far the worse field falls. `drift`: how far a field moves, down or up. */
  readonly by: number;
  /** `notice`: whole days from the announcement to the day the version stops. */
  readonly days: number;
}

/** A market event with every field not given set to its idle value. */
export function marketRow(spec: Pick<MarketRow, 'op'> & Partial<MarketRow>): MarketRow {
  return { reach: 0, price: 1, worse: 0, by: 0, days: 0, ...spec };
}

/** What an event in which a competitor ships does to the backlog: the request users seem to want most keeps only a share of its true value. */
export interface CompetitorRow {
  /** The share of its true value the request keeps, in (0, 1): most of it is lost. */
  readonly keeps: number;
}

export interface OutsideRow {
  readonly kind: string;
  readonly perDay: number;
  readonly effect?: EffectRow;
  readonly market?: MarketRow;
  readonly competitor?: CompetitorRow;
}

/** True when a landing of this row opens an incident: it is not an event of the model market and no competitor ships. */
export function opensIncident(row: OutsideRow): boolean {
  return row.market === undefined && row.competitor === undefined;
}

/** An effect with every field not given set to its idle value. */
export function effectRow(spec: Partial<EffectRow> = {}): EffectRow {
  return { minutes: 0, stopsRuns: false, plant: null, traffic: 1, down: false, bill: null, flake: null, ...spec };
}

/** Throws when a row cannot be played. Run once for every row when the outside system is made. */
export function checkOutside(row: OutsideRow): void {
  const bad = (why: string): never => {
    throw new Error(`outside event ${row.kind}: ${why}`);
  };
  if (!(row.perDay >= 0 && row.perDay <= 1)) bad('perDay is between 0 and 1');
  if (row.market && row.competitor) bad('an event is of the model market or a competitor shipping, not both');
  if (row.competitor) {
    if (row.effect) bad('a competitor shipping opens no incident and has no effect');
    if (!(row.competitor.keeps > 0 && row.competitor.keeps < 1)) bad('a request keeps a share of its value above 0 and below 1');
  }
  const market = row.market;
  if (market) {
    if (row.effect) bad('a market event opens no incident and has no effect');
    if (!(market.reach >= 0 && market.reach <= 1)) bad('a new version adds a reach between 0 and 1');
    if (!(market.price > 0 && market.price <= 1)) bad('a new version costs above 0 and at most the newest version');
    if (!(market.worse >= 0 && market.worse <= 1)) bad('a version is worse at a chance between 0 and 1');
    if (!(market.by >= 0 && market.by <= 1)) bad('a field moves by a share between 0 and 1');
    if (!Number.isInteger(market.days) || market.days < 0) bad('a notice gives a whole number of days of at least 0');
  }
  const fx = row.effect;
  if (!fx) return;
  if (!Number.isInteger(fx.minutes) || fx.minutes < 0) bad('minutes is a whole number of at least 0');
  if (!(fx.traffic >= 1) || !Number.isFinite(fx.traffic)) bad('traffic multiplies by at least 1');
  if (fx.plant) {
    const { count, field, quality, unseenBy } = fx.plant;
    if (!Number.isInteger(count) || count < 1) bad('a plant covers at least one change');
    if (!QUALITY.includes(field)) bad(`a plant names a quality field, not ${field}`);
    if (!(quality >= 0 && quality < DEFECT.below)) bad('a plant sets a field below the defect line');
    if (!unseenBy) bad('a plant names the lens that cannot see it');
  }
  if (fx.bill && (!fx.bill.account || !(fx.bill.perDay > 0) || !Number.isFinite(fx.bill.perDay))) bad('a bill names an account and bills above 0');
  if (fx.flake && (!fx.flake.lens || !(fx.flake.add > 0 && fx.flake.add <= 1))) bad('a flake names a lens and adds above 0 and up to 1');
}

/** An effect in force: the row's numbers, the incident it belongs to, and what is left of it. */
export interface Active {
  /** The incident the event opened. */
  readonly incident: number;
  readonly kind: string;
  readonly fx: EffectRow;
  /** The minute it landed. */
  readonly since: number;
  /** The provider whose runs it stops; null for any other effect. */
  readonly provider: string | null;
  /** Changes it may still plant a defect in. */
  plants: number;
  /** The minute of the next daily bill. */
  nextBill: number;
}

/** What the outside has done to the world: the effects in force and the totals the readings show. */
export interface Outside {
  /** False after the player turns the deck off: no event lands. */
  dealt: boolean;
  /** In force, by incident id. */
  readonly effects: Map<number, Active>;
  /** Changes that carry a planted defect. */
  planted: number;
  /** Minutes a halted worker held work it could not run. */
  stalled: number;
  /** The most users production served at once. */
  peak: number;
  /** Dollars billed by effects. */
  billed: number;
  /** Changes a lens failed on a false positive while flaky CI was in force. */
  bounced: number;
}

export function newOutside(): Outside {
  return { dealt: true, effects: new Map(), planted: 0, stalled: 0, peak: 0, billed: 0, bounced: 0 };
}
