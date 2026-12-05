import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function between(start,end){
 const i=source.indexOf(start),j=source.indexOf(end,i+start.length);
 assert.ok(i>=0&&j>i,'Workforce reload source markers must exist');
 return source.slice(i,j);
}
const nextTurn=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){
 let resolve,reject;
 const promise=new Promise((res,rej)=>{resolve=res;reject=rej;});
 return {promise,resolve,reject};
}
function fixture({blockedMembers,blockedBalances,fromDemo}={}){
 const requestA=deferred(),app={
  mode:'real',token:'test-token',tenantId:'fixture-a',user:{id:'fixture-user'},
  tenants:[],data:{tenant:{id:'fixture-a'},members:[]},focusMember:'',busy:false
 };
 if(fromDemo)Object.assign(app,{mode:'demo',token:null,user:null,tenantId:'demo',data:null});
 const dom={tenantPicker:{},appContent:{},pageActions:{},connectionLabel:{}};
 const renders=[],rpc=[],reads=[];
 const membersFor=tenant=>[{id:'employee-'+tenant,tenant_id:tenant,user_id:'fixture-user',role:'employee'}];
 const ctx=vm.createContext({
  app,$:id=>dom[id],esc:String,today:()=>'2026-12-04',wfAuthGeneration:0,
  clearWorkforceQr:()=>{},closeModal:()=>{},banner:()=>{},
  render:()=>renders.push({selected:app.tenantId,data:app.data?.tenant?.id}),
  query:async(table,params)=>{
   const tenant=params.match(/tenant_id=eq\.([^&]+)/)?.[1];
   reads.push([table,tenant]);
   if(table==='wm_tenants')return [{id:'fixture-a'},{id:'fixture-b'}];
   if(table==='wm_members'){
    if(tenant==='fixture-a'&&blockedMembers&&!requestA.used){
     requestA.used=true;
     await requestA.promise;
    }
    return membersFor(tenant);
   }
   return [];
  },
  demo:async()=>{
   requestA.used=true;
   await requestA.promise;
   return {tenant:{id:'demo'},members:[]};
  },
  call:async(path,method,args)=>{
   rpc.push([path,args.p_tenant,args.p_member]);
   if(path.endsWith('wm_leave_balances')&&args.p_tenant==='fixture-a'&&blockedBalances){
    await requestA.promise;
   }
   return [];
  }
 });
 vm.runInContext(
  between('let wfWorkspaceGeneration=0;','async function call(')+
  between('function role()','function banner(')+
  between('async function reload(','async function action(')+
  between('function wfSelectMember(', 'function requestShortcutButtons(')+
  between("$('tenantPicker').onchange=","$('appContent').addEventListener('change'"),ctx);
 return {app,ctx,dom,renders,rpc,reads,requestA,change:tenant=>dom.tenantPicker.onchange({target:{value:tenant}})};
}

test('switching while tenant rows are pending never issues another tenant RPC for the old member',async()=>{
 const f=fixture({blockedMembers:true});
 const pending=f.ctx.reload(true);
 await nextTurn();
 assert.ok(f.requestA.used);
 await f.change('fixture-b');
 f.requestA.resolve();
 await pending;
 assert.ok(f.rpc.some(([path,tenant,member])=>path.endsWith('wm_leave_balances')&&tenant==='fixture-b'&&member==='employee-fixture-b'));
 assert.ok(!f.rpc.some(([,tenant,member])=>tenant==='fixture-b'&&member==='employee-fixture-a'));
 assert.deepEqual(f.renders,[{selected:'fixture-b',data:'fixture-b'}]);
});

test('switching while follow-up balances are pending never mutates cleared or replacement data',async()=>{
 const f=fixture({blockedBalances:true});
 const pending=f.ctx.reload(true);
 await nextTurn();
 assert.ok(f.rpc.some(([path,tenant])=>path.endsWith('wm_leave_balances')&&tenant==='fixture-a'));
 await f.change('fixture-b');
 assert.equal(f.app.data,null);
 f.requestA.resolve();
 await pending;
 assert.equal(f.app.data.tenant.id,'fixture-b');
 assert.doesNotMatch(f.dom.appContent.innerHTML,/Cannot (?:read|set) properties/);
 assert.deepEqual(f.renders,[{selected:'fixture-b',data:'fixture-b'}]);
});

