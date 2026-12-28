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

test('mergeDraws: appends contiguous new draws, dedups, rejects gaps & conflicts, sorts properly', () => {
  const local = {
    totalCount: 2,
    latestId: '2026-361',
    latestDate: '2026-12-27',
    draws: [
      { id: '2026-361', date: '2026-12-27', numbers: [5, 31, 24, 6, 17, 12], special: 30 },
      { id: '2026-360', date: '2026-12-26', numbers: [7, 13, 27, 14, 18, 11], special: 17 },
      // duplicate local entry
      { id: '2026-360', date: '2026-12-26', numbers: [7, 13, 27, 14, 18, 11], special: 17 }
    ]
  };

  const incoming = {
    draws: [
      // out-of-order contiguous new draws
      { id: '2026-363', date: '2026-12-29', numbers: [1, 2, 3, 4, 5, 6], special: 19 },
      { id: '2026-362', date: '2026-12-28', numbers: [8, 9, 10, 11, 12, 13], special: 22 },
      // duplicate incoming
      { id: '2026-362', date: '2026-12-28', numbers: [8, 9, 10, 11, 12, 13], special: 22 },
      // gap after 363 (missing 364)
      { id: '2026-365', date: '2026-12-31', numbers: [1, 2, 3, 4, 5, 7], special: 40 },
      // conflict on existing 2026-361 (must NOT overwrite)
      { id: '2026-361', date: '2026-12-27', numbers: [5, 31, 24, 6, 17, 12], special: 9 }
    ]
  };

  const res = Core.mergeDraws(local, incoming);
  assert.equal(res.changed, true);
  assert.equal(res.added.length, 2);
  assert.deepEqual(res.added.map(d => d.id), ['2026-362', '2026-363']);
  assert.equal(res.skippedGaps.length, 1);
  assert.deepEqual(res.skippedGaps, ['2026-365']);
  assert.equal(res.conflicts.length, 1);
  assert.equal(res.conflicts[0].id, '2026-361');
  assert.equal(res.conflicts[0].localSpecial, 30);
  assert.equal(res.conflicts[0].incomingSpecial, 9);
  assert.ok(res.duplicatesRemoved >= 2);

  // Verify newest-first ordering and metadata
  assert.equal(res.payload.totalCount, 4);
  assert.equal(res.payload.latestId, '2026-363');
  assert.equal(res.payload.latestDate, '2026-12-29');
  assert.deepEqual(res.payload.draws.map(d => d.id), ['2026-363', '2026-362', '2026-361', '2026-360']);
  // Existing 2026-361 was NOT overwritten
  const kept361 = res.payload.draws.find(d => d.id === '2026-361');
  assert.equal(kept361.special, 30);
});

test('assessObservability: classifies meaningful, descriptive-only, and selection-effect properly', () => {
  // 1) 尾数9 ongoing 76-period rare gap -> meaningful
  const tail9 = { id: 'tail-9', name: '尾数9', type: 'tail', numbers: [9, 19, 29, 39, 49] };
  const sTail9 = Core.computeGroupStats(draws, tail9);
  const obsTail9 = Core.assessObservability(tail9, sTail9);
  assert.equal(obsTail9.level, 'meaningful');

  // 2) 3字头 just ended 42-period rare gap (current omission = 0) -> STILL meaningful
  const head3 = { id: 'head-3', name: '3字头 (30-39)', type: 'head', numbers: [30, 31, 32, 33, 34, 35, 36, 37, 38, 39] };
  const sHead3 = Core.computeGroupStats(draws, head3);
  assert.equal(sHead3.currentOmission, 0);
  const obsHead3 = Core.assessObservability(head3, sHead3);
  assert.equal(obsHead3.level, 'meaningful');
  assert.ok(obsHead3.reason.includes('42'));

  // 3) 动态Top7 -> selection-effect
  const dyn7 = Core.buildDynamicTopOmittedGroup(draws, 7);
  const sDyn7 = Core.computeGroupStats(draws, dyn7);
  const obsDyn7 = Core.assessObservability(dyn7, sDyn7);
  assert.equal(obsDyn7.level, 'selection-effect');

  // 4) Pairwise union -> selection-effect
  const unionGroup = { id: 'union-t9-r', name: '尾数9 ∪ 生肖鼠', type: 'union', numbers: [7, 9, 19, 29, 31, 39, 43, 49] };
  const sUnion = Core.computeGroupStats(draws, unionGroup);
  const obsUnion = Core.assessObservability(unionGroup, sUnion);
  assert.equal(obsUnion.level, 'selection-effect');

  // 5) L=11 preset lag -> meaningful with non-predictive note
  const lag11 = Core.computeLagFlatMatch(draws, 11);
  const obsLag11 = Core.assessObservability({ type: 'lag', lag: 11 }, lag11);
  assert.equal(obsLag11.level, 'meaningful');
  assert.ok(obsLag11.reason.includes('不预测'));
});

test('computeDynamicSeriesStats matches Top7 and Top5 acceptance values', () => {
  const s7 = Core.computeDynamicSeriesStats(draws, 7);
  assert.equal(s7.count, 1538);
  assert.equal(s7.current, 87);
  assert.equal(s7.median, 95);
  assert.equal(s7.min, 72);
  assert.equal(s7.max, 134);
  assert.equal(s7.percentile, 25);

  const g7 = Core.buildDynamicTopOmittedGroup(draws, 7);
  const stats7 = Core.computeGroupStats(draws, g7);
  assert.equal(stats7.currentOmission, s7.current);

  const s5 = Core.computeDynamicSeriesStats(draws, 5);
  assert.equal(s5.current, 96);
  assert.equal(s5.median, 110);
  assert.equal(s5.min, 81);
  assert.equal(s5.max, 163);

  const g5 = Core.buildDynamicTopOmittedGroup(draws, 5);
  const stats5 = Core.computeGroupStats(draws, g5);
  assert.equal(stats5.currentOmission, s5.current);
});
