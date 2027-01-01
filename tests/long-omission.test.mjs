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

test('full historical data reaches 2026-365 with 1826 draws', () => {
  assert.equal(draws.length, 1826);
  const latest = draws[draws.length - 1];
  assert.equal(Core.getIssueId(latest), '2026-365');
  assert.equal(latest.date, '2026-12-31');
  assert.equal(Core.getSpecialNumber(latest), 41);
});

test('deriveZodiacMap dynamically derives 2026 Horse-year mapping', () => {
  const { yearZodiac, map } = Core.deriveZodiacMap(draws);
  assert.equal(yearZodiac, '马');
  assert.deepEqual(map['鼠'], [7, 19, 31, 43]);
  assert.deepEqual(map['马'], [1, 13, 25, 37, 49]);
});

test('acceptance: 尾数9 76-period gap ended at 2026-362 (49); no atomic group currently <1%', () => {
  const { map } = Core.deriveZodiacMap(draws);
  const atomics = Core.buildAtomicGroups(map);
  const statsList = atomics.map(g => Core.computeGroupStats(draws, g));
  const rareAtomics = statsList.filter(s => s.isRare99);
  assert.equal(rareAtomics.length, 0);

  const tail9 = statsList.find(s => s.id === 'tail-9');
  assert.equal(tail9.currentOmission, 3);
  assert.equal(tail9.lastHit.issue, '2026-362');
  assert.equal(tail9.lastHit.special, 49);
  assert.equal(tail9.isRare99, false);
  // The completed 76-period gap is preserved as lastCompletedGap
  assert.equal(tail9.lastCompletedGap.gapLength, 76);
  assert.equal(tail9.lastCompletedGap.startIssue, '2026-285');
  assert.equal(tail9.lastCompletedGap.endIssue, '2026-362');
  const completedProb = Math.pow(1 - 5 / 49, 76);
  assert.ok(completedProb > 0.00025 && completedProb < 0.00032);
});

test('acceptance: 尾数9 ∪ 生肖鼠 omission=2, last hit 2026-363 special 7 (鼠)', () => {
  const group = {
    id: 'tail9-rat',
    name: '尾数9 ∪ 生肖鼠',
    type: 'union',
    typeLabel: '并集',
    numbers: [7, 9, 19, 29, 31, 39, 43, 49]
  };
  const s = Core.computeGroupStats(draws, group);
  assert.equal(s.k, 8);
  assert.equal(s.currentOmission, 2);
  assert.equal(s.lastHit.issue, '2026-363');
  assert.equal(s.lastHit.special, 7);
  assert.equal(s.isRare99, false);
});

test('acceptance: 3字头 ended 42-period gap at 2026-361 (30), current omission=4', () => {
  const head3 = {
    id: 'head-3',
    name: '3字头 (30-39)',
    type: 'head',
    typeLabel: '字头',
    numbers: [30, 31, 32, 33, 34, 35, 36, 37, 38, 39]
  };
  const s = Core.computeGroupStats(draws, head3);
  assert.equal(s.currentOmission, 4);
  assert.equal(s.lastHit.issue, '2026-361');
  assert.equal(s.lastHit.special, 30);
  assert.equal(s.lastCompletedGap.gapLength, 42);
  assert.equal(s.lastCompletedGap.startIssue, '2026-318');
  assert.equal(s.lastCompletedGap.startSpecial, 38);
});

test('acceptance: single number 29 omission=174, prob≈2.8%, not <1%', () => {
  const single29 = { id: 'single-29', name: '29号', type: 'single', typeLabel: '单号', numbers: [29] };
  const s = Core.computeGroupStats(draws, single29);
  assert.equal(s.currentOmission, 174);
  assert.equal(s.isRare99, false);
  assert.ok(s.rareProb > 0.027 && s.rareProb < 0.0285);
});

