import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const entryDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(outputDir, { recursive: true });
cpSync(join(entryDir, 'game'), join(outputDir, 'game'), { recursive: true });

const sourceScreenshots = join(entryDir, 'screenshots');
const outputScreenshots = join(outputDir, 'screenshots');
mkdirSync(outputScreenshots, { recursive: true });
if (existsSync(sourceScreenshots)) {
  cpSync(sourceScreenshots, outputScreenshots, { recursive: true });
}

import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(outputDir, caps);
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
} catch (error) {
  if (!(error instanceof DossierError)) {
    throw error;
  }
  console.error(error.message);
  process.exitCode = 1;
}
