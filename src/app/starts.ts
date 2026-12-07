/**
 * The starting cash of a new run: one radio group under the empty board's line, one option for each
 * start the engine offers, each showing its cash, with the one in force checked. Choosing one hands
 * its name to the run; what is checked always follows the engine's reading, so a choice the run
 * refuses never stays marked. The group shows only while the page says it may.
 */
import type { StartRow } from '../engine/readings';
import { dollars } from './format';

export class StartChoice {
  private readonly inputs = new Map<string, HTMLInputElement>();

  constructor(
    private readonly root: HTMLElement,
    private readonly list: HTMLElement,
    choose: (name: string) => void,
  ) {
    list.addEventListener('change', e => {
      const input = e.target;
      if (input instanceof HTMLInputElement && input.checked) choose(input.value);
    });
  }

  /** Marks the start in force, and shows the group while `shown`. The options are built once, so the focus stays on the one chosen. */
  render(rows: readonly StartRow[], shown: boolean): void {
    if (this.inputs.size === 0 && rows.length > 0) this.build(rows);
    for (const row of rows) {
      const input = this.inputs.get(row.name);
      if (input && input.checked !== row.chosen) input.checked = row.chosen;
    }
    this.root.hidden = !shown || rows.length === 0;
  }

  private build(rows: readonly StartRow[]): void {
    for (const row of rows) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'start';
      input.value = row.name;
      const cash = document.createElement('span');
      cash.textContent = dollars(row.cash);
      label.append(input, cash);
      this.list.append(label);
      this.inputs.set(row.name, input);
    }
  }
}
