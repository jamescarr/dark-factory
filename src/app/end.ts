/**
 * The end of a run: a panel over the board that says why the run ended and offers one way out,
 * to start over. It appears once, when the readings say the run has ended, and takes the focus.
 */
import type { Ending } from './money';

export class EndPanel {
  private shown = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly title: HTMLElement,
    private readonly detail: HTMLElement,
    private readonly button: HTMLButtonElement,
    restart: () => void,
    private readonly onEnd: () => void,
  ) {
    button.addEventListener('click', restart);
  }

  render(ending: Ending | null): void {
    if (!ending || this.shown) return;
    this.shown = true;
    this.title.textContent = ending.title;
    this.detail.textContent = ending.detail;
    this.root.hidden = false;
    this.onEnd();
    this.button.focus();
  }
}
