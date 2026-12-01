import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {queueNext} from './package-queue.mjs';
import {readPreferenceReviewPolicy, preferenceReviewKey} from './preference-review.mjs';
import {hash, readJSON} from './workflow-utils.mjs';

const failure = code => Object.assign(new Error(code), {code});

const packageInstructions = 'Use the existing private Gmail queue with pnpm package:queue next, record and review and both configured Gmail connections. Respect its pacing, page tokens, pending requests and retry limits. Reconcile every candidate and active order reference to evidence. Stop when the queue is ready-to-finalize. The server owns queue creation and finalization.';

export async function runTargetedStages({root, slot, config, env, deadline, execute, review}) {
  const directory = join(root, '.cache/incremental', slot.day, slot.id);
  const loadRun = async () => {
    const run = await readJSON(join(directory, 'run.local.json'));
    if (run.day !== slot.day || run.slot !== slot.id || !(Date.parse(run.startedAt) >= Date.parse(slot.scheduledAt)) || Date.parse(run.startedAt) > Date.now()) {
      throw failure('UPDATE_CHECKPOINT_INVALID');
    }
    return run;
  };
  const loadQueue = () => readJSON(join(root, '.cache/gmail-queue.local.json'), null);
  const command = async (program, args, stage, maxMs) => {
    const timeout = Math.min(maxMs, deadline - Date.now());
    if (timeout <= 0) throw failure('RUNTIME_LIMIT');
    try { await execute(program, args, {cwd: root, env, timeout}); }
    catch (error) { if (error.code === 'PROCESS_FAILED') throw failure(stage); throw error; }
  };
  const update = (action, extra, code, maxMs) => command(config.pnpmExecutable, ['daily:update', action, '--slot', slot.id, ...extra], code, maxMs);
  const queueCommand = (...args) => command(config.pnpmExecutable, ['package:queue', ...args], 'PACKAGE_QUEUE_FAILED', 3 * 60000);
  const finishQueue = async expectedId => {
    let queue = await loadQueue();
    for (;;) {
      if (!expectedId || queue?.runId !== expectedId) throw failure('PACKAGE_QUEUE_CHANGED');
      if (queue.completedAt) return;
      if (Date.now() >= deadline) throw failure('RUNTIME_LIMIT');
      // Ignore the next-request pacing timestamp only for this readiness check.
      // Connector requests themselves still use the queue's actual clock.
      if (queueNext(queue, Number.MAX_SAFE_INTEGER).state !== 'ready-to-finalize') {
        throw failure('PACKAGE_COVERAGE_INCOMPLETE');
      }
      await queueCommand('finalize', '--continue-references');
      const next = await loadQueue();
      if (next?.runId !== queue.runId) throw failure('PACKAGE_QUEUE_CHANGED');
      if (!next.completedAt) {
        if (next.references.length <= queue.references.length) throw failure('PACKAGE_COVERAGE_INCOMPLETE');
        await review({phase: 'packages', prompt: packageInstructions});
      }
      queue = await loadQueue();
    }
  };

  let run = await loadRun();
  const hasCurrentQueue = queue => queue?.day === slot.day && Date.parse(queue.startedAt) >= Date.parse(run.startedAt);
  if (['started', 'preparing'].includes(run.state)) {
    let queue = await loadQueue();
    if (queue && !hasCurrentQueue(queue) && !queue.completedAt) {
      // Do not replace unfinished evidence or reuse an old scan as today's check.
      if (queue.day !== slot.day) throw failure('PRIOR_PACKAGE_SCAN_INCOMPLETE');
      await review({phase: 'packages', prompt: packageInstructions});
      await finishQueue(queue.runId);
    }
    if (!hasCurrentQueue(queue)) await queueCommand('new-scan');
    queue = await loadQueue();
    if (!hasCurrentQueue(queue)) throw failure('PACKAGE_COVERAGE_INCOMPLETE');
    const policy = await readPreferenceReviewPolicy(root);
    const reviewKey = preferenceReviewKey(policy);
    const preferenceTask = policy.mode === 'saved-preferences'
      ? 'Consult the saved evidence-backed profile. Preserve its historical dates and gaps. Skip live chat discovery and message review.'
      : 'Complete the authorized current live preference coverage and retain the private evidence.';
    const scopedReview = key => 'pnpm daily:update reviewed ' + key + ' --slot ' + slot.id;
    await review({phase: 'sources', prompt: [
      'Perform only the source work for this targeted update. The server has checked the published edition and current durable choices.',
      queue.completedAt ? 'This slot already has a finalized Gmail queue; preserve it.' : packageInstructions,
      'Read every configured calendar for the full configured look-ahead window, paginate and retain actual check times. Use the existing private snapshot format.',
      'Research and verify the three current multi-source finance stories, update the private finance input with real source times, and record ' + scopedReview('financeReview') + '.',
      preferenceTask + ' Record ' + scopedReview(reviewKey) + ' after completing that review.',
      'Keep all morning recommendations and the header. The server runs preparation, publication and verification. Return ready after the actual source work.'
    ].join(' ')});
    await finishQueue(queue.runId);
    await update('prepare', ['--sections', 'calendar,deliveries,weather,reminders,finance'], 'UPDATE_PREPARE_FAILED', 45 * 60000);
    run = await loadRun();
  }

  if (run.state === 'no-op') return 'unchanged';
  if (run.state === 'complete') return 'published';
  if (!['prepared', 'published'].includes(run.state)) throw failure('UPDATE_CHECKPOINT_INVALID');
  const publication = await readJSON(join(root, '.cache/publish-state.json'));
  const alreadyPushed = publication.kind === 'incremental' && publication.edition === run.day && publication.baselineCommit === run.baselineCommit;
  if (run.state === 'prepared' && !alreadyPushed) {
    await command(process.execPath, ['scripts/inspect-edition.mjs'], 'VISUAL_RENDER_FAILED', 5 * 60000);
    const render = await readJSON(join(root, 'test-results/edition-inspection/render.local.json'));
    if (render.day !== run.day || render.briefHash !== run.candidateHash || render.buildHash !== run.buildInput || render.browserSandbox !== true) throw failure('VISUAL_RENDER_FAILED');
    await review({phase: 'visual', prompt: 'Use the image-viewing tool to actually inspect phone.png, desktop.png, phone-photo.png and desktop-photo.png in test-results/edition-inspection. Verify the complete header photograph, phone and desktop layout, and alt text in the prepared edition. Return ready only after inspecting all four images and accepting the result. The server records this review and releases the verified build.'});
    if (hash(await readFile(join(root, 'public/data/brief.json'))) !== render.briefHash) throw failure('REVIEWED_BUILD_CHANGED');
    await command(config.pnpmExecutable, ['daily:update', 'reviewed', 'headerPhoneAndDesktop', '--slot', slot.id], 'VISUAL_REVIEW_FAILED', 3 * 60000);
  }
  // Release validates the built candidate, rereads private choices and compares
  // the remote SHA. On a prior push it only finishes exact-commit verification.
  await update('release', [], 'UPDATE_RELEASE_FAILED', 45 * 60000);
  if ((await loadRun()).state !== 'complete') throw failure('UPDATE_RELEASE_FAILED');
  return 'published';
}
