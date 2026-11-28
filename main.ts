// Hand-in for The Rising Quarry (make-minecraft-01).
//
// The game is plain static files under game/ and nothing more: game/index.html
// opens straight in desktop Chrome, loads its own ES modules and the vendored
// three.js build from game/vendor/, and makes no network request of any kind.
// This program copies game/ and screenshots/ into the output directory and
// writes dossier.json with the kit's own buildDossier, so the summary the judge
// reads is byte-for-byte the one the scorer rebuilds.
//
// Play it locally with `node serve.ts`, then http://localhost:8080
// Build the entry with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
// (outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output).

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });
cpSync(join(root, 'game'), join(outputDir, 'game'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(root, 'screenshots'))) {
  cpSync(join(root, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

// The scorer's caps, so this program refuses exactly what the gate would: a
// dossier text of at most 160 KiB, three or four screenshots of at most 256 KiB
// each, and game/ within 993 entries, 48 MiB and 1000-byte paths.
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`wrote ${join(outputDir, 'dossier.json')} (${dossier.length} bytes)`);
