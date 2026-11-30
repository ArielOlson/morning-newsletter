import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {runWorkflowCommand,workflowCommandTimeout} from '../scripts/workflow-command.mjs';
import {runStage} from '../scripts/daily-stages.mjs';

const node = (code, options={}) => runWorkflowCommand(process.execPath,['-e',code],{capture:true,timeoutMs:1000,killGraceMs:80,...options});
test('daily and incremental commands have explicit bounded budgets',()=>{
 for(const [name,minutes] of [['refresh',15],['publish:newsletter',15],['verify:live',10],['test',5],['build',15]])assert.equal(workflowCommandTimeout('pnpm',[name]),minutes*60000);
 assert.equal(workflowCommandTimeout('pnpm',['publish:newsletter','--incremental']),15*60000);
 assert.equal(workflowCommandTimeout('gh',['api','fixture']),30000);
 assert.throws(()=>workflowCommandTimeout('pnpm',['unknown']),/No bounded/);
 assert.throws(()=>node('',{timeoutMs:Infinity}),/Invalid bounded/);
});
test('capture succeeds, private stderr is drained and failures disclose no command arguments or output',async()=>{
 const before=['SIGINT','SIGTERM'].map(name=>process.listenerCount(name));
 assert.equal(await node("process.stderr.write('private-error');process.stdout.write('complete');"),'complete');
 await assert.rejects(node("process.stderr.write('private-error');process.stdout.write('private-output');process.exit(4);"),e=>e.code==='COMMAND_FAILED'&&!/private|process\.exit/.test(e.message));
 await assert.rejects(runWorkflowCommand('/nonexistent/workflow-command',[],{capture:true,timeoutMs:100,killGraceMs:20}),{code:'COMMAND_START_FAILED'});
 assert.deepEqual(['SIGINT','SIGTERM'].map(name=>process.listenerCount(name)),before);
});
async function running(pid){
 try{process.kill(pid,0);}catch(e){if(e.code==='ESRCH')return false;throw e;}
 if(process.platform==='linux'){
  try{return !/\) Z /.test(await readFile(`/proc/${pid}/stat`,'utf8'));}catch(e){if(e.code==='ENOENT')return false;throw e;}
 }
 return true;
}
async function assertStopped(pid){
 for(let attempt=0;attempt<50;attempt++){if(!await running(pid))return;await delay(20);}
 assert.fail('terminated descendants must not keep running');
}
async function fixture(t,gracefulLeader=false){
 const root=await mkdtemp(join(tmpdir(),'workflow-timeout-')),ids=join(root,'ids.json'),ready=join(root,'ready'),script=join(root,'tree.mjs');
 const grandchild=`process.on('SIGTERM',()=>{});require('node:fs').writeFileSync(${JSON.stringify(ready)},'ready');setInterval(()=>{},1000);`;
 await writeFile(script,`import{spawn}from'node:child_process';import{writeFileSync}from'node:fs';process.on('SIGTERM',()=>{${gracefulLeader?'process.exit(0);':''}});const child=spawn(process.execPath,['-e',${JSON.stringify(grandchild)}],{stdio:'ignore'});writeFileSync(${JSON.stringify(ids)},JSON.stringify([process.pid,child.pid]));setInterval(()=>{},1000);`);
 t.after(async()=>{try{for(const pid of JSON.parse(await readFile(ids,'utf8')))try{process.kill(pid,'SIGKILL');}catch{}}catch{}await rm(root,{recursive:true,force:true});});
 return {root,ids,ready,script};
}
for(const graceful of [false,true])test(`timeout stops descendants even when the leader ${graceful?'exits before escalation':'ignores TERM'}`,{skip:process.platform==='win32'},async t=>{
 const f=await fixture(t,graceful),before=Date.now();
 await assert.rejects(runWorkflowCommand(process.execPath,[f.script],{capture:true,timeoutMs:1000,killGraceMs:100}),{code:'COMMAND_TIMED_OUT'});
 assert.equal(await readFile(f.ready,'utf8'),'ready');
 assert.ok(Date.now()-before<5000,'fixture timeout must remain bounded');
 for(const pid of JSON.parse(await readFile(f.ids,'utf8')))await assertStopped(pid);
});
test('parent interruption forwards termination before returning a failed result',{skip:process.platform==='win32'},async t=>{
 const f=await fixture(t,true),harness=join(f.root,'harness.mjs'),module=new URL('../scripts/workflow-command.mjs',import.meta.url).href;
 await writeFile(harness,`import{runWorkflowCommand}from ${JSON.stringify(module)};try{await runWorkflowCommand(process.execPath,[${JSON.stringify(f.script)}],{capture:true,timeoutMs:5000,killGraceMs:100});process.exitCode=2;}catch(e){process.stdout.write(e.code);process.exitCode=1;}`);
 const child=spawn(process.execPath,[harness],{stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',b=>output+=b);child.stderr.resume();
 t.after(()=>{try{child.kill('SIGKILL');}catch{}});
 const completed=new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal}));});
 let ready=false;for(let n=0;n<100;n++){try{await readFile(f.ready);ready=true;break;}catch{}await delay(20);}
 assert.equal(ready,true,'fixture descendants must start before interruption');child.kill('SIGTERM');
 assert.deepEqual(await completed,{code:1,signal:null});assert.equal(output,'COMMAND_INTERRUPTED');
 for(const pid of JSON.parse(await readFile(f.ids,'utf8')))await assertStopped(pid);
});
test('timed-out stage remains failed and resumes work instead of reusing success',async t=>{
 const root=await mkdtemp(join(tmpdir(),'workflow-stage-')),path=join(root,'run.json');t.after(()=>rm(root,{recursive:true,force:true}));
 await assert.rejects(runStage(path,'refresh','same-input',()=>node('setInterval(()=>{},1000);',{timeoutMs:100,killGraceMs:30})),{code:'COMMAND_TIMED_OUT'});
 assert.equal(JSON.parse(await readFile(path,'utf8')).stages.refresh.state,'failed');
 assert.equal((await runStage(path,'refresh','same-input',()=>node('process.exit(0);'))).reused,false);
 assert.equal(JSON.parse(await readFile(path,'utf8')).stages.refresh.state,'complete');
});
