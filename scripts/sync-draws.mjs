import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../js/long-omission-core.js';
import { writeAcceptanceSnapshot } from './acceptance-snapshot-lib.mjs';

const Core = globalThis.LongOmissionCore;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const LOCAL_PATH = path.join(ROOT, 'data', 'draws.json');
const DEFAULT_SOURCE_URL = 'https://raw.githubusercontent.com/whitworthbassalips894-crypto/Number-selection-tool/main/data/draws.json';

async function loadIncoming() {
  const inputFile = process.argv[2];
  if (inputFile) {
    return JSON.parse(fs.readFileSync(path.resolve(inputFile), 'utf8'));
  }
  const sourceUrl = process.env.SOURCE_DRAWS_URL || DEFAULT_SOURCE_URL;
  const resp = await fetch(`${sourceUrl}?t=${Date.now()}`, { cache: 'no-store' });
  if (!resp.ok) {
    throw new Error(`Failed to fetch source draws (${resp.status} ${resp.statusText}) from ${sourceUrl}`);
  }
  return resp.json();
}

async function main() {
  const localPayload = JSON.parse(fs.readFileSync(LOCAL_PATH, 'utf8'));
  const incomingPayload = await loadIncoming();
  const result = Core.mergeDraws(localPayload, incomingPayload);

  if (result.conflicts.length > 0) {
    console.error(`[sync-draws] ERROR: Found ${result.conflicts.length} conflicting issue(s), refusing to overwrite:`);
    for (const c of result.conflicts) {
      console.error(`  - ${c.id}: local special=${c.localSpecial} vs incoming special=${c.incomingSpecial}`);
    }
  }

  if (result.skippedGaps.length > 0) {
    console.warn(`[sync-draws] WARN: Skipped ${result.skippedGaps.length} non-contiguous issue(s): ${result.skippedGaps.join(', ')}`);
  }

  if (result.changed) {
    fs.writeFileSync(LOCAL_PATH, JSON.stringify(result.payload, null, 2) + '\n', 'utf8');
    // Keep the golden acceptance snapshot in lock-step with the new data
    // so `npm test` stays green after an automated sync commit. The sync
    // workflow commits tests/acceptance-snapshot.json together with data.
    const snapshot = writeAcceptanceSnapshot(ROOT, result.payload);
    console.log(`[sync-draws] Refreshed tests/acceptance-snapshot.json (from ${snapshot.generatedFrom.latestId})`);
    console.log(`[sync-draws] Added ${result.added.length} new draw(s). Latest: ${result.payload.latestId} (${result.payload.latestDate}), total: ${result.payload.totalCount}`);
  } else {
    console.log(`[sync-draws] No new contiguous draws to add. Latest remains: ${result.payload.latestId} (${result.payload.latestDate})`);
  }

  // Write latestId for GitHub Actions output if running in CI
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `changed=${result.changed}\nlatest_id=${result.payload.latestId || ''}\nadded_count=${result.added.length}\nconflict_count=${result.conflicts.length}\n`
    );
  }

  if (result.conflicts.length > 0) {
    process.exitCode = 1;
  }
}

main().catch(err => {
  console.error('[sync-draws] Fatal error:', err.message);
  process.exit(1);
});
