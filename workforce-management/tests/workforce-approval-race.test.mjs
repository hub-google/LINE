import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function fixture({type='correction',reply='approved',failure,foreign=false,demoMode=false}={}){
 const app={mode:demoMode?'demo':'real',token:'fixture',user:{id:'fixture-actor'},
  tenantId:'A',busy:false,data:{requests:[{id:'request',status:'pending',kind:type,member_id:'employee'}]}};
 const requests=[],notes=[],dialogs=[],refreshes=[];
 let closed=0;
 const ctx=vm.createContext({
  app,wfWorkspaceGeneration:0,wfAuthGeneration:0,manager:()=>true,
  confirm:()=>true,esc:String,personLabel:String,kind:String,modalForm:(name,fields,submit)=>({name,fields,submit}),
  openModal:(title,contents)=>dialogs.push({title,contents}),
  closeModal:()=>{closed++;},
  call:async(url,method,body)=>{
   requests.push({url,method,body});
   if(foreign){app.tenantId='B';app.reloadQueued=true;ctx.wfWorkspaceGeneration++;}
   if(failure)throw failure;
   return {status:reply};
  },
  demo:async(kind,body)=>{requests.push({url:'demo:'+kind,body});return {status:reply};},
  reload:async()=>{refreshes.push(app.tenantId);app.data.requests[0].status=reply;},
  banner:message=>notes.push(message)
 });
 const a=source.indexOf('function wfWorkspaceScope(){');
 const b=source.indexOf('function wfPendingRequestReview(');
 const c=source.indexOf("document.querySelector('#nav')",b);
 assert.ok(a>=0&&b>0&&c>b);
 vm.runInContext(source.slice(a,source.indexOf('\n}',a)+2)+source.slice(b,c),ctx);
 return {ctx,app,requests,notes,dialogs,refreshes,closed:()=>closed};
}

test('correction rejection prompts for and sends its actual reason',async()=>{
 const f=fixture({reply:'rejected'});
 await f.ctx.approve('request',false);
 assert.equal(f.dialogs[0].contents.name,'request_rejection');
 assert.ok(f.dialogs[0].contents.fields.some(x=>x.name==='note'&&x.html.includes('<textarea')));
 assert.deepEqual(f.requests,[]);
 await assert.rejects(f.ctx.wfReviewRequest('request',false,'   '),/請輸入駁回原因/);
 await assert.rejects(f.ctx.wfReviewRequest('request',false,'x'.repeat(501)),/最多 500 字/);
 await f.ctx.wfReviewRequest('request',false,'  確認時段與原證據不符  ',{isConnected:true});
 assert.equal(f.requests[0].url,'/rest/v1/rpc/wm_decide_request');
 assert.equal(f.requests[0].body.p_note,'確認時段與原證據不符');
 assert.deepEqual(f.refreshes,['A']);
 assert.equal(f.closed(),1);
 assert.deepEqual(f.notes,['這筆申請已駁回']);
});

test('another session winning causes one refresh, no write retry and no false receipt',async()=>{
 const f=fixture({failure:Object.assign(Error('已處理，不能重複審核'),{httpStatus:400})});
 await assert.rejects(f.ctx.wfReviewRequest('request',false,'測試理由',{isConnected:true}),/已處理/);
 assert.deepEqual(f.refreshes,['A']);
 assert.equal(f.requests.length,1);
 assert.deepEqual(f.notes,[]);
 assert.equal(f.closed(),1);
 await assert.rejects(f.ctx.approve('request',true),/已處理/);
 assert.equal(f.requests.length,1);
});

test('partial leave stays pending, and a competing 403 reloads without claiming approval',async()=>{
 const f=fixture({type:'leave',reply:'pending'});
 await f.ctx.approve('request',true);
 assert.equal(f.requests[0].url,'/rest/v1/rpc/wm_review_request_step');
 assert.equal(f.app.data.requests[0].status,'pending');
 assert.match(f.notes[0],/待下一位主管/);
 const denied=fixture({type:'leave',failure:Object.assign(Error('沒有審核權限或申請已處理'),{httpStatus:403})});
 await assert.rejects(denied.ctx.approve('request',true),/沒有審核權限/);
 assert.deepEqual(denied.refreshes,['A']);
 assert.equal(denied.requests.length,1);
 assert.deepEqual(denied.notes,[]);
});

