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
function timelineFixture({review=false,own=true,read}={}){
 const user=timelineId(93);
 const request={id:timelineRequest,tenant_id:timelineTenant,member_id:timelineMember,kind:'leave',status:'approved'};
 const app={mode:'real',token:'fixture',tenantId:timelineTenant,user:{id:user},tab:review?'approvals':'requests',
  data:{members:own?[{id:timelineMember,tenant_id:timelineTenant,user_id:user,status:'active'}]:[],requests:[request]}};
 const body={isConnected:true,textContent:'',innerHTML:''};
 const calls=[];
 const ctx=vm.createContext({
  app,URLSearchParams,wfWorkspaceScope:()=>app.tenantId+'|'+app.user.id,wfCanReview:id=>review&&id===timelineMember,
  status:String,esc:String,taiStamp:String,table:(_headers,rows)=>rows.join(''),tr:cells=>cells.join('|'),
  openModal:()=>{},$:()=>body,
  query:async(name,url)=>{
   const q=new URLSearchParams(url);calls.push([name,q]);
   if(q.get('id')?.startsWith('gt.'))return [];
   const x=read?.(name,q,request);
   if(x!==undefined)return x;
   return name==='wm_requests'?[request]:[];
  }
 });
 const a=source.indexOf('function wfVisibleTimelineRequest('),b=source.indexOf('function requests()',a);
 const end=source.indexOf('async function wfRunStaffingCoverage('),helper=source.indexOf('async function wfReadTenantKeyset(');
 assert.ok(a>=0&&b>a&&helper>=0&&end>helper);
 vm.runInContext(source.slice(a,b)+source.slice(helper,end),ctx);
 return {ctx,app,calls,body,request};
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
