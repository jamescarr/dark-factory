/**
 * The right rail's tabs: one panel shows at a time. The tabs are buttons in the page with
 * `role="tab"` and an `aria-controls` naming their panel. The selected tab is the one in the Tab
 * order; the arrow keys, Home and End move between them, as a tab list does. It names no panel
 * itself, so a tab added to the page needs no change here.
 */
export class Tabs {
  private readonly tabs: HTMLElement[];

  constructor(list: HTMLElement) {
    this.tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]')];
    for (const tab of this.tabs) tab.addEventListener('click', () => this.show(tab));
    list.addEventListener('keydown', e => {
      const at = this.tabs.findIndex(tab => tab === document.activeElement);
      if (at < 0 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
      const last = this.tabs.length - 1;
      const to = e.key === 'ArrowRight' ? (at === last ? 0 : at + 1) : e.key === 'ArrowLeft' ? (at === 0 ? last : at - 1) : e.key === 'Home' ? 0 : e.key === 'End' ? last : -1;
      if (to < 0) return;
      e.preventDefault();
      this.show(this.tabs[to]!);
      this.tabs[to]!.focus();
    });
    this.show(this.tabs.find(tab => tab.getAttribute('aria-selected') === 'true') ?? this.tabs[0]!);
  }

  /** Select `tab` and show its panel alone. */
  show(tab: HTMLElement): void {
    for (const other of this.tabs) {
      const on = other === tab;
      other.setAttribute('aria-selected', String(on));
      other.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(other.getAttribute('aria-controls') ?? '');
      if (panel) panel.hidden = !on;
    }
  }

  /** Select the tab whose panel is `panel`; true when there is one. */
  showPanel(panel: string): boolean {
    const tab = this.tabs.find(t => t.getAttribute('aria-controls') === panel);
    if (!tab) return false;
    this.show(tab);
    return true;
  }
}
