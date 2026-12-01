import assert from 'node:assert/strict';
import {DateTime} from 'luxon';

export const SERVER_ZONE = 'America/New_York';
export const SERVER_SLOTS = Object.freeze([
  {id: 'morning', kind: 'full', hour: 5, minute: 30, graceMinutes: 120},
  {id: 'noon', kind: 'update', hour: 12, minute: 0, graceMinutes: 60},
  {id: 'evening', kind: 'update', hour: 17, minute: 0, graceMinutes: 60}
]);
export function slotsForDay(day) {
  const date = DateTime.fromISO(day, {zone: SERVER_ZONE});
  assert.ok(date.isValid && date.toISODate() === day, 'Invalid server schedule day');
  return SERVER_SLOTS.map(slot => {
    const at = date.set({hour: slot.hour, minute: slot.minute, second: 0, millisecond: 0});
    return {...slot, day, key: `${day}/${slot.id}`, scheduledAt: at.toUTC().toISO(), expiresAt: at.plus({minutes: slot.graceMinutes}).toUTC().toISO()};
  });
}
export function currentSlot(now = Date.now()) {
  const day = DateTime.fromMillis(now, {zone: SERVER_ZONE}).toISODate();
  return slotsForDay(day).find(slot => now >= Date.parse(slot.scheduledAt) && now < Date.parse(slot.expiresAt)) || null;
}
export function nextSlot(now = Date.now()) {
  const local = DateTime.fromMillis(now, {zone: SERVER_ZONE});
  return [...slotsForDay(local.toISODate()), ...slotsForDay(local.plus({days: 1}).toISODate())].find(slot => Date.parse(slot.scheduledAt) > now);
}
export function isVerificationPhase(phase) {
  return phase === 'verify' || phase === 'verify-published';
}
export function shouldLaunch(slot, journal, now = Date.now()) {
  if (!slot || now < Date.parse(slot.scheduledAt)) return false;
  const withinLaunchWindow = now < Date.parse(slot.expiresAt);
  if (!journal) return withinLaunchWindow;
  assert.equal(journal.key, slot.key, 'Slot journal belongs to another date');
  if (journal.status === 'waiting') return withinLaunchWindow && now >= Date.parse(journal.retryAt);
  return journal.status === 'retry-pending' && journal.attempts === 1 && now >= Date.parse(journal.retryAt) && (isVerificationPhase(journal.phase) ? now < Date.parse(journal.deadlineAt) : withinLaunchWindow);
}
const systemdQuote = value => '"' + String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('%', '%%').replaceAll('$', '$$') + '"';
const xml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
export function schedulerProfiles({workspace, node, path}) {
  for (const value of [workspace, node, path]) assert.ok(typeof value === 'string' && value && !/[\r\n\0]/.test(value), 'Invalid scheduler path');
  assert.ok(workspace.startsWith('/') && node.startsWith('/'), 'Scheduler requires absolute paths');
  const runner = workspace + '/scripts/server-runner.mjs';
  // These are inert templates. Installation/enabling is deliberately a separate operation.
  return {
    'morning-newsletter.service': `[Unit]\nDescription=Morning Edit server schedule tick\nAfter=network-online.target\nWants=network-online.target\n\n[Service]\nType=oneshot\nWorkingDirectory=${workspace.replaceAll('%', '%%')}\nEnvironment=${systemdQuote('PATH=' + path)}\nUMask=0077\nExecStart=${systemdQuote(node)} ${systemdQuote(runner)} tick\nTimeoutStartSec=5h\nKillMode=control-group\nStandardOutput=null\nStandardError=null\n`,
    'morning-newsletter.timer': '[Unit]\nDescription=Check Morning Edit New York schedule each minute\n\n[Timer]\nOnCalendar=*-*-* *:*:00\nAccuracySec=1s\nPersistent=false\nUnit=morning-newsletter.service\n\n[Install]\nWantedBy=timers.target\n',
    'com.ariel.morning-newsletter.plist': `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n<key>Label</key><string>com.ariel.morning-newsletter</string>\n<key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(runner)}</string><string>tick</string></array>\n<key>WorkingDirectory</key><string>${xml(workspace)}</string>\n<key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(path)}</string></dict>\n<key>StartInterval</key><integer>60</integer>\n<key>RunAtLoad</key><false/>\n<key>Umask</key><integer>63</integer>\n<key>StandardOutPath</key><string>/dev/null</string>\n<key>StandardErrorPath</key><string>/dev/null</string>\n</dict></plist>\n`
  };
}

export function applyServerScheduleTiming(run, scheduledAt) {
  const when = DateTime.fromISO(scheduledAt || '', {setZone: true}).setZone(SERVER_ZONE);
  assert.ok(when.isValid && when.hour === 5 && when.minute === 30 && when.second === 0, 'Invalid full-edition server start');
  assert.equal(when.toISODate(), run.day, 'Server start belongs to another day');
  delete run.publicationDeadlineAt; delete run.publishedBeforeDeadline; delete run.lateSeconds;
  run.execution = 'home-server'; run.scheduledStartAt = when.toUTC().toISO(); run.scheduleTimezone = SERVER_ZONE;
  return run;
}
