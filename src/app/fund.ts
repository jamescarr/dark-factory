/**
 * The funding control of the root tank: what the tank holds, a field for how many tokens to add and
 * one button. The ledger takes a dollar for each token, so the amount is held to the whole steps the
 * balance covers; the button says what it would do now, or that it cannot. The field starts at the
 * amount the engine's tank tuning suggests and always shows a whole number of steps after a fund.
 */
import type { Reading } from '../engine/readings';
import { text, tokens } from './format';
import { FUND, ROOT, fundAmount, levelOf } from './tank';

export interface FundHost {
  /** Put `amount` tokens in the root tank; true when the run took it. */
  fund(amount: number): boolean;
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
  ) {
    field.min = String(FUND.step);
    field.step = String(FUND.step);
    field.value = String(FUND.amount);
    field.addEventListener('input', () => this.render(this.last));
    form.addEventListener('submit', e => {
      e.preventDefault();
      const amount = this.amount();
      if (amount === 0 || !this.host.fund(amount)) return;
      this.field.value = String(amount);
      this.render(this.last);
    });
  }

  /** The tokens the field would fund now, whole steps within the balance. */
  private amount(): number {
    const typed = this.field.value.trim() === '' ? NaN : Number(this.field.value);
    return fundAmount(typed, levelOf(this.last, 'balance'));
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
    const label = amount > 0 ? `Fund: ${ROOT.key}, ${text(amount)} tokens` : 'Fund: not possible now';
    if (label === this.label) return;
    this.label = label;
    this.button.title = label;
    this.button.setAttribute('aria-label', label);
    this.button.setAttribute('aria-disabled', String(amount === 0));
  }
}
