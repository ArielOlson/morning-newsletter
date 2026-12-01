import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runTargetedStages} from '../scripts/server-targeted.mjs';
import {createPackageQueue, claimRequest, recordResult, extendReferenceCoverage, finalizeQueue} from '../scripts/package-queue.mjs';
import {atomicJSON, hash, readJSON} from '../scripts/workflow-utils.mjs';

const accounts = ['one', 'two'];
const timestamp = ms => new Date(ms).toISOString();
const queuePath = '.cache/gmail-queue.local.json';

function finishSearches(queue) {
  // Connector responses are synthetic. The real queue still checks every request ID and search page.
  let next;
  while ((next = claimRequest(queue, Date.now())).state === 'ready') {
    assert.equal(next.request.type, 'search');
    recordResult(queue, {requestId: next.request.id, messageIds: []});
  }
  assert.equal(next.state, 'ready-to-finalize');
}

async function fixture(t, {state = 'started', changed = true, lateReference = false, saved = true} = {}) {
  const root = await mkdtemp(join(tmpdir(), 'targeted-stages-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const now = Date.now(), day = '2026-11-30';
  const slot = {id: 'noon', day, scheduledAt: timestamp(now - 60000)};
  const runPath = `.cache/incremental/${day}/noon/run.local.json`;
  const read = path => readJSON(join(root, path));
  const write = (path, value) => atomicJSON(join(root, path), value);
  const brief = {day, fixture: true};
  await write('public/data/brief.json', brief);
  const run = {day, slot: slot.id, startedAt: timestamp(now - 1000), state, baselineCommit: 'b'.repeat(40), candidateHash: hash(JSON.stringify(brief, null, 2) + '\n'), buildInput: 'fixture-build'};
  await write(runPath, run);
  await write('.cache/publish-state.json', {kind: 'edition', edition: day, commit: run.baselineCommit});
  if (saved) await write('config/preference-review.local.json', {version: 1, mode: 'saved-preferences', authorizedAt: timestamp(now - 60000)});

  const newQueue = (start = Date.now()) => {
    const queue = createPackageQueue(accounts, {shipments: []}, day, start);
    queue.interval = 0;
    return queue;
  };
  const calls = [], prompts = {}, timeouts = [];
  const env = {FIXTURE: 'true'};
  const execute = async (program, args, options) => {
    assert.equal(options.cwd, root);
    assert.equal(options.env, env);
    assert.ok(Number.isFinite(options.timeout) && options.timeout > 0);
    timeouts.push(options.timeout);
    if (program === process.execPath) {
      assert.deepEqual(args, ['scripts/inspect-edition.mjs']);
      calls.push('inspect');
      await write('test-results/edition-inspection/render.local.json', {day, briefHash: run.candidateHash, buildHash: run.buildInput, browserSandbox: true});
      return;
    }
    assert.equal(program, '/fixture/pnpm');
    const [command, action] = args;
    calls.push(action);
    if (command === 'package:queue' && action === 'new-scan') {
      await write(queuePath, newQueue());
    } else if (command === 'package:queue' && action === 'finalize') {
      assert.deepEqual(args.slice(2), ['--continue-references']);
      const queue = await read(queuePath);
      if (!lateReference || !extendReferenceCoverage(queue, [{orderNumber: 'fixture-order'}])) {
        queue.completedAt = finalizeQueue(queue, accounts).checkedAt;
      }
      await write(queuePath, queue);
    } else if (command === 'daily:update' && action === 'prepare') {
      assert.deepEqual(args.slice(2), ['--slot', slot.id, '--sections', 'calendar,deliveries,weather,reminders,finance']);
      assert.ok((await read(queuePath)).completedAt);
      await write(runPath, {...run, state: changed ? 'prepared' : 'no-op'});
    } else if (command === 'daily:update' && action === 'reviewed') {
      assert.deepEqual(args.slice(2), ['headerPhoneAndDesktop', '--slot', slot.id]);
    } else if (command === 'daily:update' && action === 'release') {
      assert.deepEqual(args.slice(2), ['--slot', slot.id]);
      await write(runPath, {...run, state: 'complete'});
    } else {
      assert.fail('Unexpected targeted update command');
    }
  };
  const review = async ({phase, prompt}) => {
    calls.push(phase);
    prompts[phase] = prompt;
    if (phase !== 'visual') {
      const queue = await read(queuePath);
      if (!queue.completedAt) {
        finishSearches(queue);
        await write(queuePath, queue);
      }
    }
  };
  const options = {root, slot, config: {pnpmExecutable: '/fixture/pnpm'}, env, deadline: now + 90 * 60000, execute, review};
  return {options, newQueue, run, calls, prompts, read, write, timeouts};
}

test('changed update reads both accounts for newly active references, renders and reviews before release', async t => {
  const f = await fixture(t, {lateReference: true});
  assert.equal(await runTargetedStages(f.options), 'published');
  assert.deepEqual(f.calls, ['new-scan', 'sources', 'finalize', 'packages', 'finalize', 'prepare', 'inspect', 'visual', 'reviewed', 'release']);
  const queue = await f.read(queuePath);
  assert.deepEqual(queue.accounts.map(account => account.searches.filter(s => s.complete).length), [2, 2]);
  assert.deepEqual(queue.references, ['fixture-order']);
  assert.match(f.prompts.sources, /every configured calendar/i);
  assert.match(f.prompts.sources, /financeReview --slot noon/);
  assert.match(f.prompts.sources, /preferencesReview --slot noon/);
  assert.doesNotMatch(f.prompts.sources, /reviewed chatReview/);
  for (const view of ['phone.png', 'desktop.png', 'phone-photo.png', 'desktop-photo.png']) assert.ok(f.prompts.visual.includes(view));
});

test('same-day unfinished evidence finishes before replacement, and an unchanged update skips build and release', async t => {
  const f = await fixture(t, {changed: false, saved: false});
  const old = f.newQueue(Date.parse(f.run.startedAt) - 60000);
  await f.write(queuePath, old);
  assert.equal(await runTargetedStages(f.options), 'unchanged');
  assert.deepEqual(f.calls, ['packages', 'finalize', 'new-scan', 'sources', 'finalize', 'prepare']);
  assert.notEqual((await f.read(queuePath)).runId, old.runId);
  assert.match(f.prompts.sources, /reviewed chatReview --slot noon/);
});

test('an older completed queue is replaced; an older unfinished day is preserved', async t => {
  const f = await fixture(t, {changed: false});
  const old = f.newQueue(Date.parse(f.run.startedAt) - 86400000);
  old.day = '2026-11-29';
  await f.write(queuePath, old);
  await assert.rejects(runTargetedStages(f.options), {code: 'PRIOR_PACKAGE_SCAN_INCOMPLETE'});
  assert.deepEqual(f.calls, []);
  finishSearches(old);
  old.completedAt = finalizeQueue(old, accounts).checkedAt;
  await f.write(queuePath, old);
  assert.equal(await runTargetedStages(f.options), 'unchanged');
  assert.deepEqual(f.calls, ['new-scan', 'sources', 'finalize', 'prepare']);
});

test('pending package coverage blocks preparation even after a successful source-agent return', async t => {
  const f = await fixture(t);
  await assert.rejects(runTargetedStages({...f.options, review: async ({phase}) => f.calls.push(phase)}), {code: 'PACKAGE_COVERAGE_INCOMPLETE'});
  assert.deepEqual(f.calls, ['new-scan', 'sources']);
});

test('a different queue at the end of source review cannot stand in for this scan', async t => {
  const f = await fixture(t);
  const review = async args => {
    await f.options.review(args);
    const queue = f.newQueue();
    finishSearches(queue);
    queue.completedAt = finalizeQueue(queue, accounts).checkedAt;
    await f.write(queuePath, queue);
  };
  await assert.rejects(runTargetedStages({...f.options, review}), {code: 'PACKAGE_QUEUE_CHANGED'});
  assert.deepEqual(f.calls, ['new-scan', 'sources']);
});

test('an incomplete visual inspection stops release', async t => {
  const f = await fixture(t, {state: 'prepared'});
  const review = async args => {
    assert.equal(args.phase, 'visual');
    throw Object.assign(new Error('Fixture inspection failed'), {code: 'VISUAL_REVIEW_FAILED'});
  };
  await assert.rejects(runTargetedStages({...f.options, review}), {code: 'VISUAL_REVIEW_FAILED'});
  assert.deepEqual(f.calls, ['inspect']);
});

for (const state of ['prepared', 'published']) test('release-only recovery for already pushed candidate in ' + state, async t => {
  const f = await fixture(t, {state});
  await f.write('.cache/publish-state.json', {kind: 'incremental', edition: f.run.day, baselineCommit: f.run.baselineCommit, commit: 'c'.repeat(40)});
  assert.equal(await runTargetedStages(f.options), 'published');
  assert.deepEqual(f.calls, ['release']);
});

test('commands use the remaining job deadline, with no work launched after expiry', async t => {
  const f = await fixture(t, {state: 'published'});
  await assert.rejects(runTargetedStages({...f.options, deadline: Date.now() - 1}), {code: 'RUNTIME_LIMIT'});
  assert.deepEqual(f.calls, []);
  assert.equal(await runTargetedStages({...f.options, deadline: Date.now() + 30000}), 'published');
  assert.equal(f.timeouts.length, 1);
  assert.ok(f.timeouts[0] <= 30000);
});
