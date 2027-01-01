(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LongOmissionCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const TOTAL_NUMBERS = 49;
  const ZODIAC_ORDER = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];

  // Lunar New Year dates (Gregorian) and corresponding year zodiac for 2020-2028
  const LUNAR_YEAR_TABLE = [
    { year: 2020, cny: '2020-01-25', zodiac: '鼠' },
    { year: 2021, cny: '2021-02-12', zodiac: '牛' },
    { year: 2022, cny: '2022-02-01', zodiac: '虎' },
    { year: 2023, cny: '2023-01-22', zodiac: '兔' },
    { year: 2024, cny: '2024-02-10', zodiac: '龙' },
    { year: 2025, cny: '2025-01-29', zodiac: '蛇' },
    { year: 2026, cny: '2026-02-17', zodiac: '马' },
    { year: 2027, cny: '2027-02-06', zodiac: '羊' },
    { year: 2028, cny: '2028-01-26', zodiac: '猴' }
  ];

  const WAVE_COLORS = {
    '红波': [1, 2, 7, 8, 12, 13, 18, 19, 23, 24, 29, 30, 34, 35, 40, 45, 46],
    '蓝波': [3, 4, 9, 10, 14, 15, 20, 25, 26, 31, 36, 37, 41, 42, 47, 48],
    '绿波': [5, 6, 11, 16, 17, 21, 22, 27, 28, 32, 33, 38, 39, 43, 44, 49]
  };

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function mod12(n) {
    return ((n % 12) + 12) % 12;
  }

  function sortUniqueNumbers(nums) {
    return Array.from(new Set(nums))
      .map(Number)
      .filter(n => Number.isInteger(n) && n >= 1 && n <= TOTAL_NUMBERS)
      .sort((a, b) => a - b);
  }

  function getIssueId(draw) {
    return draw ? (draw.id || draw.issue || '') : '';
  }

  function getSpecialNumber(draw) {
    if (!draw) return null;
    if (draw.special !== undefined && draw.special !== null) {
      return Number(draw.special);
    }
    if (Array.isArray(draw.numbers) && draw.numbers.length >= 7) {
      return Number(draw.numbers[6]);
    }
    return null;
  }

  function getNormalNumbers(draw) {
    if (!draw) return [];
    if (Array.isArray(draw.numbers) && draw.numbers.length >= 6) {
      return draw.numbers.slice(0, 6).map(Number);
    }
    if (Array.isArray(draw.normal)) {
      return draw.normal.slice(0, 6).map(Number);
    }
    return [];
  }

  function getYearZodiacByDate(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    let chosen = null;
    for (const entry of LUNAR_YEAR_TABLE) {
      if (dateStr >= entry.cny) {
        chosen = entry.zodiac;
      } else {
        break;
      }
    }
    return chosen;
  }

  function getZodiacForNumberInYear(num, yearZodiac) {
    const yearIdx = ZODIAC_ORDER.indexOf(yearZodiac);
    if (yearIdx === -1 || !Number.isInteger(num) || num < 1 || num > TOTAL_NUMBERS) return null;
    return ZODIAC_ORDER[mod12(yearIdx - (num - 1))];
  }

  function getSpecialZodiac(draw) {
    if (!draw) return null;
    if (Array.isArray(draw.zodiacs) && draw.zodiacs.length >= 7) {
      return draw.zodiacs[6];
    }
    if (draw.specialZodiac) return draw.specialZodiac;
    const sp = getSpecialNumber(draw);
    const yz = getYearZodiacByDate(draw.date);
    if (sp !== null && yz) {
      return getZodiacForNumberInYear(sp, yz);
    }
    return null;
  }

  /**
   * Normalize draws payload to chronological order (oldest -> newest).
   */
  function normalizeDraws(input) {
    const arr = Array.isArray(input) ? input.slice() : (input && Array.isArray(input.draws) ? input.draws.slice() : []);
    if (arr.length <= 1) return arr;
    const firstDate = arr[0].date || '';
    const lastDate = arr[arr.length - 1].date || '';
    const firstId = getIssueId(arr[0]);
    const lastId = getIssueId(arr[arr.length - 1]);
    if (firstDate > lastDate || (firstDate === lastDate && firstId > lastId)) {
      arr.reverse();
    }
    return arr;
  }

  /**
   * Derive current year's zodiac -> numbers mapping from the latest draw.
   */
  function deriveZodiacMap(draws) {
    const list = normalizeDraws(draws);
    if (list.length === 0) {
      return { yearZodiac: null, map: {} };
    }
    const latest = list[list.length - 1];
    let refNum = getSpecialNumber(latest);
    let refZodiac = (Array.isArray(latest.zodiacs) && latest.zodiacs.length >= 7) ? latest.zodiacs[6] : latest.specialZodiac;

    let yearZodiac = null;
    const refIdx = ZODIAC_ORDER.indexOf(refZodiac);
    if (Number.isInteger(refNum) && refIdx !== -1) {
      yearZodiac = ZODIAC_ORDER[mod12(refIdx + (refNum - 1))];
    } else {
      yearZodiac = getYearZodiacByDate(latest.date);
    }

    const yearIdx = ZODIAC_ORDER.indexOf(yearZodiac);
    if (yearIdx === -1) return { yearZodiac: null, map: {} };

    const map = {};
    for (const z of ZODIAC_ORDER) map[z] = [];
    for (let n = 1; n <= TOTAL_NUMBERS; n++) {
      map[ZODIAC_ORDER[mod12(yearIdx - (n - 1))]].push(n);
    }
    return { yearZodiac, map };
  }

  function computeThresholdOmission(k, alpha) {
    const a = alpha === undefined ? 0.01 : alpha;
    if (!Number.isFinite(k) || k <= 0 || k >= TOTAL_NUMBERS) return 0;
    const missProb = 1 - k / TOTAL_NUMBERS;
    return Math.ceil(Math.log(a) / Math.log(missProb));
  }

  function computeMedian(sortedValues) {
    const len = sortedValues.length;
    if (len === 0) return null;
    const mid = Math.floor(len / 2);
    if (len % 2 === 1) return sortedValues[mid];
    return (sortedValues[mid - 1] + sortedValues[mid]) / 2;
  }

  function summarizeGaps(gaps) {
    if (!Array.isArray(gaps) || gaps.length === 0) {
      return { count: 0, mean: null, median: null, min: null, max: null };
    }
    const sorted = gaps.slice().sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    return {
      count: sorted.length,
      mean: sum / sorted.length,
      median: computeMedian(sorted),
      min: sorted[0],
      max: sorted[sorted.length - 1]
    };
  }

  function buildSingleNumberGroups() {
    const groups = [];
    for (let n = 1; n <= TOTAL_NUMBERS; n++) {
      groups.push({
        id: 'single-' + pad2(n),
        name: pad2(n) + '号',
        type: 'single',
        typeLabel: '单号',
        numbers: [n]
      });
    }
    return groups;
  }

  function buildAtomicGroups(zodiacMap) {
    const groups = [];
    const heads = [
      { id: 'head-0', name: '0字头 (01-09)', numbers: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
      { id: 'head-1', name: '1字头 (10-19)', numbers: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19] },
      { id: 'head-2', name: '2字头 (20-29)', numbers: [20, 21, 22, 23, 24, 25, 26, 27, 28, 29] },
      { id: 'head-3', name: '3字头 (30-39)', numbers: [30, 31, 32, 33, 34, 35, 36, 37, 38, 39] },
      { id: 'head-4', name: '4字头 (40-49)', numbers: [40, 41, 42, 43, 44, 45, 46, 47, 48, 49] }
    ];
    for (const h of heads) {
      groups.push({ id: h.id, name: h.name, type: 'head', typeLabel: '字头', numbers: h.numbers });
    }

    for (let t = 0; t <= 9; t++) {
      const nums = [];
      for (let n = 1; n <= TOTAL_NUMBERS; n++) {
        if (n % 10 === t) nums.push(n);
      }
      groups.push({ id: 'tail-' + t, name: '尾数' + t, type: 'tail', typeLabel: '尾数', numbers: nums });
    }

    for (const z of ZODIAC_ORDER) {
      const nums = (zodiacMap && zodiacMap[z]) ? sortUniqueNumbers(zodiacMap[z]) : [];
      if (nums.length > 0) {
        groups.push({ id: 'zodiac-' + z, name: '生肖' + z, type: 'zodiac', typeLabel: '生肖', zodiacName: z, numbers: nums });
      }
    }

    for (const [colorName, nums] of Object.entries(WAVE_COLORS)) {
      groups.push({ id: 'color-' + colorName, name: colorName, type: 'color', typeLabel: '波色', numbers: nums.slice() });
    }

    const oddNums = [];
    const evenNums = [];
    for (let n = 1; n <= TOTAL_NUMBERS; n++) {
      if (n % 2 === 1) oddNums.push(n);
      else evenNums.push(n);
    }
    groups.push({ id: 'parity-odd', name: '单数', type: 'parity', typeLabel: '单双', numbers: oddNums });
    groups.push({ id: 'parity-even', name: '双数', type: 'parity', typeLabel: '单双', numbers: evenNums });

    const smallNums = [];
    const bigNums = [];
    for (let n = 1; n <= TOTAL_NUMBERS; n++) {
      if (n <= 24) smallNums.push(n);
      else bigNums.push(n);
    }
    groups.push({ id: 'size-small', name: '小 (01-24)', type: 'size', typeLabel: '大小', numbers: smallNums });
    groups.push({ id: 'size-big', name: '大 (25-49)', type: 'size', typeLabel: '大小', numbers: bigNums });

    return groups;
  }

  function buildPairwiseGroups(atomicGroups, options) {
    const minInter = (options && options.minIntersection) || 2;
    const maxUnion = (options && options.maxUnion) || 30;
    const results = [];
    const seen = new Set();

    for (const g of atomicGroups) {
      seen.add(sortUniqueNumbers(g.numbers).join(','));
    }

    for (let i = 0; i < atomicGroups.length; i++) {
      for (let j = i + 1; j < atomicGroups.length; j++) {
        const a = atomicGroups[i];
        const b = atomicGroups[j];
        const setB = new Set(b.numbers);

        const unionNums = sortUniqueNumbers([...a.numbers, ...b.numbers]);
        if (unionNums.length <= maxUnion && unionNums.length > a.numbers.length && unionNums.length > b.numbers.length) {
          const sig = 'U:' + unionNums.join(',');
          if (!seen.has(unionNums.join(',')) && !seen.has(sig)) {
            seen.add(sig);
            results.push({
              id: 'union-' + a.id + '__' + b.id,
              name: a.name + ' ∪ ' + b.name,
              type: 'union',
              typeLabel: '并集',
              numbers: unionNums
            });
          }
        }

        const interNums = sortUniqueNumbers(a.numbers.filter(n => setB.has(n)));
        if (interNums.length >= minInter && interNums.length < a.numbers.length && interNums.length < b.numbers.length) {
          const sig = 'I:' + interNums.join(',');
          if (!seen.has(interNums.join(',')) && !seen.has(sig)) {
            seen.add(sig);
            results.push({
              id: 'inter-' + a.id + '__' + b.id,
              name: a.name + ' ∩ ' + b.name,
              type: 'intersection',
              typeLabel: '交集',
              numbers: interNums
            });
          }
        }
      }
    }
    return results;
  }

  function buildCustomGroup(rawInput, label) {
    const tokens = String(rawInput || '').split(/[\s,，、;；]+/).map(s => s.trim()).filter(Boolean);
    const nums = sortUniqueNumbers(tokens.map(t => Number(t)));
    if (nums.length === 0) return null;
    return {
      id: 'custom-' + nums.join('-'),
      name: label || ('自定义组合 (' + nums.map(pad2).join(',') + ')'),
      type: 'custom',
      typeLabel: '自定义',
      numbers: nums
    };
  }

  function buildDynamicTopOmittedGroup(draws, n) {
    const list = normalizeDraws(draws);
    const count = Math.max(3, Math.min(15, Number(n) || 7));
    const singleGroups = buildSingleNumberGroups();
    const ranked = singleGroups
      .map(g => ({ num: g.numbers[0], currentOmission: computeGroupStats(list, g).currentOmission }))
      .sort((a, b) => (b.currentOmission !== a.currentOmission ? b.currentOmission - a.currentOmission : a.num - b.num));
    const topNums = sortUniqueNumbers(ranked.slice(0, count).map(r => r.num));
    return {
      id: 'dynamic-top-' + count,
      name: '当前最久未出 Top ' + count,
      type: 'dynamic',
      typeLabel: '动态最久N码',
      numbers: topNums,
      topN: count
    };
  }

  function computeGroupStats(draws, group) {
    const list = normalizeDraws(draws);
    const numbers = sortUniqueNumbers(group.numbers);
    const k = numbers.length;
    const numSet = new Set(numbers);
    const useHistoricalZodiac = group.type === 'zodiac' && Boolean(group.zodiacName);

    const hitIndices = [];
    for (let i = 0; i < list.length; i++) {
      const draw = list[i];
      let isHit = false;
      if (useHistoricalZodiac) {
        isHit = getSpecialZodiac(draw) === group.zodiacName;
      } else {
        const sp = getSpecialNumber(draw);
        isHit = sp !== null && numSet.has(sp);
      }
      if (isHit) hitIndices.push(i);
    }

    const totalDraws = list.length;
    let currentOmission = totalDraws;
    let lastHit = null;

    if (hitIndices.length > 0) {
      const lastIdx = hitIndices[hitIndices.length - 1];
      currentOmission = totalDraws - 1 - lastIdx;
      const d = list[lastIdx];
      lastHit = {
        index: lastIdx,
        issue: getIssueId(d),
        date: d.date,
        special: getSpecialNumber(d),
        zodiac: getSpecialZodiac(d)
      };
    }

    const completedGaps = [];
    for (let i = 1; i < hitIndices.length; i++) {
      completedGaps.push(hitIndices[i] - hitIndices[i - 1] - 1);
    }

    let lastCompletedGap = null;
    if (hitIndices.length >= 2) {
      const prevIdx = hitIndices[hitIndices.length - 2];
      const endIdx = hitIndices[hitIndices.length - 1];
      const prevDraw = list[prevIdx];
      const endDraw = list[endIdx];
      lastCompletedGap = {
        startIssue: getIssueId(prevDraw),
        startDate: prevDraw.date,
        startSpecial: getSpecialNumber(prevDraw),
        endIssue: getIssueId(endDraw),
        endDate: endDraw.date,
        endSpecial: getSpecialNumber(endDraw),
        gapLength: endIdx - prevIdx - 1
      };
    }

    const recentHits = hitIndices
      .slice(-5)
      .reverse()
      .map(idx => {
        const d = list[idx];
        return {
          index: idx,
          issue: getIssueId(d),
          date: d.date,
          special: getSpecialNumber(d),
          zodiac: getSpecialZodiac(d)
        };
      });

    const hitProb = k / TOTAL_NUMBERS;
    const missProb = 1 - hitProb;
    const rareProb = k > 0 && k < TOTAL_NUMBERS ? Math.pow(missProb, currentOmission) : (k === TOTAL_NUMBERS ? (currentOmission === 0 ? 1 : 0) : 1);
    const oneInX = rareProb > 0 ? 1 / rareProb : Infinity;
    const isRare99 = rareProb < 0.01;
    const thresholdOmission = computeThresholdOmission(k, 0.01);
    const remainingToThreshold = Math.max(0, thresholdOmission - currentOmission);
    const theoreticalMean = k > 0 ? TOTAL_NUMBERS / k : null;
    const theoreticalMedian = k > 0 && k < TOTAL_NUMBERS ? Math.log(0.5) / Math.log(missProb) : null;

    return {
      ...group,
      numbers,
      k,
      hitProb,
      missProb,
      currentOmission,
      rareProb,
      oneInX,
      isRare99,
      thresholdOmission,
      remainingToThreshold,
      lastHit,
      completedGaps,
      gapStats: summarizeGaps(completedGaps),
      theoreticalMean,
      theoreticalMedian,
      recentHits,
      lastCompletedGap,
      totalHits: hitIndices.length
    };
  }

  function computeLagFlatMatch(draws, lag) {
    const list = normalizeDraws(draws);
    const L = Number(lag);
    if (!Number.isInteger(L) || L < 1) {
      return { lag: L, eligibleDraws: 0, hitCount: 0, hitRate: 0, currentOmission: 0, lastHit: null, completedGaps: [], gapStats: summarizeGaps([]), recentHits: [] };
    }

    const hitIndices = [];
    const eligibleDraws = Math.max(0, list.length - L);

    for (let t = L; t < list.length; t++) {
      const targetSpecial = getSpecialNumber(list[t]);
      const sourceNormals = getNormalNumbers(list[t - L]);
      if (targetSpecial !== null && sourceNormals.includes(targetSpecial)) {
        hitIndices.push(t);
      }
    }

    let currentOmission = eligibleDraws;
    let lastHit = null;
    if (hitIndices.length > 0) {
      const lastIdx = hitIndices[hitIndices.length - 1];
      currentOmission = list.length - 1 - lastIdx;
      const d = list[lastIdx];
      const src = list[lastIdx - L];
      lastHit = {
        index: lastIdx,
        issue: getIssueId(d),
        date: d.date,
        special: getSpecialNumber(d),
        sourceIssue: getIssueId(src),
        sourceNormals: getNormalNumbers(src)
      };
    }

    const completedGaps = [];
    for (let i = 1; i < hitIndices.length; i++) {
      completedGaps.push(hitIndices[i] - hitIndices[i - 1] - 1);
    }

    const recentHits = hitIndices
      .slice(-8)
      .reverse()
      .map(idx => {
        const d = list[idx];
        const src = list[idx - L];
        return {
          issue: getIssueId(d),
          date: d.date,
          special: getSpecialNumber(d),
          sourceIssue: getIssueId(src)
        };
      });

    return {
      lag: L,
      eligibleDraws,
      hitCount: hitIndices.length,
      hitRate: eligibleDraws > 0 ? hitIndices.length / eligibleDraws : 0,
      currentOmission,
      lastHit,
      completedGaps,
      gapStats: summarizeGaps(completedGaps),
      recentHits
    };
  }

  function parseIssueKey(draw) {
    const id = getIssueId(draw);
    const m = /^(\d{4})-(\d+)$/.exec(String(id));
    if (m) {
      return { year: Number(m[1]), periodNum: Number(m[2]), id: `${m[1]}-${m[2]}` };
    }
    const year = Number(draw && draw.year) || 0;
    const periodNum = Number(draw && draw.periodNum) || 0;
    return { year, periodNum, id: String(id) };
  }

  function compareIssueAsc(a, b) {
    const ka = parseIssueKey(a);
    const kb = parseIssueKey(b);
    if (ka.year !== kb.year) return ka.year - kb.year;
    if (ka.periodNum !== kb.periodNum) return ka.periodNum - kb.periodNum;
    return ka.id.localeCompare(kb.id);
  }

  function isNextPeriod(prevDraw, nextDraw) {
    const p = parseIssueKey(prevDraw);
    const n = parseIssueKey(nextDraw);
    if (!p.year || !n.year) return false;
    if (n.year === p.year && n.periodNum === p.periodNum + 1) return true;
    if (n.year === p.year + 1 && n.periodNum === 1) return true;
    return false;
  }

  function drawsNumbersEqual(a, b) {
    const sa = getSpecialNumber(a);
    const sb = getSpecialNumber(b);
    if (sa !== sb) return false;
    const na = getNormalNumbers(a).slice().sort((x, y) => x - y);
    const nb = getNormalNumbers(b).slice().sort((x, y) => x - y);
    if (na.length !== nb.length) return false;
    for (let i = 0; i < na.length; i++) {
      if (na[i] !== nb[i]) return false;
    }
    return true;
  }

  /**
   * Merge incoming draws into local draws safely:
   * - Deduplicates duplicate issues in both local and incoming lists.
   * - Never silently overwrites existing issues whose numbers conflict.
   * - Only appends new issues that are strictly contiguous after the latest local issue.
   * - Returns sorted newest-first payload compatible with Number-selection-tool data/draws.json.
   */
  function mergeDraws(localPayload, incomingPayload) {
    const localBase = (localPayload && !Array.isArray(localPayload) && typeof localPayload === 'object')
      ? { ...localPayload }
      : {};
    const localRaw = Array.isArray(localPayload)
      ? localPayload
      : (localPayload && Array.isArray(localPayload.draws) ? localPayload.draws : []);
    const incomingRaw = Array.isArray(incomingPayload)
      ? incomingPayload
      : (incomingPayload && Array.isArray(incomingPayload.draws) ? incomingPayload.draws : []);

    const localMap = new Map();
    let duplicatesRemoved = 0;
    for (const d of localRaw) {
      const id = getIssueId(d);
      if (!id) continue;
      if (localMap.has(id)) {
        duplicatesRemoved++;
        continue;
      }
      localMap.set(id, d);
    }

    const incomingMap = new Map();
    for (const d of incomingRaw) {
      const id = getIssueId(d);
      if (!id) continue;
      if (incomingMap.has(id)) {
        duplicatesRemoved++;
        continue;
      }
      incomingMap.set(id, d);
    }

    const conflicts = [];
    const candidates = [];

    for (const [id, inc] of incomingMap.entries()) {
      if (localMap.has(id)) {
        const cur = localMap.get(id);
        if (!drawsNumbersEqual(cur, inc)) {
          conflicts.push({
            id,
            localSpecial: getSpecialNumber(cur),
            incomingSpecial: getSpecialNumber(inc),
            localNumbers: getNormalNumbers(cur),
            incomingNumbers: getNormalNumbers(inc)
          });
        }
      } else {
        candidates.push(inc);
      }
    }

    const localSortedAsc = Array.from(localMap.values()).sort(compareIssueAsc);
    candidates.sort(compareIssueAsc);

    const added = [];
    const skippedGaps = [];
    let tail = localSortedAsc.length > 0 ? localSortedAsc[localSortedAsc.length - 1] : null;
    let gapBlocked = false;

    for (const cand of candidates) {
      if (!tail) {
        localMap.set(getIssueId(cand), cand);
        added.push(cand);
        tail = cand;
        continue;
      }
      // Skip older issues that predate the current tail (not appended to tail)
      if (compareIssueAsc(cand, tail) <= 0) {
        skippedGaps.push(getIssueId(cand));
        continue;
      }
      if (gapBlocked || !isNextPeriod(tail, cand)) {
        gapBlocked = true;
        skippedGaps.push(getIssueId(cand));
        continue;
      }
      localMap.set(getIssueId(cand), cand);
      added.push(cand);
      tail = cand;
    }

    const mergedDesc = Array.from(localMap.values()).sort((a, b) => compareIssueAsc(b, a));
    const latest = mergedDesc.length > 0 ? mergedDesc[0] : null;
    const years = Array.from(new Set(mergedDesc.map(d => parseIssueKey(d).year).filter(Boolean))).sort((a, b) => b - a);
    const changed = added.length > 0;

    const payload = {
      ...localBase,
      updatedAt: changed ? new Date().toISOString() : (localBase.updatedAt || new Date().toISOString()),
      totalCount: mergedDesc.length,
      latestId: latest ? getIssueId(latest) : (localBase.latestId || null),
      latestDate: latest ? (latest.date || null) : (localBase.latestDate || null),
      years: years.length > 0 ? years : (localBase.years || []),
      draws: mergedDesc
    };

    return { payload, added, skippedGaps, conflicts, duplicatesRemoved, changed };
  }

  /**
   * Classify a candidate group's statistical observability to distinguish
   * predefined fixed groups from post-hoc selection effects.
   */
  function assessObservability(candidate, stats) {
    const type = (candidate && candidate.type) || (stats && stats.type) || '';
    const k = stats && Number.isFinite(stats.k) ? stats.k : ((candidate && Array.isArray(candidate.numbers)) ? candidate.numbers.length : 0);
    const currentOmission = stats && Number.isFinite(stats.currentOmission) ? stats.currentOmission : 0;
    const isRare99 = Boolean(stats && stats.isRare99);

    if (type === 'dynamic') {
      return {
        level: 'selection-effect',
        badge: '选择效应',
        reason: '动态最久 Top N 是按当前遗漏事后挑出来的组合，必然显得罕见；仅作观察名单，无统计信号，没有预测意义。'
      };
    }

    if (type === 'union' || type === 'intersection') {
      return {
        level: 'selection-effect',
        badge: '选择效应',
        reason: '两两并集/交集属于大量组合搜索后的事后筛选结果，存在多重比较效应；筛出的只是搜索结果，无统计信号意义。'
      };
    }

    if (type === 'lag') {
      const lag = candidate && Number(candidate.lag);
      if (lag === 10 || lag === 11) {
        return {
          level: 'meaningful',
          badge: '值得观察',
          reason: `L=${lag} 是事先限定的少数预设模式，可作为“可观察的模式空窗”记录；但仍不预测下期结果。`
        };
      }
      return {
        level: 'descriptive-only',
        badge: '仅供参考',
        reason: '非预设的刚好前 L 期平码模式，仅供历史描述观察，不构成预测信号。'
      };
    }

    const predefinedTypes = new Set(['head', 'tail', 'zodiac', 'color', 'parity', 'size', 'single']);
    if (predefinedTypes.has(type)) {
      if (isRare99) {
        return {
          level: 'meaningful',
          badge: '值得观察',
          reason: '这是预先定义的固定分组，当前遗漏达到回望罕见概率 <1%（历史上少见），属正在发生的罕见空窗，仍在继续；仅供记录观察，下期概率不变。'
        };
      }
      const lcg = stats && stats.lastCompletedGap;
      if (lcg && k > 0 && k < TOTAL_NUMBERS && Number.isFinite(lcg.gapLength)) {
        const lcgRareProb = Math.pow(1 - k / TOTAL_NUMBERS, lcg.gapLength);
        if (lcgRareProb < 0.01) {
          return {
            level: 'meaningful',
            badge: '值得观察',
            reason: `这是预先定义的固定分组，最近一次已完成空窗 ${lcg.gapLength} 期（${lcg.startIssue} → ${lcg.endIssue}）达到回望罕见概率 <1%（约 ${(lcgRareProb * 100).toFixed(4)}%），即使当前遗漏已归 ${currentOmission}，仍保留为真实历史罕见事件。`
          };
        }
      }
      return {
        level: 'descriptive-only',
        badge: '仅供参考',
        reason: type === 'single'
          ? '这是预先定义的单个号码，当前未达回望罕见概率 <1%；注意最冷单号榜属于 49 个号码里事后挑最久的，下期命中率仍为 1/49。'
          : '这是预先定义的固定分组，当前遗漏处于正常随机波动范围内，仅供观察记录。'
      };
    }

    return {
      level: 'descriptive-only',
      badge: '仅供参考',
      reason: '自定义组合仅作观察记录，不构成统计预测信号。'
    };
  }

  /**
   * Compute dynamic Top-N omission series statistics chronologically.
   * After all 49 numbers have appeared at least once, record the n-th largest
   * omission (i - lastSeen[num]) at every draw index i.
   */
  function computeDynamicSeriesStats(draws, n) {
    const list = normalizeDraws(draws);
    const countN = Math.max(3, Math.min(15, Number(n) || 7));
    const lastSeen = new Array(TOTAL_NUMBERS + 1).fill(-1);
    let seenCount = 0;
    const series = [];

    for (let i = 0; i < list.length; i++) {
      const sp = getSpecialNumber(list[i]);
      if (Number.isInteger(sp) && sp >= 1 && sp <= TOTAL_NUMBERS) {
        if (lastSeen[sp] === -1) seenCount++;
        lastSeen[sp] = i;
      }
      if (seenCount === TOTAL_NUMBERS) {
        const omits = [];
        for (let num = 1; num <= TOTAL_NUMBERS; num++) {
          omits.push(i - lastSeen[num]);
        }
        omits.sort((a, b) => b - a);
        series.push(omits[countN - 1]);
      }
    }

    if (series.length === 0) {
      return { count: 0, current: null, median: null, mean: null, min: null, max: null, percentile: null };
    }

    const current = series[series.length - 1];
    const sorted = series.slice().sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    const leCount = sorted.filter(v => v <= current).length;
    const percentile = Math.round((leCount / sorted.length) * 100);

    return {
      count: sorted.length,
      current,
      median: computeMedian(sorted),
      mean: sum / sorted.length,
      min: sorted[0],
      max: sorted[sorted.length - 1],
      percentile
    };
  }

  /**
   * Binomial upper-tail probability P(X >= kObs | n, p).
   * Used for overheated (hot) detection: how unlikely is it to see
   * at least kObs hits in n draws if each draw hits with prob p = k/49?
   */
  function binomialUpperTail(n, kObs, p) {
    const nn = Number(n);
    const kk = Number(kObs);
    const pp = Number(p);
    if (!Number.isFinite(nn) || !Number.isFinite(kk) || !Number.isFinite(pp)) return 1;
    if (kk <= 0) return 1;
    if (pp <= 0) return 0;
    if (pp >= 1) return 1;
    if (kk > nn) return 0;
    // P(X <= kk-1) via recurrence from pmf(0)
    let pmf = Math.pow(1 - pp, nn);
    let cdf = pmf; // i = 0
    for (let i = 1; i < kk; i++) {
      pmf = pmf * ((nn - i + 1) / i) * (pp / (1 - pp));
      cdf += pmf;
      if (cdf > 1) cdf = 1;
    }
    const tail = 1 - cdf;
    if (tail < 0) return 0;
    if (tail > 1) return 1;
    return tail;
  }

  /**
   * Compute overheated (hot) statistics for a group over a recent window.
   * Compares observed hits in the last `window` draws against the
   * binomial expectation window * k/49. Does NOT change the per-draw
   * hit probability (still k/49); hot only describes recent frequency.
   */
  function computeHotStats(draws, group, window) {
    const list = normalizeDraws(draws);
    const w = Math.max(1, Math.min(list.length || 1, Number(window) || 100));
    const numbers = sortUniqueNumbers(group && group.numbers ? group.numbers : []);
    const k = numbers.length;
    const numSet = new Set(numbers);
    const useHistoricalZodiac = group && group.type === 'zodiac' && Boolean(group.zodiacName);
    const recent = list.slice(-w);

    let hits = 0;
    for (const d of recent) {
      let isHit = false;
      if (useHistoricalZodiac) {
        isHit = getSpecialZodiac(d) === group.zodiacName;
      } else {
        const sp = getSpecialNumber(d);
        isHit = sp !== null && numSet.has(sp);
      }
      if (isHit) hits++;
    }

    const expected = w * k / TOTAL_NUMBERS;
    const expectedRate = k / TOTAL_NUMBERS;
    const observedRate = w > 0 ? hits / w : 0;
    const ratio = expected > 0 ? hits / expected : 0;
    const pValue = binomialUpperTail(w, hits, expectedRate);
    const variance = w * expectedRate * (1 - expectedRate);
    const zScore = variance > 0 ? (hits - expected) / Math.sqrt(variance) : 0;
    const isHot = pValue < 0.01 && hits > expected;
    const isWarm = pValue < 0.05 && hits > expected;

    return {
      window: w,
      hits,
      expected,
      observedRate,
      expectedRate,
      ratio,
      pValue,
      zScore,
      isHot,
      isWarm
    };
  }

  /**
   * Classify overheated (hot) observability, mirroring assessObservability
   * but for recent-frequency anomalies. Hot never predicts continuation.
   */
  function assessHotness(candidate, hotStats) {
    const type = (candidate && candidate.type) || '';
    const hot = hotStats || {};
    const isHot = Boolean(hot.isHot);
    const isWarm = Boolean(hot.isWarm);
    const w = hot.window || 100;
    const hits = hot.hits;
    const expected = hot.expected;
    const pValue = hot.pValue;

    if (type === 'dynamic') {
      return {
        level: 'selection-effect',
        badge: '选择效应',
        reason: '动态最久 Top N 是按当前遗漏事后挑出的组合，其近期频率同样受选择效应影响；仅作观察名单，无统计信号。'
      };
    }

    if (type === 'union' || type === 'intersection') {
      if (isHot) {
        return {
          level: 'selection-effect',
          badge: '选择效应',
          reason: `两两并集/交集属于大量组合搜索后的事后筛选结果。近 ${w} 期命中 ${hits} 次（期望约 ${expected.toFixed(1)} 次，p=${pValue.toExponential(2)}）虽达过热门槛，但存在多重比较效应，无统计信号意义。`
        };
      }
      if (isWarm) {
        return {
          level: 'descriptive-only',
          badge: '仅供参考',
          reason: `两两并集/交集近 ${w} 期命中 ${hits} 次（期望约 ${expected.toFixed(1)} 次，p=${pValue.toExponential(2)}），偏热但属大量搜索中的事后筛选，仅供参考。`
        };
      }
      return {
        level: 'descriptive-only',
        badge: '仅供参考',
        reason: '两两并集/交集属于大量组合搜索后的事后筛选结果，近期频率仅供描述观察。'
      };
    }

    const predefinedTypes = new Set(['head', 'tail', 'zodiac', 'color', 'parity', 'size', 'single']);
    if (predefinedTypes.has(type)) {
      if (isHot) {
        return {
          level: 'hot',
          badge: '过热异常',
          reason: `这是预先定义的固定分组，近 ${w} 期命中 ${hits} 次（期望约 ${expected.toFixed(1)} 次，倍率 ${(hot.ratio || 0).toFixed(2)}×，p=${pValue.toExponential(2)} <1%），属近期显著偏热；但每期命中率仍为 k/49，不预测下期延续。`
        };
      }
      if (isWarm) {
        return {
          level: 'warm',
          badge: '偏热',
          reason: `这是预先定义的固定分组，近 ${w} 期命中 ${hits} 次（期望约 ${expected.toFixed(1)} 次，倍率 ${(hot.ratio || 0).toFixed(2)}×，p=${pValue.toExponential(2)} <5%），略偏热但未达过热门槛，仅供观察。`
        };
      }
      return {
        level: 'descriptive-only',
        badge: '仅供参考',
        reason: `这是预先定义的固定分组，近 ${w} 期命中 ${hits} 次（期望约 ${expected.toFixed(1)} 次），处于正常随机波动范围内，仅供观察记录。`
      };
    }

    if (isHot) {
      return {
        level: 'hot',
        badge: '过热异常',
        reason: `自定义组合近 ${w} 期命中 ${hits} 次（期望约 ${expected.toFixed(1)} 次，p=${pValue.toExponential(2)} <1%），近期偏热；仅作观察记录，不构成预测信号。`
      };
    }
    return {
      level: 'descriptive-only',
      badge: '仅供参考',
      reason: '自定义组合近期频率仅作观察记录。'
    };
  }

  /**
   * Bonferroni-adjusted p-value: min(1, p * numberOfTests).
   * Order-of-magnitude correction for searching many combinations.
   */
  function bonferroniAdjustedP(pValue, numberOfTests) {
    const p = Number(pValue);
    const n = Number(numberOfTests);
    if (!Number.isFinite(p)) return 1;
    if (!Number.isFinite(n) || n <= 1) return Math.min(1, Math.max(0, p));
    return Math.min(1, Math.max(0, p * n));
  }

  function escapeCsvCell(value) {
    const str = value === null || value === undefined ? '' : String(value);
    if (/[",\r\n]/.test(str)) return '"' + str.replace(/"/g, '""') + '"';
    return str;
  }

  function fmtCsvDecimal(v, digits) {
    return Number.isFinite(Number(v)) ? Number(v).toFixed(digits === undefined ? 6 : digits) : '';
  }

  /**
   * Build a CSV document for a list of computed group stats (app rows).
   * `totalSearched` is used for the Bonferroni-adjusted hot p-value;
   * defaults to items.length when omitted.
   */
  function buildResultsCsv(items, totalSearched) {
    const list = Array.isArray(items) ? items : [];
    const tests = Number.isFinite(Number(totalSearched)) && Number(totalSearched) > 0
      ? Number(totalSearched)
      : list.length;
    const header = [
      '组合', '类型', '号码', '码数k', '当前遗漏', '回望罕见概率', '每期命中率',
      '上次命中期号', '上次命中日期', '上次特码',
      '热度窗口期数', '窗口实际命中', '窗口期望命中', '热度倍率', '过热p值', '校正后p值(Bonferroni)',
      '四窗口最热期数', '四窗口最热p值', '四窗口过热次数', '四窗口偏热次数',
      '过热异常', '冷罕见<1%', '观察意义'
    ];
    const lines = [header.map(escapeCsvCell).join(',')];
    for (const item of list) {
      const hot = item && item.hot ? item.hot : {};
      const matrix = item && Array.isArray(item.hotMatrix) && item.hotMatrix.length ? item.hotMatrix : [hot];
      const matrixClean = matrix.filter(h => h && Number.isFinite(h.pValue));
      const hottest = matrixClean.length
        ? matrixClean.slice().sort((a, b) => a.pValue - b.pValue)[0]
        : {};
      const hotWindowCount = matrixClean.filter(h => h.isHot).length;
      const warmWindowCount = matrixClean.filter(h => h.isWarm).length;
      const last = item && item.lastHit ? item.lastHit : {};
      const obsLevel = item && item.obs ? (item.obs.level || '') : '';
      const row = [
        item && item.name ? item.name : '',
        item && item.typeLabel ? item.typeLabel : (item && item.type ? item.type : ''),
        item && Array.isArray(item.numbers) ? item.numbers.map(pad2).join(' ') : '',
        item && Number.isFinite(item.k) ? item.k : '',
        item && Number.isFinite(item.currentOmission) ? item.currentOmission : '',
        fmtCsvDecimal(item && item.rareProb),
        fmtCsvDecimal(item && item.hitProb),
        last.issue || '',
        last.date || '',
        Number.isFinite(last.special) ? pad2(last.special) : '',
        Number.isFinite(hot.window) ? hot.window : '',
        Number.isFinite(hot.hits) ? hot.hits : '',
        fmtCsvDecimal(hot.expected, 2),
        fmtCsvDecimal(hot.ratio, 4),
        fmtCsvDecimal(hot.pValue),
        Number.isFinite(hot.pValue) ? fmtCsvDecimal(bonferroniAdjustedP(hot.pValue, tests)) : '',
        Number.isFinite(hottest.window) ? hottest.window : '',
        fmtCsvDecimal(hottest.pValue),
        hotWindowCount,
        warmWindowCount,
        hot.isHot ? '是' : '否',
        item && item.isRare99 ? '是' : '否',
        obsLevel
      ];
      lines.push(row.map(escapeCsvCell).join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }

  const VIEW_TYPES = ['single', 'head', 'tail', 'zodiac', 'color', 'parity', 'size', 'union', 'intersection', 'dynamic', 'custom'];
  const VIEW_ANOMALIES = ['all', 'rare', 'hot', 'warm', 'not-rare'];
  const VIEW_SORTS = ['rareProb', 'omission', 'hotP', 'hotRatio', 'k'];
  const VIEW_HOT_WINDOWS = [30, 50, 100, 200];

  function defaultViewState() {
    return {
      types: VIEW_TYPES.slice(),
      anomaly: 'all',
      sort: 'rareProb',
      q: '',
      kmin: null,
      kmax: null,
      hotWindow: 100,
      dynamicN: 7,
      extended: false,
      favoritesOnly: false,
      tab: 'omission',
      lag: 1
    };
  }

  function clampIntInRange(v, min, max, fallback) {
    if (v === '' || v === null || v === undefined) return fallback;
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.trunc(n)));
  }

  /**
   * Encode a view state (filters/sort/tab) into a URL query string
   * (no leading '?'). Default values are omitted to keep links short.
   */
  function encodeViewState(view) {
    const v = Object.assign(defaultViewState(), view || {});
    const params = new URLSearchParams();
    const types = (Array.isArray(v.types) ? v.types : []).filter(t => VIEW_TYPES.includes(t));
    if (types.length > 0 && types.length < VIEW_TYPES.length) params.set('types', types.join(','));
    if (types.length === 0) params.set('types', '');
    if (VIEW_ANOMALIES.includes(v.anomaly) && v.anomaly !== 'all') params.set('anomaly', v.anomaly);
    if (VIEW_SORTS.includes(v.sort) && v.sort !== 'rareProb') params.set('sort', v.sort);
    if (v.q) params.set('q', String(v.q).slice(0, 100));
    if (v.kmin !== null && v.kmin !== undefined && v.kmin !== '') params.set('kmin', String(v.kmin));
    if (v.kmax !== null && v.kmax !== undefined && v.kmax !== '') params.set('kmax', String(v.kmax));
    if (VIEW_HOT_WINDOWS.includes(Number(v.hotWindow)) && Number(v.hotWindow) !== 100) params.set('hot', String(Number(v.hotWindow)));
    if (Number(v.dynamicN) !== 7) params.set('dyn', String(clampIntInRange(v.dynamicN, 3, 15, 7)));
    if (v.extended) params.set('ext', '1');
    if (v.favoritesOnly) params.set('fav', '1');
    if (v.tab === 'lag') {
      params.set('tab', 'lag');
      const lag = clampIntInRange(v.lag, 1, 5, 1);
      if (lag !== 1) params.set('lag', String(lag));
    }
    return params.toString();
  }

  /**
   * Decode a view state from a query string / hash (with or without a
   * leading '?' or '#'). Unknown values are sanitized to defaults, so
   * hand-edited or stale links can never break the page.
   */
  function decodeViewState(str) {
    const view = defaultViewState();
    let raw = str === null || str === undefined ? '' : String(str);
    if (raw.startsWith('#')) raw = raw.slice(1);
    if (raw.startsWith('?')) raw = raw.slice(1);
    if (!raw) return view;
    let params;
    try {
      params = new URLSearchParams(raw);
    } catch (e) {
      return view;
    }
    if (params.has('types')) {
      const rawTypes = params.get('types');
      view.types = rawTypes === ''
        ? []
        : rawTypes.split(',').map(t => t.trim()).filter((t, i, arr) => VIEW_TYPES.includes(t) && arr.indexOf(t) === i);
    }
    const anomaly = params.get('anomaly');
    if (VIEW_ANOMALIES.includes(anomaly)) view.anomaly = anomaly;
    const sort = params.get('sort');
    if (VIEW_SORTS.includes(sort)) view.sort = sort;
    if (params.has('q')) view.q = String(params.get('q') || '').slice(0, 100);
    if (params.has('kmin')) {
      const n = clampIntInRange(params.get('kmin'), 1, 49, null);
      view.kmin = n;
    }
    if (params.has('kmax')) {
      const n = clampIntInRange(params.get('kmax'), 1, 49, null);
      view.kmax = n;
    }
    const hot = Number(params.get('hot'));
    if (VIEW_HOT_WINDOWS.includes(hot)) view.hotWindow = hot;
    if (params.has('dyn')) view.dynamicN = clampIntInRange(params.get('dyn'), 3, 15, 7);
    view.extended = params.get('ext') === '1';
    view.favoritesOnly = params.get('fav') === '1';
    if (params.get('tab') === 'lag') {
      view.tab = 'lag';
      view.lag = clampIntInRange(params.get('lag'), 1, 5, 1);
    }
    return view;
  }

  /**
   * Normalize a favorites value (array or JSON string) into a deduped
   * array of non-empty string ids. Invalid input yields [].
   */
  function normalizeFavoriteIds(value) {
    let list = value;
    if (typeof value === 'string') {
      try {
        list = JSON.parse(value);
      } catch (e) {
        return [];
      }
    }
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const x of list) {
      const id = String(x === null || x === undefined ? '' : x).trim();
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  /** Return a NEW favorites array with `id` toggled (added if absent). */
  function toggleFavoriteId(list, id) {
    const current = normalizeFavoriteIds(list);
    const target = String(id === null || id === undefined ? '' : id).trim();
    if (!target) return current;
    return current.includes(target)
      ? current.filter(x => x !== target)
      : current.concat([target]);
  }

  const HOT_MATRIX_WINDOWS = [30, 50, 100, 200];

  /**
   * Compute hot statistics for several recent windows at once, so a
   * combination can be judged across windows instead of cherry-picking
   * the single window that happens to look hottest. Windows are
   * sanitized to unique positive integers in ascending order; each
   * entry has exactly the computeHotStats shape.
   */
  function computeHotMatrix(draws, group, windows) {
    const requested = Array.isArray(windows) && windows.length ? windows : HOT_MATRIX_WINDOWS;
    const seen = new Set();
    const clean = [];
    for (const w of requested) {
      const n = Math.trunc(Number(w));
      if (Number.isFinite(n) && n > 0 && !seen.has(n)) {
        seen.add(n);
        clean.push(n);
      }
    }
    clean.sort((a, b) => a - b);
    const finalWindows = clean.length ? clean : HOT_MATRIX_WINDOWS.slice();
    return finalWindows.map(w => computeHotStats(draws, group, w));
  }

  // Bucket lower edges for completed-gap distribution. Bucket i covers
  // [edges[i], edges[i+1]-1]; the last bucket is [edges[last], Infinity).
  const GAP_DISTRIBUTION_EDGES = [0, 1, 2, 3, 4, 6, 9, 14, 21, 32, 48, 72, 108, 162];

  /**
   * Distribution of completed gaps vs the theoretical geometric
   * distribution for a group with per-draw hit probability p = k/49.
   * For a geometric gap G (misses between hits), P(G <= x) = 1-(1-p)^(x+1).
   * The current (still open) omission is NOT included in the historical
   * buckets; it is only reported via currentBucketIndex for annotation.
   */
  function buildGapDistribution(completedGaps, k, currentOmission) {
    const kk = Number(k);
    const p = Number.isFinite(kk) ? Math.max(0, Math.min(1, kk / TOTAL_NUMBERS)) : 0;
    const gaps = (Array.isArray(completedGaps) ? completedGaps : [])
      .map(g => Math.trunc(Number(g)))
      .filter(g => Number.isFinite(g) && g >= 0);
    const total = gaps.length;

    function cdf(x) {
      if (x < 0) return 0;
      if (p <= 0) return 0;
      if (p >= 1) return 1;
      if (!Number.isFinite(x)) return 1;
      return 1 - Math.pow(1 - p, x + 1);
    }

    const buckets = GAP_DISTRIBUTION_EDGES.map((start, i) => {
      const isLast = i === GAP_DISTRIBUTION_EDGES.length - 1;
      const end = isLast ? Infinity : GAP_DISTRIBUTION_EDGES[i + 1] - 1;
      const actual = gaps.reduce((acc, g) => (g >= start && g <= end ? acc + 1 : acc), 0);
      const expected = total * (cdf(end) - cdf(start - 1));
      const label = isLast ? `${start}+` : (end === start ? `${start}` : `${start}–${end}`);
      return { label, min: start, max: end, actual, expected };
    });

    const cur = Number.isFinite(Number(currentOmission)) && currentOmission !== null && currentOmission !== undefined
      ? Math.trunc(Number(currentOmission))
      : null;
    let currentBucketIndex = -1;
    if (cur !== null && cur >= 0) {
      for (let i = 0; i < buckets.length; i++) {
        if (cur >= buckets[i].min && cur <= buckets[i].max) {
          currentBucketIndex = i;
          break;
        }
      }
    }

    return {
      buckets,
      totalGaps: total,
      k: Number.isFinite(kk) ? kk : 0,
      hitProb: p,
      theoreticalMean: p > 0 && p < 1 ? (1 - p) / p : (p >= 1 ? 0 : null),
      currentOmission: cur,
      currentBucketIndex
    };
  }

  return {
    TOTAL_NUMBERS,
    ZODIAC_ORDER,
    LUNAR_YEAR_TABLE,
    WAVE_COLORS,
    pad2,
    sortUniqueNumbers,
    getIssueId,
    getSpecialNumber,
    getNormalNumbers,
    getYearZodiacByDate,
    getZodiacForNumberInYear,
    getSpecialZodiac,
    normalizeDraws,
    deriveZodiacMap,
    computeThresholdOmission,
    summarizeGaps,
    buildSingleNumberGroups,
    buildAtomicGroups,
    buildPairwiseGroups,
    buildCustomGroup,
    buildDynamicTopOmittedGroup,
    computeDynamicSeriesStats,
    computeGroupStats,
    computeHotStats,
    binomialUpperTail,
    assessHotness,
    computeLagFlatMatch,
    parseIssueKey,
    isNextPeriod,
    mergeDraws,
    bonferroniAdjustedP,
    escapeCsvCell,
    buildResultsCsv,
    encodeViewState,
    decodeViewState,
    defaultViewState,
    normalizeFavoriteIds,
    toggleFavoriteId,
    computeHotMatrix,
    buildGapDistribution,
    assessObservability
  };
});
