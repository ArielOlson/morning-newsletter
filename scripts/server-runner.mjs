import assert from 'node:assert/strict';
import {calendarIdentity} from './calendar-identity.mjs';
import {readPreferenceReviewPolicy, preferenceReviewFingerprint, preferenceReviewKey, savedPreferenceProfileFingerprint} from './preference-review.mjs';
import {createHash, randomBytes} from 'node:crypto';
import {readFile, writeFile, mkdir, open, unlink, rename, readdir, chmod, stat, realpath, readlink} from 'node:fs/promises';
import {resolve, dirname, isAbsolute} from 'node:path';
import {hostname, platform, arch, userInfo} from 'node:os';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {DateTime} from 'luxon';
import {UPDATE_SECTIONS} from './incremental-update.mjs';
import {classifyGitHubReadError} from './github-read.mjs';
import {runTargetedStages} from './server-targeted.mjs';
import {assertServerSourceFreshness} from './server-freshness.mjs';
import {fingerprintPaths} from './daily-stages.mjs';
import {SERVER_ZONE, slotsForDay, currentSlot, nextSlot, isVerificationPhase, shouldLaunch, schedulerProfiles} from './server-schedule.mjs';

export const SERVER_TOKEN_ENV = 'MORNING_SERVER_RUN_TOKEN';
export const SERVER_LOCK = '.cache/server-run.lock';
const schemaPath = '.cache/server/result-schema.local.json';
const configPath = 'config/server.local.json';
const readinessPath = '.cache/server/readiness.local.json';
const controlPaths = ['scripts','src','tests','docs','AGENTS.md','README.md','DESIGN.md','package.json','pnpm-lock.yaml','index.html','vite.config.js'];
const controlsFingerprint = async root => {
  const policy = await readPreferenceReviewPolicy(root);
  const scope = requirementsIdentity(await json(resolve(root,'config/connections.local.json')), await json(resolve(root,'config/calendar.local.json')), policy);
  // Bind credentials and immutable source scope without logging their values.
  // Dynamic Lifestyle inventory/review receipts and researched facts stay mutable.
  return sha([await readFile(resolve(root,configPath)),await readFile(resolve(root,readinessPath)),sha(await readFile(resolve(root,'config/security.local.json'))),scope.fingerprint,await fingerprintPaths([...controlPaths,'config/publishing.json','config/preferences.json'].map(path=>resolve(root,path)))]);
};
const sha = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
const safeCode = value => /^[A-Z][A-Z0-9_]{0,63}$/.test(value || '') ? value : 'RUN_FAILED';
const failure = code => Object.assign(new Error(code), {code});
async function json(path, fallback) { try { return JSON.parse(await readFile(path, 'utf8')); } catch (e) { if (e.code === 'ENOENT' && arguments.length > 1) return fallback; throw e; } }
async function exists(path) { try { await stat(path); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; } }
async function privateJSON(path, value) {
  await mkdir(dirname(path), {recursive: true, mode: 0o700});
  const temporary = path + '.' + randomBytes(8).toString('hex') + '.tmp';
  await writeFile(temporary, JSON.stringify(value, null, 2) + '\n', {mode: 0o600, flag: 'wx'});
  await rename(temporary, path); await chmod(path, 0o600);
}
export function hostIdentity() { return sha([hostname(), platform(), arch(), userInfo().username]); }
async function processTicks(pid) {
  try { const text = await readFile(`/proc/${pid}/stat`, 'utf8'); return text.slice(text.lastIndexOf(')') + 2).split(' ')[19]; } catch { return null; }
}
export async function serverProcessIdentity() {
  let bootId = null, pidNamespace = null; try { bootId = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim(); } catch {}
  try { pidNamespace = await readlink('/proc/self/ns/pid'); } catch {}
  return {pid: process.pid, hostId: hostIdentity(), bootId, pidNamespace, processStartTicks: await processTicks(process.pid), startedAt: new Date().toISOString()};
}
export async function lockOwnerState(owner) {
  if (!owner || owner.hostId !== hostIdentity() || !Number.isSafeInteger(owner.pid) || owner.pid <= 0) return 'unverifiable';
  const identity = await serverProcessIdentity();
  if (owner.bootId && identity.bootId && owner.bootId !== identity.bootId) return 'dead';
  if (identity.pidNamespace && owner.pidNamespace !== identity.pidNamespace) return 'unverifiable';
  try { process.kill(owner.pid, 0); } catch (error) { return error.code === 'ESRCH' ? 'dead' : 'unverifiable'; }
  const ticks = await processTicks(owner.pid);
  if (owner.processStartTicks && ticks && owner.processStartTicks !== ticks) return 'dead';
  return 'active';
}
export async function quarantineDeadLock(root, name) {
  const path = resolve(root, name), recovery = resolve(root, '.cache/server-lock-recovery.lock');
  let owner; try { owner = await json(path, null); } catch { return 'unverifiable'; }
  if (!owner) return 'missing';
  if (await lockOwnerState(owner) !== 'dead') return lockOwnerState(owner);
  let handle;
  try {
    handle = await open(recovery, 'wx', 0o600); await handle.writeFile(JSON.stringify(await serverProcessIdentity()));
    const latest = await json(path, null); if (!latest) return 'missing';
    if (await lockOwnerState(latest) !== 'dead') return lockOwnerState(latest);
    const directory = resolve(root, '.cache/server/quarantined-locks'); await mkdir(directory, {recursive:true, mode:0o700});
    await rename(path, resolve(directory, `${Date.now()}-${randomBytes(6).toString('hex')}.local.json`));
    await appendLog(root, {event:'dead-lock-quarantined'}); return 'recovered';
  } catch (error) { if (error.code === 'EEXIST') return 'unverifiable'; throw error; }
  finally { if (handle) { await handle.close(); await unlink(recovery); } }
}