test('offline failure does not retry or close the editable rejection draft',async()=>{
 const f=fixture({failure:Error('offline')});
 await assert.rejects(f.ctx.wfReviewRequest('request',false,'測試理由',{isConnected:true}),/offline/);
 assert.equal(f.requests.length,1);
 assert.deepEqual(f.refreshes,[]);
 assert.equal(f.closed(),0);
 assert.equal(f.app.busy,false);
});

test('an old response does not close the next workspace dialog or show success there',async()=>{
 const f=fixture({foreign:true});
 await f.ctx.wfReviewRequest('request',false,'測試理由',{isConnected:true});
 assert.equal(f.requests.length,1);
 assert.deepEqual(f.refreshes,['B']);
 assert.equal(f.closed(),0);
 assert.deepEqual(f.notes,[]);
});

test('public DEMO uses its original RPC action and the explicit rejection reason',async()=>{
 const f=fixture({demoMode:true,reply:'rejected'});
 await f.ctx.wfReviewRequest('request',false,'純測試理由',{isConnected:true});
 assert.equal(f.requests[0].url,'demo:decide');
 assert.equal(f.requests[0].body.note,'純測試理由');
});

const timelineId=n=>'67400000-0000-4000-8000-'+String(n).padStart(12,'0');
const timelineTenant=timelineId(90),timelineRequest=timelineId(91),timelineMember=timelineId(92);
const initialAction={tenant_id:timelineTenant,request_id:timelineRequest};
function timelineFixture({review=false,own=true,read,count,seed=true,confirmWithdrawal,runAction}={}){
 const user=timelineId(93);
 const request={id:timelineRequest,tenant_id:timelineTenant,member_id:timelineMember,kind:'leave',status:'approved',created_at:'2026-12-01T01:00:00+00:00',starts_at:'2026-12-04T00:00:00+00:00',ends_at:'2026-12-04T04:00:00+00:00'};
 const app={mode:'real',token:'fixture',tenantId:timelineTenant,user:{id:user},tab:review?'approvals':'requests',
  data:{members:own?[{id:timelineMember,tenant_id:timelineTenant,user_id:user,status:'active'}]:[],requests:[request]}};
 const body={isConnected:true,textContent:'',innerHTML:''};
 const calls=[],countCalls=[],sent=[],confirmations=[];let generation=0;
 const ctx=vm.createContext({
  app,URLSearchParams,wfWorkspaceScope:()=>app.tenantId+'|'+app.user.id+'|'+generation,wfCanReview:id=>review&&id===timelineMember,
  confirm:message=>{confirmations.push(message);return confirmWithdrawal?.()??true;},
  action:async(name,payload)=>{sent.push([name,payload.id]);return runAction?.(name,payload);},
  role:()=>review?'manager':'employee',render:()=>{},today:()=> '2026-12-07',
  dayAdd:(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10),
  call:async(url,method)=>{assert.equal(method,'HEAD');const q=new URLSearchParams(url.split('?')[1]);countCalls.push(q);
   return count?.(q)??1;},
  status:String,esc:String,taiStamp:String,table:(_headers,rows)=>rows.join(''),tr:cells=>cells.join('|'),
  openModal:()=>{},$:()=>body,
  query:async(name,url)=>{
   const q=new URLSearchParams(url);calls.push([name,q]);
   if(q.get('id')?.startsWith('gt.'))return [];
   const x=read?.(name,q,request);
   if(x!==undefined)return x;
   if(name==='wm_members')return [{id:timelineMember,tenant_id:timelineTenant,user_id:user,status:'active',role:review?'manager':'employee'}];
   return name==='wm_requests'?[request]:[];
  }
 });
 const a=source.indexOf('function wfVisibleTimelineRequest('),b=source.indexOf('function requests()',a);
 const end=source.indexOf('async function wfRunStaffingCoverage('),helper=source.indexOf('async function wfReadTenantKeyset(');
 assert.ok(a>=0&&b>a&&helper>=0&&end>helper);
 const verify=source.indexOf('async function wfVerifyScopedScheduleRole('),next=source.indexOf('function wfSchedulePeriod(',verify);
 vm.runInContext(source.slice(a,b)+source.slice(helper,end)+source.slice(verify,next),ctx);
 ctx.wfChangeHistoryCriteria({from:'2026-12-01',to:'2026-12-07',type:'leave'});
 if(seed&&!review){
  ctx.fixtureRequest=request;ctx.fixtureMember=timelineMember;
  vm.runInContext("wfHistoryState={key:wfRequestHistoryKey(),criteria:wfHistoryCriteria(),data:app.data,status:'ready',rows:[fixtureRequest],member:fixtureMember,counts:{leave:1},cursors:[],more:false};",ctx);
 }
 return {ctx,app,calls,body,request,countCalls,sent,confirmations,scopeChanged:()=>{generation++;}};
}

