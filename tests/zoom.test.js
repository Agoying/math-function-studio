/*
 * 缩放回归测试（Node，无浏览器依赖）。
 * 复现用户反馈：连续按工具栏“放大”到网格很细后，曲线因视口中心漂移而跑出画面；
 * 再按“缩小”时曲线只露出边角/整段消失，看起来像图像出错。
 * 校验：工具栏缩放锚定到曲线上离视口中心最近的点；曲线始终可见；缩回到推荐大小会复位。
 */
'use strict';

globalThis.MathCore = require('../js/core.js');
require('../js/plot.js');
const Core = globalThis.MathCore;
const Plotter = globalThis.FunctionPlotter;

function makePlot(expr, view) {
  const model = Core.analyze(expr);
  const plot = Object.create(Plotter.prototype);
  Object.assign(plot, {
    view: { ...view },
    homeView: { ...view },
    model,
    fn: model.compiled,
    plot: { l: 54, r: 26, t: 24, b: 36, w: 720, h: 400 },
    callbacks: {},
    _hideHover() {},
    render() {},
    setView(next) { this.view = { ...next }; }
  });
  return plot;
}

function curveVisible(plot, samples = 400) {
  const v = plot.view;
  for (let i = 0; i <= samples; i++) {
    const x = v.xMin + (v.xMax - v.xMin) * (i / samples);
    let y;
    try { y = plot.fn(x); } catch (_) { continue; }
    if (Number.isFinite(y) && y > v.yMin && y < v.yMax) return true;
  }
  return false;
}

let passed = 0;
const failures = [];
function check(name, condition, detail) {
  if (condition) passed++;
  else failures.push(name + (detail ? ' :: ' + detail : ''));
}

const home = { xMin: -5, xMax: 3, yMin: -2.8, yMax: 11.2 };

/* 1. 二次函数：连续放大 30 次，曲线一直留在画面内（旧逻辑第 4 次就完全消失）。 */
{
  const plot = makePlot('x^2 + 2x + 1', home);
  let minVisible = Infinity;
  for (let i = 0; i < 30; i++) {
    plot.zoomBy(1.35);
    const v = plot.view;
    const centerX = (v.xMin + v.xMax) / 2;
    const cy = plot.fn(centerX);
    const centerInsideY = Number.isFinite(cy) && cy > v.yMin && cy < v.yMax;
    if (!centerInsideY) minVisible = Math.min(minVisible, i + 1);
    check('quad zoom-in #' + (i + 1) + ' curve visible', curveVisible(plot), JSON.stringify(v));
  }
  check('quad every zoom-in step keeps curve visible', minVisible === Infinity, 'first failure step ' + minVisible);
  check('quad zoom-in actually changes view', plot.view.xMax - plot.view.xMin < 1e-3, String(plot.view.xMax - plot.view.xMin));
  for (let i = 0; i < 30; i++) plot.zoomBy(1 / 1.35);
  const v = plot.view;
  check('quad repeated zoom-out restores exactly to home', v.xMin === home.xMin && v.xMax === home.xMax && v.yMin === home.yMin && v.yMax === home.yMax, JSON.stringify(v));
  check('quad home view shows curve', curveVisible(plot));
}

/* 2. 用户反馈的空白状态：视口中心漂到曲线上方，再点一次“缩小”就能把曲线拉回画面。 */
{
  const blank = { xMin: -2.2042, xMax: 0.20427, yMin: 2.09252, yMax: 6.30747 };
  const plot = makePlot('x^2 + 2x + 1', home);
  plot.view = { ...blank };
  check('blank fixture initially has no curve in view', !curveVisible(plot));
  plot.zoomBy(1 / 1.35);
  check('one zoom-out from blank recenters and shows curve', curveVisible(plot), JSON.stringify(plot.view));
  const cx = (plot.view.xMin + plot.view.xMax) / 2;
  const cy = (plot.view.yMin + plot.view.yMax) / 2;
  check('zoom-out center sits on curve at viewport center', Math.abs(plot.fn(cx) - cy) < 1e-9, `f(${cx})=${plot.fn(cx)} cy=${cy}`);
}

