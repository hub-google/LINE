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

function statusFixture({read,offline=false}={}){
 const own={id:'personal-A',tenant_id:'A',user_id:'active-user',status:'active',branch_id:'branch-A'};
 const colleague={...own,id:'colleague-A',user_id:'another-user'};
 const app={mode:'real',token:'fixture-token',tenantId:'A',tab:'punch',user:{id:'active-user'},focusMember:colleague.id,data:{members:[colleague,own]}};
 const calls=[],node={innerHTML:''},navigator={onLine:!offline};
 const env=vm.createContext({
  app,navigator,URLSearchParams,setTimeout,clearTimeout,$:id=>id==='wfLatestPunchContent'?node:null,
  wfWorkspaceScope:()=>app.tenantId+'|'+app.user.id,esc:String,taiStamp:String,
  query:async(table,params)=>{calls.push([table,new URLSearchParams(params)]);return read?.()??[];}
 });
 const start=source.indexOf('let wfLatestPunchState='),end=source.indexOf('function punch(){',start);
 assert.ok(start>=0&&end>start,'authoritative own punch status must exist');
 vm.runInContext(source.slice(start,end),env);
 return {env,app,calls,node,navigator,own};
}
const recorded={id:'raw-punch-1',tenant_id:'A',member_id:'personal-A',kind:'BREAK_START',punched_at:'2026-12-03T23:01:23.456+08:00'};

