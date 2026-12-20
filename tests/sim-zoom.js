/* 诊断：模拟工具栏放大/缩小与滚轮缩放，检查视图对称性与曲线采样。 */
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const Core = require(path.join(root, 'js/core.js'));
const sandbox = { console, Math, Number, Map, Set };
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'js/plot.js'), 'utf8'), sandbox);
const FunctionPlotter = sandbox.FunctionPlotter || sandbox.window.FunctionPlotter;
const model = Core.analyze('x^2+2x+1');
function makePlotter() {
  const p = Object.create(FunctionPlotter.prototype);
  p.view = { xMin: -5, xMax: 3, yMin: -2.8, yMax: 11.2 };
  p.homeView = { ...p.view };
  p.plot = { l: 54, r: 26, t: 22, b: 34, w: 1800, h: 800 };
  p.W = 1880; p.H = 856;
  p.fn = model.compiled; p.model = model; p.radian = false;
  p.callbacks = { onViewChange() {} };
  p._hideHover = () => {};
  p.render = () => {};
  return p;
}
function curveOk(p) {
  const segs = p._sampleCurve();
  // 对二次函数，单个连续段应覆盖整个视窗，并且每个采样点都落在真实曲线上。
  let maxErr = 0, count = 0;
  for (const seg of segs) for (const pt of seg) { maxErr = Math.max(maxErr, Math.abs(pt.y - (-1 + (pt.x + 1) ** 2))); count++; }
  return { segments: segs.length, points: count, maxErr };
}
for (const steps of [1, 2, 4, 6, 8, 10, 12, 16, 20, 24]) {
  const p = makePlotter();
  for (let i = 0; i < steps; i++) p.zoomBy(1.35);
  const mid = { ...p.view };
  const spanX = mid.xMax - mid.xMin;
  const gStep = 2 * 10 ** Math.floor(Math.log10(spanX / 8));
  for (let i = 0; i < steps; i++) p.zoomBy(1 / 1.35);
  const end = { ...p.view };
  const drift = Math.max(...['xMin','xMax','yMin','yMax'].map(k => Math.abs(end[k] - p.homeView[k])));
  console.log(`plus/minus x${steps}: zoomedSpanX=${spanX.toExponential(3)} gridStep≈${gStep} drift=${drift.toExponential(2)} curve=${JSON.stringify(curveOk(p))}`);
}
// 模拟滚轮：同一屏幕点放大 N 次再缩小 N 次
for (const steps of [4, 8, 12, 20]) {
  const p = makePlotter();
  const pt = { px: p.plot.l + p.plot.w * 0.6, py: p.plot.t + p.plot.h * 0.55 };
  for (let i = 0; i < steps; i++) p.zoomBy(1.1275, pt);
  const midSpan = p.view.xMax - p.view.xMin;
  for (let i = 0; i < steps; i++) p.zoomBy(1 / 1.1275, pt);
  const drift = Math.max(...['xMin','xMax','yMin','yMax'].map(k => Math.abs(p.view[k] - p.homeView[k])));
  console.log(`wheel x${steps}: zoomedSpanX=${midSpan.toExponential(3)} drift=${drift.toExponential(2)} curve=${JSON.stringify(curveOk(p))}`);
}
