/**
 * The run in localStorage, one run per seed, and one per seed for each named layout, and the clock setting in this tab's
 * sessionStorage, so a new tab opens at normal speed whatever another tab last used. A blocked or full store is not an
 * error: nothing is kept.
 */
import { parseSave, type Save } from '../engine/run';
import { SPEEDS, type Speed } from './ticker';

const runKey = (seed: number, layout: string | null) => `dark-factory:run:seed:${seed}${layout === null ? '' : `:layout:${layout}`}`;
const CLOCK_KEY = 'dark-factory:clock';

export interface ClockSetting {
  speed: Speed;
  paused: boolean;
}

export function loadRun(seed: number, layout: string | null): Save | null {
  try {
    const save = parseSave(localStorage.getItem(runKey(seed, layout)));
    return save && save.seed === seed ? save : null;
  } catch {
    return null;
  }
}

/** True when the whole run was kept. */
export function saveRun(save: Save, layout: string | null): boolean {
  try {
    localStorage.setItem(runKey(save.seed, layout), JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

/** Forgets the saved run of this seed and layout. */
export function clearRun(seed: number, layout: string | null): void {
  try {
    localStorage.removeItem(runKey(seed, layout));
  } catch {
    // Nothing to forget.
  }
}

export function loadClock(): ClockSetting {
  const setting: ClockSetting = { speed: 1, paused: false };
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(CLOCK_KEY) ?? 'null');
    if (typeof value !== 'object' || value === null) return setting;
    const { speed, paused } = value as Record<string, unknown>;
    const known = SPEEDS.find(s => s === speed);
    if (known !== undefined && typeof paused === 'boolean') return { speed: known, paused };
  } catch {
    // Nothing usable stored: the defaults.
  }
  return setting;
}

export function saveClock(setting: ClockSetting): void {
  try {
    sessionStorage.setItem(CLOCK_KEY, JSON.stringify(setting));
  } catch {
    // Nothing to keep it in.
  }
}
