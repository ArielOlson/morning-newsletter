import assert from 'node:assert/strict';
import {calendarIdentity} from './calendar-identity.mjs';
import {decrypt} from '../src/crypto.mjs';
import {shipmentSourceIds} from '../src/shipment-matching.mjs';
import {dayInZone, calendarSnapshot, mergeCalendarPlans} from './lib.mjs';
import {digest} from './prepared-research.mjs';

export const UPDATE_SECTIONS = ['calendar', 'deliveries', 'weather', 'reminders', 'finance'];
export const UPDATE_MAX_AGE = 90 * 60_000;
const fields = {calendar: ['calendar'], deliveries: ['deliveries'], weather: ['weather'], reminders: ['reminders', 'upcomingReminders'], finance: ['finance']};
const mutable = new Set(['generatedAt', 'status', ...Object.values(fields).flat()]);
const zone = 'America/New_York';
const sorted = value => [...value].sort();

export function assertUpdateTime(timestamp, now = Date.now(), startedAt) {
  const time = Date.parse(timestamp), start = startedAt ? Date.parse(startedAt) : -Infinity;
  assert.ok(Number.isFinite(time) && time <= now && now - time <= UPDATE_MAX_AGE, 'Complete a fresh successful source check for this update');
  assert.ok(!startedAt || (Number.isFinite(start) && time >= start), 'The source was checked before this update started');
  return time;
}
export function updateSections(value = UPDATE_SECTIONS.join(',')) {
  const names = value.split(',').map(x => x.trim()).filter(Boolean);
  assert.ok(names.length && names.every(x => UPDATE_SECTIONS.includes(x)) && new Set(names).size === names.length, 'Select known update sections without duplicates');
  assert.ok(names.includes('calendar') && names.includes('deliveries'), 'Each update requires fresh complete calendar and package coverage');
  return names;
}
function validateBaseline(baseline, now) {
  assert.equal(baseline?.version, 1, 'A valid published edition is required');
  assert.equal(baseline.timezone, zone, 'Use the New York edition timezone');
  assert.equal(baseline.day, dayInZone(new Date(now), zone), 'Publish today’s full morning edition before a targeted update');
  assert.ok(baseline.status && typeof baseline.status === 'object', 'The published edition status is missing');
  assert.ok(Array.isArray(baseline.finds) && Array.isArray(baseline.ideas) && baseline.photography, 'The published morning edition is incomplete');
  assert.ok(Number.isFinite(Date.parse(baseline.generatedAt)) && Date.parse(baseline.generatedAt) <= now, 'Invalid published edition time');
  assert.ok(!baseline.errors?.length, 'Resolve the published edition’s source failures before updating it');
}
const sectionValue = (brief, name) => Object.fromEntries(fields[name].map(key => [key, brief[key]]));
// A completed scan with identical facts is recorded privately, not published just
// to replace a timestamp. Item-level evidence dates remain meaningful changes.
function meaningful(name, value) {
  const result = structuredClone(value);
  if (name === 'deliveries' && result.deliveries) delete result.deliveries.checkedAt;
  return result;
}
function statusKey(name, key) {
  return name === 'calendar' ? /^calendar\d+$/.test(key) : key === name;
}
function validateSection(name, section, baseline, now, startedAt) {
  assert.equal(section?.complete, true, `Incomplete ${name} check cannot replace published facts`);
  assertUpdateTime(section.checkedAt, now, startedAt);
  assert.deepEqual(sorted(Object.keys(section.value || {})), sorted(fields[name]), `Unexpected fields in ${name} update`);
  assert.ok(section.status && Object.keys(section.status).length, `Record the ${name} source status`);
  for (const [key, status] of Object.entries(section.status)) {
    assert.ok(statusKey(name, key), `Unexpected ${name} status key`);
    assert.equal(status.state, 'fresh', `A failed ${name} check cannot be marked fresh`);
    assertUpdateTime(status.updatedAt, now, startedAt);
  }
  if (name === 'weather') assert.equal(section.value.weather?.day, baseline.day, 'Weather belongs to another day');
  if (name === 'calendar') {
    assert.equal(section.value.calendar?.state, 'fresh', 'Calendar coverage must be complete');
    assert.ok(Array.isArray(section.value.calendar.events), 'Invalid calendar events');
  }
  if (name === 'deliveries') {
    assert.equal(section.value.deliveries?.state, 'fresh', 'Package coverage must be fresh');
    assert.ok(Array.isArray(section.value.deliveries.shipments), 'Invalid packages');
    assertUpdateTime(section.value.deliveries.checkedAt, now, startedAt);
    const retained = new Set(section.value.deliveries.shipments.flatMap(shipmentSourceIds));
    assert.ok((baseline.deliveries?.shipments || []).flatMap(shipmentSourceIds).every(id => retained.has(id)), 'Preserve every retained package identity, including delivered packages and aliases');
  }
  if (name === 'reminders') assert.ok(fields.reminders.every(key => Array.isArray(section.value[key])), 'Invalid reminder lists');
  if (name === 'finance') {
    assert.equal(section.value.finance?.length, 3, 'Keep three substantive finance stories');
    assert.ok(section.value.finance.every(x => Array.isArray(x.bullets) && x.bullets.length && x.basis), 'Finance updates require reviewed facts and access disclosure');
    assert.ok(new Set(section.value.finance.map(x => x.source)).size >= 2, 'Use multiple finance publishers');
  }
}

