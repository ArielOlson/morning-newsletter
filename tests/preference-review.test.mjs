import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,stat,cp,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {preferenceReviewPolicy,readPreferenceReviewPolicy,preferenceReviewFingerprint,savedPreferenceProfileFingerprint,createSavedPreferenceReview,assertPreferenceReview,assertCurrentPreferenceReview,recordSavedPreferenceReview} from '../scripts/preference-review.mjs';
const startedAt='2026-11-30T17:00:00Z',now=Date.parse('2026-11-30T17:10:00Z');
const policy={version:1,mode:'saved-preferences',authorizedAt:'2026-11-29T12:00:00Z'};
const profile=()=>({brands:['Existing brand'],activities:[],checkedAt:'2026-10-01T12:00:00Z',recentChatEvidence:[{fact:'Previously saved fact',checkedAt:'2026-10-01T11:00:00Z'}],lifestyleReviewCheckpoint:{complete:false,reviewedAt:'2026-11-29T12:00:00Z',chats:[]}});
const saved=()=>{const interests=profile();return {policy,interests,startedAt,now,receipt:createSavedPreferenceReview({policy,interests,startedAt,now})};};
test('absent policy requires live coverage; invalid authorization does not permit fallback',()=>{
 assert.deepEqual(preferenceReviewPolicy(undefined,{now}),{version:1,mode:'live'});
 for(const value of [null,{version:1,mode:'saved-preferences'},{...policy,authorizedAt:'2099-01-01T00:00:00Z'},{...policy,mode:'skip'},{...policy,extra:true}])assert.throws(()=>preferenceReviewPolicy(value,{now}),{code:'PREFERENCE_REVIEW_INCOMPLETE'});
 assert.throws(()=>assertPreferenceReview({interests:profile(),startedAt,now}),{code:'LIFESTYLE_COVERAGE_INCOMPLETE'});
 assert.notEqual(preferenceReviewFingerprint(policy),preferenceReviewFingerprint({version:1,mode:'live'}));
});
test('saved mode records current use without changing or refreshing original profile evidence',()=>{
 const value=saved(),before=JSON.stringify(value.interests),result=assertPreferenceReview(value);
 assert.deepEqual(result,{mode:'saved-preferences',checkedAt:new Date(now).toISOString(),sourceCheckedAt:'2026-10-01T12:00:00Z',liveChatReviewSkipped:true});
 assert.equal(JSON.stringify(value.interests),before);assert.equal(value.interests.lifestyleReviewCheckpoint.complete,false);
 assert.equal('chatReview' in value.receipt,false);assert.equal('complete' in value.receipt,false);
 assert.equal(JSON.stringify(value.receipt).includes('Existing brand'),false);
});
test('saved use receipts reject missing, stale, changed and future evidence',()=>{
 for(const mutate of [x=>delete x.receipt,x=>x.receipt.checkedAt='2026-11-30T16:59:00Z',x=>x.receipt.checkedAt='2099-01-01T00:00:00Z',x=>x.receipt.profileFingerprint='0'.repeat(64),x=>x.receipt.policyFingerprint='0'.repeat(64),x=>x.receipt.sourceCheckedAt=x.receipt.checkedAt,x=>x.interests.brands.push('new fact'),x=>x.receipt.liveChatReviewSkipped=false]){
  const value=saved();mutate(value);assert.throws(()=>assertPreferenceReview(value),{code:'PREFERENCE_REVIEW_INCOMPLETE'});
 }
});
test('explicitly returning to live mode restores full Lifestyle coverage requirement',()=>{
 const value=saved();value.policy={version:1,mode:'live'};
 assert.throws(()=>assertPreferenceReview(value),{code:'LIFESTYLE_COVERAGE_INCOMPLETE'});
 assert.throws(()=>createSavedPreferenceReview(value),{code:'PREFERENCE_REVIEW_INCOMPLETE'});
});
test('saved profile must exist with recognized valid fields, but optional facts and old partial reviews are preserved',()=>{
 for(const value of [null,[],{}, {brands:'wrong'}, {brands:[],checkedAt:'2099-01-01T00:00:00Z'}, {chatPreferences:[]}])assert.throws(()=>savedPreferenceProfileFingerprint(value,{now}),{code:'PREFERENCE_REVIEW_INCOMPLETE'});
 const interests={activities:[],lifestyleReviewCheckpoint:{complete:false}};
 const receipt=createSavedPreferenceReview({policy,interests,startedAt,now});assert.equal(receipt.sourceCheckedAt,null);
 assert.equal(assertPreferenceReview({policy,interests,receipt,startedAt,now}).mode,'saved-preferences');
});
test('root-aware review uses only the authorized saved mode and keeps private receipts restricted',async t=>{
 const root=await mkdtemp(join(tmpdir(),'preference-policy-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await mkdir(join(root,'config'));assert.equal((await readPreferenceReviewPolicy(root,{now})).mode,'live');
 await writeFile(join(root,'config/preference-review.local.json'),JSON.stringify(policy));
 const text=JSON.stringify(profile());await writeFile(join(root,'config/interests.local.json'),text);
 await assert.rejects(assertCurrentPreferenceReview(root,{startedAt,now}),{code:'PREFERENCE_REVIEW_INCOMPLETE'});
 const receipt=await recordSavedPreferenceReview(root,{startedAt,now});assert.equal(receipt.liveChatReviewSkipped,true);
 assert.equal((await assertCurrentPreferenceReview(root,{startedAt,now})).mode,'saved-preferences');
 assert.equal(await readFile(join(root,'config/interests.local.json'),'utf8'),text);
 assert.equal((await stat(join(root,'.cache/preferences-review.local.json'))).mode&0o777,0o600);
 await writeFile(join(root,'config/preference-review.local.json'),'{');await assert.rejects(readPreferenceReviewPolicy(root,{now}),{code:'PREFERENCE_REVIEW_INCOMPLETE'});
});
test('daily CLI writes only preferencesReview in saved mode and leaves partial chat coverage untouched',async t=>{
 const root=fileURLToPath(new URL('..',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'daily-preferences-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 for(const name of ['scripts','src'])await cp(join(root,name),join(dir,name),{recursive:true});await symlink(join(root,'node_modules'),join(dir,'node_modules'),'dir');
 await mkdir(join(dir,'config'));await writeFile(join(dir,'package.json'),'{"type":"module"}');
 await writeFile(join(dir,'config/preference-review.local.json'),JSON.stringify({...policy,authorizedAt:new Date(Date.now()-60000).toISOString()}));
 const text=JSON.stringify(profile());await writeFile(join(dir,'config/interests.local.json'),text);
 const env={...process.env};delete env.MORNING_SERVER_RUN_TOKEN;delete env.MORNING_SERVER_SLOT_SCHEDULED_AT;
 const cli=args=>promisify(execFile)(process.execPath,['scripts/daily-runner.mjs',...args],{cwd:dir,env,timeout:30000});
 const start=await cli(['start']),day=JSON.parse(start.stdout).day;
 await assert.rejects(cli(['reviewed','chatReview']),/current preference policy/);
 await cli(['reviewed','preferencesReview']);
 const reviews=JSON.parse(await readFile(join(dir,`.cache/daily/${day}/editorial.local.json`),'utf8'));
 assert.equal(reviews.preferencesReview.mode,'saved-preferences');assert.equal(reviews.preferencesReview.liveChatReviewSkipped,true);assert.equal('chatReview' in reviews,false);
 assert.equal(await readFile(join(dir,'config/interests.local.json'),'utf8'),text);
});