test('late stale errors do not replace the new workspace loading screen',async()=>{
 const f=fixture({blockedMembers:true});
 const pending=f.ctx.reload(true);
 await nextTurn();
 await f.change('fixture-b');
 f.requestA.reject(new Error('fixture-a private workspace error'));
 await pending;
 assert.doesNotMatch(f.dom.appContent.innerHTML,/private workspace error/);
 assert.deepEqual(f.renders,[{selected:'fixture-b',data:'fixture-b'}]);
});

test('a token rotation for the same signed-in identity does not reload all employee datasets',async()=>{
 const f=fixture({blockedMembers:true});
 const pending=f.ctx.reload(true);
 await nextTurn();
 f.app.token='rotated-token-same-user';
 f.requestA.resolve();
 await pending;
 assert.equal(f.reads.filter(([table])=>table==='wm_members').length,1);
 assert.deepEqual(f.renders,[{selected:'fixture-a',data:'fixture-a'}]);
});

test('real login discards an unfinished public demo load and selects the authenticated workspace',async()=>{
 const f=fixture({fromDemo:true});
 const demo=f.ctx.reload(true);
 await nextTurn();
 assert.ok(f.requestA.used);
 f.ctx.wfAuthGeneration++;
 Object.assign(f.app,{mode:'real',token:'real-token',user:{id:'fixture-user'},tenantId:''});
 await f.ctx.reload(true);
 f.requestA.resolve();
 await demo;
 assert.deepEqual(f.renders,[{selected:'fixture-a',data:'fixture-a'}]);
});

test('leaving and returning before an in-flight response arrives still loads a fresh snapshot',async()=>{
 const f=fixture({blockedMembers:true});
 const pending=f.ctx.reload(true);
 await nextTurn();
 await f.change('fixture-b');
 await f.change('fixture-a');
 f.requestA.resolve();
 await pending;
 assert.equal(f.reads.filter(([table])=>table==='wm_members').length,2);
 assert.equal(f.rpc.filter(([path])=>path.endsWith('wm_leave_balances')).length,1);
 assert.deepEqual(f.renders,[{selected:'fixture-a',data:'fixture-a'}]);
});

function inboxFixture({rpcResult=true,alterRows=x=>x,stall,getScope}={}){
 const id=n=>'17900000-0000-4000-8000-'+String(n).padStart(12,'0');
 const tenant=id(1),member=id(2),user=id(3),own={id:member,tenant_id:tenant,user_id:user,role:'employee',status:'active'};
 const rows=Array.from({length:65},(_,i)=>({id:id(1000-i),tenant_id:tenant,recipient_member_id:member,
  created_at:i<40?'2027-01-10T00:00:00.999998+00:00':'2027-01-10T00:00:00.999997+00:00',read_at:null}));
 const app={tab:'inbox',mode:'real',tenantId:tenant,user:{id:user},token:'mock',data:{notifications:rows.slice(0,4)},epoch:0};
 const reads=[],writes=[],notices=[];
 const env=vm.createContext({app,URLSearchParams,role:()=>app.role||'employee',
  wfWorkspaceScope:()=>[app.tenantId,app.user.id,app.epoch].join('|'),person:()=>own,render(){},reload:async()=>{},
  banner:(text,bad)=>notices.push([text,Boolean(bad)]),
  wfVerifyScopedScheduleRole:async(t,u,r,check)=>{
   assert.deepEqual([t,u,r],[tenant,user,'employee']);check();return own;
  },
  query:async(table,params)=>{
   const q=new URLSearchParams(params);reads.push(q);
   assert.equal(table,'wm_notifications');assert.equal(q.get('tenant_id'),'eq.'+tenant);
   assert.equal(q.get('recipient_member_id'),'eq.'+member);assert.equal(q.get('read_at'),'is.null');
   if(q.has('id')){if(stall)await stall.promise;return rows.filter(r=>!r.read_at&&q.get('id')==='eq.'+r.id);}
   assert.equal(q.get('order'),'created_at.desc,id.desc');assert.equal(q.get('limit'),'31');
   const cursor=q.get('or')?.match(/id\.lt\.([a-f0-9-]+)/)?.[1];
   if(cursor){
    const pivot=rows.find(r=>r.id===cursor);
    assert.equal(q.get('or'),'(created_at.lt.'+pivot.created_at+',and(created_at.eq.'+pivot.created_at+',id.lt.'+pivot.id+'))');
   }
   if(getScope)await getScope(app);
   return alterRows(rows.slice(cursor?rows.findIndex(r=>r.id===cursor)+1:0).filter(r=>!r.read_at).slice(0,31));
  },
  call:async(url,method,body)=>{
   assert.equal(url,'/rest/v1/rpc/wm_mark_notification_read');assert.equal(method,'POST');
   writes.push(body.p_id);
   if(rpcResult===true)rows.find(x=>x.id===body.p_id).read_at='2027-01-11T00:00:00Z';
   return rpcResult;
  }
 });
 vm.runInContext(between('function wfRequestHistoryOrder(','async function wfLoadRequestHistory(')+
  between('const wfInboxPageSize=','function showInbox(){'),env);
 return {env,app,reads,writes,notices,rows,id};
}

