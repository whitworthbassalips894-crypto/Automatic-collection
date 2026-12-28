import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import '../js/long-omission-core.js';
const Core = globalThis.LongOmissionCore;

const rawData = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'draws.json'), 'utf8'));
const draws = Core.normalizeDraws(rawData);

test('full historical data reaches 2026-361 with 1822 draws', () => {
  assert.equal(draws.length, 1822);
  const latest = draws[draws.length - 1];
  assert.equal(Core.getIssueId(latest), '2026-361');
  assert.equal(latest.date, '2026-12-27');
  assert.equal(Core.getSpecialNumber(latest), 30);
});

test('deriveZodiacMap dynamically derives 2026 Horse-year mapping', () => {
  const { yearZodiac, map } = Core.deriveZodiacMap(draws);
  assert.equal(yearZodiac, '马');
  assert.deepEqual(map['鼠'], [7, 19, 31, 43]);
  assert.deepEqual(map['马'], [1, 13, 25, 37, 49]);
});

test('acceptance: 尾数9 omission=76, last=2026-285 (19), prob≈0.028%, only <1% atomic group', () => {
  const { map } = Core.deriveZodiacMap(draws);
  const atomics = Core.buildAtomicGroups(map);
  const statsList = atomics.map(g => Core.computeGroupStats(draws, g));
  const rareAtomics = statsList.filter(s => s.isRare99);

  assert.equal(rareAtomics.length, 1);
  assert.equal(rareAtomics[0].name, '尾数9');
  assert.equal(rareAtomics[0].currentOmission, 76);
  assert.equal(rareAtomics[0].lastHit.issue, '2026-285');
  assert.equal(rareAtomics[0].lastHit.special, 19);
  assert.ok(rareAtomics[0].rareProb > 0.00025 && rareAtomics[0].rareProb < 0.00032);
});

test('acceptance: 尾数9 ∪ 生肖鼠 omission=28, prob≈0.68%', () => {
  const group = {
    id: 'tail9-rat',
    name: '尾数9 ∪ 生肖鼠',
    type: 'union',
    typeLabel: '并集',
    numbers: [7, 9, 19, 29, 31, 39, 43, 49]
  };
  const s = Core.computeGroupStats(draws, group);
  assert.equal(s.k, 8);
  assert.equal(s.currentOmission, 28);
  assert.equal(s.isRare99, true);
  assert.ok(s.rareProb > 0.006 && s.rareProb < 0.008);
});

test('acceptance: 3字头 ended 42-period gap at 2026-361 (30), current omission=0', () => {
  const head3 = {
    id: 'head-3',
    name: '3字头 (30-39)',
    type: 'head',
    typeLabel: '字头',
    numbers: [30, 31, 32, 33, 34, 35, 36, 37, 38, 39]
  };
  const s = Core.computeGroupStats(draws, head3);
  assert.equal(s.currentOmission, 0);
  assert.equal(s.lastHit.issue, '2026-361');
  assert.equal(s.lastHit.special, 30);
  assert.equal(s.lastCompletedGap.gapLength, 42);
  assert.equal(s.lastCompletedGap.startIssue, '2026-318');
  assert.equal(s.lastCompletedGap.startSpecial, 38);
});

test('acceptance: single number 29 omission=170, prob≈3.0%, not <1%', () => {
  const single29 = { id: 'single-29', name: '29号', type: 'single', typeLabel: '单号', numbers: [29] };
  const s = Core.computeGroupStats(draws, single29);
  assert.equal(s.currentOmission, 170);
  assert.equal(s.isRare99, false);
  assert.ok(s.rareProb > 0.029 && s.rareProb < 0.032);
});

test('acceptance: L=11 and L=10 exact lag flat-number match', () => {
  const lag11 = Core.computeLagFlatMatch(draws, 11);
  assert.equal(lag11.currentOmission, 28);
  assert.equal(lag11.lastHit.issue, '2026-333');
  assert.equal(lag11.lastHit.special, 43);
  assert.equal(lag11.lastHit.sourceIssue, '2026-322');

  const lag10 = Core.computeLagFlatMatch(draws, 10);
  assert.equal(lag10.currentOmission, 10);
  assert.equal(lag10.lastHit.issue, '2026-351');
  assert.equal(lag10.lastHit.special, 42);
});
