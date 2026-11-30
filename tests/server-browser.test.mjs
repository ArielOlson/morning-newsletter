import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {browserConfiguration, acquireBrowserLock, manualBrowserArguments} from '../scripts/server-browser.mjs';

test('browser MCP attaches only on loopback and does not record automatic snapshots', () => {
  const config = browserConfiguration('/private-browser');
  assert.equal(new URL(config.browser.cdpEndpoint).hostname, '127.0.0.1');
  assert.equal(config.saveSession, false);
  assert.equal(config.webmcp, false);
  assert.deepEqual(config.snapshot, {mode: 'none'});
  assert.deepEqual(config.capabilities, ['core']);
  assert.equal(config.outputDir, '/private-browser/output');
});

test('manual sign-in uses normal Chrome without automation or weakened protections', () => {
  const args = manualBrowserArguments('/private-browser/profile');
  assert.deepEqual(args, ['--user-data-dir=/private-browser/profile', '--window-size=1440,1000', 'about:blank']);
  assert.ok(args.every(arg => !/remote-debugging|enable-automation|no-sandbox|disable|user-agent|stealth/.test(arg)));
});

test('kernel browser lock excludes a second owner and recovers after a killed owner', {skip: process.platform !== 'linux', timeout: 5000}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'morning-browser-lock-'));
  const moduleUrl = new URL('../scripts/server-browser.mjs', import.meta.url).href;
  const code = `const {acquireBrowserLock}=await import(${JSON.stringify(moduleUrl)});await acquireBrowserLock(${JSON.stringify(directory)});process.stdout.write('ready\\n');process.stdin.resume();`;
  const owner = spawn(process.execPath, ['--input-type=module', '-e', code], {stdio: ['pipe', 'pipe', 'pipe']});
  let recovered;
  try {
    await Promise.race([
      once(owner.stdout, 'data').then(([chunk]) => assert.equal(chunk.toString(), 'ready\n')),
      once(owner, 'exit').then(() => { throw new Error('Fixture owner exited before acquiring its lock'); })
    ]);
    await assert.rejects(acquireBrowserLock(directory), /already owns/);
    const exited = once(owner, 'exit'); owner.kill('SIGKILL'); await exited;
    for (let retry = 0; retry < 50; retry++) {
      try { recovered = await acquireBrowserLock(directory); break; }
      catch { await new Promise(done => setTimeout(done, 20)); }
    }
    assert.ok(recovered, 'A killed owner must not leave a permanent lock');
  } finally {
    owner.kill('SIGKILL'); owner.stdin.destroy();
    if (recovered) { const exited = once(recovered, 'exit'); recovered.stdin.end(); await exited; }
    await rm(directory, {recursive: true, force: true});
  }
});