test('unread inbox traverses stable keyset pages even for identical timestamps and can go back',async()=>{
 const f=inboxFixture();await f.env.wfLoadUnreadInbox();
 const first=f.env.wfUnreadPage();assert.equal(first.rows.length,30);assert.equal(first.more,true);
 await f.env.wfLoadUnreadInbox('next');const second=f.env.wfUnreadPage();
 assert.equal(second.rows.length,30);assert.equal(second.more,true);
 await f.env.wfLoadUnreadInbox('next');const third=f.env.wfUnreadPage();
 assert.equal(third.rows.length,5);assert.equal(third.more,false);
 assert.deepEqual([...first.rows,...second.rows,...third.rows].map(r=>r.id),f.rows.map(r=>r.id));
 await f.env.wfLoadUnreadInbox('prior');
 assert.deepEqual(Array.from(f.env.wfUnreadPage().rows,r=>r.id),Array.from(second.rows,r=>r.id));assert.deepEqual(f.writes,[]);
});
test('old unread marks require an exact scoped row, Boolean true and no optimistic success',async()=>{
 for(const rpcResult of [false,'true',true]){
  const f=inboxFixture({rpcResult});await f.env.wfLoadUnreadInbox();await f.env.wfLoadUnreadInbox('next');
  const id=f.env.wfUnreadPage().rows[0].id;await f.env.wfMarkInboxRead(id);
  assert.deepEqual(f.writes,[id]);assert.equal(f.reads.find(r=>r.has('id')).get('id'),'eq.'+id);
  if(rpcResult===true){
   assert.deepEqual(f.notices,[['已標記已讀',false]]);assert.equal(f.rows.find(x=>x.id===id).read_at,'2027-01-11T00:00:00Z');
  }else{
   assert.deepEqual(f.notices,[['無法確認已讀，請重新查詢',true]]);assert.equal(f.rows.find(x=>x.id===id).read_at,null);
  }
 }
});
test('other recipient, tenant or duplicate rows are rejected rather than displayed',async()=>{
 for(const patch of [r=>({...r,recipient_member_id:'different'}),r=>({...r,tenant_id:'other'}),r=>r]){
  const f=inboxFixture({alterRows:rows=>[patch(rows[0]),...rows.slice(0,10)]});
  await f.env.wfLoadUnreadInbox();
  assert.equal(f.env.wfUnreadPage().rows,null);assert.match(f.env.wfUnreadPage().error,/範圍/);assert.deepEqual(f.writes,[]);
 }
});
test('old unread response is discarded and a pending mark cannot write after A to B to A',async()=>{
 const listing=inboxFixture({getScope:a=>{a.epoch++;}});
 await listing.env.wfLoadUnreadInbox();assert.equal(listing.env.wfUnreadPage(),null);
 const stall=deferred(),f=inboxFixture({stall});await f.env.wfLoadUnreadInbox();
 const id=f.env.wfUnreadPage().rows[0].id,p=f.env.wfMarkInboxRead(id);
 await nextTurn();const t=f.app.tenantId;f.app.tenantId=f.id(999);f.app.epoch++;f.app.tenantId=t;f.app.epoch++;
 stall.resolve();await p;
 assert.deepEqual(f.writes,[]);assert.deepEqual(f.notices,[]);
});
test('duplicate clicks in same inbox send no duplicate mark request',async()=>{
 const stall=deferred(),f=inboxFixture({stall});await f.env.wfLoadUnreadInbox();
 const id=f.env.wfUnreadPage().rows[0].id,first=f.env.wfMarkInboxRead(id);
 await nextTurn();await f.env.wfMarkInboxRead(id);stall.resolve();await first;assert.deepEqual(f.writes,[id]);
});