export function requirementsIdentity(connections, calendar, policy = {version:1,mode:'live'}) {
  assert.ok(Array.isArray(connections.gmail) && connections.gmail.length >= 2, 'Configure both Gmail accounts');
  assert.ok(Array.isArray(connections.googleCalendars) && connections.googleCalendars.length >= 1, 'Configure every calendar');
  const accountKeys = [...new Set(connections.gmail.map(x => { assert.ok(x.account && x.linkId); return sha([x.account, x.linkId]); }))].sort();
  const calendarKeys = [...new Set(connections.googleCalendars.map(x => {
    assert.ok(x.calendarId && x.linkId && Number.isInteger(x.inputIndex) && calendar.urls?.[x.inputIndex]);
    return sha(calendarIdentity(x));
  }))].sort();
  assert.ok(accountKeys.length >= 2 && new Set(connections.gmail.map(x => x.account.trim().toLowerCase())).size >= 2, 'Two distinct Gmail accounts are required');
  const policyFingerprint = preferenceReviewFingerprint(policy), project = connections.preferenceChatProject;
  if(policy.mode==='live')assert.ok(project?.projectId && project.includeArchived === true && project.discoverEveryRun === true && project.required === true, 'Require complete Lifestyle discovery');
  assert.ok(Number.isInteger(calendar.lookAheadDays) && calendar.lookAheadDays > 0);
  const fingerprint = sha({gmail: connections.gmail.map(x => [x.account, x.linkId]).sort(), calendars: connections.googleCalendars.map(x => [x.calendarId, x.linkId, x.inputIndex, sha(calendar.urls[x.inputIndex])]).sort(), lookAheadDays: calendar.lookAheadDays, preferenceReview:policyFingerprint, ...(policy.mode==='live'?{projectId:project.projectId}:{})});
  return {fingerprint, accountKeys, calendarKeys, preferenceMode:policy.mode, policyFingerprint, projectKey:policy.mode==='live'?sha(project.projectId):null};
}
export function validateServerConfig(config) {
  assert.equal(config?.version, 1, 'Unsupported server configuration');
  assert.equal(config.timezone, SERVER_ZONE, 'Schedule must use New York calendar time');
  for (const key of ['codexExecutable', 'pnpmExecutable']) assert.ok(isAbsolute(config[key] || '') && !/[\r\n\0]/.test(config[key]), 'Use absolute runtime executable paths');
  assert.match(config.morningModel || '', /^[a-zA-Z0-9._:-]+$/);
  assert.equal(config.updateModel, 'gpt-6-luna', 'Updates use the approved smaller model');
  assert.equal(config.updateReasoning, 'high');
  assert.ok(['low', 'medium', 'high', 'xhigh'].includes(config.morningReasoning));
  assert.ok(typeof config.enabled === 'boolean');
  assert.ok(config.lifestyleBrowserMcp === undefined || typeof config.lifestyleBrowserMcp === 'boolean');
  return config;
}
export async function assertReadiness(root, config, {now = Date.now(), hostId = hostIdentity()} = {}) {
  const proof = await json(resolve(root, readinessPath));
  assert.equal(proof?.version, 1, 'Server readiness proof is missing');
  assert.equal(proof.hostId, hostId, 'Readiness was tested on another host');
  assert.equal(proof.workspace, await realpath(root), 'Readiness belongs to another workspace');
  assert.equal(proof.activated, true, 'Server migration has not passed activation review');
  assert.ok(Number.isFinite(Date.parse(proof.checkedAt)) && Date.parse(proof.checkedAt) <= now, 'Invalid readiness check time');
  // Initial readiness does not silently expire and strand a working schedule.
  // Each run still executes fresh source checks and independently verifies publication.
  const policy = await readPreferenceReviewPolicy(root,{now});
  const required = requirementsIdentity(await json(resolve(root, 'config/connections.local.json')), await json(resolve(root, 'config/calendar.local.json')), policy);
  assert.equal(proof.requirementsFingerprint, required.fingerprint, 'Connection scope changed; verify the new bindings before activation');
  for (const key of ['runtime', 'models', 'gmail', 'calendars', policy.mode==='saved-preferences'?'preferences':'lifestyle', 'github', 'encryption', 'unattended']) {
    const check = proof.checks?.[key];
    assert.equal(check?.ok, true, `Unverified server capability: ${key}`);
    assert.ok(Number.isFinite(Date.parse(check.checkedAt)) && Date.parse(check.checkedAt) <= now);
    assert.match(check.evidence?.sha256 || '', /^[a-f0-9]{64}$/);
    const path = check.evidence.path;
    assert.ok(typeof path === 'string' && path.startsWith('.cache/server/evidence/') && !path.split('/').includes('..') && !isAbsolute(path));
    assert.equal(sha(await readFile(resolve(root, path))), check.evidence.sha256, 'Readiness evidence changed or is unavailable');
  }
  assert.deepEqual([...proof.checks.gmail.accountKeys].sort(), required.accountKeys);
  assert.deepEqual([...proof.checks.calendars.calendarKeys].sort(), required.calendarKeys);
  assert.equal(proof.checks.calendars.paginationComplete, true);
  assert.equal(proof.checks.gmail.paginationComplete, true);
  if(policy.mode==='saved-preferences'){
    const preferences=proof.checks.preferences;
    assert.equal(preferences.mode,'saved-preferences');assert.equal(preferences.liveChatReviewSkipped,true);assert.equal(preferences.authorizedAt,policy.authorizedAt);assert.equal(preferences.policyFingerprint,required.policyFingerprint);assert.equal(preferences.profileAvailable,true);
    savedPreferenceProfileFingerprint(await json(resolve(root,'config/interests.local.json')),{now});
  } else {
    const chats = proof.checks.lifestyle;
    assert.equal(chats.projectKey, required.projectKey); assert.equal(chats.activePaginationComplete, true); assert.equal(chats.archivedPaginationComplete, true); assert.equal(chats.reviewComplete, true);
    assert.ok(Number.isInteger(chats.requiredChats) && chats.requiredChats > 0 && chats.requiredChats === chats.reviewedChats);
  }
  assert.ok(proof.checks.models.testedModels.includes(config.morningModel) && proof.checks.models.testedModels.includes(config.updateModel));
  assert.equal(proof.checks.github.repository, 'ArielOlson/morning-newsletter');
  assert.equal(proof.checks.github.writeAccessVerified, true);
  assert.equal(proof.checks.encryption.currentAndAllArchivesVerified, true);
  assert.equal(proof.checks.encryption.durableStateReadVerified, true);
  assert.equal(proof.checks.unattended.personalMacRequired, false);
  assert.equal(proof.checks.unattended.interactiveInputRequired, false);
  return proof;
}
export async function assertServerPublicationLock(root, {env = process.env} = {}) {
  const lock = await json(resolve(root, SERVER_LOCK), null);
  if (!lock) { if (env[SERVER_TOKEN_ENV]) throw failure('SERVER_LOCK_MISSING'); return; }
  if (lock.version !== 1 || !lock.token || env[SERVER_TOKEN_ENV] !== lock.token) throw failure('SERVER_RUN_ALREADY_ACTIVE');
  if (lock.controlHash) assert.equal(await controlsFingerprint(root), lock.controlHash, 'Source or server controls changed during a scheduled run');
  if (lock.archiveBaseline) await assertHistoricalArchives(root, lock.archiveBaseline);
}
export async function assertServerPublicationReady(root) {
  await assertServerPublicationLock(root);
  const lock = await json(resolve(root, SERVER_LOCK), null);
  if (lock) {
    await assertServerSourceFreshness(root, lock);
    if (lock.kind === 'update') {
      const slot = slotsForDay(lock.day).find(slot => slot.key === lock.runId);
      assert.ok(slot?.kind === 'update' && slot.scheduledAt === lock.scheduledAt);
      await requireTargetedCoverage(root, slot);
    }
  }
}
export async function acquireServerLock(root, owner) {
  const path = resolve(root, SERVER_LOCK); await mkdir(dirname(path), {recursive: true, mode: 0o700});
  let handle;
  try { handle = await open(path, 'wx', 0o600); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const state = await quarantineDeadLock(root, SERVER_LOCK);
    if (['recovered','missing'].includes(state)) handle = await open(path, 'wx', 0o600);
    else if (state === 'active') throw error;
    else throw failure('LOCK_REQUIRES_REVIEW');
  }
  try { await handle.writeFile(JSON.stringify(owner)); } catch (e) { await handle.close(); await unlink(path); throw e; }
  return async () => { await handle.close(); const current = await json(path, null); if (current?.token === owner.token) await unlink(path); };
}
export const RESULT_REASON_CODES = ['READY', 'NO_CHANGES', 'SOURCE_UNAVAILABLE', 'AUTH_REQUIRED', 'CHAT_COVERAGE_INCOMPLETE', 'CALENDAR_COVERAGE_INCOMPLETE', 'PACKAGE_COVERAGE_INCOMPLETE', 'STATE_UNAVAILABLE', 'HISTORY_UNVERIFIED', 'PAGES_FAILED', 'VERIFY_FAILED', 'TODAYS_EDITION_MISSING', 'UNKNOWN'];
export const RESULT_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {outcome: {type: 'string', enum: ['published', 'unchanged', 'blocked']}, day: {type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$'}, slot: {type: 'string', enum: ['morning', 'noon', 'evening']}, reasonCode: {type: 'string', enum: RESULT_REASON_CODES}},
  required: ['outcome', 'day', 'slot', 'reasonCode']
};
export function validateAgentResult(result, slot) {
  assert.ok(result && Object.keys(result).sort().join(',') === 'day,outcome,reasonCode,slot');
  assert.ok(['published', 'unchanged', 'blocked'].includes(result.outcome));
  assert.equal(result.day, slot.day); assert.equal(result.slot, slot.id);
  assert.ok(RESULT_REASON_CODES.includes(result.reasonCode));
  return result;
}
export async function captureBaseline(root, day) {
  const brief = await json(resolve(root, 'public/data/brief.json'), null);
  const directory = resolve(root, 'dist/data/editions'); const archives = {};
  for (const name of await readdir(directory)) if (/^\d{4}-\d{2}-\d{2}\.enc\.json$/.test(name) && name !== day + '.enc.json') {
    assert.ok(name.slice(0, 10) < day, 'Future archive exists'); archives[name] = sha(await readFile(resolve(directory, name)));
  }
  assert.ok(Object.keys(archives).length, 'Verified historical archive baseline is required');
  return {day, brief, briefDay: brief?.day, briefHash: sha(brief), frozenHash: sha(['finds','ideas','photography','artwork','recommendationExposures'].map(key => [key, brief?.[key]])), archives, currentHash: sha(await readFile(resolve(root, 'dist/data/brief.enc.json'))), indexHash: sha(await readFile(resolve(root, 'dist/data/archive.enc.json'))), publication: await json(resolve(root, '.cache/publish-state.json'), null)};
}
export function assertUpdateIdentity(before, after) {
  assert.equal(after?.day, before?.day, 'An update cannot create a different edition day');
  for (const key of ['finds', 'ideas', 'photography', 'artwork', 'recommendationExposures']) assert.deepEqual(after[key], before[key], `Update changed ${key}; preserve today's edition`);
}
export async function assertHistoricalArchives(root, baseline) {
  const directory = resolve(root, 'dist/data/editions');
  const names = (await readdir(directory)).filter(name => /^\d{4}-\d{2}-\d{2}\.enc\.json$/.test(name));
  if (baseline.day) {
    assert.ok(names.every(name => name.slice(0,10) <= baseline.day), 'A future archive was introduced');
    assert.deepEqual(names.filter(name => name.slice(0,10) < baseline.day).sort(), Object.keys(baseline.archives).sort(), 'The historical archive set changed');
  }
  for (const [name, digest] of Object.entries(baseline.archives)) assert.equal(sha(await readFile(resolve(directory, name))), digest, 'An earlier encrypted edition changed');
}
export function serverPromptFor(slot, policy={version:1,mode:'live'}, phasePrompt) {
  if (phasePrompt) {
    const preferences = policy.mode === 'saved-preferences'
      ? 'Use the authorized saved-preferences mode. Preserve original evidence and skip live Lifestyle review.'
      : 'Require actual complete active and archived Lifestyle project discovery and new user message coverage.';
    return `Work only on the assigned review phase of the ${slot.id} update for ${slot.day} in America/New_York. Follow AGENTS.md, docs/server-production.md, docs/privacy.md and docs/daily-refresh.md. ${preferences} Preserve the exact morning cards, photo and layout and all durable choices. Use the configured account and calendar bindings, real connector evidence and original timestamps. Never edit mail, calendars, code, credentials, readiness, scheduler records or production settings. Do not delegate, change models, publish, or start another schedule. The host runs GitHub state checks, builds and release. Return only the requested structured result.
${phasePrompt}`;
  }
  const saved=policy.mode==='saved-preferences', reviewKey=preferenceReviewKey(policy);
  const preferenceInstructions=saved
    ? 'Ariel explicitly authorized using existing saved preferences for now. Read the private saved profile and current durable hearts, exclusions, completions and reminders. Do not review Lifestyle chats or use chat/browser tools for preferences; do not install a Linux app. Preserve original preference evidence timestamps and any incomplete live-review checkpoint. After actually checking the current saved profile, record preferencesReview through the normal daily CLI; this records use of saved facts, never a new chat review. Actual local newsletter phone/desktop rendering inspection remains required. After building, run node scripts/inspect-edition.mjs; actually view its private original-photo, phone and desktop screenshots before recording headerPhoneAndDesktop. Geometry/load checks alone are not editorial review.'
    : 'Fully discover active and archived Lifestyle project membership and review actual new user messages. Lifestyle browser use is strictly read-only: never send or edit messages, change settings, or move, rename, archive or delete chats. Use visible UI only, no hidden APIs or session scraping; request inline browser snapshots without a filename.';
  const common = `Run only the ${slot.id} server slot for ${slot.day} in America/New_York. Read AGENTS.md, README.md, docs/daily-refresh.md, docs/privacy.md, docs/server-production.md${saved?'':', docs/server-lifestyle-browser.md'} and config/preference-review.local.json if present. This is the home server, not Codex Cloud. ${preferenceInstructions} Read current configured account/calendar bindings. Calendar deduplication must use calendarIdentity: literal primary is account-relative and must be scanned once for each configured linkId; only explicit shared calendar IDs can be deduplicated across accounts. Keep all coverage required by the authorized preference-review policy, privacy, stable identity, seven-day cooldown, durable-state, source evidence and exact publication verification rules. Use only real current scans. Gmail calls must be globally paced; resume its private queue and preserve complete successful pages. Never send mail or edit calendars. Do not edit server configuration, readiness/evidence, schedules, code or secrets. Do not retain raw email/tool transcripts. Do not change model, delegate to a higher-cost model, or launch another scheduler. Use existing private checkpoints. Return only the structured outcome; a claim is not publication proof.`;
  if (slot.kind === 'full') return common + `\nBuild today's full edition. This slot began at ${slot.scheduledAt}; all fresh mail/calendar/preference/finance evidence must be checked since that instant. An earlier same-day commissioning edition or completed scan is not a completed 05:30 slot. Start package:queue new-scan when the existing completed scan or any successful search page predates this slot; do not replay those old pages as fresh coverage. Scan every configured calendar again. Use valid prepared research when available; otherwise complete actual research and all required scans. Use pnpm daily start, pnpm daily reviewed ${reviewKey} after the actual required preference check, pnpm daily prepare (with --prepared only if verified), actual phone/desktop review, then pnpm daily release. Run tests and build through pnpm build. Wait for the exact Pages commit and pnpm verify:live. Never fabricate missed editions. Do not treat an earlier same-day publication as unchanged: this full slot requires its own fresh scans, completed daily release and exact-commit verification. Preserve every earlier same-day exposure through the normal history rules. The requested start is 05:30 New York; the older before-05:00 target is superseded. Do not use maintenance mode.`;
  return common + `\nThe host starts the targeted update and checks GitHub access. Perform the named source or visual review only. Use pnpm daily:update reviewed ${reviewKey} --slot ${slot.id} after an actual preference review. Preserve today's recommendations, photo and layout. The host prepares and releases the update after the required reviews.`;
}
export function codexArguments(config, slot, root, resultPath, policy={version:1,mode:'live'}, schema=schemaPath) {
  const browser = config.lifestyleBrowserMcp && policy.mode!=='saved-preferences' ? ['-c', 'mcp_servers.lifestyle_browser.command=' + JSON.stringify(process.execPath), '-c', 'mcp_servers.lifestyle_browser.args=' + JSON.stringify([resolve(root, 'scripts/server-browser.mjs'), 'mcp']), '-c', 'mcp_servers.lifestyle_browser.startup_timeout_sec=30', '-c', 'mcp_servers.lifestyle_browser.tool_timeout_sec=90'] : [];
  return ['exec', '--model', slot.kind === 'full' ? config.morningModel : config.updateModel, '-c', 'model_reasoning_effort=' + JSON.stringify(slot.kind === 'full' ? config.morningReasoning : config.updateReasoning), ...browser, '--approve-for-me', '--ephemeral', '--skip-git-repo-check', '--color', 'never', '-C', root, '--output-schema', resolve(root, schema), '--output-last-message', resultPath, '-'];
}
export function transientFailure(text) { return /(?:^|\n)(?:error:|ERROR:|HTTPError:)[^\n]*(?:unexpected status (?:502|503|504)|stream disconnected|connection reset|ECONNRESET|ETIMEDOUT|Service Unavailable)/.test(text || ''); }
// Model/tool transcripts are drained, never logged. Only a small in-memory tail
// of stderr can classify a transport failure; it is never returned or persisted.
export function runProcess(program, args, {cwd, env = process.env, input = '', timeout = 60000, capture = false, killGraceMs = 5000} = {}) {
  assert.ok(Number.isSafeInteger(timeout) && timeout > 0 && timeout <= 5 * 3600000);
  assert.ok(Number.isSafeInteger(killGraceMs) && killGraceMs > 0 && killGraceMs <= 10000);
  return new Promise((resolvePromise, reject) => {
    let child, timer, killer, error, closed = false, stopping = false, stopped = false, settled = false, stdout = '', stderr = '', bytes = 0;
    const clean = () => { clearTimeout(timer); clearTimeout(killer); process.removeListener('SIGTERM', onSignal); process.removeListener('SIGINT', onSignal); };
    const finish = () => {
      if (settled || !closed || (stopping && !stopped)) return;
      settled = true; clean(); error ? reject(error) : resolvePromise(stdout);
    };
    const kill = signal => {
      if (!child?.pid) return;
      try { if (process.platform !== 'win32') process.kill(-child.pid, signal); else child.kill(signal); }
      catch (cause) { if (cause.code !== 'ESRCH') error ||= failure('PROCESS_STOP_FAILED'); }
    };
    const stop = cause => {
      error ||= cause;
      if (stopping || settled) return;
      stopping = true; clearTimeout(timer); kill('SIGTERM');
      // Keep escalation referenced even after the leader closes its streams.
      // An ignored-TERM descendant can outlive the leader and its output pipes.
      killer = setTimeout(() => { kill('SIGKILL'); stopped = true; finish(); }, killGraceMs);
    };
    const onSignal = () => stop(failure('PROCESS_INTERRUPTED'));
    try { child = spawn(program, args, {cwd, env, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe']}); }
    catch { closed = true; error = failure('PROCESS_START_FAILED'); finish(); return; }
    process.on('SIGTERM', onSignal); process.on('SIGINT', onSignal);
    timer = setTimeout(() => stop(failure('RUNTIME_LIMIT')), timeout);
    child.stdout.on('data', chunk => { if (capture) { bytes += chunk.length; if (bytes > 2_000_000) stop(failure('PROCESS_OUTPUT_LIMIT')); else stdout += chunk; } });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk.toString()).slice(-16384); });
    child.stdin.on('error', () => {}); child.stdin.end(input);
    child.once('error', () => { error ||= failure('PROCESS_START_FAILED'); if (!child.pid) { closed = true; finish(); } else stop(error); });
    child.once('close', code => {
      closed = true;
      if (code !== 0 && !error) {
        const transport = program === 'gh' ? classifyGitHubReadError({stderr}) === 'GITHUB_TRANSPORT' : transientFailure(stderr);
        stop(failure(transport ? 'TRANSIENT_TRANSPORT' : 'PROCESS_FAILED'));
      }
      finish();
    });
  });
}
async function appendLog(root, event) {
  const path = resolve(root, '.cache/server/events.local.jsonl');
  await mkdir(dirname(path), {recursive: true, mode: 0o700});
  const value = {at: new Date().toISOString(), event: event.event, ...(event.slot ? {slot: event.slot, day: event.day} : {}), ...(event.code ? {code: safeCode(event.code)} : {})};
  let text = ''; try { text = await readFile(path, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const lines = (text + JSON.stringify(value) + '\n').trim().split('\n').slice(-200);
  await writeFile(path, lines.join('\n') + '\n', {mode: 0o600}); await chmod(path, 0o600);
}
async function requireTargetedCoverage(root, slot, now = Date.now(), publishedAt) {
  const directory = resolve(root, `.cache/incremental/${slot.day}/${slot.id}`);
  const run = await json(resolve(directory, 'run.local.json'));
  assert.equal(run.version, 1); assert.equal(run.day, slot.day); assert.equal(run.slot, slot.id);
  const start = Date.parse(run.startedAt);
  if (publishedAt || run.state === 'no-op') now = Math.min(now, Date.parse(publishedAt || run.checkedAt));
  assert.ok(start >= Date.parse(slot.scheduledAt) && start <= now, 'A current scheduled update is required');
  assert.deepEqual(run.checkedSections?.slice().sort(), UPDATE_SECTIONS.slice().sort(), 'Check every scheduled update section');
  const reviews = await json(resolve(directory, 'reviews.local.json'));
  const preference = preferenceReviewKey(await readPreferenceReviewPolicy(root, {now}));
  for (const key of [preference, 'financeReview']) {
    const checked = Date.parse(reviews[key]?.checkedAt);
    assert.ok(reviews[key]?.complete === true && checked >= start && checked <= now, 'Missing current update review');
  }
  const finance = await json(resolve(root, 'config/finance.local.json'));
  assert.ok(Date.parse(finance.checkedAt) >= start && Date.parse(finance.checkedAt) <= now, 'Finance evidence predates this update or is in the future');
  return {run, reviews};
}
export async function assertRunCompletion(root, slot, outcome, commit, now = Date.now(), publishedAt) {
  const after = value => Number.isFinite(Date.parse(value)) && Date.parse(value) >= Date.parse(slot.scheduledAt) && Date.parse(value) <= now;
  if (slot.kind === 'update') {
    const {run, reviews} = await requireTargetedCoverage(root, slot, now, publishedAt);
    if (outcome === 'unchanged') {
      assert.equal(run.state, 'no-op'); assert.equal(run.noPublicationNeeded, true);
      assert.deepEqual(run.changedSections, []); assert.ok(after(run.checkedAt)); assert.equal(run.baselineCommit, commit);
      return run.checkedAt;
    } else {
      assert.equal(run.state, 'complete'); assert.equal(run.publishedCommit, commit); assert.ok(after(run.completedAt));
      assert.equal(reviews.headerPhoneAndDesktop?.complete, true); assert.ok(after(reviews.headerPhoneAndDesktop?.checkedAt));
    }
  } else {
    const run = await json(resolve(root, `.cache/daily/${slot.day}/run.local.json`));
    assert.equal(run.day, slot.day); assert.ok(after(run.morningCompletedAt), 'The full daily release has not completed');
    for (const name of ['refresh','tests','build','publish','pages','verify']) assert.equal(run.stages?.[name]?.state, 'complete');
    assert.equal(run.stages.pages.input, commit, 'The release verified another Pages commit');
  }
}
async function verifyOutcome(root, slot, config, baseline, outcome, deadline, execute) {
  const brief = await json(resolve(root, 'public/data/brief.json'));
  assert.equal(brief.day, slot.day, 'No current-day edition was produced');
  await assertHistoricalArchives(root, baseline);
  if (slot.kind === 'update') {
    assert.equal(brief.day, baseline.briefDay);
    assert.equal(sha(['finds','ideas','photography','artwork','recommendationExposures'].map(key => [key, brief[key]])), baseline.frozenHash, 'Update changed the established recommendations or header');
  }
  const publication = await json(resolve(root, '.cache/publish-state.json'));
  assert.match(publication?.commit || '', /^[a-f0-9]{40}$/); assert.equal(publication.edition, slot.day);
  if (outcome === 'unchanged') {
    assert.equal(publication.commit, baseline.publication?.commit, 'A no-op cannot push a new commit');
    assert.equal(sha(await readFile(resolve(root, 'dist/data/brief.enc.json'))), baseline.currentHash);
    assert.equal(sha(await readFile(resolve(root, 'dist/data/archive.enc.json'))), baseline.indexHash);
    assert.equal(sha(brief), baseline.briefHash, 'A no-op cannot change the prepared edition');
  }
  else {
    assert.notEqual(publication.commit, baseline.publication?.commit, 'A published result requires a new actual commit');
    assert.ok(Date.parse(publication.publishedAt) >= Date.parse(slot.scheduledAt), 'Publication predates this slot');
  }
  const noOpCheckedAt = await assertRunCompletion(root, slot, outcome, publication.commit, Date.now(), outcome === 'published' ? publication.publishedAt : undefined);
  const sourceAsOf = Date.parse(noOpCheckedAt || publication.publishedAt);
  assert.ok(Number.isFinite(sourceAsOf) && sourceAsOf <= Date.now(), 'Source-check anchor is invalid');
  // Deployment retries verify the evidence as of the real publication/check;
  // they must not demand a new source scan or republish already verified facts.
  await assertServerSourceFreshness(root, slot, {now:sourceAsOf});
  const publicationConfig = await json(resolve(root, 'config/publishing.json'));
  assert.equal(publicationConfig.repository, 'ArielOlson/morning-newsletter');
  const remaining = maximum => { const time = Math.min(maximum, deadline - Date.now()); if (time < 1000) throw failure('RUNTIME_LIMIT'); return time; };
  const pagesDeadline = Math.min(deadline, Date.now() + 10 * 60000); let passed = false;
  while (Date.now() < pagesDeadline) {
    const data = JSON.parse(await execute('gh', ['api', `repos/${publicationConfig.repository}/actions/workflows/static.yml/runs?head_sha=${publication.commit}&per_page=5`], {cwd: root, capture: true, timeout: remaining(30000)}));
    const run = data.workflow_runs?.find(x => x.head_sha === publication.commit);
    if (run?.status === 'completed') { if (run.conclusion !== 'success') throw failure('PAGES_FAILED'); passed = true; break; }
    await new Promise(r => setTimeout(r, Math.min(10000, Math.max(1, pagesDeadline - Date.now()))));
  }
  if (!passed) throw failure('PAGES_PENDING');
  const verifiedAfter = Date.now();
  await execute(config.pnpmExecutable, ['verify:live'], {cwd: root, timeout: remaining(20 * 60000)});
  const live = await json(resolve(root, '.cache/live-verification/result.local.json'));
  assert.equal(live.commit, publication.commit); assert.equal(live.edition, slot.day);
  assert.ok(Date.parse(live.checkedAt) >= verifiedAfter && Date.parse(live.checkedAt) <= Date.now());
  assert.ok(live.archives >= Object.keys(baseline.archives).length && live.plaintextURLsAbsent >= live.archives + 2 && live.checks > 0);
  await assertHistoricalArchives(root, baseline);
  return {commit: publication.commit, verifiedAt: live.checkedAt, archives: live.archives};
}
const startupFailureCodes = new Set([
  'UPDATE_GITHUB_ACCESS', 'UPDATE_GITHUB_TRANSPORT', 'UPDATE_GITHUB_REF_UNAVAILABLE', 'UPDATE_BASELINE_UNVERIFIED',
  'UPDATE_STATE_ACCESS', 'UPDATE_STATE_TRANSPORT', 'UPDATE_STATE_INVALID', 'UPDATE_STATE_UNAVAILABLE', 'UPDATE_START_FAILED'
]);
async function startTargetedUpdate({root, slot, config, env, deadline, execute, baseline}) {
  const directory = resolve(root, `.cache/incremental/${slot.day}/${slot.id}`);
  const started = Date.now();
  try {
    await execute(config.pnpmExecutable, ['daily:update', 'start', '--slot', slot.id], {cwd:root, env, timeout:Math.min(180000, deadline-started)});
  } catch (error) {
    const receipt = await json(resolve(directory, 'startup.local.json'), null).catch(() => null);
    if (receipt?.version === 1 && receipt.day === slot.day && receipt.slot === slot.id &&
        Date.parse(receipt.checkedAt) >= started && Date.parse(receipt.checkedAt) <= Date.now() && startupFailureCodes.has(receipt.reasonCode)) {
      throw failure(receipt.reasonCode);
    }
    throw failure(error.code === 'RUNTIME_LIMIT' ? 'RUNTIME_LIMIT' : 'UPDATE_START_FAILED');
  }
  const run = await json(resolve(directory, 'run.local.json'), null);
  if (run?.version !== 1 || run.day !== slot.day || run.slot !== slot.id || run.baselineCommit !== baseline.publication.commit ||
      !(Date.parse(run.startedAt) >= Date.parse(slot.scheduledAt) && Date.parse(run.startedAt) <= Date.now())) {
    throw failure('UPDATE_BASELINE_UNVERIFIED');
  }
}

async function targetedReview({phase, prompt}, {root, slot, config, env, deadline, execute, policy, controlHash, baseline}) {
  assert.ok(['sources', 'packages', 'visual'].includes(phase) && typeof prompt === 'string');
  const directory = resolve(root, `.cache/server/runs/${slot.day}`);
  const schema = resolve(directory, `${slot.id}-${phase}-schema.local.json`);
  const path = resolve(directory, `${slot.id}-${phase}-result.local.json`);
  await privateJSON(schema, {type:'object', additionalProperties:false, required:['outcome','reasonCode'], properties:{
    outcome:{type:'string',enum:['ready','blocked']}, reasonCode:{type:'string',enum:RESULT_REASON_CODES}
  }});
  await privateJSON(path, {});
  try {
    if (Date.now() >= deadline) throw failure('RUNTIME_LIMIT');
    await execute(config.codexExecutable, codexArguments(config, slot, root, path, policy, schema), {
      cwd:root, env, input:serverPromptFor(slot, policy, prompt), timeout:deadline-Date.now()
    });
    assert.equal(await controlsFingerprint(root), controlHash, 'Production controls changed during review');
    await assertServerPublicationLock(root, {env});
    await assertHistoricalArchives(root, baseline);
    if ((await stat(path)).size > 16384) throw failure('INVALID_RESULT');
    const result = await json(path).catch(() => null);
    if (!result || result.reasonCode === 'NO_CHANGES' || Object.keys(result).sort().join(',') !== 'outcome,reasonCode' ||
        !RESULT_REASON_CODES.includes(result.reasonCode) || !['ready','blocked'].includes(result.outcome) ||
        (result.outcome === 'ready') !== (result.reasonCode === 'READY')) throw failure('INVALID_RESULT');
    if (result.outcome === 'blocked') throw failure(result.reasonCode);
  } catch (error) {
    await privateJSON(path, {outcome:'blocked', reasonCode:safeCode(error.code)});
    throw error;
  }
}

async function confirmedUpdatePublication(root, slot, journal) {
  if (slot.kind !== 'update' || !journal?.baseline?.publication?.commit) return null;
  const publication = await json(resolve(root, '.cache/publish-state.json'), null).catch(() => null);
  const run = await json(resolve(root, `.cache/incremental/${slot.day}/${slot.id}/run.local.json`), null).catch(() => null);
  if (!run || run.version !== 1 || run.day !== slot.day || run.slot !== slot.id ||
      !['prepared', 'published', 'complete'].includes(run.state) || run.baselineCommit !== journal.baseline.publication.commit) return null;
  if (!publication || publication.kind !== 'incremental' || publication.edition !== slot.day || publication.baselineCommit !== run.baselineCommit ||
      !/^[a-f0-9]{40}$/.test(publication.commit || '') || publication.commit === run.baselineCommit) return null;
  // A crash can land between the push receipt and recording the commit in the
  // slot. The verification-only command checks the immutable bytes and remote
  // head before accepting this prepared candidate, and can never push it.
  if ((run.state !== 'prepared' || run.publishedCommit) && run.publishedCommit !== publication.commit) return null;
  const local = await readFile(resolve(root, 'public/data/brief.json')).catch(() => null);
  if (!local || !(Date.parse(run.startedAt) >= Date.parse(slot.scheduledAt) && Date.parse(publication.publishedAt) >= Date.parse(run.startedAt) &&
      Date.parse(publication.publishedAt) <= Date.now()) ||
      run.candidateHash !== sha(local)) return null;
  return publication.commit;
}
export async function tick(root, {now = Date.now(), execute = runProcess, targetedStages = runTargetedStages} = {}) {
  root = await realpath(root); const config = validateServerConfig(await json(resolve(root, configPath)));
  const policy = await readPreferenceReviewPolicy(root,{now});
  if (!config.enabled) return {status: 'disabled'};
  const day = DateTime.fromMillis(now, {zone:SERVER_ZONE}).toISODate(), slots = slotsForDay(day);
  const activation = Date.parse((await json(resolve(root, readinessPath), {})).checkedAt);
  const records = new Map(); let missed = false, interrupted = false;
  for (const candidate of slots) {
    const file = resolve(root, `.cache/server/runs/${day}/${candidate.id}.local.json`);
    let record = await json(file, null);
    if (record?.status === 'running') {
      const owner = await json(resolve(root, SERVER_LOCK), null);
      const state = owner ? await lockOwnerState(owner) : 'missing';
      if (state !== 'active' || owner.runId !== record.key) {
        interrupted = true;
        if (['dead','missing'].includes(state) && record.phase === 'agent') {
          const published = await confirmedUpdatePublication(root, candidate, record);
          if (published) record = {...record, phase:'verify-published', recoveryCommit:published};
        }
        const canResume = ['dead','missing'].includes(state) && isVerificationPhase(record.phase) && record.attempts === 1 && Date.parse(record.deadlineAt) > now + 60000;
        const reasonCode = state === 'unverifiable' ? 'LOCK_REQUIRES_REVIEW' : 'INTERRUPTED_RUN';
        record = {...record, status:canResume?'retry-pending':'blocked', reasonCode, failedAt:new Date(now).toISOString(), ...(canResume?{retryAt:new Date(now+60000).toISOString()}: {})};
        await privateJSON(file,record); await appendLog(root,{event:record.status,slot:candidate.id,day,code:reasonCode});
      }
    }
    if (record?.status === 'waiting' && now >= Date.parse(candidate.expiresAt)) {
      record = {...record,status:'missed',reasonCode:'RUN_CONFLICT_WINDOW_MISSED',failedAt:new Date(now).toISOString()};
      await privateJSON(file,record);await appendLog(root,{event:'missed',slot:candidate.id,day,code:record.reasonCode});missed=true;
    }
    if (record?.status === 'retry-pending' && now >= Date.parse(isVerificationPhase(record.phase)?record.deadlineAt:candidate.expiresAt)) {
      record = {...record,status:'blocked',reasonCode:'RETRY_WINDOW_EXPIRED',failedAt:new Date(now).toISOString()};
      await privateJSON(file,record);await appendLog(root,{event:'blocked',slot:candidate.id,day,code:record.reasonCode});interrupted=true;
    }
    if (!record && Number.isFinite(activation) && activation <= Date.parse(candidate.scheduledAt) && now >= Date.parse(candidate.expiresAt)) {
      record = {version:1,key:candidate.key,day,slot:candidate.id,attempts:0,status:'missed',reasonCode:'SCHEDULE_WINDOW_MISSED',failedAt:new Date(now).toISOString()};
      await privateJSON(file,record);await appendLog(root,{event:'missed',slot:candidate.id,day,code:record.reasonCode});missed=true;
    }
    records.set(candidate.id,record);
  }
  const slot = slots.find(candidate => isVerificationPhase(records.get(candidate.id)?.phase) && shouldLaunch(candidate,records.get(candidate.id),now)) || currentSlot(now);
  if (!slot) return {status:interrupted?'blocked':missed?'missed':'idle',nextAt:nextSlot(now).scheduledAt};
  const path = resolve(root, `.cache/server/runs/${slot.day}/${slot.id}.local.json`);
  const prior = records.get(slot.id); if (!shouldLaunch(slot, prior, now)) return {status: prior?.status || 'not-due', slot:slot.id,day:slot.day};
  let release, journal;
  try {
    await assertReadiness(root, config, {now});
    const controlHash = await controlsFingerprint(root);
    const owner = {version:1, ...(await serverProcessIdentity()), runId:slot.key, scheduledAt:slot.scheduledAt, day:slot.day, kind:slot.kind, token:randomBytes(32).toString('hex'), controlHash};
    release = await acquireServerLock(root, owner);
    for (const lock of ['.cache/daily-run.lock', '.cache/publication-run.lock', '.cache/gmail-queue.local.json.lock']) if (await exists(resolve(root, lock))) {
      const state = await quarantineDeadLock(root,lock);
      if (state === 'active') throw failure('OTHER_RUN_ACTIVE');
      if (state === 'unverifiable') throw failure('LOCK_REQUIRES_REVIEW');
    }
    if (!shouldLaunch(slot, await json(path, null), now)) return {status: 'already-claimed'};
    if (prior?.controlHash) assert.equal(controlHash, prior.controlHash, 'Reviewed runner/source configuration changed before retry');
    const baseline = prior?.baseline || await captureBaseline(root, slot.day);
    if (slot.kind === 'update' && (baseline.briefDay !== slot.day || baseline.publication?.edition !== slot.day)) throw failure('TODAYS_EDITION_MISSING');
    owner.archiveBaseline = {day:slot.day,archives:baseline.archives}; await privateJSON(resolve(root,SERVER_LOCK),owner);
    const started = Date.now(), deadline = prior?.deadlineAt ? Date.parse(prior.deadlineAt) : started + (slot.kind === 'full' ? 4 * 3600000 : 90 * 60000);
    if (!(deadline > started)) throw failure('RUNTIME_LIMIT');
    journal = {version: 1, key: slot.key, day: slot.day, slot: slot.id, kind: slot.kind, controlHash, deadlineAt:new Date(deadline).toISOString(), status: 'running', attempts: (prior?.attempts || 0) + 1, scheduledAt: slot.scheduledAt, startedAt: prior?.startedAt || new Date(started).toISOString(), model: slot.kind === 'full' ? config.morningModel : config.updateModel, phase:isVerificationPhase(prior?.phase) ? prior.phase : 'agent', ...(prior?.recoveryCommit ? {recoveryCommit:prior.recoveryCommit} : {}), ...(prior?.agentOutcome ? {agentOutcome: prior.agentOutcome} : {}), baseline: Object.fromEntries(Object.entries(baseline).filter(([key]) => key !== 'brief'))};
    await privateJSON(path, journal); await privateJSON(resolve(root, schemaPath), RESULT_SCHEMA);
    const resultPath = resolve(root, `.cache/server/runs/${slot.day}/${slot.id}-result.local.json`);
    await privateJSON(resultPath, {}); await appendLog(root, {event: 'started', slot: slot.id, day: slot.day});
    try {
      if (journal.phase !== 'verify') {
        const env = {...process.env, [SERVER_TOKEN_ENV]:owner.token, MORNING_SERVER_SLOT_SCHEDULED_AT:slot.scheduledAt, MORNING_SERVER_SLOT_ID:slot.id};
        if (journal.phase === 'verify-published') {
          const commit = await confirmedUpdatePublication(root, slot, journal);
          if (!commit || commit !== journal.recoveryCommit) throw failure('UPDATE_BASELINE_UNVERIFIED');
          await execute(config.pnpmExecutable, ['daily:update', 'release', '--slot', slot.id, '--verify-published', commit],
            {cwd:root, env, timeout:Math.max(1, deadline-Date.now())});
          journal.agentOutcome = 'published';
          await privateJSON(resultPath, {outcome:'published', day:slot.day, slot:slot.id, reasonCode:'READY'});
        } else if (slot.kind === 'update') {
          const context = {root, slot, config, env, deadline, execute, policy, controlHash, baseline};
          await startTargetedUpdate({...context, baseline});
          const review = request => targetedReview(request, context);
          journal.agentOutcome = await targetedStages({...context, review});
          if (!['published','unchanged'].includes(journal.agentOutcome)) throw failure('INVALID_RESULT');
          await privateJSON(resultPath, {outcome:journal.agentOutcome, day:slot.day, slot:slot.id, reasonCode:journal.agentOutcome === 'published' ? 'READY' : 'NO_CHANGES'});
        } else {
          await execute(config.codexExecutable, codexArguments(config, slot, root, resultPath, policy), {cwd:root, env, input:serverPromptFor(slot, policy), timeout:Math.max(1, deadline-Date.now())});
          const bytes = await readFile(resultPath); if (bytes.length > 16384) throw failure('INVALID_RESULT');
          let result; try { result = validateAgentResult(JSON.parse(bytes), slot); } catch { throw failure('INVALID_RESULT'); }
          await privateJSON(resultPath, result);
          if (result.outcome === 'blocked') throw failure(safeCode(result.reasonCode));
          journal.agentOutcome = result.outcome;
        }
        journal.phase = 'verify'; await privateJSON(path, journal);
      }
      assert.ok(['published','unchanged'].includes(journal.agentOutcome));
      assert.equal(await controlsFingerprint(root), controlHash, 'Server control files or source code changed during the job');
      const proof = await verifyOutcome(root, slot, config, baseline, journal.agentOutcome, deadline, execute);
      journal = {...journal, ...proof, status: journal.agentOutcome === 'unchanged' ? 'unchanged' : 'verified', completedAt: new Date().toISOString()};
      await privateJSON(path, journal); await appendLog(root, {event: journal.status, slot: slot.id, day: slot.day});
      return {status: journal.status, slot: slot.id, day: slot.day, commit: proof.commit};
    } catch (error) {
      // Discard malformed model output; it may contain unrequested source text.
      await privateJSON(resultPath, {outcome: 'blocked', day: slot.day, slot: slot.id, reasonCode: safeCode(error.code)});
      throw error;
    }
  } catch (error) {
    const code = error.code === 'EEXIST' ? 'OTHER_RUN_ACTIVE' : safeCode(error.code);
    if (code === 'OTHER_RUN_ACTIVE') {
      if (!shouldLaunch(slot, await json(path, null), now)) return {status:'busy', slot:slot.id, day:slot.day, reasonCode:code};
      // A busy retry still belongs to the original commit, phase and deadline.
      // Preserve its evidence even when another operation holds the lock.
      const status = prior?.status === 'retry-pending' ? 'retry-pending' : 'waiting';
      await privateJSON(path, {...prior, version:1, key:slot.key, day:slot.day, slot:slot.id, status, attempts:prior?.attempts||0, reasonCode:code, retryAt:new Date(now+60000).toISOString()});
      await appendLog(root,{event:'waiting',slot:slot.id,day:slot.day,code});
      return {status:'busy',slot:slot.id,day:slot.day,reasonCode:code};
    }
    const currentPublication = await json(resolve(root, '.cache/publish-state.json'), null).catch(() => null);
    const changedDuringAgent = journal?.phase === 'agent' && currentPublication?.commit !== journal?.baseline?.publication?.commit;
    const transport = ['TRANSIENT_TRANSPORT','UPDATE_GITHUB_TRANSPORT','UPDATE_STATE_TRANSPORT'].includes(code);
    let published = null;
    if (changedDuringAgent && journal.attempts === 1 && (transport || code === 'UPDATE_RELEASE_FAILED')) {
      // The push has its own durable commit receipt. Only resume deployment
      // verification when the slot checkpoint also matches the pushed candidate.
      published = await confirmedUpdatePublication(root, slot, journal);
      if (published) journal = {...journal, phase:'verify-published', recoveryCommit:published};
    }
    const retry = journal?.attempts === 1 && (published || (transport && !changedDuringAgent)) &&
      Date.now() + 60000 < (isVerificationPhase(journal.phase) ? Date.parse(journal.deadlineAt) : Date.parse(slot.expiresAt));
    journal = {...(journal || {version: 1, key: slot.key, day: slot.day, slot: slot.id, attempts: 0}), status: retry ? 'retry-pending' : 'blocked', reasonCode: code, failedAt: new Date().toISOString(), ...(retry ? {retryAt: new Date(Date.now() + 60000).toISOString()} : {})};
    await privateJSON(path, journal); await appendLog(root, {event: journal.status, slot: slot.id, day: slot.day, code});
    return {status: journal.status, slot: slot.id, day: slot.day, reasonCode: code};
  } finally { if (release) await release(); }
}
export async function serverStatus(root, {now=Date.now()}={}) {
  const config = await json(resolve(root,configPath),null), day=DateTime.fromMillis(now,{zone:SERVER_ZONE}).toISODate();
  const runs=[];
  for(const slot of slotsForDay(day)){
    const run=await json(resolve(root,`.cache/server/runs/${day}/${slot.id}.local.json`),null);
    runs.push({day,slot:slot.id,scheduledAt:slot.scheduledAt,status:run?.status||'not-started',...(run?.reasonCode?{reasonCode:safeCode(run.reasonCode)}:{}),...(run?.completedAt?{completedAt:run.completedAt}:{})});
  }
  const owner=await json(resolve(root,SERVER_LOCK),null),lockState=owner?await lockOwnerState(owner):'missing';
  const policy=await readPreferenceReviewPolicy(root,{now});
  return {configured:!!config,enabled:config?.enabled===true,timezone:SERVER_ZONE,hostId:hostIdentity(),next:nextSlot(now),lockPresent:!!owner,lockState,preferenceReviewMode:policy.mode,liveChatReviewSkipped:policy.mode==='saved-preferences',runs,needsAttention:runs.some(x=>['blocked','missed'].includes(x.status))||['dead','unverifiable'].includes(lockState),notificationsConfigured:false};
}
async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'); const command = process.argv[2] || 'status';
  if (command === 'tick') { const result = await tick(root); console.log(JSON.stringify(result)); if (['blocked','missed','busy'].includes(result.status)) process.exitCode = 1; return; }
  if (command === 'status') {
    console.log(JSON.stringify(await serverStatus(root))); return;
  }
  if (command === 'profiles') {
    const config = validateServerConfig(await json(resolve(root, configPath)));
    const output = resolve(root, '.cache/server/profiles'); await mkdir(output, {recursive: true, mode: 0o700});
    const profiles = schedulerProfiles({workspace: root, node: process.execPath, path: process.env.PATH || '/usr/bin:/bin'});
    for (const [name, text] of Object.entries(profiles)) { await writeFile(resolve(output, name), text, {mode: 0o600}); await chmod(resolve(output, name), 0o600); }
    console.log(JSON.stringify({generated: Object.keys(profiles), installed: false, enabled: false, configurationEnabled: config.enabled})); return;
  }
  throw failure('UNKNOWN_COMMAND');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(() => { console.error('Server runner failed; inspect private configuration and readiness evidence.'); process.exitCode = 1; });
