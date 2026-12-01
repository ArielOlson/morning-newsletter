import {readFile} from 'node:fs/promises';
import {readGitHubJSON} from './github-read.mjs';
import {decrypt} from '../src/crypto.mjs';
import {validState,syncRepo} from '../src/sync.mjs';
import {historyId} from '../src/history.mjs';
const stateError = (code, message) => Object.assign(new Error(message), {code});
// Each call reads the private repository again, including immediately before publication.
export async function readRecommendationState({retry = true, readGitHub = readGitHubJSON, readSecurity = readFile} = {}) {
 const endpoint = 'repos/' + syncRepo;
 const repo = await readGitHub(endpoint, {retry});
 if (repo?.private !== true || repo.full_name !== syncRepo) {
  throw stateError('STATE_REPOSITORY_INVALID', 'The saved choices repository did not pass its identity and privacy check.');
 }
 const file = await readGitHub(endpoint + '/contents/state.enc.json?ref=main', {retry});
 if (file?.type !== 'file' || file.encoding !== 'base64' || !/^[a-f0-9]{40}$/.test(file.sha) || typeof file.content !== 'string' || !file.content) {
  throw stateError('STATE_INVALID', 'GitHub returned incomplete metadata for the encrypted saved choices.');
 }
 let password;
 try {
  ({password} = JSON.parse(await readSecurity('config/security.local.json', 'utf8')));
  if (typeof password !== 'string' || !password.length) throw new Error();
 } catch {
  throw stateError('STATE_CONFIG_INVALID', 'The server could not read the newsletter encryption configuration.');
 }
 try {
  const envelope = JSON.parse(atob(file.content));
  const state = validState(JSON.parse(await decrypt(envelope, password)));
  return {state, checkedAt: new Date().toISOString(), sha: file.sha};
 } catch {
  throw stateError('STATE_INVALID', 'The encrypted saved choices could not be decrypted and validated.');
 }
}
export async function eligibleRecommendations(items,state){
 const exclusions=Object.values(state.recommendationExclusions||{}).filter(x=>x?.active!==false);
 const normalized=s=>String(s||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const result=[];
 for(const item of items){
  if(state.history.completed[await historyId('idea',item.id)])continue;
  const title=normalized(item.title);
  if(exclusions.some(x=>(x.ids||[]).includes(item.id)||(x.urls||[]).some(u=>item.url?.split(/[?#]/)[0].replace(/\/$/,'')===u.split(/[?#]/)[0].replace(/\/$/,''))||(x.phrases||[]).some(p=>normalized(p)&&title.includes(normalized(p)))))continue;
  result.push(item);
 }
 return result;
}
