// Computes the golden acceptance snapshot (tests/acceptance-snapshot.json)
// from the current data/draws.json payload.
//
// Why this exists: data/draws.json is auto-synced several times a day, so
// acceptance values pinned by hand in the test file went stale on every
// sync. The snapshot is now machine-generated:
//   - `npm run snapshot` regenerates it manually, and
//   - scripts/sync-draws.mjs regenerates it automatically after a
//     successful merge (the sync workflow commits both files together).
// Tests then assert computed values against this snapshot, and synthetic /
// invariant tests cover behaviour that must hold for ANY data snapshot.
import fs from 'node:fs';
import path from 'node:path';
import '../js/long-omission-core.js';

const Core = globalThis.LongOmissionCore;

function slimLastHit(lastHit) {
  if (!lastHit) return null;
  return {
    issue: lastHit.issue,
    date: lastHit.date || null,
    special: lastHit.special,
    index: lastHit.index
  };
}

function slimGap(gap) {
  if (!gap) return null;
  return {
    gapLength: gap.gapLength,
    startIssue: gap.startIssue,
    startSpecial: gap.startSpecial,
    endIssue: gap.endIssue,
    endSpecial: gap.endSpecial
  };
}

function slimLagHit(lastHit) {
  if (!lastHit) return null;
  return {
    issue: lastHit.issue,
    special: lastHit.special,
    sourceIssue: lastHit.sourceIssue
  };
}

function slimHot(h) {
  return {
    window: h.window,
    hits: h.hits,
    expected: h.expected,
    ratio: h.ratio,
    pValue: h.pValue,
    isHot: h.isHot,
    isWarm: h.isWarm
  };
}

export function computeAcceptanceSnapshot(rawPayload) {
  const draws = Core.normalizeDraws(rawPayload);
  if (!draws.length) throw new Error('computeAcceptanceSnapshot: no draws');
  const latest = draws[draws.length - 1];

  const { yearZodiac, map } = Core.deriveZodiacMap(draws);
  const atomics = Core.buildAtomicGroups(map);
  const singles = Core.buildSingleNumberGroups();
  const statsList = atomics.map(g => Core.computeGroupStats(draws, g));
  const byId = id => statsList.find(s => s.id === id);
  const need = (item, label) => {
    if (!item) throw new Error(`computeAcceptanceSnapshot: missing group ${label}`);
    return item;
  };

  const tail9 = need(byId('tail-9'), 'tail-9');
  const head3Group = { id: 'head-3', name: '3字头 (30-39)', type: 'head', typeLabel: '字头', numbers: [30, 31, 32, 33, 34, 35, 36, 37, 38, 39] };
  const head3 = Core.computeGroupStats(draws, head3Group);
  const unionGroup = { id: 'tail9-rat', name: '尾数9 ∪ 生肖鼠', type: 'union', typeLabel: '并集', numbers: [7, 9, 19, 29, 31, 39, 43, 49] };
  const unionStats = Core.computeGroupStats(draws, unionGroup);
  const single29 = Core.computeGroupStats(draws, { id: 'single-29', name: '29号', type: 'single', typeLabel: '单号', numbers: [29] });

  const lag11 = Core.computeLagFlatMatch(draws, 11);
  const lag10 = Core.computeLagFlatMatch(draws, 10);
  const dyn7 = Core.computeDynamicSeriesStats(draws, 7);
  const dyn5 = Core.computeDynamicSeriesStats(draws, 5);
  const pickDyn = s => ({ count: s.count, current: s.current, median: s.median, mean: s.mean, min: s.min, max: s.max, percentile: s.percentile });

  // Hot snapshot over the default search scope (singles + atomics +
  // head/tail/zodiac pairwise), for each matrix window.
  const pairwiseBase = atomics.filter(g => g.type === 'head' || g.type === 'tail' || g.type === 'zodiac');
  const pairwise = Core.buildPairwiseGroups(pairwiseBase, { minIntersection: 2, maxUnion: 30 });
  const searched = [...singles, ...atomics, ...pairwise];
  const windows = {};
  for (const W of [30, 50, 100, 200]) {
    const entries = searched.map(g => ({ g, h: Core.computeHotStats(draws, g, W) }));
    windows[String(W)] = {
      hotCount: entries.filter(x => x.h.isHot).length,
      warmCount: entries.filter(x => x.h.isWarm).length,
      hotGroups: entries.filter(x => x.h.isHot).map(x => ({
        name: x.g.name,
        k: x.g.numbers.length,
        ...slimHot(x.h)
      }))
    };
  }
  const small = need(atomics.find(g => g.type === 'size' && g.name.startsWith('小')), 'size-小');
  const tail9Group = need(atomics.find(g => g.id === 'tail-9'), 'tail-9 group');

  return {
    generatedFrom: {
      drawCount: draws.length,
      latestId: Core.getIssueId(latest),
      latestDate: latest.date || null,
      latestSpecial: Core.getSpecialNumber(latest)
    },
    yearZodiac,
    zodiacMap: map,
    rareAtomicsCount: statsList.filter(s => s.isRare99).length,
    tail9: {
      currentOmission: tail9.currentOmission,
      lastHit: slimLastHit(tail9.lastHit),
      isRare99: tail9.isRare99,
      rareProb: tail9.rareProb,
      lastCompletedGap: slimGap(tail9.lastCompletedGap)
    },
    unionTail9Rat: {
      k: unionStats.k,
      currentOmission: unionStats.currentOmission,
      lastHit: slimLastHit(unionStats.lastHit),
      isRare99: unionStats.isRare99,
      rareProb: unionStats.rareProb
    },
    head3: {
      currentOmission: head3.currentOmission,
      lastHit: slimLastHit(head3.lastHit),
      lastCompletedGap: slimGap(head3.lastCompletedGap)
    },
    single29: {
      currentOmission: single29.currentOmission,
      isRare99: single29.isRare99,
      rareProb: single29.rareProb
    },
    lag11: {
      currentOmission: lag11.currentOmission,
      lastHit: slimLagHit(lag11.lastHit)
    },
    lag10: {
      currentOmission: lag10.currentOmission,
      lastHit: slimLagHit(lag10.lastHit)
    },
    dynamic7: pickDyn(dyn7),
    dynamic5: pickDyn(dyn5),
    hot: {
      searchedCount: searched.length,
      windows,
      small200: slimHot(Core.computeHotStats(draws, small, 200)),
      tail9At100: slimHot(Core.computeHotStats(draws, tail9Group, 100))
    }
  };
}

export const ACCEPTANCE_SNAPSHOT_REL_PATH = path.join('tests', 'acceptance-snapshot.json');

/** Recompute and write tests/acceptance-snapshot.json under `rootDir`. */
export function writeAcceptanceSnapshot(rootDir, rawPayload) {
  const snapshot = computeAcceptanceSnapshot(rawPayload);
  const target = path.join(rootDir, ACCEPTANCE_SNAPSHOT_REL_PATH);
  fs.writeFileSync(target, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  return snapshot;
}
