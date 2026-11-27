// Ember Drop — the entrypoint make.fun runs (Node 22, standard library only).
// It hands the game in: copy game/ and screenshots/ from this repository
// into the output directory and write the dossier the judge reads, using the
// vendored make.fun library. Outside the grader, MAKEFUN_OUTPUT_DIR stands
// in for /output, so locally: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// The scorer's own caps (from the bounty's gate): only text_max_bytes shapes
// the dossier's bytes; the others refuse an entry the scorer would refuse.
const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function fail(message) {
  console.error(`main.ts: ${message}`);
  process.exit(1);
}

function copyTree(source, target) {
  if (!existsSync(source)) fail(`missing ${source} — nothing to hand in`);
  mkdirSync(target, { recursive: true });
  cpSync(source, target, { recursive: true });
  return readdirSync(source).length;
}

function main() {
  const repo = fileURLToPath(new URL('.', import.meta.url));
  const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const gameDir = join(repo, 'game');
  const shotsDir = join(repo, 'screenshots');

  if (!existsSync(join(gameDir, 'index.html'))) {
    fail('game/index.html is missing — the game cannot be played');
  }
  const shotFiles = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((name) => !name.startsWith('.'))
    : [];
  if (shotFiles.length < 3 || shotFiles.length > 4) {
    fail(`screenshots/ must hold 3 or 4 images, found ${shotFiles.length}`);
  }

  mkdirSync(out, { recursive: true });
  copyTree(gameDir, join(out, 'game'));
  copyTree(shotsDir, join(out, 'screenshots'));

  const dossier = buildDossier(out, DOSSIER_CAPS);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`main.ts: handed in game/ + ${shotFiles.length} screenshots to ${out}`);
  console.log(`main.ts: dossier.json is ${dossier.length} bytes`);
}

main();
