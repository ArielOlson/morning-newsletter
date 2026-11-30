import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarIdentity} from '../scripts/calendar-identity.mjs';
import {calendarSectionFromSnapshots} from '../scripts/incremental-update.mjs';
import {requirementsIdentity} from '../scripts/server-runner.mjs';

test('primary is account-relative while an explicit shared ID deduplicates across connections',()=>{
 assert.notEqual(calendarIdentity({calendarId:'primary',linkId:'account-one'}),calendarIdentity({calendarId:'primary',linkId:'account-two'}));
 assert.equal(calendarIdentity({calendarId:'shared-calendar',linkId:'account-one'}),calendarIdentity({calendarId:'shared-calendar',linkId:'account-two'}));
 assert.throws(()=>calendarIdentity({calendarId:'primary'}));
});

test('a complete first primary cannot stand in for the second account primary',()=>{
 const day='2026-11-30',checkedAt='2026-11-30T17:01:00Z',now=Date.parse('2026-11-30T17:02:00Z');
 const connections={googleCalendars:[{calendarId:'primary',linkId:'account-one',inputIndex:0},{calendarId:'primary',linkId:'account-two',inputIndex:1},{calendarId:'shared-calendar',linkId:'account-one',inputIndex:2},{calendarId:'shared-calendar',linkId:'account-two',inputIndex:3}]};
 const configuration={urls:['one','two','shared-one','shared-two'],lookAheadDays:15};
 const scan=input=>({input,checkedAt,windowStart:day,windowEnd:'2026-12-15',events:[]});
 const args={connections,configuration,snapshot:{calendars:[scan('one'),scan('shared-one')]},day,startedAt:'2026-11-30T17:00:00Z',now};
 assert.throws(()=>calendarSectionFromSnapshots(args),/every configured/);
 args.snapshot.calendars.push(scan('two'));
 const result=calendarSectionFromSnapshots(args);assert.equal(result.value.calendar.sourceCount,3);assert.equal(Object.keys(result.status).length,4);
 const config={...connections,gmail:[{account:'one@example.test',linkId:'mail-one'},{account:'two@example.test',linkId:'mail-two'}],preferenceChatProject:{projectId:'lifestyle',required:true,includeArchived:true,discoverEveryRun:true}};
 assert.equal(requirementsIdentity(config,configuration).calendarKeys.length,3);
});
