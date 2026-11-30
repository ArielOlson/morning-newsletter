import {assertServerPublicationLock, serverProcessIdentity, SERVER_TOKEN_ENV} from './server-runner.mjs';
import {assertServerSourceFreshness} from './server-freshness.mjs';
import {readPreferenceReviewPolicy, preferenceReviewKey, preferenceReviewFingerprint, savedPreferenceProfileFingerprint, assertCurrentPreferenceReview, recordSavedPreferenceReview} from './preference-review.mjs';
import {applyServerScheduleTiming} from './server-schedule.mjs';
import {publicationDeadline, deadlineResult} from './publication-deadline.mjs';
import {loadPreparation, digest} from './prepared-research.mjs';
import {waitForPages} from './pages-deployment.mjs';
import {runWorkflowCommand} from './workflow-command.mjs';
import {fileURLToPath} from 'node:url';
import {open, unlink, readdir, mkdir} from 'node:fs/promises';
import {dayInZone} from './lib.mjs';
import {assertPackageScan} from './package-scan.mjs';
import {assertRecommendations} from './recommendation-check.mjs';
import {recommendationHistory} from './city-history.mjs';
import {readJSON, atomicJSON, hash} from './workflow-utils.mjs';
import {fingerprintPaths, runStage} from './daily-stages.mjs';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const day = dayInZone(new Date(), 'America/New_York'), directory = `.cache/daily/${day}`, path = directory + '/run.local.json';
const args = process.argv.slice(2).filter(x => x !== '--'), command = args[0] || 'status';
if(args.includes('--prepared'))process.env.MORNING_PREPARED='1';
const usingPreparation = process.env.MORNING_PREPARED === '1';
const serverExecution = Boolean(process.env[SERVER_TOKEN_ENV]);
const execute = (program, arguments_, capture = false) => runWorkflowCommand(program, arguments_, {capture});
const reviewKeys=['calendarAttempts','chatReview','preferencesReview','financeReview','recommendationFacts','headerPhoneAndDesktop'];
const currentPreferenceReviewKey=async()=>preferenceReviewKey(await readPreferenceReviewPolicy(process.cwd()));
async function preferenceRunStart(){return serverExecution?process.env.MORNING_SERVER_SLOT_SCHEDULED_AT:(await readJSON(path,{})).morningStartedAt;}
async function reviewFingerprint(key){
 if(key==='chatReview')return day + await fingerprintPaths(['config/interests.local.json','config/connections.local.json','config/preference-review.local.json']);
 if(key==='preferencesReview')return preferenceReviewFingerprint(await readPreferenceReviewPolicy(process.cwd()))+savedPreferenceProfileFingerprint(await readJSON('config/interests.local.json'));
 if(key==='calendarAttempts')return fingerprintPaths(['config/connections.local.json','config/calendar.local.json']);
 if(key==='financeReview')return fingerprintPaths(['config/finance.local.json']);
 if(key==='recommendationFacts')return fingerprintPaths(['config/nyc-events.json','config/ideas.local.json']);
 const brief=await readJSON('public/data/brief.json');
 return hash(JSON.stringify(brief.photography)+await fingerprintPaths(['dist']));
}
async function checkReviews(keys){
 if(keys.some(key=>['chatReview','preferencesReview'].includes(key)))await assertCurrentPreferenceReview(process.cwd(),{startedAt:await preferenceRunStart()});
 const editorial=await readJSON(directory+'/editorial.local.json',{});
 for(const key of keys){
  const value=editorial[key],time=Date.parse(value?.checkedAt);
  if(serverExecution && ['chatReview','preferencesReview','financeReview','headerPhoneAndDesktop'].includes(key) && time<Date.parse(process.env.MORNING_SERVER_SLOT_SCHEDULED_AT))throw Error('Repeat the actual review after this server slot begins');
  if(!Number.isFinite(time)||time>Date.now()||dayInZone(new Date(time),'America/New_York')!==day||value?.complete!==true||value.input!==await reviewFingerprint(key))throw Error(`Finish and record ${key} for these inputs`);
 }
}
async function preflight() {
  const connections = await readJSON('config/connections.local.json');
  if(serverExecution)await assertServerSourceFreshness(process.cwd(),{day,kind:'full',scheduledAt:process.env.MORNING_SERVER_SLOT_SCHEDULED_AT});
  const packages = await readJSON('config/deliveries.local.json');
  assertPackageScan(packages, connections.gmail.map(a => a.account));
  if (Date.parse(packages.checkedAt)>Date.now() || dayInZone(new Date(packages.checkedAt), 'America/New_York') !== day) throw Error('Complete today’s package scan before preparing the edition');
  const snapshots = await readJSON('config/calendar-snapshot.local.json');
  const calendar = await readJSON('config/calendar.local.json');
  let needsCalendarAttemptRecord=false;
  for (const entry of connections.googleCalendars) {
    if(!Number.isInteger(entry.inputIndex)||!calendar.urls[entry.inputIndex])throw Error('Invalid configured calendar mapping');
    const scan = snapshots.calendars.find(x => x.input === calendar.urls[entry.inputIndex]);
    if(scan && Date.parse(scan.checkedAt)>Date.now())throw Error('Calendar check time is in the future');
    if(!scan || dayInZone(new Date(scan.checkedAt),'America/New_York')!==day)needsCalendarAttemptRecord=true;
  }
  if(needsCalendarAttemptRecord)await checkReviews(['calendarAttempts']);
  await checkReviews([await currentPreferenceReviewKey(),'financeReview', ...(usingPreparation ? [] : ['recommendationFacts'])]);
  return usingPreparation ? await loadPreparation(day) : null;
}
let lock;
try {
  if (['start','reviewed','prepare','release'].includes(command)) {
    await assertServerPublicationLock(process.cwd());
    await mkdir('.cache', {recursive:true,mode:0o700});
    lock = await open('.cache/daily-run.lock', 'wx', 0o600); await lock.writeFile(JSON.stringify(await serverProcessIdentity()));
    await assertServerPublicationLock(process.cwd());
  }
  if(command==='start'){
    const run=await readJSON(path,{version:1,day,stages:{}});
    run.morningStartedAt ||= new Date().toISOString();
    delete run.targetMinutes;
    if (serverExecution) applyServerScheduleTiming(run, process.env.MORNING_SERVER_SLOT_SCHEDULED_AT);
    else run.publicationDeadlineAt=publicationDeadline().deadlineAt;
    await atomicJSON(path,run);
    console.log(JSON.stringify({day,startedAt:run.morningStartedAt,publicationDeadlineAt:run.publicationDeadlineAt}));
  }else if(command==='reviewed'){
    const key=args[1];if(!reviewKeys.includes(key))throw Error('Unknown editorial review stage');
    let preferenceReceipt;
    if(['chatReview','preferencesReview'].includes(key)){
      if(key!==await currentPreferenceReviewKey())throw Error('Use the review required by the current preference policy');
      const startedAt=await preferenceRunStart();
      if(key==='preferencesReview')preferenceReceipt=await recordSavedPreferenceReview(process.cwd(),{startedAt});
      else await assertCurrentPreferenceReview(process.cwd(),{startedAt});
    }
    const editorial=await readJSON(directory+'/editorial.local.json',{});
    editorial[key]={...(preferenceReceipt||{}),complete:true,checkedAt:preferenceReceipt?.checkedAt||new Date().toISOString(),input:await reviewFingerprint(key)};
    await atomicJSON(directory+'/editorial.local.json',editorial);console.log(key==='preferencesReview'?'Recorded use of existing saved preferences; original evidence dates are unchanged.':'Recorded your completed review for the current inputs.');
  }else if (command === 'status') {
    console.log(JSON.stringify(await readJSON(path, {day, next: 'Scan connectors using package:queue; prepare research:plan and private editorial review, then daily prepare/release.'}), null, 2));
  } else {
    if (!['prepare','release'].includes(command)) throw Error('Use daily status, prepare or release');
    await atomicJSON(directory + '/.directory.local.json', {day});
    const preparation = await preflight();
    const source = await fingerprintPaths(['src','scripts','tests','package.json','pnpm-lock.yaml','index.html','vite.config.js']);
    const historyFiles=(await readdir('dist/data/editions')).filter(x=>x.endsWith('.enc.json')&&!x.startsWith(day)).map(x=>'dist/data/editions/'+x);
    const input = await fingerprintPaths(['config',...historyFiles,...(usingPreparation ? [`.cache/prepared/${day}/research.local.json`] : [])]);
    const stage = (name, key, work, options) => runStage(path, name, key, work, options).then(r => console.log(`${name}: ${r.reused ? 'reused verified result' : 'complete'}`));
    await stage('refresh', hash(day + source + input + (preparation ? digest(preparation.selection) : 'full-refresh')), () => execute('pnpm',['refresh']), {maxAge: 60 * 60000, outputFingerprint: () => fingerprintPaths(['public/data/brief.json'])});
    const brief = await readJSON('public/data/brief.json');
    if (brief.day !== day || brief.errors?.length) throw Error('Resolve edition source/selection failures before publishing');
    assertRecommendations(brief, (await recommendationHistory(day)).items);
    await stage('tests', source, () => execute('pnpm',['test']));
    const buildInput = hash(source + await fingerprintPaths(['public/data/brief.json','public/assets','config/photography.json']));
    await stage('build', buildInput, () => execute('pnpm',['build']), {outputFingerprint: () => fingerprintPaths(['dist'])});
    if (command === 'release') {
      await checkReviews(['headerPhoneAndDesktop']);
      // The publisher ALWAYS rereads durable state, checks freshness and reconciles the remote.
      await stage('publish', buildInput, () => execute('pnpm',['publish:newsletter']), {maxAge: 0});
      const publication = await readJSON('.cache/publish-state.json');
      const config = await readJSON('config/publishing.json');
      await stage('pages', publication.commit, () => waitForPages({
        commit:publication.commit, checkpoint:directory+'/pages-retry.local.json',
        getRun:async()=>{
          const data=JSON.parse(await execute('gh',['api',`repos/${config.repository}/actions/workflows/static.yml/runs?head_sha=${publication.commit}&per_page=5`],true));
          return data.workflow_runs.find(x=>x.head_sha===publication.commit);
        },
        failedLog:id=>execute('gh',['run','view',String(id),'--repo',config.repository,'--log-failed'],true),
        rerun:id=>execute('gh',['run','rerun',String(id),'--repo',config.repository,'--failed'],true)
      }));
      await stage('verify', hash(publication.commit + await fingerprintPaths(['dist'])), () => execute('pnpm',['verify:live']), {maxAge: 15 * 60000});
      const completed=await readJSON(path,{});
      completed.morningCompletedAt=new Date().toISOString();
      if (serverExecution) applyServerScheduleTiming(completed, process.env.MORNING_SERVER_SLOT_SCHEDULED_AT);
      else {
        completed.publicationDeadlineAt ||= publicationDeadline().deadlineAt;
        Object.assign(completed,deadlineResult(completed.publicationDeadlineAt,completed.morningCompletedAt));
      }
      if(completed.morningStartedAt)completed.morningElapsedSeconds=(Date.now()-Date.parse(completed.morningStartedAt))/1000;
      await atomicJSON(path,completed);
    }
  }
} catch (error) { console.error(error.code === 'EEXIST' ? 'A daily run is already active; inspect a stale lock before restarting.' : error.message); process.exitCode = 1; }
finally { if (lock) { await lock.close(); await unlink('.cache/daily-run.lock'); } }
