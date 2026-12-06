/**
 * The two rails as bottom drawers on a narrow screen. Each rail has a button in the bar below the
 * board; a rail is closed at first, one is open at a time, and Escape inside an open one closes it
 * and puts the focus back on its button. Opening one with its button moves the focus into it, so
 * the next Tab is the rail's first control and not the board. On a wide screen the rails are always
 * beside the board and the bar is not shown, so none of this applies.
 */
export interface Drawer {
  readonly toggle: HTMLButtonElement;
  readonly rail: HTMLElement;
  /** What takes the focus when the drawer is opened with its button. */
  readonly enter: () => HTMLElement | null;
}

export class Drawers {
  constructor(
    private readonly narrow: MediaQueryList,
    private readonly drawers: readonly Drawer[],
  ) {
    for (const drawer of drawers) {
      drawer.toggle.addEventListener('click', () => {
        if (drawer.rail.classList.contains('open')) {
          this.close();
          return;
        }
        this.open(drawer.rail);
        drawer.enter()?.focus();
      });
      drawer.rail.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || !this.narrow.matches) return;
        e.preventDefault();
        this.close();
        drawer.toggle.focus();
      });
    }
    // Back on a wide screen nothing is "open": the rails are beside the board.
    narrow.addEventListener('change', () => this.close());
  }

  /** Whether the rails are drawers now. */
  get active(): boolean {
    return this.narrow.matches;
  }

  /** Open `rail` and close the other; a no-op beside the board. */
  open(rail: HTMLElement): void {
    if (!this.narrow.matches) return;
    for (const drawer of this.drawers) this.set(drawer, drawer.rail === rail);
  }

  close(): void {
    for (const drawer of this.drawers) this.set(drawer, false);
  }

  private set({ toggle, rail }: Drawer, open: boolean): void {
    rail.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  }
}
