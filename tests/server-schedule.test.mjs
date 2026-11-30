import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {SERVER_ZONE, slotsForDay, currentSlot, nextSlot, shouldLaunch, schedulerProfiles, applyServerScheduleTiming} from '../scripts/server-schedule.mjs';

test('three New York slots follow daylight saving independently of host timezone', () => {
  assert.equal(SERVER_ZONE, 'America/New_York');
  assert.deepEqual(slotsForDay('2026-03-07').map(s => s.scheduledAt), ['2026-03-07T10:30:00.000Z','2026-03-07T17:00:00.000Z','2026-03-07T22:00:00.000Z']);
  assert.deepEqual(slotsForDay('2026-03-08').map(s => s.scheduledAt), ['2026-03-08T09:30:00.000Z','2026-03-08T16:00:00.000Z','2026-03-08T21:00:00.000Z']);
  assert.equal(slotsForDay('2026-10-31')[0].scheduledAt, '2026-10-31T09:30:00.000Z');
  assert.equal(slotsForDay('2026-11-01')[0].scheduledAt, '2026-11-01T10:30:00.000Z');
  assert.deepEqual(slotsForDay('2026-11-01').map(s => s.kind), ['full','update','update']);
});

test('missed past-day and expired slots are never replayed', () => {
  assert.equal(currentSlot(Date.parse('2026-11-02T04:59:00Z')), null);
  assert.equal(currentSlot(Date.parse('2026-11-02T10:29:59Z')), null);
  assert.equal(currentSlot(Date.parse('2026-11-02T10:30:00Z')).id, 'morning');
  assert.equal(currentSlot(Date.parse('2026-11-02T12:30:00Z')), null);
  assert.equal(currentSlot(Date.parse('2026-11-02T17:00:00Z')).id, 'noon');
  assert.equal(currentSlot(Date.parse('2026-11-02T18:00:00Z')), null);
  assert.equal(nextSlot(Date.parse('2026-11-02T23:01:00Z')).key, '2026-11-03/morning');
});

test('slot completion is idempotent and transient retries are limited to once', () => {
  const slot = slotsForDay('2026-11-02')[0], now = Date.parse(slot.scheduledAt);
  assert.equal(shouldLaunch(slot, null, now), true);
  for (const status of ['verified','unchanged','running','blocked']) assert.equal(shouldLaunch(slot, {key:slot.key,status,attempts:1}, now), false);
  const journal = {key:slot.key,status:'retry-pending',attempts:1,retryAt:new Date(now+60000).toISOString()};
  assert.equal(shouldLaunch(slot,journal,now+59999), false);
  assert.equal(shouldLaunch(slot,journal,now+60000), true);
  assert.equal(shouldLaunch(slot,{...journal,attempts:2},now+60000), false);
  assert.equal(shouldLaunch(slot,journal,Date.parse(slot.expiresAt)), false);
});

test('inert scheduler profiles do not depend on machine timezone or replay on startup', () => {
  const profiles = schedulerProfiles({workspace:'/home/mac/morning-newsletter',node:'/home/mac/.local/bin/node',path:'/home/mac/.local/bin:/usr/bin:/bin'});
  assert.match(profiles['morning-newsletter.service'], /UMask=0077/);
  assert.match(profiles['morning-newsletter.service'], /KillMode=control-group/);
  assert.match(profiles['morning-newsletter.service'], /\.local\/bin\/node.*server-runner\.mjs" tick/);
  assert.match(profiles['morning-newsletter.timer'], /Persistent=false/);
  assert.match(profiles['com.ariel.morning-newsletter.plist'], /<key>RunAtLoad<\/key><false\/>/);
  assert.throws(() => schedulerProfiles({workspace:'/tmp\nExecStart=bad',node:'/bin/node',path:'/bin'}));
});

test('05:30 is the server start, not a late completion against the old 05:00 target', () => {
  const run = {day:'2026-11-02',publicationDeadlineAt:'old',publishedBeforeDeadline:false,lateSeconds:1800};
  applyServerScheduleTiming(run,slotsForDay(run.day)[0].scheduledAt);
  assert.equal(run.execution,'home-server'); assert.equal(run.scheduledStartAt,'2026-11-02T10:30:00.000Z');
  for (const key of ['publicationDeadlineAt','publishedBeforeDeadline','lateSeconds']) assert.equal(key in run,false);
  assert.throws(() => applyServerScheduleTiming({day:run.day},slotsForDay(run.day)[1].scheduledAt));
  assert.throws(() => applyServerScheduleTiming({day:'2026-11-03'},slotsForDay(run.day)[0].scheduledAt));
});


test('Linux systemd validates generated units, including literal spaces in WorkingDirectory',async t=>{
 if(process.platform!=='linux'){t.skip('Requires the actual Linux systemd parser');return;}
 try{execFileSync('systemd-analyze',['--version'],{stdio:'ignore'});}catch(error){if(error.code==='ENOENT'){t.skip('systemd-analyze is unavailable');return;}throw error;}
 const root=await mkdtemp(join(tmpdir(),'morning-systemd-'));t.after(()=>rm(root,{recursive:true,force:true}));
 for(const name of ['workspace','workspace with spaces']){
  const workspace=join(root,name);await mkdir(workspace);
  const profiles=schedulerProfiles({workspace,node:process.execPath,path:process.env.PATH||'/usr/bin:/bin'});
  for(const file of ['morning-newsletter.service','morning-newsletter.timer'])await writeFile(join(root,file),profiles[file]);
  assert.doesNotThrow(()=>execFileSync('systemd-analyze',['--user','verify',join(root,'morning-newsletter.service'),join(root,'morning-newsletter.timer')],{stdio:['ignore','pipe','pipe']}));
 }
});