test('acceptance: L=11 and L=10 exact lag flat-number match', () => {
  const lag11 = Core.computeLagFlatMatch(draws, 11);
  assert.equal(lag11.currentOmission, 0);
  assert.equal(lag11.lastHit.issue, '2026-365');
  assert.equal(lag11.lastHit.special, 41);
  assert.equal(lag11.lastHit.sourceIssue, '2026-354');

  const lag10 = Core.computeLagFlatMatch(draws, 10);
  assert.equal(lag10.currentOmission, 14);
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
  // 1) 尾数9 completed 76-period rare gap (ended 2026-362) -> STILL meaningful
  const tail9 = { id: 'tail-9', name: '尾数9', type: 'tail', numbers: [9, 19, 29, 39, 49] };
  const sTail9 = Core.computeGroupStats(draws, tail9);
  const obsTail9 = Core.assessObservability(tail9, sTail9);
  assert.equal(obsTail9.level, 'meaningful');

  // 2) 3字头 just ended 42-period rare gap (current omission = 4) -> STILL meaningful
  const head3 = { id: 'head-3', name: '3字头 (30-39)', type: 'head', numbers: [30, 31, 32, 33, 34, 35, 36, 37, 38, 39] };
  const sHead3 = Core.computeGroupStats(draws, head3);
  assert.equal(sHead3.currentOmission, 4);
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

test('binomialUpperTail sanity checks', () => {
  assert.equal(Core.binomialUpperTail(100, 0, 0.2), 1);
  assert.ok(Math.abs(Core.binomialUpperTail(10, 10, 0.5) - 0.0009765625) < 1e-12);
  assert.ok(Core.binomialUpperTail(100, 30, 9 / 49) > 0.003 && Core.binomialUpperTail(100, 30, 9 / 49) < 0.0035);
  // monotonic: more observed hits -> smaller upper-tail p
  assert.ok(Core.binomialUpperTail(100, 25, 0.2) > Core.binomialUpperTail(100, 30, 0.2));
});

test('computeHotStats acceptance: W=100 only 尾数3∪生肖蛇 is hot; W=30/50 none; W=200 小 is hot', () => {
  const { map } = Core.deriveZodiacMap(draws);
  const singles = Core.buildSingleNumberGroups();
  const atomics = Core.buildAtomicGroups(map);
  const pairwiseBase = atomics.filter(g => g.type === 'head' || g.type === 'tail' || g.type === 'zodiac');
  const pairwise = Core.buildPairwiseGroups(pairwiseBase, { minIntersection: 2, maxUnion: 30 });
  const searched = [...singles, ...atomics, ...pairwise];
  assert.equal(searched.length, 434); // 49 + 34 + 351 (default scope, before dynamic/custom)

  for (const W of [30, 50]) {
    const hot = searched.map(g => Core.computeHotStats(draws, g, W)).filter(h => h.isHot);
    assert.equal(hot.length, 0, `expected no hot groups at W=${W}`);
  }

  const hot100 = searched
    .map(g => ({ g, h: Core.computeHotStats(draws, g, 100) }))
    .filter(x => x.h.isHot);
  assert.equal(hot100.length, 1);
  assert.ok(hot100[0].g.name.includes('尾数3') && hot100[0].g.name.includes('蛇'));
  assert.equal(hot100[0].g.numbers.length, 9);
  assert.equal(hot100[0].h.hits, 30);
  assert.ok(Math.abs(hot100[0].h.expected - 18.367346938775512) < 1e-9);
  assert.ok(hot100[0].h.ratio > 1.63 && hot100[0].h.ratio < 1.64);
  assert.ok(hot100[0].h.pValue > 0.003 && hot100[0].h.pValue < 0.0035);

  const small = atomics.find(g => g.type === 'size' && g.name.startsWith('小'));
  const hSmall200 = Core.computeHotStats(draws, small, 200);
  assert.equal(hSmall200.hits, 118);
  assert.ok(Math.abs(hSmall200.expected - 97.959183673469388) < 1e-9);
  assert.equal(hSmall200.isHot, true);
  assert.ok(hSmall200.pValue > 0.0027 && hSmall200.pValue < 0.0029);

  const hot200 = searched.map(g => Core.computeHotStats(draws, g, 200)).filter(h => h.isHot);
  assert.equal(hot200.length, 1);
});

test('assessHotness: predefined hot is 过热异常 without prediction; union hot stays selection-effect; cold tail9 not hot', () => {
  const { map } = Core.deriveZodiacMap(draws);
  const small = Core.buildAtomicGroups(map).find(g => g.type === 'size' && g.name.startsWith('小'));
  const obsSmall = Core.assessHotness(small, Core.computeHotStats(draws, small, 200));
  assert.equal(obsSmall.level, 'hot');
  assert.equal(obsSmall.badge, '过热异常');
  assert.ok(obsSmall.reason.includes('不预测'));

  const atomics = Core.buildAtomicGroups(map);
  const pairwiseBase = atomics.filter(g => g.type === 'head' || g.type === 'tail' || g.type === 'zodiac');
  const tail3snake = Core.buildPairwiseGroups(pairwiseBase, { minIntersection: 2, maxUnion: 30 })
    .find(g => g.name.includes('尾数3') && g.name.includes('蛇'));
  const obsUnion = Core.assessHotness(tail3snake, Core.computeHotStats(draws, tail3snake, 100));
  assert.equal(obsUnion.level, 'selection-effect');

  const tail9 = atomics.find(g => g.id === 'tail-9');
  const h9 = Core.computeHotStats(draws, tail9, 100);
  assert.equal(h9.hits, 3);
  assert.equal(h9.isHot, false);
  assert.equal(h9.isWarm, false);
  const obs9 = Core.assessHotness(tail9, h9);
  assert.equal(obs9.level, 'descriptive-only');
  // Hot detection must not alter the per-draw hit probability
  const s9 = Core.computeGroupStats(draws, tail9);
  assert.equal(s9.hitProb, 5 / 49);
});

test('computeDynamicSeriesStats matches Top7 and Top5 acceptance values', () => {
  const s7 = Core.computeDynamicSeriesStats(draws, 7);
  assert.equal(s7.count, 1542);
  assert.equal(s7.current, 84);
  assert.equal(s7.median, 95);
  assert.equal(s7.min, 72);
  assert.equal(s7.max, 134);
  assert.equal(s7.percentile, 17);

  const g7 = Core.buildDynamicTopOmittedGroup(draws, 7);
  const stats7 = Core.computeGroupStats(draws, g7);
  assert.equal(stats7.currentOmission, s7.current);

  const s5 = Core.computeDynamicSeriesStats(draws, 5);
  assert.equal(s5.current, 94);
  assert.equal(s5.median, 110);
  assert.equal(s5.min, 81);
  assert.equal(s5.max, 163);

  const g5 = Core.buildDynamicTopOmittedGroup(draws, 5);
  const stats5 = Core.computeGroupStats(draws, g5);
  assert.equal(stats5.currentOmission, s5.current);
});

test('bonferroniAdjustedP clamps to [0,1] and scales by number of tests', () => {
  assert.equal(Core.bonferroniAdjustedP(0.003, 434), 1); // 1.302 -> clamped
  assert.ok(Math.abs(Core.bonferroniAdjustedP(0.0001, 434) - 0.0434) < 1e-12);
  assert.equal(Core.bonferroniAdjustedP(0.5, 1), 0.5);
  assert.equal(Core.bonferroniAdjustedP('bad', 100), 1);
  assert.equal(Core.bonferroniAdjustedP(0.01, 0), 0.01);
});

test('buildResultsCsv: header, escaping, hot fields and Bonferroni column', () => {
  const csv = Core.buildResultsCsv([{
    name: 'a,b"c',
    typeLabel: '并集',
    numbers: [9, 19],
    k: 2,
    currentOmission: 10,
    rareProb: 0.1234567,
    hitProb: 2 / 49,
    isRare99: false,
    lastHit: { issue: '2026-100', date: '2026-01-01', special: 9 },
    hot: { window: 100, hits: 30, expected: 18.37, ratio: 1.6333, pValue: 0.00324, isHot: true },
    obs: { level: 'selection-effect' }
  }], 434);
  const lines = csv.split('\r\n');
  assert.ok(lines[0].startsWith('组合,类型,号码,码数k,当前遗漏'));
  assert.ok(lines[0].includes('校正后p值(Bonferroni)'));
  assert.equal(lines.length, 3); // header + row + trailing empty after final CRLF
  assert.ok(lines[1].includes('"a,b""c"')); // comma + quote escaping
  assert.ok(lines[1].includes('09 19'));
  assert.ok(lines[1].includes('2026-100'));
  assert.ok(lines[1].includes('1.000000')); // 0.00324 * 434 -> clamped to 1
  assert.ok(lines[1].includes('selection-effect'));
  // empty input still yields a header-only document
  assert.equal(Core.buildResultsCsv([]).split('\r\n').length, 2);
  assert.equal(Core.escapeCsvCell('plain'), 'plain');
  assert.equal(Core.escapeCsvCell(null), '');
});

test('view state encode/decode round-trips and sanitizes bad input', () => {
  const view = {
    types: ['tail', 'zodiac'],
    anomaly: 'hot',
    sort: 'hotP',
    q: '尾数',
    kmin: 3,
    kmax: 10,
    hotWindow: 200,
    dynamicN: 9,
    extended: true,
    favoritesOnly: true,
    tab: 'lag',
    lag: 3
  };
  const encoded = Core.encodeViewState(view);
  assert.deepEqual(Core.decodeViewState('#' + encoded), view);
  assert.deepEqual(Core.decodeViewState(encoded), view);

  // defaults encode to empty string and back
  assert.equal(Core.encodeViewState(Core.defaultViewState()), '');
  assert.deepEqual(Core.decodeViewState(''), Core.defaultViewState());
  assert.deepEqual(Core.decodeViewState('#'), Core.defaultViewState());

  // empty type selection survives the round trip
  const emptyTypes = Object.assign(Core.defaultViewState(), { types: [] });
  assert.deepEqual(Core.decodeViewState(Core.encodeViewState(emptyTypes)).types, []);

  // hand-edited / stale values are sanitized, never trusted
  const dirty = Core.decodeViewState('types=tail,bogus,tail&hot=999&tab=lag&lag=9&dyn=99&sort=nope&kmin=0&anomaly=nope');
  assert.deepEqual(dirty.types, ['tail']);
  assert.equal(dirty.hotWindow, 100);
  assert.equal(dirty.tab, 'lag');
  assert.equal(dirty.lag, 5);
  assert.equal(dirty.dynamicN, 15);
  assert.equal(dirty.sort, 'rareProb');
  assert.equal(dirty.kmin, 1);
  assert.equal(dirty.anomaly, 'all');
});

test('favorites helpers normalize safely and toggle immutably', () => {
  assert.deepEqual(Core.normalizeFavoriteIds('["a","a"," b ",""]'), ['a', 'b']);
  assert.deepEqual(Core.normalizeFavoriteIds('not json'), []);
  assert.deepEqual(Core.normalizeFavoriteIds(null), []);
  assert.deepEqual(Core.normalizeFavoriteIds(['x', 7]), ['x', '7']);

  const orig = ['x'];
  const added = Core.toggleFavoriteId(orig, 'y');
  assert.deepEqual(orig, ['x']); // original untouched
  assert.deepEqual(added, ['x', 'y']);
  assert.deepEqual(Core.toggleFavoriteId(added, 'x'), ['y']);
  assert.deepEqual(Core.toggleFavoriteId(added, ''), ['x', 'y']);
});
