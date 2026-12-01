import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, writeFile, readFile, rm, stat, realpath, readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {DateTime} from 'luxon';
import {SERVER_TOKEN_ENV, SERVER_LOCK, serverStatus, serverProcessIdentity, quarantineDeadLock, hostIdentity, requirementsIdentity, validateServerConfig, assertReadiness, assertServerPublicationLock, acquireServerLock, validateAgentResult, assertUpdateIdentity, captureBaseline, assertHistoricalArchives, codexArguments, serverPromptFor, transientFailure, runProcess, tick as runTick} from '../scripts/server-runner.mjs';
import {readPreferenceReviewPolicy, preferenceReviewFingerprint, preferenceReviewKey, recordSavedPreferenceReview} from '../scripts/preference-review.mjs';
import {assertServerSourceFreshness} from '../scripts/server-freshness.mjs';
import {PACKAGE_DISCOVERY_QUERY} from '../scripts/package-scan.mjs';
import {slotsForDay} from '../scripts/server-schedule.mjs';
const digest = value => createHash('sha256').update(value).digest('hex');
const write = async (root,path,value) => { await mkdir(dirname(join(root,path)),{recursive:true}); await writeFile(join(root,path),typeof value==='string'?value:JSON.stringify(value)); };
const read = async (root,path) => JSON.parse(await readFile(join(root,path),'utf8'));
const goodConfig = () => ({version:1,enabled:true,timezone:'America/New_York',codexExecutable:'/test/codex',pnpmExecutable:'/test/pnpm',morningModel:'server-tested-capable-model',morningReasoning:'high',updateModel:'gpt-6-luna',updateReasoning:'high'});
const commit1='1'.repeat(40),commit2='2'.repeat(40);
// Isolate the scheduler's startup, model and verification boundaries. The real
// targeted phase orchestration has separate command-level integration tests.
async function targetedFixture({root, review}) {
  const before = await read(root, '.cache/publish-state.json');
  await review({phase:'sources', prompt:'Review actual sources.'});
  const after = await read(root, '.cache/publish-state.json');
  return before.commit === after.commit ? 'unchanged' : 'published';
}
const tick = (root, options) => runTick(root, {targetedStages:targetedFixture, ...options});
async function fixture(t, slotId='noon') {
  const root=await realpath(await mkdtemp(join(tmpdir(),'morning-server-'))); t.after(()=>rm(root,{recursive:true,force:true}));
  const day=DateTime.now().setZone('America/New_York').minus({days:1}).toISODate(),slot=slotsForDay(day).find(x=>x.id===slotId),now=Date.parse(slot.scheduledAt)+1000;
  const connections={gmail:[{account:'one@example.test',linkId:'gmail-one'},{account:'two@example.test',linkId:'gmail-two'}],googleCalendars:[{calendarId:'one',linkId:'calendar-one',inputIndex:0},{calendarId:'two',linkId:'calendar-two',inputIndex:1},{calendarId:'work',linkId:'calendar-two',inputIndex:2},{calendarId:'lessons',linkId:'calendar-two',inputIndex:3},{calendarId:'work',linkId:'calendar-one',inputIndex:2}],preferenceChatProject:{projectId:'lifestyle',includeArchived:true,discoverEveryRun:true,required:true}};
  const calendar={urls:['https://example.test/one','https://example.test/two','https://example.test/work','https://example.test/lessons'],lookAheadDays:15};
  const required=requirementsIdentity(connections,calendar),config=goodConfig(),checkedAt=new Date(now-60000).toISOString();
  const evidencePath='.cache/server/evidence/readiness.local.json',evidenceText=JSON.stringify({testFixture:true,checkedAt});
  await write(root,evidencePath,evidenceText);
  const check={ok:true,checkedAt,evidence:{path:evidencePath,sha256:digest(evidenceText)}};
  const proof={version:1,hostId:hostIdentity(),workspace:root,activated:true,checkedAt,requirementsFingerprint:required.fingerprint,checks:{runtime:{...check},models:{...check,testedModels:[config.morningModel,config.updateModel]},gmail:{...check,accountKeys:required.accountKeys,paginationComplete:true},calendars:{...check,calendarKeys:required.calendarKeys,paginationComplete:true},lifestyle:{...check,projectKey:required.projectKey,activePaginationComplete:true,archivedPaginationComplete:true,reviewComplete:true,requiredChats:5,reviewedChats:5},github:{...check,repository:'ArielOlson/morning-newsletter',writeAccessVerified:true},encryption:{...check,currentAndAllArchivesVerified:true,durableStateReadVerified:true},unattended:{...check,personalMacRequired:false,interactiveInputRequired:false}}};
  await write(root,'config/server.local.json',config);await write(root,'config/connections.local.json',connections);await write(root,'config/calendar.local.json',calendar);await write(root,'.cache/server/readiness.local.json',proof);
  await write(root,'config/publishing.json',{repository:'ArielOlson/morning-newsletter'});await write(root,'config/security.local.json',{password:'isolated-fixture-only'});
  const brief={day,finds:[{id:'event'}],ideas:[{id:'idea'}],photography:{src:'photo.jpg'},recommendationExposures:['event','idea'],weather:{temperature:40}};
  await write(root,'public/data/brief.json',brief);await write(root,'dist/data/brief.enc.json','original encrypted current');await write(root,'dist/data/archive.enc.json','original encrypted index');
  const oldDay=DateTime.fromISO(day).minus({days:1}).toISODate();await write(root,`dist/data/editions/${oldDay}.enc.json`,'unaltered encrypted history');
  await write(root,'.cache/publish-state.json',{edition:day,commit:commit1,publishedAt:checkedAt});
  return {root,day,slot,now,proof,config,connections,calendar,brief,oldDay};
}
async function completion(f,outcome='unchanged',commit=commit1) {
  let timestamp=new Date().toISOString(); const policy=await readPreferenceReviewPolicy(f.root);
  if(policy.mode==='live'){
  const connections=structuredClone(f.connections),scope=name=>({scope:name,complete:true,pages:[{requestCursor:null,nextCursor:null,checkedAt:timestamp,chatIds:name==='active'?['one']:[]}]});
  connections.preferenceChats=[{id:'one',archived:false}];Object.assign(connections.preferenceChatProject,{inventoryComplete:true,inventoryObservedAt:timestamp,inventoryCoverage:{version:1,projectId:'lifestyle',method:'connector',checkedAt:timestamp,active:scope('active'),archived:scope('archived')}});
  await write(f.root,'config/connections.local.json',connections);
  await write(f.root,'config/interests.local.json',{lifestyleReviewCheckpoint:{projectId:'lifestyle',complete:true,discoveredAt:timestamp,reviewedAt:timestamp,chats:[{chatId:'one',complete:true,reviewedAt:timestamp,latestReviewedMessageId:'message',latestReviewedSourceDate:'2020-01-01T00:00:00Z'}]}});
  }
  if(policy.mode==='saved-preferences'){await recordSavedPreferenceReview(f.root,{startedAt:f.slot.scheduledAt});timestamp=new Date().toISOString();}
  await write(f.root,'config/calendar-snapshot.local.json',{calendars:f.calendar.urls.map(input=>({input,checkedAt:timestamp,windowStart:f.day,windowEnd:DateTime.fromISO(f.day).plus({days:15}).toISODate(),events:[]}))});
  await write(f.root,'config/finance.local.json',{checkedAt:timestamp});
  await write(f.root,'config/deliveries.local.json',{scanVersion:2,checkedAt:timestamp,shipments:[],scanAccounts:f.connections.gmail.map(x=>({account:x.account,readIds:[],reviews:[],searches:[{query:PACKAGE_DISCOVERY_QUERY,complete:true,checkedAt:timestamp,messageIds:[]}]}))});
  await write(f.root,'.cache/gmail-queue.local.json',{startedAt:f.slot.scheduledAt,completedAt:timestamp,accounts:f.connections.gmail.map(x=>({account:x.account,searches:[{complete:true,pages:[{checkedAt:timestamp}]}]}))});
  if(f.slot.kind==='update') {
    const base=`.cache/incremental/${f.day}/${f.slot.id}`;
    await write(f.root,base+'/run.local.json',{version:1,day:f.day,slot:f.slot.id,startedAt:f.slot.scheduledAt,checkedAt:timestamp,checkedSections:['calendar','deliveries','weather','reminders','finance'],changedSections:outcome==='unchanged'?[]:['weather'],baselineCommit:commit1,publishedCommit:commit,state:outcome==='unchanged'?'no-op':'complete',noPublicationNeeded:outcome==='unchanged',completedAt:timestamp});
    await write(f.root,base+'/reviews.local.json',{[preferenceReviewKey(policy)]:{complete:true,checkedAt:timestamp},financeReview:{complete:true,checkedAt:timestamp},headerPhoneAndDesktop:{complete:true,checkedAt:timestamp}});
  } else {
    await write(f.root,`.cache/daily/${f.day}/run.local.json`,{day:f.day,morningCompletedAt:timestamp,stages:Object.fromEntries(['refresh','tests','build','publish','pages','verify'].map(name=>[name,{state:'complete',input:commit}]))});
  }
}
function executor(f,{outcome='unchanged',pages='success',complete=true,live=true,changeRecommendations=false}={}) {
  const calls=[];
  const execute=async (program,args,options)=>{
    calls.push({program,args});
    if(program===f.config.pnpmExecutable && args[0] === 'daily:update') {
      assert.deepEqual(args, ['daily:update','start','--slot', f.slot.id]);
      await assertServerPublicationLock(f.root,{env:options.env});
      await write(f.root, `.cache/incremental/${f.day}/${f.slot.id}/run.local.json`,
        {version:1, day:f.day, slot:f.slot.id, startedAt:f.slot.scheduledAt, baselineCommit:commit1, state:'started'});
      return '';
    }
    if(program===f.config.codexExecutable) {
      assert.match(options.input, /actual|real/);
      const path=args[args.indexOf('--output-last-message')+1];
      const schema = JSON.parse(await readFile(args[args.indexOf('--output-schema')+1], 'utf8'));
      const result = f.slot.kind === 'update' ? {outcome:'ready', reasonCode:'READY'} :
        {outcome,day:f.day,slot:f.slot.id,reasonCode:outcome==='unchanged'?'NO_CHANGES':'READY'};
      assert.deepEqual(Object.keys(result).sort(), schema.required.slice().sort());
      await writeFile(path,JSON.stringify(result));
      if(outcome==='published') {
        const next={...f.brief,weather:{temperature:45}};if(changeRecommendations)next.ideas=[{id:'replacement'}];
        await write(f.root,'public/data/brief.json',next);await write(f.root,'.cache/publish-state.json',{edition:f.day,commit:commit2,publishedAt:new Date().toISOString()});
        await write(f.root,'dist/data/brief.enc.json','new encrypted current');await write(f.root,'dist/data/archive.enc.json','new encrypted index');
      }
      if(complete)await completion(f,outcome,outcome==='published'?commit2:commit1);
      if(outcome==='published')await write(f.root,'.cache/publish-state.json',{edition:f.day,commit:commit2,publishedAt:new Date().toISOString()});
      return '';
    }
    if(program==='gh') return JSON.stringify({workflow_runs:[{head_sha:outcome==='published'?commit2:commit1,status:'completed',conclusion:pages}]});
    assert.equal(program,f.config.pnpmExecutable);assert.deepEqual(args,['verify:live']);
    if(live)await write(f.root,'.cache/live-verification/result.local.json',{commit:outcome==='published'?commit2:commit1,edition:f.day,checkedAt:new Date().toISOString(),archives:1,plaintextURLsAbsent:3,checks:8});
    return '';
  };return {execute,calls};
}

