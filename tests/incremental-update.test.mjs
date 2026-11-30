import test from 'node:test';
import assert from 'node:assert/strict';
import {encrypt} from '../src/crypto.mjs';
import {composeIncrementalUpdate, assertIncrementalContent, assertIncrementalEdition, calendarSectionFromSnapshots} from '../scripts/incremental-update.mjs';

const now = Date.parse('2026-11-30T17:08:00.000Z'), startedAt = '2026-11-30T17:00:00.000Z', checkedAt = '2026-11-30T17:05:00.000Z', commit = 'a'.repeat(40);
const fixture = () => ({version: 1, day: '2026-11-30', timezone: 'America/New_York', generatedAt: '2026-11-30T11:00:00.000Z', name: 'Fixture', location: 'NYC',
  finds: [{id: 'event-stable', recommendationKey: 'event-stable', url: 'https://example.test/event', title: 'Preserve event'}],
  ideas: [{id: 'idea-stable', url: 'https://example.test/idea', title: 'Preserve idea'}],
  recommendationExposures: [{id: 'earlier-today'}, {id: 'event-stable'}, {id: 'idea-stable'}],
  photography: {mode: 'atmosphere', photos: [{day: '2026-11-29', src: 'https://example.test/photo.jpg', checkedAt: '2026-11-30T03:00:00Z', width: 2000, height: 1333}]},
  weather: {day: '2026-11-30', high: 48, low: 35}, calendar: {connected: true, sourceCount: 1, state: 'fresh', events: []},
  deliveries: {state: 'fresh', checkedAt: '2026-11-30T10:45:00.000Z', shipments: [{id: 'stable-package', merchant: 'Fixture', status: 'delivered', updatedAt: '2026-11-29T15:00:00Z'}]},
  reminders: [{id: 'unfinished', title: 'Keep due reminder'}], upcomingReminders: [],
  finance: [{id: 'one', title: 'Story one', source: 'Publisher A', bullets: ['Useful fact'], basis: 'Public excerpt'}, {id: 'two', title: 'Story two', source: 'Publisher B', bullets: ['Useful fact'], basis: 'Full public article'}, {id: 'three', title: 'Story three', source: 'Publisher A', bullets: ['Useful fact'], basis: 'Public excerpt'}],
  directories: [{url: 'https://example.test/'}], errors: [], status: {calendar0: {state: 'fresh', updatedAt: '2026-11-30T10:45:00Z', mode: 'connected-account'}, weather: {state: 'fresh', updatedAt: '2026-11-30T11:00:00Z'}, city: {state: 'fresh'}, recommendations: {cooldownDays: 7, updatedAt: '2026-11-30T10:50:00Z'}, preparation: {fingerprint: 'original-checked-research', preparedAt: '2026-11-30T03:00:00Z'}}});
function checks(base, {weather = false, reminders = false, finance = false} = {}) {
  const out = {calendar: {complete: true, checkedAt, value: {calendar: structuredClone(base.calendar)}, status: {calendar0: {...base.status.calendar0, updatedAt: checkedAt}}}, deliveries: {complete: true, checkedAt, value: {deliveries: {...structuredClone(base.deliveries), checkedAt}}, status: {deliveries: {state: 'fresh', updatedAt: checkedAt}}}};
  if (weather) out.weather = {complete: true, checkedAt, value: {weather: {...base.weather, high: 51}}, status: {weather: {state: 'fresh', updatedAt: checkedAt}}};
  if (reminders) out.reminders = {complete: true, checkedAt, value: {reminders: structuredClone(base.reminders), upcomingReminders: []}, status: {reminders: {state: 'fresh', updatedAt: checkedAt}}};
  if (finance) out.finance = {complete: true, checkedAt, value: {finance: structuredClone(base.finance)}, status: {finance: {state: 'fresh', updatedAt: checkedAt}}};
  return out;
}
const compose = (base, sections) => composeIncrementalUpdate({baseline: base, baselineCommit: commit, sections, startedAt, now});

