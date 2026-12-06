/**
 * The funding control of the root tank: what the tank holds, a field for how many tokens to add and
 * one button. The ledger takes a dollar for each token, so the amount is held to the whole steps the
 * balance covers; the button says what it would do now, or that it cannot. The field starts at the
 * amount the engine's tank tuning suggests and always shows a whole number of steps after a fund.
 */
import type { Reading } from '../engine/readings';
import { text, tokens } from './format';
import { describeWhy, writeNote } from './note';
import { refusedSentence } from './refusal';
import { FUND, ROOT, fundAmount, fundWhy, levelOf } from './tank';

export interface FundHost {
  /** Put `amount` tokens in the root tank; the engine's reason when the run refused it, null when it took it. */
  fund(amount: number): string | null;
}

export class FundControl {
  private last: readonly Reading[] = [];
  private label = '';

  constructor(
    form: HTMLFormElement,
    private readonly level: HTMLElement,
    private readonly field: HTMLInputElement,
    private readonly button: HTMLButtonElement,
    private readonly host: FundHost,
    /** Beside the button: what the run refused, in a sentence. */
    private readonly note: HTMLElement,
    /** Holds the reason the button is disabled for, as its description. */
    private readonly reason: HTMLElement,
  ) {
    // The page says why an amount is held back; the browser's own bubble would speak first.
    form.noValidate = true;
    field.min = String(FUND.step);
    field.step = String(FUND.step);
    field.value = String(FUND.amount);
    field.addEventListener('input', () => {
      writeNote(this.note, null);
      this.render(this.last);
    });
    form.addEventListener('submit', e => {
      e.preventDefault();
      const amount = this.amount();
      const why = amount === 0 ? this.why() : this.host.fund(amount);
      writeNote(this.note, why === null ? null : refusedSentence('Fund', why));
      if (why !== null) return;
      this.field.value = String(amount);
      this.render(this.last);
    });
  }

  private typed(): number {
    return this.field.value.trim() === '' ? NaN : Number(this.field.value);
  }

  /** The tokens the field would fund now, whole steps within the balance. */
  private amount(): number {
    return fundAmount(this.typed(), levelOf(this.last, 'balance'));
  }

  /** Why the field funds nothing now. */
  private why(): string | null {
    return fundWhy(this.typed(), levelOf(this.last, 'balance'));
  }

  /** Shows the tank's level and what the button would do. Draws from `readings`, the list of what the player may see. */
  render(readings: readonly Reading[]): void {
    this.last = readings;
    const seen = levelOf(readings, ROOT.key);
    const held = seen ?? 0;
    // The level is a number a sensor that reports spend reads; without one the control still funds and shows no level.
    this.level.hidden = seen === null;
    const shown = tokens(held);
    if (this.level.textContent !== shown) this.level.textContent = shown;
    this.level.classList.toggle('waiting', held === 0);
    const amount = this.amount();
    const why = amount > 0 ? null : this.why();
    const label = why === null ? `Fund: ${ROOT.key}, ${text(amount)} tokens` : `Fund: ${why}`;
    if (label === this.label) return;
    this.label = label;
    describeWhy(this.button, this.reason, why);
    this.button.title = label;
    this.button.setAttribute('aria-label', label);
    this.button.setAttribute('aria-disabled', String(amount === 0));
  }
}
