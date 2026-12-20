/* 函数实验室 · 界面交互 */
(function () {
  'use strict';
  const Core = window.MathCore;
  const $ = (id) => document.getElementById(id);

  const PRESETS = [
    { kind: 'linear', index: '01', tag: '基础', name: '一次函数', form: 'y = ax + b', input: '2x - 3', spark: 'M 16 43 L 154 9' },
    { kind: 'quadratic', index: '02', tag: '基础', name: '二次函数', form: 'y = ax² + bx + c', input: 'x^2 + 2x + 1', spark: 'M 18 9 Q 85 100 152 9' },
    { kind: 'power', index: '03', tag: '基础', name: '幂函数', form: 'y = a·x^α', input: 'x^3', spark: 'M 18 45 C 50 45 64 44 82 31 C 101 18 116 8 152 8' },
    { kind: 'exponential', index: '04', tag: '增长', name: '指数函数', form: 'y = A·B^(kx) + C', input: '2^x', spark: 'M 16 45 C 61 45 100 42 128 24 C 140 15 147 9 155 8' },
    { kind: 'logarithmic', index: '05', tag: '增长', name: '对数函数', form: 'y = A·log_B(kx+b)+C', input: 'ln(x)', spark: 'M 18 9 C 31 11 30 27 40 36 C 51 45 93 45 154 45' },
    { kind: 'trig', index: '06', tag: '周期', name: '三角函数', form: 'y = A·sin(ωx+φ)+C', input: 'sin(x)', spark: 'M 16 26 C 27 2 38 2 49 26 C 60 50 71 50 82 26 C 93 2 104 2 115 26 C 126 50 137 50 154 26' },
    { kind: 'composite', index: '07', tag: '进阶', name: '复合函数', form: 'y = g(u)，u = h(x)', input: 'sqrt(x^2 + 1)', spark: 'M 17 9 Q 85 74 153 9' }
  ];

  const state = {
    model: null,
    debounceTimer: 0,
    toastTimer: 0,
    composing: false,
    showPoints: true,
    showGrid: true,
    exportBusy: false
  };

  const els = {};
  let plotter = null;

  function cacheEls() {
    [
      'formulaCard', 'formulaInput', 'plotBtn', 'errorBox', 'modelCard', 'kindBadge', 'modelTitle',
      'modelExpression', 'modelGeneral', 'paramsBlock', 'paramsGrid', 'formsBlock', 'formsList',
      'layersBlock', 'layersList', 'propertiesList', 'summaryText', 'plotCard', 'plotFormula',
      'plotSubtitle', 'plotWrap', 'plotSvg', 'plotTooltip', 'plotEmpty', 'zoomOutBtn', 'zoomInBtn',
      'homeBtn', 'pointsBtn', 'gridBtn', 'fullscreenBtn', 'xMinInput', 'xMaxInput', 'yMinInput',
      'yMaxInput', 'applyViewBtn', 'curveInfo', 'atlasGrid', 'helpBtn', 'helpDialog', 'helpCloseBtn',
      'exportBtn', 'toast', 'brandHome', 'plotTip'
    ].forEach((id) => { els[id] = $(id); });
  }

  /* ───────────── helpers ───────────── */

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const compact = (s) => String(s || '')
    .replace(/^\s*(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\)|h\s*\(\s*x\s*\))\s*=/, '')
    .replace(/\s+/g, '').replace(/[−–—]/g, '-').toLowerCase();

  function setText(el, text) { if (el) el.textContent = text == null ? '' : String(text); }

  function showToast(message, isError = false) {
    clearTimeout(state.toastTimer);
    els.toast.textContent = message;
    els.toast.style.background = isError ? '#7c301d' : '';
    els.toast.classList.add('is-visible');
    state.toastTimer = setTimeout(() => els.toast.classList.remove('is-visible'), 2600);
  }

  /* ───────────── atlas ───────────── */

  function renderAtlas() {
    els.atlasGrid.replaceChildren();
    for (const p of PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'atlas-card';
      btn.dataset.kind = p.kind;
      btn.dataset.active = 'false';
      btn.setAttribute('aria-label', `载入${p.name}示例：${p.input}`);
      btn.innerHTML = `
        <div class="atlas-top"><span class="atlas-index">${p.index}</span><span class="atlas-tag">${p.tag}</span></div>
        <div class="atlas-spark" aria-hidden="true">
          <svg viewBox="0 0 170 52" preserveAspectRatio="none">
            <path class="spark-base" d="M 11 6 V 47 H 162" fill="none"/>
            <path class="spark-line" d="${p.spark}"/>
          </svg>
        </div>
        <div class="atlas-name">${p.name}</div>
        <div class="atlas-form">${p.form}</div>`;
      btn.addEventListener('click', () => loadPreset(p));
      els.atlasGrid.appendChild(btn);
    }
  }

  function updateActivePreset() {
    const cur = compact(els.formulaInput.value);
    els.atlasGrid.querySelectorAll('.atlas-card').forEach((card) => {
      const p = PRESETS.find((x) => x.kind === card.dataset.kind);
      const active = !!(state.model && p && compact(p.input) === cur);
      card.dataset.active = active ? 'true' : 'false';
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function loadPreset(preset) {
    els.formulaInput.value = preset.input;
    runAnalysis({ resetView: true });
  }

  /* ───────────── recommended viewport ───────────── */

  function suggestedView(model) {
    const def = { xMin: -8, xMax: 8, yMin: -6, yMax: 6 };
    if (!model) return def;
    const d = model.data || {};
    const fn = model.compiled;
    const fallback = (xMin, xMax, yc, span, minSpan = 4, maxSpan = 80) => {
      const s = clamp(span, minSpan, maxSpan), c = Number.isFinite(yc) ? yc : 0;
      return { xMin, xMax, yMin: c - s / 2, yMax: c + s / 2 };
    };
    try {
      switch (model.kind) {
        case 'constant': {
          const c = d.c;
          return { xMin: -8, xMax: 8, yMin: c - 4, yMax: c + 4 };
        }
        case 'linear': {
          const a = d.a, b = d.b, xHalf = 8;
          const span = Math.min(70, Math.max(8, 6 * Math.min(4, Math.abs(a)) + 4));
          return { xMin: -xHalf, xMax: xHalf, yMin: b - span / 2, yMax: b + span / 2 };
        }
        case 'quadratic': {
          const { a, h, k } = d;
          const half = 4;
          const ySpan = Math.min(46, Math.max(10, Math.abs(a) * 12 + 2));
          return a > 0
            ? { xMin: h - half, xMax: h + half, yMin: k - ySpan * 0.2, yMax: k + ySpan * 0.8 }
            : { xMin: h - half, xMax: h + half, yMin: k - ySpan * 0.8, yMax: k + ySpan * 0.2 };
        }
        case 'power': {
          const a = d.a, alpha = d.alpha;
          const xHalf = alpha > 0 ? (Math.abs(alpha) >= 3 ? 3.6 : 5) : 6;
          const edge = alpha > 0 ? Math.abs(a) * Math.pow(xHalf, alpha) : 8;
          const yHalf = clamp(alpha > 0 ? edge * 0.88 + 1 : 8, 4, 60);
          return { xMin: -xHalf, xMax: xHalf, yMin: -yHalf, yMax: yHalf };
        }
        case 'exponential': {
          const { B, k, C } = d;
          const rate = Math.abs(Math.log(B) * k);
          const xHalf = clamp(3 / Math.max(0.25, rate), 1, 6);
          const vals = [C, fn(-xHalf), fn(0), fn(xHalf)].filter(Number.isFinite);
          if (vals.length < 2) return fallback(-xHalf, xHalf, C, 10);
          const lo = Math.min(...vals), hi = Math.max(...vals);
          const span = clamp((hi - lo) * 1.15, 5, 70);
          const center = (lo + hi) / 2;
          return { xMin: -xHalf, xMax: xHalf, yMin: center - span / 2, yMax: center + span / 2 };
        }
        case 'logarithmic': {
          const { k, b } = d;
          const x0 = -b / k;
          const xMin = k > 0 ? x0 + 0.2 : x0 - 10;
          const xMax = k > 0 ? x0 + 10 : x0 - 0.2;
          const vals = [fn(xMin + 0.08 * 10), fn((xMin + xMax) / 2), fn(xMax - 0.08 * 10)].filter(Number.isFinite);
          if (!vals.length) return fallback(xMin, xMax, 0, 10);
          const lo = Math.min(...vals), hi = Math.max(...vals);
          const span = clamp((hi - lo) * 1.25 + 2, 6, 60);
          const center = (lo + hi) / 2;
          return { xMin, xMax, yMin: center - span / 2, yMax: center + span / 2 };
        }
        case 'trig': {
          const { A, name, C, w = 1, phi = 0 } = d;
          const xHalf = Math.PI * 2;
          // 让视图围绕一个周期特征点，相位较大时也不会只看到空白。
          const xMid = Math.abs(w) > 1e-9 ? clamp(-phi / w, -xHalf * 0.45, xHalf * 0.45) : 0;
          const xMin = xMid - xHalf, xMax = xMid + xHalf;
          if (name === 'tan' || name === 'cot') return { xMin, xMax, yMin: -4.5, yMax: 4.5 };
          const isReciprocal = name === 'sec' || name === 'csc';
          const amp = isReciprocal
            ? Math.max(3.2, Math.abs(A) * 1.6 + 1.5)
            : Math.max(2.4, Math.abs(A) * 1.25 + 1.2);
          return { xMin, xMax, yMin: C - amp, yMax: C + amp };
        }
        case 'absolute': {
          const { A, w, phi, C } = d;
          const x0 = -phi / w, half = 4;
          const edge = Math.abs(A * w) * half;
          const span = clamp(edge * 1.15 + 2, 6, 50);
          return A > 0
            ? { xMin: x0 - half, xMax: x0 + half, yMin: C - span * 0.2, yMax: C + span * 0.8 }
            : { xMin: x0 - half, xMax: x0 + half, yMin: C - span * 0.8, yMax: C + span * 0.2 };
        }
        case 'rational': {
          const { a, d: dd } = d;
          const x0 = -dd, y0 = a;
          return { xMin: x0 - 6, xMax: x0 + 6, yMin: y0 - 5, yMax: y0 + 5 };
        }
        case 'composite':
          if (model.usesRadians) return { xMin: -Math.PI * 2, xMax: Math.PI * 2, yMin: -3, yMax: 3 };
          return { xMin: -6, xMax: 6, yMin: -5, yMax: 7 };
        default:
          return def;
      }
    } catch (_) {
      return def;
    }
  }

  /* ───────────── error rendering ───────────── */

  function showError(err) {
    const raw = els.formulaInput.value;
    let cleaned = '';
    try { cleaned = Core.normalizeInput(raw); }
    catch (_) {
      cleaned = raw.replace(/^\s*(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\)|h\s*\(\s*x\s*\))\s*=/, '').trim();
    }
    els.errorBox.replaceChildren();
    const title = document.createElement('div');
    title.className = 'error-title';
    title.textContent = (err && err.message) || '表达式需要再检查一下';
    els.errorBox.appendChild(title);

    const hint = document.createElement('div');
    hint.className = 'error-hint';
    hint.textContent = (err && err.hint) || '请检查运算符两边、括号配对与函数名拼写';
    els.errorBox.appendChild(hint);

    if (err && Number.isInteger(err.position) && cleaned) {
      const pos = clamp(err.position, 0, cleaned.length);
      const snippet = document.createElement('pre');
      snippet.className = 'error-snippet';
      snippet.textContent = cleaned + '\n' + ' '.repeat(pos) + '^';
      els.errorBox.appendChild(snippet);
    }
    els.errorBox.hidden = false;
    els.formulaCard.classList.add('has-error');
    els.formulaInput.setAttribute('aria-invalid', 'true');
    els.plotWrap.classList.add('is-stale');
    els.modelCard.classList.add('is-stale');
    if (state.model) {
      setText(els.plotSubtitle, '上一次有效图像 · 请修正输入');
      setText(els.curveInfo, '等待有效解析式');
    } else {
      setText(els.plotSubtitle, '等待有效解析式');
    }
  }

  function hideError() {
    els.errorBox.hidden = true;
    els.errorBox.replaceChildren();
    els.formulaCard.classList.remove('has-error');
    els.formulaInput.setAttribute('aria-invalid', 'false');
    els.plotWrap.classList.remove('is-stale');
    els.modelCard.classList.remove('is-stale');
  }

  /* ───────────── model card ───────────── */

  function addTile(container, label, value) {
    const tile = document.createElement('div');
    tile.className = 'param-tile';
    if (String(value).length > 9 || String(label).length > 9) tile.classList.add('is-wide');
    const l = document.createElement('span'); l.textContent = label;
    const v = document.createElement('strong'); v.textContent = value;
    tile.append(l, v);
    container.appendChild(tile);
  }

  function renderModel(model) {
    els.modelCard.dataset.kind = model.kind;
    setText(els.kindBadge, model.family.replace(/（.*?）/g, ''));
    setText(els.modelTitle, model.title);
    setText(els.modelExpression, model.expression);
    setText(els.modelGeneral, model.general);
    setText(els.summaryText, model.summary || '');

    els.paramsGrid.replaceChildren();
    const params = Array.isArray(model.params) ? model.params : [];
    els.paramsBlock.hidden = params.length === 0;
    params.forEach((p) => addTile(els.paramsGrid, p.label, p.value));

    const forms = Array.isArray(model.forms) ? model.forms : [];
    els.formsBlock.hidden = forms.length === 0;
    els.formsList.replaceChildren();
    forms.forEach((text) => {
      const line = document.createElement('div');
      line.className = 'form-line';
      line.textContent = text;
      els.formsList.appendChild(line);
    });

    const layers = model.kind === 'composite' && Array.isArray(model.layers) ? model.layers : [];
    els.layersBlock.hidden = layers.length === 0;
    els.layersList.replaceChildren();
    layers.forEach((layer, idx) => {
      const item = document.createElement('div');
      item.className = 'layer-item';
      const num = document.createElement('span');
      num.className = 'layer-index';
      num.textContent = String(idx + 1).padStart(2, '0');
      const body = document.createElement('div');
      body.className = 'layer-body';
      const head = document.createElement('div');
      head.className = 'layer-head';
      const role = document.createElement('span'); role.className = 'layer-role'; role.textContent = layer.role || '';
      const title = document.createElement('span'); title.className = 'layer-title'; title.textContent = layer.title || '';
      head.append(role, title);
      const formula = document.createElement('div'); formula.className = 'layer-formula'; formula.textContent = layer.formula || '';
      body.append(head, formula);
      if (layer.note) {
        const note = document.createElement('div'); note.className = 'layer-note'; note.textContent = layer.note;
        body.appendChild(note);
      }
      item.append(num, body);
      els.layersList.appendChild(item);
    });

    els.propertiesList.replaceChildren();
    (model.properties || []).forEach((prop) => {
      const row = document.createElement('div');
      row.className = 'prop-row';
      const dt = document.createElement('dt'); dt.textContent = prop.label;
      const dd = document.createElement('dd'); dd.textContent = prop.value;
      row.append(dt, dd);
      els.propertiesList.appendChild(row);
    });

    els.modelCard.classList.remove('is-refreshing');
    void els.modelCard.offsetWidth;
    els.modelCard.classList.add('is-refreshing');
  }

  /* ───────────── main analysis ───────────── */

  function runAnalysis(options = {}) {
    clearTimeout(state.debounceTimer);
    let raw = els.formulaInput.value;
    // 输入框左侧已有固定的 “y =” 前缀；把用户输入的 y = / f(x) = 前缀收进来，避免显示成 “y = y = …”。
    if (!state.composing) {
      const stripped = raw.replace(/^\s*(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\)|h\s*\(\s*x\s*\))\s*=\s*/i, '');
      if (stripped !== raw) {
        let pos = null;
        try { pos = els.formulaInput.selectionStart; } catch (_) { /* 某些输入控件不暴露光标 */ }
        els.formulaInput.value = stripped;
        if (pos !== null && document.activeElement === els.formulaInput) {
          const next = Math.max(0, pos - (raw.length - stripped.length));
          try { els.formulaInput.setSelectionRange(next, next); } catch (_) { /* 保持默认光标位置 */ }
        }
        raw = stripped;
      }
    }
    let model;
    try {
      model = Core.analyze(raw);
    } catch (err) {
      showError(err);
      updateActivePreset();
      els.exportBtn.disabled = !state.model || state.exportBusy;
      return false;
    }
    hideError();
    state.model = model;
    renderModel(model);

    setText(els.plotFormula, model.expression);
    setText(els.plotSubtitle, `${model.family} · 实时图像`);
    setText(els.curveInfo, `自适应采样 · ${(model.keyPoints || []).length} 个关键点 · ${model.usesRadians ? '弧度制 x 轴 · ' : ''}悬停读数`);
    setText(els.plotTip, model.usesRadians ? '滚轮缩放 · 拖动平移 · 横轴为弧度制 (rad)' : '滚轮缩放 · 拖动平移 · 双击放大');
    plotter.setRadian(!!model.usesRadians);

    if (options.resetView != null || options.resetView === true) {
      const view = suggestedView(model);
      plotter.setHomeView(view);
      plotter.setModel(model);
      plotter.setView(view);
    } else {
      plotter.setModel(model);
    }
    if (options.resetView === true || options.forceHome) plotter.setHomeView(suggestedView(model));

    els.exportBtn.disabled = state.exportBusy;
    updateActivePreset();
    return true;
  }

  function updateViewInputs(view) {
    const fmt = (v) => String(Number(v.toPrecision(8))).replace('-', '-');
    els.xMinInput.value = fmt(view.xMin);
    els.xMaxInput.value = fmt(view.xMax);
    els.yMinInput.value = fmt(view.yMin);
    els.yMaxInput.value = fmt(view.yMax);
  }

  function applyViewFromInputs() {
    const parse = (el) => Number.parseFloat(String(el.value).trim().replace(/[−–—]/g, '-').replace(/,/g, ''));
    const xMin = parse(els.xMinInput), xMax = parse(els.xMaxInput), yMin = parse(els.yMinInput), yMax = parse(els.yMaxInput);
    if (![xMin, xMax, yMin, yMax].every(Number.isFinite) || !(xMax > xMin) || !(yMax > yMin)) {
      showToast('坐标范围需要满足：最小值 < 最大值', true);
      return;
    }
    plotter.setView({ xMin, xMax, yMin, yMax });
    els.formulaInput.focus({ preventScroll: true });
  }

  /* ───────────── events ───────────── */

  function bindEvents() {
    els.formulaInput.addEventListener('input', () => {
      if (state.composing) return;
      clearTimeout(state.debounceTimer);
      state.debounceTimer = setTimeout(() => runAnalysis(), 150);
    });
    els.formulaInput.addEventListener('compositionstart', () => { state.composing = true; });
    els.formulaInput.addEventListener('compositionend', () => {
      state.composing = false;
      clearTimeout(state.debounceTimer);
      state.debounceTimer = setTimeout(() => runAnalysis(), 80);
    });
    els.formulaInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runAnalysis();
      } else if (e.key === 'Escape') {
        els.formulaInput.blur();
      }
    });
    els.plotBtn.addEventListener('click', () => { runAnalysis(); els.formulaInput.focus({ preventScroll: true }); });

    document.querySelectorAll('.quick-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        els.formulaInput.value = chip.dataset.expr || '';
        runAnalysis({ resetView: true });
      });
    });

    els.brandHome.addEventListener('click', (e) => {
      e.preventDefault();
      els.formulaInput.value = PRESETS[1].input;
      runAnalysis({ resetView: true });
    });

    els.zoomInBtn.addEventListener('click', () => plotter.zoomBy(1.35));
    els.zoomOutBtn.addEventListener('click', () => plotter.zoomBy(1 / 1.35));
    els.homeBtn.addEventListener('click', () => plotter.goHome());

    els.pointsBtn.addEventListener('click', () => {
      state.showPoints = !state.showPoints;
      els.pointsBtn.classList.toggle('is-on', state.showPoints);
      els.pointsBtn.setAttribute('aria-pressed', String(state.showPoints));
      plotter.setOptions({ showPoints: state.showPoints });
    });
    els.gridBtn.addEventListener('click', () => {
      state.showGrid = !state.showGrid;
      els.gridBtn.classList.toggle('is-on', state.showGrid);
      els.gridBtn.setAttribute('aria-pressed', String(state.showGrid));
      plotter.setOptions({ showGrid: state.showGrid });
    });

    els.applyViewBtn.addEventListener('click', applyViewFromInputs);
    [els.xMinInput, els.xMaxInput, els.yMinInput, els.yMaxInput].forEach((input) => {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); applyViewFromInputs(); }
      });
    });

    els.fullscreenBtn.addEventListener('click', async () => {
      try {
        if (!document.fullscreenElement) {
          if (els.plotCard.requestFullscreen) await els.plotCard.requestFullscreen();
          else showToast('当前环境未开启全屏预览');
        } else if (document.exitFullscreen) await document.exitFullscreen();
      } catch (_) { showToast('当前环境未开启全屏预览'); }
    });
    document.addEventListener('fullscreenchange', () => {
      els.fullscreenBtn.classList.toggle('is-on', !!document.fullscreenElement);
      setTimeout(() => plotter.render(), 80);
    });

    els.exportBtn.addEventListener('click', async () => {
      if (!state.model || state.exportBusy) return;
      state.exportBusy = true;
      els.exportBtn.disabled = true;
      const prevText = els.exportBtn.lastChild.textContent;
      try {
        await plotter.exportPNG(`function-${state.model.kind}.png`, 2);
        showToast('PNG 图像已导出到下载目录');
      } catch (err) {
        showToast((err && err.message) || '导出未完成，请重试', true);
      } finally {
        state.exportBusy = false;
        els.exportBtn.disabled = !state.model;
        if (els.exportBtn.lastChild) els.exportBtn.lastChild.textContent = prevText;
      }
    });

    els.helpBtn.addEventListener('click', () => {
      if (typeof els.helpDialog.showModal === 'function') els.helpDialog.showModal();
      else els.helpDialog.setAttribute('open', '');
    });
    els.helpCloseBtn.addEventListener('click', () => els.helpDialog.close());
    els.helpDialog.addEventListener('click', (e) => {
      if (e.target === els.helpDialog) els.helpDialog.close();
    });

    document.addEventListener('keydown', (e) => {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && !els.helpDialog.open) {
        e.preventDefault();
        els.formulaInput.focus();
        els.formulaInput.select();
      }
    });
  }

  /* ───────────── init ───────────── */

  function init() {
    cacheEls();
    renderAtlas();
    plotter = new window.FunctionPlotter(els.plotSvg, els.plotWrap, els.plotTooltip, {
      onViewChange: updateViewInputs
    });
    bindEvents();
    // 首屏主场景：y = x² + 2x + 1
    els.formulaInput.value = 'x^2 + 2x + 1';
    runAnalysis({ resetView: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