test('targeted weather changes keep all morning recommendations, header, exposures and other sections', () => {
  const base = fixture(), result = compose(base, checks(base, {weather: true}));
  assert.equal(result.changed, true); assert.deepEqual(result.changedSections, ['weather']);
  for (const key of ['finds', 'ideas', 'photography', 'recommendationExposures', 'reminders', 'finance', 'directories']) assert.deepEqual(result.brief[key], base[key]);
  assert.deepEqual(result.brief.status.preparation, base.status.preparation);
  assert.equal(result.brief.deliveries.checkedAt, checkedAt); assert.equal(result.brief.generatedAt, new Date(now).toISOString());
  assert.equal(base.weather.high, 48); assert.equal(base.deliveries.checkedAt, '2026-11-30T10:45:00.000Z');
});
test('timestamp-only successful checks are a true no-op, including new review status fields', () => {
  const base = fixture(), sections = checks(base, {weather: true, reminders: true, finance: true}); sections.weather.value.weather = structuredClone(base.weather);
  const result = compose(base, sections); assert.equal(result.changed, false); assert.deepEqual(result.brief, base); assert.deepEqual(result.changedSections, []);
});
test('delivered packages stay present and an explicitly changed package stage is detected', () => {
  const base = fixture(), sections = checks(base); sections.deliveries.value.deliveries.shipments.push({id: 'new-package', status: 'label-created'});
  const result = compose(base, sections); assert.deepEqual(result.changedSections, ['deliveries']); assert.equal(result.brief.deliveries.shipments[0].id, 'stable-package');
});
test('package refreshes cannot silently lose delivered parcels or their stable aliases', () => {
  const base = fixture(); base.deliveries.shipments[0].sourceIds = ['old-order-alias'];
  const sections = checks(base, {weather: true}); sections.deliveries.value.deliveries.shipments = [];
  assert.throws(() => compose(base, sections), /retained package identity/);
  sections.deliveries.value.deliveries.shipments = [{...base.deliveries.shipments[0], sourceIds: []}];
  assert.throws(() => compose(base, sections), /retained package identity/);
  sections.deliveries.value.deliveries.shipments = [{...base.deliveries.shipments[0], id: 'tracking-id', sourceIds: ['stable-package', 'old-order-alias']}];
  assert.equal(compose(base, sections).changed, true);
});
test('failed, incomplete, stale, future and pre-run checks cannot replace published data', () => {
  for (const mutate of [x => x.deliveries.complete = false, x => x.calendar.status.calendar0.state = 'unavailable', x => x.deliveries.checkedAt = '2026-11-30T12:00:00Z', x => x.calendar.checkedAt = '2026-11-30T18:00:00Z', x => x.calendar.status.calendar0.updatedAt = '2026-11-30T16:59:00Z']) {
    const base = fixture(), before = JSON.stringify(base), sections = checks(base, {weather: true}); mutate(sections);
    assert.throws(() => compose(base, sections)); assert.equal(JSON.stringify(base), before);
  }
});
test('updates require both complete personal sources and cannot start from yesterday', () => {
  const base = fixture(), sections = checks(base, {weather: true}); delete sections.calendar; assert.throws(() => compose(base, sections), /calendar and package/);
  const old = fixture(); old.day = '2026-11-29'; assert.throws(() => compose(old, checks(old, {weather: true})), /morning edition/);
});
test('unknown sections, changed recommendations or header, lost exposures and forged status are rejected', () => {
  const base = fixture(), sections = checks(base, {weather: true}); sections.finds = sections.weather; assert.throws(() => compose(base, sections), /known update sections/);
  for (const mutate of [x => x.finds[0].title = 'Renamed recommendation', x => x.ideas = [], x => x.photography.photos[0].src = 'https://example.test/new.jpg', x => x.recommendationExposures = [], x => x.status.preparation.fingerprint = 'fabricated', x => x.privateExtra = 'unexpected', x => x.finance[0].title = 'Unselected change', x => x.status.incremental.changedSections = ['finance']]) {
    const candidate = compose(base, checks(base, {weather: true})).brief; mutate(candidate);
    assert.throws(() => assertIncrementalContent(base, candidate, {baselineCommit: commit, now}));
  }
});
test('finance updates require three reviewed substantive stories and multiple publishers', () => {
  const base = fixture(), sections = checks(base, {weather: true, finance: true}); sections.finance.value.finance = sections.finance.value.finance.slice(0, 2);
  assert.throws(() => compose(base, sections), /three substantive/);
  sections.finance.value.finance = structuredClone(base.finance).map(x => ({...x, source: 'One publisher'})); assert.throws(() => compose(base, sections), /multiple finance/);
  sections.finance.value.finance = structuredClone(base.finance); delete sections.finance.value.finance[0].basis; assert.throws(() => compose(base, sections), /access disclosure/);
});
test('all configured calendars and look-ahead windows are required; shared calendars are read once', () => {
  const configuration = {urls: ['one', 'two', 'work', 'skating', 'work-alias'], lookAheadDays: 15, labels: ['One', 'Two', 'Work', 'Skating', 'Work shared']};
  const connections = {googleCalendars: [{calendarId: 'actual-one', inputIndex: 0}, {calendarId: 'actual-two', inputIndex: 1}, {calendarId: 'actual-work', inputIndex: 2}, {calendarId: 'actual-skating', inputIndex: 3}, {calendarId: 'actual-work', inputIndex: 4}]};
  const snapshot = {calendars: configuration.urls.slice(0, 4).map(input => ({input, checkedAt, windowStart: '2026-11-30', windowEnd: '2026-12-15', events: []}))};
  const input = {connections, configuration, snapshot, day: '2026-11-30', startedAt, now};
  const result = calendarSectionFromSnapshots(input); assert.equal(result.value.calendar.sourceCount, 4); assert.equal(Object.keys(result.status).length, 5); assert.equal(result.status.calendar4.label, 'Work shared');
  const missing = structuredClone(input); missing.snapshot.calendars.splice(2, 1); assert.throws(() => calendarSectionFromSnapshots(missing), /every configured/);
  const short = structuredClone(input); short.snapshot.calendars[3].windowEnd = '2026-12-14'; assert.throws(() => calendarSectionFromSnapshots(short), /look-ahead/);
  const stale = structuredClone(input); stale.snapshot.calendars[2].checkedAt = '2026-11-30T11:00:00Z'; assert.throws(() => calendarSectionFromSnapshots(stale), /fresh successful/);
  const aliasOnly = structuredClone(input); aliasOnly.snapshot.calendars[2].input = 'work-alias'; assert.equal(calendarSectionFromSnapshots(aliasOnly).value.calendar.sourceCount, 4);
  for (const key of ['windowStart','windowEnd']) {const unproven=structuredClone(input);delete unproven.snapshot.calendars[0][key];assert.throws(()=>calendarSectionFromSnapshots(unproven),/look-ahead/);}
  const duplicateIndex=structuredClone(input);duplicateIndex.connections.googleCalendars[1].inputIndex=0;assert.throws(()=>calendarSectionFromSnapshots(duplicateIndex),/share an input index/);
  const duplicateURL=structuredClone(input);duplicateURL.configuration.urls[1]='one';assert.throws(()=>calendarSectionFromSnapshots(duplicateURL),/share an input URL/);
});