export function composeIncrementalUpdate({baseline, baselineCommit, sections, startedAt, now = Date.now()}) {
  validateBaseline(baseline, now);
  assert.match(baselineCommit || '', /^[a-f0-9]{40}$/, 'Use the immutable verified publication commit');
  assert.ok(Number.isFinite(Date.parse(startedAt)) && Date.parse(startedAt) <= now && dayInZone(new Date(startedAt), zone) === baseline.day, 'Start the targeted update on the current New York day');
  const names = updateSections(Object.keys(sections || {}).join(','));
  for (const name of names) validateSection(name, sections[name], baseline, now, startedAt);
  const changedSections = names.filter(name => digest(meaningful(name, sectionValue(baseline, name))) !== digest(meaningful(name, sections[name].value)));
  if (!changedSections.length) return {changed: false, changedSections: [], checkedSections: names, brief: structuredClone(baseline)};
  const brief = structuredClone(baseline);
  for (const name of names) {
    Object.assign(brief, structuredClone(sections[name].value));
    for (const key of Object.keys(brief.status)) if (statusKey(name, key)) delete brief.status[key];
    Object.assign(brief.status, structuredClone(sections[name].status));
  }
  brief.generatedAt = new Date(now).toISOString();
  brief.status.incremental = {version: 1, mode: 'same-day-update', baselineCommit, baselineGeneratedAt: baseline.generatedAt, startedAt, updatedAt: brief.generatedAt, checkedSections: names, changedSections};
  assertIncrementalContent(baseline, brief, {baselineCommit, now});
  return {changed: true, changedSections, checkedSections: names, brief};
}

export function assertIncrementalContent(baseline, candidate, {baselineCommit, now = Date.now()} = {}) {
  validateBaseline(baseline, now); validateBaseline(candidate, now);
  assert.equal(candidate.day, baseline.day, 'A targeted update cannot create a new day');
  for (const key of new Set([...Object.keys(baseline), ...Object.keys(candidate)])) {
    if (!mutable.has(key)) assert.deepEqual(candidate[key], baseline[key], `Targeted updates must preserve ${key}`);
  }
  const proof = candidate.status?.incremental;
  assert.equal(proof?.version, 1); assert.equal(proof?.mode, 'same-day-update');
  assert.match(proof.baselineCommit || '', /^[a-f0-9]{40}$/);
  if (baselineCommit) assert.equal(proof.baselineCommit, baselineCommit, 'The verified publication changed');
  assert.equal(proof.baselineGeneratedAt, baseline.generatedAt, 'The update uses another edition baseline');
  assert.equal(proof.updatedAt, candidate.generatedAt, 'Invalid update timestamp');
  assert.ok(Number.isFinite(Date.parse(proof.startedAt)) && Date.parse(proof.startedAt) <= now && dayInZone(new Date(proof.startedAt), zone) === baseline.day, 'Invalid targeted-update start time');
  assertUpdateTime(candidate.generatedAt, now, proof.startedAt);
  const names = updateSections((proof.checkedSections || []).join(','));
  const changed = names.filter(name => digest(meaningful(name, sectionValue(baseline, name))) !== digest(meaningful(name, sectionValue(candidate, name))));
  assert.ok(changed.length, 'Do not publish a timestamp-only update');
  assert.deepEqual(sorted(proof.changedSections || []), sorted(changed), 'The changed-section record does not match the edition');
  for (const name of UPDATE_SECTIONS) {
    if (!names.includes(name)) for (const key of fields[name]) assert.deepEqual(candidate[key], baseline[key], `Unselected ${name} facts changed`);
    else validateSection(name, {complete: true, checkedAt: candidate.generatedAt, value: sectionValue(candidate, name), status: Object.fromEntries(Object.entries(candidate.status).filter(([key]) => statusKey(name, key)))}, baseline, now, proof.startedAt);
  }
  for (const key of new Set([...Object.keys(baseline.status || {}), ...Object.keys(candidate.status || {})])) {
    if (key !== 'incremental' && !names.some(name => statusKey(name, key))) assert.deepEqual(candidate.status[key], baseline.status[key], `Targeted updates must preserve ${key} status`);
  }
  return candidate;
}

