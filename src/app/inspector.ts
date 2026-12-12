/**
 * The inspector: one labelled control per setting of the selected part's row, a number on a grid.
 * A setting that names its values is a select, a short grid is a slider and the rest is a number
 * field; a setting only an act raises is shown as its value and the act that raises it. A part
 * that holds a token tank says what is in it. After the settings come the part's ports, from its
 * row: what a signal output carries, the wires at each, the rule an output picks its wire by, and a way to wire by keyboard,
 * whose list keeps the target the player chose each time the inspector is built again and moves on to the next open one once
 * that is wired. A selected wire shows its two ends and what it takes. It reads rows and readings and names no
 * part, so a row added to the catalog gets its controls with no change here.
 */
import type { PartRow, SettingRow, PortRow } from '../engine/part';
import type { ControlReading, Reading, TankReading } from '../engine/readings';
import { FACTS, ROUTE_RULES, TESTS, isRule, isTest, type Condition, type RouteRule } from '../engine/route';
import { inspectorLines, portMeaning } from './control';
import { sentence, text } from './format';
import { writeNote } from './note';
import { refusedSentence } from './refusal';
import { onGrid } from './setting';
import { keptTarget, type PortEnd, type PortRef, type WireInfo } from './wiring';

export interface InspectorHost {
  /** The selected part's settings as readings. */
  values(id: number): readonly Reading[];
  /** Each edit returns the engine's reason when the run refused it, null when it took it. */
  set(id: number, setting: string, value: number): string | null;
  remove(id: number): void;
  /** What a part is called on screen. */
  name(part: number): string;
  wires(): Iterable<WireInfo>;
  wire(id: number): WireInfo | undefined;
  /** Each work output of a part and the rule it picks by. */
  rules(part: number): readonly Reading[];
  /** What a wire takes: empty for every item. */
  condition(wire: number): readonly Reading[];
  /** The ports a wire from `end` could join. */
  targets(end: PortEnd): readonly PortRef[];
  join(from: PortRef, to: PortRef): string | null;
  unwire(id: number): void;
  setRule(part: number, port: string, rule: RouteRule): string | null;
  setCondition(wire: number, condition: Condition | null): string | null;
  /** Mark the port a control points at, or none. */
  aim(port: PortRef | null): void;
  /** What the part's tank holds, or null when it has none. */
  tank(part: number): TankReading | null;
  /** The signals that steer the part: what holds it, which output is open, where its input stands; null when it is gone. */
  control(part: number): ControlReading | null;
  /** What a signal output of a part of this kind carries, in one line; empty when it carries no sensor's number or alert. */
  carried(kind: string, port: string): string;
}

/** A part (with its row) or a wire. */
export type Selected = { readonly part: number; readonly row: PartRow } | { readonly wire: number };

const EVERY_ITEM = 'every item';

/** A slider is offered when the grid has at most this many steps. */
const SLIDER_STEPS = 40;

export class Inspector {
  /** Puts the current value of each control back, in case an input was refused. */
  private sync: (() => void)[] = [];
  /** Rewrites the texts that follow the run: what a tank holds, a setting only an act changes. */
  private live: (() => void)[] = [];
  private current: Selected | null = null;
  /** The target the player chose in each port's list, by the port's place in the row, with the list it was chosen in. Kept while the same part stays selected. */
  private readonly chosen = new Map<number, { readonly pick: PortRef; readonly list: readonly PortRef[] }>();

  constructor(
    readonly root: HTMLElement,
    private readonly host: InspectorHost,
  ) {
    root.hidden = true;
  }