test('authorized reviewer receives exact records, same-time stage before final, and no wire actor or notes',async()=>{
 const same='2026-12-03T03:00:00.0002+00:00';
 const f=timelineFixture({review:true,own:false,read:name=>name==='wm_request_actions'?[
  {...initialAction,id:timelineId(1),at:same,action:'approved',actor_id:'never shown',note:'never shown'},
  {...initialAction,id:timelineId(2),at:same,action:'approval_stage_2'},
  {...initialAction,id:timelineId(3),at:'2026-12-03T03:00:00.0001+00:00',action:'approval_stage_1'},
  {...initialAction,id:timelineId(4),at:'2026-12-02T02:00:00+00:00',action:'submitted'}
 ]:undefined});
 const result=await f.ctx.wfReadRequestTimeline(timelineRequest);
 assert.equal(result.status,'approved');
 assert.deepEqual(Array.from(result.rows,r=>r.event),['送出申請','第 1 關通過','第 2 關通過','申請最終核准']);
 for(const row of result.rows)assert.deepEqual(Object.keys(row),['when','event']);
 assert.equal(f.calls.length,4);
 for(const [table,q] of f.calls){
  assert.equal(q.get('tenant_id'),'eq.'+timelineTenant);
  assert.ok(!q.get('select').match(/actor|note|attachment/));
  if(table==='wm_request_actions')assert.equal(q.get('request_id'),'eq.'+timelineRequest);
  if(table==='wm_requests')assert.equal(q.get('id'),'eq.'+timelineRequest);
 }
});

test('unrelated or RLS-hidden request never triggers an action-log read; empty visible history is labeled unverifiable',async()=>{
 const other=timelineFixture({own:false});
 await assert.rejects(other.ctx.wfReadRequestTimeline(timelineRequest),/查閱權限/);
 assert.equal(other.calls.length,0);
 const hidden=timelineFixture({read:name=>name==='wm_requests'?[]:undefined});
 await assert.rejects(hidden.ctx.wfReadRequestTimeline(timelineRequest),/無法由伺服器確認/);
 assert.deepEqual(hidden.calls.map(x=>x[0]),['wm_requests']);
 const empty=timelineFixture();
 await empty.ctx.wfOpenRequestTimeline(timelineRequest);
 assert.match(empty.body.innerHTML,/查不到可核對的簽核紀錄，不代表沒有進行過審核/);
 assert.doesNotMatch(empty.body.innerHTML,/第 [1-9] 關通過/);
});

test('modal close, tab/company/request switch, or changed server final status fences stale timeline',async()=>{
 for(const change of [
  f=>{f.app.tenantId='different';},f=>{f.app.tab='overview';},f=>{f.app.data={...f.app.data};},f=>{f.body.isConnected=false;}
 ]){
  let release,announce;
  const waiting=new Promise(r=>{release=r;}),started=new Promise(r=>{announce=r;});
  const f=timelineFixture({read:name=>{if(name==='wm_request_actions'){announce();return waiting;}}});
  const work=f.ctx.wfReadRequestTimeline(timelineRequest,()=>f.body.isConnected);
  await started;change(f);release([]);
  await assert.rejects(work,/範圍已變更/);
  assert.equal(f.calls.length,2);
 }
 let seen=0;
 const moved=timelineFixture({read:(name,_q,r)=>name==='wm_requests'?[{...r,status:++seen===1?'pending':'approved'}]:undefined});
 await assert.rejects(moved.ctx.wfReadRequestTimeline(timelineRequest),/狀態剛完成更新/);
});

test('malformed unrelated history fails closed and unknown raw action codes are not rendered',async()=>{
 const f=timelineFixture({read:name=>name==='wm_request_actions'?
  [{...initialAction,id:timelineId(9),request_id:timelineId(19),at:'2026-12-03T03:00Z',action:'submitted'}]:undefined});
 await assert.rejects(f.ctx.wfReadRequestTimeline(timelineRequest),/事件不完整/);
 assert.equal(f.ctx.wfRequestActionLabel('__proto__'),'其他已記錄的處理');
 assert.equal(f.ctx.wfRequestActionLabel('private_flag'),'其他已記錄的處理');
});


