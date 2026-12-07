/**
 * A money control: one number field for what a subscription costs per month, or what marketing
 * costs a month, on the grid the engine's setting row gives. A typed price is an input to the run; the field always shows what
 * the run holds, so a refused price puts the old one back.
 */
import type { SettingRow } from '../engine/part';
import { writeNote } from './note';
import { refusedSentence } from './refusal';
import { onGrid } from './setting';

export interface PriceHost {
  /** The price the run holds, or null when it is not known. */
  value(): number | null;
  /** Give the run a new price; the engine's reason when it refused it, null when it took it. */
  set(value: number): string | null;
}

export class PriceControl {
  constructor(
    private readonly field: HTMLInputElement,
    private readonly setting: SettingRow,
    private readonly host: PriceHost,
    /** Beside the field: what the run refused, in a sentence. */
    private readonly note: HTMLElement,
    /** What the refusal is about, as the sentence names it. */
    private readonly what = 'Price',
  ) {
    field.min = String(setting.min);
    field.max = String(setting.max);
    field.step = String(setting.step);
    field.addEventListener('change', () => {
      const typed = Number(field.value);
      const why = field.value.trim() !== '' && Number.isFinite(typed) ? this.host.set(onGrid(this.setting, typed)) : null;
      writeNote(this.note, why === null ? null : refusedSentence(this.what, why));
      this.write();
    });
  }

  /** Show the run's price, unless the player is typing in the field. */
  render(): void {
    if (document.activeElement !== this.field) this.write();
  }

  private write(): void {
    const value = this.host.value();
    const shown = value === null ? '' : String(value);
    if (this.field.value !== shown) this.field.value = shown;
  }
}
