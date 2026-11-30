import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {assertPackageScan} from './package-scan.mjs';
import {calendarSectionFromSnapshots} from './incremental-update.mjs';
import {assertCurrentPreferenceReview} from './preference-review.mjs';
const json = async path => JSON.parse(await readFile(path,'utf8'));

// Run-start freshness is stronger than same-calendar-day freshness. An old
// successful scan cannot become a new check just because its final timestamp moved.
export async function assertServerSourceFreshness(root, slot, {now=Date.now()}={}) {
  const start=Date.parse(slot.scheduledAt);
  assert.ok(Number.isFinite(start) && start<=now, 'A real scheduled start is required');
  const fresh=value=>assert.ok(Number.isFinite(Date.parse(value)) && Date.parse(value)>=start && Date.parse(value)<=now,'Source evidence predates this server slot or is in the future');
  const connections=await json(resolve(root,'config/connections.local.json'));
  const deliveries=await json(resolve(root,'config/deliveries.local.json'));
  assertPackageScan(deliveries,connections.gmail.map(x=>x.account));fresh(deliveries.checkedAt);
  for(const account of deliveries.scanAccounts)for(const search of account.searches)fresh(search.checkedAt);
  const queue=await json(resolve(root,'.cache/gmail-queue.local.json'));
  fresh(queue.startedAt);assert.equal(queue.completedAt,deliveries.checkedAt,'The current Gmail queue has not completed this snapshot');
  assert.deepEqual(queue.accounts.map(x=>x.account).sort(),connections.gmail.map(x=>x.account).sort());
  for(const account of queue.accounts)for(const search of account.searches){
    assert.equal(search.complete,true);assert.ok(search.pages?.length);
    for(const page of search.pages)fresh(page.checkedAt);
  }
  calendarSectionFromSnapshots({connections,configuration:await json(resolve(root,'config/calendar.local.json')),snapshot:await json(resolve(root,'config/calendar-snapshot.local.json')),day:slot.day,startedAt:slot.scheduledAt,now});
  await assertCurrentPreferenceReview(root,{startedAt:slot.scheduledAt,now});
  if(slot.kind==='full')fresh((await json(resolve(root,'config/finance.local.json'))).checkedAt);
}