  show(selected: Selected | null): void {
    const was = this.current;
    if (!selected || !was || !('part' in selected) || !('part' in was) || selected.part !== was.part) this.chosen.clear();
    this.current = selected;
    this.sync = [];
    this.live = [];
    this.root.replaceChildren();
    this.root.hidden = selected === null;
    if (!selected) return;
    if ('wire' in selected) {
      this.showWire(selected.wire);
      return;
    }
    const { part: id, row } = selected;
    this.root.setAttribute('aria-label', 'Selected part');
    const heading = document.createElement('h2');
    const role = document.createElement('p');
    heading.textContent = this.host.name(id);
    role.textContent = row.role;
    role.className = 'role';
    this.root.append(heading, role, this.steering(id));
    row.settings.forEach((setting, i) => this.root.append(this.field(id, setting, `setting-${i}`)));
    if (this.host.tank(id)) this.root.append(this.holds(id));
    const wires = [...this.host.wires()];
    row.ports.forEach((port, i) => this.root.append(this.port(id, row.kind, port, i, wires)));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Delete';
    remove.addEventListener('click', () => this.host.remove(id));
    this.root.append(remove);
  }

  /** Builds the same view again from the world as it is now, keeping the focus where it was when it can. */
  refresh(): void {
    if (!this.current) return;
    const active = document.activeElement;
    const held = active instanceof HTMLElement && this.root.contains(active);
    const id = held ? active.id : '';
    this.show(this.current);
    if (!held || this.root.hidden) return;
    (id ? document.getElementById(id) : null)?.focus();
    if (!this.root.contains(document.activeElement)) this.root.focus();
  }

  /** Brings the texts that follow the run up to date. */
  render(): void {
    for (const write of this.live) write();
  }

  /** What the signals into the part do to it now: what holds it, which output is open, where a controller's input stands. Follows the run; hidden when it has nothing to say. */
  private steering(id: number): HTMLElement {
    const note = this.element('p', undefined, 'note');
    note.id = `${this.root.id}-steering`;
    const write = () => {
      const shown = inspectorLines(this.host.control(id), part => this.host.name(part)).join(' ');
      if (note.textContent !== shown) note.textContent = shown;
      note.hidden = shown === '';
    };
    write();
    this.live.push(write);
    return note;
  }

  /** What the part's tank holds against its size. */
  private holds(id: number): HTMLElement {
    const wrap = this.element('div');
    const label = this.element('label', 'in tank');
    const out = this.element('output');
    out.id = `${this.root.id}-holds`;
    label.htmlFor = out.id;
    const write = () => {
      const tank = this.host.tank(id);
      const shown = tank ? `${text(tank.level)} of ${text(tank.size)} tokens` : '';
      if (out.textContent !== shown) out.textContent = shown;
    };
    write();
    this.live.push(write);
    wrap.append(label, out);
    return wrap;
  }

  /** A setting the engine changes only by an act: its value, and what raises it. */
  private raised(id: number, setting: SettingRow, domId: string): HTMLElement {
    const wrap = this.element('div');
    const label = this.element('label', setting.name);
    const out = this.element('output');
    out.id = `${this.root.id}-${domId}`;
    label.htmlFor = out.id;
    const write = () => {
      const shown = text(this.value(id, setting));
      if (out.textContent !== shown) out.textContent = shown;
    };
    write();
    this.live.push(write);
    wrap.append(label, out, this.element('p', `Raised by ${sentence(setting.act!)}.`, 'note'));
    return wrap;
  }

