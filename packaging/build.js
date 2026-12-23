/* 函数实验室 1.0.1 打包脚本：图标 → 便携 EXE → 单文件 HTML → C# 安装程序 → 静默安装自检。
   用法：node packaging/build.js（仅使用 Windows 自带 .NET Framework csc.exe，无需安装任何 npm 包）。 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const PKG = __dirname;
const VERSION = '1.0.1';
const RELEASE = path.join(ROOT, 'release');
const BUILD = path.join(PKG, 'build');
const CSC = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
const logLines = [];
function log(...a) { const s = a.join(' '); console.log(s); logLines.push(s); }
function run(label, cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: opts.timeout || 120000, windowsHide: true, cwd: opts.cwd || ROOT, env: opts.env || process.env, input: opts.input });
  log(`[${label}] exit=${r.status} signal=${r.signal || ''}${r.error ? ' error=' + r.error.message : ''}`);
  if (r.stdout && r.stdout.trim()) log(r.stdout.trim().slice(0, 4000));
  if (r.stderr && r.stderr.trim()) log(r.stderr.trim().slice(0, 4000));
  if (r.status !== 0) throw new Error(`${label} failed with exit ${r.status}`);
  return r;
}
function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function bytesEqual(a, b) { return a.length === b.length && crypto.timingSafeEqual(a, b); }

try {
  fs.mkdirSync(RELEASE, { recursive: true });
  for (const name of fs.readdirSync(RELEASE)) {
    if (/^FunctionAtlas-(?:Setup-)?\d+\.\d+\.\d+\.(?:exe|html)$/.test(name) && !name.includes(VERSION)) {
      fs.rmSync(path.join(RELEASE, name), { force: true });
    }
  }
  fs.rmSync(BUILD, { recursive: true, force: true });
  fs.mkdirSync(BUILD, { recursive: true });

  log('== 1. icon ==');
  run('make-icon', process.execPath, [path.join(PKG, 'make-icon.js')]);
  const icon = path.join(PKG, 'app.ico');
  if (!fs.existsSync(icon)) throw new Error('app.ico missing');

  log('== 2. portable launcher EXE (C# / .NET Framework) ==');
  const exe = path.join(BUILD, 'FunctionAtlas.exe');
  const webFiles = ['index.html', 'styles.css', 'js/core.js', 'js/plot.js', 'js/app.js'];
  const cscArgs = ['/nologo', '/target:winexe', '/optimize+', '/codepage:65001', '/out:' + exe, '/win32icon:' + icon,
    '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', path.join(PKG, 'FunctionAtlasLauncher.cs')];
  for (const rel of webFiles) cscArgs.push('/resource:' + path.join(ROOT, rel) + ',FunctionAtlas.Web.' + rel.replace(/\//g, '.'));
  run('csc-launcher', CSC, cscArgs);
  if (!fs.existsSync(exe)) throw new Error('FunctionAtlas.exe missing');
  log(`portable exe: ${fs.statSync(exe).size} bytes sha256=${sha256(exe)}`);

  log('== 3. portable EXE self-test: embedded resources extract identical to source ==');
  const extractRoot = path.join(BUILD, 'portable-extract');
  run('portable --extract-only', exe, ['--extract-only'], { timeout: 30000, env: { ...process.env, FA_DATA_ROOT: extractRoot, FA_ERROR_LOG: path.join(BUILD, 'portable-error.log') } });
  const webRoot = path.join(extractRoot, 'web-' + VERSION);
  for (const rel of webFiles) {
    const target = path.join(webRoot, rel.split('/').join(path.sep));
    if (!fs.existsSync(target)) throw new Error('not extracted: ' + target);
    if (!bytesEqual(fs.readFileSync(target), fs.readFileSync(path.join(ROOT, rel)))) throw new Error('extracted bytes differ: ' + rel);
    log(`  OK ${rel} (${fs.statSync(target).size} bytes)`);
  }

  log('== 4. single-file offline HTML ==');
  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
  html = html.replace(/<link rel="stylesheet" href="styles\.css\?v=[^"]+">/, () => '<style>\n' + css + '\n  </style>');
  const scripts = [['js/core.js', 'core.js'], ['js/plot.js', 'plot.js'], ['js/app.js', 'app.js']];
  for (const [rel, name] of scripts) {
    const js = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/<\/script/gi, '<\\/script');
    const re = new RegExp('<script src="' + rel.replace('/', '\\/') + '\\?v=[^"]+"><\\/script>');
    if (!re.test(html)) throw new Error('script tag not found: ' + rel);
    html = html.replace(re, () => '<script>\n' + js + '\n  </script>');
  }
  if (/<script src=|<link rel="stylesheet" href="styles\.css/.test(html)) throw new Error('single-file HTML still has external local assets');
  const standalone = path.join(RELEASE, `FunctionAtlas-${VERSION}.html`);
  fs.writeFileSync(standalone, html, 'utf8');
  log(`standalone html: ${fs.statSync(standalone).size} bytes sha256=${sha256(standalone)}`);

  log('== 5. self-contained Windows installer (C# setup) ==');
  const setupBuild = path.join(BUILD, `FunctionAtlas-Setup-${VERSION}.exe`);
  const setupArgs = ['/nologo', '/target:winexe', '/optimize+', '/codepage:65001', '/out:' + setupBuild, '/win32icon:' + icon,
    '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:Microsoft.CSharp.dll',
    '/resource:' + exe + ',FunctionAtlas.Setup.FunctionAtlas.exe',
    '/resource:' + path.join(PKG, 'uninstall.ps1') + ',FunctionAtlas.Setup.uninstall.ps1',
    path.join(PKG, 'FunctionAtlasSetup.cs')];
  run('csc-setup', CSC, setupArgs);
  if (!fs.existsSync(setupBuild)) throw new Error('setup exe missing');
  log(`setup exe: ${fs.statSync(setupBuild).size} bytes sha256=${sha256(setupBuild)}`);
  const portable = path.join(RELEASE, `FunctionAtlas-${VERSION}.exe`);
  const setup = path.join(RELEASE, `FunctionAtlas-Setup-${VERSION}.exe`);
  fs.copyFileSync(exe, portable);
  fs.copyFileSync(setupBuild, setup);

  log('== 6. installer silent-install self-test from a path containing spaces ==');
  const testRoot = path.join(BUILD, 'install test with spaces');
  fs.rmSync(testRoot, { recursive: true, force: true });
  const env = { ...process.env, FA_INSTALL_ROOT: testRoot, FA_DATA_ROOT: path.join(BUILD, 'installed extract'), FA_ERROR_LOG: path.join(BUILD, 'installed-error.log') };
  run('setup.exe /Q', setup, ['/Q'], { env, timeout: 60000 });
  const installed = path.join(testRoot, 'FunctionAtlas.exe');
  for (const name of ['FunctionAtlas.exe', 'uninstall.ps1']) {
    if (!fs.existsSync(path.join(testRoot, name))) throw new Error('installed file missing: ' + name);
  }
  if (!bytesEqual(fs.readFileSync(installed), fs.readFileSync(portable))) throw new Error('installed exe differs from portable exe');
  run('installed launcher --extract-only', installed, ['--extract-only'], { timeout: 30000, env });
  log('INSTALLER_TEST_OK: setup (spaced path) -> FunctionAtlas.exe + uninstall.ps1; installed launcher extracts all resources');

  log('== 7. artifacts ==');
  for (const f of [portable, standalone, setup]) log(`${path.basename(f)} | ${fs.statSync(f).size} bytes | ${sha256(f)}`);
  log('BUILD_OK');
} catch (err) {
  log('BUILD_FAILED: ' + (err && err.stack || err));
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(ROOT, 'tools', 'build.log'), logLines.join('\n') + '\n', 'utf8');
  fs.rmSync(BUILD, { recursive: true, force: true });
}
