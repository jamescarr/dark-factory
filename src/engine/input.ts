/**
 * Inputs are the only way the outside changes the world: layout edits and player acts, each applied
 * at a minute. An input the world refuses changes nothing and is not recorded.
 */
import { fund, fundRefusal } from './budget';
import { addTap, addWire, conditionRefusal, newStation, removeStation, removeTap, removeWire, ruleRefusal, setCondition, setRule, setSetting, settingRefusal, tapRefusal, unwireRefusal, untapRefusal, wireRefusal } from './factory';
import { enqueue } from './hand';
import type { Datum } from './log';
import { PRICE } from './market';
import { MARKETING, writerOf } from './marketing';
import { unlocked } from './milestone';
import { fits } from './part';
import { REASONS, type Reason } from './reasons';
import { isRule, isTest, type Condition, type RouteRule } from './route';
import { isTank, type TankName } from './tank';
import { raiseRefusal, raiseRound } from './systems/funding';
import { startRefusal } from './systems/ledger';
import { placeVersion } from './versions';
import { emit, type World } from './world';

export type ActArgs = Readonly<Record<string, Datum>>;

export type LayoutEdit =
  | { readonly type: 'place'; readonly kind: string; readonly x: number; readonly y: number }
  | { readonly type: 'move'; readonly id: number; readonly x: number; readonly y: number }
  | { readonly type: 'remove'; readonly id: number }
  | { readonly type: 'wire'; readonly from: number; readonly fromPort: string; readonly to: number; readonly toPort: string }
  | { readonly type: 'unwire'; readonly id: number }
  | { readonly type: 'rule'; readonly id: number; readonly port: string; readonly rule: RouteRule }
  | { readonly type: 'condition'; readonly id: number; readonly condition: Condition | null }
  | { readonly type: 'tap'; readonly on: 'part' | 'wire'; readonly target: number; readonly to: number; readonly toPort: string }
  | { readonly type: 'untap'; readonly id: number }
  | { readonly type: 'set'; readonly id: number; readonly setting: string; readonly value: number };

export interface ActCall {
  readonly type: 'act';
  readonly act: string;
  readonly args: ActArgs;
}

/** The player sets the price of a subscription. */
export interface PriceChange {
  readonly type: 'price';
  readonly value: number;
}

/** The player sets what marketing costs a month, in dollars. */
export interface MarketingBudget {
  readonly type: 'marketing';
  readonly value: number;
}

/** The player picks the tier that writes the marketing: cheap, mid or top. */
export interface MarketingWriter {
  readonly type: 'writer';
  readonly tier: string;
}

/** The player funds a token tank from cash. */
export interface Fund {
  readonly type: 'fund';
  readonly tank: TankName;
  readonly amount: number;
}

/** Pins the users production serves, for headless runs; without it traffic follows the subscribers. */
export interface TrafficPin {
  readonly type: 'traffic';
  readonly users: number;
}

/** Takes production down for `minutes` from minute `from`, for headless runs; the layout `live-outage` uses it. A later one replaces an earlier one. */
export interface ScriptedOutage {
  readonly type: 'outage';
  readonly from: number;
  readonly minutes: number;
}

/** The player asks investors for a funding round. A raise while a round is open does nothing; one after a missed round is refused and counted. */
export interface RaiseAsk {
  readonly type: 'raise';
}

/** The player switches the deck of outside events off or on. With it off no event lands; the deal itself does not change. */
export interface DeckSwitch {
  readonly type: 'deck';
  readonly dealt: boolean;
}

/** Unlocks every part, whatever the milestones. Once open, a run stays open; an `open` on an open run is accepted and changes nothing. */
export interface Open {
  readonly type: 'open';
}

/** Names the start the run opens with: its cash. Taken at minute 0 before the first move, any number of times; each replaces the last. */
export interface Start {
  readonly type: 'start';
  readonly name: string;
}

export type Command = LayoutEdit | PriceChange | MarketingBudget | MarketingWriter | TrafficPin | ScriptedOutage | Fund | ActCall | RaiseAsk | DeckSwitch | Open | Start;

/** A command and the minute it took effect. */
export interface Input {
  readonly t: number;
  readonly command: Command;
}

