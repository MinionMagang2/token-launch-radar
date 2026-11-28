// Token Launch Radar, model radar-2 (Node 22, standard library only).
//
// Reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>),
// scores every pre-token protocol with the model in lib/model.ts, writes the
// ranked board to /output/board.json, and copies this repository's dashboard/
// and screenshots/ to /output. Last, it writes /output/dossier.json, the
// summary the judge reads, with the vendored make.fun library.
//
// The dashboard is a static page, no framework and no network: dashboard/
// index.html, app.css and app.js read /output/data.js, which this program
// writes from the same board. The board covers the whole watchlist plus every
// rankable pre-token protocol below the watchlist floor, states its model, and
// gives every protocol a seven-step farm plan with costs and times.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
// Run it twice: both runs must write byte-identical files.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

/** Where this program's own files live: the repository root, beside main.ts. */
const repo = fileURLToPath(new URL('.', import.meta.url));

/** Where the snapshot lives: /input in the grader, or --input <file|dir> outside it. */
function snapshotPath(args: string[]): string {
  const at = args.indexOf('--input');
  if (at >= 0 && at + 1 < args.length) {
    const p = args[at + 1]!;
    return existsSync(p) && statSync(p).isDirectory() ? join(p, 'snapshot.json') : p;
  }
  return '/input/snapshot.json';
}

/** Where this program writes: /output in the grader, or MAKEFUN_OUTPUT_DIR outside it. */
function outDir(): string {
  const dir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  if (dir === '') throw new Error('MAKEFUN_OUTPUT_DIR is empty');
  return dir;
}

/** Copy one directory of files, sorted, so the copy is the same on every run. */
function copyDir(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  const names = readdirSync(from).sort();
  for (const name of names) {
    const src = join(from, name);
    if (!statSync(src).isFile()) continue;
    copyFileSync(src, join(to, name));
  }
}

/** Copy the dashboard's three kinds of file: the page, the data, the images. */
function main(): void {
  const snap = parseSnapshot(readFileSync(snapshotPath(process.argv.slice(2)), 'utf8'));
  const out = outDir();
  mkdirSync(out, { recursive: true });
  const { board, radar } = buildRadar(snap);
  const issue = boardIssue(board, snap);
  if (issue !== null) throw new Error(`board is not one the gate will take: ${issue}`);
  writeFileSync(join(out, 'board.json'), `${JSON.stringify(board, null, 2)}\n`, 'utf8');
  writeFileSync(join(out, 'data.js'), dataScript(radar), 'utf8');
  copyDir(join(repo, 'dashboard'), join(out, 'dashboard'));
  copyDir(join(repo, 'screenshots'), join(out, 'screenshots'));
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: 65_536 }), 'utf8');
  console.log(`board.json: ${board.length} rows (${radar.watchlist_size} watchlist, ${radar.early_size} early)`);
  console.log(`live: ${radar.live_size} live-token protocols`);
  console.log(`top implied value: $${board[0]!.implied_value_usd.toLocaleString('en-US')} (${board[0]!.name})`);
  console.log(`dossier.json written`);
}

main();