test('scope fingerprints include both accounts, every calendar mapping, horizon and dynamic Lifestyle project', async t=>{
  const f=await fixture(t),scope=requirementsIdentity(f.connections,f.calendar);
  assert.equal(scope.accountKeys.length,2);assert.equal(scope.calendarKeys.length,4);
  assert.notEqual(requirementsIdentity(f.connections,{...f.calendar,lookAheadDays:30}).fingerprint,scope.fingerprint);
  assert.throws(()=>requirementsIdentity({...f.connections,gmail:[f.connections.gmail[0],f.connections.gmail[0]]},f.calendar));
  assert.throws(()=>requirementsIdentity({...f.connections,preferenceChatProject:{...f.connections.preferenceChatProject,includeArchived:false}},f.calendar));
});

test('activation requires actual host-bound, complete, unmodified readiness evidence',async t=>{
  const f=await fixture(t);await assertReadiness(f.root,f.config,{now:f.now});
  await assert.rejects(assertReadiness(f.root,f.config,{now:f.now,hostId:'wrong-host'}));
  for(const mutate of [p=>p.activated=false,p=>p.checks.gmail.accountKeys.pop(),p=>p.checks.calendars.calendarKeys.pop(),p=>p.checks.lifestyle.archivedPaginationComplete=false,p=>p.checks.lifestyle.reviewedChats=3,p=>p.checks.models.testedModels.pop(),p=>p.checks.unattended.personalMacRequired=true]) {
    const altered=structuredClone(f.proof);mutate(altered);await write(f.root,'.cache/server/readiness.local.json',altered);await assert.rejects(assertReadiness(f.root,f.config,{now:f.now}));
  }
  await write(f.root,'.cache/server/readiness.local.json',f.proof);await write(f.root,'.cache/server/evidence/readiness.local.json','changed');await assert.rejects(assertReadiness(f.root,f.config,{now:f.now}));
});

