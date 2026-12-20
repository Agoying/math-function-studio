/* 函数实验室 1.0.0 打包脚本：图标 → 便携 EXE → 单文件 HTML → IExpress 安装包 → 静默安装自检。
   用法：node packaging/build.js（仅使用 Windows 自带 .NET Framework csc.exe 与 iexpress.exe）。 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const PKG = __dirname;
const VERSION = '1.0.0';
const RELEASE = path.join(ROOT, 'release');
const BUILD = path.join(PKG, 'build');
// IExpress 对含空格的路径支持很差（本项目路径含 “VS Code”），
// 因此 SED、暂存目录和安装包中间产物放到系统临时目录（无空格路径），完成后再复制到 release/。
const IEX_TEMP = path.join(os.tmpdir(), 'FunctionAtlas-IExpress-Build');
const TEMP = IEX_TEMP;
const CSC = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
const IEXPRESS = 'C:\\Windows\\System32\\iexpress.exe';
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
  fs.rmSync(BUILD, { recursive: true, force: true });
  fs.mkdirSync(BUILD, { recursive: true });
  fs.rmSync(IEX_TEMP, { recursive: true, force: true });
  const STAGING = path.join(TEMP, 'staging');
  fs.mkdirSync(STAGING, { recursive: true });

  log('== 1. icon ==');
  run('make-icon', process.execPath, [path.join(PKG, 'make-icon.js')]);
  const icon = path.join(PKG, 'app.ico');
  if (!fs.existsSync(icon)) throw new Error('app.ico missing');

  log('== 2. portable launcher EXE (C# / .NET Framework) ==');
  const buildDir = BUILD;
  const exe = path.join(buildDir, 'FunctionAtlas.exe');
  const webFiles = ['index.html', 'styles.css', 'js/core.js', 'js/plot.js', 'js/app.js'];
  const cscArgs = ['/nologo', '/target:winexe', '/optimize+', '/codepage:65001', '/out:' + exe, '/win32icon:' + icon,
    '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', path.join(PKG, 'FunctionAtlasLauncher.cs')];
  for (const rel of webFiles) cscArgs.push('/resource:' + path.join(ROOT, rel) + ',FunctionAtlas.Web.' + rel.replace(/\//g, '.'));
  run('csc', CSC, cscArgs);
  if (!fs.existsSync(exe)) throw new Error('FunctionAtlas.exe missing');
  log(`portable exe: ${fs.statSync(exe).size} bytes sha256=${sha256(exe)}`);

  log('== 3. portable EXE self-test: embedded resources extract identical to source ==');
  const extractRoot = path.join(BUILD, 'portable-extract');
  const extract = run('portable --extract-only', exe, ['--extract-only'], { timeout: 30000, env: { ...process.env, FA_DATA_ROOT: extractRoot, FA_ERROR_LOG: path.join(BUILD, 'portable-error.log') } });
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
  const standalone = path.join(RELEASE, 'FunctionAtlas-1.0.0.html');
  fs.writeFileSync(standalone, html, 'utf8');
  log(`standalone html: ${fs.statSync(standalone).size} bytes sha256=${sha256(standalone)}`);

  log('== 5. installer staging and IExpress package ==');
  const stagedFiles = [
    ['FunctionAtlas.exe', exe],
    ['install.cmd', path.join(PKG, 'install.cmd')],
    ['post-install.ps1', path.join(PKG, 'post-install.ps1')],
    ['uninstall.ps1', path.join(PKG, 'uninstall.ps1')]
  ];
  for (const [name, src] of stagedFiles) fs.copyFileSync(src, path.join(STAGING, name));
  const setupTemp = path.join(TEMP, 'FunctionAtlas-Setup-1.0.0.exe');
  const lines = [
    '[Version]', 'Class=IEXPRESS', 'SEDVersion=3', '[Options]', 'PackagePurpose=InstallApp',
    'ShowInstallProgramWindow=0', 'HideExtractAnimation=1', 'UseLongFileName=1', 'InsideCompressed=0',
    'CAB_FixedSize=1', 'CAB_ResvCodeSigning=0', 'RebootMode=N',
    'InstallPrompt=%InstallPrompt%', 'DisplayLicense=%DisplayLicense%', 'FinishMessage=%FinishMessage%',
    'TargetName=%TargetName%', 'FriendlyName=%FriendlyName%', 'AppLaunched=%AppLaunched%',
    'PostInstallCmd=%PostInstallCmd%', 'AdminQuietInstCmd=%AdminQuietInstCmd%', 'UserQuietInstCmd=%UserQuietInstCmd%',
    'SourceFiles=SourceFiles', '[Strings]', 'InstallPrompt=', 'DisplayLicense=',
    'FinishMessage=Function Atlas has been installed.',
    'TargetName=' + setupTemp, 'FriendlyName=Function Atlas 1.0.0 Setup',
    'AppLaunched=install.cmd', 'PostInstallCmd=<None>', 'AdminQuietInstCmd=install.cmd /quiet', 'UserQuietInstCmd=install.cmd /quiet'
  ];
  stagedFiles.forEach(([name], i) => lines.push(`FILE${i}="${name}"`));
  lines.push('[SourceFiles]', 'SourceFiles0=' + STAGING + '\\', '[SourceFiles0]');
  stagedFiles.forEach((_, i) => lines.push(`%FILE${i}%=`));
  const sed = path.join(TEMP, 'FunctionAtlasSetup.sed');
  fs.writeFileSync(sed, lines.join('\r\n') + '\r\n', 'ascii');
  log('SED:\n' + lines.join('\n'));
  run('iexpress /N /Q', IEXPRESS, ['/N', '/Q', sed], { cwd: TEMP, timeout: 180000 });
  if (!fs.existsSync(setupTemp)) throw new Error('setup exe not produced: ' + setupTemp);
  log(`setup exe built: ${fs.statSync(setupTemp).size} bytes sha256=${sha256(setupTemp)}`);
  const setup = path.join(RELEASE, 'FunctionAtlas-Setup-1.0.0.exe');
  fs.copyFileSync(setupTemp, setup);
  const portable = path.join(RELEASE, 'FunctionAtlas-1.0.0.exe');
  fs.copyFileSync(exe, portable);

  log('== 6. installer silent-install self-test into isolated test directory ==');
  const testRoot = path.join(BUILD, 'install-test');
  fs.rmSync(testRoot, { recursive: true, force: true });
  const env = { ...process.env, FA_INSTALL_ROOT: testRoot, FA_DATA_ROOT: path.join(BUILD, 'installed-extract'), FA_ERROR_LOG: path.join(BUILD, 'installed-error.log') };
  run('setup.exe /Q', setupTemp, ['/Q'], { env, timeout: 120000 });
  let installed = path.join(testRoot, 'FunctionAtlas.exe');
  const waitStart = Date.now();
  while (!fs.existsSync(installed) && Date.now() - waitStart < 20000) {
    spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},250)']);
  }
  if (!fs.existsSync(installed)) throw new Error('installer did not place FunctionAtlas.exe in isolated test dir');
  for (const name of ['FunctionAtlas.exe', 'uninstall.ps1']) {
    if (!fs.existsSync(path.join(testRoot, name))) throw new Error('installed file missing: ' + name);
  }
  if (!bytesEqual(fs.readFileSync(installed), fs.readFileSync(portable))) throw new Error('installed exe differs from portable exe');
  run('installed launcher --extract-only', installed, ['--extract-only'], { timeout: 30000, env });
  log('INSTALLER_TEST_OK: silent setup -> FunctionAtlas.exe + uninstall.ps1, installed exe launches/extracts');

  log('== 7. artifacts ==');
  for (const f of [portable, standalone, setup]) log(`${path.basename(f)} | ${fs.statSync(f).size} bytes | ${sha256(f)}`);
  log('BUILD_OK');
} catch (err) {
  log('BUILD_FAILED: ' + (err && err.stack || err));
  process.exitCode = 1;
} finally {
  fs.writeFileSync(path.join(ROOT, 'tools', 'build.log'), logLines.join('\n') + '\n', 'utf8');
  fs.rmSync(BUILD, { recursive: true, force: true });
  fs.rmSync(IEX_TEMP, { recursive: true, force: true });
}
