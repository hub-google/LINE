import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const recoveryId=n=>'71500000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture({gpsRequired=true,gps=true,send,read,storage=new Map(),mode='real'}={}){
 const company={A:recoveryId(1),B:recoveryId(2)},members={[company.A]:recoveryId(3),[company.B]:recoveryId(4)};
 const app={mode,tenantId:company.A,token:'synthetic',tab:'punch',user:{id:recoveryId(5)}};
 let seq=0,now=Date.parse('2026-12-06T01:30:00Z');
 const waits=[],writes=[],reads=[],messages=[],rows=[],navigator={onLine:true};
 if(gps)navigator.geolocation={getCurrentPosition:(ok,fail)=>{waits.push({ok,fail});}};
 const makeReceipt=w=>({id:recoveryId(10+writes.length),tenant_id:w.tenant,member_id:w.member_id,
  actor_id:w.actor,kind:w.kind,idempotency_key:w.key,source:'web',punched_at:'2026-12-06T01:30:01.123Z'});
 const env=vm.createContext({
  app,wfAuthGeneration:0,wfWorkspaceGeneration:0,wfLatestPunchState:{phase:'ready'},URLSearchParams,navigator,setTimeout,clearTimeout,
  Date:{now:()=>now,parse:Date.parse},
  $:id=>id==='punchMember'?{value:members[app.tenantId]}:null,getSelected:()=>null,
  person:id=>({branch_id:id+'.branch'}),branch:()=>({gps_required:gpsRequired}),kind:String,taiStamp:String,
  crypto:{randomUUID:()=>recoveryId(100+(++seq))},banner:m=>messages.push(m),reload:async()=>{},
  sessionStorage:{get length(){return storage.size;}, key:i=>[...storage.keys()][i],
   getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v), removeItem:k=>storage.delete(k)},
  action:async(name,data)=>{writes.push({name,tenant:app.tenantId,...data});},
  query:async(table,params)=>{
   const q=new URLSearchParams(params);reads.push({table,q});
   if(read)return read(q,rows);
   return rows.filter(r=>q.get('idempotency_key')==='eq.'+r.idempotency_key&&q.get('tenant_id')==='eq.'+r.tenant_id);
  },
  call:async(path,method,payload,token)=>{
   assert.equal(path,'/rest/v1/rpc/wm_clock');assert.equal(method,'POST');assert.equal(token,'synthetic');
   const w={tenant:app.tenantId,actor:app.user.id,member_id:payload.p_member,kind:payload.p_kind,
    key:payload.p_key,accuracy:payload.p_accuracy};
   writes.push(w);
   if(send)return send(w,makeReceipt,rows);
   return makeReceipt(w);
  }
 });
 const scope=source.indexOf('function wfWorkspaceScope(){'),start=source.indexOf('let wfPendingPunch='),end=source.indexOf('function wfPendingRequestReview(',start);
 assert.ok(start>0&&end>start&&scope>0);
 vm.runInContext(source.slice(scope,source.indexOf('\n}',scope)+2)+
  'function wfOwnPunchContext(){return app.mode==="real"&&app.token?{scope:wfWorkspaceScope(),tenant:app.tenantId,member:ownMember(),branch:ownMember()+".branch"}:null;}'+source.slice(start,end),env);
 env.ownMember=()=>members[app.tenantId];
 return {env,app,waits,writes,reads,messages,rows,storage,navigator,company,members,
  advance:ms=>{now+=ms;},switchTo:id=>{app.tenantId=company[id];env.wfWorkspaceGeneration++;},
  agree:(i,accuracy=20)=>waits[i].ok({coords:{latitude:25,longitude:121,accuracy}})};
}
test('late geolocation after switching companies cannot send a stale A employee while B is selected',async()=>{
 const f=fixture();
 const pending=f.env.clockPunch('IN');
 f.switchTo('B');f.agree(0);
 await assert.rejects(pending,/企業、身分或打卡頁已變更/);
 assert.deepEqual(f.writes,[]);
});
test('repeated clicks during geolocation make one request and one attendance write',async()=>{
 const f=fixture();
 const first=f.env.clockPunch('IN'),second=f.env.clockPunch('IN');
 const repeated=assert.rejects(second,/打卡仍在處理/);
 f.agree(0);
 await first;
 await repeated;
 assert.equal(f.waits.length,1);
 assert.equal(f.writes.length,1);
 assert.equal(f.writes[0].key,'wm-'+recoveryId(101));
 assert.equal(f.storage.size,0);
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
 assert.deepEqual(f.writes.map(x=>[x.tenant,x.member_id,x.kind]),[[f.company.B,f.members[f.company.B],'OUT']]);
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
test('lost response but recorded: after refresh only the exact owned row is queried, not another punch',async()=>{
 const f=fixture({send:(w,receipt,rows)=>{rows.push(receipt(w));throw Error('transport');}});
 const first=f.env.clockPunch('IN');f.agree(0);
 await assert.rejects(first,/不代表成功/);
 assert.equal(f.messages.length,0);
 assert.equal(f.storage.size,1);
 const saved=JSON.parse([...f.storage.values()][0]);
 assert.deepEqual(Object.keys(saved).sort(),['created','key','kind','member']);
 assert.equal(saved.key,f.writes[0].key);
 const after=fixture({storage:f.storage,gps:false,gpsRequired:false,read:q=>{
  assert.deepEqual(Object.fromEntries(q),{select:'id,tenant_id,member_id,actor_id,kind,punched_at,source,idempotency_key',
   tenant_id:'eq.'+f.company.A,member_id:'eq.'+f.members[f.company.A],actor_id:'eq.'+f.app.user.id,
   idempotency_key:'eq.'+saved.key,limit:'2'});
  return f.rows;
 }});
 await after.env.clockPunch(null,{verifyOnly:true});
 assert.equal(after.writes.length,0);assert.equal(after.reads.length,1);
 assert.equal(after.storage.size,0);
 assert.match(after.messages[0],/已確認IN打卡.*2026-12-06T01:30:01.123Z/);
});
test('lost request without a record: require the original action, exact checked read, same key',async()=>{
 let next=0;
 const f=fixture({gps:false,gpsRequired:false,send:(w,receipt)=>{if(++next===1)throw Error('transport');return receipt(w);}});
 await assert.rejects(f.env.clockPunch('IN'),/不代表成功/);
 await assert.rejects(f.env.clockPunch(null,{verifyOnly:true}),/還沒有查到/);
 await assert.rejects(f.env.clockPunch('OUT'),/不會送出新的打卡類型/);
 assert.equal(f.writes.length,1);
 await f.env.clockPunch('IN');
 assert.deepEqual(f.writes.map(w=>[w.kind,w.key]),[['IN','wm-'+recoveryId(101)],['IN','wm-'+recoveryId(101)]]);
 assert.equal(f.reads.length,3);assert.equal(f.storage.size,0);
});
test('mismatched receipt, query errors and offline cannot announce success or trigger another write',async()=>{
 let response;
 const f=fixture({gps:false,gpsRequired:false,send:(w,receipt)=>({...receipt(w),kind:'OUT'}),
  read:()=>{if(response) return response;throw Error('read unavailable');}});
 assert.equal(f.messages.length,0);
 await assert.rejects(f.env.clockPunch('IN'),/回傳無法核對/);
 assert.equal(f.writes.length,1);
 await assert.rejects(f.env.clockPunch('IN'),/沒有重送/);
 response=[{id:recoveryId(999),tenant_id:f.company.B}];
 await assert.rejects(f.env.clockPunch('IN'),/沒有重送/);
 f.navigator.onLine=false;
 await assert.rejects(f.env.clockPunch('IN'),/目前離線/);
 assert.equal(f.writes.length,1);assert.equal(f.messages.length,0);assert.equal(f.storage.size,1);
});
test('scope switch and return while confirming a pending receipt cannot silently POST',async()=>{
 let release;
 const f=fixture({gps:false,gpsRequired:false,send:()=>{throw Error('transport');},
  read:()=>new Promise(r=>{release=r;})});
 await assert.rejects(f.env.clockPunch('IN'),/不代表成功/);
 const lookup=f.env.clockPunch('IN');
 f.switchTo('B');f.switchTo('A');release([]);
 await assert.rejects(lookup,/已變更/);
 assert.equal(f.writes.length,1);assert.equal(f.storage.size,1);
});
test('expired retry does not silently backdate or send with a new key after a confirmed empty read',async()=>{
 const f=fixture({gps:false,gpsRequired:false,send:()=>{throw Error('transport');}});
 await assert.rejects(f.env.clockPunch('IN'),/不代表成功/);
 f.advance(121000);
 await assert.rejects(f.env.clockPunch('IN'),/超過重送期限/);
 await assert.rejects(f.env.clockPunch('OUT'),/超過重送期限/);
 assert.equal(f.reads.length,2);assert.equal(f.writes.length,1);assert.equal(f.storage.size,1);
 f.env.confirm=()=>false;
 await f.env.clockPunch(null,{verifyOnly:true,closeExpired:true});
 assert.equal(f.storage.size,1);assert.equal(f.writes.length,1);
 f.env.confirm=()=>true;
 await f.env.clockPunch(null,{verifyOnly:true,closeExpired:true});
 assert.equal(f.reads.length,4);assert.equal(f.storage.size,0);assert.equal(f.writes.length,1);
});
test('logout removes only punch recovery keys, while a definite first denial is not marked successful',async()=>{
 const f=fixture({gps:false,gpsRequired:false,
  send:()=>{throw Object.assign(Error('不在打卡範圍內'),{httpStatus:400});}});
 await assert.rejects(f.env.clockPunch('IN'),/伺服器未接受打卡/);
 assert.equal(f.storage.size,0);assert.equal(f.messages.length,0);
 f.storage.set('different-project','kept');f.storage.set('wm_punch_recovery_v1:fake','discard');
 f.env.wfClearPunchRecovery();assert.deepEqual([...f.storage],[['different-project','kept']]);
});
test('demo keeps its isolated attendance action and skips real recovery traffic',async()=>{
 const f=fixture({mode:'demo',gps:false,gpsRequired:false});
 await f.env.clockPunch('IN');
 assert.equal(f.writes[0].name,'clock');assert.equal(f.reads.length,0);assert.equal(f.storage.size,0);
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
 env.caseRows=[event];
 vm.runInContext('wfAttendanceCaseSearch={key:wfAttendanceCaseKey(),data:app.data,rows:caseRows}',env);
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

function datedAnomalyFixture({role='manager',count=502,short=false,stale,finalCount=count}={}){
 const tenant=anomalyUuid(101),member=anomalyUuid(102),user=anomalyUuid(103);
 const app={mode:'real',tab:'anomalies',token:'fake',tenantId:tenant,user:{id:user},data:{},
  anomalyFrom:'2027-01-20',anomalyThrough:'2027-01-20'};
 const traffic=[];
 let heads=0;
 const env=vm.createContext({app,URLSearchParams,role:()=>role,render(){},
  dayAdd:(s,n)=>new Date(Date.parse(s+'T12:00:00Z')+n*86400000).toISOString().slice(0,10),
  wfWorkspaceScope:()=>[app.mode,app.tenantId,app.user.id,app.epoch].join('|'),
  wfVerifyScopedScheduleRole:async(_t,_u,_r,check)=>{check();return {id:member};},
  call:async(url,method)=>{
   const q=new URLSearchParams(url.split('?')[1]);traffic.push(method);
   assert.equal(method,'HEAD');assert.match(q.get('select'),/shift:wm_shifts!inner/);
   assert.equal(q.get('tenant_id'),'eq.'+tenant);assert.equal(q.get('shift.tenant_id'),'eq.'+tenant);
   assert.equal(q.get('shift.and'),'(starts_at.gte.2027-01-19T16:00:00.000Z,starts_at.lt.2027-01-20T16:00:00.000Z)');
   assert.equal(q.get('member_id'),role==='employee'?'eq.'+member:null);
   return heads++===0?count:finalCount;
  },
  query:async(table,params)=>{
   const q=new URLSearchParams(params);traffic.push('GET');
   assert.equal(table,'wm_attendance_anomalies');assert.equal(q.get('order'),'created_at.asc,id.asc');
   assert.equal(q.get('member_id'),role==='employee'?'eq.'+member:null);
   stale?.(app);
   if(short)return [];
   return Array.from({length:Number(q.get('limit'))},(_,n)=>{
    const i=Number(q.get('offset'))+n,shift=anomalyUuid(2000+i);
    return {id:anomalyUuid(1000+i),tenant_id:tenant,member_id:member,shift_id:shift,
     expected_at:'2027-01-20T19:00:00Z',shift:{id:shift,tenant_id:tenant,member_id:member,starts_at:'2027-01-20T14:00:00Z'}};
   });
  }
 });
 const part=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
 vm.runInContext(part('let wfAttendanceCaseSearch=','function wfOwnMissingAnomaly(')+
  part('async function wfHistoryPages(','async function wfExportAttendanceHistory('),env);
 return {env,app,traffic};
}

test('historic anomaly queue follows Taipei shift start and reads over 500 rows without writes',async()=>{
 for(const role of ['manager','employee']){
  const f=datedAnomalyFixture({role});await f.env.wfLoadAttendanceCases();
  assert.deepEqual(f.traffic,['HEAD','GET','GET','HEAD']);assert.equal(f.env.wfAttendanceCaseItems().length,502);
 }
});
test('partial or changing counts for attendance cases are errors rather than empty results',async()=>{
 for(const options of [{short:true},{finalCount:501},{count:4001}]){
  const f=datedAnomalyFixture(options);await f.env.wfLoadAttendanceCases();
  assert.ok(f.env.wfAttendanceResult().error);assert.equal(f.env.wfAttendanceResult().rows,null);
 }
 const f=datedAnomalyFixture({count:0});await f.env.wfLoadAttendanceCases();
 assert.equal(f.env.wfAttendanceResult().error,null);assert.equal(f.env.wfAttendanceResult().rows.length,0);
});
test('stale attendance results cannot publish after scope, date, identity or reload changes',async()=>{
 for(const stale of [a=>{a.epoch=2;},a=>{a.anomalyThrough='2027-01-22';},a=>{a.data={};},a=>{a.user={id:anomalyUuid(303)};}]){
  const f=datedAnomalyFixture({stale});await f.env.wfLoadAttendanceCases();
  assert.equal(f.env.wfAttendanceResult(),null);assert.deepEqual(f.traffic,['HEAD','GET']);
 }
});
test('attendance date validation rejects impossible dates and more than 31 days',()=>{
 const {env}=datedAnomalyFixture();
 for(const [a,b] of [['2027-02-30','2027-03-01'],['2027-01-20','2027-01-19'],['2027-01-01','2027-02-01']])
  assert.throws(()=>env.wfAttendanceCaseDates(a,b),/最多 31 天/);
 assert.equal(env.wfAttendanceCaseDates('2027-01-01','2027-01-31').end,'2027-01-31T16:00:00.000Z');
});