test('LVE-06 retains a 301st older overtime application without retrieving private list fields',async()=>{
 let target;
 const f=timelineFixture({seed:false,count:q=>{
  assert.equal(q.get('select'),'id');assert.equal(q.get('member_id'),'eq.'+timelineMember);
  return ({'eq.leave':300,'eq.overtime':1,'eq.correction':0})[q.get('kind')]??301;
 },read:(table,q,r)=>{
  if(table!=='wm_requests')return undefined;
  target={...r,kind:'overtime'};
  assert.equal(q.get('tenant_id'),'eq.'+timelineTenant);assert.equal(q.get('member_id'),'eq.'+timelineMember);
  assert.equal(q.get('kind'),'eq.overtime');
  assert.deepEqual(q.getAll('created_at'),['gte.2026-11-30T16:00:00.000Z','lt.2026-12-07T16:00:00.000Z']);
  assert.doesNotMatch(q.get('select'),/reason|note|attachment/);
  return [target];
 }});
 f.app.data.requests=Array.from({length:300},(_,i)=>({...f.request,id:timelineId(i+100),kind:'leave'}));
 f.ctx.wfChangeHistoryCriteria({type:'overtime'});await f.ctx.wfLoadRequestHistory();
 const state=f.ctx.wfRequestHistoryPage();assert.equal(state.rows[0].id,target.id);
 assert.equal(state.counts.overtime,1);assert.equal(state.counts.all,301);assert.equal(f.countCalls.length,4);
 assert.match(f.ctx.wfHistoryFooter(state),/本頁 1 筆，共 1 筆/);
 f.ctx.wfChangeHistoryCriteria({type:'correction'});assert.equal(f.ctx.wfRequestHistoryPage(),null);
 await assert.rejects(f.ctx.wfReadRequestTimeline(target.id),/無法確認/);
});

test('explicit request explanation queries exactly the selected authorized item, never a list of private reasons',async()=>{
 const f=timelineFixture({read:(table,q,r)=>{
  if(table!=='wm_requests'||!q.get('select').includes('reason'))return undefined;
  assert.equal(q.get('id'),'eq.'+timelineRequest);assert.equal(q.get('member_id'),'eq.'+timelineMember);
  assert.equal(q.get('kind'),'eq.leave');
  return [{...r,reason:'synthetic reason only'}];
 }});
 await f.ctx.wfOpenHistoryReason(timelineRequest);
 assert.equal(f.body.textContent,'synthetic reason only');
 await assert.rejects(f.ctx.wfOpenHistoryReason(timelineId(99)),/已查詢/);
 assert.equal(f.calls.length,1);
});

test('scope and counts fail closed rather than display a partially authorized list',async()=>{
 for(const defect of ['type','tenant','count']){
  const f=timelineFixture({seed:false,
   count:q=>q.get('kind')==='eq.leave'||!q.get('kind')?defect==='count'?2:1:0,
   read:(table,q,r)=>table==='wm_requests'?[{...r,...(defect==='type'?{kind:'overtime'}:defect==='tenant'?{tenant_id:timelineId(80)}:{})}]:undefined});
  await f.ctx.wfLoadRequestHistory();assert.equal(f.ctx.wfRequestHistoryPage(),null);
  assert.match(f.ctx.wfHistoryFooter(f.ctx.wfCurrentRequestHistory()),/無法確認/);
 }
 let resolve,announce;const wait=new Promise(r=>{resolve=r;}),start=new Promise(r=>{announce=r;});
 const pending=timelineFixture({seed:false,count:q=>q.get('kind')==='eq.leave'||!q.get('kind')?1:0,
  read:(table,q,r)=>table==='wm_requests'?(announce(),wait.then(()=>[r])):undefined});
 const active=pending.ctx.wfLoadRequestHistory();await start;
 pending.ctx.wfChangeHistoryCriteria({type:'overtime'});
 pending.ctx.wfChangeHistoryCriteria({type:'leave'});resolve();await active;
 assert.equal(pending.ctx.wfRequestHistoryPage(),null);
});

