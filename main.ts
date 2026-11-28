// Hand-in for The Rising Quarry (make-minecraft-01).
//
// The whole game is static files under game/: index.html opens it offline in
// desktop Chrome, loading its own modules and the vendored three.js build. This
// program places the playable folder and the screenshots in the output directory
// and writes dossier.json through the kit's buildDossier, so the summary the
// judge reads is exactly what the scorer would rebuild from these files.
//
//   play locally:  node serve.ts          -> http://localhost:8080
//   build entry:   MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const target = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(target, { recursive: true });

// The game and its screenshots, copied as they are: nothing is generated into
// the entry except the dossier.
cpSync(join(here, 'game'), join(target, 'game'), { recursive: true });
mkdirSync(join(target, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(target, 'screenshots'), { recursive: true });
}

// The scorer's limits, passed in so this build fails exactly where the gate
// would: 160 KiB of dossier text, four screenshots of 256 KiB, a game folder
// of 993 entries and 48 MiB, and no path over 1000 bytes.
const dossier = buildDossier(target, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

writeFileSync(join(target, 'dossier.json'), dossier);
console.log(`dossier: ${join(target, 'dossier.json')} (${dossier.length} bytes)`);
