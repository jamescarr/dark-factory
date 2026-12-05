/**
 * The Selected part panel: a part's options and outputs, or a wire, as real form controls, so
 * every edit the canvas offers also has a keyboard path.
 */
import type { Game } from '../sim/game';
import { connect, disconnect, KINDS, LIMITS, nodeName, removeNode, type FactoryNode, type NodeKind, type Port } from '../sim/graph';
import { TUNING, WORK_CLASSES, type Tier } from '../sim/model';
import type { Editor } from './editor';

/** One line per kind: the palette's description and the inspector's. */
export const DESCRIPTIONS: Record<NodeKind, string> = {
  backlog: 'Holds work and releases it up to a concurrency limit.',
  work: 'Agents that build each change. Pick the model.',
  router: 'Splits work by class into two lanes.',
  checks: 'Lint and unit tests on a test environment. Cheap. Cannot see gamed tests.',
  ci: 'Integration run on every change. Sometimes flaky. Cannot see gamed tests.',
  review: "Reads the diff for tokens. Catches drift. Shares the worker's blind spots.",
  human: 'You. Catches the most. Spends attention, which never grows.',
  merge: 'Merges one change at a time into main. A red main holds everything but the fix.',
};

const PORT_LABELS: Record<Port, string> = { out: 'out', match: 'match (top)', else: 'else (bottom)' };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function range(key: string, label: string, [min, max]: readonly [number, number], value: number, apply: (v: number) => void): HTMLElement {
  const input = el('input', { type: 'range', min: String(min), max: String(max), step: '1', value: String(value), id: `insp-${key}` });
  input.dataset.key = key;
  const out = el('output', { value: String(value) });
  out.htmlFor.add(input.id);
  input.addEventListener('input', () => (out.value = input.value));
  input.addEventListener('change', () => apply(Number(input.value)));
  return el('label', { className: 'field' }, el('span', {}, label), el('span', { className: 'slider' }, input, out));
}

function dropdown(key: string, label: string, options: [string, string][], value: string, apply: (v: string) => void): HTMLElement {
  const input = el('select', {}, ...options.map(([v, text]) => el('option', { value: v }, text)));
  input.value = value;
  input.dataset.key = key;
  input.addEventListener('change', () => apply(input.value));
  return el('label', { className: 'field' }, el('span', {}, label), input);
}

function checkbox(key: string, label: string, checked: boolean, apply: (v: boolean) => void): HTMLElement {
  const input = el('input', { type: 'checkbox', checked });
  input.dataset.key = key;
  input.addEventListener('change', () => apply(input.checked));
  return el('label', { className: 'check' }, input, el('span', {}, label));
}

function button(key: string, text: string, onClick: () => void, disabled = false): HTMLButtonElement {
  const b = el('button', { type: 'button', textContent: text, disabled });
  b.dataset.key = key;
  b.addEventListener('click', onClick);
  return b;
}

function options(node: FactoryNode, edit: (change: () => void) => void): HTMLElement[] {
  switch (node.kind) {
    case 'backlog':
      return [range('wip', 'Concurrency: items in flight, one workspace each', LIMITS.wip, node.wip, v => edit(() => (node.wip = v)))];
    case 'work':
      return [
        dropdown(
          'tier',
          'Model',
          (Object.keys(TUNING.tiers) as Tier[]).map(t => [t, `${t} ($${TUNING.tiers[t].dollarsPerMin.toFixed(2)}/min)`]),
          node.tier,
          v => edit(() => (node.tier = v as Tier)),
        ),
        range('retryCap', 'Retry cap: rework rounds before a change is blocked and needs you', LIMITS.retryCap, node.retryCap, v => edit(() => (node.retryCap = v))),
      ];
    case 'router': {
      const boxes = WORK_CLASSES.map(c =>
        checkbox(`class-${c}`, c, node.classes.includes(c), on =>
          edit(() => (node.classes = WORK_CLASSES.filter(k => (k === c ? on : node.classes.includes(k))))),
        ),
      );
      return [el('fieldset', { className: 'classes' }, el('legend', {}, 'Checked classes leave by the top port; everything else by the bottom one.'), ...boxes)];
    }
    case 'checks': {
      const choices: [string, string][] = [];
      for (let n = LIMITS.envs[0]; n <= LIMITS.envs[1]; n++) choices.push([String(n), String(n)]);
      choices.push(['isolated', 'one per workspace']);
      return [
        dropdown('envs', 'Test environments', choices, String(node.envs), v => edit(() => (node.envs = v === 'isolated' ? v : Number(v)))),
        el('p', { className: 'note' }, '$25 a shift for each environment after the first.'),
      ];
    }
    case 'review':
      return [checkbox('voting', 'Three reviewers vote (3x tokens, catches more)', node.voting, v => edit(() => (node.voting = v)))];
    default:
      return [];
  }
}

/** Rebuild the panel for the editor's selection. Focus stays on the control that had it. */
export function renderInspector(root: HTMLElement, game: Game, editor: Editor): void {
  const focused = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) ? document.activeElement.dataset.key : undefined;
  const draft = game.draft;
  const sel = editor.selection;
  const edit = (change: () => void) => {
    change();
    editor.changed();
  };
  const content: HTMLElement[] = [];
  const wire = sel && 'wire' in sel ? draft.wires.find(w => w.from === sel.wire.from && w.port === sel.wire.port) : undefined;
  const node = sel && 'node' in sel ? draft.nodes.find(n => n.id === sel.node) : undefined;
  if (wire) {
    content.push(
      el('h3', {}, `${nodeName(draft, wire.from)} → ${nodeName(draft, wire.to)}`),
      button('delete-wire', 'Delete wire', () => {
        disconnect(draft, wire.from, wire.port);
        editor.select(null);
        editor.changed();
      }),
    );
  } else if (node) {
    const targets = draft.nodes.filter(n => n.id !== node.id && KINDS[n.kind].input);
    const outputs = KINDS[node.kind].outputs.map(port => {
      const to = draft.wires.find(w => w.from === node.id && w.port === port)?.to ?? '';
      const choices: [string, string][] = [['', 'not connected'], ...targets.map((n): [string, string] => [n.id, nodeName(draft, n.id)])];
      return dropdown(`out-${port}`, PORT_LABELS[port], choices, to, v => edit(() => (v ? connect(draft, node.id, port, v) : disconnect(draft, node.id, port))));
    });
    content.push(el('h3', {}, nodeName(draft, node.id)), el('p', { className: 'desc' }, DESCRIPTIONS[node.kind]), ...options(node, edit));
    if (outputs.length > 0) content.push(el('fieldset', { className: 'outputs' }, el('legend', {}, 'Outputs'), ...outputs));
    content.push(
      button(
        'delete',
        'Delete part',
        () => {
          if (!removeNode(draft, node.id)) return;
          editor.select(null);
          editor.changed();
        },
        KINDS[node.kind].fixed,
      ),
    );
  } else {
    content.push(el('p', { className: 'desc' }, "Pick a part to see its settings. Add parts on the left; drag from the dot on a part's right edge to another part to connect them."));
  }
  root.replaceChildren(...content);
  if (focused) root.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
}