test('server lock excludes manual writers, parallel runs and stale-lock bypasses',async t=>{
  const f=await fixture(t);await assertServerPublicationLock(f.root,{env:{}});
  await assert.rejects(assertServerPublicationLock(f.root,{env:{[SERVER_TOKEN_ENV]:'not-owned'}}),{code:'SERVER_LOCK_MISSING'});
  const release=await acquireServerLock(f.root,{version:1,...(await serverProcessIdentity()),token:'test-token'});
  await assert.rejects(acquireServerLock(f.root,{version:1,token:'another'}),{code:'EEXIST'});
  await assert.rejects(assertServerPublicationLock(f.root,{env:{}}),{code:'SERVER_RUN_ALREADY_ACTIVE'});
  await assertServerPublicationLock(f.root,{env:{[SERVER_TOKEN_ENV]:'test-token'}});
  assert.equal((await stat(join(f.root,SERVER_LOCK))).mode&0o777,0o600);
  await release();await assertServerPublicationLock(f.root,{env:{}});
});

test('update model is explicitly smaller and invocation retains approval review without persisted transcripts',()=>{
  const config=validateServerConfig(goodConfig()),args=codexArguments(config,slotsForDay('2026-11-29')[1],'/private/workspace','/private/result');
  assert.equal(args[args.indexOf('--model')+1],'gpt-6-luna');assert.ok(args.includes('model_reasoning_effort="high"'));
  assert.ok(args.includes('--approve-for-me'));assert.ok(args.includes('--ephemeral'));
  assert.equal(args.some(s=>/dangerously|full-auto/.test(s)),false);
  assert.throws(()=>validateServerConfig({...config,updateModel:config.morningModel}));
});

test('result schema excludes raw source text and invented freeform success explanations',()=>{
  const slot=slotsForDay('2026-11-29')[0],result={outcome:'published',day:slot.day,slot:slot.id,reasonCode:'READY'};
  assert.equal(validateAgentResult(result,slot),result);
  assert.throws(()=>validateAgentResult({...result,mail:'raw private message'},slot));
  assert.throws(()=>validateAgentResult({...result,reasonCode:'PRIVATE_MAIL_BODY'},slot));
});

