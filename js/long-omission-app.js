(function () {
  'use strict';

  const Core = window.LongOmissionCore;

  const REMOTE_DRAWS_URL = 'https://whitworthbassalips894-crypto.github.io/Number-selection-tool/data/draws.json';

  const state = {
    localPayload: null,
    draws: [],
    yearZodiac: null,
    zodiacMap: {},
    customGroups: [],
    allResults: [],
    dynamicN: 7,
    lag: 11
  };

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

  function recomputeAll() {
    if (!state.draws.length) {
      state.allResults = [];
      return;
    }

    const singles = Core.buildSingleNumberGroups();
    const atomics = Core.buildAtomicGroups(state.zodiacMap);
    const pairwise = Core.buildPairwiseGroups(atomics, { minIntersection: 2, maxUnion: 30 });
    const dynamicGroup = Core.buildDynamicTopOmittedGroup(state.draws, state.dynamicN);

    const groups = [
      ...singles,
      ...atomics,
      ...pairwise,
      dynamicGroup,
      ...state.customGroups
    ];

    state.allResults = groups
      .map(g => Core.computeGroupStats(state.draws, g))
      .sort((a, b) => {
        if (a.rareProb !== b.rareProb) return a.rareProb - b.rareProb;
        if (b.currentOmission !== a.currentOmission) return b.currentOmission - a.currentOmission;
        return a.k - b.k;
      });
  }

  function renderMeta() {
    const meta = el('data-meta');
    if (!state.draws.length) {
      meta.innerHTML = '<span>未读取到有效开奖数据。</span>';
      return;
    }
    const first = state.draws[0];
    const latest = state.draws[state.draws.length - 1];
    const sp = Core.getSpecialNumber(latest);
    const spZ = Core.getSpecialZodiac(latest) || '-';
    meta.innerHTML = `
      <span>数据截至：<strong>${escapeHtml(Core.getIssueId(latest))}</strong>（${escapeHtml(latest.date || '')}）</span>
      <span>范围：<strong>${escapeHtml(Core.getIssueId(first))}</strong> ~ <strong>${escapeHtml(Core.getIssueId(latest))}</strong>（共 <strong>${state.draws.length}</strong> 期）</span>
      <span>最新特码：<strong>${Core.pad2(sp)}</strong> (${escapeHtml(spZ)})</span>
      <span>生肖年：<strong>${escapeHtml(state.yearZodiac || '-')}年</strong></span>
    `;
  }

  function getFilteredResults() {
    const typeFilter = el('filter-type').value;
    const rareFilter = el('filter-rare').value;
    const kMinRaw = el('filter-k-min').value.trim();
    const kMaxRaw = el('filter-k-max').value.trim();
    const query = el('search-text').value.trim().toLowerCase();

    const kMin = kMinRaw ? Number(kMinRaw) : null;
    const kMax = kMaxRaw ? Number(kMaxRaw) : null;

    const sortBy = el('sort-by').value;
    const filtered = state.allResults.filter(item => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (rareFilter === 'rare' && !item.isRare99) return false;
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
      if (sortBy === 'omission') {
        if (b.currentOmission !== a.currentOmission) return b.currentOmission - a.currentOmission;
        return a.rareProb - b.rareProb;
      }
      if (sortBy === 'k') {
        if (a.k !== b.k) return a.k - b.k;
        return a.rareProb - b.rareProb;
      }
      if (a.rareProb !== b.rareProb) return a.rareProb - b.rareProb;
      return b.currentOmission - a.currentOmission;
    });
    return filtered;
  }

  function renderResults() {
    const totalSearched = state.allResults.length;
    const totalRare = state.allResults.filter(x => x.isRare99).length;
    const filtered = getFilteredResults();

    el('summary-strip').innerHTML = `
      <span>本次共搜索 <strong>${totalSearched}</strong> 个组合，其中 <span class="count-rare">${totalRare}</span> 个达到 &lt;1% 罕见水平（当前筛选显示 <strong>${filtered.length}</strong> 个）。</span>
      <span>排序：回望罕见概率 ↑</span>
    `;

    const listEl = el('result-list');
    if (!filtered.length) {
      listEl.innerHTML = '<div class="card empty-state">当前筛选条件下没有匹配的组合。</div>';
      return;
    }

    const displayItems = filtered.slice(0, 120);
    const html = displayItems.map(item => {
      const numsText = item.numbers.map(Core.pad2).join('、');
      const lastHitText = item.lastHit
        ? `${escapeHtml(item.lastHit.issue)}（${escapeHtml(item.lastHit.date || '')}，特码 ${Core.pad2(item.lastHit.special)}）`
        : '数据范围内未命中';
      const rareBadge = item.isRare99
        ? '<span class="badge badge-rare">达到 99% 罕见水平</span>'
        : `<span class="badge badge-near">差 ${item.remainingToThreshold} 期达标</span>`;

      const gap = item.gapStats;
      return `
        <article class="result-item ${item.isRare99 ? 'is-rare' : ''}" data-id="${escapeHtml(item.id)}">
          <div class="item-top">
            <div class="item-title">${escapeHtml(item.name)}</div>
            <div class="badges">
              <span class="badge badge-type">${escapeHtml(item.typeLabel)}</span>
              <span class="badge">${item.k} 码</span>
              ${rareBadge}
            </div>
          </div>
          <div class="numbers-line">${numsText}</div>
          <div class="metrics-grid">
            <div class="metric">
              <div class="metric-label">当前遗漏</div>
              <div class="metric-value ${item.isRare99 ? 'rare-text' : ''}">${item.currentOmission} 期</div>
            </div>
            <div class="metric">
              <div class="metric-label">回望罕见概率</div>
              <div class="metric-value ${item.isRare99 ? 'rare-text' : ''}">${fmtPct(item.rareProb, item.rareProb < 0.001 ? 3 : 2)}</div>
              <div class="metric-label">${fmtOneInX(item.oneInX)}</div>
            </div>
            <div class="metric">
              <div class="metric-label">每期命中概率</div>
              <div class="metric-value">${item.k}/49 (${fmtPct(item.hitProb, 1)})</div>
            </div>
            <div class="metric">
              <div class="metric-label">1% 阈值期数</div>
              <div class="metric-value">${item.thresholdOmission} 期</div>
            </div>
          </div>
          <div class="sub-stats">
            <span>上次命中：<strong>${lastHitText}</strong></span>
            <span>已完成间隔（共 ${gap.count} 段）：平均 <strong>${fmtNum(gap.mean)}</strong> / 中位 <strong>${fmtNum(gap.median)}</strong> / 最短 <strong>${gap.min ?? '-'}</strong> / 最长 <strong>${gap.max ?? '-'}</strong></span>
            <span>理论间隔：平均 <strong>${fmtNum(item.theoreticalMean)}</strong> 期 / 中位 <strong>${fmtNum(item.theoreticalMedian)}</strong> 期</span>
          </div>
        </article>
      `;
    }).join('');

    const moreHint = filtered.length > displayItems.length
      ? `<div class="card empty-state">已显示最罕见的前 ${displayItems.length} 条（共 ${filtered.length} 条），请使用类型或关键词进一步筛选。</div>`
      : '';

    listEl.innerHTML = html + moreHint;

    listEl.querySelectorAll('.result-item').forEach(node => {
      node.addEventListener('click', () => {
        const id = node.getAttribute('data-id');
        const found = state.allResults.find(r => r.id === id);
        if (found) openModal(found);
      });
    });
  }

  function openModal(item) {
    el('modal-title').textContent = `${item.name}（${item.k} 码）`;
    const numsText = item.numbers.map(Core.pad2).join('、');
    const gap = item.gapStats;
    const lcg = item.lastCompletedGap;

    const lcgHtml = lcg
      ? `<p style="margin:0;">起始命中：<strong>${escapeHtml(lcg.startIssue)}</strong>（特码 ${Core.pad2(lcg.startSpecial)}） → 结束命中：<strong>${escapeHtml(lcg.endIssue)}</strong>（${escapeHtml(lcg.endDate || '')}，特码 ${Core.pad2(lcg.endSpecial)}），中间空窗 <strong>${lcg.gapLength}</strong> 期。</p>`
      : '<p style="margin:0;color:var(--muted);">当前数据范围内不足 2 次命中，暂无完整空窗。</p>';

    const hitsRows = item.recentHits.length
      ? item.recentHits.map(h => `
          <tr>
            <td>${escapeHtml(h.issue)}</td>
            <td>${escapeHtml(h.date || '-')}</td>
            <td><strong>${Core.pad2(h.special)}</strong></td>
            <td>${escapeHtml(h.zodiac || '-')}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="4" style="color:var(--muted);">暂无命中记录</td></tr>';

    el('modal-body').innerHTML = `
      <div class="numbers-line">${numsText}</div>
      <div class="metrics-grid">
        <div class="metric">
          <div class="metric-label">当前遗漏</div>
          <div class="metric-value ${item.isRare99 ? 'rare-text' : ''}">${item.currentOmission} 期</div>
        </div>
        <div class="metric">
          <div class="metric-label">回望罕见概率</div>
          <div class="metric-value ${item.isRare99 ? 'rare-text' : ''}">${fmtPct(item.rareProb, 4)}</div>
          <div class="metric-label">${fmtOneInX(item.oneInX)}</div>
        </div>
        <div class="metric">
          <div class="metric-label">达标阈值</div>
          <div class="metric-value">${item.thresholdOmission} 期</div>
        </div>
        <div class="metric">
          <div class="metric-label">距达标</div>
          <div class="metric-value">${item.isRare99 ? '已达标' : '差 ' + item.remainingToThreshold + ' 期'}</div>
        </div>
      </div>

      <div class="detail-section">
        <h4>最近一次完整空窗</h4>
        ${lcgHtml}
      </div>

      <div class="detail-section">
        <h4>历史已完成间隔 vs 理论间隔</h4>
        <p style="margin:0;">
          已完成段数：<strong>${gap.count}</strong>（不含当前未结束空窗）<br />
          平均 <strong>${fmtNum(gap.mean)}</strong> 期 / 中位数 <strong>${fmtNum(gap.median)}</strong> 期 / 最短 <strong>${gap.min ?? '-'}</strong> 期 / 最长 <strong>${gap.max ?? '-'}</strong> 期<br />
          理论平均 <strong>${fmtNum(item.theoreticalMean)}</strong> 期 / 理论中位数 <strong>${fmtNum(item.theoreticalMedian)}</strong> 期
        </p>
      </div>

      <div class="detail-section">
        <h4>最近命中记录</h4>
        <table class="hit-table">
          <thead>
            <tr><th>期号</th><th>日期</th><th>特码</th><th>生肖</th></tr>
          </thead>
          <tbody>${hitsRows}</tbody>
        </table>
      </div>
    `;

    el('detail-modal').classList.remove('hidden');
  }

  function closeModal() {
    el('detail-modal').classList.add('hidden');
  }

  function renderLag() {
    const res = Core.computeLagFlatMatch(state.draws, state.lag);
    const box = el('lag-result');
    const gap = res.gapStats;
    const lastText = res.lastHit
      ? `${escapeHtml(res.lastHit.issue)}（${escapeHtml(res.lastHit.date || '')}，特码 ${Core.pad2(res.lastHit.special)} 命中 ${escapeHtml(res.lastHit.sourceIssue)} 平码）`
      : '暂无命中记录';

    const rows = res.recentHits.length
      ? res.recentHits.map(h => `
          <tr>
            <td>${escapeHtml(h.issue)}</td>
            <td>${escapeHtml(h.date || '-')}</td>
            <td><strong>${Core.pad2(h.special)}</strong></td>
            <td>${escapeHtml(h.sourceIssue)}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="4" style="color:var(--muted);">当前数据范围内暂无命中记录</td></tr>';

    box.innerHTML = `
      <div class="card">
        <h2>刚好前 ${res.lag} 期平码 · 统计结果</h2>
        <div class="metrics-grid">
          <div class="metric">
            <div class="metric-label">当前连续未发生</div>
            <div class="metric-value">${res.currentOmission} 期</div>
          </div>
          <div class="metric">
            <div class="metric-label">有效对比期数</div>
            <div class="metric-value">${res.eligibleDraws} 期</div>
          </div>
          <div class="metric">
            <div class="metric-label">历史发生频率</div>
            <div class="metric-value">${res.hitCount} 次 (${fmtPct(res.hitRate, 2)})</div>
          </div>
          <div class="metric">
            <div class="metric-label">理论参考</div>
            <div class="metric-value">6/49 (12.24%)</div>
          </div>
        </div>
        <div class="sub-stats">
          <span>上次发生：<strong>${lastText}</strong></span>
          <span>间隔统计（${gap.count} 段）：平均 <strong>${fmtNum(gap.mean)}</strong> / 中位 <strong>${fmtNum(gap.median)}</strong> / 最长 <strong>${gap.max ?? '-'}</strong></span>
        </div>
      </div>
      <div class="card">
        <h2>最近命中记录</h2>
        <table class="hit-table">
          <thead>
            <tr><th>目标期</th><th>日期</th><th>特码</th><th>来源期（前 ${res.lag} 期）</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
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

    ['filter-type', 'filter-rare', 'sort-by', 'filter-k-min', 'filter-k-max', 'search-text'].forEach(id => {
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
      el('filter-type').value = 'custom';
      recomputeAll();
      renderResults();
    });

    el('btn-calc-lag').addEventListener('click', () => {
      const v = Math.max(1, Math.min(30, Number(el('lag-input').value) || 11));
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

    el('modal-close').addEventListener('click', closeModal);
    el('detail-modal').addEventListener('click', evt => {
      if (evt.target === el('detail-modal')) closeModal();
    });
  }

  function updateLagPills() {
    el('lag-presets').querySelectorAll('.pill').forEach(btn => {
      btn.classList.toggle('active', Number(btn.getAttribute('data-lag')) === state.lag);
    });
  }

  async function syncFromRemote() {
    const btn = el('btn-sync-now');
    const status = el('sync-status');
    btn.disabled = true;
    btn.textContent = '同步中...';
    status.style.color = 'var(--muted)';
    status.textContent = '正在从 Number-selection-tool 拉取最新开奖数据...';

    try {
      const resp = await fetch(`${REMOTE_DRAWS_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status} ${resp.statusText}`);
      const incoming = await resp.json();
      const result = Core.mergeDraws(state.localPayload || state.draws, incoming);

      const notes = [];
      if (result.conflicts.length > 0) {
        const ids = result.conflicts.map(c => c.id).join(', ');
        notes.push(`发现 ${result.conflicts.length} 期号码冲突（已跳过不覆盖：${ids}）`);
      }
      if (result.skippedGaps.length > 0) {
        notes.push(`检测到 ${result.skippedGaps.length} 期不连续数据（已跳过未写入：${result.skippedGaps.slice(0, 5).join(', ')}）`);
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
        if (!el('panel-lag').classList.contains('hidden')) {
          renderLag();
        }
        status.style.color = result.conflicts.length > 0 || result.skippedGaps.length > 0 ? 'var(--warn-text)' : 'var(--ok)';
        status.textContent = `已同步新增 ${result.added.length} 期（截至 ${result.payload.latestId}）` + (notes.length ? `；${notes.join('；')}` : '');
      } else if (notes.length > 0) {
        status.style.color = 'var(--warn-text)';
        status.textContent = `继续使用本地数据：${notes.join('；')}`;
      } else {
        status.style.color = 'var(--ok)';
        status.textContent = `已是最新数据（截至 ${result.payload.latestId}，无新增期）。`;
      }
    } catch (err) {
      status.style.color = 'var(--danger)';
      status.textContent = `同步失败（继续使用本地数据）：${err.message}`;
    } finally {
      btn.disabled = false;
      btn.textContent = '一键同步最新开奖';
    }
  }

  async function init() {
    bindEvents();
    const syncBtn = el('btn-sync-now');
    if (syncBtn) syncBtn.addEventListener('click', syncFromRemote);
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
      el('data-meta').innerHTML = `<span style="color:var(--danger);">读取 <code>data/draws.json</code> 失败：${escapeHtml(err.message)}</span>`;
      el('result-list').innerHTML = '<div class="card empty-state">请通过本地 HTTP 服务打开本页面以读取 data/draws.json。</div>';
    }
  }

  init();
})();