test('request-history chronological pages retain tied timestamps and fence page cursor exactly',async()=>{
 const f=timelineFixture({seed:false,count:q=>q.get('kind')==='eq.leave'||!q.get('kind')?26:0,
  read:(table,q,r)=>{
   if(table!=='wm_requests')return undefined;
   assert.equal(q.get('order'),'created_at.desc,id.desc');assert.equal(q.get('limit'),'26');
   const oldest={...r,id:timelineId(1)},rows=Array.from({length:26},(_,i)=>({...r,id:timelineId(26-i)}));
   if(q.has('or')){
    assert.ok(q.get('or').includes('id.lt.'+timelineId(2)));return [oldest];
   }
   return rows;
  }});
 await f.ctx.wfLoadRequestHistory();
 assert.equal(f.ctx.wfRequestHistoryPage().rows.length,25);
 await f.ctx.wfLoadRequestHistory('next');
 assert.equal(f.ctx.wfRequestHistoryPage().rows[0].id,timelineId(1));
 assert.match(f.ctx.wfHistoryFooter(f.ctx.wfRequestHistoryPage()),/第 2 頁.*共 26 筆/);
 await f.ctx.wfLoadRequestHistory('prior');
 assert.equal(f.ctx.wfRequestHistoryPage().rows[0].id,timelineId(26));
});

test('older selected request is revalidated by exact authorized date, kind and ID before its timeline',async()=>{
 const olderId=timelineId(98);
 const f=timelineFixture({seed:false,count:q=>q.get('kind')==='eq.leave'||!q.get('kind')?1:0,
  read:(table,q,r)=>{
   if(table==='wm_request_actions'){
    assert.equal(q.get('request_id'),'eq.'+olderId);
    return [{tenant_id:timelineTenant,request_id:olderId,id:timelineId(4),action:'submitted',at:r.created_at}];
   }
   if(table!=='wm_requests')return undefined;
   assert.equal(q.get('kind'),'eq.leave');assert.equal(q.get('member_id'),'eq.'+timelineMember);
   assert.ok(q.getAll('created_at').length===2);
   if(q.has('id'))assert.equal(q.get('id'),'eq.'+olderId);
   assert.doesNotMatch(q.get('select'),/reason|note|attachment/);
   return [{...r,id:olderId}];
  }});
 assert.ok(!f.app.data.requests.some(r=>r.id===olderId));
 await f.ctx.wfLoadRequestHistory();
 const result=await f.ctx.wfReadRequestTimeline(olderId);
 assert.deepEqual(Array.from(result.rows,r=>r.event),['送出申請']);
 assert.equal(f.calls.filter(([table,q])=>table==='wm_requests'&&q.get('id')==='eq.'+olderId).length,2);
});

test('requests auto-load the recent authorized window only in-tab and restore it after an acknowledged reload',async()=>{
 const f=timelineFixture({seed:false,count:q=>q.get('kind')==='eq.leave'||!q.get('kind')?1:0});
 f.app.tab='overview';f.ctx.wfResetRequestHistory(true);
 await f.ctx.wfQueueRequestHistory();assert.equal(f.calls.length,0);
 f.app.tab='requests';await Promise.all([f.ctx.wfQueueRequestHistory(),f.ctx.wfQueueRequestHistory()]);
 assert.equal(f.countCalls.length,4);
 const page=f.ctx.wfRequestHistoryPage();assert.equal(page.criteria.from,'2026-11-07');assert.equal(page.criteria.to,'2026-12-07');
 assert.equal(page.rows.length,1);
 f.ctx.wfChangeHistoryCriteria({from:'2026-12-02',to:'2026-12-05',type:'overtime'});
 await f.ctx.wfQueueRequestHistory();assert.equal(f.countCalls.length,4);
 f.ctx.wfResetRequestHistory(true);f.app.data={...f.app.data};
 await f.ctx.wfQueueRequestHistory();
 assert.equal(f.countCalls.length,8);assert.equal(f.ctx.wfRequestHistoryPage().criteria.type,'all');
 assert.equal(f.ctx.wfRequestHistoryPage().criteria.from,'2026-11-07');
});