test('historical bytes and same-day recommendation/header identities are immutable',async t=>{
  const f=await fixture(t),baseline=await captureBaseline(f.root,f.day);
  assertUpdateIdentity(f.brief,{...f.brief,weather:{temperature:55}});
  assert.throws(()=>assertUpdateIdentity(f.brief,{...f.brief,ideas:[{id:'renamed'}]}));
  await assertHistoricalArchives(f.root,baseline);
  await write(f.root,`dist/data/editions/${f.oldDay}.enc.json`,'changed');await assert.rejects(assertHistoricalArchives(f.root,baseline));
});

test('a genuine update no-op verifies live without publishing and completed slot cannot run again',async t=>{
  const f=await fixture(t),fake=executor(f);
  assert.equal((await tick(f.root,{now:f.now,execute:fake.execute})).status,'unchanged');
  const count=fake.calls.length;assert.equal((await tick(f.root,{now:f.now+60000,execute:fake.execute})).status,'unchanged');assert.equal(fake.calls.length,count);
  assert.deepEqual(fake.calls.map(c=>c.program),[f.config.pnpmExecutable,f.config.codexExecutable,'gh',f.config.pnpmExecutable]);
  const journal=`.cache/server/runs/${f.day}/${f.slot.id}.local.json`;
  assert.equal((await stat(join(f.root,journal))).mode&0o777,0o600);
  const log=await readFile(join(f.root,'.cache/server/events.local.jsonl'),'utf8');assert.equal(/example\.test|test-token|raw private|photo\.jpg/.test(log),false);
});

test('a published claim requires completed workflow artifacts and independent Pages/live success',async t=>{
  for(const options of [{complete:false},{pages:'failure'},{live:false},{changeRecommendations:true}]) {
    await t.test(JSON.stringify(options),async t=>{const f=await fixture(t),fake=executor(f,{outcome:'published',...options});assert.equal((await tick(f.root,{now:f.now,execute:fake.execute})).status,'blocked');});
  }
});

test('full morning success requires the daily release and independent exact-commit verification',async t=>{
  const f=await fixture(t,'morning'),fake=executor(f,{outcome:'published'});
  assert.equal((await tick(f.root,{now:f.now,execute:fake.execute})).status,'verified');
  assert.equal(fake.calls[0].args[fake.calls[0].args.indexOf('--model')+1],f.config.morningModel);
});

test('noon will never manufacture a missing daily edition or bypass another publisher',async t=>{
  const f=await fixture(t);await write(f.root,'.cache/publish-state.json',{edition:'2000-01-01',commit:commit1});let calls=0;
  assert.equal((await tick(f.root,{now:f.now,execute:async()=>{calls++;}})).reasonCode,'TODAYS_EDITION_MISSING');assert.equal(calls,0);
  const busy=await fixture(t);await write(busy.root,'.cache/publication-run.lock',await serverProcessIdentity());assert.equal((await tick(busy.root,{now:busy.now,execute:async()=>{calls++;}})).status,'busy');assert.equal(calls,0);
});

test('transport classification does not turn Gmail quotas or arbitrary source text into wrapper retries',async()=>{
  assert.equal(transientFailure('error: unexpected status 503'),true);assert.equal(transientFailure('error: stream disconnected'),true);
  assert.equal(transientFailure('RATE_LIMIT_EXCEEDED'),false);assert.equal(transientFailure('email mentions connection reset'),false);
  await assert.rejects(runProcess(process.execPath,['-e','process.stderr.write("private email content");process.exit(1)'],{killGraceMs:50}),{message:'PROCESS_FAILED'});
  await assert.rejects(runProcess(process.execPath,['-e','setInterval(()=>{},1000)'],{timeout:20,killGraceMs:50}),{code:'RUNTIME_LIMIT'});
});


test('a transient verification failure retries verification once without rerunning the model or republishing',async t=>{
  const f=await fixture(t),fake=executor(f),realExecute=fake.execute;let pagesCalls=0;
  t.mock.timers.enable({apis:['Date'],now:f.now});
  const execute=async(program,args,options)=>{
    if(program==='gh'&&pagesCalls++===0) throw Object.assign(Error('transport'),{code:'TRANSIENT_TRANSPORT'});
    return realExecute(program,args,options);
  };
  assert.equal((await tick(f.root,{now:f.now,execute})).status,'retry-pending');
  assert.equal(fake.calls.filter(c=>c.program===f.config.codexExecutable).length,1);
  t.mock.timers.tick(60000);
  assert.equal((await tick(f.root,{now:Date.now(),execute})).status,'unchanged');
  assert.equal(fake.calls.filter(c=>c.program===f.config.codexExecutable).length,1);
  const journal=await read(f.root,`.cache/server/runs/${f.day}/${f.slot.id}.local.json`);
  assert.equal(journal.attempts,2);assert.equal('brief' in journal.baseline,false);
});

test('browser connection is invocation-specific and uses the server runtime path',()=>{
  const config={...goodConfig(),lifestyleBrowserMcp:true},args=codexArguments(config,slotsForDay('2026-11-29')[1],'/home/mac/morning-newsletter','/private/result');
  assert.ok(args.includes('mcp_servers.lifestyle_browser.command='+JSON.stringify(process.execPath)));
  assert.ok(args.includes('mcp_servers.lifestyle_browser.args=["/home/mac/morning-newsletter/scripts/server-browser.mjs","mcp"]'));
});


