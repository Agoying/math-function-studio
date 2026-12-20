/* 共享测试用例：浏览器 test.html 与 Node core.test.js 都会读取。 */
(function (root, factory) {
  const cases = factory();
  if (typeof module === 'object' && module.exports) module.exports = cases;
  else root.MathCoreCases = cases;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const cases = [
    // 基础模型
    { input: 'y=x^2+2x+1', kind: 'quadratic', expression: 'y = x² + 2x + 1', points: [[-1, 0], [0, 1], [2, 9]], vertex: [-1, 0] },
    { input: 'y=(x+1)^2', kind: 'quadratic', expression: 'y = x² + 2x + 1', points: [[0, 1], [1, 4]] },
    { input: 'y=x²+2x+1', kind: 'quadratic', expression: 'y = x² + 2x + 1', points: [[-1, 0]] },
    { input: 'y=-x^2', kind: 'quadratic', expression: 'y = −x²', points: [[2, -4]], vertex: [0, 0] },
    { input: 'y=2x-3', kind: 'linear', expression: 'y = 2x − 3', points: [[0, -3], [2, 1]] },
    { input: 'y=-x/2+1', kind: 'linear', expression: 'y = −1/2x + 1', points: [[2, 0], [4, -1]] },
    { input: 'y=2(x-1)(x+3)', kind: 'quadratic', expression: 'y = 2x² + 4x − 6', points: [[1, 0], [-3, 0], [0, -6]], vertex: [-1, -8] },
    { input: 'y=2(3x)^2', kind: 'quadratic', points: [[1, 18]] },
    { input: 'y=-2^2', kind: 'constant', expression: 'y = −4', points: [[0, -4], [5, -4]] },
    { input: 'y=x^3', kind: 'power', expression: 'y = x³', points: [[-2, -8], [2, 8]] },
    { input: 'y=1/x', kind: 'power', expression: 'y = x⁻¹', points: [[2, 0.5], [-2, -0.5]] },
    { input: 'y=sqrt(x)', kind: 'power', expression: 'y = x^(1/2)', points: [[4, 2]] },
    { input: 'y=√x', kind: 'power', expression: 'y = x^(1/2)', points: [[9, 3]] },
    { input: 'y=2x^(3/2)', kind: 'power', expression: 'y = 2x^(3/2)', points: [[4, 16]] },
    { input: 'y=x^(2/3)', kind: 'power', expression: 'y = x^(2/3)', points: [[-8, 4], [8, 4]] },
    { input: 'y=x^(1/3)', kind: 'power', points: [[-8, -2]] },
    { input: 'y=x*x', kind: 'quadratic', expression: 'y = x²', points: [[3, 9]] },
    { input: 'y=x^3/x', kind: 'power', expression: 'y = x²', points: [[2, 4]] },
    { input: 'y=2^x', kind: 'exponential', expression: 'y = 2^x', points: [[0, 1], [3, 8]] },
    { input: 'y=e^x', kind: 'exponential', expression: 'y = e^x', points: [[0, 1], [1, Math.E]] },
    { input: 'y=exp(x)', kind: 'exponential', expression: 'y = e^x', points: [[0, 1]] },
    { input: 'y=e^(2x+1)', kind: 'exponential', points: [[0, Math.E], [-0.5, 1]] },
    { input: 'y=2*3^(2x+1)-5', kind: 'exponential', expression: 'y = 6 · 3^(2x) − 5', points: [[0, 1], [-0.5, -3]] },
    { input: 'y=-3*(1/2)^x+2', kind: 'exponential', expression: 'y = −3 · 2^(−x) + 2', points: [[0, -1], [1, 0.5]] },
    { input: 'y=ln(x)', kind: 'logarithmic', expression: 'y = ln(x)', points: [[1, 0], [Math.E, 1]] },
    { input: 'y=log(x)', kind: 'logarithmic', expression: 'y = log₁₀(x)', points: [[10, 1], [100, 2]] },
    { input: 'y=log2(x)', kind: 'logarithmic', expression: 'y = log_2(x)', points: [[8, 3]] },
    { input: 'y=log_2(x)', kind: 'logarithmic', expression: 'y = log_2(x)', points: [[8, 3]] },
    { input: 'y=log(2,x)', kind: 'logarithmic', expression: 'y = log_2(x)', points: [[8, 3]] },
    { input: 'y=2log2(x+1)-3', kind: 'logarithmic', expression: 'y = 2 · log_2(x + 1) − 3', points: [[3, 1], [0, -3]] },
    { input: 'y=ln(2x+1)', kind: 'logarithmic', expression: 'y = ln(2x + 1)', points: [[0, 0], [1.5, Math.log(4)]] },
    { input: 'y=2pi*x', kind: 'linear', points: [[0.5, Math.PI]] },
    { input: 'y=(x+1)/(x-1)', kind: 'rational', expression: 'y = (x + 1) / (x − 1)', points: [[3, 2], [0, -1]] },
    { input: 'y=x^3+1', kind: 'poly', expression: 'y = x³ + 1', points: [[2, 9]] },

    // 扩展的初等模型
    { input: 'y=sin(x)', kind: 'trig', expression: 'y = sin(x)', points: [[0, 0], [Math.PI / 2, 1]] },
    { input: 'y=cos(x)', kind: 'trig', expression: 'y = cos(x)', points: [[0, 1], [Math.PI, -1]] },
    { input: 'y=tan(x)', kind: 'trig', expression: 'y = tan(x)', points: [[Math.PI / 4, 1], [-Math.PI / 4, -1]] },
    { input: 'y=cot(x)', kind: 'trig', expression: 'y = cot(x)', points: [[Math.PI / 4, 1], [3 * Math.PI / 4, -1]] },
    { input: 'y=sec(x)', kind: 'trig', expression: 'y = sec(x)', points: [[0, 1], [Math.PI, -1]] },
    { input: 'y=csc(x)', kind: 'trig', expression: 'y = csc(x)', points: [[Math.PI / 2, 1], [3 * Math.PI / 2, -1]] },
    { input: 'y=-2cos(3x-1)+2', kind: 'trig', points: [[0, -2 * Math.cos(-1) + 2], [1, -2 * Math.cos(2) + 2]] },
    { input: 'y=3tan(x/2)', kind: 'trig', points: [[Math.PI / 2, 3]] },
    { input: 'y=2sin(2x+1)+3', kind: 'trig', expression: 'y = 2·sin(2x + 1) + 3', points: [[0, 2 * Math.sin(1) + 3], [1, 2 * Math.sin(3) + 3]] },
    { input: 'y=abs(2x-1)+2', kind: 'absolute', expression: 'y = |2x − 1| + 2', points: [[0, 3], [2, 5]] },

    // 复合函数
    { input: 'y=sqrt(x^2+1)', kind: 'composite', expression: 'y = √(x² + 1)', layers: 2, layer0: '算术平方根外层', layerLast: '二次函数模型', points: [[0, 1], [3, Math.sqrt(10)]] },
    { input: 'y=ln(x^2+1)', kind: 'composite', expression: 'y = ln(x² + 1)', layers: 2, layer0: '对数函数外层', layerLast: '二次函数模型', points: [[0, 0], [2, Math.log(5)]] },
    { input: 'y=2^(x^2+1)', kind: 'composite', expression: 'y = 2^(x² + 1)', layers: 2, layer0: '指数函数外层', layerLast: '二次函数模型', points: [[0, 2], [2, 32]] },
    { input: 'y=sin(x^2)', kind: 'composite', expression: 'y = sin(x²)', layers: 2, layer0: '正弦外层', layerLast: '二次函数模型', points: [[0, 0], [Math.sqrt(Math.PI / 2), 1]] },
    { input: 'y=sin(cos(x))', kind: 'composite', expression: 'y = sin(cos(x))', layers: 2, layer0: '正弦外层', layerLast: '余弦型函数', points: [[0, Math.sin(1)]] },
    { input: 'y=2sqrt(x^2+1)-1', kind: 'composite', expression: 'y = 2·√(x² + 1) − 1', layers: 2, layer0: '算术平方根外层', layerLast: '二次函数模型', points: [[0, 1], [3, 2 * Math.sqrt(10) - 1]] },
    { input: 'y=2√(x^2+1)-1', kind: 'composite', expression: 'y = 2·√(x² + 1) − 1', layers: 2, points: [[0, 1]] },
    { input: 'y=(x+1)^(3/2)', kind: 'composite', expression: 'y = (x + 1)^(3/2)', layers: 2, layer0: '幂函数外层', layerLast: '一次函数（线性模型）', points: [[3, 8]] },
    { input: 'y=1/(x^2+1)', kind: 'composite', expression: 'y = (x² + 1)⁻¹', layers: 2, layer0: '幂函数外层', layerLast: '二次函数模型', points: [[0, 1], [1, 0.5]] },
    { input: 'y=(e^x+1)^2', kind: 'composite', expression: 'y = (e^x + 1)²', layers: 2, layer0: '平方外层', layerLast: '指数函数模型', points: [[0, 4]] },
    { input: 'y=ln(ln(x))', kind: 'composite', expression: 'y = ln(ln(x))', layers: 2, layer0: '对数函数外层', layerLast: '对数函数模型', points: [[Math.E, 0]] },
    { input: 'y=2^(sin(x))', kind: 'composite', expression: 'y = 2^(sin(x))', layers: 2, layer0: '指数函数外层', layerLast: '正弦型函数', points: [[0, 1]] },
    { input: 'y=sin(2^x)', kind: 'composite', expression: 'y = sin(2^x)', layers: 2, layer0: '正弦外层', layerLast: '指数函数模型', points: [[0, Math.sin(1)]] },
    { input: 'y=sqrt(ln(x^2+1))', kind: 'composite', layers: 3, layer0: '算术平方根外层', layerLast: '二次函数模型', points: [[0, 0], [2, Math.sqrt(Math.log(5))]] },
    { input: 'y=(2^x+1)^(1/2)', kind: 'composite', layers: 2, layer0: '幂函数外层', layerLast: '指数函数模型', points: [[0, Math.SQRT2]] },
    { input: 'y=cos(e^(2x))', kind: 'composite', layers: 2, layer0: '余弦外层', layerLast: '指数函数模型', points: [[0, Math.cos(1)]] },
    { input: 'y=cos(cos(x))', kind: 'composite', layers: 2, layer0: '余弦外层', layerLast: '余弦型函数', points: [[0, Math.cos(1)]] },

    // 不强行归类的混合结构
    { input: 'y=sin(x)+x', kind: 'mixed', points: [[0, 0], [Math.PI / 2, 1 + Math.PI / 2]] },
    { input: 'y=2^x+3^x', kind: 'mixed', points: [[0, 2], [1, 5]] }
  ];

  const errorCases = [
    { input: '', label: '空输入' },
    { input: 'y=x^+', label: '运算符后缺少内容' },
    { input: 'y=foo(x)', label: '未知函数名' },
    { input: 'y=sin x', label: '缺少函数括号' },
    { input: 'y=(x+1', label: '括号未闭合' },
    { input: 'y=x^2)', label: '多余右括号' },
    { input: 'y=2=3', label: '多余的等号' }
  ];

  return { cases, errorCases };
});
