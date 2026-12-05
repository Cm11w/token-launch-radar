// Launch Radar (radar-10) — every value term fitted and tested held-out twice, token odds from
// the peers' record, blind-price check, costed FARM/WAIT/MARGINAL/SKIP verdicts. Token-radar-01.
//
// The program reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>), fits the
// valuation and odds models in lib/model.ts to the snapshot's own priced protocols, validates them
// held-out, writes the ranked board to /output/board.json and the dashboard dataset to
// /output/data.js, copies dashboard/ and screenshots/ to /output, and writes /output/dossier.json
// with the vendored make.fun library. The dashboard is static and offline: it renders window.RADAR
// from data.js and recomputes every implied value from the fitted coefficients it carries.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`launch radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);

// Integrity: no board protocol's name may appear in the entry source — the model must price
// every row from snapshot figures, never from a hardcoded name. Counted here, at build time,
// over the exact files that ship.
{
  const sourceFiles = ['lib/model.ts', 'main.ts', 'dashboard/app.js', 'dashboard/index.html', 'dashboard/app.css'];
  const source = sourceFiles.map((f) => readFileSync(join(here, f), 'utf8')).join('\n');
  const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let hits = 0;
  for (const row of board) {
    if (new RegExp(`(?<![A-Za-z0-9])${escapeRe(row.name)}(?![A-Za-z0-9])`, 'i').test(source)) hits++;
  }
  radar.integrity.push({
    label: 'no board name hardcoded',
    pass: hits === 0,
    detail: `${hits} of ${board.length} board names appear in the entry source (lib/model.ts, main.ts, dashboard/)`,
  });
}
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`launch radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`launch radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 4, the board, a detail view, the FARM-filtered board and the method view (1-board.png, 2-detail.png, 3-farmbook.png, 4-method.png)\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`launch radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

const c = radar.counts;
const v = radar.valuation;
const o = radar.odds_model;
process.stdout.write(
  `launch radar: ${c.scanned} protocols scanned, board ${c.board} rows (watchlist ${c.tiers.watchlist}, off-list ${c.tiers.off_list}, early ${c.tiers.early}), priced ${c.priced}, set aside ${c.aside}; ledger sums ${c.board + c.priced + c.aside}\n` +
    `launch radar: value model ${radar.model_version} on ${c.train_n} dated priced peers: miss x${v.loo.miss_x.toFixed(2)} leave-one-out, x${v.wf.miss_x.toFixed(2)} walk-forward (flat x${v.flat.loo_miss.toFixed(2)}/x${v.flat.wf_miss.toFixed(2)}); range coverage P25-P75 ${v.coverage.loo.inside2575_pct}%/${v.coverage.wf.inside2575_pct}%, P10-P90 ${v.coverage.loo.inside1090_pct}%/${v.coverage.wf.inside1090_pct}%; terms kept: ${v.ablation.filter((a) => a.kept && a.term !== 'flat').map((a) => a.term).join(', ') || 'none'}; noise control ${v.noise.pass ? 'PASS' : 'FAIL'}\n` +
    `launch radar: token odds Brier ${o.tenfold.brier.toFixed(3)} ten-fold, ${o.wf.brier.toFixed(3)} walk-forward (base ${o.tenfold.base_brier.toFixed(3)}/${o.wf.base_brier.toFixed(3)}); verdicts FARM ${c.verdicts.farm} WAIT ${c.verdicts.wait} MARGINAL ${c.verdicts.marginal} SKIP ${c.verdicts.skip}; farm book net $${radar.farm_book.totals.net_usd.toFixed(2)} on $${radar.farm_book.totals.allocated_usd} allocated; seal ${radar.seal}\n` +
    `launch radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')}, ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