test('incremental encrypted build changes only the current day and preserves prior archive bytes', async () => {
  const password = 'fixture-only-password', base = fixture(), candidate = compose(base, checks(base, {weather: true})).brief;
  const baseText = JSON.stringify(base), text = JSON.stringify(candidate), pastText = JSON.stringify({...base, day: '2026-11-29', generatedAt: '2026-11-29T11:00:00Z'});
  const oldEntries = [{day: base.day, generatedAt: base.generatedAt, file: `editions/${base.day}.enc.json`}, {day: '2026-11-29', generatedAt: '2026-11-29T11:00:00Z', file: 'editions/2026-11-29.enc.json'}];
  const encrypted = async value => JSON.stringify(await encrypt(value, password));
  const old = {'brief.enc.json': await encrypted(baseText), 'archive.enc.json': await encrypted(JSON.stringify({version: 1, editions: oldEntries})), [oldEntries[0].file]: await encrypted(baseText), [oldEntries[1].file]: await encrypted(pastText)};
  const fresh = {'brief.enc.json': await encrypted(text), 'archive.enc.json': await encrypted(JSON.stringify({version: 1, editions: [{...oldEntries[0], generatedAt: candidate.generatedAt}, oldEntries[1]]})), [oldEntries[0].file]: await encrypted(text), [oldEntries[1].file]: old[oldEntries[1].file]};
  const verify = local => assertIncrementalEdition({prepared: text, password, baselineCommit: commit, local: async path => local[path], published: async path => old[path], now});
  await verify(fresh);
  const rewritten = {...fresh, [oldEntries[1].file]: await encrypted(pastText)}; await assert.rejects(verify(rewritten), /prior encrypted archive byte/);
  const removed = {...fresh, 'archive.enc.json': await encrypted(JSON.stringify({version: 1, editions: [{...oldEntries[0], generatedAt: candidate.generatedAt}]}))}; await assert.rejects(verify(removed), /add or remove/);
  const wrongCurrent = {...fresh, [oldEntries[0].file]: old[oldEntries[0].file]}; await assert.rejects(verify(wrongCurrent), /Current-day archive/);
  const badPast = {...old, [oldEntries[1].file]: 'corrupt'}; await assert.rejects(assertIncrementalEdition({prepared: text, password, baselineCommit: commit, local: async path => fresh[path], published: async path => badPast[path], now}));
});