test('only provably dead same-host locks are quarantined, never live or unbound owners',async t=>{
  const f=await fixture(t),identity=await serverProcessIdentity();
  await write(f.root,'.cache/daily-run.lock',{...identity,pid:2147483647});
  assert.equal(await quarantineDeadLock(f.root,'.cache/daily-run.lock'),'recovered');
  assert.equal((await readdir(join(f.root,'.cache/server/quarantined-locks'))).length,1);
  await write(f.root,'.cache/daily-run.lock',identity);assert.equal(await quarantineDeadLock(f.root,'.cache/daily-run.lock'),'active');
  await write(f.root,'.cache/daily-run.lock',{pid:2147483647});assert.equal(await quarantineDeadLock(f.root,'.cache/daily-run.lock'),'unverifiable');
  const result=await tick(f.root,{now:f.now,execute:async()=>assert.fail('must not launch')});
  assert.equal(result.status,'blocked');assert.equal(result.reasonCode,'LOCK_REQUIRES_REVIEW');
});

test('an expired launch window does not cancel a single verify-only retry or extend its deadline',async t=>{
  const f=await fixture(t),fake=executor(f);let pages=0;
  const late=Date.parse(f.slot.expiresAt)-10000;t.mock.timers.enable({apis:['Date'],now:late});
  const execute=async(program,args,options)=>{
    if(program==='gh'&&pages++===0){t.mock.timers.tick(20000);throw Object.assign(Error('transient'),{code:'TRANSIENT_TRANSPORT'});}
    return fake.execute(program,args,options);
  };
  assert.equal((await tick(f.root,{now:Date.now(),execute})).status,'retry-pending');
  const path=`.cache/server/runs/${f.day}/${f.slot.id}.local.json`,first=await read(f.root,path);
  t.mock.timers.tick(60000);assert.ok(Date.now()>Date.parse(f.slot.expiresAt));
  assert.equal((await tick(f.root,{now:Date.now(),execute})).status,'unchanged');
  const after=await read(f.root,path);assert.equal(after.deadlineAt,first.deadlineAt);assert.equal(fake.calls.filter(c=>c.program===f.config.codexExecutable).length,1);
});

test('missed slots get an actionable receipt without replaying content work',async t=>{
  const f=await fixture(t),late=Date.parse(f.slot.expiresAt)+1;let calls=0;
  assert.equal((await tick(f.root,{now:late,execute:async()=>{calls++;}})).status,'missed');
  const receipt=await read(f.root,`.cache/server/runs/${f.day}/${f.slot.id}.local.json`);
  assert.equal(receipt.status,'missed');assert.equal(receipt.reasonCode,'SCHEDULE_WINDOW_MISSED');assert.equal(calls,0);
});

test('an orphaned running slot is reported blocked instead of remaining silently running',async t=>{
  const f=await fixture(t),path=`.cache/server/runs/${f.day}/${f.slot.id}.local.json`;
  await write(f.root,path,{version:1,key:f.slot.key,day:f.day,slot:f.slot.id,status:'running',phase:'agent',attempts:1});
  const result=await tick(f.root,{now:f.now,execute:async()=>assert.fail('must not duplicate a possibly published run')});
  assert.equal(result.status,'blocked');assert.equal((await read(f.root,path)).reasonCode,'INTERRUPTED_RUN');
});

test('before-publication guard rejects code edits and fabricated past archives',async t=>{
  for(const change of ['code','archive'])await t.test(change,async t=>{
    const f=await fixture(t),fake=executor(f);let rejected=false;
    const execute=async(program,args,options)=>{
      if(program===f.config.codexExecutable){
        if(change==='code')await write(f.root,'scripts/altered-guard.mjs','changed');
        else await write(f.root,'dist/data/editions/2000-01-01.enc.json','fabricated history');
        await assert.rejects(assertServerPublicationLock(f.root,{env:options.env}));rejected=true;
      }
      return fake.execute(program,args,options);
    };
    assert.equal((await tick(f.root,{now:f.now,execute})).status,'blocked');assert.equal(rejected,true);
  });
});

test('same-day source timestamps cannot hide pre-slot searches, incomplete Lifestyle review or stale calendars',async t=>{
  const f=await fixture(t,'morning');await completion(f);await assertServerSourceFreshness(f.root,f.slot);
  const old=new Date(Date.parse(f.slot.scheduledAt)-1).toISOString();
  for(const [path,mutate] of [
    ['.cache/gmail-queue.local.json',x=>x.startedAt=old],
    ['.cache/gmail-queue.local.json',x=>x.accounts[0].searches[0].pages[0].checkedAt=old],
    ['config/calendar-snapshot.local.json',x=>x.calendars[3].checkedAt=old],
    ['config/interests.local.json',x=>x.lifestyleReviewCheckpoint.chats[0].complete=false],
    ['config/finance.local.json',x=>x.checkedAt=old]
  ]){const original=await read(f.root,path),changed=structuredClone(original);mutate(changed);await write(f.root,path,changed);await assert.rejects(assertServerSourceFreshness(f.root,f.slot));await write(f.root,path,original);}
});