function pendingAvailabilityFixture({acting='manager',count=502,partial=false,endCount=count,foreign=false,decisionProof,holdExact}={}){
 const u=n=>'18000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const tenant=u(991),user=u(992),ownId=u(993),otherId=u(994),siblingId=u(995);
 const own={id:ownId,tenant_id:tenant,user_id:user,status:'active',role:acting};
 const listed={id:otherId,tenant_id:tenant,user_id:u(996),status:'active',role:'employee',reports_to:ownId};
 const sibling={id:siblingId,tenant_id:tenant,user_id:u(997),status:'active',role:'employee'};
 const app={mode:'real',tab:'schedule',date:'2027-02-07',tenantId:tenant,user:{id:user},token:'mock',epoch:0,
  data:{members:[own,listed,sibling]}};
 const fixtureMember=acting==='employee'?own:foreign?sibling:listed,requests=[],toasts=[];
 const records=Array.from({length:count},(_,i)=>({id:u(i+1000),tenant_id:tenant,member_id:fixtureMember.id,member:fixtureMember,
  status:'pending',available:false,note:'synthetic',starts_at:'2027-02-06T14:00:00Z',ends_at:'2027-02-06T19:00:00Z'}));
 let heads=0,hasWritten=false;
 const env=vm.createContext({
  app,URLSearchParams,person:id=>app.data.members.find(m=>m.id===id),role:()=>acting,
  wfCanReview:id=>acting!=='employee'&&id===listed.id,
  wfWorkspaceScope:()=>[app.mode,app.tenantId,app.user.id,app.epoch].join('|'),
  wfStaffingDays:()=>['2027-02-07','2027-02-07'],
  wfAttendanceCaseDates:(a,b)=>{assert.deepEqual([a,b],['2027-02-07','2027-02-07']);
   return {begin:'2027-02-06T16:00:00.000Z',end:'2027-02-07T16:00:00.000Z'};},
  wfVerifyScopedScheduleRole:async(t,a,r,check)=>{check();assert.deepEqual([t,a,r],[tenant,user,acting]);return own;},
  reload:async()=>{},render(){},closeModal(){},banner:m=>toasts.push(m),
  call:async(url,method,body)=>{
   requests.push([method,url,body]);
   if(method==='HEAD'){
    const q=new URLSearchParams(url.split('?')[1]);
    assert.equal(q.get('tenant_id'),'eq.'+tenant);assert.equal(q.get('status'),'eq.pending');
    assert.equal(q.get('starts_at'),'lt.2027-02-07T16:00:00.000Z');assert.equal(q.get('ends_at'),'gt.2027-02-06T16:00:00.000Z');
    assert.equal(q.get('member.status'),'eq.active');
    assert.equal(q.get('member_id'),acting==='employee'?'eq.'+ownId:null);
    return hasWritten?0:heads++===0?count:endCount;
   }
   assert.equal(method,'POST');
   assert.equal(body.p_availability,records[0].id);
   const ownAction=acting==='employee';
   assert.equal(url,'/rest/v1/rpc/'+(ownAction?'wm_withdraw_availability':'wm_review_availability'));
   if(!ownAction)assert.equal(body.p_approved,true);
   hasWritten=true;
   return decisionProof===false?{id:u(400),status:'rejected'}:{id:records[0].id,status:ownAction?'withdrawn':'approved'};
  },
  query:async(table,params)=>{
   const q=new URLSearchParams(params);requests.push(['GET',table,q]);assert.equal(table,'wm_availability');
   assert.equal(q.get('tenant_id'),'eq.'+tenant);assert.equal(q.get('status'),'eq.pending');
   if(q.has('id')){
    assert.equal(q.get('id'),'eq.'+records[0].id);
    assert.equal(q.get('member_id'),'eq.'+fixtureMember.id);
    if(holdExact)await holdExact.promise;
    return [records[0]];
   }
   assert.equal(q.get('member_id'),acting==='employee'?'eq.'+ownId:null);
   return partial?[]:records.slice(Number(q.get('offset')),Number(q.get('offset'))+Number(q.get('limit')));
  }
 });
 vm.runInContext(between('let wfPendingAvailability=','const wfPriorAvailabilitySchedule=')+
   between('async function wfHistoryPages(','async function wfExportAttendanceHistory('),env);
 return {app,env,requests,toasts,records};
}
test('pending availability uses exact Taiwan overlap, reads 502 records, and does not write on lookup',async()=>{
 for(const acting of ['manager','employee']){
  const f=pendingAvailabilityFixture({acting});await f.env.wfLoadPendingAvailability();
  assert.equal(f.env.wfPendingQueue().rows.length,502);assert.deepEqual(f.requests.map(r=>r[0]),['HEAD','GET','GET','HEAD']);
 }
});
test('pending availability fails closed for another roster, partial page, or changing total',async()=>{
 for(const opts of [{foreign:true},{partial:true},{endCount:501}]){
  const f=pendingAvailabilityFixture(opts);await f.env.wfLoadPendingAvailability();
  assert.equal(f.env.wfPendingQueue().rows,null);assert.ok(f.env.wfPendingQueue().error);
  assert.equal(f.requests.some(r=>r[0]==='POST'),false);
 }
});
test('availability review and withdrawal require exact pending row and confirmed server result',async()=>{
 for(const acting of ['manager','employee']){
  const f=pendingAvailabilityFixture({acting,count:1});await f.env.wfLoadPendingAvailability();
  const q=f.env.wfPendingQueue(),action=acting==='employee'?'withdrawn':'approved';
  await f.env.wfSavePendingAvailability(q.rows[0],action,'fixture',q);
  assert.equal(f.toasts.length,1);assert.equal(f.requests.filter(r=>r[0]==='POST').length,1);
 }
 const f=pendingAvailabilityFixture({count:1,decisionProof:false});await f.env.wfLoadPendingAvailability();
 const q=f.env.wfPendingQueue();
 await assert.rejects(f.env.wfSavePendingAvailability(q.rows[0],'approved','fixture',q),/無法確認/);
 assert.deepEqual(f.toasts,[]);
});
test('pending review never sends after A/B/A and employee cannot review',async()=>{
 const holdExact=deferred(),f=pendingAvailabilityFixture({count:1,holdExact});await f.env.wfLoadPendingAvailability();
 const q=f.env.wfPendingQueue(),submit=f.env.wfSavePendingAvailability(q.rows[0],'approved','fixture',q);
 await nextTurn();f.app.epoch+=2;holdExact.resolve();await submit;
 assert.equal(f.requests.some(r=>r[0]==='POST'),false);assert.deepEqual(f.toasts,[]);
 const own=pendingAvailabilityFixture({acting:'employee',count:1});await own.env.wfLoadPendingAvailability();
 const queue=own.env.wfPendingQueue();
 await assert.rejects(own.env.wfSavePendingAvailability(queue.rows[0],'approved','fixture',queue),/沒有執行/);
 assert.equal(own.requests.some(r=>r[0]==='POST'),false);
});