  private element<K extends keyof HTMLElementTagNameMap>(tag: K, content?: string, className?: string): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    if (content !== undefined) el.textContent = content;
    if (className) el.className = className;
    return el;
  }

  /** Says in the control's own block what the run refused it for, or clears that note. */
  private tell(wrap: HTMLElement, what: string, why: string | null): void {
    let note = wrap.querySelector<HTMLElement>(':scope > .why');
    if (!note) {
      note = this.element('p', undefined, 'why');
      note.setAttribute('role', 'status');
      note.hidden = true;
      wrap.append(note);
    }
    writeNote(note, why === null ? null : refusedSentence(what, why));
  }

  private button(label: string, id: string, aria: string, act: () => void): HTMLButtonElement {
    const button = this.element('button', label);
    button.type = 'button';
    button.id = `${this.root.id}-${id}`;
    button.setAttribute('aria-label', aria);
    button.addEventListener('click', act);
    return button;
  }

  /** The two ends of a wire, as the player reads them. */
  private ends(wire: WireInfo): string {
    return `${this.host.name(wire.from)} ${wire.fromPort} to ${this.host.name(wire.to)} ${wire.toPort}`;
  }

  private showWire(id: number): void {
    const wire = this.host.wire(id);
    this.root.hidden = wire === undefined;
    if (!wire) return;
    this.root.setAttribute('aria-label', 'Selected wire');
    this.root.append(this.element('h2', 'Wire'), this.element('p', `${wire.carries} wire`, 'role'), this.element('p', this.ends(wire)));
    if (this.rule(wire) === 'by condition') this.root.append(this.conditionField(wire, `wire-${wire.id}`));
    this.root.append(this.button('Unwire', `wire-${wire.id}-unwire`, `Unwire ${this.ends(wire)}`, () => this.host.unwire(wire.id)));
  }

  /** The rule the output a wire leaves by picks with. */
  private rule(wire: WireInfo): string | undefined {
    const value = this.host.rules(wire.from).find(r => r.key === wire.fromPort)?.value;
    return typeof value === 'string' ? value : undefined;
  }

  private port(id: number, kind: string, port: PortRow, i: number, wires: readonly WireInfo[]): HTMLElement {
    const section = this.element('section', undefined, 'port');
    const out = port.dir === 'out';
    section.append(this.element('h3', port.name), this.element('p', `${port.carries} ${out ? 'output' : 'input'}`, 'role'));
    const carries = out && port.carries === 'signal' ? this.host.carried(kind, port.name) : '';
    if (carries) section.append(this.element('p', carries, 'note'));
    const meaning = !out && port.carries === 'signal' ? portMeaning(port.name) : '';
    if (meaning) section.append(this.element('p', meaning, 'note'));
    const mine = wires.filter(w => (out ? w.from === id && w.fromPort === port.name : w.to === id && w.toPort === port.name));
    const picks = out && port.carries !== 'signal' ? this.host.rules(id).find(r => r.key === port.name)?.value : undefined;
    if (typeof picks === 'string') section.append(this.ruleField(id, port.name, i, picks));
    if (mine.length > 0) {
      const list = this.element('ul');
      for (const wire of mine) {
        const far = out ? { part: wire.to, port: wire.toPort } : { part: wire.from, port: wire.fromPort };
        const item = this.element('li');
        const unwire = this.button('Unwire', `port-${i}-unwire-${wire.id}`, `Unwire ${this.ends(wire)}`, () => this.host.unwire(wire.id));
        unwire.addEventListener('focus', () => this.host.aim(far));
        unwire.addEventListener('blur', () => this.host.aim(null));
        item.append(this.element('span', `${out ? 'to' : 'from'} ${this.host.name(far.part)} ${far.port}`), unwire);
        if (out && picks === 'by condition') item.append(this.conditionField(wire, `port-${i}-wire-${wire.id}`));
        list.append(item);
      }
      section.append(list);
    }
    section.append(this.targetField({ part: id, port: port.name, dir: port.dir, carries: port.carries }, i));
    return section;
  }

  private ruleField(id: number, port: string, i: number, value: string): HTMLElement {
    const wrap = this.element('div');
    const select = this.element('select');
    const label = this.element('label', 'Rule');
    select.id = `${this.root.id}-port-${i}-rule`;
    label.htmlFor = select.id;
    for (const rule of ROUTE_RULES) select.append(new Option(rule, rule));
    select.value = value;
    select.addEventListener('change', () => {
      const why = isRule(select.value) ? this.host.setRule(id, port, select.value) : null;
      if (why === null) {
        this.refresh();
        return;
      }
      select.value = value;
      this.tell(wrap, 'Rule', why);
    });
    wrap.append(label, select);
    return wrap;
  }

  /**
   * The keyboard path for wiring: pick a port this one could join, then Wire. The list stands on the target the player chose,
   * by its part and port, however often it is built again; once that target is wired it stands on the next one still open.
   */
  private targetField(end: PortEnd, i: number): HTMLElement {
    const wrap = this.element('div');
    const targets = this.host.targets(end);
    const out = end.dir === 'out';
    if (targets.length === 0) {
      this.chosen.delete(i);
      wrap.append(this.element('p', `No ${end.carries} ${out ? 'input' : 'output'} left to wire.`, 'role'));
      return wrap;
    }
    const select = this.element('select');
    const label = this.element('label', out ? 'Wire to' : 'Wire from');
    select.id = `${this.root.id}-port-${i}-target`;
    label.htmlFor = select.id;
    targets.forEach((t, n) => select.append(new Option(`${this.host.name(t.part)} ${t.port}`, String(n))));
    const kept = this.chosen.get(i);
    if (kept) {
      const at = keptTarget(targets, kept.pick, kept.list);
      select.value = String(at);
      this.chosen.set(i, { pick: targets[at]!, list: targets });
    }
    const picked = () => targets[Number(select.value)];
    const aim = () => this.host.aim(picked() ?? null);
    select.addEventListener('focus', aim);
    select.addEventListener('change', () => {
      const pick = picked();
      if (pick) this.chosen.set(i, { pick, list: targets });
      aim();
    });
    select.addEventListener('blur', () => this.host.aim(null));
    const wire = this.button('Wire', `port-${i}-wire`, `Wire ${this.host.name(end.part)} ${end.port}`, () => {
      const target = picked();
      if (!target) return;
      const me = { part: end.part, port: end.port };
      const why = out ? this.host.join(me, target) : this.host.join(target, me);
      if (why === null) this.refresh();
      else this.tell(wrap, 'Wire', why);
    });
    wrap.append(label, select, wire);
    return wrap;
  }

  /** What a wire takes: every item, or the items whose fact passes a test against a number. */
  private conditionField(wire: WireInfo, domId: string): HTMLElement {
    const wrap = this.element('div');
    const select = this.element('select');
    const number = this.element('input');
    const label = this.element('label', 'Takes');
    select.id = `${this.root.id}-${domId}-takes`;
    number.id = `${this.root.id}-${domId}-value`;
    label.htmlFor = select.id;
    select.append(new Option(EVERY_ITEM, ''));
    for (const fact of Object.keys(FACTS)) for (const test of TESTS) select.append(new Option(`${fact} ${test}`, `${fact}|${test}`));
    number.type = 'number';
    number.step = 'any';
    number.setAttribute('aria-label', 'Value');
    // Puts the controls as the world has them. A refused value goes back to what stood.
    const show = () => {
      const held = this.host.condition(wire.id);
      const read = (key: string) => held.find(r => r.key === key)?.value;
      const fact = read('fact');
      const test = read('test');
      select.value = typeof fact === 'string' && typeof test === 'string' ? `${fact}|${test}` : '';
      number.value = String(read('value') ?? 0);
      number.disabled = select.value === '';
    };
    show();
    const commit = () => {
      const [pickedFact, pickedTest] = select.value.split('|');
      const value = Number(number.value);
      let why: string | null = null;
      if (select.value === '') why = this.host.setCondition(wire.id, null);
      else if (pickedFact !== undefined && isTest(pickedTest) && number.value.trim() !== '' && Number.isFinite(value)) {
        why = this.host.setCondition(wire.id, { fact: pickedFact, test: pickedTest, value });
      }
      this.tell(wrap, 'Takes', why);
      show();
    };
    select.addEventListener('change', commit);
    number.addEventListener('change', commit);
    wrap.append(label, select, number);
    return wrap;
  }

  private value(id: number, setting: SettingRow): number {
    const found = this.host.values(id).find(r => r.key === setting.name)?.value;
    return typeof found === 'number' ? found : setting.value;
  }

  private field(id: number, setting: SettingRow, domId: string): HTMLElement {
    if (setting.act !== undefined) return this.raised(id, setting, domId);
    const wrap = document.createElement('div');
    const label = document.createElement('label');
    label.htmlFor = `${this.root.id}-${domId}`;
    label.textContent = setting.name;
    wrap.append(label);
    const commit = (raw: string) => {
      const typed = Number(raw);
      const why = raw.trim() !== '' && Number.isFinite(typed) ? this.host.set(id, setting.name, onGrid(setting, typed)) : null;
      this.tell(wrap, setting.name, why);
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