test('a blocked publisher cannot leave its waiting slot silently pending past the launch window',async t=>{
 const f=await fixture(t);await write(f.root,'.cache/publication-run.lock',await serverProcessIdentity());
 assert.equal((await tick(f.root,{now:f.now,execute:async()=>assert.fail('busy')})).status,'busy');
 const later=Date.parse(f.slot.expiresAt)+1;
 assert.equal((await tick(f.root,{now:later,execute:async()=>assert.fail('never replay')})).status,'missed');
 const status=await serverStatus(f.root,{now:later});assert.equal(status.needsAttention,true);assert.equal(status.notificationsConfigured,false);
 assert.equal(status.runs.find(x=>x.slot==='noon').reasonCode,'RUN_CONFLICT_WINDOW_MISSED');
});


test('before-publication controls bind secrets and configured scope while allowing fresh Lifestyle inventory',async t=>{
 for(const change of ['calendar-scope','security','publishing'])await t.test(change,async t=>{
  const f=await fixture(t),fake=executor(f);let rejected=false;
  const execute=async(program,args,options)=>{
   const value=await fake.execute(program,args,options);
   if(program===f.config.codexExecutable){
    if(change==='calendar-scope'){const next=await read(f.root,'config/connections.local.json');next.googleCalendars.pop();await write(f.root,'config/connections.local.json',next);}
    else if(change==='security')await write(f.root,'config/security.local.json',{password:'changed-fixture-only'});
    else await write(f.root,'config/publishing.json',{repository:'ArielOlson/morning-newsletter',branch:'other'});
    await assert.rejects(assertServerPublicationLock(f.root,{env:options.env}));rejected=true;
   }
   return value;
  };
  assert.equal((await tick(f.root,{now:f.now,execute})).status,'blocked');assert.equal(rejected,true);
 });
});


async function enableSavedPreferences(f){
 const policy={version:1,mode:'saved-preferences',authorizedAt:new Date(f.now-60000).toISOString()};
 const profile={artists:[],brands:['Fixture brand'],checkedAt:new Date(f.now-86400000).toISOString(),lifestyleReviewCheckpoint:{complete:false,reviewedAt:new Date(f.now-86400000).toISOString()}};
 await write(f.root,'config/preference-review.local.json',policy);await write(f.root,'config/interests.local.json',profile);
 const requirements=requirementsIdentity(f.connections,f.calendar,policy),proof=structuredClone(f.proof);proof.requirementsFingerprint=requirements.fingerprint;
 delete proof.checks.lifestyle;proof.checks.preferences={...proof.checks.runtime,mode:'saved-preferences',authorizedAt:policy.authorizedAt,policyFingerprint:preferenceReviewFingerprint(policy),profileAvailable:true,liveChatReviewSkipped:true};
 await write(f.root,'.cache/server/readiness.local.json',proof);return {policy,profile,proof};
}

test('saved-preferences readiness explicitly records the authorized skip without claiming Lifestyle completion',async t=>{
 const f=await fixture(t),{policy,proof}=await enableSavedPreferences(f);
 await assertReadiness(f.root,f.config,{now:f.now});assert.equal(proof.checks.lifestyle,undefined);
 assert.notEqual(requirementsIdentity(f.connections,f.calendar).fingerprint,requirementsIdentity(f.connections,f.calendar,policy).fingerprint);
 for(const mutate of [p=>p.checks.preferences.liveChatReviewSkipped=false,p=>p.checks.preferences.profileAvailable=false,p=>p.checks.preferences.authorizedAt='2000-01-01T00:00:00Z',p=>delete p.checks.preferences]){
  const changed=structuredClone(proof);mutate(changed);await write(f.root,'.cache/server/readiness.local.json',changed);await assert.rejects(assertReadiness(f.root,f.config,{now:f.now}));
 }
 await write(f.root,'.cache/server/readiness.local.json',proof);await rm(join(f.root,'config/interests.local.json'));await assert.rejects(assertReadiness(f.root,f.config,{now:f.now}));
});

test('saved mode removes Lifestyle MCP and requires the saved-profile use review in the prompt',()=>{
 const policy={version:1,mode:'saved-preferences',authorizedAt:'2020-01-01T00:00:00Z'},slot=slotsForDay('2026-11-29')[1];
 const args=codexArguments({...goodConfig(),lifestyleBrowserMcp:true},slot,'/home/mac/morning-newsletter','/private/result',policy);
 assert.equal(args.some(x=>x.includes('mcp_servers.lifestyle_browser')),false);
 const prompt=serverPromptFor(slot,policy);assert.match(prompt,/reviewed preferencesReview/);assert.match(prompt,/Do not review Lifestyle chats/);assert.match(prompt,/inspect-edition/);assert.equal(prompt.includes('Fully discover active and archived'),false);
});

test('saved-mode update checks current use while preserving old preference and partial chat evidence',async t=>{
 const f=await fixture(t),{profile}=await enableSavedPreferences(f),before=JSON.stringify(profile),fake=executor(f);
 assert.equal((await tick(f.root,{now:f.now,execute:fake.execute})).status,'unchanged');
 assert.equal(JSON.stringify(await read(f.root,'config/interests.local.json')),before);
 const receipt=await read(f.root,'.cache/preferences-review.local.json');assert.equal(receipt.liveChatReviewSkipped,true);assert.equal(receipt.sourceCheckedAt,profile.checkedAt);
 const status=await serverStatus(f.root);assert.equal(status.preferenceReviewMode,'saved-preferences');assert.equal(status.liveChatReviewSkipped,true);
});