function leaveBalanceFixture({role='employee',reply}={}){
 const id=n=>'07ee0000-0000-4000-8000-'+String(n).padStart(12,'0');
 const tenant=id(1),self=id(2),user=id(3),peer=id(4),otherTenant=id(5);
 const me={id:self,tenant_id:tenant,user_id:user,display_name:'虛構自己',role,status:'active'};
 const coworker={...me,id:peer,user_id:id(6),display_name:'虛構同事',role:'employee'};
 const other={...me,id:id(7),tenant_id:otherTenant,display_name:'其他企業'};
 const policy={id:id(8),leave_kind:'annual',effective_from:'2024-02-21'};
 const old={policy_id:policy.id,kind:'annual',label:'舊版週年制',year:2024,starts_on:'2024-02-29',ends_before:'2025-02-28',yearly_basis:'anniversary',
  granted_hours:40.25,carryover_hours:2.25,approved_hours:29,pending_hours:1.5,remaining_hours:12};
 const latest={...old,policy_id:id(9),label:'新版曆年制',year:2026,starts_on:'2026-01-01',ends_before:'2027-01-01',yearly_basis:'calendar',remaining_hours:55};
 const app={mode:'real',tab:'requests',token:'synthetic',tenantId:tenant,user:{id:user},generation:0,
  data:{members:[me,coworker,other],leavePolicies:[policy],leaveBalanceOn:'2026-12-05',leaveBalances:{[self]:[latest]}}};
 const dom={balanceMember:{value:self},wfBalanceDate:{value:'2026-12-05'},wfBalanceOutput:{innerHTML:''},appContent:{addEventListener(){}}};
 const reads=[];
 const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const ctx=vm.createContext({app,role:()=>me.role,today:()=>'2026-12-05',$:id=>dom[id],esc,
  options:(rows,label,value)=>rows.map(r=>'<option '+(r.id===value?'selected ':'')+'value="'+r.id+'">'+label(r)+'</option>').join(''),
  dayAdd:(day,n)=>{const x=new Date(day+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);},
  wfWorkspaceScope:()=>[app.mode,app.tenantId,app.user.id,app.generation].join('|'),
  call:async(path,method,args,token)=>{
   assert.equal(path,'/rest/v1/rpc/wm_leave_balances');assert.equal(method,'POST');assert.equal(token,'synthetic');
   reads.push(args);return reply?reply(args,reads.length):args.p_on==='2026-12-05'?[latest]:[old];
  }
 });
 vm.runInContext(between('function wfValidWeeklyDate(','function wfWeeklyKey(')+
  between('let wfLeaveBalanceView=null;','const previousStageApprovals=approvals;'),ctx);
 const edit=(on,member=self)=>{dom.wfBalanceDate.value=on;dom.balanceMember.value=member;ctx.wfEditLeaveBalance();};
 const lookup=()=>ctx.refreshLeaveMemberBalance(dom.balanceMember.value,dom.wfBalanceDate.value);
 return {id,self,peer,otherTenant,tenant,latest,old,app,ctx,dom,reads,edit,lookup};
}
test('leave balance selects the effective server period without mixing anniversary, current, or accrued totals',async()=>{
 const f=leaveBalanceFixture();
 const initial=f.ctx.wfLeaveBalancePanel(f.self);
 assert.match(initial,/新版曆年制/);
 assert.match(initial,/2026-01-01 ～ 2026-12-31/);
 assert.doesNotMatch(initial,/虛構同事|其他企業/);
 f.edit('2025-02-27');
 assert.doesNotMatch(f.dom.wfBalanceOutput.innerHTML,/新版曆年制|55 小時/);
 await f.lookup();
 assert.deepEqual(f.reads.map(r=>[r.p_tenant,r.p_member,r.p_on]),[[f.tenant,f.self,'2025-02-27']]);
 const out=f.dom.wfBalanceOutput.innerHTML;
 assert.match(out,/舊版週年制/);assert.match(out,/適用假別版本自 2024-02-21 生效/);
 assert.match(out,/2024-02-29 ～ 2025-02-27/);
 assert.match(out,/可用 12 小時/);assert.match(out,/核定 40\.25 小時、結轉 2\.25 小時、已核准 29 小時、待審保留 1\.5 小時/);
 assert.match(out,/不是當時保存的快照/);
 assert.equal(f.app.data.leaveBalances[f.self][0],f.latest,"read cannot mutate today's app ledger snapshot");
});
test('leave balance rejects invalid dates and out-of-scope employees before any RPC',async()=>{
 const f=leaveBalanceFixture();
 f.edit('2026-02-30');await assert.rejects(f.lookup(),/有效的額度查詢日期/);
 f.edit('2026-12-05',f.peer);await assert.rejects(f.lookup(),/查詢範圍/);
 assert.deepEqual(f.reads,[]);
 const manager=leaveBalanceFixture({role:'manager'});
 assert.match(manager.ctx.wfLeaveBalancePanel(manager.self),/虛構同事/);
 assert.doesNotMatch(manager.ctx.wfLeaveBalancePanel(manager.self),/其他企業/);
 manager.edit('2026-12-05',manager.peer);await manager.lookup();
 assert.equal(manager.reads[0].p_member,manager.peer);
});
test('leave balance refuses malformed periods and reports zero effective policies distinctly',async()=>{
 let response=[];const f=leaveBalanceFixture({reply:()=>response});
 f.edit('2025-02-27');
 response=[{...f.old,ends_before:'2025-02-27'}];
 await f.lookup();assert.match(f.dom.wfBalanceOutput.innerHTML,/期間或時數無法確認/);
 response=[{...f.old,pending_hours:null}];
 await f.lookup();assert.match(f.dom.wfBalanceOutput.innerHTML,/期間或時數無法確認/);
 response=[f.old,{...f.old,policy_id:f.id(99)}];
 await f.lookup();assert.match(f.dom.wfBalanceOutput.innerHTML,/期間或時數無法確認/);
 response=[];await f.lookup();
 assert.match(f.dom.wfBalanceOutput.innerHTML,/沒有可顯示的生效假別/);
 assert.doesNotMatch(f.dom.wfBalanceOutput.innerHTML,/核定 0 小時/);
});
test('leave balance ignores an older date response after A to B to A, and a stale workspace response',async()=>{
 const old=deferred(),fresh=deferred(),foreign=deferred(),f=leaveBalanceFixture({reply:(_req,n)=>[old,fresh,foreign][n-1].promise});
 f.edit('2025-02-27');const a=f.lookup();
 f.edit('2026-12-05');f.edit('2025-02-27');const b=f.lookup();
 old.resolve([f.old]);await a;
 assert.match(f.dom.wfBalanceOutput.innerHTML,/正在查詢/);
 fresh.resolve([{...f.old,remaining_hours:7}]);await b;
 assert.match(f.dom.wfBalanceOutput.innerHTML,/可用 7 小時/);
 f.edit('2026-12-05');const c=f.lookup();
 f.app.generation+=2;f.app.data={...f.app.data,leaveBalances:{}};
 f.ctx.wfRenderLeaveBalanceOutput();
 foreign.resolve([f.latest]);await c;
 assert.doesNotMatch(f.dom.wfBalanceOutput.innerHTML,/55 小時|新版曆年制/);
});
test('leave balance coalesces duplicate clicks and does not mislabel last midnights data as today',async()=>{
 const pending=deferred(),f=leaveBalanceFixture({reply:()=>pending.promise});
 f.app.data.leaveBalanceOn='2026-12-04';
 assert.doesNotMatch(f.ctx.wfLeaveBalancePanel(f.self),/55 小時/);
 f.edit('2026-12-05');const first=f.lookup();await f.lookup();
 assert.equal(f.reads.length,1);
 pending.resolve([f.latest]);await first;
 assert.match(f.dom.wfBalanceOutput.innerHTML,/55 小時/);
});
