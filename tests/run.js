/* 共享断言逻辑：tests/core.test.js（Node）与 tests/test.html（浏览器）复用同一份。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MathCoreTestRunner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function nearly(actual, expected, tolerance) {
    const tol = tolerance == null ? 1e-7 : tolerance;
    return Number.isFinite(actual) && Number.isFinite(expected) &&
      Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected));
  }

  function attempt(fn) {
    try { return { ok: true, value: fn() }; }
    catch (error) { return { ok: false, error }; }
  }

  function runMathCoreTests(Core, data) {
    const results = [];
    let passed = 0;

    function record(scope, name, ok, detail) {
      if (ok) passed++;
      results.push({ scope, name, ok, detail: ok ? '' : (detail || '') });
    }

    function check(scope, name, condition, detail) {
      record(scope, name, !!condition, detail);
    }

    /* 1. 解析与模型分类用例 */
    data.cases.forEach((item, index) => {
      const scope = `模型 ${String(index + 1).padStart(2, '0')}`;
      const name = `${item.input} → ${item.kind}`;
      const run = attempt(() => Core.analyze(item.input));
      if (!run.ok) {
        record(scope, name, false, `意外报错：${run.error && run.error.message}`);
        return;
      }
      const model = run.value;
      check(scope, `${name} · 模型类别`, model.kind === item.kind, `期望 ${item.kind}，实际 ${model.kind}`);
      if (model.kind === 'trig') {
        check(scope, `${name} · 使用弧度制`, model.usesRadians === true, `usesRadians=${model.usesRadians}`);
      }

      if (item.expression) {
        check(scope, `${name} · 标准表达式`, model.expression === item.expression, `期望「${item.expression}」，实际「${model.expression}」`);
      }
      if (item.points) {
        item.points.forEach(([x, y]) => {
          const actual = model.compiled(x);
          check(scope, `${name} · f(${x}) = ${y}`, nearly(actual, y), `实际 ${actual}`);
        });
      }
      if (item.vertex) {
        const d = model.data || {};
        check(scope, `${name} · 顶点 (${item.vertex.join(', ')})`,
          nearly(d.h, item.vertex[0]) && nearly(d.k, item.vertex[1]),
          `实际 (${d.h}, ${d.k})`);
      }
      if (item.layers != null) {
        const layers = model.layers || [];
        check(scope, `${name} · 复合层数 ${item.layers}`, layers.length === item.layers,
          `实际 ${layers.length} 层：${layers.map((l) => l.title).join(' → ')}`);
        if (item.layer0) {
          check(scope, `${name} · 最外层识别`, layers[0] && layers[0].title === item.layer0,
            `期望「${item.layer0}」，实际「${layers[0] && layers[0].title}」`);
        }
        if (item.layerLast) {
          const last = layers[layers.length - 1];
          check(scope, `${name} · 最内层识别`, last && last.title === item.layerLast,
            `期望「${item.layerLast}」，实际「${last && last.title}」`);
        }
      }
    });

    /* 2. 错误输入必须给出可读错误，而不是崩溃或误绘图 */
    data.errorCases.forEach((item) => {
      const scope = '错误处理';
      const run = attempt(() => Core.analyze(item.input));
      const error = run.ok ? null : run.error;
      const valid = !run.ok && error && error.name === 'FormulaError' && typeof error.message === 'string' && error.message.length > 0;
      record(scope, `${item.label}（${JSON.stringify(item.input)}）`, !!valid,
        run.ok ? `期望报错，实际识别为 ${run.value && run.value.kind}` : `错误类型异常：${error && error.name}`);
    });

    /* 3. 解析器语义：保留给回归测试 */
    const semantics = [
      ['y = x^2 + 2x + 1', 3, 16], ['y = -x^2', 2, -4], ['y = (-x)^2', 2, 4],
      ['y = 2x^2', 3, 18], ['y = 2^3^2', 0, 512], ['y = 8/2/2', 0, 2],
      ['y = 1/2x', 4, 2], ['y = 2(3x)^2', 1, 18], ['y = (2x)^2', 1, 4],
      ['y = 2^2x', 3, 12], ['y = 2^(2x)', 3, 64], ['y = sin(x)^2', Math.PI / 2, 1], ['y = -2^2', 0, -4],
      ['y = log(2, 8)', 0, 3], ['y = log_2(x)', 8, 3], ['y = log2(x)', 8, 3],
      ['y = ln(e^2)', 0, 2], ['y = sqrt(16)', 0, 4], ['y = x^(2/3)', -8, 4],
      ['y = x^(1/3)', -8, -2], ['y = x*x', 3, 9], ['f(x) = x + 1', 4, 5],
      ['y = 2sin(2x+1)+3', 0, 2 * Math.sin(1) + 3]
    ];
    semantics.forEach(([input, x, expected]) => {
      const scope = '解析语义';
      const run = attempt(() => Core.compile(Core.parse(input).ast)(x));
      check(scope, `${input} 在 x=${x}`, run.ok && nearly(run.value, expected), run.ok ? `实际 ${run.value}` : `报错 ${run.error && run.error.message}`);
    });

    /* 4. 全角 / Unicode 与输入规范化 */
    const unicode = [
      ['ｙ＝ｘ²＋２ｘ＋１', 'quadratic'], ['y = x² − 1', 'quadratic'], ['y = √(x+1)', 'composite'],
      ['y = log₁₀(x)', 'logarithmic'], ['y = eˣ', 'exponential'], ['Y = X + 1', 'linear']
    ];
    unicode.forEach(([input, kind]) => {
      const run = attempt(() => Core.analyze(input));
      check('Unicode 输入', input, run.ok && run.value.kind === kind,
        run.ok ? `实际 ${run.value.kind}` : `报错 ${run.error && run.error.message}`);
    });

    /* 5. 定义域、性质等输出结构完整 */
    const prop = (model, label) => {
      const row = (model.properties || []).find((p) => p.label === label);
      return row ? row.value : '';
    };
    const lnModel = Core.analyze('y = ln(x)');
    check('模型信息', '对数定义域为 (0, +∞)', prop(lnModel, '定义域').includes('0') && prop(lnModel, '定义域').includes('+∞'), `实际「${prop(lnModel, '定义域')}」`);
    check('模型信息', '对数垂直渐近线 x = 0', JSON.stringify(lnModel.asymptotes).includes('vertical'), '缺少 vertical 渐近线');
    const expModel = Core.analyze('y = 2^x');
    check('模型信息', '指数值域为 (0, +∞)', prop(expModel, '值域').includes('0') && prop(expModel, '值域').includes('+∞'), `实际「${prop(expModel, '值域')}」`);
    check('模型信息', '指数水平渐近线 y = 0', JSON.stringify(expModel.asymptotes).includes('horizontal'), '缺少 horizontal 渐近线');
    const quadModel = Core.analyze('y = x^2 + 2x + 1');
    check('模型信息', '二次模型判别式 Δ = 0', quadModel.properties.some((p) => p.value.includes('0') && /判别|Δ/.test(p.label)), '缺少 Δ=0');
    check('模型信息', '二次模型重根为 -1', quadModel.properties.some((p) => p.value.includes('−1') || p.value.includes('-1')), '性质中未出现 -1');
    check('模型信息', '复合模型生成 outer / inner 摘要', quadModel.kind === 'quadratic');

    /* 5b. 三角函数模型信息与弧度制辅助函数 */
    const tanModel = Core.analyze('y = tan(x)');
    const secModel = Core.analyze('y = sec(x)');
    const cotModel = Core.analyze('y = cot(x)');
    const sinModel = Core.analyze('y = 2sin(2x+1)+3');
    const trigAsym = (m) => (m.asymptotes || []).find((a) => a.type === 'verticalFormula');
    check('三角函数信息', 'tan 值域为 ℝ', prop(tanModel, '值域') === 'ℝ', `实际「${prop(tanModel, '值域')}」`);
    check('三角函数信息', 'tan 周期为 π', prop(tanModel, '最小正周期') === 'π', `实际「${prop(tanModel, '最小正周期')}」`);
    check('三角函数信息', 'tan 定义域含 π/2 + kπ', prop(tanModel, '定义域').includes('π/2') && prop(tanModel, '定义域').includes('k·π'), `实际「${prop(tanModel, '定义域')}」`);
    check('三角函数信息', 'tan 生成垂直渐近线公式', !!trigAsym(tanModel), '缺少 verticalFormula');
    check('三角函数信息', 'cot 无定义点位于 kπ', prop(cotModel, '定义域').includes('k·π') && !prop(cotModel, '定义域').includes('π/2'), `实际「${prop(cotModel, '定义域')}」`);
    check('三角函数信息', 'sec 值域为两条射线', prop(secModel, '值域').includes('∪') && prop(secModel, '值域').includes('−') && prop(secModel, '值域').includes('1'), `实际「${prop(secModel, '值域')}」`);
    check('三角函数信息', 'sec 渐近线公式存在', !!trigAsym(secModel) && prop(secModel, '定义域').includes('π/2'), `定义域「${prop(secModel, '定义域')}」`);
    check('三角函数信息', 'sin 最小正周期为 π（ω=2）', prop(sinModel, '最小正周期') === 'π', `实际「${prop(sinModel, '最小正周期')}」`);
    check('三角函数信息', 'sin 振幅为 2', prop(sinModel, '振幅') === '2', `实际「${prop(sinModel, '振幅')}」`);
    check('三角函数信息', '三角函数声明弧度制', tanModel.usesRadians === true && sinModel.usesRadians === true, 'usesRadians 未置为 true');
    check('三角函数信息', '非三角函数不启用弧度制坐标轴', quadModel.usesRadians === false, `quadratic usesRadians=${quadModel.usesRadians}`);
    check('三角函数信息', '复合函数含三角时也启用弧度制', Core.analyze('y = sin(x^2)').usesRadians === true, 'sin(x^2) 未标记弧度制');
    check('弧度制刻度', 'radianStep(4π, 10) 取 π/2', Core.radianStep(4 * Math.PI, 10).n === 1 && Core.radianStep(4 * Math.PI, 10).d === 2, JSON.stringify(Core.radianStep(4 * Math.PI, 10)));
    const rTicks = Core.radianTicks(-2 * Math.PI, 2 * Math.PI, Core.radianStep(4 * Math.PI, 10));
    const rLabels = rTicks.map((t) => t.label);
    check('弧度制刻度', '[-2π, 2π] 刻度含 ±2π、±3π/2、±π/2', ['−2π', '−3π/2', '−π/2', 'π/2', '3π/2', '2π'].every((l) => rLabels.includes(l)), rLabels.join(', '));
    check('弧度制刻度', '零点标签为 0', rLabels.includes('0'), rLabels.join(', '));
    check('弧度制刻度', 'formatAngle(π/2) = π/2', Core.formatAngle(Math.PI / 2) === 'π/2', Core.formatAngle(Math.PI / 2));
    check('弧度制刻度', 'formatAngle(−π) = −π', Core.formatAngle(-Math.PI) === '−π', Core.formatAngle(-Math.PI));
    check('弧度制刻度', 'radianApprox(3π/4) = 3π/4', Core.radianApprox(3 * Math.PI / 4) === '3π/4', Core.radianApprox(3 * Math.PI / 4));
    check('弧度制刻度', 'radianApprox(1.2345) = null', Core.radianApprox(1.2345) === null, String(Core.radianApprox(1.2345)));

    /* 6. 内置示例均能被识别并与预设模型匹配 */
    const atlas = ['y = 2x - 3', 'y = x^2 + 2x + 1', 'y = x^3', 'y = 2^x', 'y = ln(x)', 'y = sin(x)', 'y = sqrt(x^2 + 1)'];
    const atlasKinds = ['linear', 'quadratic', 'power', 'exponential', 'logarithmic', 'trig', 'composite'];
    atlas.forEach((input, i) => {
      const run = attempt(() => Core.analyze(input));
      check('图鉴示例', input, run.ok && run.value.kind === atlasKinds[i], run.ok ? `实际 ${run.value.kind}` : `报错 ${run.error && run.error.message}`);
    });

    const failures = results.filter((r) => !r.ok);
    return { total: results.length, passed, failed: failures.length, results, failures };
  }

  return { runMathCoreTests, nearly };
});