for (const preferenceMode of ['live','saved-preferences']) test(`CLI refuses old scans and preserves a true no-op in ${preferenceMode} mode`, async () => {
  const {mkdtemp, mkdir, cp, writeFile, readFile, symlink, rm, access} = await import('node:fs/promises');
  const {join} = await import('node:path'); const {tmpdir} = await import('node:os');
  const {fileURLToPath} = await import('node:url'); const {execFile} = await import('node:child_process'); const {promisify} = await import('node:util');
  const {PACKAGE_DISCOVERY_QUERY} = await import('../scripts/package-scan.mjs'); const {dayInZone, addDays} = await import('../scripts/lib.mjs');
  const runFile = promisify(execFile), root = fileURLToPath(new URL('..', import.meta.url)), dir = await mkdtemp(join(tmpdir(), 'morning-targeted-fixture-'));
  const save = async (path, value) => writeFile(join(dir, path), typeof value === 'string' ? value : JSON.stringify(value), {mode: 0o600});
  try {
    for (const path of ['scripts', 'src']) await cp(join(root, path), join(dir, path), {recursive: true});
    await symlink(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
    for (const path of ['config', 'public/data', 'dist/data', '.cache/fixtures', '.cache/live-verification', '.cache/publish-repo', 'bin']) await mkdir(join(dir, path), {recursive: true});
    await save('package.json', {type: 'module'});
    const time = new Date().toISOString(), day = dayInZone(new Date(), 'America/New_York'), base = fixture();
    Object.assign(base, {day, generatedAt: time, weather: {...base.weather, day}}); base.calendar.sourceCount = 4;
    delete base.status.calendar0;
    const connections = {gmail: [{account: 'one'}, {account: 'two'}], googleCalendars: Array.from({length: 4}, (_, i) => ({calendarId: `real-id-${i}`, inputIndex: i, label: `Calendar ${i}`}))};
    const configuration = {urls: ['https://example.test/a', 'https://example.test/b', 'https://example.test/work', 'https://example.test/skating'], lookAheadDays: 15};
    for (let i = 0; i < 4; i++) base.status[`calendar${i}`] = {state: 'fresh', updatedAt: time, mode: 'connected-account', label: `Calendar ${i}`};
    base.deliveries.checkedAt = time; base.deliveries.scope = 'Connected email accounts';
    const baseText = JSON.stringify(base), password = 'isolated-test-password';
    const encryptedBase = JSON.stringify(await encrypt(baseText, password));
    const userState = {version: 1, reminders: {}, packages: {}, saved: {}, history: {received: {}, completed: {}, clicked: {}}};
    const encryptedState = JSON.stringify(await encrypt(JSON.stringify(userState), password));
    await save('.cache/fixtures/current.enc.json', encryptedBase); await save('.cache/fixtures/state.json', {sha: 'b'.repeat(40), content: Buffer.from(encryptedState).toString('base64')});
    await save('config/security.local.json', {password}); await save('config/publishing.json', {repository: 'ArielOlson/morning-newsletter', branch: 'main'});
    await save('.cache/publish-state.json', {commit, edition: day, kind: 'edition'}); await save('.cache/live-verification/result.local.json', {commit, edition: day, checkedAt: time});
    await save('public/data/brief.json', baseText); await save('dist/data/brief.enc.json', encryptedBase);
    await save('config/connections.local.json', connections); await save('config/calendar.local.json', configuration); await save('config/interests.local.json', {});
    if(preferenceMode==='saved-preferences')await save('config/preference-review.local.json',{version:1,mode:preferenceMode,authorizedAt:time});
    const snapshots = timestamp => ({calendars: configuration.urls.map(input => ({input, checkedAt: timestamp, windowStart: day, windowEnd: addDays(day, 15, 'America/New_York'), events: []}))});
    const packages = timestamp => ({scanVersion: 2, checkedAt: timestamp, shipments: base.deliveries.shipments, scanAccounts: ['one', 'two'].map(account => ({account, searches: [{query: PACKAGE_DISCOVERY_QUERY, complete: true, checkedAt: timestamp, messageIds: ['message']}], readIds: ['message'], reviews: [{messageId: 'message', shipmentIds: ['stable-package']}]}))});
    await save('config/calendar-snapshot.local.json', snapshots(time)); await save('config/deliveries.local.json', packages(time));
    const gh = `#!/usr/bin/env node\nimport fs from 'node:fs';const a=process.argv.slice(2);if(a[0]!=='api')process.exit(2);if(a[1].includes('/commits/'))console.log(JSON.stringify({sha:'${commit}'}));else if(a[1].endsWith('/contents/state.enc.json?ref=main'))process.stdout.write(fs.readFileSync(process.env.FIXTURE_ROOT+'/.cache/fixtures/state.json'));else if(a[1]==='repos/ArielOlson/morning-newsletter-state')console.log(JSON.stringify({private:true,full_name:'ArielOlson/morning-newsletter-state'}));else process.exit(3);\n`;
    const git = `#!/usr/bin/env node\nimport fs from 'node:fs';const a=process.argv.slice(2);if(a[0]==='show'&&a[1]==='${commit}:dist/data/brief.enc.json')process.stdout.write(fs.readFileSync(process.env.FIXTURE_ROOT+'/.cache/fixtures/current.enc.json'));else process.exit(3);\n`;
    const pnpm = `#!/usr/bin/env node\nimport fs from 'node:fs';fs.writeFileSync(process.env.FIXTURE_ROOT+'/.cache/unexpected-pnpm','called');process.exit(99);\n`;
    for (const [name, content] of Object.entries({gh, git, pnpm})) await writeFile(join(dir, 'bin', name), content, {mode: 0o700});
    const env = {...process.env, FIXTURE_ROOT: dir, PATH: `${join(dir, 'bin')}:${process.env.PATH}`}; delete env.MORNING_SERVER_RUN_TOKEN;
    const cli = args => runFile(process.execPath, ['scripts/incremental-update-cli.mjs', ...args, '--slot', 'noon'], {cwd: dir, env, timeout: 30000});
    await cli(['start']);
    await assert.rejects(cli(['reviewed', 'chatReview']), /Lifestyle|policy/);
    const chatTime = new Date().toISOString();
    connections.preferenceChats = [{id:'fixture-chat',archived:false}];
    connections.preferenceChatProject = {projectId:'fixture-project',required:true,includeArchived:true,discoverEveryRun:true,inventoryComplete:true,inventoryObservedAt:chatTime,inventoryCoverage:{version:1,projectId:'fixture-project',method:'browser-ui',checkedAt:chatTime,active:{scope:'active',complete:true,endReached:true,steps:[{step:1,checkedAt:chatTime,chatIds:['fixture-chat']}]},archived:{scope:'archived',complete:true,endReached:true,steps:[{step:1,checkedAt:chatTime,chatIds:[]}]}}};
    await save('config/connections.local.json',connections);
    const interests=preferenceMode==='saved-preferences'?{brands:['Existing fixture preference'],checkedAt:'2020-01-01T00:00:00Z',lifestyleReviewCheckpoint:{complete:false,chats:[]}}:{lifestyleReviewCheckpoint:{projectId:'fixture-project',discoveredAt:chatTime,reviewedAt:chatTime,complete:true,chats:[{chatId:'fixture-chat',complete:true,reviewedAt:chatTime,checkpointMethod:'browser-ui',latestReviewedMessageHash:'c'.repeat(64)}]}};
    await save('config/interests.local.json',interests);
    await cli(['reviewed', preferenceMode==='saved-preferences'?'preferencesReview':'chatReview']);
    await assert.rejects(cli(['prepare', '--sections', 'calendar,deliveries']), /before this update started/);
    assert.equal(await readFile(join(dir, 'public/data/brief.json'), 'utf8'), baseText);
    const fresh = new Date().toISOString(); await save('config/calendar-snapshot.local.json', snapshots(fresh)); await save('config/deliveries.local.json', packages(fresh));
    const ready = await cli(['prepare', '--sections', 'calendar,deliveries']); assert.match(ready.stdout, /"changed":false/);
    const release = await cli(['release']); assert.match(release.stdout, /"published":false/);
    assert.equal(await readFile(join(dir, 'public/data/brief.json'), 'utf8'), baseText); assert.equal(await readFile(join(dir, 'dist/data/brief.enc.json'), 'utf8'), encryptedBase);
    assert.deepEqual(JSON.parse(await readFile(join(dir,'config/interests.local.json'),'utf8')),interests);
    await assert.rejects(access(join(dir, '.cache/unexpected-pnpm')));
    await assert.rejects(access(join(dir, '.cache/daily-run.lock')));
  } finally {await rm(dir, {recursive: true, force: true});}
});
