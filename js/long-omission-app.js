(function () {
  'use strict';

  const Core = window.LongOmissionCore;
  const REMOTE_DRAWS_URL = 'https://whitworthbassalips894-crypto.github.io/Number-selection-tool/data/draws.json';

  const RED_SET = new Set(Core.WAVE_COLORS['红波']);
  const BLUE_SET = new Set(Core.WAVE_COLORS['蓝波']);

  const state = {
    localPayload: null,
    draws: [],
    yearZodiac: null,
    zodiacMap: {},
    customGroups: [],
    allResults: [],
    dynamicN: 7,
    lag: 1,
    extendedSearch: false,
    hotWindow: 100,
    favorites: [],
    favoritesOnly: false,
    modalItemId: null,
    lastUrlHash: '',
    showAllRows: false,
    lastFilterSig: ''
  };

  const ALL_TYPES = ['single', 'head', 'tail', 'zodiac', 'color', 'parity', 'size', 'union', 'intersection', 'dynamic', 'custom'];

  function getSelectedTypes() {
    const box = el('type-multi');
    if (!box) return new Set(ALL_TYPES);
    const checked = Array.from(box.querySelectorAll('input[type="checkbox"]:checked')).map(cb => cb.value);
    return new Set(checked);
  }

  function syncTypeControls() {
    const selected = getSelectedTypes();
    const seg = el('type-seg');
    if (seg) {
      seg.querySelectorAll('.seg-btn').forEach(btn => {
        const t = btn.getAttribute('data-type');
        if (t === 'all') {
          btn.classList.toggle('active', selected.size === ALL_TYPES.length);
        } else {
          btn.classList.toggle('active', selected.has(t));
        }
      });
    }
    const hint = el('type-multi-hint');
    if (hint) hint.textContent = `已选 ${selected.size} / ${ALL_TYPES.length} 种`;
  }

  function setSelectedTypes(types) {
    const box = el('type-multi');
    if (!box) return;
    box.querySelectorAll('input[type="checkbox"]').forEach(cb => {
      cb.checked = types.has(cb.value);
    });
    syncTypeControls();
  }

  const TYPE_LABELS = {
    single: '单号', head: '字头', tail: '尾数', zodiac: '生肖', color: '波色',
    parity: '单双', size: '大小', union: '并集', intersection: '交集', dynamic: '临时现拼的', custom: '自定义'
  };
  const ANOMALY_LABELS = {
    rare: '只看"很久没出的"', hot: '只看"最近特别热的"', warm: '只看"最近有点热的"', 'not-rare': '其他的（不包括"很久没出的"）'
  };
  const FAVORITES_KEY = 'long-omission-favorites-v1';

  function loadFavorites() {
    try {
      return Core.normalizeFavoriteIds(window.localStorage.getItem(FAVORITES_KEY));
    } catch (e) {
      return [];
    }
  }

  function saveFavorites() {
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(state.favorites));
    } catch (e) { /* storage unavailable: favorites stay in-memory only */ }
  }

  function isFavorite(id) {
    return state.favorites.includes(id);
  }

  function updateModalFavBtn() {
    const btn = el('btn-modal-fav');
    if (!btn) return;
    const fav = state.modalItemId ? isFavorite(state.modalItemId) : false;
    btn.textContent = fav ? '★ 已收藏' : '☆ 收藏';
    btn.classList.toggle('is-fav', fav);
    btn.setAttribute('aria-pressed', fav ? 'true' : 'false');
  }

  function toggleFavorite(id) {
    if (!id) return;
    state.favorites = Core.toggleFavoriteId(state.favorites, id);
    saveFavorites();
    updateModalFavBtn();
    renderResults();
  }

  /* ---------- URL view state (shareable / refresh-safe links) ---------- */

  function collectViewState() {
    const selected = getSelectedTypes();
    const kminRaw = el('filter-k-min') ? el('filter-k-min').value.trim() : '';
    const kmaxRaw = el('filter-k-max') ? el('filter-k-max').value.trim() : '';
    const lagPanel = el('panel-lag');
    return {
      types: ALL_TYPES.filter(t => selected.has(t)),
      anomaly: el('filter-rare') ? el('filter-rare').value : 'all',
      sort: el('sort-by') ? el('sort-by').value : 'rareProb',
      q: el('search-text') ? el('search-text').value : '',
      kmin: kminRaw ? Number(kminRaw) : null,
      kmax: kmaxRaw ? Number(kmaxRaw) : null,
      hotWindow: state.hotWindow,
      dynamicN: state.dynamicN,
      extended: state.extendedSearch,
      favoritesOnly: state.favoritesOnly,
      tab: lagPanel && !lagPanel.classList.contains('hidden') ? 'lag' : 'omission',
      lag: state.lag
    };
  }

  function syncUrlState() {
    try {
      const qs = Core.encodeViewState(collectViewState());
      state.lastUrlHash = qs ? '#' + qs : '';
      history.replaceState(null, '', qs ? '#' + qs : location.pathname + location.search);
    } catch (e) { /* file:// or restricted contexts: URL sync is best-effort */ }
  }

  function showTab(tab, shouldRender) {
    const isLag = tab === 'lag';
    el('tab-omission').classList.toggle('active', !isLag);
    el('tab-lag').classList.toggle('active', isLag);
    el('panel-omission').classList.toggle('hidden', isLag);
    el('panel-lag').classList.toggle('hidden', !isLag);
    if (isLag && shouldRender !== false) renderLag();
  }

  function applyViewState(view) {
    setSelectedTypes(new Set(view.types));
    if (el('filter-rare')) el('filter-rare').value = view.anomaly;
    if (el('sort-by')) el('sort-by').value = view.sort;
    if (el('search-text')) el('search-text').value = view.q || '';
    if (el('filter-k-min')) el('filter-k-min').value = view.kmin === null || view.kmin === undefined ? '' : String(view.kmin);
    if (el('filter-k-max')) el('filter-k-max').value = view.kmax === null || view.kmax === undefined ? '' : String(view.kmax);
    const hw = el('hot-window');
    if (hw) hw.value = String(view.hotWindow);
    state.hotWindow = view.hotWindow;
    if (el('dynamic-n')) el('dynamic-n').value = String(view.dynamicN);
    state.dynamicN = view.dynamicN;
    const ext = el('toggle-extended-search');
    if (ext) ext.checked = Boolean(view.extended);
    state.extendedSearch = Boolean(view.extended);
    state.favoritesOnly = Boolean(view.favoritesOnly);
    state.lag = view.lag;
    if (el('lag-input')) el('lag-input').value = String(view.lag);
    updateLagPills();
    showTab(view.tab, false);
  }

  /* ---------- Preset views ---------- */

  const PRESETS = {
    'all': { types: ALL_TYPES, anomaly: 'all', sort: 'rareProb', favoritesOnly: false },
    'atomic-rare': { types: ['head', 'tail', 'zodiac', 'color', 'parity', 'size'], anomaly: 'rare', sort: 'rareProb', favoritesOnly: false },
    'hot': { types: ALL_TYPES, anomaly: 'hot', sort: 'hotP', favoritesOnly: false },
    'omission': { types: ALL_TYPES, anomaly: 'all', sort: 'omission', favoritesOnly: false },
    'cross': { types: ['union', 'intersection'], anomaly: 'all', sort: 'rareProb', favoritesOnly: false },
    'favorites': { types: ALL_TYPES, anomaly: 'all', sort: 'rareProb', favoritesOnly: true }
  };

  function sameTypeSet(a, b) {
    if (a.size !== b.length) return false;
    return b.every(t => a.has(t));
  }

  function currentPresetKey(selectedTypes, anomaly, sort) {
    for (const key of Object.keys(PRESETS)) {
      const p = PRESETS[key];
      if (p.anomaly === anomaly && p.sort === sort && p.favoritesOnly === state.favoritesOnly && sameTypeSet(selectedTypes, p.types)) {
        return key;
      }
    }
    return '';
  }

  function applyPreset(key) {
    const p = PRESETS[key];
    if (!p) return;
    setSelectedTypes(new Set(p.types));
    el('filter-rare').value = p.anomaly;
    el('sort-by').value = p.sort;
    state.favoritesOnly = p.favoritesOnly;
    el('search-text').value = '';
    el('filter-k-min').value = '';
    el('filter-k-max').value = '';
    state.showAllRows = false;
    renderResults();
  }

  function resetViewFilters() {
    applyPreset('all');
    const needRecompute = state.hotWindow !== 100 || state.extendedSearch;
    state.hotWindow = 100;
    const hw = el('hot-window');
    if (hw) hw.value = '100';
    state.extendedSearch = false;
    const ext = el('toggle-extended-search');
    if (ext) ext.checked = false;
    state.showAllRows = false;
    if (needRecompute) recomputeAll();
    renderResults();
  }

  function flashBtn(btn, text) {
    if (!btn) return;
    if (!btn.dataset.origText) btn.dataset.origText = btn.textContent;
    btn.textContent = text;
    setTimeout(() => { btn.textContent = btn.dataset.origText; }, 1600);
  }

  function exportCsv() {
    const btn = el('btn-export-csv');
    const filtered = getFilteredResults();
    if (!filtered.length) {
      flashBtn(btn, '无可导出结果');
      return;
    }
    const csv = Core.buildResultsCsv(filtered, state.allResults.length);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const latest = state.draws.length ? Core.getIssueId(state.draws[state.draws.length - 1]) : 'latest';
    a.href = url;
    a.download = `遗漏筛选-${latest}-近${state.hotWindow}期.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flashBtn(btn, '已导出 ✓');
  }

  async function copyViewLink() {
    syncUrlState();
    const btn = el('btn-copy-link');
    try {
      await navigator.clipboard.writeText(location.href);
      flashBtn(btn, '已复制链接 ✓');
    } catch (e) {
      window.prompt('复制下方链接分享当前视图：', location.href);
    }
  }

  /* ---------- Active filter chips ---------- */

  function renderActiveFilterChips(selectedTypes, anomaly, query, kMin, kMax) {
    const box = el('active-filters');
    if (!box) return;
    const chips = [];
    if (selectedTypes.size < ALL_TYPES.length) {
      const names = ALL_TYPES.filter(t => selectedTypes.has(t)).map(t => TYPE_LABELS[t] || t);
      chips.push({ key: 'types', label: selectedTypes.size === 0 ? '类型：未选任何类型' : `类型：${names.join('、')}（${selectedTypes.size}/${ALL_TYPES.length}）` });
    }
    if (state.favoritesOnly) chips.push({ key: 'favoritesOnly', label: '仅看收藏 ★' });
    if (anomaly && anomaly !== 'all') chips.push({ key: 'anomaly', label: ANOMALY_LABELS[anomaly] || anomaly });
    if (query) chips.push({ key: 'q', label: `搜索：“${query}”` });
    if ((kMin !== null && kMin !== undefined) || (kMax !== null && kMax !== undefined)) {
      chips.push({ key: 'k', label: `码数 k：${kMin === null || kMin === undefined ? '不限' : kMin} – ${kMax === null || kMax === undefined ? '不限' : kMax}` });
    }
    if (state.hotWindow !== 100) chips.push({ key: 'hotWindow', label: `看最近多少期：近 ${state.hotWindow} 期` });
    if (state.extendedSearch) chips.push({ key: 'extended', label: '扩展搜索：开着（波色/大小/单双也会拼进来）' });

    if (!chips.length) {
      box.innerHTML = '';
      box.classList.add('hidden');
      return;
    }
    box.innerHTML = '<span class="active-filters-label">当前筛选：</span>' + chips.map(c =>
      `<button type="button" class="filter-chip" data-clear="${escapeHtml(c.key)}" title="清除此项">${escapeHtml(c.label)} <span class="chip-x" aria-hidden="true">×</span></button>`
    ).join('') + '<button type="button" class="filter-chip filter-chip-all" data-clear="__all">清除全部↺</button>';
    box.classList.remove('hidden');
  }

  function clearFilterChip(key) {
    if (key === '__all') {
      resetViewFilters();
      return;
    }
    if (key === 'types') setSelectedTypes(new Set(ALL_TYPES));
    else if (key === 'favoritesOnly') state.favoritesOnly = false;
    else if (key === 'anomaly') el('filter-rare').value = 'all';
    else if (key === 'q') el('search-text').value = '';
    else if (key === 'k') { el('filter-k-min').value = ''; el('filter-k-max').value = ''; }
    else if (key === 'hotWindow') {
      state.hotWindow = 100;
      const hw = el('hot-window');
      if (hw) hw.value = '100';
      recomputeAll();
    } else if (key === 'extended') {
      state.extendedSearch = false;
      const ext = el('toggle-extended-search');
      if (ext) ext.checked = false;
      recomputeAll();
    }
    state.showAllRows = false;
    renderResults();
  }

  function effectiveRareProb(item) {
    return item && item.type === 'dynamic' ? Infinity : item.rareProb;
  }

  function el(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ballColorClass(n) {
    if (RED_SET.has(n)) return 'red';
    if (BLUE_SET.has(n)) return 'blue';
    return 'green';
  }

  function renderBall(n, sizeClass) {
    const cls = ballColorClass(Number(n));
    return `<span class="ball ${cls} ${sizeClass || ''}">${Core.pad2(n)}</span>`;
  }

  function fmtPct(p, digits) {
    if (!Number.isFinite(p)) return '-';
    const d = digits === undefined ? 3 : digits;
    return (p * 100).toFixed(d) + '%';
  }

  function fmtNum(v, digits) {
    if (v === null || v === undefined || !Number.isFinite(v)) return '-';
    const d = digits === undefined ? 1 : digits;
    return Number(v).toFixed(d);
  }

  function fmtOneInX(x) {
    if (!Number.isFinite(x)) return '∞';
    if (x >= 10000) return '约 1 in ' + Math.round(x).toLocaleString('en-US');
    if (x >= 100) return '约 1 in ' + Math.round(x);
    return '约 1 in ' + x.toFixed(1);
  }

  function fmtPValue(p) {
    if (!Number.isFinite(p)) return '-';
    if (p < 0.001) return p.toExponential(1);
    if (p < 0.01) return p.toFixed(3);
    if (p < 0.1) return p.toFixed(3);
    return p.toFixed(2);
  }

  function renderHotBadge(item) {
    const hot = item && item.hot;
    if (!hot) return '';
    if (item.type === 'dynamic') {
      return '<span class="badge badge-obs-selection">临时拼的，热度仅供看看</span>';
    }
    if (hot.isHot) return '<span class="badge badge-hot">最近特别热</span>';
    if (hot.isWarm) return '<span class="badge badge-warm">有点热</span>';
    return '';
  }

  function renderHotMatrixMini(item) {
    const m = item && item.hotMatrix;
    if (!m || !m.length || item.type === 'dynamic') return '';
    if (!m.some(h => h.isHot || h.isWarm)) return '';
    const parts = m.map(h => `${h.window}期 ${fmtNum(h.ratio, 1)}×${h.isHot ? '🔥' : ''}`).join(' · ');
    return `<span class="sub-human hot-mini" title="四个时间窗口的热度（近 30/50/100/200 期）">${parts}</span>`;
  }

  function renderHotCell(item) {
    const hot = item && item.hot;
    if (!hot) return '<span style="color:var(--muted);">-</span>';
    const badge = renderHotBadge(item);
    const detail = `${hot.hits}/${fmtNum(hot.expected, 1)} 次 · ${fmtNum(hot.ratio, 2)}×`;
    const pText = `p=${fmtPValue(hot.pValue)}`;
    const mini = renderHotMatrixMini(item);
    if (item.type === 'dynamic') {
      return `<span class="sub-human">${detail}<br/>临时拼的，仅供看看</span>`;
    }
    if (hot.isHot || hot.isWarm) {
      return `${badge}<span class="sub-human">${detail} · ${pText}</span>${mini}`;
    }
    return `<span class="sub-human">${detail} · ${pText}</span>${mini}`;
  }

  function setSyncPill(stateClass, text) {
    const pill = el('sync-status');
    pill.className = 'sync-pill ' + stateClass;
    pill.textContent = text;
  }

  function recomputeAll() {
    if (!state.draws.length) {
      state.allResults = [];
      return;
    }
    const singles = Core.buildSingleNumberGroups();
    const atomics = Core.buildAtomicGroups(state.zodiacMap);
    const pairwiseBase = state.extendedSearch
      ? atomics
      : atomics.filter(g => g.type === 'head' || g.type === 'tail' || g.type === 'zodiac');
    const pairwise = Core.buildPairwiseGroups(pairwiseBase, { minIntersection: 2, maxUnion: 30 });
    const dynamicGroup = Core.buildDynamicTopOmittedGroup(state.draws, state.dynamicN);

    const groups = [...singles, ...atomics, ...pairwise, dynamicGroup, ...state.customGroups];

    const dynamicSeries = Core.computeDynamicSeriesStats(state.draws, state.dynamicN);

    state.allResults = groups
      .map(g => {
        const stats = Core.computeGroupStats(state.draws, g);
        stats.obs = Core.assessObservability(g, stats);
        stats.hotMatrix = Core.computeHotMatrix(state.draws, g, [30, 50, 100, 200]);
        stats.hot = stats.hotMatrix.find(h => h.window === state.hotWindow)
          || Core.computeHotStats(state.draws, g, state.hotWindow);
        stats.hotObs = Core.assessHotness(g, stats.hot);
        if (g.type === 'dynamic') {
          stats.dynamicSeries = dynamicSeries;
        }
        return stats;
      })
      .sort((a, b) => {
        const pa = effectiveRareProb(a);
        const pb = effectiveRareProb(b);
        if (pa !== pb) return pa - pb;
        if (b.currentOmission !== a.currentOmission) return b.currentOmission - a.currentOmission;
        return a.k - b.k;
      });
  }

  function renderMeta() {
    const meta = el('data-meta');
    const row = el('latest-draw-row');
    const banner = el('stale-banner');

    if (!state.draws.length) {
      meta.innerHTML = '未读取到有效开奖数据。';
      row.innerHTML = '<span class="latest-label">上期开奖：—</span>';
      banner.classList.add('hidden');
      return;
    }

    const latest = state.draws[state.draws.length - 1];
    const normals = Core.getNormalNumbers(latest);
    const sp = Core.getSpecialNumber(latest);
    const spZ = Core.getSpecialZodiac(latest) || '';
    const issueId = Core.getIssueId(latest);

    meta.innerHTML = `数据截至 <strong>${escapeHtml(issueId)}</strong>（<strong>${escapeHtml(latest.date || '')}</strong>）· 共 <strong>${state.draws.length}</strong> 期 · ${escapeHtml(state.yearZodiac || '-')}年`;

    const normalBalls = normals.map((n, i) => `
      <span class="ball-with-pos">
        ${renderBall(n)}
        <span class="ball-pos">正${i + 1}</span>
      </span>
    `).join('');
    const specialBall = `
      <span class="ball-with-pos">
        <span class="ball-special-wrap">
          ${renderBall(sp)}
          <span class="ball-special-tag">特${spZ ? '·' + escapeHtml(spZ) : ''}</span>
        </span>
        <span class="ball-pos">特码</span>
      </span>
    `;
    row.innerHTML = `<span class="latest-label">上期开奖 · ${escapeHtml(issueId)} (${escapeHtml(latest.date || '')})</span>${normalBalls}<span class="plus-sep">+</span>${specialBall}`;

    // Stale data check
    if (latest.date) {
      const latestMs = Date.parse(latest.date + 'T00:00:00Z');
      const now = new Date();
      const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      const diffDays = Math.floor((todayUtcMs - latestMs) / 86400000);
      if (Number.isFinite(diffDays) && diffDays >= 2) {
        banner.textContent = `⚠ 数据已 ${diffDays} 天未更新（截至 ${latest.date}），可点击右上角“一键同步最新开奖”。`;
        banner.classList.remove('hidden');
      } else {
        banner.classList.add('hidden');
      }
    } else {
      banner.classList.add('hidden');
    }
  }

  function renderGuideExample() {
    const box = el('guide-example');
    if (!box) return;
    const atomicTypes = new Set(['head', 'tail', 'zodiac', 'color', 'parity', 'size']);
    const example = state.allResults
      .filter(x => atomicTypes.has(x.type))
      .slice()
      .sort((a, b) => a.rareProb - b.rareProb)[0];
    if (!example) return;
    box.innerHTML = `<strong>举个例子：</strong>${escapeHtml(example.name)}（${example.k} 个号码）已经 <strong>${example.currentOmission}</strong> 期没出了。按平均水平，它大概每 ${fmtNum(49 / example.k, 0)} 期出一次，所以等这么久确实少见；但下一期轮到它的机会还是 <strong>${example.k}/49</strong>，不会因为等得久就变大。`;
  }

  function renderKpis() {
    renderGuideExample();
    const totalSearched = state.allResults.length;
    const rareItems = state.allResults.filter(x => x.isRare99 && x.type !== 'dynamic');
    const atomicTypes = new Set(['head', 'tail', 'zodiac', 'color', 'parity', 'size']);
    const atomicRare = state.allResults.filter(x => atomicTypes.has(x.type) && x.isRare99);
    const atomicMeaningful = state.allResults.filter(x => atomicTypes.has(x.type) && x.obs && x.obs.level === 'meaningful');
    const hotItems = state.allResults.filter(x => x.hot && x.hot.isHot && x.type !== 'dynamic');
    const warmItems = state.allResults.filter(x => x.hot && x.hot.isWarm && x.type !== 'dynamic');
    // First-screen hero strictly prioritizes A-class predefined ongoing rare gaps, never dynamic TopN
    const top = atomicRare[0] || atomicMeaningful[0] || state.allResults.find(x => x.type !== 'dynamic' && x.type !== 'union' && x.type !== 'intersection') || state.allResults[0] || null;
    state.heroItem = top;

    el('kpi-rare-count').textContent = `${atomicRare.length} 个`;
    el('kpi-total-searched').textContent = `老早就分好的组里达到"很罕见"的（全部一共看了 ${totalSearched} 个组合）`;
    el('kpi-atomic-rare').textContent = `${atomicMeaningful.length} 个`;
    const hotCountEl = el('kpi-hot-count');
    if (hotCountEl) hotCountEl.textContent = `${hotItems.length} 个`;
    const hotSubEl = el('kpi-hot-sub');
    if (hotSubEl) hotSubEl.textContent = `还有 ${warmItems.length} 个"有点热" · 现在看近 ${state.hotWindow} 期`;
    const hotLabelEl = el('kpi-hot-label');
    if (hotLabelEl) hotLabelEl.innerHTML = `<span class="status-dot orange"></span>最近特别热的（近 ${state.hotWindow} 期）`;

    const heroCard = el('hero-card');
    if (top) {
      heroCard.classList.toggle('is-rare', top.isRare99);
      el('hero-badge-slot').innerHTML = renderStatusBadge(top);
      el('kpi-top-name').textContent = `${top.name}（${top.k} 码）`;
      el('hero-balls').innerHTML = top.numbers.map(n => renderBall(n, 'lg')).join('');
      el('hero-omit').textContent = `${top.currentOmission} 期`;
      el('hero-prob').textContent = fmtPct(top.rareProb, top.rareProb < 0.001 ? 3 : 2);
      el('hero-hitprob').textContent = `${fmtPct(top.hitProb, 1)} (${top.k}/49)`;
      el('hero-threshold').textContent = `${top.thresholdOmission} 期`;
      el('hero-footnote').innerHTML = `<strong>${escapeHtml(top.name)}</strong> 已经连续 <strong>${top.currentOmission}</strong> 期没出（${fmtOneInX(top.oneInX)} 才遇上一次这么久），上次出现在 ${top.lastHit ? `<strong>${escapeHtml(top.lastHit.issue)}</strong>（特码 ${Core.pad2(top.lastHit.special)}）` : '记录里还没出现过'}；但下一期轮到的机会还是 <strong>${top.k}/49（${fmtPct(top.hitProb, 1)}）</strong>，不会因为等得久就变大。`;

      el('kpi-top-omit').textContent = `${top.currentOmission} 期`;
      el('kpi-top-last').textContent = top.lastHit ? `上次 ${top.lastHit.issue}（${Core.pad2(top.lastHit.special)}）` : '记录里还没出现过';
      el('kpi-top-remain').textContent = top.isRare99 ? '已经很罕见了' : `${top.remainingToThreshold} 期`;
      el('kpi-top-next').textContent = `下一期机会还是 ${top.k}/49（${fmtPct(top.hitProb, 1)}），不会变大`;
    } else {
      heroCard.classList.remove('is-rare');
      el('hero-badge-slot').innerHTML = '';
      el('kpi-top-name').textContent = '-';
      el('hero-balls').innerHTML = '';
      el('hero-omit').textContent = '-';
      el('hero-prob').textContent = '-';
      el('hero-hitprob').textContent = '-';
      el('hero-threshold').textContent = '-';
      el('kpi-top-omit').textContent = '-';
      el('kpi-top-last').textContent = '-';
      el('kpi-top-remain').textContent = '-';
      el('kpi-top-next').textContent = '-';
    }
  }

  function getFilteredResults() {
    const selectedTypes = getSelectedTypes();
    const rareFilter = el('filter-rare').value;
    const kMinRaw = el('filter-k-min').value.trim();
    const kMaxRaw = el('filter-k-max').value.trim();
    const query = el('search-text').value.trim().toLowerCase();
    const sortBy = el('sort-by').value;

    const kMin = kMinRaw ? Number(kMinRaw) : null;
    const kMax = kMaxRaw ? Number(kMaxRaw) : null;

    const filtered = state.allResults.filter(item => {
      if (!selectedTypes.has(item.type)) return false;
      if (state.favoritesOnly && !isFavorite(item.id)) return false;
      if (rareFilter === 'rare' && (!item.isRare99 || item.type === 'dynamic')) return false;
      if (rareFilter === 'hot' && (!item.hot || !item.hot.isHot || item.type === 'dynamic')) return false;
      if (rareFilter === 'warm' && (!item.hot || !item.hot.isWarm || item.type === 'dynamic')) return false;
      if (rareFilter === 'not-rare' && item.isRare99) return false;
      if (kMin !== null && Number.isFinite(kMin) && item.k < kMin) return false;
      if (kMax !== null && Number.isFinite(kMax) && item.k > kMax) return false;
      if (query) {
        const numStr = item.numbers.map(Core.pad2).join(' ');
        const hay = (item.name + ' ' + item.typeLabel + ' ' + numStr).toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const pa = effectiveRareProb(a);
      const pb = effectiveRareProb(b);
      if (sortBy === 'omission') {
        if (b.currentOmission !== a.currentOmission) return b.currentOmission - a.currentOmission;
        return pa - pb;
      }
      if (sortBy === 'hotP') {
        const ha = a.hot ? a.hot.pValue : 1;
        const hb = b.hot ? b.hot.pValue : 1;
        if (ha !== hb) return ha - hb;
        return pa - pb;
      }
      if (sortBy === 'hotRatio') {
        const ra = a.hot ? a.hot.ratio : 0;
        const rb = b.hot ? b.hot.ratio : 0;
        if (rb !== ra) return rb - ra;
        return pa - pb;
      }
      if (sortBy === 'k') {
        if (a.k !== b.k) return a.k - b.k;
        return pa - pb;
      }
      if (pa !== pb) return pa - pb;
      return b.currentOmission - a.currentOmission;
    });
    return filtered;
  }

  function renderObsBadge(obs) {
    if (!obs) return '<span class="badge badge-obs-descriptive">仅供看看</span>';
    if (obs.level === 'meaningful') {
      return '<span class="badge badge-obs-meaningful">值得多留意</span>';
    }
    if (obs.level === 'selection-effect') {
      return '<span class="badge badge-obs-selection">只是筛出来的</span>';
    }
    return '<span class="badge badge-obs-descriptive">仅供看看</span>';
  }

  function renderStatusBadge(item) {
    if (item.type === 'dynamic') {
      return '<span class="badge badge-obs-selection">临时现拼的，仅供看看</span>';
    }
    if (item.isRare99) {
      return '<span class="badge badge-rare">很久没出了</span>';
    }
    if (item.rareProb < 0.05) {
      return `<span class="badge badge-near">离"很罕见"还差 ${item.remainingToThreshold} 期</span>`;
    }
    return `<span class="badge badge-normal">离"很罕见"还差 ${item.remainingToThreshold} 期</span>`;
  }

  function renderResults() {
    renderKpis();
    const selectedTypes = getSelectedTypes();
    const totalSearched = state.allResults.length;
    const totalRare = state.allResults.filter(x => x.isRare99 && x.type !== 'dynamic').length;
    const totalHot = state.allResults.filter(x => x.hot && x.hot.isHot && x.type !== 'dynamic').length;
    const totalWarm = state.allResults.filter(x => x.hot && x.hot.isWarm && x.type !== 'dynamic').length;
    const filtered = getFilteredResults();
    const rareFilterVal = el('filter-rare').value;
    const sortByVal = el('sort-by').value;

    const filterSig = [
      Array.from(selectedTypes).sort().join(','),
      rareFilterVal,
      sortByVal,
      el('filter-k-min').value.trim(),
      el('filter-k-max').value.trim(),
      el('search-text').value.trim(),
      state.dynamicN,
      state.customGroups.length,
      state.extendedSearch ? '1' : '0',
      state.hotWindow,
      state.favoritesOnly ? '1' : '0',
      state.favorites.length
    ].join('|');
    if (filterSig !== state.lastFilterSig) {
      state.lastFilterSig = filterSig;
      state.showAllRows = false;
    }

    el('summary-strip').innerHTML = `
      <span>一共看了 <strong>${totalSearched}</strong> 个组合，其中 <span class="count-rare">${totalRare}</span> 个"很久没出"、<strong style="color:#ea580c;">${totalHot}</strong> 个"最近特别热"（临时现拼的不算在内；现在显示 <strong>${filtered.length}</strong> 条）</span>
      <span style="color:var(--muted);font-size:0.78rem;">点任意一行看号码和详细说明 · 按 <kbd>/</kbd> 快速搜索</span>
    `;

    const qNow = el('search-text').value.trim();
    const kMinNow = el('filter-k-min').value.trim() ? Number(el('filter-k-min').value.trim()) : null;
    const kMaxNow = el('filter-k-max').value.trim() ? Number(el('filter-k-max').value.trim()) : null;
    renderActiveFilterChips(selectedTypes, rareFilterVal, qNow, kMinNow, kMaxNow);

    const favCountEl = el('fav-count');
    if (favCountEl) favCountEl.textContent = String(state.favorites.length);
    const presetKey = currentPresetKey(selectedTypes, rareFilterVal, sortByVal);
    document.querySelectorAll('#preset-views .preset-btn').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-preset') === presetKey);
    });
    const sortArrows = { rareProb: '↑', omission: '↓', hotP: '↑' };
    document.querySelectorAll('th[data-sort]').forEach(th => {
      const active = th.getAttribute('data-sort') === sortByVal;
      th.classList.toggle('sorted-th', active);
      const ind = th.querySelector('.sort-ind');
      if (ind) ind.textContent = active ? (sortArrows[sortByVal] || '') : '';
    });
    syncUrlState();

    const mcBanner = el('mc-banner');
    if (selectedTypes.has('union') || selectedTypes.has('intersection')) {
      const pairCount = state.allResults.filter(x => x.type === 'union' || x.type === 'intersection').length;
      const expected = (pairCount / 100).toFixed(1);
      mcBanner.innerHTML = `<strong>先提醒一句：</strong>两个组合拼起来的拼法一共有 <strong>${pairCount}</strong> 个。拼得越多，越容易碰巧筛到看起来特别冷的——就算纯靠运气，大概也会有 <strong>${expected}</strong> 个达到"很久没出"的程度。所以筛出来的只能看看，别当信号；拼法里的"特别热"也一样。`;
      mcBanner.classList.remove('hidden');
    } else {
      mcBanner.classList.add('hidden');
    }

    const hotBanner = el('hot-banner');
    if (hotBanner) {
      const showHotBanner = rareFilterVal === 'hot' || rareFilterVal === 'warm'
        || sortByVal === 'hotP' || sortByVal === 'hotRatio' || totalHot > 0;
      if (showHotBanner) {
        const hottest = state.allResults
          .filter(x => x.hot && x.type !== 'dynamic')
          .slice()
          .sort((a, b) => a.hot.pValue - b.hot.pValue)[0];
        const topText = hottest
          ? `最热的一个是 <strong>${escapeHtml(hottest.name)}</strong>：近 ${state.hotWindow} 期出了 ${hottest.hot.hits} 次，平时大概只会出 ${fmtNum(hottest.hot.expected, 1)} 次。`
          : '';
        hotBanner.innerHTML = `<strong>🔥 最近特别热提醒：</strong>近 <strong>${state.hotWindow}</strong> 期里，有 <strong>${totalHot}</strong> 个组合最近特别热、<strong>${totalWarm}</strong> 个有点热。${topText}这里的"热"只是说最近出得多，不代表下一期还会热，也不会因为热了就更难出——下一期机会始终是"号码个数/49"。另外，这次一共看了 ${totalSearched} 个组合，就算纯靠运气，也大概会有 ${fmtNum(totalSearched * 0.01, 1)} 个看起来特别热（这些组合彼此有重叠，只能大概对照一下），所以别只盯着榜首。`;
        hotBanner.classList.remove('hidden');
      } else {
        hotBanner.classList.add('hidden');
      }
    }

    const tbody = el('result-tbody');
    const loadMoreRow = el('load-more-row');
    const loadMoreBtn = el('btn-load-more');
    if (!filtered.length) {
      let emptyHint = '当前筛选条件下没有匹配的组合。';
      if (selectedTypes.size === 0) emptyHint = '尚未勾选任何组合类型，请在上方勾选至少一种类型。';
      else if (state.favoritesOnly && state.favorites.length === 0) emptyHint = '还没有收藏。点表格组合名前的 ☆ 即可加入收藏，再从「我的收藏」集中查看。';
      else if (rareFilterVal === 'hot' || rareFilterVal === 'warm') emptyHint = `最近 ${state.hotWindow} 期里还没有"特别热"的。可以把上面"看最近多少期"换成近 200 期，或者把排序换成"最近最热的靠前"，看看最热的几个。`;
      else if (rareFilterVal === 'rare') emptyHint = '现在没有组合达到"很久没出"的程度。可以放宽条件，或者点上面「老早就分好·很久没出的」预设（里面包括以前出现过特别长的空窗、最近已经出过了的组）。';
      tbody.innerHTML = `<tr><td colspan="9" class="empty-state">${emptyHint}</td></tr>`;
      if (loadMoreRow) loadMoreRow.classList.add('hidden');
      return;
    }

    const displayItems = state.showAllRows ? filtered : filtered.slice(0, 120);
    const remaining = filtered.length - displayItems.length;
    if (loadMoreRow && loadMoreBtn) {
      if (remaining > 0) {
        loadMoreBtn.textContent = `加载更多（还剩 ${remaining} 条）`;
        loadMoreRow.classList.remove('hidden');
      } else {
        loadMoreRow.classList.add('hidden');
      }
    }

    tbody.innerHTML = displayItems.map(item => {
      const isDyn = item.type === 'dynamic';
      const isFav = isFavorite(item.id);
      const ds = item.dynamicSeries;
      const pctBar = item.thresholdOmission > 0
        ? Math.min(100, Math.round((item.currentOmission / item.thresholdOmission) * 100))
        : 0;
      const lastHitText = item.lastHit
        ? `<strong>${escapeHtml(item.lastHit.issue)}</strong><span class="sub-human">${escapeHtml(item.lastHit.date || '')} · 特码 ${Core.pad2(item.lastHit.special)}</span>`
        : '<span style="color:var(--muted);">记录里还没出现过</span>';
      const probCell = isDyn
        ? `<span class="sub-human" style="font-size:0.76rem;">临时现拼的<br/>只能看看，没有规律</span>`
        : `<strong>${fmtPct(item.rareProb, item.rareProb < 0.001 ? 3 : 2)}</strong><span class="sub-human">${fmtOneInX(item.oneInX)}</span>`;
      const rowRareClass = (!isDyn && item.isRare99) ? 'is-rare' : '';
      const rowHotClass = (!isDyn && item.hot && item.hot.isHot) ? 'is-hot' : '';
      const rowClass = [rowRareClass, rowHotClass].filter(Boolean).join(' ');
      const rowMeta = isDyn && ds && ds.count > 0
        ? `临时拼的 · 在历史拼法里大约排第 ${ds.percentile} 百分位（越靠后等得越久）· 通常等 ${fmtNum(ds.median, 0)} 期左右`
        : `平均大概每 ${fmtNum(item.theoreticalMean, 0)} 期出一次 · 历史上最久等过 ${item.gapStats.max ?? '-'} 期`;
      const omitInner = isDyn
        ? `<strong>${item.currentOmission}</strong> 期`
        : `<strong>${item.currentOmission}</strong> 期
            <div class="progress-track" title="等满 ${item.thresholdOmission} 期就算很罕见">
              <div class="progress-fill ${rowRareClass}" style="width:${pctBar}%"></div>
            </div>`;

      return `
        <tr class="${rowClass}" data-id="${escapeHtml(item.id)}" tabindex="0">
          <td>
            <button type="button" class="fav-btn${isFav ? ' is-fav' : ''}" data-fav="${escapeHtml(item.id)}" aria-pressed="${isFav ? 'true' : 'false'}" aria-label="${isFav ? '取消收藏' : '收藏该组合'}" title="${isFav ? '取消收藏' : '加入收藏'}">${isFav ? '★' : '☆'}</button>
            <span class="row-name">${escapeHtml(item.name)}</span>
            <span class="badge badge-type">${escapeHtml(item.typeLabel)}</span>
            <div class="row-meta">${rowMeta}</div>
          </td>
          <td>${renderObsBadge(item.obs)}${renderHotBadge(item)}</td>
          <td class="num">${item.k}</td>
          <td class="num omit-cell">${omitInner}</td>
          <td class="num">${probCell}</td>
          <td class="num">
            ${fmtPct(item.hitProb, 1)}
            <span class="sub-human">${item.k}/49</span>
          </td>
          <td>${renderStatusBadge(item)}</td>
          <td class="num">${renderHotCell(item)}</td>
          <td>${lastHitText}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.fav-btn').forEach(btn => {
      const favHandler = e => {
        e.stopPropagation();
        toggleFavorite(btn.getAttribute('data-fav'));
      };
      btn.addEventListener('click', favHandler);
      btn.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      });
    });

    tbody.querySelectorAll('tr[data-id]').forEach(row => {
      const handler = () => {
        const found = state.allResults.find(r => r.id === row.getAttribute('data-id'));
        if (found) openModal(found);
      };
      row.addEventListener('click', handler);
      row.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handler();
        }
      });
    });
  }

  function computeHotBuckets(item) {
    const hot = item && item.hot;
    if (!hot || !state.draws.length) return null;
    const w = hot.window;
    const recent = state.draws.slice(-w);
    const bucketCount = 10;
    const size = Math.ceil(w / bucketCount);
    const numSet = new Set(item.numbers || []);
    const useZodiac = item.type === 'zodiac' && Boolean(item.zodiacName);
    const buckets = [];
    for (let i = 0; i < bucketCount; i++) {
      const slice = recent.slice(i * size, (i + 1) * size);
      let hits = 0;
      for (const d of slice) {
        let isHit = false;
        if (useZodiac) {
          isHit = Core.getSpecialZodiac(d) === item.zodiacName;
        } else {
          const sp = Core.getSpecialNumber(d);
          isHit = sp !== null && numSet.has(sp);
        }
        if (isHit) hits++;
      }
      buckets.push(hits);
    }
    return { buckets, size, perExpected: hot.expected / bucketCount, window: w };
  }

  function renderHotMatrixTable(item) {
    const m = item && item.hotMatrix;
    if (!m || !m.length) return '';
    const isDyn = item.type === 'dynamic';
    const rows = m.map(h => {
      const isCurrent = !isDyn && h.window === item.hot.window;
      const adj = Core.bonferroniAdjustedP(h.pValue, state.allResults.length);
      let badge;
      if (isDyn) badge = '<span style="color:var(--muted);">仅观察</span>';
      else if (h.isHot) badge = '<span class="badge badge-hot">最近特别热</span>';
      else if (h.isWarm) badge = '<span class="badge badge-warm">有点热</span>';
      else badge = '<span style="color:var(--muted);">—</span>';
      return `<tr class="${isCurrent ? 'matrix-current' : ''}">` +
        `<td>近 ${h.window} 期${isCurrent ? '（当前）' : ''}</td>` +
        `<td class="num">${h.hits}</td><td class="num">${fmtNum(h.expected, 1)}</td>` +
        `<td class="num">${fmtNum(h.ratio, 2)}×</td><td class="num">${fmtPValue(h.pValue)}</td>` +
        `<td class="num">${fmtPValue(adj)}</td><td>${badge}</td></tr>`;
    }).join('');
    return `<div class="hot-matrix-wrap"><h5>四个时间窗口一起看（近 30 / 50 / 100 / 200 期）</h5>` +
      `<div class="table-scroll matrix-scroll"><table class="data-table matrix-table"><thead><tr>` +
      `<th>时间段</th><th class="num">实际出了</th><th class="num">平时大概出</th><th class="num">比平时多几倍</th><th class="num">有多反常</th><th class="num">校正后有多反常</th><th>提示</th>` +
      `</tr></thead><tbody>${rows}</tbody></table></div>` +
      `<p class="hot-matrix-cap">四个时间段摆在一起看：只在一段里特别多、其他段很平常，往往是刚好挑中了"热闹的那一段"；四段都多才值得多看两眼，但下一期还是不预测。</p></div>`;
  }

  function renderGapDistributionHtml(item) {
    if (!item || item.type === 'dynamic') return '';
    const dist = Core.buildGapDistribution(item.completedGaps || [], item.k, item.currentOmission);
    if (!dist || dist.totalGaps < 2) {
      return `<div class="detail-section"><h4>以前等多久才又出（跟平均情况比）</h4><p style="margin:0;font-size:0.84rem;color:var(--muted);">已经结束的空窗还不到 2 段，画不出分布图。</p></div>`;
    }
    const W = 560;
    const H = 196;
    const padL = 36;
    const padR = 12;
    const padT = 18;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxV = Math.max(1, ...dist.buckets.map(b => Math.max(b.actual, b.expected)));
    const y = v => padT + plotH - (v / maxV) * plotH;
    const slot = plotW / dist.buckets.length;
    const barW = Math.max(4, slot * 0.3);
    const step = slot * 0.05;
    const centers = [];
    const bars = dist.buckets.map((b, i) => {
      const cx = padL + i * slot + slot / 2;
      centers.push(cx);
      const ax = cx - barW - step / 2;
      const ex = cx + step / 2;
      const ay = y(b.actual);
      const ey = y(b.expected);
      return `<rect x="${ax.toFixed(1)}" y="${ay.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, padT + plotH - ay).toFixed(1)}" rx="2" fill="#2563eb"></rect>` +
        `<rect x="${ex.toFixed(1)}" y="${ey.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, padT + plotH - ey).toFixed(1)}" rx="2" fill="#f59e0b" opacity="0.88"></rect>` +
        `<text x="${cx.toFixed(1)}" y="${(padT + plotH + 13).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="#64748b">${escapeHtml(b.label)}</text>`;
    }).join('');
    const maxLabel = fmtNum(maxV, Number.isInteger(maxV) ? 0 : 1);
    let marker = '';
    if (dist.currentBucketIndex >= 0) {
      const cx = centers[dist.currentBucketIndex];
      const lx = Math.max(padL + 34, Math.min(W - padR - 34, cx));
      marker = `<line x1="${cx.toFixed(1)}" y1="${padT}" x2="${cx.toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" stroke="#dc2626" stroke-width="1.5" stroke-dasharray="4 3"></line>` +
        `<text x="${lx.toFixed(1)}" y="${(padT - 5).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#dc2626">当前 ${dist.currentOmission} 期</text>`;
    }
    const svg = `<svg class="gap-dist-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="以前的空窗分布和平均情况对比">` +
      `<text x="2" y="${padT + 8}" font-size="10" fill="#94a3b8">${maxLabel}</text>` +
      `<text x="18" y="${padT + plotH}" font-size="10" fill="#94a3b8">0</text>` +
      `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#cbd5e1" stroke-width="1"></line>` +
      bars + marker + `</svg>`;
    return `<div class="detail-section"><h4>以前等多久才又出（跟平均情况比）</h4>${svg}` +
      `<p class="gap-dist-cap"><span class="legend-swatch legend-actual"></span>实际（以前已经发生的 ${dist.totalGaps} 段空窗）` +
      `<span class="legend-swatch legend-expected"></span>按平均水平大概该是这样（每期机会 ${fmtPct(dist.hitProb, 1)}）` +
      `· 横轴是"空了多少期"，红虚线是现在这段还没等完的等待（${dist.currentOmission} 期，没算进左边的柱子）。不管以前等了多久，下一期机会都还是 ${item.k}/49。</p></div>`;
  }

  function renderHotTrendHtml(item) {
    const data = computeHotBuckets(item);
    if (!data) return '';
    const { buckets, size, perExpected, window } = data;
    const W = 560;
    const H = 132;
    const padL = 30;
    const padR = 10;
    const padT = 14;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxV = Math.max(1, perExpected, ...buckets);
    const y = v => padT + plotH - (v / maxV) * plotH;
    const slot = plotW / buckets.length;
    const barW = Math.max(8, slot * 0.62);
    const bars = buckets.map((hits, i) => {
      const x = padL + i * slot + (slot - barW) / 2;
      const top = y(hits);
      const fill = hits > perExpected ? '#ea580c' : '#94a3b8';
      const cx = x + barW / 2;
      return `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, padT + plotH - top).toFixed(1)}" rx="3" fill="${fill}"></rect>` +
        `<text x="${cx.toFixed(1)}" y="${(top - 3).toFixed(1)}" text-anchor="middle" font-size="10" fill="#475569">${hits}</text>`;
    }).join('');
    const expLine = `<line x1="${padL}" y1="${y(perExpected).toFixed(1)}" x2="${W - padR}" y2="${y(perExpected).toFixed(1)}" stroke="#334155" stroke-width="1.5" stroke-dasharray="5 4"></line>`;
    const maxLabel = fmtNum(maxV, Number.isInteger(maxV) ? 0 : 1);
    const svg = `<svg class="hot-trend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="近 ${window} 期分 10 桶命中次数趋势">` +
      `<text x="2" y="${padT + 8}" font-size="10" fill="#94a3b8">${maxLabel}</text>` +
      `<text x="14" y="${padT + plotH}" font-size="10" fill="#94a3b8">0</text>` +
      bars + expLine +
      `<text x="${(padL + slot / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#94a3b8">最早</text>` +
      `<text x="${(padL + plotW - slot / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#94a3b8">最近</text>` +
      `</svg>`;
    return `<div class="hot-trend-wrap">${svg}<p class="hot-trend-cap">把近 ${window} 期分成 10 小段（每段 ${size} 期）：柱子是每段实际出了几次，虚线是平时大概的次数（每段约 ${fmtNum(perExpected, 1)} 次），橙色表示这段比平时多。看看它是每段都多，还是只有最近几段突然多。</p></div>`;
  }

  function openModal(item) {
    const isDyn = item.type === 'dynamic';
    const ds = item.dynamicSeries;
    el('modal-title').textContent = `${item.name}（${item.k} 码）`;
    state.modalItemId = item.id;
    updateModalFavBtn();
    const ballsHtml = item.numbers.map(n => renderBall(n, 'sm')).join('');
    const gap = item.gapStats;
    const lcg = item.lastCompletedGap;

    const lcgHtml = isDyn
      ? `<p style="margin:0;font-size:0.84rem;color:var(--text-secondary);">这是"现挑最久没出的号码"临时拼的，每期拼法都会变，所以不能拿固定组合的等待历史来比。${ds && ds.count > 0 ? `历史上这样拼过 <strong>${ds.count}</strong> 次：现在等了 <strong>${ds.current}</strong> 期（大约排在第 <strong>${ds.percentile}</strong> 百分位，越靠后等得越久），通常等 <strong>${fmtNum(ds.median, 0)}</strong> 期左右，范围 <strong>${ds.min}–${ds.max}</strong> 期。` : ''}</p>`
      : (lcg
        ? `<ul class="timeline">
            <li class="gap-item"><strong>上一次出现</strong> ${escapeHtml(lcg.startIssue)} ${renderBall(lcg.startSpecial, 'sm')}</li>
            <li class="gap-item">空了 <strong>${lcg.gapLength} 期</strong>才又出现</li>
            <li class="gap-item"><strong>这次又出现</strong> ${escapeHtml(lcg.endIssue)}（${escapeHtml(lcg.endDate || '')}） ${renderBall(lcg.endSpecial, 'sm')}</li>
          </ul>`
        : '<p style="margin:0;color:var(--muted);font-size:0.84rem;">当前数据范围内不足 2 次命中，暂无完整空窗。</p>');

    const hitsHtml = item.recentHits.length
      ? `<ul class="timeline">${item.recentHits.map(h => `
          <li>
            <strong>${escapeHtml(h.issue)}</strong>
            <span style="color:var(--muted);">${escapeHtml(h.date || '')}</span>
            ${renderBall(h.special, 'sm')}
            <span style="color:var(--muted);font-size:0.78rem;">${escapeHtml(h.zodiac || '')}</span>
          </li>
        `).join('')}</ul>`
      : '<p style="margin:0;color:var(--muted);font-size:0.84rem;">还没有出现过</p>';

    const metricsHtml = isDyn && ds && ds.count > 0
      ? `<div class="kpi-grid" style="margin-top:12px;margin-bottom:0;">
          <div class="kpi-card">
            <div class="kpi-label">已经等了多少期</div>
            <div class="kpi-value">${item.currentOmission}</div>
            <div class="kpi-sub">临时拼的组合，没有"达标"这回事</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">在历史里排第几</div>
            <div class="kpi-value" style="font-size:1.02rem;">约第 ${ds.percentile} 百分位</div>
            <div class="kpi-sub">一共看了 ${ds.count} 次拼法 · 一半的等待比 ${fmtNum(ds.median, 0)} 期短</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">历史上等待的时间范围</div>
            <div class="kpi-value" style="font-size:1.02rem;">${ds.min}–${ds.max} 期</div>
            <div class="kpi-sub">通常等 ${fmtNum(ds.median, 0)} 期左右 · 现在等了 ${ds.current} 期</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">下一期机会</div>
            <div class="kpi-value" style="font-size:1.05rem;">${fmtPct(item.hitProb, 1)}</div>
            <div class="kpi-sub">${item.k}/49（不变）</div>
          </div>
        </div>`
      : `<div class="kpi-grid" style="margin-top:12px;margin-bottom:0;">
          <div class="kpi-card">
            <div class="kpi-label">已经等了多少期</div>
            <div class="kpi-value ${item.isRare99 ? 'rare-num' : ''}">${item.currentOmission}</div>
            <div class="kpi-sub">等满 ${item.thresholdOmission} 期就算很罕见</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">等这么久有多罕见</div>
            <div class="kpi-value ${item.isRare99 ? 'rare-num' : ''}" style="font-size:1.05rem;">${fmtPct(item.rareProb, 3)}</div>
            <div class="kpi-sub">${fmtOneInX(item.oneInX)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">下一期机会</div>
            <div class="kpi-value" style="font-size:1.05rem;">${fmtPct(item.hitProb, 1)}</div>
            <div class="kpi-sub">${item.k}/49（不变）</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">以前平均等多久才又出</div>
            <div class="kpi-value" style="font-size:1.05rem;">${fmtNum(gap.mean)}</div>
            <div class="kpi-sub">一半的等待比 ${fmtNum(gap.median)} 期短 · 最长等过 ${gap.max ?? '-'}</div>
          </div>
        </div>`;

    const hot = item.hot;
    const hotObs = item.hotObs;
    const hotSectionHtml = hot ? `
      <div class="detail-section">
        <h4>最近热不热（近 ${hot.window} 期） ${renderHotBadge(item)}</h4>
        <p style="margin:0 0 10px;font-size:0.84rem;color:var(--text-secondary);">${escapeHtml(hotObs ? hotObs.reason : '')}</p>
        <div class="kpi-grid" style="margin:0;">
          <div class="kpi-card">
            <div class="kpi-label">实际出了几次 / 平时大概几次</div>
            <div class="kpi-value" style="font-size:1.05rem;">${hot.hits} / ${fmtNum(hot.expected, 1)}</div>
            <div class="kpi-sub">按平均水平，近 ${hot.window} 期大概会出 ${fmtNum(hot.expected, 1)} 次</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">比平时多几倍</div>
            <div class="kpi-value" style="font-size:1.05rem;color:${hot.isHot ? '#ea580c' : 'inherit'};">${fmtNum(hot.ratio, 2)}×</div>
            <div class="kpi-sub">这段时间里它占全部开奖的 ${fmtPct(hot.observedRate, 1)}，平时大概只占 ${fmtPct(hot.expectedRate, 1)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">有多反常（p 值，越小越反常）</div>
            <div class="kpi-value" style="font-size:1.05rem;color:${hot.isHot ? '#ea580c' : 'inherit'};">${fmtPValue(hot.pValue)}</div>
            <div class="kpi-sub">纯靠运气也碰上这么多次的可能性约 ${fmtPValue(hot.pValue)}，越小越反常</div>
            <div class="kpi-sub">注意：一共看了 ${state.allResults.length} 个组合，总有几个碰巧反常。把这个总数算进去后大约是 ${fmtPValue(Core.bonferroniAdjustedP(hot.pValue, state.allResults.length))}，越小越反常</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">下一期机会（不变）</div>
            <div class="kpi-value" style="font-size:1.05rem;">${fmtPct(item.hitProb, 1)}</div>
            <div class="kpi-sub">${item.k}/49 · 热了也不会变大</div>
          </div>
        </div>
        ${renderHotMatrixTable(item)}
        ${renderHotTrendHtml(item)}
      </div>` : '';

    el('modal-body').innerHTML = `
      <div class="detail-section" style="margin-top:0;padding-top:0;border-top:none;">
        <h4>怎么看这个组合 ${renderObsBadge(item.obs)}</h4>
        <p style="margin:0;font-size:0.84rem;color:var(--text-secondary);">${escapeHtml(item.obs ? item.obs.reason : '')}</p>
      </div>

      ${hotSectionHtml}

      <div class="detail-section">
        <h4>都有这些号码</h4>
        <div class="ball-grid">${ballsHtml}</div>
      </div>

      ${metricsHtml}

      ${renderGapDistributionHtml(item)}

      <div class="detail-section">
        <h4>${isDyn ? '临时拼的组合说明' : '上一次"等了多久才又出现"'}</h4>
        ${lcgHtml}
      </div>

      <div class="detail-section">
        <h4>最近 5 次出现的时间</h4>
        ${hitsHtml}
      </div>
    `;

    el('detail-modal').classList.remove('hidden');
  }

  function closeModal() {
    el('detail-modal').classList.add('hidden');
  }

  function renderLag() {
    const res = Core.computeLagFlatMatch(state.draws, state.lag);
    const obs = Core.assessObservability({ type: 'lag', lag: res.lag }, res);
    const box = el('lag-result');
    const gap = res.gapStats;
    const hitsHtml = res.recentHits.length
      ? `<ul class="timeline">${res.recentHits.map(h => `
          <li>
            <strong>${escapeHtml(h.issue)}</strong>
            <span style="color:var(--muted);">${escapeHtml(h.date || '')}</span>
            ${renderBall(h.special, 'sm')}
            <span style="color:var(--muted);font-size:0.78rem;">这期的特码来自 ${escapeHtml(h.sourceIssue)} 那期的平码（隔 ${res.lag} 期）</span>
          </li>
        `).join('')}</ul>`
      : '<p style="margin:0;color:var(--muted);font-size:0.84rem;">还没有出现过</p>';

    box.innerHTML = `
      <div class="mc-banner">
        <strong>怎么看：</strong>${renderObsBadge(obs)} ${escapeHtml(obs.reason)}
      </div>
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">已经连续多少期没发生了</div>
          <div class="kpi-value">${res.currentOmission} 期</div>
          <div class="kpi-sub">一共有 ${res.eligibleDraws} 期可以对比</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">历史上发生的占比</div>
          <div class="kpi-value" style="font-size:1.1rem;">${fmtPct(res.hitRate, 2)}</div>
          <div class="kpi-sub">一共发生过 ${res.hitCount} 次</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">每隔多久发生一次</div>
          <div class="kpi-value" style="font-size:1.1rem;">${fmtNum(gap.mean)} / ${fmtNum(gap.median)}</div>
          <div class="kpi-sub">一共 ${gap.count} 段</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">历史上等最久的一次</div>
          <div class="kpi-value">${gap.max ?? '-'} 期</div>
          <div class="kpi-sub">随机情况下大概每 8 期有 1 次（6/49，约 12.2%）</div>
        </div>
      </div>
      <div class="card">
        <h2>隔 ${res.lag} 期那次的平码里有特码 · 最近几次的时间</h2>
        ${hitsHtml}
      </div>
    `;
    syncUrlState();
  }

  function bindEvents() {
    el('tab-omission').addEventListener('click', () => {
      showTab('omission');
    });

    el('tab-lag').addEventListener('click', () => {
      showTab('lag');
    });

    el('type-seg').querySelectorAll('.seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = btn.getAttribute('data-type');
        if (t === 'all') {
          setSelectedTypes(new Set(ALL_TYPES));
        } else {
          const next = getSelectedTypes();
          if (next.has(t)) next.delete(t);
          else next.add(t);
          setSelectedTypes(next);
        }
        renderResults();
      });
    });

    const typeMulti = el('type-multi');
    if (typeMulti) {
      typeMulti.addEventListener('change', () => {
        syncTypeControls();
        renderResults();
      });
    }
    const btnTypeAll = el('btn-type-all');
    if (btnTypeAll) {
      btnTypeAll.addEventListener('click', () => {
        setSelectedTypes(new Set(ALL_TYPES));
        renderResults();
      });
    }
    const btnTypeClear = el('btn-type-clear');
    if (btnTypeClear) {
      btnTypeClear.addEventListener('click', () => {
        setSelectedTypes(new Set());
        renderResults();
      });
    }

    const hotWindowSel = el('hot-window');
    if (hotWindowSel) {
      hotWindowSel.addEventListener('change', () => {
        state.hotWindow = Number(hotWindowSel.value) || 100;
        state.showAllRows = false;
        recomputeAll();
        renderResults();
      });
    }

    ['filter-rare', 'sort-by', 'filter-k-min', 'filter-k-max', 'search-text'].forEach(id => {
      el(id).addEventListener('input', renderResults);
      el(id).addEventListener('change', renderResults);
    });

    el('dynamic-n').addEventListener('change', () => {
      const n = Math.max(3, Math.min(15, Number(el('dynamic-n').value) || 7));
      el('dynamic-n').value = n;
      state.dynamicN = n;
      recomputeAll();
      renderResults();
    });

    el('btn-add-custom').addEventListener('click', () => {
      const raw = el('custom-input').value.trim();
      const group = Core.buildCustomGroup(raw);
      if (!group) {
        alert('请输入 1–49 之间的有效号码，用空格或逗号分隔。');
        return;
      }
      if (!state.customGroups.some(g => g.id === group.id)) {
        state.customGroups.push(group);
      }
      el('custom-input').value = '';
      setSelectedTypes(new Set(['custom']));
      recomputeAll();
      renderResults();
    });

    el('btn-calc-lag').addEventListener('click', () => {
      const v = Math.max(1, Math.min(5, Number(el('lag-input').value) || 1));
      el('lag-input').value = v;
      state.lag = v;
      updateLagPills();
      renderLag();
    });

    el('lag-presets').querySelectorAll('.pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const v = Number(btn.getAttribute('data-lag'));
        state.lag = v;
        el('lag-input').value = v;
        updateLagPills();
        renderLag();
      });
    });

    const loadMoreBtn = el('btn-load-more');
    if (loadMoreBtn) {
      loadMoreBtn.addEventListener('click', () => {
        state.showAllRows = true;
        renderResults();
      });
    }

    const extToggle = el('toggle-extended-search');
    if (extToggle) {
      extToggle.addEventListener('change', () => {
        state.extendedSearch = Boolean(extToggle.checked);
        state.showAllRows = false;
        recomputeAll();
        renderResults();
      });
    }

    const presetViews = el('preset-views');
    if (presetViews) {
      presetViews.addEventListener('click', e => {
        const btn = e.target.closest('[data-preset]');
        if (btn) applyPreset(btn.getAttribute('data-preset'));
      });
    }

    const activeFiltersBox = el('active-filters');
    if (activeFiltersBox) {
      activeFiltersBox.addEventListener('click', e => {
        const chip = e.target.closest('[data-clear]');
        if (chip) clearFilterChip(chip.getAttribute('data-clear'));
      });
    }

    const btnCopyLink = el('btn-copy-link');
    if (btnCopyLink) btnCopyLink.addEventListener('click', copyViewLink);
    const btnExportCsv = el('btn-export-csv');
    if (btnExportCsv) btnExportCsv.addEventListener('click', exportCsv);
    const btnResetFilters = el('btn-reset-filters');
    if (btnResetFilters) btnResetFilters.addEventListener('click', resetViewFilters);

    document.querySelectorAll('th[data-sort]').forEach(th => {
      const goSort = () => {
        el('sort-by').value = th.getAttribute('data-sort');
        state.showAllRows = false;
        renderResults();
      };
      th.addEventListener('click', goSort);
      th.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          goSort();
        }
      });
    });

    const btnModalFav = el('btn-modal-fav');
    if (btnModalFav) {
      btnModalFav.addEventListener('click', () => {
        if (state.modalItemId) toggleFavorite(state.modalItemId);
      });
    }

    window.addEventListener('hashchange', () => {
      if (location.hash === state.lastUrlHash) return;
      applyViewState(Core.decodeViewState(location.hash));
      recomputeAll();
      renderResults();
      if (!el('panel-lag').classList.contains('hidden')) renderLag();
    });

    el('btn-hero-detail').addEventListener('click', () => {
      if (state.heroItem) openModal(state.heroItem);
    });

    el('modal-close').addEventListener('click', closeModal);
    el('detail-modal').addEventListener('click', evt => {
      if (evt.target === el('detail-modal')) closeModal();
    });
    document.addEventListener('keydown', evt => {
      if (evt.key === 'Escape' && !el('detail-modal').classList.contains('hidden')) {
        closeModal();
      }
    });

    document.addEventListener('keydown', evt => {
      if (evt.key !== '/') return;
      const t = evt.target;
      const tag = t && t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
      evt.preventDefault();
      if (!el('panel-lag').classList.contains('hidden')) showTab('omission');
      const search = el('search-text');
      search.focus();
      search.select();
    });
  }

  function updateLagPills() {
    el('lag-presets').querySelectorAll('.pill').forEach(btn => {
      btn.classList.toggle('active', Number(btn.getAttribute('data-lag')) === state.lag);
    });
  }

  async function syncFromRemote() {
    const btn = el('btn-sync-now');
    btn.disabled = true;
    btn.textContent = '同步中...';
    setSyncPill('state-syncing', '正在同步...');

    try {
      const resp = await fetch(`${REMOTE_DRAWS_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const incoming = await resp.json();
      const result = Core.mergeDraws(state.localPayload || state.draws, incoming);

      const notes = [];
      if (result.conflicts.length > 0) {
        notes.push(`冲突 ${result.conflicts.length} 期已跳过`);
      }
      if (result.skippedGaps.length > 0) {
        notes.push(`缺口 ${result.skippedGaps.length} 期已跳过`);
      }

      if (result.changed) {
        state.localPayload = result.payload;
        state.draws = Core.normalizeDraws(result.payload);
        const derived = Core.deriveZodiacMap(state.draws);
        state.yearZodiac = derived.yearZodiac;
        state.zodiacMap = derived.map;
        renderMeta();
        recomputeAll();
        renderResults();
        if (!el('panel-lag').classList.contains('hidden')) renderLag();
        setSyncPill(notes.length ? 'state-warn' : 'state-ok', `已新增 ${result.added.length} 期` + (notes.length ? `（${notes.join('，')}）` : ''));
      } else if (notes.length > 0) {
        setSyncPill('state-warn', `保留本地（${notes.join('，')}）`);
      } else {
        setSyncPill('state-idle', `已是最新（${result.payload.latestId}）`);
      }
    } catch (err) {
      setSyncPill('state-error', `同步失败：${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = '一键同步最新开奖';
    }
  }

  async function init() {
    state.favorites = loadFavorites();
    bindEvents();
    applyViewState(Core.decodeViewState(location.hash));
    syncTypeControls();
    el('btn-sync-now').addEventListener('click', syncFromRemote);
    try {
      const resp = await fetch(`data/draws.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      state.localPayload = data;
      state.draws = Core.normalizeDraws(data);
      const derived = Core.deriveZodiacMap(state.draws);
      state.yearZodiac = derived.yearZodiac;
      state.zodiacMap = derived.map;
      renderMeta();
      recomputeAll();
      renderResults();
      if (!el('panel-lag').classList.contains('hidden')) renderLag();
    } catch (err) {
      el('data-meta').innerHTML = `<span style="color:var(--danger);">读取 data/draws.json 失败：${escapeHtml(err.message)}</span>`;
      el('result-tbody').innerHTML = '<tr><td colspan="9" class="empty-state">请通过本地 HTTP 服务打开本页面。</td></tr>';
    }
  }

  init();
})();
