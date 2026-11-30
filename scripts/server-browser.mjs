import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdir, chmod, readFile, writeFile, stat, symlink, realpath, unlink, mkdtemp, rm} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';

// A server-owned profile only. This helper never imports laptop cookies,
// credentials or chat exports, and never marks a Lifestyle review complete.
export const BROWSER_VERSION = '0.0.86';
export const BROWSER_DISPLAY = ':95';
export const BROWSER_CDP_PORT = 9225;
export const BROWSER_VNC_PORT = 5925;
export const BROWSER_VIEW_PORT = 6085;
export const BROWSER_EXECUTABLE = '/opt/google/chrome/chrome';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const base = resolve(root, '.cache/server/browser');
const runtime = resolve(base, 'runtime');
const authority = resolve(base, 'Xauthority');
const passwordFile = resolve(base, 'viewer.passwd');
const mcpConfig = resolve(base, 'mcp.local.json');
const env = {...process.env, DISPLAY: BROWSER_DISPLAY, XAUTHORITY: authority};

export function browserConfiguration(directory) {
  return {
    browser: {browserName: 'chromium', cdpEndpoint: `http://127.0.0.1:${BROWSER_CDP_PORT}`},
    capabilities: ['core'], saveSession: false, webmcp: false, snapshot: {mode: 'none'},
    outputDir: resolve(directory, 'output'), outputMaxSize: 1048576,
    console: {level: 'error'},
    timeouts: {action: 15000, navigation: 60000}
  };
}
async function init() {
  assert.equal(process.platform, 'linux', 'This helper is only for the Linux home server');
  for (const directory of [base, runtime, resolve(base, 'profile'), resolve(base, 'output')]) {
    await mkdir(directory, {recursive: true, mode: 0o700}); await chmod(directory, 0o700);
  }
  await writeFile(mcpConfig, JSON.stringify(browserConfiguration(base), null, 2) + '\n', {mode: 0o600});
  await chmod(mcpConfig, 0o600);
}
async function pinnedRuntime() {
  const require = createRequire(resolve(runtime, 'package.json'));
  const pkg = JSON.parse(await readFile(require.resolve('@playwright/mcp/package.json'), 'utf8'));
  assert.equal(pkg.version, BROWSER_VERSION, 'Install the documented pinned MCP version');
  return {require, cli: resolve(dirname(require.resolve('@playwright/mcp/package.json')), 'cli.js')};
}
export async function browserLaunchOptions(environment) {
  const executable = await stat(BROWSER_EXECUTABLE);
  assert.equal(executable.uid, 0, 'Use the root-owned official Chrome installation');
  assert.equal(executable.mode & 0o022, 0, 'Chrome must not be writable by other users');
  return {
    executablePath: BROWSER_EXECUTABLE, headless: false, chromiumSandbox: true,
    acceptDownloads: false, viewport: {width: 1400, height: 900}, env: environment,
    args: [`--remote-debugging-port=${BROWSER_CDP_PORT}`, '--remote-debugging-address=127.0.0.1']
  };
}
export function manualBrowserArguments(profile) {
  // Normal official Chrome: no automation library, debugger, stealth, user-agent
  // override or disabled browser protection. The user performs sign-in directly.
  return [`--user-data-dir=${resolve(profile)}`, '--window-size=1440,1000', 'about:blank'];
}
function child(command, args, options = {}) {
  const process = spawn(command, args, {env, stdio: ['ignore', 'ignore', 'ignore'], ...options});
  process.on('error', () => {});
  return process;
}
async function execute(command, args, input) {
  const process = child(command, args, {stdio: ['pipe', 'ignore', 'ignore']});
  process.stdin.end(input);
  await new Promise((yes, no) => {
    process.once('error', no);
    process.once('exit', code => code === 0 ? yes() : no(new Error(`${command} failed`)));
  });
}
async function delay(ms) { await new Promise(done => setTimeout(done, ms)); }
export async function acquireBrowserLock(directory = base) {
  // The kernel releases this lock after a crash or reboot. Its child holds it
  // only while our stdin pipe remains open; no stale PID lock can strand a run.
  const lock = child('flock', ['--nonblock', '--conflict-exit-code', '73', resolve(directory, 'owner.lock'), process.execPath, '-e', "process.stdout.write('locked\\n'); process.stdin.resume();"], {stdio: ['pipe', 'pipe', 'ignore']});
  await new Promise((yes, no) => {
    let output = '';
    const timer = setTimeout(() => { lock.kill('SIGTERM'); no(new Error('Browser lock timed out')); }, 10000);
    lock.once('error', error => { clearTimeout(timer); no(error); });
    lock.once('exit', () => { clearTimeout(timer); no(new Error('A server browser already owns the profile, or flock failed')); });
    lock.stdout.on('data', bytes => { output += bytes; if (output === 'locked\n') { clearTimeout(timer); yes(); } });
  });
  return lock;
}
async function waitFor(check, processes = []) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (processes.some(p => p.exitCode !== null || p.signalCode !== null)) throw new Error('Browser prerequisite exited');
    try { if (await check()) return; } catch {}
    await delay(100);
  }
  throw new Error('Browser prerequisite did not become ready');
}
async function serve(manual = false) {
  await init();
  const lock = await acquireBrowserLock();
  let display, context, manualBrowser;
  let closing = false;
  const close = async () => {
    if (closing) return; closing = true;
    await context?.close().catch(() => {}); manualBrowser?.kill('SIGTERM'); display?.kill('SIGTERM');
    lock.stdin.end();
  };
  try {
    await writeFile(authority, '', {mode: 0o600}); await chmod(authority, 0o600);
    await execute('xauth', ['-f', authority], `add ${BROWSER_DISPLAY} MIT-MAGIC-COOKIE-1 ${randomBytes(16).toString('hex')}\n`);
    display = child('Xvfb', [BROWSER_DISPLAY, '-screen', '0', '1440x1000x24', '-nolisten', 'tcp', '-auth', authority]);
    await waitFor(async () => Boolean(await stat(`/tmp/.X11-unix/X${BROWSER_DISPLAY.slice(1)}`)), [display]);
    const launchOptions = await browserLaunchOptions(env);
    if (manual) {
      const automationRunning = await fetch(`http://127.0.0.1:${BROWSER_CDP_PORT}/json/version`, {signal: AbortSignal.timeout(1000)}).then(() => true, () => false);
      assert.equal(automationRunning, false, 'Stop the automated browser before manual sign-in');
      manualBrowser = child(BROWSER_EXECUTABLE, manualBrowserArguments(resolve(base, 'profile')));
      const startedAt = Date.now();
      await waitFor(async () => Date.now() - startedAt >= 1000, [display, manualBrowser]);
      process.stdout.write('Normal Chrome ready for user-controlled sign-in; automation is disconnected.\n');
    } else {
      const {require} = await pinnedRuntime();
      const {chromium} = require('playwright');
      context = await chromium.launchPersistentContext(resolve(base, 'profile'), launchOptions);
      await waitFor(async () => (await fetch(`http://127.0.0.1:${BROWSER_CDP_PORT}/json/version`, {signal: AbortSignal.timeout(1000)})).ok);
      process.stdout.write('Server browser ready; no chat review has been performed.\n');
    }
    let requestedStop = false;
    await new Promise(done => {
      const stop = () => { requestedStop = true; done(); };
      process.once('SIGTERM', stop); process.once('SIGINT', stop);
      display.once('exit', done); context?.once('close', done); manualBrowser?.once('exit', done); lock.once('exit', done);
    });
    if (!requestedStop) throw new Error('Browser or display stopped unexpectedly');
  } finally { await close(); }
}
async function viewer(automatic = false) {
  await init();
  const authFile = automatic ? resolve(base, 'viewer-auto.passwd') : passwordFile;
  const webRoot = automatic ? resolve(base, 'viewer-web') : '/usr/share/novnc';
  if (automatic) {
    const secret = randomBytes(6).toString('base64');
    await execute('x11vnc', ['-storepasswd', authFile], `${secret}\n${secret}\ny\n`);
    await chmod(authFile, 0o600);
    await mkdir(webRoot, {recursive: true, mode: 0o700}); await chmod(webRoot, 0o700);
    const resources = resolve(webRoot, 'novnc');
    try { await symlink('/usr/share/novnc', resources); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    assert.equal(await realpath(resources), '/usr/share/novnc');
    // This temporary password travels only inside the authenticated SSH tunnel.
    // It is not a ChatGPT credential and never enters logs or process arguments.
    await writeFile(resolve(webRoot, 'index.html'), `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Morning Edit server browser</title><style>html,body,#screen{margin:0;width:100%;height:100%;overflow:hidden;background:#202124}</style><div id="screen"></div><script type="module">import RFB from '/novnc/core/rfb.js';const connection=new RFB(document.querySelector('#screen'), 'ws://'+location.host+'/websockify', {credentials:{password:${JSON.stringify(secret)}}});connection.scaleViewport=true;connection.resizeSession=false;</script>`, {mode: 0o600});
  }
  const password = await stat(authFile);
  assert.equal(password.mode & 0o077, 0, 'Viewer password file must be private');
  const processes = [
    child('x11vnc', ['-display', BROWSER_DISPLAY, '-auth', authority, '-localhost', '-listen', '127.0.0.1', '-rfbport', String(BROWSER_VNC_PORT), '-rfbauth', authFile, '-forever', '-shared', '-noxdamage']),
    child('websockify', [`--web=${webRoot}`, `127.0.0.1:${BROWSER_VIEW_PORT}`, `127.0.0.1:${BROWSER_VNC_PORT}`])
  ];
  try {
    await waitFor(async () => (await fetch(`http://127.0.0.1:${BROWSER_VIEW_PORT}/${automatic ? '' : 'vnc.html'}`, {signal: AbortSignal.timeout(1000)})).ok, processes);
    process.stdout.write(`Viewer ready on loopback port ${BROWSER_VIEW_PORT}; use an authenticated SSH tunnel.\n`);
    await new Promise(done => {
      process.once('SIGTERM', done); process.once('SIGINT', done);
      for (const p of processes) { p.once('exit', done); p.once('error', done); }
    });
  } finally {
    for (const p of processes) p.kill('SIGTERM');
    if (automatic) { await unlink(resolve(webRoot, 'index.html')).catch(() => {}); await unlink(authFile).catch(() => {}); }
  }
}
async function main() {
  const command = process.argv[2];
  if (command === 'serve') return serve();
  if (command === 'manual-login') return serve(true);
  if (command === 'viewer') return viewer();
  if (command === 'viewer-auto') return viewer(true);
  if (command === 'init') { await init(); process.stdout.write('Private server browser directories initialized.\n'); return; }
  if (command === 'viewer-password') {
    await init();
    assert.ok(process.stdin.isTTY, 'Set the viewer password interactively; never pass it as an argument');
    const p = child('x11vnc', ['-storepasswd', passwordFile], {stdio: 'inherit'});
    await new Promise((yes, no) => { p.once('error', no); p.once('exit', code => code === 0 ? yes() : no(new Error('Password setup failed'))); });
    await chmod(passwordFile, 0o600); return;
  }
  if (command === 'mcp') {
    await init(); const {cli} = await pinnedRuntime();
    // MCP can write automatic console diagnostics even with recording disabled.
    // Keep each invocation's output in the private volatile user runtime, and
    // discard it when the MCP process ends. A reboot also clears this directory.
    const runtimeDirectory = `/run/user/${process.getuid()}`;
    const runtimeInfo = await stat(runtimeDirectory);
    assert.equal(runtimeInfo.uid, process.getuid());
    assert.equal(runtimeInfo.mode & 0o077, 0, 'The user runtime directory must be private');
    const sessionDirectory = await mkdtemp(resolve(runtimeDirectory, 'morning-edit-browser-'));
    await chmod(sessionDirectory, 0o700);
    const sessionConfig = resolve(sessionDirectory, 'mcp.json');
    await mkdir(resolve(sessionDirectory, 'output'), {mode: 0o700});
    await writeFile(sessionConfig, JSON.stringify(browserConfiguration(sessionDirectory)), {mode: 0o600});
    try {
      const p = child(process.execPath, [cli, '--config', sessionConfig], {stdio: 'inherit'});
      process.once('SIGTERM', () => p.kill('SIGTERM')); process.once('SIGINT', () => p.kill('SIGINT'));
      await new Promise((yes, no) => { p.once('error', no); p.once('exit', code => code === 0 ? yes() : no(new Error('Browser MCP exited'))); });
    } finally { await rm(sessionDirectory, {recursive: true, force: true}); }
    return;
  }
  throw new Error('Use init, serve, manual-login, mcp, viewer-password, viewer or viewer-auto');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.umask(0o077);
  main().catch(error => { process.stderr.write(`Server browser failed: ${error.message}\n`); process.exitCode = 1; });
}
