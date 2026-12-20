/*!
 * 函数实验室 · MathCore
 * 无依赖的表达式解析、求值与函数模型识别引擎。
 * 浏览器中挂载为 window.MathCore；在 Node.js 中可直接 require。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MathCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const EPS = 1e-10;
  const MAX_DEG = 12;
  const ALL_REAL = [{ lo: -Infinity, hi: Infinity, loClosed: false, hiClosed: false }];

  /* ────────────────────────────── errors ────────────────────────────── */

  class FormulaError extends Error {
    constructor(message, position = null, hint = '') {
      super(message);
      this.name = 'FormulaError';
      this.position = position;
      this.hint = hint;
    }
  }

  /* ────────────────────────────── numeric helpers ────────────────────────────── */

  const nearZero = (v, eps = 1e-9) => Math.abs(v) <= eps;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  function nearlyEqual(a, b, eps = 1e-9) {
    if (!isNum(a) || !isNum(b)) return false;
    return Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
  }

  function integerIfClose(v, eps = 1e-9) {
    if (!isNum(v)) return null;
    const n = Math.round(v);
    return Math.abs(v - n) <= eps * Math.max(1, Math.abs(v)) ? n : null;
  }

  function gcd(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    while (b) { const t = a % b; a = b; b = t; }
    return a || 1;
  }

  /** 将有限小数近似为分母不超过 maxDen 的分数；不像分数时返回 null。 */
  function toRational(v, maxDen = 36, tol = 1e-9) {
    if (!isNum(v)) return null;
    if (Math.abs(v - Math.round(v)) <= tol) return { p: Math.round(v), q: 1 };
    const sign = v < 0 ? -1 : 1;
    const x = Math.abs(v);
    let h1 = 1, h2 = 0, k1 = 0, k2 = 1, b = x;
    for (let i = 0; i < 20; i++) {
      const a = Math.floor(b);
      let h = a * h1 + h2;
      let k = a * k1 + k2;
      if (k > maxDen) break;
      if (Math.abs(x - h / k) <= tol * Math.max(1, x)) {
        return { p: sign * h, q: k };
      }
      h2 = h1; h1 = h; k2 = k1; k1 = k;
      const frac = b - a;
      if (frac < 1e-14) break;
      b = 1 / frac;
    }
    return null;
  }

  function fmtNumber(v, opts = {}) {
    if (v === Infinity) return '∞';
    if (v === -Infinity) return '−∞';
    if (!isNum(v)) return '—';
    if (Math.abs(v) < (opts.eps ?? 1e-9)) return '0';
    const frac = opts.fraction !== false ? toRational(v, opts.maxDen ?? 12, 1e-9) : null;
    if (frac && Math.abs(frac.p) <= (opts.maxNumerator ?? 400)) {
      return frac.q === 1 ? String(frac.p) : `${frac.p}/${frac.q}`;
    }
    const abs = Math.abs(v);
    if (abs !== 0 && (abs >= 1e9 || abs < 1e-6)) {
      return v.toExponential(Math.min(5, opts.digits ?? 5))
        .replace(/e([+-])(\d+)/, (m, sign, power) => `×10^${sign === '-' ? '−' : ''}${power}`)
        .replace(/^-/, '−');
    }
    const digits = opts.digits ?? 6;
    return String(Number(v.toPrecision(digits)));
  }

  function fmtM(v, opts) {
    return fmtNumber(v, opts).replace(/^-/, '−');
  }

  /* ────────────────────────────── radian helpers ────────────────────────────── */

  // 弧度制坐标轴的刻度优先取 π 的常见有理倍数，随缩放自动切换密度。
  const RADIAN_STEP_FRACTIONS = [
    { n: 1, d: 12 }, { n: 1, d: 6 }, { n: 1, d: 4 }, { n: 1, d: 2 }, { n: 1, d: 1 },
    { n: 2, d: 1 }, { n: 4, d: 1 }, { n: 8, d: 1 }, { n: 16, d: 1 }, { n: 32, d: 1 },
    { n: 64, d: 1 }, { n: 128, d: 1 }
  ];

  function radianStep(spanX, target = 10) {
    const raw = Math.abs(Number(spanX)) / Math.max(1, Number(target) || 10);
    for (const f of RADIAN_STEP_FRACTIONS) {
      const value = (f.n / f.d) * Math.PI;
      if (value >= raw * (1 - 1e-9)) return { n: f.n, d: f.d, value };
    }
    const last = RADIAN_STEP_FRACTIONS[RADIAN_STEP_FRACTIONS.length - 1];
    return { n: last.n, d: last.d, value: (last.n / last.d) * Math.PI };
  }

  function radianCoeffText(p, q) {
    if (!p) return '0';
    const sign = p < 0 ? '−' : '';
    const ap = Math.abs(p);
    const g = gcd(ap, q);
    const num = ap / g, den = q / g;
    return sign + (num === 1 ? 'π' : `${num}π`) + (den === 1 ? '' : `/${den}`);
  }

  function radianTicks(min, max, step, cap = 400) {
    if (!step || !isNum(step.value) || !(step.value > 0)) return [];
    const k0 = Math.ceil(min / step.value - 1e-9);
    const k1 = Math.floor(max / step.value + 1e-9);
    const count = Math.min(cap, Math.max(0, k1 - k0 + 1));
    const out = [];
    for (let i = 0; i < count; i++) {
      const k = k0 + i;
      out.push({ value: Math.abs(k) < 1e-12 ? 0 : k * step.value, label: radianCoeffText(k * step.n, step.d), k });
    }
    return out;
  }

  function radianApprox(v, opts = {}) {
    if (!isNum(v)) return null;
    const maxDen = opts.maxDen ?? 36;
    const tol = opts.tol ?? 1e-4;
    const ratio = v / Math.PI;
    if (Math.abs(ratio) > 1e6) return null;
    const rat = toRational(ratio, maxDen, 1e-9);
    if (!rat) return null;
    if (Math.abs(v - (rat.p / rat.q) * Math.PI) > tol * Math.max(1, Math.abs(v))) return null;
    return radianCoeffText(rat.p, rat.q);
  }

  /** 将弧度值格式化为“π 的倍数”或普通十进制。 */
  function formatAngle(v, opts = {}) {
    if (!isNum(v)) return fmtM(v);
    const approx = radianApprox(v, { maxDen: opts.maxDen ?? 36, tol: opts.tol ?? 1e-6 });
    return approx == null ? fmtM(v, opts) : approx;
  }

  const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '−': '⁻', '+': '⁺', '.': '·', '/': 'ᐟ' };

  function superscript(v) {
    const s = fmtNumber(v);
    if ([...s].every((ch) => SUP[ch])) return [...s].map((ch) => SUP[ch]).join('');
    return `^(${s.replace('-', '−')})`;
  }

  /** 整数指数用上标，分数或无理指数用 ^(...) 形式，避免 ¹ᐟ² 这类不常见的排版。 */
  function powerSup(v) {
    if (integerIfClose(v) !== null) return superscript(v);
    return `^(${fmtM(v)})`;
  }

  function fmtCoefAbs(v) {
    return fmtNumber(Math.abs(v), { maxDen: 12, maxNumerator: 400 });
  }

  function fmtSignedTerm(coef, body, first) {
    if (nearZero(coef)) return '';
    const sign = coef < 0 ? '−' : '+';
    const abs = Math.abs(coef);
    const mag = ((body && nearZero(abs - 1)) ? '' : fmtCoefAbs(abs)) + body;
    return first ? (coef < 0 ? '−' + mag : mag) : ` ${sign} ${mag}`;
  }

  const norm = (v) => (Math.abs(v) < 1e-11 ? 0 : v);

  /* ────────────────────────────── tokenizer / parser ────────────────────────────── */

  const FULLWIDTH = {
    '（': '(', '）': ')', '，': ',', '＋': '+', '－': '-', '−': '-', '–': '-', '—': '-',
    '×': '*', '·': '*', '⋅': '*', '÷': '/', '＝': '=', '＾': '^', '［': '(', '］': ')', '【': '(', '】': ')'
  };

  const NAMED_FUNCTIONS = new Set([
    'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'asin', 'acos', 'atan', 'arcsin', 'arccos', 'arctan',
    'sinh', 'cosh', 'tanh', 'ln', 'lg', 'log', 'exp', 'sqrt', 'cbrt', 'abs', 'floor', 'ceil', 'sign', 'sgn'
  ]);

  const SUP_DIGITS = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+', '·': '.', 'ᐟ': '/' };
  const SUB_DIGITS = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };

  function normalizeInput(raw) {
    let s = String(raw ?? '').replace(/\r/g, ' ').trim();
    if (!s) throw new FormulaError('请输入一个函数解析式', null, '例如：y = x^2 + 2x + 1');
    // 全角字母、数字与标点统一成半角，并忽略大小写（Y = X + 1 也可识别）
    s = [...s].map((ch) => {
      const code = ch.charCodeAt(0);
      if (code >= 0xFF01 && code <= 0xFF5E) return String.fromCharCode(code - 0xFEE0);
      return FULLWIDTH[ch] || ch;
    }).join('');
    s = s.replace(/π|Π/g, 'pi').replace(/ˣ/g, '^(x)').toLowerCase();
    // 下标 log₂ / log₃ 等
    s = s.replace(/log([₀₁₂₃₄₅₆₇₈₉]+)/g, (m, d) => 'log_' + [...d].map((ch) => SUB_DIGITS[ch]).join(''));
    // log_{2}(x) / log_2(x)
    s = s.replace(/\blog\s*_\s*\{?\s*(\d+(?:\.\d+)?)\s*\}?/gi, 'log_$1');
    // 上标幂：x²、(x+1)³、x⁻²
    s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺·ᐟ]+/g, (run) => '^(' + [...run].map((ch) => SUP_DIGITS[ch]).join('') + ')');
    // 去掉左侧 y= / f(x)=
    s = s.replace(/^\s*(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\)|h\s*\(\s*x\s*\))\s*=/, '');
    s = s.replace(/[;；]\s*$/, '').trim();
    if (!s) throw new FormulaError('等号右侧还缺少表达式', null, '例如：y = x^2 + 2x + 1');
    if (/[=]/.test(s)) {
      throw new FormulaError('一个输入框只放一个函数，请只保留 y = 右侧的表达式', s.indexOf('='), '例如：y = 2x + 1');
    }
    return s;
  }

  function tokenize(src) {
    const tokens = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      const start = i;
      if (/[0-9.]/.test(ch)) {
        const rest = src.slice(i);
        const m = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest);
        if (!m || m[0] === '.') throw new FormulaError(`第 ${i + 1} 个字符附近的小数写法需要检查`, i, '示例：0.5、3.14、1e-3');
        const value = Number(m[0]);
        if (!Number.isFinite(value)) throw new FormulaError('数字过大，请缩小系数', i);
        tokens.push({ type: 'num', value, pos: start });
        i += m[0].length;
        continue;
      }
      if (/[A-Za-z]/.test(ch)) {
        let j = i;
        while (j < src.length && /[A-Za-z]/.test(src[j])) j++;
        let name = src.slice(i, j).toLowerCase();
        i = j;
        if (name === 'log') {
          // log_2 / log2 / log10 —— 以数字结尾的对数底数
          const hadUnderscore = src[i] === '_';
          let k = i;
          if (hadUnderscore) k++;
          const dm = /^\d+(?:\.\d+)?/.exec(src.slice(k));
          if (dm && (hadUnderscore || k === i)) {
            name = 'log_' + dm[0];
            i = k + dm[0].length;
          }
        }
        tokens.push({ type: 'ident', value: name, pos: start });
        continue;
      }
      if (ch === '(' || ch === ')' || ch === ',') { tokens.push({ type: ch, pos: start }); i++; continue; }
      if ('+-*/^'.includes(ch)) { tokens.push({ type: 'op', value: ch, pos: start }); i++; continue; }
      if (ch === '√' || ch === '∛') { tokens.push({ type: 'root', value: ch, pos: start }); i++; continue; }
      throw new FormulaError(`第 ${i + 1} 个字符 “${ch}” 暂未纳入语法`, i, '可用符号：+ − × ÷ ^ ( ) √ π，函数请写成 sin(x)、ln(x)');
    }
    tokens.push({ type: 'eof', pos: src.length });
    return tokens;
  }

  function baseOfLogName(name) {
    if (name === 'log' || name === 'lg' || name === 'log10') return 10;
    if (name === 'ln') return Math.E;
    if (/^log_/.test(name)) return Number(name.slice(4));
    return null;
  }

  function parse(raw) {
    const src = normalizeInput(raw);
    const tokens = tokenize(src);
    let at = 0;
    const peek = () => tokens[at];
    const next = () => tokens[at++];
    const fail = (msg, tok = peek(), hint = '') => { throw new FormulaError(msg, tok ? tok.pos : src.length, hint); };

    function parseExpression() { return parseAdditive(); }

    function parseAdditive() {
      let left = parseMultiplicative();
      while (peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = next().value;
        const right = parseMultiplicative();
        left = { type: 'binary', op, left, right };
      }
      return left;
    }

    function startsPrimary(tok) {
      return tok.type === 'num' || tok.type === 'ident' || tok.type === '(' || tok.type === 'root';
    }

    function parseMultiplicative() {
      let left = parseUnary();
      for (;;) {
        const tok = peek();
        if (tok.type === 'op' && (tok.value === '*' || tok.value === '/')) {
          const op = next().value;
          const right = parseUnary();
          left = { type: 'binary', op, left, right };
        } else if (startsPrimary(tok)) {
          // 隐式乘法：2x、2(x+1)、(x+1)(x-1)、2sin(x)、x√x
          const right = parseUnary();
          left = { type: 'binary', op: '*', left, right };
        } else break;
      }
      return left;
    }

    function parseUnary() {
      const tok = peek();
      if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
        next();
        const arg = parseUnary();
        return tok.value === '-' ? { type: 'unary', op: '-', arg } : arg;
      }
      if (tok.type === 'root') {
        next();
        // √x² 读作 √(x²)；√x·y 读作 (√x)·y
        const arg = parsePower();
        return { type: 'call', name: tok.value === '√' ? 'sqrt' : 'cbrt', args: [arg] };
      }
      return parsePower();
    }

    function parsePower() {
      const base = parsePrimary();
      const tok = peek();
      if (tok.type === 'op' && tok.value === '^') {
        next();
        const exponent = parseUnary(); // 右结合，并允许 x^-2、2^(x+1)
        return { type: 'binary', op: '^', left: base, right: exponent };
      }
      return base;
    }

    function parsePrimary() {
      const tok = peek();
      if (tok.type === 'num') { next(); return { type: 'num', value: tok.value }; }
      if (tok.type === '(') {
        next();
        const inside = parseExpression();
        if (peek().type !== ')') fail('括号尚未闭合，请补一个右括号', peek(), '检查每个 “(” 是否都有对应的 “)”');
        next();
        return inside;
      }
      if (tok.type === 'ident') {
        next();
        const name = tok.value;
        if (name === 'x') return { type: 'var' };
        if (name === 'pi') return { type: 'const', name: 'pi', value: Math.PI };
        if (name === 'e') return { type: 'const', name: 'e', value: Math.E };
        const isNamedFn = NAMED_FUNCTIONS.has(name) || /^log_(?:\d+(?:\.\d+)?)$/.test(name);
        if (!isNamedFn) {
          fail(`未识别的名称 “${name}”`, tok, '变量请用 x；常数可用 e、pi；函数请用 sin(x)、ln(x) 等');
        }
        if (peek().type !== '(') {
          fail(`请在 ${name} 后加上括号，例如 ${name}(x)`, peek(), '例如：sin(x)、ln(x+1)、sqrt(x)');
        }
        next();
        if (peek().type === ')') fail(`${name}( ) 里还需要一个表达式`, peek(), '例如：sin(x)');
        const args = [parseExpression()];
        while (peek().type === ',') {
          next();
          args.push(parseExpression());
        }
        if (peek().type !== ')') fail(`${name}( ) 的右括号位置需要检查`, peek());
        next();

        if (name === 'sgn' || name === 'sign') {
          if (args.length !== 1) fail('sign 只需要一个参数', tok);
          return { type: 'call', name: 'sign', args };
        }
        if (name === 'arcsin' || name === 'arccos' || name === 'arctan') {
          if (args.length !== 1) fail(`${name} 只需要一个参数`, tok);
          return { type: 'call', name: name.replace('arc', 'a'), args };
        }
        if (name === 'lg') {
          if (args.length !== 1) fail('lg 只需要一个参数', tok);
          return { type: 'call', name: 'log', base: 10, args };
        }
        if (name === 'ln') {
          if (args.length !== 1) fail('ln 只需要一个参数', tok);
          return { type: 'call', name: 'ln', args };
        }
        if (name === 'log') {
          if (args.length === 1) return { type: 'call', name: 'log', base: 10, args };
          if (args.length === 2) return { type: 'call', name: 'logN', baseNode: args[0], args: [args[1]] };
          fail('log 可写为 log(x)（以 10 为底）或 log(底数, 真数)', tok);
        }
        if (/^log_/.test(name)) {
          if (args.length !== 1) fail(`${name} 只需要一个参数`, tok);
          return { type: 'call', name: 'logN', base: Number(name.slice(4)), args };
        }
        if (NAMED_FUNCTIONS.has(name) && args.length !== 1) fail(`${name} 只需要一个参数`, tok);
        return { type: 'call', name, args };
      }
      if (tok.type === 'eof') fail('表达式在末尾还缺少一项', tok, '例如：y = x^2 + 2x + 1');
      fail(`这里需要一个数字、x 或带括号的表达式，读到的是 “${tok.value ?? tok.type}”`, tok, '检查运算符两边是否都写了内容');
    }

    const ast = parseExpression();
    if (peek().type !== 'eof') {
      fail(`表达式末尾有多余内容 “${tokens[at].value ?? tokens[at].type}”`, peek(), '检查是否多写了运算符或右括号');
    }
    return { ast, source: src, raw: String(raw ?? '').trim() };
  }

  /* ────────────────────────────── evaluation ────────────────────────────── */

  function powReal(base, exp) {
    if (base >= 0 || !Number.isFinite(base)) return Math.pow(base, exp);
    const n = integerIfClose(exp);
    if (n !== null) return Math.pow(base, n);
    const frac = toRational(exp, 36, 1e-10);
    if (frac && frac.q % 2 === 1) {
      const sign = -1;
      const v = Math.pow(-base, exp);
      const neg = Math.abs(frac.p) % 2 === 1 ? sign : 1;
      return neg * v;
    }
    return NaN;
  }

  const FN = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    cot: (x) => 1 / Math.tan(x), sec: (x) => 1 / Math.cos(x), csc: (x) => 1 / Math.sin(x),
    asin: Math.asin, acos: Math.acos, atan: Math.atan,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    ln: Math.log, exp: Math.exp, sqrt: Math.sqrt, cbrt: Math.cbrt,
    abs: Math.abs, floor: Math.floor, ceil: Math.ceil,
    sign: (x) => (x > 0 ? 1 : x < 0 ? -1 : 0)
  };

  function evalAst(node, x) {
    switch (node.type) {
      case 'num': return node.value;
      case 'var': return x;
      case 'const': return node.value;
      case 'unary': return -evalAst(node.arg, x);
      case 'binary': {
        const a = evalAst(node.left, x);
        const b = evalAst(node.right, x);
        switch (node.op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/': return a / b;
          case '^': return powReal(a, b);
        }
        return NaN;
      }
      case 'call': {
        const a = evalAst(node.args[0], x);
        const name = node.name;
        if (name === 'ln') return a > 0 ? Math.log(a) : NaN;
        if (name === 'log') return a > 0 ? Math.log10(a) : NaN;
        if (name === 'logN') {
          const base = node.baseNode ? evalAst(node.baseNode, x) : node.base;
          if (!(base > 0) || Math.abs(base - 1) < 1e-15 || !(a > 0)) return NaN;
          return Math.log(a) / Math.log(base);
        }
        const f = FN[name];
        return f ? f(a) : NaN;
      }
    }
    return NaN;
  }

  function compile(ast) {
    return (x) => evalAst(ast, x);
  }

  function containsVar(node) {
    if (!node) return false;
    switch (node.type) {
      case 'var': return true;
      case 'num': case 'const': return false;
      case 'unary': return containsVar(node.arg);
      case 'binary': return containsVar(node.left) || containsVar(node.right);
      case 'call': return node.args.some(containsVar) || containsVar(node.baseNode);
    }
    return false;
  }

  function evalConst(node) {
    if (node === null || node === undefined || containsVar(node)) return null;
    const v = evalAst(node, 0);
    return Number.isFinite(v) ? v : null;
  }

  /* ────────────────────────────── AST helpers ────────────────────────────── */

  const N = (value) => ({ type: 'num', value });
  const X = () => ({ type: 'var' });

  function canonicalize(node) {
    if (!node) return node;
    switch (node.type) {
      case 'num': case 'var': case 'const': return node;
      case 'unary': return { type: 'unary', op: '-', arg: canonicalize(node.arg) };
      case 'binary': {
        const left = canonicalize(node.left);
        const right = canonicalize(node.right);
        if (node.op === '/') return { type: 'binary', op: '*', left, right: { type: 'binary', op: '^', left: right, right: N(-1) } };
        return { type: 'binary', op: node.op, left, right };
      }
      case 'call': {
        const args = node.args.map(canonicalize);
        const out = { type: 'call', name: node.name, args };
        if (node.base !== undefined) out.base = node.base;
        if (node.baseNode) out.baseNode = canonicalize(node.baseNode);
        return out;
      }
    }
    return node;
  }

  function astKey(node) {
    switch (node.type) {
      case 'num': return 'n:' + Number(node.value.toPrecision(13));
      case 'var': return 'x';
      case 'const': return 'c:' + node.name;
      case 'unary': return 'neg(' + astKey(node.arg) + ')';
      case 'binary': return '(' + astKey(node.left) + node.op + astKey(node.right) + ')';
      case 'call': return node.name + (node.base !== undefined ? '[' + node.base + ']' : '') + '(' + node.args.map(astKey).join(',') + ')';
    }
    return '';
  }

  function isAffine(node) {
    const p = extractPoly(canonicalize(node));
    return p !== null && p.length <= 2;
  }

  function hasIntegerCoefficients(coeffs) {
    return coeffs.every((c) => integerIfClose(c) !== null);
  }

  /* ────────────────────────────── polynomials / monomials ────────────────────────────── */

  function trimPoly(p) {
    const out = p.map(norm);
    while (out.length > 1 && nearZero(out[out.length - 1])) out.pop();
    return out;
  }
  const polyIsZero = (p) => p.every((c) => nearZero(c));

  function addPoly(a, b, sign = 1) {
    const len = Math.max(a.length, b.length);
    const out = [];
    for (let i = 0; i < len; i++) out.push(norm((a[i] || 0) + sign * (b[i] || 0)));
    return trimPoly(out);
  }

  function mulPoly(a, b) {
    if (a.length + b.length - 2 > MAX_DEG) return null;
    const out = new Array(a.length + b.length - 1).fill(0);
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
    if (out.some((v) => !Number.isFinite(v))) return null;
    return trimPoly(out);
  }

  function powPoly(a, n) {
    if (n < 0 || n > MAX_DEG) return null;
    let out = [1];
    for (let i = 0; i < n; i++) {
      out = mulPoly(out, a);
      if (!out) return null;
    }
    return out;
  }

  function extractPoly(node) {
    if (!containsVar(node)) {
      const v = evalConst(node);
      return v === null ? null : [v];
    }
    switch (node.type) {
      case 'var': return [0, 1];
      case 'unary': {
        const a = extractPoly(node.arg);
        return a ? a.map((v) => -v) : null;
      }
      case 'binary': {
        if (node.op === '+') {
          const a = extractPoly(node.left), b = extractPoly(node.right);
          return a && b ? addPoly(a, b, 1) : null;
        }
        if (node.op === '-') {
          const a = extractPoly(node.left), b = extractPoly(node.right);
          return a && b ? addPoly(a, b, -1) : null;
        }
        if (node.op === '*') {
          const a = extractPoly(node.left), b = extractPoly(node.right);
          return a && b ? mulPoly(a, b) : null;
        }
        if (node.op === '/') {
          const a = extractPoly(node.left), b = extractPoly(node.right);
          if (!a || !b || b.length !== 1 || nearZero(b[0])) return null;
          return trimPoly(a.map((v) => v / b[0]));
        }
        if (node.op === '^') {
          const a = extractPoly(node.left);
          if (!a) return null;
          if (!containsVar(node.right)) {
            const q = evalConst(node.right);
            const n = integerIfClose(q);
            if (n === null) return null;
            return powPoly(a, n);
          }
          return null;
        }
        return null;
      }
    }
    return null;
  }

  /** 单项式识别：a·x^r，可处理乘除、方幂与同指数合并。 */
  function extractMonomial(node) {
    if (!containsVar(node)) {
      const v = evalConst(node);
      return v === null ? null : { coef: v, exp: 0 };
    }
    switch (node.type) {
      case 'var': return { coef: 1, exp: 1 };
      case 'unary': {
        const m = extractMonomial(node.arg);
        return m ? { coef: -m.coef, exp: m.exp } : null;
      }
      case 'binary': {
        if (node.op === '+' || node.op === '-') {
          const a = extractMonomial(node.left), b = extractMonomial(node.right);
          if (!a || !b) return null;
          const bb = node.op === '-' ? { coef: -b.coef, exp: b.exp } : b;
          if (nearZero(a.coef)) return bb;
          if (nearZero(bb.coef)) return a;
          if (!nearlyEqual(a.exp, bb.exp, 1e-10)) return null;
          return { coef: a.coef + bb.coef, exp: a.exp };
        }
        if (node.op === '*') {
          const a = extractMonomial(node.left), b = extractMonomial(node.right);
          if (!a || !b) return null;
          return { coef: a.coef * b.coef, exp: a.exp + b.exp };
        }
        if (node.op === '/') {
          const a = extractMonomial(node.left), b = extractMonomial(node.right);
          if (!a || !b || nearZero(b.coef)) return null;
          return { coef: a.coef / b.coef, exp: a.exp - b.exp };
        }
        if (node.op === '^') {
          const a = extractMonomial(node.left);
          if (!a) return null;
          const q = evalConst(node.right);
          if (q === null) return null;
          if (nearZero(a.coef)) {
            if (q > 0) return { coef: 0, exp: 0 };
            return null;
          }
          if (a.coef < 0) {
            const n = integerIfClose(q);
            if (n === null) return null;
            return { coef: Math.pow(a.coef, n), exp: a.exp * n };
          }
          const coef = Math.pow(a.coef, q);
          if (!Number.isFinite(coef)) return null;
          return { coef, exp: a.exp * q };
        }
        return null;
      }
      case 'call': {
        if ((node.name === 'sqrt' || node.name === 'cbrt') && node.args.length === 1) {
          const a = extractMonomial(node.args[0]);
          if (!a) return null;
          const q = node.name === 'sqrt' ? 0.5 : 1 / 3;
          if (node.name === 'sqrt' && a.coef < 0) return null;
          const coef = node.name === 'sqrt' ? Math.sqrt(a.coef) : Math.cbrt(a.coef);
          return { coef, exp: a.exp * q };
        }
        return null;
      }
    }
    return null;
  }

  /* ────────────────────────────── distributive expansion ────────────────────────────── */

  const negNode = (n) => ({ type: 'unary', op: '-', arg: n });
  const mulNode = (a, b) => ({ type: 'binary', op: '*', left: a, right: b });

  /** 把表达式展开为若干项之和（仅分配乘法与小的非负整数次幂），有上限以保持可控。 */
  function expandTerms(canon, cap = 48, budget = { n: 0 }, expandPowers = true) {
    budget.n++;
    if (budget.n > 2000) return [canon];
    switch (canon.type) {
      case 'unary': {
        const inner = expandTerms(canon.arg, cap, budget);
        return inner.map(negNode);
      }
      case 'binary': {
        if (canon.op === '+') {
          const list = [...expandTerms(canon.left, cap, budget), ...expandTerms(canon.right, cap, budget)];
          return list.length <= cap ? list : [canon];
        }
        if (canon.op === '-') {
          const list = [...expandTerms(canon.left, cap, budget), ...expandTerms(canon.right, cap, budget).map(negNode)];
          return list.length <= cap ? list : [canon];
        }
        if (canon.op === '*') {
          const a = expandTerms(canon.left, cap, budget);
          const b = expandTerms(canon.right, cap, budget);
          if (a.length * b.length > cap) return [canon];
          const out = [];
          for (const x of a) for (const y of b) out.push(mulNode(x, y));
          return out;
        }
        if (canon.op === '^' && expandPowers) {
          const n = integerIfClose(evalConst(canon.right));
          if (n !== null && n >= 2 && n <= 4) {
            const base = expandTerms(canon.left, cap, budget, expandPowers);
            if (base.length > 1) {
              let acc = [N(1)];
              for (let k = 0; k < n; k++) {
                const next = [];
                for (const x of acc) for (const y of base) next.push(mulNode(x, y));
                if (next.length > cap) return [canon];
                acc = next;
              }
              return acc;
            }
          }
        }
        return [canon];
      }
    }
    return [canon];
  }

  /** 将一项拆成 常数因子 × 非恒定核心。 */
  function splitConstantFactor(canon, depth = 0) {
    if (depth > 40) return { coef: 1, core: canon };
    if (!containsVar(canon)) {
      const v = evalConst(canon);
      return v === null ? { coef: NaN, core: null } : { coef: v, core: null };
    }
    if (canon.type === 'unary') {
      const s = splitConstantFactor(canon.arg, depth + 1);
      return { coef: -s.coef, core: s.core };
    }
    if (canon.type === 'binary' && canon.op === '*') {
      const a = splitConstantFactor(canon.left, depth + 1);
      const b = splitConstantFactor(canon.right, depth + 1);
      if (!Number.isFinite(a.coef) || !Number.isFinite(b.coef)) return { coef: NaN, core: null };
      if (a.core === null) return { coef: a.coef * b.coef, core: b.core };
      if (b.core === null) return { coef: a.coef * b.coef, core: a.core };
      return { coef: 1, core: canon };
    }
    return { coef: 1, core: canon };
  }

  function collectWrapper(node) {
    const canon = canonicalize(node);
    // 不展开幂：保留 (…)^r 这一外层结构，才能把 (e^x+1)^2 识别为“平方外层”。
    const terms = expandTerms(canon, 48, { n: 0 }, false);
    const groups = new Map();
    let Q = 0;
    for (const term of terms) {
      const { coef, core } = splitConstantFactor(term);
      if (!Number.isFinite(coef)) return null;
      if (core === null) { Q += coef; continue; }
      const key = astKey(core);
      if (!groups.has(key)) groups.set(key, { core, P: 0 });
      groups.get(key).P += coef;
    }
    const active = [...groups.values()].filter((g) => !nearZero(g.P, 1e-8));
    if (active.length === 0) return { P: 0, core: null, Q, constant: true };
    if (active.length > 1) return null;
    return { P: active[0].P, core: active[0].core, Q, constant: false };
  }

  /* ────────────────────────────── exponential recognition ────────────────────────────── */

  function affineOf(node) {
    const p = extractPoly(canonicalize(node));
    if (!p || p.length > 2) return null;
    return { k: p[1] || 0, b: p[0] || 0 };
  }

  /** 单项形式的指数表示：A·e^(Lx+D)，或常数。 */
  function expRepOf(node) {
    if (!containsVar(node)) {
      const v = evalConst(node);
      return v === null ? null : { kind: 'const', v };
    }
    switch (node.type) {
      case 'unary': {
        const r = expRepOf(node.arg);
        if (!r) return null;
        return r.kind === 'const' ? { kind: 'const', v: -r.v } : { ...r, A: -r.A };
      }
      case 'binary': {
        if (node.op === '+' || node.op === '-' || node.op === '/') return null;
        if (node.op === '*') {
          const a = expRepOf(node.left), b = expRepOf(node.right);
          if (!a || !b) return null;
          if (a.kind === 'const' && b.kind === 'const') return { kind: 'const', v: a.v * b.v };
          if (a.kind === 'const') {
            if (nearZero(a.v)) return { kind: 'const', v: 0 };
            return { kind: 'exp', A: a.v * b.A, L: b.L, D: b.D, baseHint: b.baseHint };
          }
          if (b.kind === 'const') {
            if (nearZero(b.v)) return { kind: 'const', v: 0 };
            return { kind: 'exp', A: b.v * a.A, L: a.L, D: a.D, baseHint: a.baseHint };
          }
          const L = a.L + b.L;
          const A = a.A * b.A;
          const D = a.D + b.D;
          if (nearZero(L, 1e-12)) return { kind: 'const', v: A * Math.exp(D) };
          let baseHint = null;
          if (a.baseHint === b.baseHint) baseHint = a.baseHint;
          else if (a.baseHint === Math.E || b.baseHint === Math.E) baseHint = Math.E;
          return { kind: 'exp', A, L, D, baseHint };
        }
        if (node.op === '^') {
          const q = evalConst(node.right);
          if (q !== null) {
            const r = expRepOf(node.left);
            if (!r) return null;
            if (r.kind === 'const') {
              const v = powReal(r.v, q);
              return Number.isFinite(v) ? { kind: 'const', v } : null;
            }
            if (r.A < 0 && integerIfClose(q) === null) return null;
            const A = r.A < 0 ? Math.pow(r.A, integerIfClose(q)) : Math.pow(r.A, q);
            if (!Number.isFinite(A)) return null;
            return { kind: 'exp', A, L: r.L * q, D: r.D * q, baseHint: r.baseHint };
          }
          // 常底数、变指数：需要指数为一次式
          if (!containsVar(node.left)) {
            const C = evalConst(node.left);
            const aff = affineOf(node.right);
            if (C === null || !aff || C <= 0 || Math.abs(C - 1) < 1e-12 || nearZero(aff.k)) return null;
            const A = Math.pow(C, aff.b);
            if (!Number.isFinite(A)) return null;
            return { kind: 'exp', A, L: aff.k * Math.log(C), D: 0, baseHint: C };
          }
          return null;
        }
        return null;
      }
      case 'call': {
        const arg = node.args[0];
        if (node.name === 'exp') {
          const aff = affineOf(arg);
          if (!aff || nearZero(aff.k)) return null;
          return { kind: 'exp', A: Math.exp(aff.b), L: aff.k, D: 0, baseHint: Math.E };
        }
        if (node.name === 'sqrt' || node.name === 'cbrt') {
          const r = expRepOf(arg);
          if (!r) return null;
          const q = node.name === 'sqrt' ? 0.5 : 1 / 3;
          if (r.kind === 'const') {
            const v = node.name === 'sqrt' ? Math.sqrt(r.v) : Math.cbrt(r.v);
            return Number.isFinite(v) ? { kind: 'const', v } : null;
          }
          if (node.name === 'sqrt' && r.A < 0) return null;
          const A = node.name === 'sqrt' ? Math.sqrt(r.A) : Math.cbrt(r.A);
          return { kind: 'exp', A, L: r.L * q, D: r.D * q, baseHint: r.baseHint };
        }
        return null;
      }
    }
    return null;
  }

  function extractExponential(canon) {
    if (!containsVar(canon)) return null;
    const terms = expandTerms(canon, 48);
    const constants = [];
    const exps = [];
    for (const term of terms) {
      const r = expRepOf(term);
      if (!r) return null;
      if (r.kind === 'const') constants.push(r.v);
      else exps.push(r);
    }
    const C = constants.reduce((a, b) => a + b, 0);
    if (exps.length === 0) return { constant: true, C };
    const L = exps[0].L;
    if (!nearZero(L, 1e-12) && exps.some((r) => !nearlyEqual(r.L, L, 1e-8))) return null;
    const A = exps.reduce((sum, r) => sum + r.A * Math.exp(r.D), 0);
    if (!Number.isFinite(A) || nearZero(A, 1e-9)) return null;

    let B = null, k = null;
    const hints = exps.map((r) => r.baseHint).filter((b) => b !== null && b !== undefined);
    const nonE = hints.filter((b) => !nearlyEqual(b, Math.E, 1e-10));
    if (nonE.length === hints.length && nonE.length > 0 && nonE.every((b) => nearlyEqual(b, nonE[0], 1e-8))) {
      B = nonE[0];
      k = L / Math.log(B);
    } else if (hints.length > 0 && hints.every((b) => nearlyEqual(b, Math.E, 1e-10))) {
      B = Math.E; k = L;
    } else {
      const eb = Math.exp(L);
      if (!Number.isFinite(eb) || eb <= 1e-9 || eb > 1e12) return null;
      B = eb; k = 1;
    }
    if (!(B > 0) || nearlyEqual(B, 1, 1e-10) || nearZero(k, 1e-12)) return null;
    return { constant: false, A, B, k, C };
  }

  /* ────────────────────────────── logarithm recognition ────────────────────────────── */

  function logRepOf(node) {
    if (!containsVar(node)) {
      const v = evalConst(node);
      return v === null ? null : { kind: 'const', v };
    }
    switch (node.type) {
      case 'unary': {
        const r = logRepOf(node.arg);
        if (!r) return null;
        return r.kind === 'const' ? { kind: 'const', v: -r.v } : { ...r, K: -r.K };
      }
      case 'binary': {
        if (node.op === '+' || node.op === '-' || node.op === '/') return null;
        if (node.op === '*') {
          const a = logRepOf(node.left), b = logRepOf(node.right);
          if (!a || !b) return null;
          if (a.kind === 'const' && b.kind === 'const') return { kind: 'const', v: a.v * b.v };
          if (a.kind === 'const') {
            if (nearZero(a.v)) return { kind: 'const', v: 0 };
            return { kind: 'log', K: a.v * b.K, k: b.k, b: b.b, baseHint: b.baseHint };
          }
          if (b.kind === 'const') {
            if (nearZero(b.v)) return { kind: 'const', v: 0 };
            return { kind: 'log', K: b.v * a.K, k: a.k, b: a.b, baseHint: a.baseHint };
          }
          return null;
        }
        if (node.op === '^') {
          const q = evalConst(node.right);
          if (q !== null && nearlyEqual(q, 1, 1e-12)) return logRepOf(node.left);
          return null;
        }
        return null;
      }
      case 'call': {
        if (node.name === 'ln' || node.name === 'log' || node.name === 'logN') {
          const aff = affineOf(node.args[0]);
          if (!aff || nearZero(aff.k)) return null;
          let base = Math.E;
          if (node.name === 'log') base = node.base ?? 10;
          if (node.name === 'logN') base = node.baseNode ? evalConst(node.baseNode) : node.base;
          if (!(base > 0) || nearlyEqual(base, 1, 1e-12)) return null;
          return { kind: 'log', K: 1 / Math.log(base), k: aff.k, b: aff.b, baseHint: base };
        }
        return null;
      }
    }
    return null;
  }

  function fractionBeauty(v) {
    let best = Infinity;
    for (let q = 1; q <= 12; q++) {
      const err = Math.abs(v - Math.round(v * q) / q);
      if (err < best) best = err;
    }
    return best;
  }

  function extractLogarithm(canon) {
    if (!containsVar(canon)) return null;
    const terms = expandTerms(canon, 48);
    const logs = [];
    let C = 0;
    for (const term of terms) {
      const r = logRepOf(term);
      if (!r) return null;
      if (r.kind === 'const') C += r.v;
      else logs.push(r);
    }
    if (logs.length === 0) return { constant: true, C };

    const first = logs[0];
    let L = 0;
    for (const r of logs) {
      let ratio;
      if (Math.abs(first.b) > 1e-12) ratio = r.k / first.k;
      else ratio = r.b;
      const ratioB = Math.abs(first.b) > 1e-12 ? r.b / first.b : 1;
      const ratioK = !nearZero(first.k) ? r.k / first.k : 1;
      if (!nearZero(first.b)) {
        if (!nearlyEqual(ratioK, ratioB, 1e-8)) return null;
        ratio = ratioK;
      } else {
        if (!nearZero(r.b, 1e-9)) return null;
        ratio = r.k / first.k;
      }
      if (!(ratio > 0) || !Number.isFinite(ratio)) return null;
      L += r.K;
      C += r.K * Math.log(ratio);
    }
    if (nearZero(L, 1e-10)) return { constant: true, C };
    if (!Number.isFinite(C)) return null;

    const hints = new Set(logs.map((r) => r.baseHint));
    const candidates = [...new Set([...hints, Math.E, 2, 10])];
    let best = null;
    for (const B of candidates) {
      if (!(B > 0) || nearlyEqual(B, 1, 1e-12)) continue;
      const A = L * Math.log(B);
      if (!Number.isFinite(A) || nearZero(A, 1e-10)) continue;
      const score = fractionBeauty(A) + 0.002 * fractionBeauty(first.k) + 0.002 * fractionBeauty(first.b) + (hints.has(B) ? 0 : 0.004);
      if (!best || score < best.score) best = { B, A, score };
    }
    if (!best) return null;
    return { constant: false, A: best.A, B: best.B, k: first.k, b: first.b, C, Lnat: L };
  }

  /* ────────────────────────────── linear rational (extra) ────────────────────────────── */

  function splitRationalFactors(canon) {
    let num = [1], den = [1];
    let ok = true;
    function walk(node, sign) {
      if (!ok) return;
      if (!containsVar(node)) {
        const v = evalConst(node);
        if (v === null) { ok = false; return; }
        if (sign > 0) num = mulPoly(num, [v]); else den = mulPoly(den, [v]);
        return;
      }
      if (node.type === 'unary') { walk(node.arg, -sign); return; }
      if (node.type === 'binary' && node.op === '*') { walk(node.left, sign); walk(node.right, sign); return; }
      if (node.type === 'binary' && node.op === '^') {
        const q = evalConst(node.right);
        if (q !== null && nearlyEqual(q, 1, 1e-12)) { walk(node.left, sign); return; }
        if (q !== null && nearlyEqual(q, -1, 1e-12) && !containsVar(node.right)) {
          // (x-1)^-1 放到分母
          const targetSign = -sign;
          if (targetSign > 0) { const p = extractPoly(node.left); if (!p) ok = false; else num = mulPoly(num, p); }
          else { const p = extractPoly(node.left); if (!p) ok = false; else den = mulPoly(den, p); }
          return;
        }
        ok = false; return;
      }
      if (sign > 0) { const p = extractPoly(node); if (!p) ok = false; else num = mulPoly(num, p); }
      else { const p = extractPoly(node); if (!p) ok = false; else den = mulPoly(den, p); }
    }
    walk(canon, 1);
    if (!ok || !num || !den) return null;
    return { num: trimPoly(num), den: trimPoly(den) };
  }

  function extractLinearRational(canon) {
    const f = splitRationalFactors(canon);
    if (!f) return null;
    if (f.num.length !== 2 || f.den.length !== 2) return null;
    // 确保分母确实含 x
    if (nearZero(f.den[1])) return null;
    const scale = f.den[1];
    const a = f.num[1] / scale, b = f.num[0] / scale, c = 1, d = f.den[0] / scale;
    if (nearZero(a) && nearZero(b)) return null;
    return { a, b, c, d, determinant: a * d - b * c };
  }

  /* ────────────────────────────── domain sets ────────────────────────────── */

  function setAll() { return [{ lo: -Infinity, hi: Infinity, loClosed: false, hiClosed: false }]; }
  function setEmpty() { return []; }
  function setPoint(p) { return [{ lo: p, hi: p, loClosed: true, hiClosed: true }]; }
  function setExceptPoint(p) { return [{ lo: -Infinity, hi: p, loClosed: false, hiClosed: false }, { lo: p, hi: Infinity, loClosed: false, hiClosed: false }]; }

  function normalizeSet(arr) {
    const clean = arr.filter((s) => s.lo < s.hi || (s.lo === s.hi && s.loClosed && s.hiClosed && Number.isFinite(s.lo)))
      .map((s) => ({ ...s }))
      .sort((a, b) => a.lo - b.lo);
    const out = [];
    for (const s of clean) {
      const last = out[out.length - 1];
      if (!last) { out.push(s); continue; }
      const overlap = s.lo < last.hi || (s.lo === last.hi && (last.hiClosed || s.loClosed));
      if (overlap) {
        if (s.hi > last.hi) { last.hi = s.hi; last.hiClosed = s.hiClosed; }
        else if (s.hi === last.hi) last.hiClosed = last.hiClosed || s.hiClosed;
      } else out.push(s);
    }
    return out;
  }

  function intersectSets(a, b) {
    const out = [];
    for (const x of a) for (const y of b) {
      const lo = Math.max(x.lo, y.lo), hi = Math.min(x.hi, y.hi);
      if (lo > hi) continue;
      const loClosed = lo === x.lo ? x.loClosed : y.loClosed;
      const hiClosed = hi === x.hi ? x.hiClosed : y.hiClosed;
      if (lo < hi || (lo === hi && loClosed && hiClosed)) out.push({ lo, hi, loClosed, hiClosed });
    }
    return normalizeSet(out);
  }

  function conditionSetPoly(poly, op, val = 0) {
    const p = trimPoly([...poly]);
    p[0] = norm(p[0] - val);
    const deg = p.length - 1;
    const k = 1e-9;
    const test = (v) => {
      switch (op) {
        case '>': return v > k;
        case '>=': return v >= -k;
        case '<': return v < -k;
        case '<=': return v <= k;
        case '!=': return Math.abs(v) > k;
        default: return false;
      }
    };
    if (deg === 0) return test(p[0]) ? setAll() : setEmpty();
    if (deg === 1) {
      const [c, a] = p;
      const root = -c / a;
      const inc = a > 0;
      if (op === '!=') return setExceptPoint(root);
      // 判断两侧符号
      const positiveRight = inc;
      const posSide = positiveRight ? 'right' : 'left';
      if (op === '>' || op === '>=') {
        const closed = op === '>=';
        return posSide === 'right'
          ? [{ lo: root, hi: Infinity, loClosed: closed, hiClosed: false }]
          : [{ lo: -Infinity, hi: root, loClosed: false, hiClosed: closed }];
      }
      const closed = op === '<=';
      return posSide === 'right'
        ? [{ lo: -Infinity, hi: root, loClosed: false, hiClosed: closed }]
        : [{ lo: root, hi: Infinity, loClosed: closed, hiClosed: false }];
    }
    if (deg === 2) {
      const [c, b, a] = p;
      const disc = b * b - 4 * a * c;
      const tol = 1e-9 * Math.max(1, Math.abs(b * b), Math.abs(4 * a * c));
      if (disc < -tol) {
        // 恒同号
        const alwaysPos = a > 0;
        if (op === '!=') return setAll();
        if (op === '>' || op === '>=') return alwaysPos ? setAll() : setEmpty();
        return alwaysPos ? setEmpty() : setAll();
      }
      if (Math.abs(disc) <= tol) {
        const root = -b / (2 * a);
        const alwaysPos = a > 0;
        if (op === '!=') return setExceptPoint(root);
        if (op === '>' || op === '<') return alwaysPos === (op === '>') ? normalizeSet(setExceptPoint(root)) : setEmpty();
        if (op === '>=') return alwaysPos ? setAll() : setPoint(root);
        return alwaysPos ? setPoint(root) : setAll();
      }
      const sq = Math.sqrt(Math.max(0, disc));
      let r1 = (-b - sq) / (2 * a), r2 = (-b + sq) / (2 * a);
      if (r1 > r2) [r1, r2] = [r2, r1];
      if (op === '!=') {
        return normalizeSet([{ lo: -Infinity, hi: r1, loClosed: false, hiClosed: false }, { lo: r1, hi: r2, loClosed: false, hiClosed: false }, { lo: r2, hi: Infinity, loClosed: false, hiClosed: false }]);
      }
      const outsidePositive = a > 0;
      const wantPositive = op === '>' || op === '>=';
      const closed = op === '>=' || op === '<=';
      if (outsidePositive === wantPositive) {
        return normalizeSet([
          { lo: -Infinity, hi: r1, loClosed: false, hiClosed: closed },
          { lo: r2, hi: Infinity, loClosed: closed, hiClosed: false }
        ]);
      }
      return [{ lo: r1, hi: r2, loClosed: closed, hiClosed: closed }];
    }
    return null;
  }

  function signSetFromMonomial(mon, op) {
    const { coef, exp } = mon;
    if (nearZero(coef)) {
      if (op === '>=' || op === '<=') return setAll();
      if (op === '!=') return setAll();
      return setEmpty();
    }
    const frac = toRational(exp, 36, 1e-10);
    const n = integerIfClose(exp);
    const sn = Math.sign(coef);
    let domain = setAll();
    let signMode = 'positive'; // positive | signX
    let zeroAtZero = false;
    let zeroAllowed = true;
    if (n !== null) {
      zeroAtZero = n > 0;
      if (n < 0) domain = setExceptPoint(0);
      signMode = Math.abs(n) % 2 === 1 ? 'signX' : 'positive';
    } else if (frac) {
      const pOdd = Math.abs(frac.p) % 2 === 1;
      if (frac.q % 2 === 0) {
        domain = exp > 0 ? [{ lo: 0, hi: Infinity, loClosed: true, hiClosed: false }] : [{ lo: 0, hi: Infinity, loClosed: false, hiClosed: false }];
        zeroAtZero = exp > 0;
        signMode = 'positive';
      } else {
        domain = exp > 0 ? setAll() : setExceptPoint(0);
        zeroAtZero = exp > 0;
        signMode = pOdd ? 'signX' : 'positive';
      }
    } else {
      domain = exp > 0 ? [{ lo: 0, hi: Infinity, loClosed: true, hiClosed: false }] : [{ lo: 0, hi: Infinity, loClosed: false, hiClosed: false }];
      zeroAtZero = exp > 0;
      signMode = 'positive';
    }
    // 把符号条件表达成集合
    let set;
    if (signMode === 'positive') {
      const positive = sn > 0;
      const includesZero = zeroAtZero && zeroAllowed;
      switch (op) {
        case '>': set = positive ? normalizeSet(setExceptPoint(0)) : setEmpty(); break;
        case '>=': set = positive ? (includesZero ? setAll() : normalizeSet(setExceptPoint(0))) : (includesZero ? setPoint(0) : setEmpty()); break;
        case '<': set = positive ? setEmpty() : normalizeSet(setExceptPoint(0)); break;
        case '<=': set = positive ? (includesZero ? setPoint(0) : setEmpty()) : (includesZero ? setAll() : normalizeSet(setExceptPoint(0))); break;
        case '!=': set = includesZero ? normalizeSet(setExceptPoint(0)) : setAll(); break;
        default: set = setEmpty();
      }
    } else {
      // sign(x^exp) = sign(x)；输出符号 = sn * sign(x)
      switch (op) {
        case '>': set = sn > 0 ? [{ lo: 0, hi: Infinity, loClosed: false, hiClosed: false }] : [{ lo: -Infinity, hi: 0, loClosed: false, hiClosed: false }]; break;
        case '>=': set = sn > 0 ? [{ lo: 0, hi: Infinity, loClosed: zeroAtZero, hiClosed: false }] : [{ lo: -Infinity, hi: 0, loClosed: false, hiClosed: zeroAtZero }]; break;
        case '<': set = sn > 0 ? [{ lo: -Infinity, hi: 0, loClosed: false, hiClosed: false }] : [{ lo: 0, hi: Infinity, loClosed: false, hiClosed: false }]; break;
        case '<=': set = sn > 0 ? [{ lo: -Infinity, hi: 0, loClosed: false, hiClosed: zeroAtZero }] : [{ lo: 0, hi: Infinity, loClosed: zeroAtZero, hiClosed: false }]; break;
        case '!=': set = zeroAtZero ? setExceptPoint(0) : setAll(); break;
        default: set = setEmpty();
      }
    }
    return normalizeSet(intersectSets(set, domain));
  }

  function solveCondition(node, op, val = 0) {
    const canon = canonicalize(node);
    const poly = extractPoly(canon);
    if (poly && poly.length <= 3) return conditionSetPoly(poly, op, val);
    if (nearZero(val)) {
      const mon = extractMonomial(canon);
      if (mon) return signSetFromMonomial(mon, op);
    }
    return null;
  }

  function unionSets(...sets) { return normalizeSet(sets.flat()); }

  /** 定义域求解；complete=false 表示存在需要更高阶分析的条件，界面只给出保守说明。 */
  function domainAst(node, depth = 0) {
    if (depth > 80) return { set: setAll(), complete: false, excluded: [] };
    switch (node.type) {
      case 'num': case 'var': case 'const':
        return { set: setAll(), complete: true, excluded: [] };
      case 'unary':
        return domainAst(node.arg, depth + 1);
      case 'binary': {
        if (node.op === '+' || node.op === '-' || node.op === '*') {
          const a = domainAst(node.left, depth + 1), b = domainAst(node.right, depth + 1);
          return { set: intersectSets(a.set, b.set), complete: a.complete && b.complete, excluded: [...a.excluded, ...b.excluded] };
        }
        if (node.op === '/') {
          const a = domainAst(node.left, depth + 1), b = domainAst(node.right, depth + 1);
          const c = solveCondition(node.right, '!=', 0);
          return {
            set: c ? intersectSets(intersectSets(a.set, b.set), c) : a.set,
            complete: a.complete && b.complete && !!c,
            excluded: [...a.excluded, ...b.excluded]
          };
        }
        if (node.op === '^') {
          const a = domainAst(node.left, depth + 1), b = domainAst(node.right, depth + 1);
          let set = intersectSets(a.set, b.set);
          let complete = a.complete && b.complete;
          const q = evalConst(node.right);
          if (q !== null) {
            let cond = null;
            const n = integerIfClose(q);
            if (n !== null) {
              if (n < 0) cond = solveCondition(node.left, '!=', 0);
            } else {
              const frac = toRational(q, 36, 1e-10);
              if (frac) {
                if (frac.q % 2 === 0) cond = solveCondition(node.left, q < 0 ? '>' : '>=', 0);
                else if (q < 0) cond = solveCondition(node.left, '!=', 0);
              } else {
                cond = solveCondition(node.left, q < 0 ? '>' : '>=', 0);
              }
            }
            if (cond) set = intersectSets(set, cond); else if (n === null) complete = false;
          } else {
            const base = evalConst(node.left);
            if (base !== null && base > 0 && !nearlyEqual(base, 1)) {
              // 正底数幂对任意实指数有定义
            } else complete = false;
          }
          return { set, complete, excluded: [...a.excluded, ...b.excluded] };
        }
        return { set: setAll(), complete: false, excluded: [] };
      }
      case 'call': {
        const argD = domainAst(node.args[0], depth + 1);
        let set = argD.set, complete = argD.complete;
        const excluded = [...argD.excluded];
        const combine = (cond) => {
          if (cond) set = intersectSets(set, cond); else complete = false;
        };
        if (node.name === 'ln' || node.name === 'log' || node.name === 'logN') {
          let baseOk = true;
          if (node.name === 'logN') {
            const b = node.baseNode ? evalConst(node.baseNode) : node.base;
            baseOk = b !== null && b > 0 && !nearlyEqual(b, 1);
          }
          if (!baseOk) return { set: setEmpty(), complete: true, excluded };
          combine(solveCondition(node.args[0], '>', 0));
        } else if (node.name === 'sqrt') {
          combine(solveCondition(node.args[0], '>=', 0));
        } else if (node.name === 'asin' || node.name === 'acos') {
          combine(solveCondition(node.args[0], '>=', -1));
          combine(solveCondition(node.args[0], '<=', 1));
        } else if (node.name === 'tan' || node.name === 'sec' || node.name === 'cot' || node.name === 'csc') {
          const aff = affineOf(node.args[0]);
          if (aff && !nearZero(aff.k)) {
            const k = node.name === 'tan' || node.name === 'sec' ? 'π/2 + kπ' : 'kπ';
            excluded.push(`x ≠ (${k} − ${fmtM(aff.b)}) / ${fmtM(aff.k)}，k ∈ ℤ`);
          } else complete = false;
        }
        return { set, complete, excluded };
      }
    }
    return { set: setAll(), complete: false, excluded: [] };
  }

  function intervalToText(s) {
    if (s.lo === -Infinity && s.hi === Infinity) return 'ℝ';
    const left = s.lo === -Infinity ? '−∞' : fmtM(s.lo);
    const right = s.hi === Infinity ? '+∞' : fmtM(s.hi);
    return `${s.loClosed ? '[' : '('}${left}, ${right}${s.hiClosed ? ']' : ')'}`;
  }

  function formatSet(set, excluded = []) {
    const base = set.length === 0 ? '∅' : set.length === 1 && set[0].lo === -Infinity && set[0].hi === Infinity ? 'ℝ' : set.map(intervalToText).join(' ∪ ');
    if (excluded.length) return base === 'ℝ' ? excluded.join('；') : `${base}，且 ${excluded.join('；')}`;
    return base;
  }

  /* ────────────────────────────── formatting ────────────────────────────── */

  function formatPoly(coeffs, varName = 'x') {
    let out = '';
    let first = true;
    for (let i = coeffs.length - 1; i >= 0; i--) {
      const c = norm(coeffs[i]);
      if (nearZero(c)) continue;
      let body;
      if (i === 0) body = '';
      else if (i === 1) body = varName;
      else body = varName + superscript(i);
      out += fmtSignedTerm(c, body, first);
      first = false;
    }
    return out || '0';
  }

  function formatVarFactor(coef, body, first = true) {
    return fmtSignedTerm(coef, body, first) || (first ? '0' : '');
  }

  function formatPowerExpr(a, alpha) {
    const frac = toRational(alpha, 36, 1e-10);
    const isSimple = integerIfClose(alpha) !== null || frac !== null;
    const xPart = isSimple ? 'x' + powerSup(alpha) : `x^(${fmtM(alpha)})`;
    if (nearlyEqual(a, 1)) return xPart;
    if (nearlyEqual(a, -1)) return '−' + xPart;
    const prefix = a < 0 ? '−' : '';
    return prefix + fmtCoefAbs(a) + xPart;
  }

  function formatExpExpr(m) {
    let { A, B, k, C } = m;
    // 把 0 < B < 1 且倒数为简单整数的底数，改写成整数底数 + 负指数（1/2 → 2^(−x)）
    const invB = 1 / B;
    if (B > 0 && B < 1 && Number.isFinite(invB) && nearlyEqual(invB, Math.round(invB), 1e-10)) {
      B = invB; k = -k;
    }
    const isE = nearlyEqual(B, Math.E, 1e-10);
    const baseText = fmtNumber(B, { fraction: false });
    const innerK = nearlyEqual(k, 1) ? 'x' : nearlyEqual(k, -1) ? '−x' : `${fmtM(k)}x`;
    const expPart = nearlyEqual(k, 1) ? 'x' : `(${innerK})`;
    const basePart = (isE || nearlyEqual(B, Math.round(B))) ? baseText : `(${baseText})`;
    const power = isE ? `e^${expPart}` : `${basePart}^${expPart}`;
    let core;
    if (nearlyEqual(A, 1)) core = power;
    else if (nearlyEqual(A, -1)) core = '−' + power;
    else core = (A < 0 ? '−' : '') + fmtCoefAbs(A) + ' · ' + power;
    if (nearZero(C)) return core;
    return core + (C < 0 ? ' − ' : ' + ') + fmtCoefAbs(C);
  }

  function formatLogBase(B) {
    if (nearlyEqual(B, Math.E, 1e-10)) return 'e';
    if (nearlyEqual(B, 10, 1e-10)) return '10';
    return fmtNumber(B);
  }

  function formatLogCall(B, arg) {
    if (nearlyEqual(B, Math.E, 1e-10)) return `ln(${arg})`;
    if (nearlyEqual(B, 10, 1e-10)) return `log₁₀(${arg})`;
    return `log_${fmtNumber(B)}(${arg})`;
  }

  function formatLogExpr(m) {
    const arg = formatPoly([m.b, m.k]);
    const call = formatLogCall(m.B, arg);
    let core;
    if (nearlyEqual(m.A, 1)) core = call;
    else if (nearlyEqual(m.A, -1)) core = '−' + call;
    else core = (m.A < 0 ? '−' : '') + fmtCoefAbs(m.A) + ' · ' + call;
    if (nearZero(m.C)) return core;
    return core + (m.C < 0 ? ' − ' : ' + ') + fmtCoefAbs(m.C);
  }

  function formatTrigExpr(A, name, w, phi, C) {
    const inner = formatPoly([phi, w]);
    let core;
    const f = `${name}(${inner})`;
    if (nearlyEqual(A, 1)) core = f;
    else if (nearlyEqual(A, -1)) core = '−' + f;
    else core = (A < 0 ? '−' : '') + fmtCoefAbs(A) + '·' + f;
    if (nearZero(C)) return core;
    return core + (C < 0 ? ' − ' : ' + ') + fmtCoefAbs(C);
  }

  function formatAbsExpr(A, w, phi, C) {
    const inner = formatPoly([phi, w]);
    let core;
    if (nearlyEqual(A, 1)) core = `|${inner}|`;
    else if (nearlyEqual(A, -1)) core = `−|${inner}|`;
    else core = (A < 0 ? '−' : '') + fmtCoefAbs(A) + `|${inner}|`;
    if (nearZero(C)) return core;
    return core + (C < 0 ? ' − ' : ' + ') + fmtCoefAbs(C);
  }

  function exprOfModel(model) {
    return model.expression.replace(/^y\s*=\s*/, '');
  }

  /* ────────────────────────────── model builders (primary) ────────────────────────────── */

  function keyPoint(x, y, label, role = 'point') {
    if (!isNum(x) || !isNum(y)) return null;
    return { x, y, label, role };
  }

  function makeConstantModel(c) {
    const v = norm(c);
    return {
      kind: 'constant', family: '常数函数', title: '常数函数模型',
      general: 'y = c  （c 为常数）',
      data: { c: v },
      expression: `y = ${fmtM(v)}`,
      params: [{ label: '常数 c', value: fmtM(v) }],
      properties: [
        { label: '定义域', value: 'ℝ' },
        { label: '值域', value: `{${fmtNumber(v)}}` },
        { label: '单调性', value: '常数函数，不增不减' },
        { label: '图像', value: '一条水平直线' }
      ],
      keyPoints: [keyPoint(0, v, 'y 轴交点')].filter(Boolean),
      asymptotes: [],
      summary: `无论 x 取何值，y 恒为 ${fmtNumber(v)}。`
    };
  }

  function makeLinearModel(a, b) {
    const xInt = -b / a;
    const angle = Math.atan(a) * 180 / Math.PI;
    return {
      kind: 'linear', family: '一次函数（线性模型）', title: '一次函数模型',
      general: 'y = ax + b  （a ≠ 0）',
      data: { a, b },
      expression: `y = ${formatPoly([b, a])}`,
      params: [{ label: '斜率 a', value: fmtM(a) }, { label: '截距 b', value: fmtM(b) }],
      properties: [
        { label: '斜率', value: fmtM(a) },
        { label: 'x 轴交点', value: `(${fmtNumber(xInt)}, 0)` },
        { label: 'y 轴交点', value: `(0, ${fmtNumber(b)})` },
        { label: '单调性', value: a > 0 ? '在 ℝ 上单调递增' : '在 ℝ 上单调递减' },
        { label: '定义域 / 值域', value: 'ℝ / ℝ' }
      ],
      keyPoints: [keyPoint(0, b, 'y 轴交点'), keyPoint(xInt, 0, 'x 轴交点')].filter(Boolean),
      asymptotes: [],
      forms: [`一般式　y = ${formatPoly([b, a])}`],
      summary: `斜率为 ${fmtNumber(a)}，倾斜角约 ${fmtNumber(angle, { digits: 4, fraction: false })}°，图像是一条直线。`
    };
  }

  function vertexFormText(a, b, c) {
    const h = -b / (2 * a);
    const k = c - b * b / (4 * a);
    const hPart = nearZero(h) ? 'x' : h > 0 ? `(x − ${fmtNumber(h)})` : `(x + ${fmtNumber(-h)})`;
    const aAbs = Math.abs(a);
    const aPart = nearlyEqual(aAbs, 1) ? '' : fmtNumber(aAbs);
    const sign = a < 0 ? '−' : '';
    let out = `${sign}${aPart}${hPart}²`;
    if (!nearZero(k)) out += (k < 0 ? ' − ' : ' + ') + fmtNumber(Math.abs(k));
    return `y = ${out}`;
  }

  function makeQuadraticModel(a, b, c) {
    const h = -b / (2 * a);
    const k = c - b * b / (4 * a);
    const disc = b * b - 4 * a * c;
    const points = [keyPoint(h, k, '顶点', 'vertex'), keyPoint(0, c, 'y 轴交点')];
    let rootsText;
    const tol = 1e-9 * Math.max(1, Math.abs(b * b), Math.abs(4 * a * c));
    if (disc > tol) {
      const sq = Math.sqrt(disc);
      const r1 = (-b - sq) / (2 * a), r2 = (-b + sq) / (2 * a);
      const lo = Math.min(r1, r2), hi = Math.max(r1, r2);
      rootsText = `x₁ = ${fmtNumber(lo)}，x₂ = ${fmtNumber(hi)}`;
      points.push(keyPoint(lo, 0, 'x 轴交点'), keyPoint(hi, 0, 'x 轴交点'));
    } else if (Math.abs(disc) <= tol) {
      rootsText = `x₁ = x₂ = ${fmtNumber(h)}（重根）`;
      points.push(keyPoint(h, 0, '与 x 轴相切'));
    } else rootsText = '无实数根';
    const range = a > 0 ? `[${fmtNumber(k)}, +∞)` : `(−∞, ${fmtNumber(k)}]`;
    const monotonic = a > 0
      ? `在 (−∞, ${fmtNumber(h)}] 上递减，在 [${fmtNumber(h)}, +∞) 上递增`
      : `在 (−∞, ${fmtNumber(h)}] 上递增，在 [${fmtNumber(h)}, +∞) 上递减`;
    return {
      kind: 'quadratic', family: '二次函数模型', title: '二次函数模型',
      general: 'y = ax² + bx + c  （a ≠ 0）',
      data: { a, b, c, h, k },
      expression: `y = ${formatPoly([c, b, a])}`,
      params: [{ label: '二次项系数 a', value: fmtM(a) }, { label: '一次项系数 b', value: fmtM(b) }, { label: '常数项 c', value: fmtM(c) }],
      properties: [
        { label: '顶点', value: `(${fmtNumber(h)}, ${fmtNumber(k)})` },
        { label: '对称轴', value: `x = ${fmtNumber(h)}` },
        { label: '判别式 Δ', value: fmtM(disc) },
        { label: '与 x 轴交点', value: rootsText },
        { label: '开口方向', value: a > 0 ? '向上' : '向下' },
        { label: '单调性', value: monotonic },
        { label: '定义域', value: 'ℝ' },
        { label: '值域', value: range }
      ],
      keyPoints: points.filter(Boolean),
      asymptotes: [],
      forms: [
        `一般式　y = ${formatPoly([c, b, a])}`,
        `顶点式　${vertexFormText(a, b, c)}`
      ],
      vertex: { x: h, y: k, a, b, c },
      summary: `抛物线开口${a > 0 ? '向上' : '向下'}，顶点为 (${fmtNumber(h)}, ${fmtNumber(k)})，对称轴为 x = ${fmtNumber(h)}。`
    };
  }

  function makeCubicPolyModel(coeffs) {
    const deg = coeffs.length - 1;
    return {
      kind: 'poly', family: `${deg} 次多项式函数`, title: `${deg} 次多项式模型`,
      general: `y = a₀ + a₁x + … + a${deg}x${superscript(deg)}  （a${deg} ≠ 0）`,
      expression: `y = ${formatPoly(coeffs)}`,
      params: [{ label: `最高次项系数 a${deg}`, value: fmtM(coeffs[deg]) }, { label: '项数', value: String(coeffs.filter((v) => !nearZero(v)).length) }],
      properties: [
        { label: '次数', value: String(deg) },
        { label: '定义域', value: 'ℝ' },
        { label: '结构', value: '整式多项式（高于二次的扩展模型）' }
      ],
      keyPoints: [keyPoint(0, coeffs[0], 'y 轴交点')].filter(Boolean),
      asymptotes: [],
      summary: `这是 ${deg} 次多项式；它超出了基础的五类模型，按多项式扩展模型展示。`
    };
  }

  function powerProps(a, alpha) {
    const n = integerIfClose(alpha);
    const frac = toRational(alpha, 36, 1e-10);
    const sign = a > 0 ? 'pos' : 'neg';
    const positiveRangeText = (strict) => (sign === 'pos' ? (strict ? '(0, +∞)' : '[0, +∞)') : (strict ? '(−∞, 0)' : '(−∞, 0]'));
    let domain = 'ℝ', range, monotonic;
    if (n !== null) {
      if (n > 0) {
        domain = 'ℝ';
        if (Math.abs(n) % 2 === 0) {
          range = positiveRangeText(false);
          if (n === 2) monotonic = a > 0 ? '在 (−∞, 0] 上递减，在 [0, +∞) 上递增' : '在 (−∞, 0] 上递增，在 [0, +∞) 上递减';
          else monotonic = `在 (−∞, 0] 上${a > 0 ? '递减' : '递增'}，在 [0, +∞) 上${a > 0 ? '递增' : '递减'}`;
        } else {
          range = 'ℝ';
          monotonic = a > 0 ? '在 ℝ 上单调递增' : '在 ℝ 上单调递减';
        }
      } else {
        domain = 'x ≠ 0';
        if (Math.abs(n) % 2 === 0) {
          range = positiveRangeText(true);
          const up = a > 0;
          monotonic = up ? '在 (−∞, 0) 上递增，在 (0, +∞) 上递减' : '在 (−∞, 0) 上递减，在 (0, +∞) 上递增';
        } else {
          range = 'y ≠ 0';
          monotonic = a > 0 ? '在 (−∞, 0) 与 (0, +∞) 上分别单调递减' : '在 (−∞, 0) 与 (0, +∞) 上分别单调递增';
        }
      }
    } else if (frac) {
      const pOdd = Math.abs(frac.p) % 2 === 1;
      const qEven = frac.q % 2 === 0;
      if (qEven) {
        domain = alpha > 0 ? '[0, +∞)' : '(0, +∞)';
        range = positiveRangeText(alpha < 0);
        monotonic = `${a > 0 ? '在定义域上单调递增' : '在定义域上单调递减'}`;
      } else if (pOdd) {
        // p/q 为奇/奇：等价于奇数次根式
        domain = alpha > 0 ? 'ℝ' : 'x ≠ 0';
        range = alpha > 0 ? 'ℝ' : 'y ≠ 0';
        monotonic = a > 0 ? (alpha > 0 ? '在 ℝ 上单调递增' : '在 (−∞, 0) 与 (0, +∞) 上分别单调递增') : (alpha > 0 ? '在 ℝ 上单调递减' : '在 (−∞, 0) 与 (0, +∞) 上分别单调递减');
      } else {
        domain = alpha > 0 ? 'ℝ' : 'x ≠ 0';
        range = positiveRangeText(alpha < 0);
        if (alpha > 0) monotonic = `在 (−∞, 0] 上${a > 0 ? '递减' : '递增'}，在 [0, +∞) 上${a > 0 ? '递增' : '递减'}`;
        else monotonic = a > 0 ? '在 (−∞, 0) 上递增，在 (0, +∞) 上递减' : '在 (−∞, 0) 上递减，在 (0, +∞) 上递增';
      }
    } else {
      domain = alpha > 0 ? '[0, +∞)' : '(0, +∞)';
      range = positiveRangeText(alpha < 0);
      monotonic = `${a > 0 ? '在定义域上单调递增' : '在定义域上单调递减'}`;
    }
    return { domain, range, monotonic };
  }

  function makePowerModel(a, alpha) {
    const pr = powerProps(a, alpha);
    const points = [];
    if (alpha > 0 || integerIfClose(alpha) !== null) points.push(keyPoint(0, 0, '起点 / 公共点'));
    points.push(keyPoint(1, a, '定点 (1, a)'));
    const n = integerIfClose(alpha);
    const expText = n !== null ? (n === 1 ? 'x' : 'x' + superscript(n)) : (toRational(alpha, 36, 10) ? 'x' + superscript(alpha) : `x^(${fmtM(alpha)})`);
    return {
      kind: 'power', family: '幂函数模型', title: '幂函数模型',
      general: 'y = a·x^α  （a ≠ 0，α 为实数）',
      data: { a, alpha },
      expression: `y = ${formatPowerExpr(a, alpha)}`,
      params: [{ label: '系数 a', value: fmtM(a) }, { label: '指数 α', value: fmtM(alpha) }],
      properties: [
        { label: '定义域', value: pr.domain },
        { label: '值域', value: pr.range },
        { label: '单调性', value: pr.monotonic },
        { label: '公共定点', value: '(1, ' + fmtM(a) + ')' }
      ],
      keyPoints: points.filter(Boolean),
      asymptotes: alpha < 0 ? [{ type: 'horizontal', value: 0 }, { type: 'vertical', value: 0 }] : [],
      forms: [`幂形式　y = ${formatPowerExpr(a, alpha)}`],
      summary: `指数 α = ${fmtM(alpha)}，系数 a = ${fmtM(a)}；${pr.monotonic}。`
    };
  }

  function makeExpModel(m) {
    const { A, B, k, C } = m;
    const range = A > 0 ? `(${fmtM(C)}, +∞)` : `(−∞, ${fmtM(C)})`;
    const inc = A * k > 0;
    const rate = B > 1 ? (k > 0 ? '增长' : '衰减') : (k > 0 ? '衰减' : '增长');
    const y0 = A + C;
    const y1 = A * Math.pow(B, k) + C;
    const pts = [keyPoint(0, y0, 'y 轴交点'), keyPoint(1, y1, 'x = 1')];
    const baseText = nearlyEqual(B, Math.E, 1e-10) ? 'e' : fmtNumber(B);
    return {
      kind: 'exponential', family: '指数函数模型', title: '指数函数模型',
      general: 'y = A·B^(kx) + C  （A ≠ 0，B > 0 且 B ≠ 1，k ≠ 0）',
      data: { A, B, k, C },
      expression: `y = ${formatExpExpr(m)}`,
      params: [{ label: '系数 A', value: fmtM(A) }, { label: '底数 B', value: baseText }, { label: '指数系数 k', value: fmtM(k) }, { label: '常数项 C', value: fmtM(C) }],
      properties: [
        { label: '定义域', value: 'ℝ' },
        { label: '值域', value: range },
        { label: '单调性', value: inc ? '在 ℝ 上单调递增' : '在 ℝ 上单调递减' },
        { label: '增长形态', value: rate === '增长' ? '指数增长' : '指数衰减' },
        { label: '水平渐近线', value: `y = ${fmtM(C)}` },
        { label: 'y 轴交点', value: `(0, ${fmtNumber(y0)})` }
      ],
      keyPoints: pts.filter(Boolean),
      asymptotes: [{ type: 'horizontal', value: C }],
      forms: [`标准形式　y = ${formatExpExpr(m)}`],
      summary: `图像过 (0, ${fmtNumber(y0)})，以 y = ${fmtM(C)} 为水平渐近线，在 ℝ 上${inc ? '递增' : '递减'}。`
    };
  }

  function makeLogModel(m) {
    const { A, B, k, b, C, Lnat } = m;
    const x0 = -b / k;
    const domain = k > 0 ? `(${fmtM(x0)}, +∞)` : `(−∞, ${fmtM(x0)})`;
    const inc = Lnat * k > 0;
    const pts = [];
    if (b > 0) pts.push(keyPoint(0, A * (Math.log(b) / Math.log(B)) + C, 'y 轴交点'));
    const zeroArg = Math.pow(B, -C / A);
    if (zeroArg > 0) pts.push(keyPoint((zeroArg - b) / k, 0, 'x 轴交点'));
    pts.push(keyPoint((B - b) / k, A + C, '参考点 (真数 = 底数)'));
    const baseText = formatLogBase(B);
    return {
      kind: 'logarithmic', family: '对数函数模型', title: '对数函数模型',
      general: 'y = A·log_B(kx + b) + C  （A ≠ 0，B > 0 且 B ≠ 1，k ≠ 0）',
      data: { A, B, k, b, C },
      expression: `y = ${formatLogExpr(m)}`,
      params: [{ label: '系数 A', value: fmtM(A) }, { label: '底数 B', value: baseText }, { label: '一次项系数 k', value: fmtM(k) }, { label: '常数项 b', value: fmtM(b) }, { label: '常数项 C', value: fmtM(C) }],
      properties: [
        { label: '定义域', value: domain },
        { label: '值域', value: 'ℝ' },
        { label: '单调性', value: inc ? '在定义域上单调递增' : '在定义域上单调递减' },
        { label: '垂直渐近线', value: `x = ${fmtM(x0)}` },
        { label: '真数', value: `${formatPoly([b, k])} > 0` }
      ],
      keyPoints: pts.filter(Boolean),
      asymptotes: [{ type: 'vertical', value: x0 }],
      forms: [`标准形式　y = ${formatLogExpr(m)}`],
      summary: `真数须满足 ${formatPoly([b, k])} > 0，图像以 x = ${fmtM(x0)} 为垂直渐近线，在定义域上${inc ? '递增' : '递减'}。`
    };
  }

  /* ────────────────────────────── wrapper / composite helpers ────────────────────────────── */

  function describeOuter(core) {
    const xContains = containsVar(core);
    if (!xContains) return null;
    if (core.type === 'binary' && core.op === '^') {
      const q = evalConst(core.right);
      if (q !== null && containsVar(core.left) && !nearZero(q) && !nearlyEqual(q, 1)) {
        const n = integerIfClose(q);
        return {
          kind: 'power', r: q, inner: core.left, order: 0,
          label: n === 2 ? '平方外层' : n === 3 ? '立方外层' : '幂函数外层',
          short: `u${powerSup(q)}`, fnU: `u${powerSup(q)}`,
          fnArg: (arg) => `(${arg})${powerSup(q)}`,
          formula: `u${powerSup(q)}`
        };
      }
      const c = evalConst(core.left);
      if (c !== null && c > 0 && !nearlyEqual(c, 1) && containsVar(core.right)) {
        const isE = nearlyEqual(c, Math.E, 1e-10);
        const baseTxt = isE ? 'e' : fmtNumber(c);
        const tpl = isE ? 'e^u' : `${baseTxt}^u`;
        return {
          kind: 'exp', base: c, inner: core.right, order: 1,
          label: '指数函数外层', short: tpl, fnU: tpl,
          fnArg: (arg) => (isE ? `e^(${arg})` : `${baseTxt}^(${arg})`),
          formula: tpl
        };
      }
      return null;
    }
    if (core.type === 'call') {
      const arg = core.args[0];
      if (!containsVar(arg)) return null;
      if (core.name === 'ln' || core.name === 'log' || core.name === 'logN') {
        let B = Math.E;
        if (core.name === 'log') B = core.base ?? 10;
        if (core.name === 'logN') B = core.baseNode ? evalConst(core.baseNode) : core.base;
        if (!(B > 0) || nearlyEqual(B, 1)) return null;
        const callU = formatLogCall(B, 'u');
        return {
          kind: 'log', base: B, inner: arg, order: 2,
          label: '对数函数外层', short: callU, fnU: callU,
          fnArg: (a) => formatLogCall(B, a),
          formula: callU
        };
      }
      if (core.name === 'exp') {
        return {
          kind: 'exp', base: Math.E, inner: arg, order: 1,
          label: '指数函数外层', short: 'e^u', fnU: 'e^u',
          fnArg: (a) => `e^(${a})`, formula: 'e^u'
        };
      }
      if (core.name === 'sqrt' || core.name === 'cbrt') {
        const r = core.name === 'sqrt' ? 0.5 : 1 / 3;
        return {
          kind: 'power', r, inner: arg, order: 0,
          label: core.name === 'sqrt' ? '算术平方根外层' : '立方根外层',
          short: core.name === 'sqrt' ? '√u' : '∛u', fnU: core.name === 'sqrt' ? '√u' : '∛u',
          fnArg: (a) => (core.name === 'sqrt' ? `√(${a})` : `∛(${a})`),
          formula: core.name === 'sqrt' ? 'u^(1/2)' : 'u^(1/3)'
        };
      }
      const nameMap = {
        sin: ['正弦外层', '三角函数外层'], cos: ['余弦外层', '三角函数外层'], tan: ['正切外层', '三角函数外层'],
        cot: ['余切外层', '三角函数外层'], sec: ['正割外层', '三角函数外层'], csc: ['余割外层', '三角函数外层'],
        asin: ['反正弦外层', '反三角函数外层'], acos: ['反余弦外层', '反三角函数外层'], atan: ['反正切外层', '反三角函数外层'],
        sinh: ['双曲正弦外层', '双曲函数外层'], cosh: ['双曲余弦外层', '双曲函数外层'], tanh: ['双曲正切外层', '双曲函数外层'],
        abs: ['绝对值外层', '绝对值外层'], floor: ['向下取整外层', '取整外层'], ceil: ['向上取整外层', '取整外层'], sign: ['符号函数外层', '符号外层']
      };
      const meta = nameMap[core.name];
      if (!meta) return null;
      const isTrig = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc'].includes(core.name);
      const isInverseTrig = ['asin', 'acos', 'atan'].includes(core.name);
      return {
        kind: core.name === 'abs' ? 'abs' : (isTrig ? 'trig' : (isInverseTrig ? 'invtrig' : (['sinh', 'cosh', 'tanh'].includes(core.name) ? 'hyper' : 'basic'))),
        fnName: core.name, arg, inner: arg, order: 3,
        label: meta[0], groupLabel: meta[1], short: `${core.name}(u)`, fnU: `${core.name}(u)`,
        fnArg: (a) => `${core.name}(${a})`, formula: `${core.name}(u)`
      };
    }
    return null;
  }

  function wrapFormula(P, expr, Q, first = true) {
    let core;
    if (nearlyEqual(P, 1)) core = expr;
    else if (nearlyEqual(P, -1)) core = '−' + expr;
    else core = (P < 0 ? '−' : '') + fmtCoefAbs(P) + '·' + expr;
    if (nearZero(Q)) return core;
    return core + (Q < 0 ? ' − ' : ' + ') + fmtCoefAbs(Q);
  }

  /** 尝试将函数视为 A·g(u)+C，u 为任意内层表达式。 */
  function extractOuterWrapper(canon) {
    const w = collectWrapper(canon);
    if (!w || w.constant || !w.core) return null;
    const outer = describeOuter(w.core);
    if (!outer) return null;
    return { P: w.P, Q: w.Q, core: w.core, outer, inner: outer.inner };
  }

  /* ────────────────────────────── main classifier ────────────────────────────── */

  function analyze(raw, options = {}) {
    const parsed = parse(raw);
    const { ast, source, raw: original } = parsed;
    const canon = canonicalize(ast);
    const model = classifyCanonical(canon, { depth: 0, source, original });
    model.source = source;
    model.ast = ast;
    model.canonicalAst = canon;
    model.compiled = compile(ast);
    model.hasVar = containsVar(ast);
    // 只要表达式含有基本三角函数，自变量与坐标轴就按弧度制解释（与 JS Math 的弧度约定一致）。
    const angleFns = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc']);
    model.usesRadians = [...walkFunctions(ast)].some((name) => angleFns.has(name));
    return model;
  }

  function classifyCanonical(canon, ctx = {}) {
    const depth = ctx.depth || 0;
    if (!containsVar(canon)) {
      const c = evalConst(canon);
      if (c === null) throw new FormulaError('表达式中出现了未定义的常数运算', null, '检查是否除以了 0，或对负数取了算术平方根');
      return makeConstantModel(c);
    }

    // 0) 纯幂式且指数不是 0/1/2：x³、x⁻¹、x^(3/2)、x^(1/3) 优先归为幂函数模型
    const pureMon = extractMonomial(canon);
    if (pureMon && !nearZero(pureMon.coef) && Number.isFinite(pureMon.exp) &&
        ![0, 1, 2].some((e) => nearlyEqual(pureMon.exp, e, 1e-10))) {
      return makePowerModel(pureMon.coef, pureMon.exp);
    }

    // 1) 多项式：常数 / 一次 / 二次优先，其次高次扩展
    const poly = extractPoly(canon);
    if (poly) {
      const deg = poly.length - 1;
      if (deg === 0) return makeConstantModel(poly[0]);
      if (deg === 1) return makeLinearModel(poly[1], poly[0]);
      if (deg === 2) return makeQuadraticModel(poly[2], poly[1], poly[0]);
      return makeCubicPolyModel(poly);
    }

    // 2) 幂函数：a·x^α
    const mon = extractMonomial(canon);
    if (mon && !nearZero(mon.coef) && Number.isFinite(mon.exp) && !nearZero(mon.exp)) {
      if (nearlyEqual(mon.exp, 1, 1e-10)) return makeLinearModel(mon.coef, 0);
      return makePowerModel(mon.coef, mon.exp);
    }

    // 3) 指数模型
    const expo = extractExponential(canon);
    if (expo) {
      if (expo.constant) return makeConstantModel(expo.C);
      return makeExpModel(expo);
    }

    // 4) 对数模型
    const logm = extractLogarithm(canon);
    if (logm) {
      if (logm.constant) return makeConstantModel(logm.C);
      return makeLogModel(logm);
    }

    // 5) 分式线性扩展模型
    const rat = extractLinearRational(canon);
    if (rat) return makeRationalModel(rat);

    // 6) 外层变换 A·g(u)+C
    const wrap = extractOuterWrapper(canon);
    if (wrap) {
      const innerAffine = affineOf(wrap.inner);
      if (innerAffine && wrap.outer.kind === 'trig') {
        return makeTrigModel(wrap.P, wrap.outer.fnName, innerAffine.k, innerAffine.b, wrap.Q);
      }
      if (innerAffine && wrap.outer.kind === 'abs') {
        return makeAbsModel(wrap.P, innerAffine.k, innerAffine.b, wrap.Q);
      }
      if (innerAffine && ['asin', 'acos', 'atan', 'sinh', 'cosh', 'tanh', 'floor', 'ceil', 'sign'].includes(wrap.outer.fnName)) {
        return makeBasicModel(wrap, innerAffine, canon);
      }
      return makeCompositeModel(wrap, canon, ctx, depth);
    }

    // 7) 兜底：混合函数
    return makeMixedModel(canon, ctx);
  }

  function makeRationalModel(r) {
    const { a, b, d } = r;
    const c = 1;
    const x0 = -d / c;
    const y0 = a / c;
    const degenerate = nearZero(r.determinant, 1e-8);
    const pts = [];
    if (!nearZero(d)) pts.push(keyPoint(0, b / d, 'y 轴交点'));
    if (!nearZero(a)) pts.push(keyPoint(-b / a, 0, 'x 轴交点'));
    const num = formatPoly([b, a]);
    const den = formatPoly([d, c]);
    const expr = degenerate ? (nearZero(b - a * d, 1e-8) ? fmtM(y0) : `${fmtM(y0)} (x ≠ ${fmtM(x0)})`) : `(${num}) / (${den})`;
    return {
      kind: 'rational', family: '分式线性函数（有理模型）', title: '分式线性函数模型',
      general: 'y = (ax + b) / (cx + d)  （c ≠ 0，ad − bc ≠ 0）',
      data: { a, b, c, d },
      expression: `y = ${expr}`,
      params: [{ label: 'a', value: fmtM(a) }, { label: 'b', value: fmtM(b) }, { label: 'c', value: fmtM(c) }, { label: 'd', value: fmtM(d) }],
      properties: [
        { label: '定义域', value: `x ≠ ${fmtM(x0)}` },
        { label: '值域', value: degenerate ? `y = ${fmtM(y0)}` : `y ≠ ${fmtM(y0)}` },
        { label: '垂直渐近线', value: `x = ${fmtM(x0)}` },
        { label: '水平渐近线', value: `y = ${fmtM(y0)}` },
        { label: '单调性', value: degenerate ? '在定义域上为常数' : `在 (−∞, ${fmtM(x0)}) 与 (${fmtM(x0)}, +∞) 上分别单调${r.determinant > 0 ? '递减' : '递增'}` }
      ],
      keyPoints: pts.filter(Boolean),
      asymptotes: degenerate ? [] : [{ type: 'vertical', value: x0 }, { type: 'horizontal', value: y0 }],
      summary: degenerate ? '分子与分母成比例，约分后为常数，但原式在分母为零处仍有空洞。' : `图像是双曲线，渐近线为 x = ${fmtM(x0)} 与 y = ${fmtM(y0)}。`
    };
  }

  function makeTrigModel(A, name, w, phi, C) {
    const families = { sin: '正弦型函数', cos: '余弦型函数', tan: '正切型函数', cot: '余切型函数', sec: '正割型函数', csc: '余割型函数' };
    const fam = families[name] || '三角函数';
    const isTanLike = name === 'tan' || name === 'cot';
    const isReciprocal = name === 'sec' || name === 'csc';
    const hasAsymptote = isTanLike || isReciprocal;
    const period = (isTanLike ? Math.PI : 2 * Math.PI) / Math.abs(w);
    const fnRaw = (t) => {
      switch (name) {
        case 'sin': return Math.sin(t);
        case 'cos': return Math.cos(t);
        case 'tan': return Math.tan(t);
        case 'cot': return Math.cos(t) / Math.sin(t);
        case 'sec': return 1 / Math.cos(t);
        default: return 1 / Math.sin(t);
      }
    };
    const evalAt = (x) => A * fnRaw(w * x + phi) + C;
    const atArg = (t) => A * fnRaw(t) + C;
    const pts = [];

    if (name === 'sin' || name === 'cos') {
      const startX = -phi / w;
      const quarter = period / 4;
      for (let j = 0; j < 3; j++) {
        const x = startX + j * quarter;
        const y = evalAt(x);
        let label;
        if (j === 0 && name === 'sin') label = '对称中心 / 零点';
        else if (j === 0 && name === 'cos') label = `${y >= C ? '最高点' : '最低点'} / 对称轴`;
        else if (Math.abs(y - C) < Math.abs(A) * 0.2) label = '平衡位置点';
        else label = y > C ? '最高点' : '最低点';
        pts.push(keyPoint(x, y, label));
      }
    } else if (name === 'tan') {
      const x0 = -phi / w;
      pts.push(keyPoint(x0, C, '对称中心 / 零点'));
    } else if (name === 'cot') {
      const x0 = (Math.PI / 2 - phi) / w;
      pts.push(keyPoint(x0, C, '对称中心 / 零点'));
    } else if (name === 'sec') {
      const baseX = -phi / w;
      for (let j = 0; j < 2; j++) {
        const x = baseX + j * period / 2;
        const y = evalAt(x);
        pts.push(keyPoint(x, y, y > C ? '最高点 / 对称轴' : '最低点 / 对称轴'));
      }
    } else if (name === 'csc') {
      const baseX = (Math.PI / 2 - phi) / w;
      for (let j = 0; j < 2; j++) {
        const x = baseX + j * period / 2;
        const y = evalAt(x);
        pts.push(keyPoint(x, y, y > C ? '最高点 / 对称轴' : '最低点 / 对称轴'));
      }
    }

    // y 轴交点：与已有对称点重合时跳过；对 tan/cot/sec/csc 同时避开渐近线附近。
    const denom = name === 'sec' || name === 'tan' ? Math.cos(phi) : (name === 'csc' || name === 'cot' ? Math.sin(phi) : 1);
    if (Math.abs(denom) > 1e-4) {
      const y0 = atArg(phi);
      const duplicate = pts.some((p) => p && Math.abs(p.x) < period * 1e-6);
      if (Number.isFinite(y0) && !duplicate) pts.push(keyPoint(0, y0, 'y 轴交点'));
    }

    const amp = Math.abs(A);
    let domainText = 'ℝ';
    let asymBase = null;
    let asymSpacing = null;
    let asymLine = null;
    if (hasAsymptote) {
      const shift = name === 'tan' || name === 'sec' ? Math.PI / 2 : 0;
      asymBase = (shift - phi) / w;
      asymSpacing = Math.PI / Math.abs(w);
      asymLine = `x = ${formatAngle(asymBase)} + k·${formatAngle(asymSpacing)}，k ∈ ℤ`;
      domainText = `x ≠ ${formatAngle(asymBase)} + k·${formatAngle(asymSpacing)}，k ∈ ℤ`;
    }

    const props = [
      { label: '定义域', value: domainText },
      { label: '值域', value: isTanLike ? 'ℝ' : (isReciprocal ? `(−∞, ${fmtM(C - amp)}] ∪ [${fmtM(C + amp)}, +∞)` : `[${fmtM(C - amp)}, ${fmtM(C + amp)}]`) },
      { label: '最小正周期', value: formatAngle(period) }
    ];
    if (hasAsymptote) props.push({ label: '垂直渐近线', value: asymLine });
    if (!isTanLike) props.push({ label: isReciprocal ? '伸缩系数 |A|' : '振幅', value: fmtM(amp) });
    props.push({ label: '相位', value: `ωx + φ = ${formatPoly([phi, w])}` });
    if (name === 'sin' || name === 'cos') props.push({ label: '单调性', value: '按周期分段，先增后减（A、ω 的符号会交换增减方向）' });
    else if (name === 'tan') props.push({ label: '单调性', value: A * w > 0 ? '在每个连续区间上单调递增' : '在每个连续区间上单调递减' });
    else if (name === 'cot') props.push({ label: '单调性', value: A * w < 0 ? '在每个连续区间上单调递增' : '在每个连续区间上单调递减' });
    else props.push({ label: '单调性', value: '每个连续分支从渐近线走向极值点再返回；极值随 A 的符号翻转' });
    props.push({ label: '角度单位', value: '弧度制（rad），π ≈ 3.14159265' });

    return {
      kind: 'trig', family: fam, title: `${fam}模型`,
      general: `y = A·${name}(ωx + φ) + C`,
      data: { A, name, w, phi, C, period },
      usesRadians: true,
      expression: `y = ${formatTrigExpr(A, name, w, phi, C)}`,
      params: [
        { label: isTanLike ? '系数 A' : '振幅系数 A', value: fmtM(A) },
        { label: '角频率 ω', value: fmtM(w) },
        { label: '初相 φ', value: fmtM(phi) },
        { label: '竖向平移 C', value: fmtM(C) }
      ],
      properties: props,
      keyPoints: pts.filter(Boolean),
      asymptotes: hasAsymptote ? [{ type: 'verticalFormula', mode: name, w, phi }] : [],
      forms: [`标准形式　y = ${formatTrigExpr(A, name, w, phi, C)}`],
      summary: `由 ${name}(x) 经伸缩、周期与相位变换得到，最小正周期为 ${formatAngle(period)}；角变量按弧度制解释。`
    };
  }

  function makeAbsModel(A, w, phi, C) {
    const x0 = -phi / w;
    return {
      kind: 'absolute', family: '绝对值函数模型', title: '绝对值函数模型',
      general: 'y = A·|ωx + φ| + C  （A ≠ 0，ω ≠ 0）',
      data: { A, w, phi, C },
      expression: `y = ${formatAbsExpr(A, w, phi, C)}`,
      params: [{ label: '系数 A', value: fmtM(A) }, { label: '一次项系数 ω', value: fmtM(w) }, { label: '常数项 φ', value: fmtM(phi) }, { label: '竖向平移 C', value: fmtM(C) }],
      properties: [
        { label: '定义域', value: 'ℝ' },
        { label: '值域', value: A > 0 ? `[${fmtM(C)}, +∞)` : `(−∞, ${fmtM(C)}]` },
        { label: '顶点', value: `(${fmtNumber(x0)}, ${fmtNumber(C)})` },
        { label: '单调性', value: A > 0 ? `在 (−∞, ${fmtNumber(x0)}] 上递减，在 [${fmtNumber(x0)}, +∞) 上递增` : `在 (−∞, ${fmtNumber(x0)}] 上递增，在 [${fmtNumber(x0)}, +∞) 上递减` }
      ],
      keyPoints: [keyPoint(x0, C, '顶点'), keyPoint(0, A * Math.abs(phi) + C, 'y 轴交点')].filter(Boolean),
      asymptotes: [],
      forms: [`标准形式　y = ${formatAbsExpr(A, w, phi, C)}`],
      summary: `图像是开口${A > 0 ? '向上' : '向下'}的 V 形折线，顶点为 (${fmtNumber(x0)}, ${fmtNumber(C)})。`
    };
  }

  function makeBasicModel(wrap, aff, canon) {
    const { P, Q, outer } = wrap;
    const name = outer.fnName;
    const innerText = formatPoly([aff.b, aff.k]);
    const exprCore = `${name}(${innerText})`;
    const expr = wrapFormula(P, exprCore, Q);
    const d = domainAst(canon);
    const domainText = d.complete ? formatSet(d.set, d.excluded) : '由基本函数的自然定义域决定';
    const rangeMap = {
      asin: ['[−π/2, π/2]', '该函数的值域'], acos: ['[0, π]', '该函数的值域'],
      atan: ['(−π/2, π/2)', '该函数的值域'], sinh: ['ℝ', 'ℝ'], cosh: ['[1, +∞)', '余弦双曲函数的值域'],
      tanh: ['(−1, 1)', '双曲正切函数的值域'], cot: ['ℝ', 'ℝ'], sec: ['(−∞, −1] ∪ [1, +∞)', '正割函数的值域'],
      csc: ['(−∞, −1] ∪ [1, +∞)', '余割函数的值域'], floor: ['ℤ', '整数集'], ceil: ['ℤ', '整数集'], sign: ['{−1, 0, 1}', '三元值集']
    };
    const rm = rangeMap[name] || ['由基本函数决定', ''];
    return {
      kind: 'basic', family: outer.groupLabel || '基本初等函数', title: `${outer.groupLabel || '基本初等函数'}模型`,
      general: 'y = A·f(ωx + φ) + C',
      expression: `y = ${expr}`,
      params: [{ label: '外层函数 f', value: name }, { label: '系数 A', value: fmtM(P) }, { label: '一次项系数 ω', value: fmtM(aff.k) }, { label: '常数项 φ', value: fmtM(aff.b) }, { label: '竖向平移 C', value: fmtM(Q) }],
      properties: [
        { label: '定义域', value: domainText },
        { label: '值域（变换前）', value: `${rm[0]}（${rm[1]}）` },
        { label: '结构', value: `A·f(ωx+φ)+C 的外层变换` }
      ],
      keyPoints: [keyPoint(0, P * evalAst(wrap.core, -aff.b / aff.k) + Q, 'y 轴交点')].filter(Boolean),
      asymptotes: [],
      summary: `由 ${name}(x) 作线性内层变换与纵向伸缩平移得到。`
    };
  }

  function makeCompositeModel(wrap, canon, ctx, depth) {
    const { P, Q, outer, inner } = wrap;
    const outerExpr = outer.fnU;
    const innerResult = classifyCanonical(inner, { ...ctx, depth: depth + 1 });
    const innerExpr = exprOfModel(innerResult);
    const outerWrapped = wrapFormula(P, outer.fnU, Q);
    const finalExpr = wrapFormula(P, outer.fnArg(innerExpr), Q);

    const layers = [];
    layers.push({
      index: layers.length + 1, role: '外层',
      title: outer.label, family: outer.groupLabel || outer.label,
      formula: `u ↦ ${outerWrapped}`,
      note: P !== 1 || Q !== 0 ? '含纵向伸缩 / 平移 A·g(u) + C' : '基本外层结构'
    });
    if (innerResult.kind === 'composite' && innerResult.layers) {
      for (const layer of innerResult.layers) {
        layers.push({ ...layer, index: layers.length + 1, role: layers.length === 1 ? '第 2 层' : `第 ${layers.length + 1} 层` });
      }
    } else {
      layers.push({
        index: layers.length + 1, role: '内层',
        title: innerResult.family, family: innerResult.family,
        formula: `u = ${innerExpr}`,
        note: innerResult.general || ''
      });
    }

    // 定义域：由表达式逐层求解
    const d = domainAst(canon);
    const domainText = d.complete ? formatSet(d.set, d.excluded) : '由内层定义域与外层约束共同确定';
    const layerCount = layers.length;
    const baseLayer = layerCount > 1 ? layers[layerCount - 1] : null;

    return {
      kind: 'composite', family: '复合函数', title: '复合函数模型',
      general: 'y = A·g(u) + C，u = h(x)',
      data: { P, Q, outerKind: outer.kind, layerCount },
      expression: `y = ${finalExpr}`,
      params: [
        { label: '复合层数', value: `${layerCount} 层` },
        { label: '外层结构', value: outerExpr },
        { label: '内层表达式', value: innerExpr }
      ],
      properties: [
        { label: '外层函数 g(u)', value: outerWrapped },
        { label: '内层函数 u(x)', value: innerExpr },
        ...(baseLayer ? [{ label: '最内层模型', value: outer.short ? `${baseLayer.title}` : baseLayer.title }] : []),
        { label: '定义域', value: domainText },
        { label: '值域', value: '由外层函数作用于内层的值域集合得到' }
      ],
      layers,
      keyPoints: [],
      asymptotes: [],
      summary: `识别为 ${layerCount} 层复合结构：外层是${outer.label}，内层是${innerResult.family}。`,
      innerModel: innerResult,
      outerMeta: { kind: outer.kind, fnName: outer.fnName || null, P, Q, layerCount }
    };
  }

  function walkFunctions(node, out = new Set()) {
    if (!node) return out;
    if (node.type === 'call') out.add(node.name === 'log' || node.name === 'logN' ? 'log' : node.name);
    if (node.type === 'unary') walkFunctions(node.arg, out);
    if (node.type === 'binary') { walkFunctions(node.left, out); walkFunctions(node.right, out); }
    if (node.type === 'call') { node.args.forEach((a) => walkFunctions(a, out)); if (node.baseNode) walkFunctions(node.baseNode, out); }
    return out;
  }

  function makeMixedModel(canon, ctx) {
    const fns = [...walkFunctions(canon)];
    const labels = fns.map((n) => ({ exp: 'exp', ln: 'ln', log: 'log', trig: '三角/双曲函数' }[n] || n));
    const pol = extractPoly(canon);
    const hint = fns.length ? `包含 ${labels.join('、')} 等函数` : '包含多种不同结构的运算';
    return {
      kind: 'mixed', family: '混合函数', title: '未归入单一模型',
      general: '由多种基本函数通过四则运算组合而成',
      expression: `y = ${ctx.original ? ctx.original.replace(/^\s*(?:y|f\s*\(\s*x\s*\)|g\s*\(\s*x\s*\)|h\s*\(\s*x\s*\))\s*=/, '').trim() : '…'}`,
      params: [{ label: '结构提示', value: hint }],
      properties: [
        { label: '结构判断', value: fns.length ? `含 ${labels.join('、')}，未形成单一外层—内层链` : '未匹配到单一初等模型或单链复合结构' },
        { label: '当前覆盖', value: '可继续绘制图像并支持缩放、关键点与数值读取' }
      ],
      keyPoints: pol ? [keyPoint(0, pol[0], 'y 轴交点')].filter(Boolean) : [],
      asymptotes: [],
      summary: '该式更适合看作若干函数的算术组合，而非单一模型的直接复合；图像仍会按原式准确绘制。'
    };
  }

  /* ────────────────────────────── exports ────────────────────────────── */

  return {
    FormulaError,
    parse, normalizeInput, tokenize, compile, evalAst, evalConst, containsVar,
    analyze, classify: (raw) => analyze(raw),
    canonicalize, astKey, powReal,
    extractPoly, extractMonomial, extractExponential, extractLogarithm,
    domainAst, formatSet, solveCondition,
    toRational, fmtNumber, fmtM, superscript, formatPoly,
    radianStep, radianTicks, radianApprox, formatAngle,
    _internal: { canonicalize, expandTerms, collectWrapper, extractOuterWrapper, describeOuter, affineOf }
  };
});
