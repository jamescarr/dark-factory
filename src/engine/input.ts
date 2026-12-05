/**
 * Inputs are the only way the outside changes the world: layout edits and player acts, each applied
 * at a minute. An input the world refuses changes nothing and is not recorded.
 */
import type { Datum } from './log';
import { emit, type World } from './world';

export type ActArgs = Readonly<Record<string, Datum>>;

export type LayoutEdit =
  | { readonly type: 'place'; readonly kind: string; readonly x: number; readonly y: number }
  | { readonly type: 'move'; readonly id: number; readonly x: number; readonly y: number }
  | { readonly type: 'remove'; readonly id: number };

export interface ActCall {
  readonly type: 'act';
  readonly act: string;
  readonly args: ActArgs;
}

export type Command = LayoutEdit | ActCall;

/** A command and the minute it took effect. */
export interface Input {
  readonly t: number;
  readonly command: Command;
}

/** True when the command happened. A refused command leaves the world and its log as they were. */
export function apply(world: World, command: Command): boolean {
  if (world.ended !== null) return false;
  switch (command.type) {
    case 'place': {
      const { kind, x, y } = command;
      if (!world.rules.parts.has(kind) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      const id = world.nextPartId++;
      world.parts.set(id, { id, kind, x, y });
      emit(world, 'edit', { op: 'place', id, kind, x, y });
      return true;
    }
    case 'move': {
      const part = world.parts.get(command.id);
      if (!part || !Number.isFinite(command.x) || !Number.isFinite(command.y)) return false;
      part.x = command.x;
      part.y = command.y;
      emit(world, 'edit', { op: 'move', id: part.id, x: part.x, y: part.y });
      return true;
    }
    case 'remove': {
      if (!world.parts.delete(command.id)) return false;
      emit(world, 'edit', { op: 'remove', id: command.id });
      return true;
    }
    case 'act': {
      const act = world.rules.acts.get(command.act);
      if (!act || !act.accepts(world, command.args)) return false;
      const data: Record<string, Datum> = { act: act.name };
      for (const [key, value] of Object.entries(command.args)) data[`arg.${key}`] = value;
      emit(world, 'act', data);
      act.apply(world, command.args);
      return true;
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isCoordinate = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isId = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value);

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
    case 'act': {
      if (typeof value.act !== 'string' || !isRecord(value.args)) return null;
      const args: Record<string, Datum> = {};
      for (const [key, arg] of Object.entries(value.args)) {
        if (typeof arg === 'number' ? !Number.isFinite(arg) : typeof arg !== 'string' && typeof arg !== 'boolean') return null;
        args[key] = arg as Datum;
      }
      return { type: 'act', act: value.act, args };
    }
    default:
      return null;
  }
}
