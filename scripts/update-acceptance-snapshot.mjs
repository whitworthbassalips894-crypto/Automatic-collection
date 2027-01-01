// Regenerates tests/acceptance-snapshot.json from data/draws.json.
// Run manually with `npm run snapshot` after data changes; the sync
// script (scripts/sync-draws.mjs) also runs this automatically.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeAcceptanceSnapshot } from './acceptance-snapshot-lib.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'draws.json'), 'utf8'));
const snapshot = writeAcceptanceSnapshot(ROOT, raw);
console.log(
  `[update-acceptance-snapshot] Wrote tests/acceptance-snapshot.json ` +
  `(generated from ${snapshot.generatedFrom.latestId}, ${snapshot.generatedFrom.drawCount} draws)`
);
