/*!
 * 函数实验室 · FunctionPlotter
 * 零依赖 SVG 绘图器：自适应采样、渐近线断点、关键点、悬浮读数、缩放平移与 PNG 导出。
 */
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const Core = root.MathCore;
  const FONT = '"Candara", "Segoe UI", "Microsoft YaHei", sans-serif';
  const SERIF = '"Cambria Math", "Georgia", "Times New Roman", serif';

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function isFiniteNum(v) { return typeof v === 'number' && Number.isFinite(v); }

  function niceStep(span, target) {
    const raw = Math.abs(span) / Math.max(1, target);
    if (!(raw > 0) || !Number.isFinite(raw)) return 1;
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const f = raw / pow;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
  }

  function ticksFor(min, max, step) {
    const out = [];
    const start = Math.ceil(min / step - 1e-9) * step;
    const count = Math.min(400, Math.floor((max - start) / step + 1e-9) + 1);
    for (let i = 0; i < count; i++) {
      const v = start + i * step;
      out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    }
    return out;
  }

  function tickText(v, step) {
    if (Math.abs(v) < step * 1e-8) return '0';
    const absStep = Math.abs(step);
    if (absStep >= 1 || absStep === 0) {
      let s = Core.fmtNumber(v, { fraction: false, digits: 6 });
      // 只去掉小数部分末尾的 0；整数刻度（10、20、100…）的 0 必须保留，
      // 否则缩小视野、步长变大后会把 20 显示成 2，造成“坐标轴错乱”。
      if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
      return s.replace('-', '−');
    }
    // 按步长本身的小数位数取精度：步长 0.25 必须保留 2 位小数，不能按数量级只保留 1 位。
    const stepText = absStep.toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
    const dot = stepText.indexOf('.');
    const decimals = dot < 0 ? 0 : Math.min(8, stepText.length - dot - 1);
    let s = v.toFixed(decimals);
    if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s.replace('-', '−');
  }

  class FunctionPlotter {
    constructor(svg, wrap, tooltip, callbacks = {}) {
      this.svg = svg;
      this.wrap = wrap;
      this.tooltip = tooltip;
      this.callbacks = callbacks;
      this.view = { xMin: -10, xMax: 10, yMin: -8, yMax: 8 };
      this.homeView = { ...this.view };
      this.model = null;
      this.fn = null;
      this.expression = '';
      this.showGrid = true;
      this.showPoints = true;
      this.radian = false;
      this.W = 800;
      this.H = 460;
      this.plot = { l: 54, r: 26, t: 24, b: 36, w: 720, h: 400 };
      this.hover = { lines: [], dot: null, visible: false };
      this.drag = null;
      this._bind();
      if (typeof ResizeObserver !== 'undefined') {
        this._ro = new ResizeObserver(() => this.render());
        this._ro.observe(this.wrap);
      }
    }

    /* ───────────── view / model API ───────────── */

    setModel(model) {
      this.model = model;
      this.fn = model && model.compiled ? model.compiled : null;
      this.expression = model ? model.expression : '';
      this._hideHover();
      this.render();
    }

    clearModel() {
      this.model = null;
      this.fn = null;
      this._hideHover();
      this.render();
    }

    setView(view, notify = true) {
      const v = this._sanitizeView(view);
      this.view = v;
      if (notify && this.callbacks.onViewChange) this.callbacks.onViewChange(this.getView());
      this._hideHover();
      this.render();
    }

    setHomeView(view) {
      this.homeView = this._sanitizeView(view);
    }

    goHome() {
      this.setView({ ...this.homeView });
    }

    setOptions(opts) {
      if ('showGrid' in opts) this.showGrid = !!opts.showGrid;
      if ('showPoints' in opts) this.showPoints = !!opts.showPoints;
      this.render();
    }

    /** 三角函数使用弧度制横轴：主刻度按 π 的有理倍数取点并标注。 */
    setRadian(flag) {
      const next = !!flag;
      if (this.radian === next) return;
      this.radian = next;
      this._hideHover();
      this.render();
    }

    getView() { return { ...this.view }; }

    _sanitizeView(view) {
      const spanX = (view.xMax - view.xMin) * ((view.xMax - view.xMin) < 0 ? -1 : 1);
      const spanY = (view.yMax - view.yMin) * ((view.yMax - view.yMin) < 0 ? -1 : 1);
      const clampSpan = (s) => clamp(Number.isFinite(s) ? s : 10, 1e-4, 1e8);
      const a = clampSpan(spanX), b = clampSpan(spanY);
      const out = { ...view };
      if (!(out.xMax > out.xMin) || !Number.isFinite(out.xMin) || !Number.isFinite(out.xMax)) { out.xMin = -10; out.xMax = 10; }
      if (!(out.yMax > out.yMin) || !Number.isFinite(out.xMin) || !Number.isFinite(out.yMax)) { out.yMin = -8; out.yMax = 8; }
      if (out.xMax - out.xMin > 1e8) out.xMax = out.xMin + 1e8;
      if (out.xMax - out.xMin < 1e-4) out.xMax = out.xMin + 1e-4;
      if (out.yMax - out.yMin > 1e8) out.yMax = out.yMin + 1e8;
      if (out.yMax - out.yMin < 1e-4) out.yMax = out.yMin + 1e-4;
      return out;
    }

    /**
     * 工具栏 +/- 使用的缩放锚点：在当前视野中寻找曲线上离视口中心最近的点。
     * 这样连续放大时曲线始终经过视口中心；即使曲线此前已跑出视野，
     * 再点一次缩放也会把视野拉回曲线，而不会越缩越偏。
     * 滚轮和双击传入明确的鼠标位置，不使用该锚点。
     */
    _curveZoomAnchor() {
      const { view, plot, fn } = this;
      if (!fn) return null;
      const midPx = plot.l + plot.w / 2, midPy = plot.t + plot.h / 2;
      const spanX = view.xMax - view.xMin;
      let best = null, bestD = Infinity;
      const consider = (x, y) => {
        if (!isFiniteNum(x) || !isFiniteNum(y) || Math.abs(y) > 1e15) return;
        const px = this._X(x), py = this._Y(y);
        if (!isFiniteNum(px) || !isFiniteNum(py)) return;
        const d = (px - midPx) * (px - midPx) + (py - midPy) * (py - midPy);
        if (d < bestD) { bestD = d; best = { px, py }; }
      };
      const samples = 320;
      for (let i = 0; i <= samples; i++) {
        const x = view.xMin + spanX * (i / samples);
        let y;
        try { y = fn(x); } catch (_) { continue; }
        consider(x, y);
      }
      // 正切等函数可能整段采样都落在渐近线附近：再用关键点兜底。
      if (!best && this.model && Array.isArray(this.model.keyPoints)) {
        for (const kp of this.model.keyPoints) if (kp) consider(kp.x, kp.y);
      }
      return best;
    }

    zoomBy(factor, center = null) {
      const autoCenter = center == null;
      const p = center || this._curveZoomAnchor() || { px: this.plot.l + this.plot.w / 2, py: this.plot.t + this.plot.h / 2 };
      const v = this.view;
      const spanX = v.xMax - v.xMin, spanY = v.yMax - v.yMin;
      const cx = v.xMin + ((p.px - this.plot.l) / this.plot.w) * spanX;
      const cy = v.yMax - ((p.py - this.plot.t) / this.plot.h) * spanY;
      const f = clamp(factor, 0.25, 4);
      const anchorInside = p.px >= this.plot.l && p.px <= this.plot.l + this.plot.w &&
        p.py >= this.plot.t && p.py <= this.plot.t + this.plot.h;
      let next;
      if (autoCenter && !anchorInside) {
        // 曲线已跑出画面时，锚点位于视口之外。直接以锚点为中心重设视野；
        // 否则“在视口外取锚点再缩小”会把整个视口推得离曲线更远。
        const nextSpanX = spanX / f, nextSpanY = spanY / f;
        next = {
          xMin: cx - nextSpanX / 2, xMax: cx + nextSpanX / 2,
          yMin: cy - nextSpanY / 2, yMax: cy + nextSpanY / 2
        };
      } else {
        next = {
          xMin: cx - (cx - v.xMin) / f, xMax: cx + (v.xMax - cx) / f,
          yMin: cy - (cy - v.yMin) / f, yMax: cy + (v.yMax - cy) / f
        };
      }
      // 工具栏缩小到推荐视野大小后回到推荐视图，避免一直缩小到空白网格。
      if (autoCenter && f < 1 && this.homeView) {
        const homeSpanX = this.homeView.xMax - this.homeView.xMin;
        const homeSpanY = this.homeView.yMax - this.homeView.yMin;
        if ((next.xMax - next.xMin) >= homeSpanX - 1e-12 || (next.yMax - next.yMin) >= homeSpanY - 1e-12) {
          this.goHome();
          return;
        }
      }
      this.setView(next);
    }

    /* ───────────── events ───────────── */

    _bind() {
      this._onMove = (e) => this._handlePointerMove(e);
      this._onDown = (e) => this._handlePointerDown(e);
      this._onUp = (e) => this._handlePointerUp(e);
      this._onLeave = () => { if (!this.drag) this._hideHover(); };
      this._onWheel = (e) => {
        const p = this._eventPoint(e);
        if (!this._insidePlot(p.px, p.py)) return;
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0012);
        this.zoomBy(clamp(factor, 0.6, 1.6), p);
      };
      this._onDbl = (e) => {
        const p = this._eventPoint(e);
        if (this._insidePlot(p.px, p.py)) this.zoomBy(1.65, p);
      };
      this.wrap.addEventListener('pointermove', this._onMove);
      this.wrap.addEventListener('pointerdown', this._onDown);
      this.wrap.addEventListener('pointerup', this._onUp);
      this.wrap.addEventListener('pointercancel', this._onUp);
      this.wrap.addEventListener('pointerleave', this._onLeave);
      this.wrap.addEventListener('wheel', this._onWheel, { passive: false });
      this.wrap.addEventListener('dblclick', this._onDbl);
    }

    _eventPoint(e) {
      const rect = this.wrap.getBoundingClientRect();
      return {
        px: ((e.clientX - rect.left) / Math.max(1, rect.width)) * this.W,
        py: ((e.clientY - rect.top) / Math.max(1, rect.height)) * this.H,
        cssX: e.clientX - rect.left, cssY: e.clientY - rect.top,
        rectW: rect.width, rectH: rect.height
      };
    }

    _insidePlot(px, py) {
      return px >= this.plot.l && px <= this.plot.l + this.plot.w && py >= this.plot.t && py <= this.plot.t + this.plot.h;
    }

    _handlePointerDown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const p = this._eventPoint(e);
      if (!this._insidePlot(p.px, p.py)) return;
      this.drag = {
        id: e.pointerId, startPx: p.px, startPy: p.py, moved: false,
        view: { ...this.view }, rectW: p.rectW, rectH: p.rectH
      };
      try { this.wrap.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
      this.wrap.classList.add('is-dragging');
      this._hideHover();
    }

    _handlePointerMove(e) {
      const p = this._eventPoint(e);
      if (this.drag) {
        const dx = p.px - this.drag.startPx, dy = p.py - this.drag.startPy;
        if (!this.drag.moved && Math.hypot(dx, dy) < 3) return;
        this.drag.moved = true;
        const spanX = this.drag.view.xMax - this.drag.view.xMin;
        const spanY = this.drag.view.yMax - this.drag.view.yMin;
        const sx = dx / this.plot.w * spanX;
        const sy = dy / this.plot.h * spanY;
        this.setView({
          xMin: this.drag.view.xMin - sx, xMax: this.drag.view.xMax - sx,
          yMin: this.drag.view.yMin + sy, yMax: this.drag.view.yMax + sy
        });
        return;
      }
      this._updateHover(p);
    }

    _handlePointerUp(e) {
      if (!this.drag) return;
      try { this.wrap.releasePointerCapture(this.drag.id); } catch (_) { /* noop */ }
      this.drag = null;
      this.wrap.classList.remove('is-dragging');
    }

    /* ───────────── rendering ───────────── */

    _measure() {
      const cw = this.wrap.clientWidth || this.svg.clientWidth || 800;
      const ch = this.wrap.clientHeight || this.svg.clientHeight || 460;
      this.W = Math.max(320, cw);
      this.H = Math.max(280, ch);
      const left = this.W < 520 ? 40 : 54;
      const right = this.W < 520 ? 14 : 26;
      const top = 22;
      const bottom = 34;
      this.plot = { l: left, r: right, t: top, b: bottom, w: Math.max(50, this.W - left - right), h: Math.max(50, this.H - top - bottom) };
    }

    _X(x) { return this.plot.l + ((x - this.view.xMin) / (this.view.xMax - this.view.xMin)) * this.plot.w; }
    _Y(y) { return this.plot.t + ((this.view.yMax - y) / (this.view.yMax - this.view.yMin)) * this.plot.h; }
    _invX(px) { return this.view.xMin + ((px - this.plot.l) / this.plot.w) * (this.view.xMax - this.view.xMin); }
    _invY(py) { return this.view.yMax - ((py - this.plot.t) / this.plot.h) * (this.view.yMax - this.view.yMin); }

    render() {
      this._measure();
      const { W, H, plot, view } = this;
      const svg = this.svg;
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.setAttribute('width', W);
      svg.setAttribute('height', H);

      const make = (tag, attrs = {}, parent = svg) => {
        const node = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) {
          if (v === null || v === undefined) continue;
          node.setAttribute(k, String(v));
        }
        if (parent) parent.appendChild(node);
        return node;
      };
      const label = (parent, x, y, text, attrs = {}) => {
        const t = make('text', {
          x, y, fill: '#68756d', 'font-family': FONT, 'font-size': 12,
          'font-weight': 500, ...attrs
        }, parent);
        t.textContent = text;
        return t;
      };

      const defs = make('defs');
      const clip = make('clipPath', { id: 'plot-clip' }, defs);
      make('rect', { x: plot.l, y: plot.t, width: plot.w, height: plot.h }, clip);

      make('rect', { x: 0, y: 0, width: W, height: H, fill: '#fffdf8' });

      // 坐标范围失效的极端情况
      const spanX = view.xMax - view.xMin, spanY = view.yMax - view.yMin;
      const targetX = Math.max(3, Math.round(plot.w / 84));
      const radStep = this.radian ? Core.radianStep(spanX, targetX) : null;
      const radTicks = radStep ? Core.radianTicks(view.xMin, view.xMax, radStep) : null;
      const stepX = radStep ? radStep.value : niceStep(spanX, targetX);
      const stepY = niceStep(spanY, Math.max(3, Math.round(plot.h / 58)));
      const xt = radTicks ? radTicks.map((t) => t.value) : ticksFor(view.xMin, view.xMax, stepX);
      const xtLabels = radTicks ? new Map(radTicks.map((t) => [t.k, t.label])) : null;
      const yt = ticksFor(view.yMin, view.yMax, stepY);

      /* grid */
      if (this.showGrid) {
        const gMinor = make('g', { 'aria-hidden': 'true' });
        const gMajor = make('g', { 'aria-hidden': 'true' });
        const xMajorPx = (stepX / spanX) * plot.w;
        const yMajorPx = (stepY / spanY) * plot.h;
        const subX = xMajorPx >= 78 ? 5 : xMajorPx >= 42 ? 2 : 1;
        const subY = yMajorPx >= 62 ? 4 : yMajorPx >= 34 ? 2 : 1;
        if (subX > 1) {
          for (const tv of xt) for (let s = 1; s < subX; s++) {
            const xv = tv - stepX + (s * stepX / subX);
            if (xv <= view.xMin || xv >= view.xMax) continue;
            const px = this._X(xv);
            make('line', { x1: px, y1: plot.t, x2: px, y2: plot.t + plot.h, stroke: '#e9e6dc', 'stroke-width': 0.7 }, gMinor);
          }
        }
        if (subY > 1) {
          for (const tv of yt) for (let s = 1; s < subY; s++) {
            const yv = tv - stepY + (s * stepY / subY);
            if (yv <= view.yMin || yv >= view.yMax) continue;
            const py = this._Y(yv);
            make('line', { x1: plot.l, y1: py, x2: plot.l + plot.w, y2: py, stroke: '#e9e6dc', 'stroke-width': 0.7 }, gMinor);
          }
        }
        for (const tv of xt) {
          const px = this._X(tv);
          if (px < plot.l - 0.5 || px > plot.l + plot.w + 0.5) continue;
          make('line', { x1: px, y1: plot.t, x2: px, y2: plot.t + plot.h, stroke: '#d9d8cd', 'stroke-width': 1 }, gMajor);
        }
        for (const tv of yt) {
          const py = this._Y(tv);
          if (py < plot.t - 0.5 || py > plot.t + plot.h + 0.5) continue;
          make('line', { x1: plot.l, y1: py, x2: plot.l + plot.w, y2: py, stroke: '#d9d8cd', 'stroke-width': 1 }, gMajor);
        }
      }

      const xAxisIn = view.yMin <= 0 && view.yMax >= 0;
      const yAxisIn = view.xMin <= 0 && view.xMax >= 0;
      const axisY = this._Y(0), axisX = this._X(0);

      /* asymptotes */
      if (this.model && Array.isArray(this.model.asymptotes)) {
        const gA = make('g', { 'clip-path': 'url(#plot-clip)', 'aria-hidden': 'true' });
        for (const a of this.model.asymptotes) {
          if (!a) continue;
          if (a.type === 'verticalFormula' && isFiniteNum(a.w) && Math.abs(a.w) > 1e-12) {
            // 解 ωx + φ = shift + kπ：tan/sec 取 π/2，cot/csc 取 0。
            const shift = a.mode === 'tan' || a.mode === 'sec' ? Math.PI / 2 : 0;
            const base = (shift - (a.phi || 0)) / a.w;
            const spacing = Math.PI / Math.abs(a.w);
            const k0 = Math.ceil((view.xMin - base) / spacing - 1e-9);
            const k1 = Math.floor((view.xMax - base) / spacing + 1e-9);
            const count = Math.min(80, Math.max(0, k1 - k0 + 1));
            let labelled = false;
            for (let i = 0; i < count; i++) {
              const v = base + (k0 + i) * spacing;
              if (v <= view.xMin + 1e-7 || v >= view.xMax - 1e-7) continue;
              const px = this._X(v);
              make('line', { x1: px, y1: plot.t, x2: px, y2: plot.t + plot.h, stroke: '#a7b4ac', 'stroke-width': 1.2, 'stroke-dasharray': '5 6' }, gA);
              if (!labelled) {
                const angle = this.radian ? Core.formatAngle(v) : Core.fmtNumber(v, { fraction: false, digits: 4 });
                const tx = px + 18 > plot.l + plot.w ? px - 7 : px + 7;
                label(gA, tx, plot.t + plot.h - 9, `x = ${angle}`, { 'text-anchor': tx < px ? 'end' : 'start', 'font-size': 10.5, fill: '#7f8d85' });
                labelled = true;
              }
            }
            continue;
          }
          if (!isFiniteNum(a.value)) continue;
          if (a.type === 'horizontal' && a.value > view.yMin && a.value < view.yMax) {
            const py = this._Y(a.value);
            make('line', { x1: plot.l, y1: py, x2: plot.l + plot.w, y2: py, stroke: '#a7b4ac', 'stroke-width': 1.2, 'stroke-dasharray': '5 6' }, gA);
            label(gA, plot.l + plot.w - 10, py - 7, `y = ${Core.fmtNumber(a.value, { fraction: false, digits: 5 })}`, { 'text-anchor': 'end', 'font-size': 11, fill: '#7f8d85' });
          } else if (a.type === 'vertical' && a.value > view.xMin && a.value < view.xMax) {
            const px = this._X(a.value);
            make('line', { x1: px, y1: plot.t, x2: px, y2: plot.t + plot.h, stroke: '#a7b4ac', 'stroke-width': 1.2, 'stroke-dasharray': '5 6' }, gA);
            label(gA, px + 7, plot.t + 16, `x = ${Core.fmtNumber(a.value, { fraction: false, digits: 5 })}`, { 'font-size': 11, fill: '#7f8d85' });
          }
        }
      }

      /* axes + ticks */
      const gAxes = make('g', { 'aria-hidden': 'true' });
      if (xAxisIn) {
        make('line', { x1: plot.l, y1: axisY, x2: plot.l + plot.w + 6, y2: axisY, stroke: '#25342c', 'stroke-width': 1.5 }, gAxes);
        make('path', { d: `M ${plot.l + plot.w + 12} ${axisY} L ${plot.l + plot.w + 4} ${axisY - 4} L ${plot.l + plot.w + 4} ${axisY + 4} Z`, fill: '#25342c' }, gAxes);
      }
      if (yAxisIn) {
        make('line', { x1: axisX, y1: plot.t + plot.h, x2: axisX, y2: plot.t - 6, stroke: '#25342c', 'stroke-width': 1.5 }, gAxes);
        make('path', { d: `M ${axisX} ${plot.t - 12} L ${axisX - 4} ${plot.t - 4} L ${axisX + 4} ${plot.t - 4} Z`, fill: '#25342c' }, gAxes);
      }

      const xLabelY = xAxisIn ? clamp(axisY + 19, plot.t + 14, plot.t + plot.h - 4) : plot.t + plot.h + 20;
      const yLabelX = yAxisIn ? clamp(axisX - 9, plot.l + 30, plot.l + plot.w - 8) : plot.l - 8;
      for (const tv of xt) {
        const px = this._X(tv);
        if (px < plot.l - 0.5 || px > plot.l + plot.w + 0.5) continue;
        if (Math.abs(tv) < stepX * 1e-8) continue;
        make('line', { x1: px, y1: xAxisIn ? axisY - 3 : plot.t + plot.h, x2: px, y2: xAxisIn ? axisY + 3 : plot.t + plot.h + 5, stroke: '#42544a', 'stroke-width': 1.2 }, gAxes);
        const tickLabel = xtLabels ? xtLabels.get(Math.round(tv / stepX)) : tickText(tv, stepX);
        if (tickLabel) label(gAxes, px, xLabelY, tickLabel, { 'text-anchor': 'middle' });
      }
      for (const tv of yt) {
        const py = this._Y(tv);
        if (py < plot.t - 0.5 || py > plot.t + plot.h + 0.5) continue;
        if (Math.abs(tv) < stepY * 1e-8) continue;
        make('line', { x1: yAxisIn ? axisX - 3 : plot.l, y1: py, x2: yAxisIn ? axisX + 3 : plot.l - 5, y2: py, stroke: '#42544a', 'stroke-width': 1.2 }, gAxes);
        label(gAxes, yLabelX, py + 4, tickText(tv, stepY), { 'text-anchor': yAxisIn ? 'end' : 'end' });
      }
      if (xAxisIn && yAxisIn) {
        label(gAxes, axisX - 9, clamp(axisY + 18, plot.t + 14, plot.t + plot.h - 4), '0', { 'text-anchor': 'end', 'font-size': 11 });
      }
      if (this.radian) {
        label(gAxes, plot.l + plot.w - 8, plot.t + plot.h - 8, 'x (rad)', { 'text-anchor': 'end', 'font-family': FONT, 'font-size': 12.5, 'font-weight': 650, fill: '#25342c' });
      } else {
        label(gAxes, plot.l + plot.w + 12, xAxisIn ? axisY + 19 : plot.t + plot.h + 20, 'x', { 'font-family': SERIF, 'font-style': 'italic', 'font-size': 15, 'font-weight': 600, fill: '#25342c', 'text-anchor': 'middle' });
      }
      label(gAxes, yAxisIn ? axisX + 13 : plot.l + 10, plot.t - 4, 'y', { 'font-family': SERIF, 'font-style': 'italic', 'font-size': 15, 'font-weight': 600, fill: '#25342c' });

      /* curve */
      if (this.fn) {
        const gCurve = make('g', { 'clip-path': 'url(#plot-clip)' });
        const segments = this._sampleCurve();
        let d = '';
        for (const seg of segments) {
          if (seg.length < 2) continue;
          for (let i = 0; i < seg.length; i++) {
            d += (i === 0 ? 'M' : 'L') + this._X(seg[i].x).toFixed(2) + ' ' + this._Y(seg[i].y).toFixed(2) + ' ';
          }
        }
        if (d) {
          make('path', { d, fill: 'none', stroke: '#ff7b4d', 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.11 }, gCurve);
          make('path', { d, fill: 'none', stroke: '#ee5b2f', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, gCurve);
        }
      }

      /* key points */
      const pointLabelBoxes = [];
      if (this.fn && this.model && this.showPoints && Array.isArray(this.model.keyPoints)) {
        const gPts = make('g', { 'clip-path': 'url(#plot-clip)' });
        for (const kp of this.model.keyPoints) {
          if (!kp || !isFiniteNum(kp.x) || !isFiniteNum(kp.y)) continue;
          if (kp.x <= view.xMin || kp.x >= view.xMax || kp.y <= view.yMin || kp.y >= view.yMax) continue;
          const px = this._X(kp.x), py = this._Y(kp.y);
          make('circle', { cx: px, cy: py, r: 9, fill: '#fffdf8', opacity: 0.95 }, gPts);
          make('circle', { cx: px, cy: py, r: 4.6, fill: '#ee5b2f', stroke: '#fffdf8', 'stroke-width': 2 }, gPts);
          if (!kp.label) continue;
          const flipX = px > plot.l + plot.w - 120;
          const flipY = py < plot.t + 32;
          const tx = px + (flipX ? -11 : 11);
          const ty = py + (flipY ? 21 : -11);
          const approxW = Math.min(150, kp.label.length * 11.5 + 8);
          const box = { x1: flipX ? tx - approxW : tx, x2: flipX ? tx : tx + approxW, y1: ty - 13, y2: ty + 4 };
          const collides = pointLabelBoxes.some((b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2));
          if (collides) continue;
          pointLabelBoxes.push(box);
          const t = make('text', {
            x: tx, y: ty, 'text-anchor': flipX ? 'end' : 'start',
            'font-family': FONT, 'font-size': 12, 'font-weight': 700, fill: '#394a40',
            stroke: '#fffdf8', 'stroke-width': 4, 'paint-order': 'stroke', 'stroke-linejoin': 'round'
          }, gPts);
          t.textContent = kp.label;
        }
      }

      /* border */
      make('rect', { x: plot.l, y: plot.t, width: plot.w, height: plot.h, fill: 'none', stroke: '#d4d5c9', 'stroke-width': 1 });

      /* 弧度制标识：方便区分三角函数图与普通十进制度轴 */
      if (this.radian) {
        const gBadge = make('g', { 'aria-hidden': 'true', 'pointer-events': 'none' });
        make('rect', { x: plot.l + 10, y: plot.t + 9, width: 146, height: 24, rx: 12, fill: '#fff8eb', stroke: '#e8d7ba', 'stroke-width': 1 }, gBadge);
        label(gBadge, plot.l + 83, plot.t + 25, 'x 轴 · 弧度制 (rad)', { 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 650, fill: '#855a22' });
      }

      /* hover layer */
      const gHover = make('g', { 'clip-path': 'url(#plot-clip)', 'data-hover': 'true', visibility: 'hidden' });
      const vLine = make('line', { x1: 0, y1: plot.t, x2: 0, y2: plot.t + plot.h, stroke: '#68756d', 'stroke-width': 1, 'stroke-dasharray': '3 4' }, gHover);
      const hLine = make('line', { x1: plot.l, y1: 0, x2: plot.l + plot.w, y2: 0, stroke: '#68756d', 'stroke-width': 1, 'stroke-dasharray': '3 4' }, gHover);
      const dotHalo = make('circle', { cx: 0, cy: 0, r: 10, fill: '#ee5b2f', opacity: 0.16 }, gHover);
      const dot = make('circle', { cx: 0, cy: 0, r: 5, fill: '#ee5b2f', stroke: '#fffdf8', 'stroke-width': 2.2 }, gHover);
      this.hover = { lines: [vLine, hLine], dot, halo: dotHalo, group: gHover, visible: false };
      this._hideHover();
    }

    _sampleCurve() {
      const { view, plot, fn } = this;
      const spanX = view.xMax - view.xMin, spanY = view.yMax - view.yMin;
      const extMin = view.yMin - spanY * 2.2, extMax = view.yMax + spanY * 2.2;
      const n = Math.max(720, Math.min(3600, Math.round(plot.w * 2.4)));
      const safeEval = (x) => { try { return fn(x); } catch (_) { return NaN; } };
      const segments = [];
      let current = [];
      let prev = null;
      const flush = () => { if (current.length >= 2) segments.push(current); current = []; };
      for (let i = 0; i <= n; i++) {
        const x = view.xMin + (spanX * i) / n;
        const y = safeEval(x);
        const valid = isFiniteNum(y) && y >= extMin && y <= extMax;
        if (!valid) { flush(); prev = { x, y, valid: false }; continue; }
        if (prev && prev.valid && current.length > 0) {
          const jump = Math.abs(y - prev.y) > spanY * 0.75;
          if (jump) {
            const xm = (x + prev.x) / 2, ym = safeEval(xm);
            const lo = Math.min(prev.y, y), hi = Math.max(prev.y, y);
            const between = isFiniteNum(ym) && ym >= lo - spanY * 0.06 && ym <= hi + spanY * 0.06;
            const poleLike = !isFiniteNum(ym) || ym < extMin || ym > extMax || !between;
            if (poleLike) { flush(); current = [{ x, y }]; prev = { x, y, valid: true }; continue; }
          }
        } else if (!prev || !prev.valid) {
          current = [];
        }
        current.push({ x, y });
        prev = { x, y, valid: true };
      }
      flush();
      // 单点段没有绘制意义
      return segments.filter((s) => s.length >= 2);
    }

    /* ───────────── hover readout ───────────── */

    _updateHover(p) {
      if (!this.fn || !this._insidePlot(p.px, p.py)) { this._hideHover(); return; }
      const x = this._invX(p.px), y = this.fn(x);
      if (!isFiniteNum(y) || y < this.view.yMin || y > this.view.yMax) { this._hideHover(); return; }
      const px = this._X(x), py = this._Y(y);
      const h = this.hover;
      if (!h || !h.group) return;
      h.lines[0].setAttribute('x1', px); h.lines[0].setAttribute('x2', px);
      h.lines[1].setAttribute('y1', py); h.lines[1].setAttribute('y2', py);
      h.dot.setAttribute('cx', px); h.dot.setAttribute('cy', py);
      h.halo.setAttribute('cx', px); h.halo.setAttribute('cy', py);
      h.group.setAttribute('visibility', 'visible');
      h.visible = true;

      const rect = this.wrap.getBoundingClientRect();
      const scaleX = rect.width / this.W, scaleY = rect.height / this.H;
      const cx = px * scaleX, cy = py * scaleY;
      let xText = Core.fmtNumber(x, { fraction: false, digits: 5 });
      if (this.radian) {
        const approx = Core.radianApprox(x, { maxDen: 36, tol: 1e-4 });
        if (approx) xText = `${approx} ≈ ${xText}`;
      }
      const yText = Core.fmtNumber(y, { fraction: false, digits: 5 });
      const xKey = this.radian ? 'x (rad)' : 'x';
      this.tooltip.innerHTML = `<div class="tooltip-row"><span>${xKey}</span><strong>${xText}</strong></div><div class="tooltip-row"><span>y</span><strong>${yText}</strong></div><div class="tooltip-formula">${this._escape(this.expression)}</div>`;
      this.tooltip.classList.add('is-visible');
      const tw = this.tooltip.offsetWidth || 180, th = this.tooltip.offsetHeight || 86;
      let left = cx + 16;
      if (left + tw > rect.width - 8) left = cx - tw - 16;
      left = clamp(left, 8, Math.max(8, rect.width - tw - 8));
      let top = cy - th - 14;
      if (top < 8) top = cy + 16;
      top = clamp(top, 8, Math.max(8, rect.height - th - 8));
      this.tooltip.style.left = left + 'px';
      this.tooltip.style.top = top + 'px';
    }

    _hideHover() {
      if (this.hover && this.hover.group) {
        this.hover.group.setAttribute('visibility', 'hidden');
        this.hover.visible = false;
      }
      if (this.tooltip) this.tooltip.classList.remove('is-visible');
    }

    _escape(s) {
      return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    /* ───────────── export ───────────── */

    exportPNG(filename = 'function-plot.png', scale = 2) {
      return new Promise((resolve, reject) => {
        try {
          const W = this.W, H = this.H;
          const clone = this.svg.cloneNode(true);
          clone.querySelectorAll('[data-hover]').forEach((n) => n.remove());
          clone.setAttribute('xmlns', NS);
          clone.setAttribute('width', W);
          clone.setAttribute('height', H);
          clone.setAttribute('viewBox', `0 0 ${W} ${H}`);
          const bg = document.createElementNS(NS, 'rect');
          bg.setAttribute('x', '0'); bg.setAttribute('y', '0'); bg.setAttribute('width', W); bg.setAttribute('height', H); bg.setAttribute('fill', '#fffdf8');
          clone.insertBefore(bg, clone.firstChild);
          const xml = new XMLSerializer().serializeToString(clone);
          const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
          const img = new Image();
          img.onload = () => {
            try {
              const canvas = document.createElement('canvas');
              canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
              const ctx = canvas.getContext('2d');
              ctx.fillStyle = '#fffdf8'; ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.setTransform(scale, 0, 0, scale, 0, 0);
              ctx.drawImage(img, 0, 0, W, H);
              canvas.toBlob((blob) => {
                if (!blob) { reject(new Error('图像导出未生成文件')); return; }
                const a = document.createElement('a');
                const href = URL.createObjectURL(blob);
                a.href = href; a.download = filename;
                document.body.appendChild(a); a.click(); a.remove();
                setTimeout(() => URL.revokeObjectURL(href), 1500);
                resolve(true);
              }, 'image/png');
            } catch (err) { reject(err); }
          };
          img.onerror = () => reject(new Error('图像渲染失败，请重试'));
          img.src = url;
        } catch (err) { reject(err); }
      });
    }
  }

  root.FunctionPlotter = FunctionPlotter;
  root.PlotMath = { tickText, niceStep, ticksFor };
})(typeof globalThis !== 'undefined' ? globalThis : window);
