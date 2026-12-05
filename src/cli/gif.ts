/**
 * Render the scenario GIFs in docs/gif/ with the animated-flow-gif renderer. Needs Chrome and
 * network (the board's fonts come from Google Fonts), so it is not part of CI.
 *
 *   bun run gif                          all of them
 *   bun run gif three-knobs-shift-2      only these stems
 */
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ScenarioName } from '../sim/scenario';

const root = join(import.meta.dir, '../..');

/** Shifts are 0-based here; the file stems count from 1. */
const GIFS: readonly { scenario: ScenarioName; shift: number }[] = [
  { scenario: 'three-knobs', shift: 0 },
  { scenario: 'three-knobs', shift: 1 },
  { scenario: 'three-knobs', shift: 2 },
  { scenario: 'three-knobs', shift: 3 },
  { scenario: 'red-main', shift: 2 },
];
const stemOf = (g: (typeof GIFS)[number]): string => `${g.scenario}-shift-${g.shift + 1}`;

const wanted = process.argv.slice(2);
const valid = GIFS.map(stemOf);
const unknown = wanted.filter(w => !valid.includes(w));
if (unknown.length) {
  console.error(`unknown gif ${unknown.join(', ')}; one of ${valid.join(', ')}`);
  process.exit(2);
}
const todo = GIFS.filter(g => !wanted.length || wanted.includes(stemOf(g)));

const renderer = process.env.FLOW_GIF_RENDERER ?? join(homedir(), '.agents/skills/animated-flow-gif/scripts/render_gif.mjs');
if (!existsSync(renderer)) {
  console.error(`renderer not found at ${renderer}; set FLOW_GIF_RENDERER (https://github.com/jamescarr/animated-flow-gif)`);
  process.exit(2);
}

const page = (stem: string, g: (typeof GIFS)[number]): string => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Dark Factory: ${stem}</title>
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Share+Tech+Mono&display=swap" rel="stylesheet">
<style>html,body{margin:0;background:#0e0e18}canvas{display:block}</style></head>
<body><canvas id="stage"></canvas>
<script>window.DARK_FACTORY_GIF = ${JSON.stringify({ scenario: g.scenario, shift: g.shift })};</script>
<script src="scene.js"></script></body></html>
`;

async function run(cmd: string[]): Promise<number> {
  const proc = Bun.spawn(cmd, { cwd: root, stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' });
  return proc.exited;
}

await mkdir(join(root, 'docs/gif'), { recursive: true });
const tmp = await mkdtemp(join(tmpdir(), 'dark-factory-gif-'));
let code = 0;
try {
  code = await run(['bun', 'build', 'src/gif/scene.ts', '--format=iife', '--target=browser', '--outfile', join(tmp, 'scene.js')]);
  for (const g of code === 0 ? todo : []) {
    const stem = stemOf(g);
    await writeFile(join(tmp, `${stem}.html`), page(stem, g));
    code = await run(['node', renderer, join(tmp, `${stem}.html`), join(root, 'docs/gif', `${stem}.gif`)]);
    if (code !== 0) break;
  }
} finally {
  await rm(tmp, { recursive: true, force: true });
}
process.exit(code === 0 ? 0 : 1);
