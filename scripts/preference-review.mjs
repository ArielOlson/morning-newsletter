import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {atomicJSON} from './workflow-utils.mjs';
import {assertLifestyleCoverage} from './lifestyle-coverage.mjs';

export const PREFERENCE_REVIEW_POLICY_PATH = 'config/preference-review.local.json';
export const PREFERENCE_REVIEW_RECEIPT_PATH = '.cache/preferences-review.local.json';
const fail = message => { throw Object.assign(new Error(message), {code:'PREFERENCE_REVIEW_INCOMPLETE'}); };
const check = (value,message) => {if(!value)fail(message);};
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype,null].includes(Object.getPrototypeOf(value));
const stable = value => Array.isArray(value) ? value.map(stable) : plain(value) ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])) : value;
const fingerprint = value => createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
const validTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
async function json(path,fallback) {try{return JSON.parse(await readFile(path,'utf8'));}catch(error){if(error.code==='ENOENT'&&arguments.length>1)return fallback;fail('Private preference configuration is missing or invalid');}}

export function preferenceReviewPolicy(value, {now=Date.now()}={}) {
  if(value===undefined)return {version:1,mode:'live'};
  check(plain(value)&&value.version===1&&['live','saved-preferences'].includes(value.mode),'Invalid preference-review policy');
  check(Object.keys(value).every(key=>['version','mode','authorizedAt'].includes(key)),'Unexpected preference-review policy fields');
  if(value.mode==='saved-preferences'||value.authorizedAt!==undefined)check(validTime(value.authorizedAt)&&Date.parse(value.authorizedAt)<=now,'Saved-preference authorization must have its actual time');
  return {version:1,mode:value.mode,...(value.authorizedAt!==undefined?{authorizedAt:value.authorizedAt}:{})};
}
export async function readPreferenceReviewPolicy(root,{now=Date.now()}={}) {
  return preferenceReviewPolicy(await json(resolve(root,PREFERENCE_REVIEW_POLICY_PATH),undefined),{now});
}
export function preferenceReviewFingerprint(policy) {
  return fingerprint(preferenceReviewPolicy(policy,{now:Infinity}));
}
export function preferenceReviewKey(policy) {
  return preferenceReviewPolicy(policy).mode==='saved-preferences'?'preferencesReview':'chatReview';
}
export function savedPreferenceProfileFingerprint(interests,{now=Date.now()}={}) {
  check(plain(interests),'Existing saved preferences must be a private profile object');
  const arrays=['artists','teams','brands','activities','restaurants','excludedCuisines','brandUpdates','recentChatEvidence'];
  const known=[...arrays,'chatPreferences','dietaryNote','brandEvidence'];
  check(known.some(key=>Object.hasOwn(interests,key)),'Existing saved preference facts are unavailable');
  for(const key of arrays)if(Object.hasOwn(interests,key))check(Array.isArray(interests[key]),'Invalid saved preference list');
  if(Object.hasOwn(interests,'chatPreferences'))check(plain(interests.chatPreferences),'Invalid saved chat preferences');
  for(const key of ['dietaryNote','brandEvidence'])if(Object.hasOwn(interests,key))check(typeof interests[key]==='string','Invalid saved preference note');
  for(const key of ['checkedAt','chatPreferencesCheckedAt'])if(Object.hasOwn(interests,key))check(validTime(interests[key])&&Date.parse(interests[key])<=now,'Saved preference evidence has an invalid or future time');
  // Hash the complete original profile, including its original evidence dates
  // and any partial live-review checkpoint. This never modifies that source.
  return fingerprint(interests);
}
function runStart(startedAt,now) {
  check(validTime(startedAt)&&Date.parse(startedAt)<=now,'Start the run before checking saved preferences');
  return Date.parse(startedAt);
}
export function createSavedPreferenceReview({policy,interests,startedAt,now=Date.now()}) {
  policy=preferenceReviewPolicy(policy,{now});check(policy.mode==='saved-preferences','Live mode requires actual Lifestyle message coverage');runStart(startedAt,now);
  return {version:1,mode:'saved-preferences',policyFingerprint:preferenceReviewFingerprint(policy),profileFingerprint:savedPreferenceProfileFingerprint(interests,{now}),checkedAt:new Date(now).toISOString(),sourceCheckedAt:interests.checkedAt??null,liveChatReviewSkipped:true};
}
export function assertPreferenceReview({policy,connections,interests,receipt,startedAt,now=Date.now()}) {
  policy=preferenceReviewPolicy(policy,{now});
  if(policy.mode==='live')return {mode:'live',...assertLifestyleCoverage({connections,interests,startedAt,now})};
  const start=runStart(startedAt,now),profileFingerprint=savedPreferenceProfileFingerprint(interests,{now});
  check(plain(receipt)&&receipt.version===1&&receipt.mode==='saved-preferences'&&receipt.liveChatReviewSkipped===true,'Check the existing saved preferences for this run');
  check(receipt.policyFingerprint===preferenceReviewFingerprint(policy),'Preference-review authorization changed; check it again');
  check(receipt.profileFingerprint===profileFingerprint,'Saved preferences changed; check the current profile again');
  check(validTime(receipt.checkedAt)&&Date.parse(receipt.checkedAt)>=Math.max(start,Date.parse(policy.authorizedAt))&&Date.parse(receipt.checkedAt)<=now,'The saved-preference use check must belong to this run');
  check(receipt.sourceCheckedAt===(interests.checkedAt??null),'Keep the original saved-preference evidence time');
  return {mode:'saved-preferences',checkedAt:receipt.checkedAt,sourceCheckedAt:receipt.sourceCheckedAt,liveChatReviewSkipped:true};
}
export async function assertCurrentPreferenceReview(root,{startedAt,now=Date.now()}={}) {
  const policy=await readPreferenceReviewPolicy(root,{now}),interests=await json(resolve(root,'config/interests.local.json'));
  return assertPreferenceReview({policy,interests,startedAt,now,...(policy.mode==='live'?{connections:await json(resolve(root,'config/connections.local.json'))}:{receipt:await json(resolve(root,PREFERENCE_REVIEW_RECEIPT_PATH),null)})});
}
export async function recordSavedPreferenceReview(root,{startedAt,now=Date.now()}={}) {
  const receipt=createSavedPreferenceReview({policy:await readPreferenceReviewPolicy(root,{now}),interests:await json(resolve(root,'config/interests.local.json')),startedAt,now});
  await atomicJSON(resolve(root,PREFERENCE_REVIEW_RECEIPT_PATH),receipt);return receipt;
}