/** The way a command is refused: why it would change nothing now, or null when `apply` would take it. */
export function refusal(world: World, command: Command): Reason | null {
  if (world.ended !== null) return REASONS.runEnded;
  switch (command.type) {
    case 'place':
      if (!world.rules.parts.has(command.kind)) return REASONS.noSuchKind;
      if (!Number.isFinite(command.x) || !Number.isFinite(command.y)) return REASONS.notAPlace;
      return unlocked(world, command.kind) ? null : REASONS.notUnlocked;
    case 'move':
      if (!world.parts.has(command.id)) return REASONS.noSuchPart;
      return Number.isFinite(command.x) && Number.isFinite(command.y) ? null : REASONS.notAPlace;
    case 'remove':
      return world.parts.has(command.id) ? null : REASONS.noSuchPart;
    case 'wire':
      return wireRefusal(world, command.from, command.fromPort, command.to, command.toPort);
    case 'unwire':
      return unwireRefusal(world, command.id);
    case 'rule':
      return ruleRefusal(world, command.id, command.port, command.rule);
    case 'condition':
      return conditionRefusal(world, command.id, command.condition);
    case 'tap':
      return tapRefusal(world, command.on, command.target, command.to, command.toPort);
    case 'untap':
      return untapRefusal(world, command.id);
    case 'set':
      return settingRefusal(world, command.id, command.setting, command.value);
    case 'price':
      if (!fits(PRICE, command.value)) return REASONS.priceOffGrid;
      return world.price === command.value ? REASONS.priceAlreadySo : null;
    case 'marketing':
      if (!fits(MARKETING, command.value)) return REASONS.marketingOffGrid;
      return world.marketing.budget === command.value ? REASONS.marketingAlreadySo : null;
    case 'writer':
      if (!writerOf(command.tier)) return REASONS.noSuchWriter;
      return world.marketing.writer === command.tier ? REASONS.writerAlreadySo : null;
    case 'traffic':
      if (!isCount(command.users)) return REASONS.usersNotCount;
      return world.production.pinned === command.users ? REASONS.trafficAlreadySo : null;
    case 'outage': {
      const { from, minutes } = command;
      const { scripted } = world.production;
      if (!isCount(from) || !isCount(minutes) || minutes < 1 || from + minutes <= world.t) return REASONS.outageNotAhead;
      return scripted?.from === from && scripted.until === from + minutes ? REASONS.outageAlreadySo : null;
    }
    case 'act': {
      const act = world.rules.acts.get(command.act);
      return act ? act.refuses(world, command.args) : REASONS.noSuchAct;
    }
    case 'fund':
      return fundRefusal(command.tank, command.amount);
    case 'raise':
      return raiseRefusal(world);
    case 'deck':
      return world.outside.dealt === command.dealt ? REASONS.deckAlreadySo : null;
    case 'open':
      return null;
    case 'start':
      return startRefusal(world, command.name);
  }
}

/** True when the command happened. A refused command (see `refusal`) leaves the world and its log as they were. */
export function apply(world: World, command: Command): boolean {
  if (refusal(world, command) !== null) return false;
  switch (command.type) {
    case 'place': {
      const { kind, x, y } = command;
      const id = world.nextPartId++;
      world.parts.set(id, { id, kind, x, y });
      const station = newStation(world.rules.parts.get(kind)!, world.t);
      placeVersion(world, station);
      world.stations.set(id, station);
      emit(world, 'edit', { op: 'place', id, kind, x, y });
      break;
    }
    case 'move': {
      const part = world.parts.get(command.id)!;
      part.x = command.x;
      part.y = command.y;
      emit(world, 'edit', { op: 'move', id: part.id, x: part.x, y: part.y });
      break;
    }
    case 'remove':
      world.parts.delete(command.id);
      emit(world, 'edit', { op: 'remove', id: command.id });
      removeStation(world, command.id);
      break;
    case 'wire':
      addWire(world, command.from, command.fromPort, command.to, command.toPort);
      break;
    case 'unwire':
      removeWire(world, command.id);
      break;
    case 'rule':
      setRule(world, command.id, command.port, command.rule);
      break;
    case 'condition':
      setCondition(world, command.id, command.condition);
      break;
    case 'tap':
      addTap(world, command.on, command.target, command.to, command.toPort);
      break;
    case 'untap':
      removeTap(world, command.id);
      break;
    case 'set':
      setSetting(world, command.id, command.setting, command.value);
      break;
    case 'price':
      world.price = command.value;
      emit(world, 'price', { value: command.value });
      break;
    case 'marketing':
      world.marketing.budget = command.value;
      emit(world, 'marketing', { op: 'budget', value: command.value });
      break;
    case 'writer':
      world.marketing.writer = command.tier;
      emit(world, 'marketing', { op: 'writer', tier: command.tier });
      break;
    case 'traffic':
      world.production.pinned = command.users;
      emit(world, 'traffic', { users: command.users });
      break;
    case 'outage':
      world.production.scripted = { from: command.from, until: command.from + command.minutes };
      emit(world, 'outage', { op: 'scripted', from: command.from, minutes: command.minutes });
      break;
    case 'act':
      enqueue(world, command.act, command.args);
      break;
    case 'fund':
      fund(world, command.tank, command.amount);
      break;
    case 'raise':
      raiseRound(world);
      break;
    case 'open':
      if (!world.unlocks.open) {
        world.unlocks.open = true;
        emit(world, 'open', {});
      }
      break;
    case 'deck':
      world.outside.dealt = command.dealt;
      emit(world, 'deck', { dealt: command.dealt });
      break;
    case 'start':
      emit(world, 'start', { name: command.name });
      break;
  }
  if (command.type !== 'start') world.moved = true;
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isCoordinate = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isId = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);
const isCount = (value: unknown): value is number => isId(value) && value >= 0;

