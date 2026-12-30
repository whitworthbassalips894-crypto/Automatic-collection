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

  function renderHotCell(item) {
    const hot = item && item.hot;
    if (!hot) return '<span style="color:var(--muted);">-</span>';
    const badge = renderHotBadge(item);
    const detail = `${hot.hits}/${fmtNum(hot.expected, 1)} 次 · ${fmtNum(hot.ratio, 2)}×`;
    const pText = `p=${fmtPValue(hot.pValue)}`;
    if (item.type === 'dynamic') {
      return `<span class="sub-human">${detail}<br/>仅观察名单</span>`;
    }
    if (hot.isHot || hot.isWarm) {
      return `${badge}<span class="sub-human">${detail} · ${pText}</span>`;
    }
    return `<span class="sub-human">${detail} · ${pText}</span>`;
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
        stats.hot = Core.computeHotStats(state.draws, g, state.hotWindow);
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
      state.hotWindow
    ].join('|');
    if (filterSig !== state.lastFilterSig) {
      state.lastFilterSig = filterSig;
      state.showAllRows = false;
    }

    el('summary-strip').innerHTML = `
      <span>共搜索 <strong>${totalSearched}</strong> 个组合，<span class="count-rare">${totalRare}</span> 个冷罕见 &lt;1%、<strong style="color:#ea580c;">${totalHot}</strong> 个过热异常 p&lt;1%（均不含动态观察名单；当前显示 <strong>${filtered.length}</strong> 条）</span>
      <span style="color:var(--muted);font-size:0.78rem;">点击任意行查看波色球与分类原因</span>
    `;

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
        hotBanner.innerHTML = `<strong>🔥 过热异常提醒：</strong>近 <strong>${state.hotWindow}</strong> 期窗口内共 <strong>${totalHot}</strong> 个组合过热（p&lt;1%）、<strong>${totalWarm}</strong> 个偏热（p&lt;5%）。${topText} 过热只描述近期命中次数高于期望 <code>窗口×k/49</code>，不改变每期命中率 <code>k/49</code>，也不预测热势延续或转冷。`;
        hotBanner.classList.remove('hidden');
      } else {
        hotBanner.classList.add('hidden');
      }
    }

    const tbody = el('result-tbody');
    const loadMoreRow = el('load-more-row');
    const loadMoreBtn = el('btn-load-more');
    if (!filtered.length) {
      const emptyHint = selectedTypes.size === 0 ? '尚未勾选任何组合类型，请在上方勾选至少一种类型。' : '当前筛选条件下没有匹配的组合。';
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

  function openModal(item) {
    const isDyn = item.type === 'dynamic';
    const ds = item.dynamicSeries;
    el('modal-title').textContent = `${item.name}（${item.k} 码）`;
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
          </div>
          <div class="kpi-card">
            <div class="kpi-label">下期命中率（不变）</div>
            <div class="kpi-value" style="font-size:1.05rem;">${fmtPct(item.hitProb, 1)}</div>
            <div class="kpi-sub">${item.k}/49 · 热不改变概率</div>
          </div>
        </div>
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
  }

  function bindEvents() {
    el('tab-omission').addEventListener('click', () => {
      el('tab-omission').classList.add('active');
      el('tab-lag').classList.remove('active');
      el('panel-omission').classList.remove('hidden');
      el('panel-lag').classList.add('hidden');
    });

    el('tab-lag').addEventListener('click', () => {
      el('tab-lag').classList.add('active');
      el('tab-omission').classList.remove('active');
      el('panel-lag').classList.remove('hidden');
      el('panel-omission').classList.add('hidden');
      renderLag();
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
    bindEvents();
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
    } catch (err) {
      el('data-meta').innerHTML = `<span style="color:var(--danger);">读取 data/draws.json 失败：${escapeHtml(err.message)}</span>`;
      el('result-tbody').innerHTML = '<tr><td colspan="9" class="empty-state">请通过本地 HTTP 服务打开本页面。</td></tr>';
    }
  }

  init();
})();
