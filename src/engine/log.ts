/**
 * The event log: append-only, with a digest folded over every event as it lands. Two runs that
 * played the same way have the same digest; a run that differs anywhere has a different one.
 */
import { hash32 } from '../sim/rng';
import { fingerprint } from './draw';

export type Datum = number | string | boolean;
export type EventData = Readonly<Record<string, Datum>>;

export interface GameEvent {
  /** The minute the event happened in. */
  readonly t: number;
  readonly kind: string;
  readonly data: EventData;
}

const view = new DataView(new ArrayBuffer(8));

function foldDatum(h: number, value: Datum): number {
  if (typeof value === 'number') {
    // -0 and 0 are one value: a save round-trips through JSON, which writes -0 as 0.
    view.setFloat64(0, value === 0 ? 0 : value);
    return hash32(h, 1, view.getInt32(0), view.getInt32(4));
  }
  if (typeof value === 'string') return fingerprint(value, hash32(h, 2, value.length));
  return hash32(h, 3, value ? 1 : 0);
}

export class EventLog {
  private readonly list: GameEvent[] = [];
  private h = 0;

  get events(): readonly GameEvent[] {
    return this.list;
  }

  /** Folds every event so far. Key order inside an event's data does not matter. */
  get digest(): number {
    return this.h;
  }

  append(event: GameEvent): void {
    this.list.push(event);
    let h = fingerprint(event.kind, hash32(this.h, event.t));
    for (const key of Object.keys(event.data).sort()) {
      h = foldDatum(fingerprint(key, h), event.data[key]!);
    }
    this.h = h;
  }
}