test('preference authorization policy is immutable during a scheduled run',async t=>{
 const f=await fixture(t),{policy}=await enableSavedPreferences(f),fake=executor(f);let rejected=false;
 const execute=async(program,args,options)=>{
  const value=await fake.execute(program,args,options);
  if(program===f.config.codexExecutable){await write(f.root,'config/preference-review.local.json',{...policy,authorizedAt:new Date(Date.parse(policy.authorizedAt)+1).toISOString()});await assert.rejects(assertServerPublicationLock(f.root,{env:options.env}));rejected=true;}
  return value;
 };
 assert.equal((await tick(f.root,{now:f.now,execute})).status,'blocked');assert.equal(rejected,true);
});


test('outer runner finishes group escalation after an early-exiting leader closes its pipes', {skip:process.platform==='win32'}, async t=>{
 const directory=await mkdtemp(join(tmpdir(),'morning-process-tree-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const pidFile=join(directory,'descendant.pid');
 const descendant=`process.on('SIGTERM',()=>{});require('node:fs').writeFileSync(${JSON.stringify(pidFile)},String(process.pid));setInterval(()=>{},1000)`;
 const leader=`require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(descendant)}],{stdio:'ignore'});process.on('SIGTERM',()=>process.exit(0));setInterval(()=>{},1000)`;
 await assert.rejects(runProcess(process.execPath,['-e',leader],{timeout:500,killGraceMs:100}),{code:'RUNTIME_LIMIT'});
 const pid=Number(await readFile(pidFile,'utf8'));let alive=true;
 t.after(()=>{try{process.kill(pid,'SIGKILL');}catch{}});
 for(let attempt=0;attempt<20&&alive;attempt++){
  try{process.kill(pid,0);}catch(e){if(e.code!=='ESRCH')throw e;alive=false;}
  if(alive&&process.platform==='linux'){try{const status=await readFile(`/proc/${pid}/stat`,'utf8');alive=status.slice(status.lastIndexOf(')')+2).split(' ')[0]!=='Z';}catch(e){if(e.code!=='ENOENT')throw e;alive=false;}}
  if(alive)await new Promise(resolve=>setTimeout(resolve,25));
 }
 assert.equal(alive,false,'No live ignored-TERM descendant may outlive a stopped run');
});

test('a current typed startup failure retries transport once, and fails closed for access or stale evidence', async t => {
  const cases = [
    {code:'UPDATE_STATE_TRANSPORT', expected:'UPDATE_STATE_TRANSPORT', retry:true},
    {code:'UPDATE_GITHUB_ACCESS', expected:'UPDATE_GITHUB_ACCESS'},
    {code:'UPDATE_STATE_TRANSPORT', expired:true, expected:'UPDATE_START_FAILED'},
    {code:'UNKNOWN_SOURCE_TEXT', expected:'UPDATE_START_FAILED'}
  ];
  for (const scenario of cases) await t.test(JSON.stringify(scenario), async t => {
    const f = await fixture(t);
    t.mock.timers.enable({apis:['Date'], now:f.now});
    const calls = [];
    const execute = async (program, args) => {
      calls.push(args);
      assert.equal(program, f.config.pnpmExecutable);
      assert.deepEqual(args, ['daily:update','start','--slot','noon']);
      const at = new Date(Date.now() - (scenario.expired ? 1 : 0)).toISOString();
      await write(f.root, `.cache/incremental/${f.day}/noon/startup.local.json`,
        {version:1, day:f.day, slot:'noon', checkedAt:at, reasonCode:scenario.code});
      throw Object.assign(Error('private transport detail'), {code:'PROCESS_FAILED'});
    };
    const first = await tick(f.root, {now:Date.now(), execute});
    assert.equal(first.reasonCode, scenario.expected);
    assert.equal(first.status, scenario.retry ? 'retry-pending' : 'blocked');
    t.mock.timers.tick(60000);
    const second = await tick(f.root, {now:Date.now(), execute});
    assert.equal(second.status, 'blocked');
    assert.equal(calls.length, scenario.retry ? 2 : 1);
  });
});

test('a startup retry can complete within its window and cannot launch after the cutoff', async t => {
  for (const expired of [false,true]) await t.test(expired ? 'expired' : 'resumed', async t => {
    const f = await fixture(t), fake = executor(f);
    t.mock.timers.enable({apis:['Date'],now:f.now});
    let calls = 0;
    const execute = async (program,args,options) => {
      if (++calls === 1) {
        await write(f.root, `.cache/incremental/${f.day}/noon/startup.local.json`,
          {version:1, day:f.day, slot:'noon', checkedAt:new Date().toISOString(), reasonCode:'UPDATE_GITHUB_TRANSPORT'});
        throw Error('transport');
      }
      return fake.execute(program,args,options);
    };
    assert.equal((await tick(f.root,{now:Date.now(),execute})).status, 'retry-pending');
    t.mock.timers.tick(expired ? 3600000 : 60000);
    assert.equal((await tick(f.root,{now:Date.now(),execute})).status, expired ? 'blocked' : 'unchanged');
    assert.equal(fake.calls.filter(c=>c.program===f.config.codexExecutable).length, expired ? 0 : 1);
  });
});

test('a partial targeted check or a stale finance review cannot confirm a no-op', async t => {
  for (const field of ['sections','finance']) await t.test(field, async t => {
    const f = await fixture(t), fake = executor(f);
    const execute = async (program,args,options) => {
      const value = await fake.execute(program,args,options);
      if (program === f.config.codexExecutable) {
        const file = `.cache/incremental/${f.day}/noon/${field === 'sections' ? 'run' : 'reviews'}.local.json`;
        const checkpoint = await read(f.root,file);
        if (field === 'sections') checkpoint.checkedSections = ['calendar','deliveries'];
        else checkpoint.financeReview.checkedAt = new Date(Date.parse(f.slot.scheduledAt)-1).toISOString();
        await write(f.root,file,checkpoint);
      }
      return value;
    };
    assert.equal((await tick(f.root,{now:f.now,execute})).status, 'blocked');
    assert.equal(fake.calls.some(call=>call.program==='gh'), false);
  });
});

test('a review that alters controls stops before the next trusted host step', async t => {
  const f = await fixture(t), fake = executor(f);
  let reachedTrustedStep = false;
  const execute = async (program,args,options) => {
    const result = await fake.execute(program,args,options);
    if (program === f.config.codexExecutable) await write(f.root, 'scripts/unexpected.mjs', 'fixture mutation');
    return result;
  };
  const targetedStages = async ({review}) => {
    await review({phase:'sources', prompt:'Review actual sources.'});
    reachedTrustedStep = true;
    return 'unchanged';
  };
  assert.equal((await tick(f.root,{now:f.now,execute,targetedStages})).status,'blocked');
  assert.equal(reachedTrustedStep,false);
});

test('an interrupted targeted release with matching push receipts retries only verification', async t => {
  for (const scenario of ['recorded', 'prepared', 'unmatched']) await t.test(scenario, async t => {
    const mismatch = scenario === 'unmatched';
    const f = await fixture(t), fake = executor(f, {outcome:'published'});
    const late = Date.parse(f.slot.expiresAt)-10000;
    t.mock.timers.enable({apis:['Date'], now:late});
    const runFile = `.cache/incremental/${f.day}/noon/run.local.json`;
    const targetedStages = async () => {
      await completion(f,'published',commit2);
      const run = await read(f.root,runFile);
      run.state = scenario === 'prepared' ? 'prepared' : 'published';
      if (scenario === 'prepared') delete run.publishedCommit;
      run.candidateHash = mismatch ? digest('different') : digest(await readFile(join(f.root,'public/data/brief.json')));
      await write(f.root,runFile,run);
      await write(f.root,'.cache/publish-state.json',{edition:f.day,commit:commit2,kind:'incremental',baselineCommit:commit1,publishedAt:new Date().toISOString()});
      throw Object.assign(Error('release stopped'),{code:'UPDATE_RELEASE_FAILED'});
    };
    let verified = 0;
    const execute = async (program,args,options) => {
      if (args[0] === 'daily:update' && args[1] === 'release') {
        assert.deepEqual(args,['daily:update','release','--slot','noon','--verify-published',commit2]);
        const run = await read(f.root,runFile);
        await write(f.root,runFile,{...run,state:'complete',publishedCommit:commit2,completedAt:new Date().toISOString()});
        verified++;
        return '';
      }
      return fake.execute(program,args,options);
    };
    const initial = await tick(f.root,{now:Date.now(),execute,targetedStages});
    assert.equal(initial.status, mismatch ? 'blocked' : 'retry-pending');
    t.mock.timers.tick(60000);
    const final = await tick(f.root,{now:Date.now(),execute,targetedStages:async()=>assert.fail('No content replay')});
    if (!mismatch) assert.equal(final.status,'verified');
    assert.equal(verified, mismatch ? 0 : 1);
    assert.equal(fake.calls.filter(call=>call.args[1]==='start').length,1);
  });
});

test('a server restart after the push receipt recovers only the prepared candidate for that slot', async t => {
  const f = await fixture(t);
  t.mock.timers.enable({apis:['Date'], now:f.now});
  const before = await captureBaseline(f.root, f.day);
  const {brief, ...baseline} = before;
  const journal = {version:1, key:f.slot.key, day:f.day, slot:f.slot.id, kind:'update',
    attempts:1, phase:'agent', status:'running', startedAt:f.slot.scheduledAt,
    deadlineAt:new Date(f.now + 90*60000).toISOString(), baseline};
  const journalFile = `.cache/server/runs/${f.day}/noon.local.json`;
  await write(f.root,journalFile,journal);
  await write(f.root,`.cache/incremental/${f.day}/noon/run.local.json`,{version:1,day:f.day,slot:'noon',
    state:'prepared', baselineCommit:commit1, candidateHash:digest(await readFile(join(f.root,'public/data/brief.json'))),
    startedAt:f.slot.scheduledAt});
  await write(f.root,'.cache/publish-state.json',{edition:f.day,kind:'incremental',baselineCommit:commit1,commit:commit2,publishedAt:new Date().toISOString()});
  await tick(f.root,{now:f.now,execute:async()=>assert.fail('No content replay')});
  const recovery = await read(f.root,journalFile);
  assert.equal(recovery.phase,'verify-published');
  assert.equal(recovery.recoveryCommit,commit2);
  assert.equal(recovery.deadlineAt,journal.deadlineAt);
});
