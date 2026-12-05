/**
 * The inspector: one labelled control per setting of the selected part's row, a number on a grid.
 * A setting that names its values is a select, a short grid is a slider and the rest is a number
 * field. It reads the row and the readings and names no part, so a row added to the catalog gets
 * its controls with no change here.
 */
import type { PartRow, SettingRow } from '../engine/part';
import type { Reading } from '../engine/readings';
import { text } from './format';
import { onGrid } from './setting';

export interface InspectorHost {
  /** The selected part's settings as readings. */
  values(id: number): readonly Reading[];
  set(id: number, setting: string, value: number): void;
  remove(id: number): void;
}

export interface Selected {
  readonly id: number;
  readonly row: PartRow;
}

/** A slider is offered when the grid has at most this many steps. */
const SLIDER_STEPS = 40;

export class Inspector {
  /** Puts the current value of each control back, in case an input was refused. */
  private sync: (() => void)[] = [];

  constructor(
    readonly root: HTMLElement,
    private readonly host: InspectorHost,
  ) {
    root.hidden = true;
  }

  show(selected: Selected | null): void {
    this.sync = [];
    this.root.replaceChildren();
    this.root.hidden = selected === null;
    if (!selected) return;
    const { id, row } = selected;
    const heading = document.createElement('h2');
    const role = document.createElement('p');
    heading.textContent = row.kind;
    role.textContent = row.role;
    role.className = 'role';
    this.root.append(heading, role);
    row.settings.forEach((setting, i) => this.root.append(this.field(id, setting, `setting-${i}`)));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Delete';
    remove.addEventListener('click', () => this.host.remove(id));
    this.root.append(remove);
  }

  private value(id: number, setting: SettingRow): number {
    const found = this.host.values(id).find(r => r.key === setting.name)?.value;
    return typeof found === 'number' ? found : setting.value;
  }

  private field(id: number, setting: SettingRow, domId: string): HTMLElement {
    const wrap = document.createElement('div');
    const label = document.createElement('label');
    label.htmlFor = `${this.root.id}-${domId}`;
    label.textContent = setting.name;
    wrap.append(label);
    const commit = (raw: string) => {
      const typed = Number(raw);
      if (raw.trim() !== '' && Number.isFinite(typed)) this.host.set(id, setting.name, onGrid(setting, typed));
      this.sync.forEach(f => f());
    };
    const inputId = `${this.root.id}-${domId}`;
    const options = setting.options;
    if (options) {
      const select = document.createElement('select');
      select.id = inputId;
      options.forEach((name, n) => {
        const option = document.createElement('option');
        option.value = String(setting.min + n * setting.step);
        option.textContent = name;
        select.append(option);
      });
      select.addEventListener('change', () => commit(select.value));
      this.sync.push(() => (select.value = String(this.value(id, setting))));
      this.sync[this.sync.length - 1]!();
      wrap.append(select);
    } else if ((setting.max - setting.min) / setting.step <= SLIDER_STEPS) {
      const slider = document.createElement('input');
      const out = document.createElement('output');
      slider.type = 'range';
      slider.id = inputId;
      slider.min = String(setting.min);
      slider.max = String(setting.max);
      slider.step = String(setting.step);
      out.htmlFor = inputId;
      slider.addEventListener('input', () => (out.textContent = text(Number(slider.value))));
      slider.addEventListener('change', () => commit(slider.value));
      this.sync.push(() => {
        const value = this.value(id, setting);
        slider.value = String(value);
        out.textContent = text(value);
      });
      this.sync[this.sync.length - 1]!();
      wrap.append(slider, out);
    } else {
      const field = document.createElement('input');
      field.type = 'number';
      field.id = inputId;
      field.min = String(setting.min);
      field.max = String(setting.max);
      field.step = String(setting.step);
      field.addEventListener('change', () => commit(field.value));
      this.sync.push(() => (field.value = String(this.value(id, setting))));
      this.sync[this.sync.length - 1]!();
      wrap.append(field);
    }
    return wrap;
  }
}