/** A command from storage, or null when it is not one. Anything beyond a command's own fields is dropped. */
export function parseCommand(value: unknown): Command | null {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case 'place':
      return typeof value.kind === 'string' && isCoordinate(value.x) && isCoordinate(value.y)
        ? { type: 'place', kind: value.kind, x: value.x, y: value.y }
        : null;
    case 'move':
      return isId(value.id) && isCoordinate(value.x) && isCoordinate(value.y)
        ? { type: 'move', id: value.id, x: value.x, y: value.y }
        : null;
    case 'remove':
      return isId(value.id) ? { type: 'remove', id: value.id } : null;
    case 'wire':
      return isId(value.from) && typeof value.fromPort === 'string' && isId(value.to) && typeof value.toPort === 'string'
        ? { type: 'wire', from: value.from, fromPort: value.fromPort, to: value.to, toPort: value.toPort }
        : null;
    case 'unwire':
      return isId(value.id) ? { type: 'unwire', id: value.id } : null;
    case 'rule':
      return isId(value.id) && typeof value.port === 'string' && isRule(value.rule)
        ? { type: 'rule', id: value.id, port: value.port, rule: value.rule }
        : null;
    case 'condition': {
      if (!isId(value.id)) return null;
      if (value.condition === null) return { type: 'condition', id: value.id, condition: null };
      const c = value.condition;
      return isRecord(c) && typeof c.fact === 'string' && isTest(c.test) && isCoordinate(c.value)
        ? { type: 'condition', id: value.id, condition: { fact: c.fact, test: c.test, value: c.value } }
        : null;
    }
    case 'tap':
      return (value.on === 'part' || value.on === 'wire') && isId(value.target) && isId(value.to) && typeof value.toPort === 'string'
        ? { type: 'tap', on: value.on, target: value.target, to: value.to, toPort: value.toPort }
        : null;
    case 'untap':
      return isId(value.id) ? { type: 'untap', id: value.id } : null;
    case 'set':
      return isId(value.id) && typeof value.setting === 'string' && isCoordinate(value.value)
        ? { type: 'set', id: value.id, setting: value.setting, value: value.value }
        : null;
    case 'price':
      return isCoordinate(value.value) ? { type: 'price', value: value.value } : null;
    case 'marketing':
      return isCoordinate(value.value) ? { type: 'marketing', value: value.value } : null;
    case 'writer':
      return typeof value.tier === 'string' ? { type: 'writer', tier: value.tier } : null;
    case 'fund':
      return isTank(value.tank) && isCoordinate(value.amount) && value.amount > 0
        ? { type: 'fund', tank: value.tank, amount: value.amount }
        : null;
    case 'traffic':
      return isCount(value.users) ? { type: 'traffic', users: value.users } : null;
    case 'outage':
      return isCount(value.from) && isCount(value.minutes) ? { type: 'outage', from: value.from, minutes: value.minutes } : null;
    case 'act': {
      if (typeof value.act !== 'string' || !isRecord(value.args)) return null;
      const args: Record<string, Datum> = {};
      for (const [key, arg] of Object.entries(value.args)) {
        if (typeof arg === 'number' ? !Number.isFinite(arg) : typeof arg !== 'string' && typeof arg !== 'boolean') return null;
        args[key] = arg as Datum;
      }
      return { type: 'act', act: value.act, args };
    }
    case 'raise':
      return { type: 'raise' };
    case 'deck':
      return typeof value.dealt === 'boolean' ? { type: 'deck', dealt: value.dealt } : null;
    case 'open':
      return { type: 'open' };
    case 'start':
      return typeof value.name === 'string' ? { type: 'start', name: value.name } : null;
    default:
      return null;
  }
}