/* 3. 滚轮/双击传入明确鼠标像素时，仍以该点为不动点（不被曲线锚点改写）。 */
{
  const plot = makePlot('x^2 + 2x + 1', home);
  const p = { px: plot.plot.l + plot.plot.w * 0.25, py: plot.plot.t + plot.plot.h * 0.75 };
  const before = { ...plot.view };
  const dataX = before.xMin + ((p.px - plot.plot.l) / plot.plot.w) * (before.xMax - before.xMin);
  const dataY = before.yMax - ((p.py - plot.plot.t) / plot.plot.h) * (before.yMax - before.yMin);
  plot.zoomBy(1.5, p);
  const v = plot.view;
  const afterX = v.xMin + ((p.px - plot.plot.l) / plot.plot.w) * (v.xMax - v.xMin);
  const afterY = v.yMax - ((p.py - plot.plot.t) / plot.plot.h) * (v.yMax - v.yMin);
  check('explicit wheel anchor x fixed', Math.abs(afterX - dataX) < 1e-10, `${afterX} vs ${dataX}`);
  check('explicit wheel anchor y fixed', Math.abs(afterY - dataY) < 1e-10, `${afterY} vs ${dataY}`);
}

/* 4. 三角函数与有理函数：沿曲线缩放不会丢失分支。 */
for (const expr of ['tan(x)', 'sin(x)', '1/x', '2^x', 'ln(x)']) {
  const view = expr === 'tan(x)' || expr === 'sin(x)'
    ? { xMin: -2 * Math.PI, xMax: 2 * Math.PI, yMin: -2.5, yMax: 2.5 }
    : { xMin: -5, xMax: 5, yMin: -5, yMax: 8 };
  const plot = makePlot(expr, view);
  let ok = true;
  for (let i = 0; i < 15; i++) {
    plot.zoomBy(1.35);
    if (!curveVisible(plot)) { ok = false; break; }
  }
  check(expr + ' curve stays visible through 15 zoom-ins', ok, JSON.stringify(plot.view));
  for (let i = 0; i < 20; i++) plot.zoomBy(1 / 1.35);
  const v = plot.view;
  check(expr + ' zooming back restores home', v.xMin === view.xMin && v.xMax === view.xMax && v.yMin === view.yMin && v.yMax === view.yMax, JSON.stringify(v));
}

/* 5. 没有函数时仍按视口中心缩放，缩小到推荐大小后复位。 */
{
  const plot = Object.create(Plotter.prototype);
  Object.assign(plot, { view: { ...home }, homeView: { ...home }, model: null, fn: null, plot: { l: 54, r: 26, t: 24, b: 36, w: 720, h: 400 }, callbacks: {}, _hideHover() {}, render() {}, setView(next) { this.view = { ...next }; } });
  plot.zoomBy(1.35);
  check('empty plot zooms in', plot.view.xMax - plot.view.xMin < home.xMax - home.xMin);
  plot.zoomBy(1 / 1.35);
  check('empty plot zoom out restores home', plot.view.xMin === home.xMin && plot.view.yMax === home.yMax, JSON.stringify(plot.view));
}

/* 6. 坐标轴刻度文本：大跨度缩小后整数末尾的 0 不能被当成小数末尾 0 删掉。 */
{
  const PM = globalThis.PlotMath;
  const cases = [
    [20, 10, '20'], [10, 5, '10'], [-20, 10, '−20'], [100, 50, '100'],
    [0, 10, '0'], [0.5, 0.5, '0.5'], [-1.5, 0.5, '−1.5'], [1.25, 0.25, '1.25'],
    [12.5, 2.5, '12.5'], [30, 15, '30']
  ];
  for (const [v, step, expected] of cases) {
    const actual = PM.tickText(v, step);
    check(`tick ${v} / step ${step} → ${expected}`, actual === expected, `got ${actual}`);
  }
  // 常见步长逐个检查：标签还原成数字后必须与刻度值一致。
  for (const step of [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 500]) {
    for (const k of [-4, -3, -2, -1, 1, 2, 3, 4]) {
      const v = k * step;
      const txt = PM.tickText(v, step);
      const cleaned = txt.replace('−', '-');
      check(`tick ${v} step ${step} numeric value preserved`, Math.abs(Number(cleaned) - v) <= Math.abs(v) * 1e-8, `label ${txt} for ${v}`);
    }
  }
}

console.log(`zoom regression: ${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.error('FAIL ' + f);
  process.exit(1);
}
