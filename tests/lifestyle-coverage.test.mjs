import test from 'node:test';
import assert from 'node:assert/strict';
import {assertLifestyleCoverage} from '../scripts/lifestyle-coverage.mjs';
const startedAt = '2026-11-30T17:00:00.000Z', checkedAt = '2026-11-30T17:03:00.000Z', now = Date.parse('2026-11-30T17:10:00.000Z');
function fixture(method = 'connector') {
  const chats = [{id:'active-one',archived:false},{id:'active-two',archived:false},{id:'archived-one',archived:true}];
  const scope = (name, chatIds) => method === 'connector' ? {scope:name,complete:true,pages:[{requestCursor:null,nextCursor:null,checkedAt,chatIds}]} : {scope:name,complete:true,endReached:true,steps:[{step:1,checkedAt,chatIds}]};
  return {startedAt,now,connections:{preferenceChatProject:{projectId:'project-private',required:true,includeArchived:true,discoverEveryRun:true,inventoryObservedAt:checkedAt,inventoryComplete:true,inventoryCoverage:{version:1,projectId:'project-private',method,checkedAt,active:scope('active',['active-one','active-two']),archived:scope('archived',['archived-one'])}},preferenceChats:chats},interests:{lifestyleReviewCheckpoint:{projectId:'project-private',discoveredAt:checkedAt,reviewedAt:checkedAt,complete:true,chats:chats.map(chat=>({chatId:chat.id,complete:true,reviewedAt:checkedAt,...(method==='connector'?{latestReviewedMessageId:'actual-message',latestReviewedSourceDate:'2020-01-01T00:00:00Z'}:{checkpointMethod:'browser-ui',latestReviewedMessageHash:'a'.repeat(64)})}))}}};
}
test('current complete connector discovery and old message dates remain valid',()=>{
  const value=fixture(),before=JSON.stringify(value),result=assertLifestyleCoverage(value);
  assert.deepEqual(result,{complete:true,inventoryCount:3,activeCount:2,archivedCount:1,reviewedCount:3,discoveredAt:checkedAt,reviewedAt:checkedAt});
  assert.equal(JSON.stringify(value),before);assert.equal(JSON.stringify(result).includes('private'),false);
});
test('every current and archived chat is required without a fixed allowlist',()=>{
  for(const mutate of [x=>x.interests.lifestyleReviewCheckpoint.chats.pop(),x=>x.connections.preferenceChats.push({id:'new-chat',archived:false}),x=>x.interests.lifestyleReviewCheckpoint.chats.push({...x.interests.lifestyleReviewCheckpoint.chats[0]}),x=>x.connections.preferenceChats.push({...x.connections.preferenceChats[0]}),x=>x.connections.preferenceChats.pop(),x=>x.interests.lifestyleReviewCheckpoint.projectId='other',x=>x.connections.preferenceChatProject.inventoryCoverage.projectId='other']){
    const value=fixture();mutate(value);assert.throws(()=>assertLifestyleCoverage(value),{code:'LIFESTYLE_COVERAGE_INCOMPLETE'});
  }
});
test('stale, future, unread and unrecorded coverage cannot be marked complete',()=>{
  for(const mutate of [x=>x.connections.preferenceChatProject.inventoryObservedAt='2026-11-30T16:59:00Z',x=>x.connections.preferenceChatProject.inventoryCoverage.active.pages[0].checkedAt='2026-11-30T16:59:00Z',x=>x.interests.lifestyleReviewCheckpoint.discoveredAt='2026-11-30T16:59:00Z',x=>x.interests.lifestyleReviewCheckpoint.chats[0].reviewedAt='2026-11-30T16:59:00Z',x=>x.interests.lifestyleReviewCheckpoint.chats[0].reviewedAt='2099-01-01T00:00:00Z',x=>x.interests.lifestyleReviewCheckpoint.chats[0].complete=false,x=>delete x.connections.preferenceChatProject.inventoryCoverage,x=>x.connections.preferenceChatProject.inventoryComplete=false]){
    const value=fixture();mutate(value);assert.throws(()=>assertLifestyleCoverage(value),{code:'LIFESTYLE_COVERAGE_INCOMPLETE'});
  }
});
test('connector page chains must finish both scopes and match inventory identities',()=>{
  const value=fixture(),receipt=value.connections.preferenceChatProject.inventoryCoverage;
  receipt.active.pages=[{requestCursor:null,nextCursor:'next-page',checkedAt,chatIds:['active-one']},{requestCursor:'next-page',nextCursor:null,checkedAt,chatIds:['active-two']}];
  assertLifestyleCoverage(value);
  for(const mutate of [x=>x.active.pages.pop(),x=>x.active.pages[1].requestCursor='skipped',x=>x.archived.pages=[],x=>x.archived.complete=false,x=>x.active.pages[1].chatIds=['active-one'],x=>x.active.pages[1].nextCursor='more']){
    const copy=structuredClone(value);mutate(copy.connections.preferenceChatProject.inventoryCoverage);assert.throws(()=>assertLifestyleCoverage(copy),{code:'LIFESTYLE_COVERAGE_INCOMPLETE'});
  }
});
test('browser UI records actual scrolling and stable hashes without fabricated message IDs or dates',()=>{
  const value=fixture('browser-ui'),active=value.connections.preferenceChatProject.inventoryCoverage.active;
  active.steps=[{step:1,checkedAt,chatIds:['active-one']},{step:2,checkedAt,chatIds:['active-one','active-two']}];
  assertLifestyleCoverage(value);
  for(const mutate of [x=>x.connections.preferenceChatProject.inventoryCoverage.archived.endReached=false,x=>x.connections.preferenceChatProject.inventoryCoverage.active.steps[1].step=3,x=>delete x.interests.lifestyleReviewCheckpoint.chats[0].latestReviewedMessageHash,x=>x.interests.lifestyleReviewCheckpoint.chats[0].checkpointMethod='invented']){
    const copy=structuredClone(value);mutate(copy);assert.throws(()=>assertLifestyleCoverage(copy),{code:'LIFESTYLE_COVERAGE_INCOMPLETE'});
  }
});
test('empty archived inventory and empty chats need explicit complete observations',()=>{
  const value=fixture('browser-ui');value.connections.preferenceChats.pop();value.interests.lifestyleReviewCheckpoint.chats.pop();
  value.connections.preferenceChatProject.inventoryCoverage.archived.steps[0].chatIds=[];
  const chat=value.interests.lifestyleReviewCheckpoint.chats[0];chat.empty=true;delete chat.latestReviewedMessageHash;
  assertLifestyleCoverage(value);chat.latestReviewedMessageId='contradiction';assert.throws(()=>assertLifestyleCoverage(value));
});
test('coverage failures disclose no private identifiers or message evidence',()=>{
  const value=fixture();value.interests.lifestyleReviewCheckpoint.chats[0].chatId='private-secret-chat';
  try {assertLifestyleCoverage(value);assert.fail('must fail');}catch(error){assert.equal(error.message.includes('private-secret-chat'),false);assert.equal(error.message.includes('project-private'),false);}
});