function olderPending(f,{kind='leave',status='pending',memberId=timelineMember,recent=false}={}){
 Object.assign(f.request,{kind,status,member_id:memberId});
 f.app.data.requests=Array.from({length:300},(_,i)=>({...f.request,id:timelineId(i+100),status:'approved'}));
 if(recent)f.app.data.requests[0]=f.request;
 f.ctx.wfChangeHistoryCriteria({type:kind});
 vm.runInContext("wfHistoryState={key:wfRequestHistoryKey(),criteria:wfHistoryCriteria(),data:app.data,status:'ready',rows:[fixtureRequest],member:fixtureMember,counts:{[fixtureRequest.kind]:1},cursors:[],more:false};",f.ctx);
}
test('301st own pending leave or overtime is actionable and uses existing withdraw with exact scoped verification',async()=>{
 for(const kind of ['leave','overtime']){
  const f=timelineFixture();olderPending(f,{kind});
  assert.match(f.ctx.wfHistoricWithdrawalButton(f.request),/withdrawHistoricRequest/);
  await f.ctx.wfWithdrawHistoricRequest(timelineRequest);
  assert.deepEqual(f.sent,[['withdraw',timelineRequest]]);
  assert.deepEqual(f.confirmations,['撤回後不得恢復，確定嗎？']);
  const confirms=f.calls.filter(([table])=>table==='wm_requests');
  assert.equal(confirms.length,2);
  for(const [,q] of confirms){
   assert.equal(q.get('id'),'eq.'+timelineRequest);assert.equal(q.get('tenant_id'),'eq.'+timelineTenant);
   assert.equal(q.get('member_id'),'eq.'+timelineMember);assert.equal(q.get('status'),'eq.pending');assert.equal(q.get('kind'),'eq.'+kind);
   assert.equal(q.getAll('created_at').length,2);assert.doesNotMatch(q.get('select'),/reason|note|attachment/);
  }
 }
});
test('no duplicate recent withdrawal, and no historic action on terminal status, swap or another employee',async()=>{
 for(const params of [{recent:true},{status:'approved'},{status:'withdrawn'},{kind:'swap'},{memberId:timelineId(99)}]){
  const f=timelineFixture();olderPending(f,params);
  assert.equal(f.ctx.wfHistoricWithdrawalButton(f.request),'');
  await assert.rejects(f.ctx.wfWithdrawHistoricRequest(timelineRequest),/本人待審/);
  assert.equal(f.calls.length,0);assert.deepEqual(f.sent,[]);
 }
 const account=timelineFixture();olderPending(account);
 account.app.user={id:timelineId(88)};
 await assert.rejects(account.ctx.wfWithdrawHistoricRequest(timelineRequest),/本人待審/);
 assert.equal(account.calls.length,0);
});
test('confirmation cancel or an out-of-date server row makes no call to the existing RPC',async()=>{
 const rejected=timelineFixture({confirmWithdrawal:()=>false});olderPending(rejected);
 await rejected.ctx.wfWithdrawHistoricRequest(timelineRequest);
 assert.deepEqual(rejected.sent,[]);assert.equal(rejected.confirmations.length,1);
 let reads=0;
 const changed=timelineFixture({read:(table,q,r)=>table==='wm_requests'?[{...r,status:++reads===1?'pending':'approved'}]:undefined});
 olderPending(changed);
 await assert.rejects(changed.ctx.wfWithdrawHistoricRequest(timelineRequest),/不再待審/);
 assert.deepEqual(changed.sent,[]);assert.equal(changed.confirmations.length,1);
});
test('repeated clicks, a stale case while awaiting reads, and changed scope during confirmation never dispatch duplicates',async()=>{
 let release,entered;
 const wait=new Promise(r=>{release=r;}),first=new Promise(r=>{entered=r;});
 let reads=0;
 const f=timelineFixture({read:(table,q,r)=>table==='wm_requests'&&++reads===1?(entered(),wait.then(()=>[r])):undefined});
 olderPending(f);
 const pending=f.ctx.wfWithdrawHistoricRequest(timelineRequest);await first;
 await f.ctx.wfWithdrawHistoricRequest(timelineRequest);release();await pending;
 assert.deepEqual(f.sent,[['withdraw',timelineRequest]]);
 let next,started;
 const gate=new Promise(r=>{next=r;}),signal=new Promise(r=>{started=r;});
 const stale=timelineFixture({read:(table,q,r)=>table==='wm_requests'?(started(),gate.then(()=>[r])):undefined});
 olderPending(stale);
 const out=stale.ctx.wfWithdrawHistoricRequest(timelineRequest);await signal;
 const a=stale.app.tenantId;stale.app.tenantId=timelineId(18);stale.scopeChanged();
 stale.app.tenantId=a;stale.scopeChanged();next();
 await assert.rejects(out,/已變更/);assert.deepEqual(stale.sent,[]);assert.deepEqual(stale.confirmations,[]);
 const during=timelineFixture({confirmWithdrawal:()=>{during.ctx.wfChangeHistoryCriteria({type:'overtime'});return true;}});
 olderPending(during);
 await assert.rejects(during.ctx.wfWithdrawHistoricRequest(timelineRequest),/已變更/);
 assert.deepEqual(during.sent,[]);
});
