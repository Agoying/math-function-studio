#!/usr/bin/env node
/* Node 回归测试：node tests/core.test.js */
'use strict';
const path = require('node:path');
const Core = require(path.join(__dirname, '..', 'js', 'core.js'));
const data = require(path.join(__dirname, 'cases.js'));
const { runMathCoreTests } = require(path.join(__dirname, 'run.js'));

const report = runMathCoreTests(Core, data);
console.log(`\n函数实验室 · 核心测试  ${report.passed}/${report.total} 通过，${report.failed} 失败\n`);
if (report.failed > 0) {
  for (const row of report.failures) {
    console.log(`  ✗ [${row.scope}] ${row.name}\n      ${row.detail}`);
  }
  console.log('');
} else {
  console.log('  全部模型、复合层、错误处理与解析语义断言通过。\n');
}
process.exitCode = report.failed > 0 ? 1 : 0;
