import {assertServerPublicationLock, serverProcessIdentity} from './server-runner.mjs';
import {activePackageReferences} from './active-package-references.mjs';
import {readRecommendationState} from './recommendation-state.mjs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile, open, unlink} from 'node:fs/promises';
import {mergePackageEvidence} from './package-scan.mjs';
import {dayInZone} from './lib.mjs';
import {readJSON, atomicJSON} from './workflow-utils.mjs';
import {createPackageQueue, claimRequest, queueNext, recordResult, reviewEvidence, finalizeQueue, extendReferenceCoverage} from './package-queue.mjs';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const day = dayInZone(new Date(), 'America/New_York');
const path = '.cache/gmail-queue.local.json', command = process.argv[2] || 'status';
const connections = await readJSON('config/connections.local.json');
const accounts = connections.gmail.map(a => a.account);
// A short file lock prevents two local agents from claiming the same request.
await atomicJSON(`.cache/daily/${day}/.directory.local.json`, {day});
const lockPath = path + '.lock'; let lock;
try {
  await assertServerPublicationLock(process.cwd());
  lock = await open(lockPath, 'wx', 0o600);await lock.writeFile(JSON.stringify(await serverProcessIdentity()));
  await assertServerPublicationLock(process.cwd());
  let queue = await readJSON(path, null);
  if (queue && queue.day !== day && queue.inFlight && !['record','abandon'].includes(command)) throw Error('Resolve the prior scan’s claimed request before starting a new day');
  if(command==='new-scan' && queue && !queue.completedAt)throw Error('Finish the active scan before starting another; do not bypass its retry limit');
  if (!queue || queue.day !== day && !queue.inFlight || command==='new-scan') {
    const priorQueue = queue;
    let previous = await readJSON('config/deliveries.local.json', {shipments: []});
    if (priorQueue) {
      await atomicJSON(`.cache/daily/${priorQueue.day}/gmail-${priorQueue.runId}.local.json`,priorQueue);
      previous = {...previous, shipments: mergePackageEvidence(previous.shipments,priorQueue.baseline), scanAccounts: priorQueue.accounts};
    }
    const choices = await readRecommendationState();
    const active = await activePackageReferences(previous.shipments, choices.state);
    queue = createPackageQueue(accounts, previous, day, Date.now(), active);
    queue.activeChoices = {sha: choices.sha, checkedAt: choices.checkedAt, count: active.length};
    if(priorQueue) {queue.interval=priorQueue.interval;queue.readyAt=Math.max(queue.readyAt,priorQueue.readyAt);}
    await atomicJSON(path, queue);
  }
  if (JSON.stringify(queue.accounts.map(a => a.account)) !== JSON.stringify(accounts)) throw Error('Account configuration changed; reconcile this scan before continuing');
  if(queue.completedAt && !['status','next'].includes(command)) throw Error('This scan is already finalized; do not advance its check time');
  if (queue.completedAt) console.log(JSON.stringify({state:'complete',checkedAt:queue.completedAt}));
  else if (command === 'abandon') {
    if(!queue.inFlight)throw Error('No claimed request to release');
    recordResult(queue,{requestId:queue.inFlight.id,error:'INTERRUPTED'});await atomicJSON(path,queue);console.log(JSON.stringify(queueNext(queue)));
  }
  else if (command === 'next') { const next = claimRequest(queue); await atomicJSON(path, queue); console.log(JSON.stringify(next)); }
  else if (command === 'record' || command === 'review') {
    const input = process.argv[3]; if (!input) throw Error('Provide a private JSON evidence/result file');
    const value = JSON.parse(await readFile(resolve(input), 'utf8'));
    if (command === 'record') recordResult(queue, value); else reviewEvidence(queue, value);
    await atomicJSON(path, queue); console.log(JSON.stringify(queueNext(queue)));
  } else if (command === 'finalize') {
    // Undo or a retained return added on another device must be searched too.
    const choices = await readRecommendationState();
    const active = await activePackageReferences(queue.baseline, choices.state);
    const addedReferences = extendReferenceCoverage(queue, active);
    queue.activeChoices = {sha: choices.sha, checkedAt: choices.checkedAt, count: active.length};
    await atomicJSON(path, queue);
    if (addedReferences && process.argv.includes('--continue-references')) {
      console.log('Additional active package references require a search in every configured account.');
    } else {
      const snapshot = finalizeQueue(queue, accounts);
      await atomicJSON('config/deliveries.local.json', snapshot);
      queue.completedAt = snapshot.checkedAt; await atomicJSON(path, queue);
      console.log('Complete package coverage saved.');
    }
  } else if (command === 'status' || command === 'new-scan') console.log(JSON.stringify(queueNext(queue)));
  else throw Error('Use status, next, record, review or finalize');
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Another package queue command is running. If it crashed, inspect and remove only its stale lock.' : error.message);
  process.exitCode = 1;
} finally { if (lock) { await lock.close(); await unlink(lockPath); } }