export function calendarSectionFromSnapshots({connections, configuration, snapshot, day, startedAt, now = Date.now()}) {
  assert.ok(Array.isArray(connections?.googleCalendars) && connections.googleCalendars.length, 'Configured calendars are required');
  assert.ok(Array.isArray(configuration?.urls) && configuration.urls.length, 'Calendar input mapping is required');
  const lookAheadDays = Math.min(90, Math.max(1, configuration.lookAheadDays || 14));
  const indices = new Map(), inputs = new Map();
  for (const entry of connections.googleCalendars) {
    assert.ok(Number.isInteger(entry.inputIndex) && configuration.urls[entry.inputIndex], 'Invalid configured calendar mapping');
    const identity = calendarIdentity(entry), input = configuration.urls[entry.inputIndex];
    assert.ok(!indices.has(entry.inputIndex) || indices.get(entry.inputIndex) === identity, 'Distinct calendars must not share an input index');
    assert.ok(!inputs.has(input) || inputs.get(input) === identity, 'Distinct calendars must not share an input URL');
    indices.set(entry.inputIndex, identity); inputs.set(input, identity);
  }
  const scans = new Map(), statuses = {}, events = [], covered = new Set(), times = [];
  for (const entry of connections.googleCalendars) {
    assert.ok(entry.calendarId && Number.isInteger(entry.inputIndex) && configuration.urls[entry.inputIndex], 'Invalid configured calendar mapping');
    covered.add(entry.inputIndex);
    const identity = calendarIdentity(entry);
    let scan = scans.get(identity);
    if (!scan) {
      const aliases = connections.googleCalendars.filter(x => calendarIdentity(x) === identity);
      const candidates = aliases.map(alias => calendarSnapshot(snapshot, configuration.urls[alias.inputIndex], day, new Date(now), lookAheadDays)).filter(Boolean);
      scan = candidates.filter(candidate => {
        try {assertUpdateTime(candidate.checkedAt, now, startedAt); return true;} catch {return false;}
      }).sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt))[0];
      assert.ok(scan, 'Complete every configured connected calendar scan with a fresh successful check and its full look-ahead window');
      scans.set(identity, scan);
    }
    const label = entry.label || configuration.labels?.[entry.inputIndex];
    statuses[`calendar${entry.inputIndex}`] = {state: 'fresh', updatedAt: scan.checkedAt, mode: 'connected-account', ...(label ? {label} : {})};
    events.push(...scan.events.map(event => ({...event, ...(label ? {calendarLabel: label} : {})})));
    times.push(scan.checkedAt);
  }
  assert.equal(covered.size, configuration.urls.length, 'A configured calendar input was omitted');
  return {complete: true, checkedAt: times.sort()[0], value: {calendar: {connected: true, sourceCount: scans.size, state: 'fresh', events: mergeCalendarPlans(events)}}, status: statuses};
}

// The current-day archive can change. Every earlier authenticated payload and
// every historical index entry must remain byte-for-byte/content identical.
export async function assertIncrementalEdition({prepared, password, local, published, baselineCommit, now = Date.now()}) {
  const baselineText = await decrypt(JSON.parse(await published('brief.enc.json')), password);
  const baseline = JSON.parse(baselineText), candidate = JSON.parse(prepared);
  assertIncrementalContent(baseline, candidate, {baselineCommit, now});
  assert.equal(await decrypt(JSON.parse(await local('brief.enc.json')), password), prepared, 'Build does not match the targeted update');
  const oldIndex = JSON.parse(await decrypt(JSON.parse(await published('archive.enc.json')), password));
  const nextIndex = JSON.parse(await decrypt(JSON.parse(await local('archive.enc.json')), password));
  const oldDays = oldIndex.editions?.map(x => x.day), nextDays = nextIndex.editions?.map(x => x.day);
  assert.ok(oldDays?.length && new Set(oldDays).size === oldDays.length, 'Invalid published archive index');
  assert.deepEqual(nextDays, oldDays, 'A targeted update cannot add or remove archived days');
  assert.ok(oldDays.includes(candidate.day), 'The published current-day archive is missing');
  for (const entry of oldIndex.editions) {
    assert.match(entry.day, /^\d{4}-\d{2}-\d{2}$/); assert.equal(entry.file, `editions/${entry.day}.enc.json`);
    const nextEntry = nextIndex.editions.find(x => x.day === entry.day);
    const oldBytes = await published(entry.file), newBytes = await local(entry.file);
    const oldText = await decrypt(JSON.parse(oldBytes), password);
    assert.equal(JSON.parse(oldText).day, entry.day, 'Published archive date mismatch');
    if (entry.day === candidate.day) {
      assert.equal(oldText, baselineText, 'Published current-day archive differs from its current edition');
      assert.deepEqual(nextEntry, {...entry, generatedAt: candidate.generatedAt}, 'Unexpected current-day archive metadata');
      assert.equal(await decrypt(JSON.parse(newBytes), password), prepared, 'Current-day archive does not match the targeted update');
    } else {
      assert.deepEqual(nextEntry, entry, 'Historical index metadata changed');
      assert.equal(newBytes, oldBytes, 'A targeted update must preserve every prior encrypted archive byte');
    }
  }
  assert.deepEqual(Object.fromEntries(Object.entries(nextIndex).filter(([key]) => key !== 'editions')), Object.fromEntries(Object.entries(oldIndex).filter(([key]) => key !== 'editions')), 'Archive index metadata changed');
  return candidate;
}
