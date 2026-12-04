import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function fixture({gpsRequired=true}={}){
 const app={mode:'real',tenantId:'A',user:{id:'test-user'}};
 let seq=0;
 const waits=[],writes=[];
 const env=vm.createContext({
  app,wfAuthGeneration:0,wfWorkspaceGeneration:0,
  $:()=>({value:'employee-'+app.tenantId}),getSelected:()=>null,
  person:id=>({branch_id:id+'.branch'}),branch:()=>({gps_required:gpsRequired}),
  navigator:{geolocation:{getCurrentPosition:(ok,fail)=>{waits.push({ok,fail});}}},
  crypto:{randomUUID:()=>String(++seq)},banner:()=>{},
  action:async(name,data)=>{writes.push({name,tenant:app.tenantId,...data});}
 });
 const scope=source.indexOf('function wfWorkspaceScope(){');
 const start=source.indexOf('async function clockPunch('),end=source.indexOf('async function approve(',start);
 assert.ok(start>0&&end>start&&scope>0);
 const prior=source.indexOf('let wfPendingPunch=',start-40);
 vm.runInContext(source.slice(scope,source.indexOf('\n}',scope)+2)+source.slice(prior>=0?prior:start,end),env);
 return {env,app,waits,writes,
  switchTo:id=>{app.tenantId=id;env.wfWorkspaceGeneration++;},
  agree:(i,accuracy=20)=>waits[i].ok({coords:{latitude:25,longitude:121,accuracy}})};
}
test('late geolocation after switching companies cannot send a stale A employee while B is selected',async()=>{
 const f=fixture();
 const pending=f.env.clockPunch('IN');
 f.switchTo('B');f.agree(0);
 await assert.rejects(pending,/企業或登入身分已變更/);
 assert.deepEqual(f.writes,[]);
});
test('repeated clicks during geolocation make one request and one attendance write',async()=>{
 const f=fixture();
 const first=f.env.clockPunch('IN'),second=f.env.clockPunch('IN');
 const repeated=assert.rejects(second,/打卡仍在處理/);
 f.agree(0);
 if(f.waits[1])f.agree(1);
 await first;
 await repeated;
 assert.equal(f.waits.length,1);
 assert.equal(f.writes.length,1);
 assert.equal(f.writes[0].key,'wm-1');
});
test('the new workspace can use its own prompt and the old late response cannot clear it',async()=>{
 const f=fixture();
 const old=f.env.clockPunch('IN');
 f.switchTo('B');
 const fresh=f.env.clockPunch('OUT');
 f.agree(0);
 await assert.rejects(old,/已變更/);
 const repeated=assert.rejects(f.env.clockPunch('OUT'),/打卡仍在處理/);
 f.agree(1);await fresh;await repeated;
 assert.deepEqual(f.writes.map(x=>[x.tenant,x.member_id,x.kind]),[['B','employee-B','OUT']]);
});
test('GPS denial and insufficient quality never result in a write, while a fresh allowed retry works',async()=>{
 const f=fixture();
 const denied=f.env.clockPunch('IN');
 f.waits[0].fail(new Error('denied'));
 await assert.rejects(denied,/無法取得定位/);
 const imprecise=f.env.clockPunch('IN');
 f.agree(1,101);
 await assert.rejects(imprecise,/定位誤差過大/);
 assert.deepEqual(f.writes,[]);
 const allowed=f.env.clockPunch('IN');
 f.agree(2);await allowed;
 assert.equal(f.writes[0].accuracy,20);
});
