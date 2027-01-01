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
    parity: '单双', size: '大小', union: '并集', intersection: '交集', dynamic: '动态TopN', custom: '自定义'
  };
  const ANOMALY_LABELS = {
    rare: '仅看冷罕见 <1%', hot: '仅看过热异常 p<1%', warm: '仅看偏热 p<5%', 'not-rare': '仅看未达标（非冷罕见）'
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
    if (state.hotWindow !== 100) chips.push({ key: 'hotWindow', label: `热度窗口：近 ${state.hotWindow} 期` });
    if (state.extendedSearch) chips.push({ key: 'extended', label: '扩展搜索：开（波色/大小/单双参与并集交集）' });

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
      return '<span class="badge badge-obs-selection">热度仅观察</span>';
    }
    if (hot.isHot) return '<span class="badge badge-hot">过热异常</span>';
    if (hot.isWarm) return '<span class="badge badge-warm">偏热</span>';
    return '';
  }

  function renderHotMatrixMini(item) {
    const m = item && item.hotMatrix;
    if (!m || !m.length || item.type === 'dynamic') return '';
    if (!m.some(h => h.isHot || h.isWarm)) return '';
    const parts = m.map(h => `${h.window}期 ${fmtNum(h.ratio, 1)}×${h.isHot ? '🔥' : ''}`).join(' · ');
    return `<span class="sub-human hot-mini" title="多窗口热度倍率（30/50/100/200期）">${parts}</span>`;
  }

  function renderHotCell(item) {
    const hot = item && item.hot;
    if (!hot) return '<span style="color:var(--muted);">-</span>';
    const badge = renderHotBadge(item);
    const detail = `${hot.hits}/${fmtNum(hot.expected, 1)} 次 · ${fmtNum(hot.ratio, 2)}×`;
    const pText = `p=${fmtPValue(hot.pValue)}`;
    const mini = renderHotMatrixMini(item);
    if (item.type === 'dynamic') {
      return `<span class="sub-human">${detail}<br/>仅观察名单</span>`;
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
    box.innerHTML = `<strong>举个例子（${escapeHtml(example.name)}，${example.k}码）：</strong>已 <strong>${example.currentOmission}</strong> 期没出，回望概率约 <strong>${fmtPct(example.rareProb, 3)}</strong>（${fmtOneInX(example.oneInX)}）；但下一期命中率依然只是 <strong>${example.k}/49 ≈ ${fmtPct(example.hitProb, 1)}</strong>，不会因为空窗变长而升高。`;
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
    el('kpi-total-searched').textContent = `A类原子组达标（全部搜索 ${totalSearched} 组）`;
    el('kpi-atomic-rare').textContent = `${atomicMeaningful.length} 个`;
    const hotCountEl = el('kpi-hot-count');
    if (hotCountEl) hotCountEl.textContent = `${hotItems.length} 个`;
    const hotSubEl = el('kpi-hot-sub');
    if (hotSubEl) hotSubEl.textContent = `偏热（p<5%）${warmItems.length} 个 · 近${state.hotWindow}期窗口`;
    const hotLabelEl = el('kpi-hot-label');
    if (hotLabelEl) hotLabelEl.innerHTML = `<span class="status-dot orange"></span>过热异常（近${state.hotWindow}期 p<1%）`;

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
      el('hero-footnote').innerHTML = `<strong>${escapeHtml(top.name)}</strong> 已连续 <strong>${top.currentOmission}</strong> 期未出（${fmtOneInX(top.oneInX)}），上次命中 ${top.lastHit ? `<strong>${escapeHtml(top.lastHit.issue)}</strong> 特码 ${Core.pad2(top.lastHit.special)}` : '范围内未命中'}；但下一期命中概率依然只是 <strong>${top.k}/49（${fmtPct(top.hitProb, 1)}）</strong>。`;

      el('kpi-top-omit').textContent = `${top.currentOmission} 期`;
      el('kpi-top-last').textContent = top.lastHit ? `上次 ${top.lastHit.issue}（${Core.pad2(top.lastHit.special)}）` : '范围内未命中';
      el('kpi-top-remain').textContent = top.isRare99 ? '已达标' : `${top.remainingToThreshold} 期`;
      el('kpi-top-next').textContent = `下期命中率仍是 ${top.k}/49（${fmtPct(top.hitProb, 1)}）`;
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
    if (!obs) return '<span class="badge badge-obs-descriptive">仅供参考</span>';
    if (obs.level === 'meaningful') {
      return '<span class="badge badge-obs-meaningful">值得观察</span>';
    }
    if (obs.level === 'selection-effect') {
      return '<span class="badge badge-obs-selection">选择效应</span>';
    }
    return '<span class="badge badge-obs-descriptive">仅供参考</span>';
  }

  function renderStatusBadge(item) {
    if (item.type === 'dynamic') {
      return '<span class="badge badge-obs-selection">仅观察名单</span>';
    }
    if (item.isRare99) {
      return '<span class="badge badge-rare">回望罕见 &lt;1%</span>';
    }
    if (item.rareProb < 0.05) {
      return `<span class="badge badge-near">差 ${item.remainingToThreshold} 期</span>`;
    }
    return `<span class="badge badge-normal">差 ${item.remainingToThreshold} 期</span>`;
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
      <span>共搜索 <strong>${totalSearched}</strong> 个组合，<span class="count-rare">${totalRare}</span> 个冷罕见 &lt;1%、<strong style="color:#ea580c;">${totalHot}</strong> 个过热异常 p&lt;1%（均不含动态观察名单；当前显示 <strong>${filtered.length}</strong> 条）</span>
      <span style="color:var(--muted);font-size:0.78rem;">点击任意行查看波色球与分类原因 · 按 <kbd>/</kbd> 快速搜索</span>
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
      mcBanner.innerHTML = `<strong>多重比较提醒：</strong>两两并集/交集共搜索 <strong>${pairCount}</strong> 个组合，按回望罕见概率 &lt;1% 门槛纯随机期望约 <strong>${expected}</strong> 个达标，筛出的只是搜索结果，无统计信号意义。冷过热同理：并集/交集的过热命中也不能当信号。`;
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
          ? `当前最热：<strong>${escapeHtml(hottest.name)}</strong>（近 ${state.hotWindow} 期命中 ${hottest.hot.hits} 次，期望约 ${fmtNum(hottest.hot.expected, 1)} 次，倍率 ${fmtNum(hottest.hot.ratio, 2)}×，p=${fmtPValue(hottest.hot.pValue)}）`
          : '';
        hotBanner.innerHTML = `<strong>🔥 过热异常提醒：</strong>近 <strong>${state.hotWindow}</strong> 期窗口内共 <strong>${totalHot}</strong> 个组合过热（p&lt;1%）、<strong>${totalWarm}</strong> 个偏热（p&lt;5%）。${topText} 过热只描述近期命中次数高于期望 <code>窗口×k/49</code>，不改变每期命中率 <code>k/49</code>，也不预测热势延续或转冷。本次共搜索 ${totalSearched} 个组合（组合间重叠、并非相互独立，仅作量级对照）：纯随机期望约 ${fmtNum(totalSearched * 0.01, 1)} 个达到 p&lt;1%、约 ${fmtNum(totalSearched * 0.05, 1)} 个达到 p&lt;5%；按 Bonferroni 校正，单项 p 需小于约 ${(0.05 / Math.max(1, totalSearched)).toExponential(1)} 才在 5% 家族水平显著。`;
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
      else if (rareFilterVal === 'hot' || rareFilterVal === 'warm') emptyHint = `当前窗口（近 ${state.hotWindow} 期）没有符合的组合。过热在短窗口下尤其少见，可试试切换到近 200 期，或把排序改成「近期热度」看最热的几个。`;
      else if (rareFilterVal === 'rare') emptyHint = '当前没有组合达到回望罕见概率 <1%。可放宽阈值，或查看「预定义冷异常」预设（含已结束的罕见空窗标记）。';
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
        : '<span style="color:var(--muted);">范围内未命中</span>';
      const probCell = isDyn
        ? `<span class="sub-human" style="font-size:0.76rem;">动态观察名单<br/>无统计信号</span>`
        : `<strong>${fmtPct(item.rareProb, item.rareProb < 0.001 ? 3 : 2)}</strong><span class="sub-human">${fmtOneInX(item.oneInX)}</span>`;
      const rowRareClass = (!isDyn && item.isRare99) ? 'is-rare' : '';
      const rowHotClass = (!isDyn && item.hot && item.hot.isHot) ? 'is-hot' : '';
      const rowClass = [rowRareClass, rowHotClass].filter(Boolean).join(' ');
      const rowMeta = isDyn && ds && ds.count > 0
        ? `动态序列 · 当前约第${ds.percentile}百分位 · 中位${fmtNum(ds.median, 0)}期 · 范围${ds.min}–${ds.max}期`
        : `理论均值 ${fmtNum(item.theoreticalMean)} 期 · 历史最长 ${item.gapStats.max ?? '-'} 期`;
      const omitInner = isDyn
        ? `<strong>${item.currentOmission}</strong> 期`
        : `<strong>${item.currentOmission}</strong> 期
            <div class="progress-track" title="达标阈值 ${item.thresholdOmission} 期">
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
      else if (h.isHot) badge = '<span class="badge badge-hot">过热异常</span>';
      else if (h.isWarm) badge = '<span class="badge badge-warm">偏热</span>';
      else badge = '<span style="color:var(--muted);">—</span>';
      return `<tr class="${isCurrent ? 'matrix-current' : ''}">` +
        `<td>近 ${h.window} 期${isCurrent ? '（当前）' : ''}</td>` +
        `<td class="num">${h.hits}</td><td class="num">${fmtNum(h.expected, 1)}</td>` +
        `<td class="num">${fmtNum(h.ratio, 2)}×</td><td class="num">${fmtPValue(h.pValue)}</td>` +
        `<td class="num">${fmtPValue(adj)}</td><td>${badge}</td></tr>`;
    }).join('');
    return `<div class="hot-matrix-wrap"><h5>多窗口热度矩阵（30 / 50 / 100 / 200 期同时看）</h5>` +
      `<div class="table-scroll matrix-scroll"><table class="data-table matrix-table"><thead><tr>` +
      `<th>窗口</th><th class="num">实际命中</th><th class="num">期望命中</th><th class="num">倍率</th><th class="num">p值</th><th class="num">校正后p</th><th>状态</th>` +
      `</tr></thead><tbody>${rows}</tbody></table></div>` +
      `<p class="hot-matrix-cap">四个窗口同时对照：只在单一窗口达标、其他窗口平平，往往是挑窗口挑出来的巧合；多个窗口一致偏高才值得多看一眼，但仍不预测下期延续。</p></div>`;
  }

  function renderGapDistributionHtml(item) {
    if (!item || item.type === 'dynamic') return '';
    const dist = Core.buildGapDistribution(item.completedGaps || [], item.k, item.currentOmission);
    if (!dist || dist.totalGaps < 2) {
      return `<div class="detail-section"><h4>历史空窗分布 vs 理论几何分布</h4><p style="margin:0;font-size:0.84rem;color:var(--muted);">已完成空窗不足 2 段，暂无法绘制分布。</p></div>`;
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
    const svg = `<svg class="gap-dist-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="历史空窗分布与理论几何分布对比">` +
      `<text x="2" y="${padT + 8}" font-size="10" fill="#94a3b8">${maxLabel}</text>` +
      `<text x="18" y="${padT + plotH}" font-size="10" fill="#94a3b8">0</text>` +
      `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#cbd5e1" stroke-width="1"></line>` +
      bars + marker + `</svg>`;
    return `<div class="detail-section"><h4>历史空窗分布 vs 理论几何分布</h4>${svg}` +
      `<p class="gap-dist-cap"><span class="legend-swatch legend-actual"></span>实际已完成空窗（${dist.totalGaps} 段）` +
      `<span class="legend-swatch legend-expected"></span>理论期望（几何分布，按每期命中率 ${fmtPct(dist.hitProb, 1)}）` +
      `· 横轴为中间空窗期数，红色虚线为当前尚未结束的空窗（${dist.currentOmission} 期，不计入左侧历史柱）。无论历史空窗长什么样，下一期命中率恒为 ${item.k}/49。</p></div>`;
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
    return `<div class="hot-trend-wrap">${svg}<p class="hot-trend-cap">近 ${window} 期分 10 桶（每桶 ${size} 期）：柱为实际命中次数，虚线为每桶期望 ${fmtNum(perExpected, 1)} 次，橙色 = 该桶高于期望。看热度是持续偏高，还是只在最近几桶冲高。</p></div>`;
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
      ? `<p style="margin:0;font-size:0.84rem;color:var(--text-secondary);">动态 Top ${item.topN || item.k} 的号码每期变化，不能用固定组合的历史间隔衡量。${ds && ds.count > 0 ? `历史序列共 <strong>${ds.count}</strong> 个时点：当前 <strong>${ds.current}</strong> 期（约第 <strong>${ds.percentile}</strong> 百分位），中位 <strong>${fmtNum(ds.median, 0)}</strong> 期，均值 <strong>${fmtNum(ds.mean, 1)}</strong> 期，范围 <strong>${ds.min}–${ds.max}</strong> 期。` : ''}</p>`
      : (lcg
        ? `<ul class="timeline">
            <li class="gap-item"><strong>起始命中</strong> ${escapeHtml(lcg.startIssue)} ${renderBall(lcg.startSpecial, 'sm')}</li>
            <li class="gap-item">中间空窗 <strong>${lcg.gapLength} 期</strong></li>
            <li class="gap-item"><strong>结束命中</strong> ${escapeHtml(lcg.endIssue)}（${escapeHtml(lcg.endDate || '')}） ${renderBall(lcg.endSpecial, 'sm')}</li>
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
      : '<p style="margin:0;color:var(--muted);font-size:0.84rem;">暂无命中记录</p>';

    const metricsHtml = isDyn && ds && ds.count > 0
      ? `<div class="kpi-grid" style="margin-top:12px;margin-bottom:0;">
          <div class="kpi-card">
            <div class="kpi-label">当前遗漏</div>
            <div class="kpi-value">${item.currentOmission}</div>
            <div class="kpi-sub">动态观察名单（不适用达标阈值）</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">动态序列分位</div>
            <div class="kpi-value" style="font-size:1.02rem;">约第 ${ds.percentile} 百分位</div>
            <div class="kpi-sub">共 ${ds.count} 个历史时点 · 中位 ${fmtNum(ds.median, 0)} 期</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">动态序列范围</div>
            <div class="kpi-value" style="font-size:1.02rem;">${ds.min}–${ds.max} 期</div>
            <div class="kpi-sub">中位 ${fmtNum(ds.median, 0)} 期 · 当前 ${ds.current} 期</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">下期命中率</div>
            <div class="kpi-value" style="font-size:1.05rem;">${fmtPct(item.hitProb, 1)}</div>
            <div class="kpi-sub">${item.k}/49（不变）</div>
          </div>
        </div>`
      : `<div class="kpi-grid" style="margin-top:12px;margin-bottom:0;">
          <div class="kpi-card">
            <div class="kpi-label">当前遗漏</div>
            <div class="kpi-value ${item.isRare99 ? 'rare-num' : ''}">${item.currentOmission}</div>
            <div class="kpi-sub">阈值 ${item.thresholdOmission} 期</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">回望罕见概率</div>
            <div class="kpi-value ${item.isRare99 ? 'rare-num' : ''}" style="font-size:1.05rem;">${fmtPct(item.rareProb, 3)}</div>
            <div class="kpi-sub">${fmtOneInX(item.oneInX)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">下期命中率</div>
            <div class="kpi-value" style="font-size:1.05rem;">${fmtPct(item.hitProb, 1)}</div>
            <div class="kpi-sub">${item.k}/49（不变）</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">已完成空窗</div>
            <div class="kpi-value" style="font-size:1.05rem;">${fmtNum(gap.mean)}</div>
            <div class="kpi-sub">中位 ${fmtNum(gap.median)} · 最长 ${gap.max ?? '-'}</div>
          </div>
        </div>`;

    const hot = item.hot;
    const hotObs = item.hotObs;
    const hotSectionHtml = hot ? `
      <div class="detail-section">
        <h4>近期热度（近 ${hot.window} 期） ${renderHotBadge(item)}</h4>
        <p style="margin:0 0 10px;font-size:0.84rem;color:var(--text-secondary);">${escapeHtml(hotObs ? hotObs.reason : '')}</p>
        <div class="kpi-grid" style="margin:0;">
          <div class="kpi-card">
            <div class="kpi-label">实际命中 / 期望</div>
            <div class="kpi-value" style="font-size:1.05rem;">${hot.hits} / ${fmtNum(hot.expected, 1)}</div>
            <div class="kpi-sub">窗口 ${hot.window} 期 × ${item.k}/49</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">热度倍率</div>
            <div class="kpi-value" style="font-size:1.05rem;color:${hot.isHot ? '#ea580c' : 'inherit'};">${fmtNum(hot.ratio, 2)}×</div>
            <div class="kpi-sub">观察率 ${fmtPct(hot.observedRate, 1)} vs 期望 ${fmtPct(hot.expectedRate, 1)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">过热 p 值</div>
            <div class="kpi-value" style="font-size:1.05rem;color:${hot.isHot ? '#ea580c' : 'inherit'};">${fmtPValue(hot.pValue)}</div>
            <div class="kpi-sub">二项上尾 P(X≥${hot.hits}) · &lt;1% 为过热</div>
            <div class="kpi-sub">Bonferroni 校正 p≈${fmtPValue(Core.bonferroniAdjustedP(hot.pValue, state.allResults.length))}（×搜索 ${state.allResults.length} 组，仅量级参考）</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">下期命中率（不变）</div>
            <div class="kpi-value" style="font-size:1.05rem;">${fmtPct(item.hitProb, 1)}</div>
            <div class="kpi-sub">${item.k}/49 · 热不改变概率</div>
          </div>
        </div>
        ${renderHotMatrixTable(item)}
        ${renderHotTrendHtml(item)}
      </div>` : '';

    el('modal-body').innerHTML = `
      <div class="detail-section" style="margin-top:0;padding-top:0;border-top:none;">
        <h4>为什么这样分类 ${renderObsBadge(item.obs)}</h4>
        <p style="margin:0;font-size:0.84rem;color:var(--text-secondary);">${escapeHtml(item.obs ? item.obs.reason : '')}</p>
      </div>

      ${hotSectionHtml}

      <div class="detail-section">
        <h4>包含号码</h4>
        <div class="ball-grid">${ballsHtml}</div>
      </div>

      ${metricsHtml}

      ${renderGapDistributionHtml(item)}

      <div class="detail-section">
        <h4>${isDyn ? '动态序列说明' : '最近一次完整空窗（不含当前未结束段）'}</h4>
        ${lcgHtml}
      </div>

      <div class="detail-section">
        <h4>最近 5 次命中时间线</h4>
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
            <span style="color:var(--muted);font-size:0.78rem;">命中前 ${res.lag} 期（${escapeHtml(h.sourceIssue)}）平码</span>
          </li>
        `).join('')}</ul>`
      : '<p style="margin:0;color:var(--muted);font-size:0.84rem;">暂无命中记录</p>';

    box.innerHTML = `
      <div class="mc-banner">
        <strong>观察意义：</strong>${renderObsBadge(obs)} ${escapeHtml(obs.reason)}
      </div>
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">当前连续未发生</div>
          <div class="kpi-value">${res.currentOmission} 期</div>
          <div class="kpi-sub">有效对比 ${res.eligibleDraws} 期</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">历史发生频率</div>
          <div class="kpi-value" style="font-size:1.1rem;">${fmtPct(res.hitRate, 2)}</div>
          <div class="kpi-sub">共命中 ${res.hitCount} 次</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">间隔平均 / 中位</div>
          <div class="kpi-value" style="font-size:1.1rem;">${fmtNum(gap.mean)} / ${fmtNum(gap.median)}</div>
          <div class="kpi-sub">共 ${gap.count} 段间隔</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">历史最长间隔</div>
          <div class="kpi-value">${gap.max ?? '-'} 期</div>
          <div class="kpi-sub">理论参考 6/49 (12.2%)</div>
        </div>
      </div>
      <div class="card">
        <h2>刚好前 ${res.lag} 期平码 · 最近命中时间线</h2>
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