test('status reads only the authenticated own most recent punch, not selected colleague or device time',async()=>{
 const f=statusFixture({read:async()=>[recorded]});
 await f.env.wfRefreshLatestPunch();
 const [[table,q]]=f.calls;
 assert.equal(table,'wm_punches');
 assert.equal(q.get('tenant_id'),'eq.A');
 assert.equal(q.get('member_id'),'eq.personal-A');
 assert.equal(q.get('order'),'punched_at.desc,id.desc');
 assert.equal(q.get('limit'),'1');
 assert.match(f.node.innerHTML,/休息尚未結束.*最近原始打卡/);
 assert.match(f.node.innerHTML,/最近一次伺服器認定的打卡時間/);
 assert.match(f.node.innerHTML,/datetime="2026-12-03T23:01:23.456\+08:00"/);
 assert.match(f.node.innerHTML,/跨日仍顯示最後一筆/);
 assert.doesNotMatch(source,/當前伺服器時間.*taiStamp\(new Date/);
});

test('unknown on transport failure or mismatched member, but a confirmed empty response is not unknown',async()=>{
 for(const read of [async()=>{throw Error('transport unavailable');},async()=>[{...recorded,member_id:'colleague-A'}]]){
  const f=statusFixture({read});
  await f.env.wfRefreshLatestPunch();
  assert.match(f.node.innerHTML,/無法確認打卡狀態/);
  assert.doesNotMatch(f.node.innerHTML,/伺服器沒有你的原始打卡紀錄|休息尚未結束/);
 }
 const f=statusFixture({read:async()=>[]});
 await f.env.wfRefreshLatestPunch();
 assert.match(f.node.innerHTML,/伺服器沒有你的原始打卡紀錄/);
});

test('tenant switch, branch change and offline render never reuse an old confirmation',async()=>{
 let release;
 const first=statusFixture({read:()=>new Promise(r=>{release=r;})});
 const initial=first.env.wfRefreshLatestPunch();
 first.app.tenantId='B';
 first.app.data={members:[{...first.own,id:'personal-B',tenant_id:'B'}]};
 release([recorded]);await initial;
 assert.equal(first.node.innerHTML,'');
 assert.doesNotMatch(first.env.wfLatestPunchPanel(),/休息尚未結束/);
 const second=statusFixture({read:async()=>[recorded]});
 await second.env.wfRefreshLatestPunch();
 second.own.branch_id='branch-else';
 assert.doesNotMatch(second.env.wfLatestPunchPanel(),/休息尚未結束/);
 second.navigator.onLine=false;
 assert.match(second.env.wfLatestPunchPanel(),/無法確認打卡狀態/);
});

test('latest raw punch kinds map to recorded states with no synthetic clock or closure',async()=>{
 for(const [kind,label] of [['IN','上班未結束'],['BREAK_START','休息尚未結束'],['BREAK_END','休息結束，上班未結束'],['OUT','已打下班卡']]){
  const f=statusFixture({read:async()=>[{...recorded,kind}]});
  await f.env.wfRefreshLatestPunch();assert.ok(f.node.innerHTML.includes(label));
 }
 const offline=statusFixture({offline:true});
 assert.match(offline.env.wfLatestPunchPanel(),/無法確認打卡狀態/);
 await offline.env.wfRefreshLatestPunch();
 assert.equal(offline.calls.length,0);
});

const anomalyUuid=n=>'71200000-0000-4000-8000-'+String(n).padStart(12,'0');
function ownAnomalyFixture({kind='missing_out',actorRole='employee',eventPatch={},shiftWire={},respond}={}){
 const tenant=anomalyUuid(1),owner=anomalyUuid(2),user=anomalyUuid(3),shift=anomalyUuid(4),id=anomalyUuid(5);
 const event={id,tenant_id:tenant,member_id:owner,shift_id:shift,kind,status:'open',expected_at:'2027-01-20T16:30:00Z',...eventPatch};
 const own={id:owner,tenant_id:tenant,user_id:user,role:actorRole,status:'active'};
 const app={mode:'real',tab:'anomalies',token:'synthetic',tenantId:tenant,user:{id:user},
  data:{members:[own],attendanceCases:[event],shifts:[{id:shift,status:'published'}]}};
 const reads=[],writes=[],modals=[];
 const env=vm.createContext({app,URLSearchParams,wfAuthGeneration:0,wfWorkspaceGeneration:0,role:()=>actorRole,$:()=>({hidden:true}),
  taiDay:s=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s)),
  today:()=> '2027-01-30',memberFilter:()=>'<select name="member_id"></select>',getSelected:()=>owner,esc:String,
  openModal:(title,body)=>modals.push({title,body}),updateRequestDuration:()=>{},
  query:async(table,params)=>{
   const q=new URLSearchParams(params);reads.push([table,q]);
   assert.equal(q.get('tenant_id'),'eq.'+tenant);
   if(table==='wm_members')return [own];
   assert.equal(q.get('member_id'),'eq.'+owner);
   const custom=respond?.(table,q,event);
   if(custom!==undefined)return custom;
   if(table==='wm_shifts'){
    assert.equal(q.get('id'),'eq.'+shift);assert.equal(q.get('status'),'eq.published');
    return [{id:shift,tenant_id:tenant,member_id:owner,status:'published',...shiftWire}];
   }
   assert.equal(table,'wm_attendance_anomalies');assert.equal(q.get('id'),'eq.'+id);assert.equal(q.get('status'),'eq.open');
   return [event];
  },action:async(name,body)=>writes.push([name,body])
 });
 const part=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>0&&j>i);return source.slice(i,j);};
 const scope=source.indexOf('function wfWorkspaceScope(){');
 vm.runInContext(source.slice(scope,source.indexOf('\n}',scope)+2)+
  part('function formFields(','function showShift(')+part('const REQUEST_KINDS=','function updateRequestDuration(')+
  part('async function wfVerifyScopedScheduleRole(','function wfSchedulePeriod(')+part('const wfMissingPunchTypes=','function renderAttendanceCases('),env);
 return {env,app,reads,writes,modals,id,event};
}
test('own open missing card opens the ordinary editable form, providing only type and Taipei date context',async()=>{
 for(const [kind,expected] of [['missing_out','漏下班卡'],['missing_in','漏上班卡']]){
  const f=ownAnomalyFixture({kind});
  await f.env.wfOpenOwnMissingCorrection(f.id);
  const form=f.modals[0];assert.equal(form.title,'補卡申請');
  assert.match(form.body,/data-form="request" data-request-kind="correction"/);
  assert.match(form.body,new RegExp('value="'+expected+'" selected'));
  assert.match(form.body,/<time datetime="2027-01-21">2027-01-21<\/time>/);
  assert.match(form.body,/name="starts_at" type="datetime-local" value=""/);
  assert.match(form.body,/name="ends_at" type="datetime-local" value=""/);
  assert.doesNotMatch(form.body,/16:30|00:30|2027-01-30|<select[^>]+name="member_id"/);
  assert.equal(f.reads.filter(([table])=>table==='wm_attendance_anomalies').length,2);
  assert.deepEqual(f.writes,[]);
 }
 const generic=ownAnomalyFixture();generic.env.showRequest('correction');
 assert.match(generic.modals[0].body,/2027-01-30T09:00|2027-01-30T18:00/);
 assert.doesNotMatch(generic.modals[0].body,/異常日期/);
});
test('missing card entry is unavailable to manager, wrong employee, resolved or non-missing anomaly',async()=>{
 for(const option of [{actorRole:'manager'},{eventPatch:{member_id:anomalyUuid(90)}},
  {eventPatch:{status:'resolved'}},{eventPatch:{kind:'late'}}]){
  const f=ownAnomalyFixture(option);assert.equal(f.env.wfOwnMissingAnomaly(f.id),null);
  await assert.rejects(f.env.wfOpenOwnMissingCorrection(f.id),/只能從本人/);
  assert.equal(f.reads.length,0);assert.deepEqual(f.modals,[]);
 }
});
test('cancelled, cross-company or removed anomaly cannot produce a correction form',async()=>{
 for(const option of [{shiftWire:{status:'cancelled'}},{shiftWire:{tenant_id:anomalyUuid(80)}},
  {respond:table=>table==='wm_attendance_anomalies'?[]:undefined}]){
  const f=ownAnomalyFixture(option);await assert.rejects(f.env.wfOpenOwnMissingCorrection(f.id),/無法確認/);
  assert.deepEqual(f.modals,[]);assert.deepEqual(f.writes,[]);
 }
});
test('late case response after company A to B to A cannot open the old modal',async()=>{
 let release,started;
 const gate=new Promise(r=>{release=r;}),signal=new Promise(r=>{started=r;});
 const f=ownAnomalyFixture({respond:(table,q,event)=>table==='wm_attendance_anomalies'?(started(),gate.then(()=>[event])):undefined});
 const work=f.env.wfOpenOwnMissingCorrection(f.id);await signal;
 const old=f.app.tenantId;f.app.tenantId=anomalyUuid(55);f.env.wfWorkspaceGeneration++;
 f.app.tenantId=old;f.env.wfWorkspaceGeneration++;release();
 await assert.rejects(work,/範圍已變更/);assert.deepEqual(f.modals,[]);assert.deepEqual(f.writes,[]);
});
