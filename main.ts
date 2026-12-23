// BotArena hand-in program (Node 22, standard library only).
//
// The app itself lives in game/ next to this file: plain static files a desktop
// browser opens offline (game/index.html plus its ES modules, no library, no
// network request). It is a replayable sealed-bid duel arena for autonomous
// bots: a live duel screen, a seed replay with the duel-log hash, a round-robin
// leaderboard, a bot version comparison, and a developer page with the bot
// interface and duel-log JSON export/import, all driven by the deterministic
// engine in game/engine.js.
//
// This program packages the entry for the grader: it copies game/ and
// screenshots/ into the output directory (/output in the grader's container,
// or $MAKEFUN_OUTPUT_DIR for a local run) and writes dossier.json there using
// the vendored make.fun library in vendor/.
//
// Local check:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it locally with `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps. text_max_bytes shapes how much of each text file the
// dossier carries; the rest mirror the limits the scorer enforces, so a local
// run refuses exactly what the grader would refuse (over 4 screenshots or one
// over 256 KiB; over 993 entries in game/, over 48 MiB of game files, or a
// game/ path over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Every plain file under `dir`, as paths relative to it, sorted. */
function listFiles(dir: string, prefix = ''): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) found.push(...listFiles(join(dir, entry.name), rel));
    else if (entry.isFile()) found.push(rel);
  }
  return found.sort();
}

/**
 * Plain-language reasons buildDossier would refuse this entry, gathered in one
 * pass. buildDossier itself stops at the first problem, and the grader keeps
 * its output, so the local run is where the full list has to surface.
 */
function explainRefusals(root: string): string[] {
  const problems: string[] = [];
  const gameDir = join(root, 'game');
  const shotsDir = join(root, 'screenshots');

  if (!existsSync(join(gameDir, 'index.html'))) {
    problems.push('game/index.html is missing (the page a browser opens, at the root of game/)');
  }
  if (existsSync(gameDir)) {
    const files = listFiles(gameDir);
    if (files.length > caps.game_max_files) {
      problems.push(`game/ holds ${files.length} files (max ${caps.game_max_files})`);
    }
    let totalBytes = 0;
    for (const rel of files) {
      totalBytes += statSync(join(gameDir, rel)).size;
      if (Buffer.byteLength(rel) > caps.game_path_max_bytes) {
        problems.push(`game/${rel} has a path over ${caps.game_path_max_bytes} bytes`);
      }
    }
    if (totalBytes > caps.game_max_bytes) {
      problems.push(`game/ files total ${totalBytes} bytes (max ${caps.game_max_bytes})`);
    }
  }

  if (!existsSync(shotsDir)) {
    problems.push('screenshots/ is missing (it holds the PNG/JPEG screenshots, first by name is the cover)');
  } else {
    const shots = readdirSync(shotsDir).filter((name) => !name.startsWith('.')).sort();
    if (shots.length === 0) problems.push('screenshots/ holds no image');
    if (shots.length > caps.screenshots.max) {
      problems.push(`screenshots/ holds ${shots.length} files (max ${caps.screenshots.max}): ${shots.join(', ')}`);
    }
    for (const name of shots) {
      const bytes = statSync(join(shotsDir, name)).size;
      if (bytes > caps.screenshots.max_bytes) {
        problems.push(`screenshots/${name} is ${bytes} bytes (max ${caps.screenshots.max_bytes})`);
      }
    }
  }
  return problems;
}

function copyTree(name: string): void {
  const from = join(repoDir, name);
  if (existsSync(from)) cpSync(from, join(outDir, name), { recursive: true });
}

mkdirSync(outDir, { recursive: true });
copyTree('game');
copyTree('screenshots');

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  const shotCount = existsSync(join(outDir, 'screenshots'))
    ? readdirSync(join(outDir, 'screenshots')).filter((name) => !name.startsWith('.')).length
    : 0;
  console.log(`BotArena packaged: game/, ${shotCount} screenshot(s) and dossier.json written to ${outDir}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const problems = explainRefusals(outDir);
  console.error('main.ts: no dossier.json written; the entry would be refused for:');
  for (const problem of problems) console.error(`  ${problem}`);
  console.error(`(buildDossier stopped at the first problem it met: ${err.message})`);
  process.exitCode = 1;
}
