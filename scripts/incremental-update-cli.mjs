import assert from 'node:assert/strict';
import {readFile, open, unlink} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {runWorkflowCommand} from './workflow-command.mjs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {decrypt} from '../src/crypto.mjs';
import {dayInZone, addDays, weatherSummary, deliverySnapshot, validateEvents, remindersFor, curatedFinance, topFinance} from './lib.mjs';
import {readJSON, atomicJSON, hash} from './workflow-utils.mjs';
import {fingerprintPaths} from './daily-stages.mjs';
import {assertPackageScan} from './package-scan.mjs';
import {readPreferenceReviewPolicy, preferenceReviewKey, preferenceReviewFingerprint, savedPreferenceProfileFingerprint, assertCurrentPreferenceReview, recordSavedPreferenceReview} from './preference-review.mjs';
import {readRecommendationState, eligibleRecommendations} from './recommendation-state.mjs';
import {assertActiveReferenceCoverage} from './active-package-references.mjs';
import {waitForPages} from './pages-deployment.mjs';
import {assertServerPublicationLock, serverProcessIdentity} from './server-runner.mjs';
import {UPDATE_SECTIONS, assertUpdateTime, updateSections, calendarSectionFromSnapshots, composeIncrementalUpdate, assertIncrementalEdition} from './incremental-update.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)); process.chdir(root);
const args = process.argv.slice(2).filter(x => x !== '--'), command = args[0] || 'status';
const option = name => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const slot = option('--slot'), day = dayInZone(new Date(), 'America/New_York');
const sourcePaths = ['src', 'scripts', 'tests', 'package.json', 'pnpm-lock.yaml', 'index.html', 'vite.config.js'];
const execute = (program, arguments_, capture = false) => runWorkflowCommand(program, arguments_, {capture});
const git = args => execFileSync('git', args, {cwd: '.cache/publish-repo', encoding: 'utf8', timeout: 30000, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe']});
let lock, path, run;
async function sourceInput(names) {
  return fingerprintPaths(['config/connections.local.json', 'config/interests.local.json', 'config/preference-review.local.json', 'config/calendar.local.json', 'config/calendar-snapshot.local.json', 'config/deliveries.local.json', ...(names.includes('finance') ? ['config/finance.local.json'] : []), ...(names.includes('reminders') ? ['config/events.json', 'config/events.local.json'] : [])]);
}
async function baseline(commit) {
  assert.match(commit || '', /^[a-f0-9]{40}$/);
  const {password} = await readJSON('config/security.local.json'); assert.ok(password, 'Newsletter encryption configuration is required');
  const published = async path => git(['show', `${commit}:dist/data/${path}`]);
  const text = await decrypt(JSON.parse(await published('brief.enc.json')), password);
  return {brief: JSON.parse(text), text, password, published};
}
async function anchor() {
  const verified = await readJSON('.cache/live-verification/result.local.json', {}), publication = await readJSON('.cache/publish-state.json', {});
  assert.match(verified.commit || '', /^[a-f0-9]{40}$/, 'A fully verified morning publication is required');
  assert.equal(verified.commit, publication.commit, 'Finish verification of the previous publication before updating');
  assert.equal(verified.edition, day, 'Publish today’s full morning edition before a targeted update');
  const config = await readJSON('config/publishing.json');
  const remote = JSON.parse(await execute('gh', ['api', `repos/${config.repository}/commits/${config.branch}`], true));
  assert.equal(remote.sha, verified.commit, 'The remote publication changed; reconcile and verify it before updating');
  const result = await baseline(verified.commit); assert.equal(result.brief.day, day, 'The verified publication belongs to another day');
  return {...result, commit: verified.commit};
}
async function reviewInput(key) {
  if (key === 'chatReview') return fingerprintPaths(['config/interests.local.json', 'config/connections.local.json', 'config/preference-review.local.json']);
  if (key === 'preferencesReview') return preferenceReviewFingerprint(await readPreferenceReviewPolicy(root)) + savedPreferenceProfileFingerprint(await readJSON('config/interests.local.json'));
  if (key === 'financeReview') return fingerprintPaths(['config/finance.local.json']);
  return hash(JSON.stringify((await readJSON('public/data/brief.json')).photography) + await fingerprintPaths(['dist']));
}
const currentPreferenceReviewKey=async()=>preferenceReviewKey(await readPreferenceReviewPolicy(root));
async function requireReviews(keys) {
  if (keys.some(key=>['chatReview','preferencesReview'].includes(key))) await assertCurrentPreferenceReview(root,{startedAt:run.startedAt});
  const reviews = await readJSON(path.replace('run.local.json', 'reviews.local.json'), {});
  for (const key of keys) {
    const item = reviews[key]; assert.equal(item?.complete, true, `Complete the actual ${key} before continuing`);
    assertUpdateTime(item.checkedAt, Date.now(), run.startedAt);
    assert.equal(item.input, await reviewInput(key), `The ${key} inputs changed; review them again`);
  }
}
async function personalSources() {
  const connections = await readJSON('config/connections.local.json'), packages = await readJSON('config/deliveries.local.json');
  assertPackageScan(packages, connections.gmail.map(x => x.account));
  assertUpdateTime(packages.checkedAt, Date.now(), run.startedAt);
  const choices = await readRecommendationState(); await assertActiveReferenceCoverage(packages, choices.state);
  const calendar = calendarSectionFromSnapshots({connections, configuration: await readJSON('config/calendar.local.json'), snapshot: await readJSON('config/calendar-snapshot.local.json'), day, startedAt: run.startedAt});
  return {choices, calendar, packages, deliveries: {complete: true, checkedAt: packages.checkedAt, value: {deliveries: deliverySnapshot(packages)}, status: {deliveries: {state: 'fresh', updatedAt: packages.checkedAt}}}};
}
async function download(url) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(20000), headers: {'User-Agent': 'ArielsMorningEdit/1.0 (personal daily reader)'}});
      if (!response.ok) {await response.body?.cancel(); throw Error('Weather source unavailable');}
      const text = await response.text(); if (text.length > 6_000_000) throw Error('Weather source too large');
      return JSON.parse(text);
    } catch {if (attempt) throw Error('Weather check failed after one retry; published facts are preserved');}
  }
}
async function collectSections(names, personal) {
  const sections = {calendar: personal.calendar, deliveries: personal.deliveries};
  if (names.includes('weather')) {
    const prefs = await readJSON('config/preferences.json'), url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({latitude: prefs.latitude, longitude: prefs.longitude, timezone: 'America/New_York', temperature_unit: 'fahrenheit', wind_speed_unit: 'mph', forecast_days: '2', daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,wind_speed_10m_max', hourly: 'temperature_2m,precipitation_probability'}).toString();
    const weather = weatherSummary(await download(url), prefs, day), checkedAt = new Date().toISOString();
    sections.weather = {complete: true, checkedAt, value: {weather}, status: {weather: {state: 'fresh', updatedAt: checkedAt}}};
  }
  if (names.includes('reminders')) {
    const all = validateEvents([...(await readJSON('config/events.json')).events, ...(await readJSON('config/events.local.json', {events: []})).events]);
    const personalEvents = all.filter(e => !e.category || e.category === 'personal'), checkedAt = new Date().toISOString();
    sections.reminders = {complete: true, checkedAt, value: {reminders: remindersFor(personalEvents, day, 'America/New_York'), upcomingReminders: personalEvents.filter(e => e.startDate > day && e.startDate <= addDays(day, 14, 'America/New_York'))}, status: {reminders: {state: 'fresh', updatedAt: checkedAt}}};
  }
  if (names.includes('finance')) {
    await requireReviews(['financeReview']); const data = await readJSON('config/finance.local.json');
    assertUpdateTime(data.checkedAt, Date.now(), run.startedAt);
    sections.finance = {complete: true, checkedAt: data.checkedAt, value: {finance: topFinance(curatedFinance(data))}, status: {finance: {state: 'fresh', updatedAt: data.checkedAt, mode: 'reviewed-stories'}}};
  }
  return sections;
}
async function preservedBuild(anchor) {
  const prepared = await readFile('public/data/brief.json', 'utf8');
  return assertIncrementalEdition({prepared, password: anchor.password, baselineCommit: run.baselineCommit, local: path => readFile(resolve('dist/data', path), 'utf8'), published: anchor.published});
}
try {
  assert.ok(['noon', 'evening'].includes(slot), 'Use --slot noon or --slot evening');
  assert.ok(['start', 'status', 'reviewed', 'prepare', 'release'].includes(command), 'Use daily:update start, status, reviewed, prepare or release');
  path = `.cache/incremental/${day}/${slot}/run.local.json`;
  if (command !== 'status') {
    await assertServerPublicationLock(root);
    await atomicJSON(`.cache/incremental/${day}/${slot}/.directory.local.json`, {day, slot});
    lock = await open('.cache/daily-run.lock', 'wx', 0o600); await lock.writeFile(JSON.stringify({...(await serverProcessIdentity()), kind: 'incremental', day, slot}));
    await assertServerPublicationLock(root);
  }
  run = await readJSON(path, null);
  if (command === 'status') console.log(JSON.stringify(run || {day, slot, state: 'not-started'}));
  else if (command === 'start') {
    if (!run) {
      const current = await anchor();
      assert.equal(await readFile('public/data/brief.json', 'utf8'), current.text, 'Local edition has unfinished changes; reconcile before starting an update');
      run = {version: 1, day, slot, startedAt: new Date().toISOString(), baselineCommit: current.commit, baselineGeneratedAt: current.brief.generatedAt, state: 'started'};
      await atomicJSON(path, run);
    }
    console.log(JSON.stringify({day, slot, state: run.state, startedAt: run.startedAt}));
  } else {
    assert.ok(run?.day === day && run.slot === slot, 'Start this targeted update before scanning its sources');
    if (command === 'reviewed') {
      const key = args[1]; assert.ok(['chatReview', 'preferencesReview', 'financeReview', 'headerPhoneAndDesktop'].includes(key), 'Unknown actual review');
      let preferenceReceipt;
      if (['chatReview','preferencesReview'].includes(key)) {
        assert.equal(key,await currentPreferenceReviewKey(),'Use the review required by the current preference policy');
        if(key==='preferencesReview')preferenceReceipt=await recordSavedPreferenceReview(root,{startedAt:run.startedAt});
        else await assertCurrentPreferenceReview(root,{startedAt:run.startedAt});
      }
      if (key === 'headerPhoneAndDesktop') assert.equal(run.state, 'prepared', 'Build the targeted update before checking its phone and desktop image loads');
      const reviewPath = path.replace('run.local.json', 'reviews.local.json'), reviews = await readJSON(reviewPath, {});
      reviews[key] = {...(preferenceReceipt||{}), complete: true, checkedAt: preferenceReceipt?.checkedAt || new Date().toISOString(), input: await reviewInput(key)};
      await atomicJSON(reviewPath, reviews); console.log(key==='preferencesReview'?'Recorded use of existing saved preferences; original evidence dates are unchanged.':'Recorded the completed review for these exact inputs.');
    } else if (run.state === 'complete') console.log(JSON.stringify({day, slot, state: 'complete', commit: run.publishedCommit}));
    else if (command === 'prepare') {
      const current = await anchor(); assert.equal(current.commit, run.baselineCommit, 'The published baseline changed; reconcile this update');
      const local = await readFile('public/data/brief.json', 'utf8');
      assert.ok(local === current.text || (run.candidateHash && hash(local) === run.candidateHash), 'Unreconciled local edition changes must be preserved');
      await requireReviews([await currentPreferenceReviewKey()]);
      const names = updateSections(option('--sections') || UPDATE_SECTIONS.join(',')), personal = await personalSources();
      const cards = [...current.brief.finds, ...current.brief.ideas];
      assert.equal((await eligibleRecommendations(cards, personal.choices.state)).length, cards.length, 'A published recommendation was completed or excluded; report it instead of silently rotating the edition');
      const sections = await collectSections(names, personal), result = composeIncrementalUpdate({baseline: current.brief, baselineCommit: current.commit, sections, startedAt: run.startedAt});
      if (!result.changed) {
        assert.equal(local, current.text, 'An earlier prepared change remains; resolve it before recording a no-op');
        run = {...run, state: 'no-op', checkedSections: names, changedSections: [], checkedAt: new Date().toISOString(), noPublicationNeeded: true};
        await atomicJSON(path, run); console.log(JSON.stringify({day, slot, changed: false, built: false, published: false}));
      } else {
        await atomicJSON('public/data/brief.json', result.brief);
        run = {...run, state: 'preparing', checkedSections: names, changedSections: result.changedSections, candidateHash: hash(await readFile('public/data/brief.json')), sourceInput: await sourceInput(names), codeInput: await fingerprintPaths(sourcePaths), preparedAt: new Date().toISOString(), noPublicationNeeded: false};
        await atomicJSON(path, run);
        await execute('pnpm', ['test']); await execute('pnpm', ['build']); await preservedBuild(current);
        run.buildInput = await fingerprintPaths(['dist']); run.state = 'prepared'; await atomicJSON(path, run);
        console.log(JSON.stringify({day, slot, changed: true, sections: result.changedSections, state: 'prepared', next: 'Inspect the unchanged header loading on phone and desktop, record headerPhoneAndDesktop, then release.'}));
      }
    } else if (run.state === 'no-op') console.log(JSON.stringify({day, slot, changed: false, built: false, published: false}));
    else {
      assert.ok(['prepared', 'published'].includes(run.state), 'Prepare and validate the targeted update before release');
      assert.equal(hash(await readFile('public/data/brief.json')), run.candidateHash, 'The prepared edition changed');
      assert.equal(await fingerprintPaths(['dist']), run.buildInput, 'The prepared build changed');
      const publication = await readJSON('.cache/publish-state.json', {});
      // A published update can finish deployment/verification after its source
      // freshness window expires. It cannot start another push with old scans.
      if (!run.publishedCommit && publication.kind === 'incremental' && publication.baselineCommit === run.baselineCommit && publication.edition === day) {
        const actual = await baseline(publication.commit);
        assert.equal(hash(actual.text), run.candidateHash, 'The interrupted publication does not match this candidate');
        run.publishedCommit = publication.commit; run.state = 'published'; await atomicJSON(path, run);
      }
      if (!run.publishedCommit) {
        assert.equal(await fingerprintPaths(sourcePaths), run.codeInput, 'Source code changed after checks');
        assert.equal(await sourceInput(run.checkedSections), run.sourceInput, 'Personal source snapshots changed; prepare again');
        await requireReviews([await currentPreferenceReviewKey(), 'headerPhoneAndDesktop', ...(run.checkedSections.includes('finance') ? ['financeReview'] : [])]);
        await personalSources();
        const base = await baseline(run.baselineCommit); await preservedBuild(base);
        const current = await anchor(); assert.equal(current.commit, run.baselineCommit, 'The publication changed before release');
        await execute('pnpm', ['publish:newsletter', '--incremental']);
        const written = await readJSON('.cache/publish-state.json'); run.publishedCommit = written.commit; run.state = 'published'; await atomicJSON(path, run);
      } else assert.equal(publication.commit, run.publishedCommit, 'Another publication replaced this pending verification');
      const config = await readJSON('config/publishing.json');
      await waitForPages({commit: run.publishedCommit, checkpoint: path.replace('run.local.json', 'pages-retry.local.json'), getRun: async () => {
        const data = JSON.parse(await execute('gh', ['api', `repos/${config.repository}/actions/workflows/static.yml/runs?head_sha=${run.publishedCommit}&per_page=5`], true));
        return data.workflow_runs.find(x => x.head_sha === run.publishedCommit);
      }, failedLog: id => execute('gh', ['run', 'view', String(id), '--repo', config.repository, '--log-failed'], true), rerun: id => execute('gh', ['run', 'rerun', String(id), '--repo', config.repository, '--failed'], true)});
      await execute('pnpm', ['verify:live']);
      run.state = 'complete'; run.completedAt = new Date().toISOString(); await atomicJSON(path, run);
      console.log(JSON.stringify({day, slot, state: 'complete', commit: run.publishedCommit, sections: run.changedSections}));
    }
  }
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Another daily operation holds the lock; inspect it before retrying.' : String(error.message).split('\n')[0]);
  process.exitCode = 1;
} finally {if (lock) {await lock.close(); await unlink('.cache/daily-run.lock');}}
