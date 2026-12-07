import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const swap=readFileSync(new URL('../swap-sync.js',import.meta.url),'utf8');

test('Employee import CSV quotes branch names, line breaks, and formulas',()=>{
 const start=app.indexOf('function downloadCsv(){');
 const end=app.indexOf('function openCsvImport(){',start);
 const csvStart=app.indexOf('function reportCell(v){');
 const csvEnd=app.indexOf('function reportDownload(){',csvStart);
 assert.ok(start>=0&&end>start&&csvStart>0&&csvEnd>csvStart);
 let data='';
 class MockBlob{constructor(parts){data=parts.join('');}}
 const document={createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}};
 const factory=new Function('app','Blob','URL','document','setTimeout',
  app.slice(csvStart,csvEnd)+app.slice(start,end)+';return downloadCsv;');
 const branchName='甲,乙'+String.fromCharCode(10)+'"測試"=1+1';
 const download=factory({data:{branches:[{name:branchName}]}},MockBlob,
  {createObjectURL:()=>'/blob',revokeObjectURL(){}},document,()=>{});
 download();
 assert.equal(data.charCodeAt(0),0xFEFF);
 const expected='"甲,乙'+String.fromCharCode(10)+'""測試""=1+1"';
 assert.ok(data.includes('"CSV001","測試小華",'+expected+',"員工","正職"'));
 assert.ok(data.includes('"CSV002","測試小林",'+expected+',"員工","兼職"'));
 assert.equal((data.match(/"甲,乙/g)||[]).length,2);
});

test('Employee import CSV neutralizes spreadsheet formula prefixes',()=>{
 const start=app.indexOf('function reportCell(v){');
 const end=app.indexOf('function reportDownload(){',start);
 const quote=new Function(app.slice(start,end)+';return reportCell;')();
 assert.equal(quote('=HYPERLINK("http://example.com")'),'"\'=HYPERLINK(""http://example.com"")"');
 assert.equal(quote('  @SUM(1,2)'),'"\'  @SUM(1,2)"');
});

test('day and month cards show overflow from the scoped visible shift set',()=>{
 const f=activeCalendarFixture();
 const many=Array.from({length:51},(_,i)=>({...f.rows[0],id:String(i)}));
 const one=f.env.dateCard('2027-01-20','day',many,0);
 const month=f.env.dateCard('2027-01-20','month',many,0);
 assert.equal((one.match(/data-shift-id=/g)||[]).length,50);
 assert.match(one,/另 1 筆/);
 assert.equal((month.match(/data-shift-id=/g)||[]).length,3);
 assert.match(month,/另 48 筆/);
});

test('Failed shift-refresh keeps the old swap form disabled',async()=>{
 const start=swap.indexOf('async function syncSwapForm(){');
 const end=swap.indexOf('// The original app handles',start);
 assert.ok(start>=0&&end>start);
 const source={value:'old-source',disabled:false};
 const target={value:'old-target',disabled:false,closest:()=>({appendChild(){}})};
 const submit={disabled:false};
 const form={isConnected:true,querySelector:s=>
   s.includes('source_shift_id')?source:
   s.includes('target_shift_id')?target:
   s.includes('type="submit"')?submit:null};
 let notice;
 const doc={querySelector:()=>form,
  createElement:()=>{notice={dataset:{},setAttribute(){},textContent:'',className:''};return notice;}};
 const cache=new WeakMap();cache.set(form,{shifts:[{id:'old-source'}]});
 const build=new Function('document','SWAP_UI_SELECTOR','swapFormCache',
  'freshPublishedShifts','fillSwapSelect','rebuildSwapTargets',
  swap.slice(start,end)+';return syncSwapForm;');
 const sync=build(doc,'#overlay form[data-form="swap_create"]',cache,
  async()=>{throw Error('network not reachable');},()=>{},()=>{});
 await sync();
 assert.equal(source.disabled,true);
 assert.equal(target.disabled,true);
 assert.equal(submit.disabled,true);
 assert.equal(cache.has(form),false);
 assert.match(notice.textContent,/network not reachable/);
});

test('Swap submit guard accepts only fresh and authorized distinct published shifts',()=>{
 const start=swap.indexOf('function workforceSwapCanSubmit(');
 const end=swap.indexOf("document.addEventListener('submit'",start);
 assert.ok(start>0&&end>start);
 const canSubmit=new Function(swap.slice(start,end)+';return workforceSwapCanSubmit;')();
 const from={value:'one'},to={value:'two'};
 const form={querySelector:s=>s.includes('source_shift_id')?from:to};
 const cache={checkedAt:10000,isDemo:false,userId:'user-1',
  members:[{id:'employee-one',user_id:'user-1'}],
  shifts:[
   {id:'one',member_id:'employee-one',status:'published'},
   {id:'two',member_id:'employee-two',status:'published'},
   {id:'draft',member_id:'employee-two',status:'draft'}
  ]};
 assert.equal(canSubmit(form,cache,20000),true);
 assert.equal(canSubmit(form,cache,200001),false,'stale form must fail');
 to.value='draft';
 assert.equal(canSubmit(form,cache,20000),false,'draft target must fail');
 to.value='one';
 assert.equal(canSubmit(form,cache,20000),false,'identical shifts must fail');
 to.value='two';
 cache.members[0].user_id='another-user';
 assert.equal(canSubmit(form,cache,20000),false,'employee cannot swap for someone else');
});

test('Swaps must be blocked on Enter submission when synchronization failed',()=>{
 assert.match(swap,/document\.addEventListener\('submit',event=>/);
 assert.match(swap,/event\.stopImmediatePropagation\(\)/);
 assert.match(swap,/workforceSwapCanSubmit\(form,swapFormCache\.get\(form\)\)/);
});

const publishTenant='fixture-company';
const draftAt='2026-12-04T09:10:11.123456+00:00';
const draftId=n=>'82000000-0000-4000-8000-'+String(n).padStart(12,'0');
function batchFixture({send=async()=>[],isManager=true}={}){
 const from=app.indexOf('const WF_BATCH_DRAFT_LIMIT='),until=app.indexOf('function exportCalendar()',from);
 assert.ok(from>=0&&until>from,'manager batch publication must exist');
 const state={mode:'real',token:'auth',tenantId:publishTenant,tab:'schedule',scheduleView:'week',date:'2026-12-04'};
 const drafts=[1,2,3].map(n=>({id:draftId(n),updated_at:draftAt,status:'draft',tenant_id:publishTenant}));
 const requests=[];
 const view=new Function('app','manager','wfWorkspaceScope','calendarRows','call',
  app.slice(from,until)+';return {wfBatchViewKey,wfBatchDrafts,wfPublishSelectedDrafts};')(
  state,()=>isManager,()=>state.mode+'|'+state.tenantId+'|'+state.token,()=>drafts,
  async(path,method,data,token,retry)=>{requests.push({path,method,data,token,retry});return send();});
 return {state,drafts,requests,view,run:(rows,key=view.wfBatchViewKey())=>view.wfPublishSelectedDrafts(rows,key)};
}

test('manager batch publishes exactly selected draft versions and reports only returned statuses',async()=>{
 const f=batchFixture({send:async()=>[{id:draftId(1),tenant_id:publishTenant,status:'published'}]});
 const result=await f.run(f.drafts.slice(0,2));
 assert.deepEqual([...result.published],[draftId(1)]);
 assert.deepEqual(result.unconfirmed.map(x=>x.id),[draftId(2)]);
 const [{path,method,data,token,retry}]=f.requests;
 assert.equal(method,'PATCH');assert.equal(data.status,'published');assert.equal(token,'auth');assert.equal(retry,false);
 const url=new URL(path,'https://fixture.invalid');
 assert.equal(url.pathname,'/rest/v1/wm_shifts');
 assert.equal(url.searchParams.get('tenant_id'),'eq.'+publishTenant);
 assert.equal(url.searchParams.get('status'),'eq.draft');
 const ors=url.searchParams.get('or');
 assert.equal(ors,'(and(id.eq.'+draftId(1)+',updated_at.eq.'+draftAt+'),and(id.eq.'+draftId(2)+',updated_at.eq.'+draftAt+'))');
 assert.ok(!ors.includes(draftId(3)));
});

test('stale current-view draft and employee cannot initiate a batch patch',async()=>{
 const f=batchFixture();
 const stale={...f.drafts[0],updated_at:'2026-12-04T09:10:12Z'};
 await assert.rejects(f.run([stale]),/草稿已更新/);
 f.drafts[0].tenant_id='unrelated-company';
 await assert.rejects(f.run([f.drafts[0]]),/草稿已更新/);
 const noRole=batchFixture({isManager:false});
 await assert.rejects(noRole.run([noRole.drafts[0]]),/範圍已變更/);
 assert.equal(f.requests.length+noRole.requests.length,0);
});

test('unexpected tenant, unselected IDs and unconfirmed statuses never count as published',async()=>{
 for(const row of [
  {id:draftId(1),tenant_id:'wrong',status:'published'},
  {id:draftId(3),tenant_id:publishTenant,status:'published'},
  {id:draftId(1),tenant_id:publishTenant,status:'draft'}
 ]){
  const f=batchFixture({send:async()=>[row]});
  await assert.rejects(f.run(f.drafts.slice(0,2)),/無法確認發布結果/);
 }
});

test('batch double submit never sends a second patch and a late result cannot escape its view',async()=>{
 let release;
 const pending=new Promise(r=>{release=r;});
 const f=batchFixture({send:()=>pending});
 const result=f.run([f.drafts[0]]);
 await assert.rejects(f.run([f.drafts[0]]),/已有排班操作/);
 assert.equal(f.requests.length,1);
 f.state.date='2026-12-05';
 release([{id:draftId(1),tenant_id:publishTenant,status:'published'}]);
 assert.equal(await result,null);
});

function staffingFixture({actor='owner',answer}={}){
 const tenant=draftId(90),branch=draftId(91),user=draftId(92);
 const state={mode:'real',token:'token',tenantId:tenant,tab:'schedule',scheduleView:'day',date:'2026-03-29',
  user:{id:user},data:{branches:[{id:branch,tenant_id:tenant,name:'QA store'}]}};
 const calls=[];
 const a=app.indexOf('let wfStaffingCoverage='),b=app.indexOf('function exportCalendar()',a);
 assert.ok(a>=0&&b>a,'read-only authoritative published coverage must exist');
 const helpers=new Function('app','role','wfWorkspaceScope','dayAdd','query','render','options','panel','tr','esc','taiStamp','table',
  app.slice(a,b)+';return {wfStaffingDays,wfStaffingWindows,wfPublishedCoverageSlices,wfReadTenantKeyset,wfRunStaffingCoverage,wfStaffingPanel,value:()=>wfStaffingCoverage};')(
  state,()=>actor,()=>state.tenantId+'|'+state.user.id,
  (day,n)=>{const x=new Date(day+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);},
  async(name,params)=>{const q=new URLSearchParams(params);calls.push([name,q]);return answer?.(name,q)??[];},
  ()=>{},()=>'',(_title,html)=>html,row=>row.join('|'),String,t=>new Date(t).toISOString(),(_headers,rows)=>rows.join(''));
 return {helpers,state,calls,tenant,branch,user};
}
const staffingRule={weekday:0,starts_local:'22:00',ends_local:'06:00:00',needed:2};
function staffingSpan(member_id,starts_at,ends_at){return {member_id,starts_at,ends_at};}

test('Taiwan coverage keeps overnight window and unions handoffs without counting same employee twice',()=>{
 const f=staffingFixture(),h=f.helpers;
 const [window]=h.wfStaffingWindows([staffingRule],['2026-03-29','2026-03-30']);
 assert.equal(new Date(window.start).toISOString(),'2026-03-29T14:00:00.000Z');
 assert.equal(new Date(window.end).toISOString(),'2026-03-29T22:00:00.000Z');
 const shifts=[
  staffingSpan('A','2026-03-29T22:00:00+08:00','2026-03-30T00:00:00+08:00'),
  staffingSpan('A','2026-03-29T22:30:00+08:00','2026-03-29T23:30:00+08:00'),
  staffingSpan('B','2026-03-30T00:00:00+08:00','2026-03-30T06:00:00+08:00'),
  staffingSpan('C','2026-03-29T21:00:00+08:00','2026-03-30T06:00:00+08:00')
 ];
 const all=h.wfPublishedCoverageSlices([window],shifts,[])[0].slices;
 assert.deepEqual(all,[{start:window.start,end:window.end,covered:2,missing:0}]);
 const absences=[
  staffingSpan('C','2026-03-30T01:00:00+08:00','2026-03-30T02:00:00+08:00'),
  staffingSpan('C','2026-03-30T01:30:00+08:00','2026-03-30T02:30:00+08:00')
 ];
 const result=h.wfPublishedCoverageSlices([window],shifts,absences)[0].slices;
 assert.deepEqual(result.map(x=>[new Date(x.start).toISOString(),new Date(x.end).toISOString(),x.covered,x.missing]),[
  ['2026-03-29T14:00:00.000Z','2026-03-29T17:00:00.000Z',2,0],
  ['2026-03-29T17:00:00.000Z','2026-03-29T18:30:00.000Z',1,1],
  ['2026-03-29T18:30:00.000Z','2026-03-29T22:00:00.000Z',2,0]
 ]);
 assert.equal(h.wfPublishedCoverageSlices([window],[],[])[0].slices[0].missing,2);
});

test('published coverage needs verified role and complete selected branch data; manager cannot start a tenant-wide read',async()=>{
 const manager=staffingFixture({actor:'manager'});
 assert.equal(manager.helpers.wfStaffingPanel(),'');await assert.rejects(manager.helpers.wfRunStaffingCoverage(),/負責人或人資/);
 assert.equal(manager.calls.length,0);
 let f;let roleReads=0;
 f=staffingFixture({actor:'hr',answer:(table,q)=>{
  assert.equal(q.get('tenant_id'),'eq.'+f.tenant);
  if(q.getAll('id').some(x=>x.startsWith('gt.')))return [];
  if(table==='wm_members'&&q.has('user_id')){
   roleReads++;assert.equal(q.get('user_id'),'eq.'+f.user);
   return [{id:draftId(1),tenant_id:f.tenant,user_id:f.user,status:'active',role:'hr'}];
  }
  if(table==='wm_staffing_requirements'){
   assert.equal(q.get('branch_id'),'eq.'+f.branch);
   return [{...staffingRule,id:draftId(2),tenant_id:f.tenant,branch_id:f.branch}];
  }
  if(table==='wm_shifts'){
   assert.equal(q.get('status'),'eq.published');
   assert.equal(q.get('ends_at'),'gt.2026-03-29T14:00:00.000Z');
   assert.equal(q.get('starts_at'),'lt.2026-03-29T16:00:00.000Z');
   return [{...staffingSpan(draftId(3),'2026-03-29T21:30:00+08:00','2026-03-30T06:00:00+08:00'),
    id:draftId(4),tenant_id:f.tenant,branch_id:f.branch,status:'published'}];
  }
  if(table==='wm_members'&&q.has('id'))return [{id:draftId(3),tenant_id:f.tenant}];
  assert.equal(table,'wm_requests');assert.equal(q.get('member_id'),'in.('+draftId(3)+')');assert.equal(q.get('status'),'eq.approved');
  return [];
 }});
 await f.helpers.wfRunStaffingCoverage();
 assert.equal(roleReads,2);
 assert.match(f.helpers.wfStaffingPanel(),/缺 1 人/);
 assert.match(f.helpers.wfStaffingPanel(),/不是實際到班/);
 assert.ok(f.calls.some(([_,q])=>q.getAll('id').some(x=>x.startsWith('gt.'))),'even a short page is followed by a completion check');
});

test('missing roster or rolled-back scope cannot create misleading staffing counts',async()=>{
 let f;
 f=staffingFixture({answer:(table,q)=>{
  if(q.getAll('id').some(x=>x.startsWith('gt.')))return [];
  if(table==='wm_members'&&q.has('user_id'))return [{id:draftId(1),tenant_id:f.tenant,user_id:f.user,status:'active',role:'owner'}];
  if(table==='wm_staffing_requirements')return [{...staffingRule,id:draftId(2),tenant_id:f.tenant,branch_id:f.branch}];
  if(table==='wm_shifts')return [{...staffingSpan(draftId(9),'2026-03-29T21:30:00+08:00','2026-03-30T06:00:00+08:00'),
   id:draftId(4),tenant_id:f.tenant,branch_id:f.branch,status:'published'}];
  return [];
 }});
 await assert.rejects(f.helpers.wfRunStaffingCoverage(),/人員資料不完整/);
 assert.equal(f.helpers.value(),null);
 let release;
 const old=staffingFixture({answer:()=>new Promise(r=>{release=r;})});
 const pending=old.helpers.wfRunStaffingCoverage();
 old.state.date='2026-03-30';
 release([]);
 await assert.rejects(pending,/範圍已變更/);
 assert.equal(old.helpers.value(),null);
});

test('more rows always need advancing canonical tenant keysets, never a partial result',async()=>{
 let f;
 f=staffingFixture({answer:()=>[{id:draftId(4),tenant_id:f.tenant}]});
 await assert.rejects(f.helpers.wfReadTenantKeyset('wm_shifts',{},f.tenant,()=>{}),/分頁異常/);
 assert.equal(f.calls.length,2);
 const other=staffingFixture({answer:()=>[{id:draftId(4),tenant_id:'wrong'}]});
 await assert.rejects(other.helpers.wfReadTenantKeyset('wm_shifts',{},other.tenant,()=>{}),/分頁異常/);
});


test('published coverage includes preceding overnight and clips both view edges while retaining rule labels',()=>{
 const {helpers:h}=staffingFixture();
 const rule={weekday:1,starts_local:'22:00',ends_local:'02:00',needed:3};
 const utc=x=>new Date(x).toISOString();
 const [startDay]=h.wfStaffingWindows([rule],['2026-12-07']);
 assert.equal(utc(startDay.start),'2026-12-07T14:00:00.000Z');
 assert.equal(utc(startDay.end),'2026-12-07T16:00:00.000Z');
 assert.equal(utc(startDay.ruleEnd),'2026-12-07T18:00:00.000Z');
 const [nextDay]=h.wfStaffingWindows([rule],['2026-12-08']);
 assert.equal(utc(nextDay.ruleStart),'2026-12-07T14:00:00.000Z');
 assert.equal(utc(nextDay.start),'2026-12-07T16:00:00.000Z');
 assert.equal(utc(nextDay.end),'2026-12-07T18:00:00.000Z');
 const monthDays=h.wfStaffingDays('2026-12-08','month');
 const first=h.wfStaffingWindows([rule],monthDays)[0];
 assert.equal(utc(first.start),'2026-11-30T16:00:00.000Z');
 assert.equal(utc(first.ruleStart),'2026-11-30T14:00:00.000Z');
 const sunday={...rule,weekday:0};
 const week=h.wfStaffingWindows([sunday],h.wfStaffingDays('2026-12-09','week'));
 assert.equal(utc(week[0].start),'2026-12-06T16:00:00.000Z');
 assert.equal(utc(week.at(-1).end),'2026-12-13T16:00:00.000Z');
 assert.equal(utc(week.at(-1).ruleEnd),'2026-12-13T18:00:00.000Z');
});

function shiftAuditFixture({role='owner',read}={}){
 const tenant=draftId(80),shift=draftId(81),user=draftId(82),old=draftId(83),next=draftId(84);
 const state={mode:'real',token:'authenticated',tenantId:tenant,tab:'schedule',date:'2026-12-03',scheduleView:'day',
  user:{id:user},data:{shifts:[{id:shift,tenant_id:tenant,status:'published',updated_at:'2026-12-03T03:00Z'}],
  members:[{id:old,tenant_id:tenant,display_name:'舊班人員'},{id:next,tenant_id:tenant,display_name:'新班人員'}]}};
 const calls=[],activeRole={value:role};
 const envelope={id:shift,tenant,own:user,old,next};
 const start=app.indexOf('function wfCanSeeShiftAudit('),end=app.indexOf('function calendarRows(',start);
 const pages=app.indexOf('async function wfReadTenantKeyset('),pagesEnd=app.indexOf('async function wfRunStaffingCoverage(',pages);
 assert.ok(start>=0&&end>start&&pages>=0&&pagesEnd>pages,'scoped shift audit UI and keyset must exist');
 const api=new Function('app','calendarRows','role','wfWorkspaceScope','query','taiStamp',
  app.slice(start,end)+app.slice(pages,pagesEnd)+';return {wfCurrentAuditShift,wfReadShiftAudit};')(
  state,()=>state.data.shifts,()=>activeRole.value,()=>state.tenantId+'|'+state.user.id,async(name,raw)=>{
   const q=new URLSearchParams(raw);calls.push([name,q]);
   if(q.get('id')?.startsWith('gt.'))return [];
   if(read){
    const replacement=await read(name,q,envelope);
    if(replacement!==undefined)return replacement;
   }
   if(name==='wm_members')return [{tenant_id:tenant,user_id:user,role:activeRole.value,status:'active'}];
   if(name==='wm_audit')return [{id:draftId(91),tenant_id:tenant,target_type:'shift',target_id:shift,action:'shift_time_moved',
    at:'2026-12-03T04:00Z',old_start:'2026-12-03T05:00Z',old_end:'2026-12-03T06:00Z',
    new_start:'2026-12-03T06:00Z',new_end:'2026-12-03T07:00Z',hidden_actor_id:'excluded'}];
   return [{id:draftId(92),tenant_id:tenant,shift_id:shift,old_member_id:old,new_member_id:next,changed_at:'2026-12-03T05:00Z'}];
  },String);
 return {api,state,calls,role:activeRole,id:shift,tenant,user};
}

test('selected actual move/swap timeline reads only exact shift fields, orders real prior/new witnesses, and returns no IDs',async()=>{
 const f=shiftAuditFixture({role:'hr'});
 const rows=await f.api.wfReadShiftAudit(f.id);
 assert.deepEqual(rows.map(x=>[x.event,x.old,x.next]),[
  ['換班分配變更','舊班人員','新班人員'],
  ['改期','2026-12-03T05:00Z ～ 2026-12-03T06:00Z','2026-12-03T06:00Z ～ 2026-12-03T07:00Z']
 ]);
 assert.ok(rows.every(x=>!Object.hasOwn(x,'id')&&!Object.hasOwn(x,'actor_id')));
 for(const [table,q] of f.calls){
  assert.equal(q.get('tenant_id'),'eq.'+f.tenant);
  assert.ok(!q.get('select').includes('actor_id'));
  if(table==='wm_members')assert.equal(q.get('user_id'),'eq.'+f.user);
  if(table==='wm_audit'){
   assert.equal(q.get('target_id'),'eq.'+f.id);assert.equal(q.get('action'),'eq.shift_time_moved');assert.equal(q.get('target_type'),'eq.shift');
   assert.ok(q.get('select').includes('old_start:details->>old_start'));
   assert.ok(!q.get('select').includes(',details,'));
  }
  if(table==='wm_shift_revisions')assert.equal(q.get('shift_id'),'eq.'+f.id);
 }
});

test('ordinary manager, unselected history, and lost server role never initiate or complete history',async()=>{
 const m=shiftAuditFixture({role:'manager'});
 await assert.rejects(m.api.wfReadShiftAudit(m.id),/負責人／人資/);
 assert.equal(m.calls.length,0);
 const notSelected=shiftAuditFixture();
 await assert.rejects(notSelected.api.wfReadShiftAudit(draftId(99)),/已發布/);
 assert.equal(notSelected.calls.length,0);
 let roles=0;const f=shiftAuditFixture({read:(name,_q,e)=>{
  if(name==='wm_members'&&++roles===2)return [{tenant_id:e.tenant,user_id:e.own,role:'manager',status:'active'}];
 }});
 await assert.rejects(f.api.wfReadShiftAudit(f.id),/查閱權限/);
});

test('old selected shift, tenant, or modal cannot republish history after asynchronous replacement',async()=>{
 for(const change of [
  f=>{f.state.data.shifts[0].updated_at='different';},
  f=>{f.state.tenantId='other';},
  f=>{f.state.date='2026-12-04';}
 ]){
  let release,begin;
  const pending=new Promise(r=>{release=r;}),started=new Promise(r=>{begin=r;});
  const f=shiftAuditFixture({read:name=>{if(name==='wm_audit'){begin();return pending;}}});
  const response=f.api.wfReadShiftAudit(f.id);
  await started;change(f);release([]);
  await assert.rejects(response,/範圍已變更/);
  assert.ok(!f.calls.some(([table])=>table==='wm_shift_revisions'));
 }
 const closed=shiftAuditFixture();
 await assert.rejects(closed.api.wfReadShiftAudit(closed.id,()=>false),/範圍已變更/);
 assert.equal(closed.calls.length,0);
});

test('shift history forgery or malformed dates fail rather than show partial or identity data',async()=>{
 const invalid=shiftAuditFixture({read:(table,_q,e)=>table==='wm_audit'?
  [{id:draftId(98),tenant_id:e.tenant,target_type:'shift',target_id:e.id,action:'shift_time_moved',at:'not-a-timestamp'}]:undefined});
 await assert.rejects(invalid.api.wfReadShiftAudit(invalid.id),/改期紀錄不完整/);
 const invalidShift=shiftAuditFixture({read:(table,_q,e)=>table==='wm_shift_revisions'?
  [{id:draftId(98),tenant_id:e.tenant,shift_id:draftId(99),old_member_id:e.old,new_member_id:e.next,changed_at:'2026-12-03T00:00Z'}]:undefined});
 await assert.rejects(invalidShift.api.wfReadShiftAudit(invalidShift.id),/換班紀錄不完整/);
 const missingName=shiftAuditFixture();missingName.state.data.members=[];
 const rows=await missingName.api.wfReadShiftAudit(missingName.id);
 assert.equal(rows[0].old,'目前名冊未列此員工');
});

function calendarExportFixture({role='manager',send,mode='real',date='2027-01-20',view='day'}={}){
 const tenant=draftId(70),own=draftId(71),user=draftId(72),other=draftId(73),branch=draftId(74);
 const calls=[],downloads=[],printed=[],mounted=new Map(),listeners=new Map(),roles={value:role};
 const doc={body:{appendChild(el){if(el.id)mounted.set(el.id,el);}},
  getElementById:id=>mounted.get(id),createElement:()=>({click(){downloads.at(-1).name=this.download;},remove(){mounted.delete(this.id);}})};
 const win={addEventListener:(type,f)=>listeners.set(type,f),removeEventListener:(type,f)=>{if(listeners.get(type)===f)listeners.delete(type);},
  print(){printed.push(doc.getElementById('wfSchedulePrintSheet').innerHTML);listeners.get('afterprint')();}};
 const state={tab:'schedule',date,scheduleView:view,tenantId:tenant,user:{id:user},mode,token:'fixture',data:{shifts:[]}};
 const a=app.indexOf('function exportCalendar()'),b=app.indexOf('function dateCard(',a);
 const c=app.indexOf('function wfStaffingDays('),d=app.indexOf('function wfStaffingWindows(',c);
 const p=app.indexOf('async function wfReadTenantKeyset('),q=app.indexOf('async function wfRunStaffingCoverage(',p);
 assert.ok(a>0&&b>a&&c>0&&d>c&&p>0&&q>p&&app.slice(a,b).includes('wfExportScopedSchedule'));
 const code=app.slice(a,b)+app.slice(c,d)+app.slice(p,q)+';return {exportCalendar,wfExportScopedSchedule,wfCancelledPanel,wfReadCancelledHistory};';
 const personRows=[{id:own,tenant_id:tenant,employee_code:'0001',display_name:'虛構員工'},{id:other,tenant_id:tenant,employee_code:'QA-2',display_name:'另一位'}];
 const env=new Function('app','wfWorkspaceScope','role','query','dayAdd','taiStamp','reportCell','wfDetailXlsxBlob','Blob','URL','document','setTimeout','calendarRows','render','person','branch','panel','table','tr','esc','status','window',code)(
  state,()=>state.tenantId+'|'+state.user.id,()=>roles.value,
  async(name,params)=>{
   const qp=new URLSearchParams(params);calls.push([name,qp]);
   if(qp.getAll('id').some(x=>x.startsWith('gt.')))return [];
   const override=send?.(name,qp,{tenant,own,user,other,branch});
   if(override!==undefined)return override;
   if(name==='wm_members'&&qp.has('user_id'))return [{id:own,tenant_id:tenant,user_id:user,role:roles.value,status:'active'}];
   if(name==='wm_members')return personRows.filter(x=>qp.get('id').includes(x.id));
   if(name==='wm_branches')return [{id:branch,tenant_id:tenant,name:'虛構分店'}];
   if(name==='wm_shifts')return [
    {id:draftId(81),tenant_id:tenant,member_id:own,branch_id:branch,status:'published',starts_at:'2027-01-20T23:30:00+08:00',ends_at:'2027-01-21T02:00:00+08:00'},
    ...(['owner','hr','manager'].includes(roles.value)?[{id:draftId(82),tenant_id:tenant,member_id:other,branch_id:branch,status:'draft',
     starts_at:'2027-01-20T14:00:00+08:00',ends_at:'2027-01-20T16:00:00+08:00'}]:[])
   ];
   throw Error('Unexpected test query');
  },
  (d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10),String,
  v=>'"'+String(v??'').replaceAll('"','""')+'"',
  (rows,sheet)=>({rows,sheet}),
  class{constructor(parts){this.text=parts[0];}},
  {createObjectURL:b=>{downloads.push({payload:b});return 'fixture-url';},revokeObjectURL:()=>{}},
  doc,
  ()=>{},()=>[],()=>{},id=>personRows.find(m=>m.id===id),()=>({name:'虛構分店'}),
  (title,body,actions)=>title+'|'+actions+body,(title,rows)=>rows.join('~'),r=>r.join('|'),String,String,win);
 return {env,state,calls,downloads,roles,printed,mounted,listeners};
}
test('same scoped manager day yields equal CSV/XLSX rows with explicit draft and full overnight span',async()=>{
 const f=calendarExportFixture();
 await f.env.exportCalendar();await f.env.wfExportScopedSchedule('xlsx');
 assert.deepEqual(f.downloads.map(x=>x.name),['workforce-schedule-2027-01-20.csv','workforce-schedule-2027-01-20.xlsx']);
 const rows=f.downloads[1].payload.rows;
 assert.equal(f.downloads[1].payload.sheet,'schedule');
 assert.deepEqual(rows.slice(1).map(r=>r.at(-1)),['draft','published']);
 assert.equal(rows[2][4],'2027-01-21T02:00:00+08:00');
 assert.match(f.downloads[0].payload.text,/"2027-01-21T02:00:00\+08:00","published"/);
 const shifts=f.calls.filter(([name,p])=>name==='wm_shifts'&&!p.get('id'));
 assert.equal(shifts.length,2);
 for(const [_,p] of shifts){
  assert.deepEqual(p.getAll('starts_at'),['gte.2027-01-19T16:00:00.000Z','lt.2027-01-20T16:00:00.000Z']);
  assert.equal(p.get('status'),'in.(draft,published)');
 }
});

test('employee scope sends only own published shifts; week and month use exact Taiwan start bounds',async()=>{
 for(const [view,bounds] of [
  ['week',['gte.2026-12-27T16:00:00.000Z','lt.2027-01-03T16:00:00.000Z']],
  ['month',['gte.2026-11-30T16:00:00.000Z','lt.2026-12-31T16:00:00.000Z']]
 ]){
  const f=calendarExportFixture({role:'employee',view,date:'2026-12-31',send:(table,p,fixture)=>{
   if(table==='wm_shifts'){
    assert.equal(p.get('status'),'eq.published');
    assert.equal(p.get('member_id'),'eq.'+fixture.own);
    assert.deepEqual(p.getAll('starts_at'),bounds);
    return [];
   }
  }});
  await f.env.wfExportScopedSchedule('xlsx');
  assert.equal(f.downloads[0].payload.rows.length,1,'genuine empty result exports header only');
 }
 const injected=calendarExportFixture({role:'employee',send:(table,_p,f)=>table==='wm_shifts'?[{
  id:draftId(81),tenant_id:f.tenant,member_id:f.other,branch_id:f.branch,status:'draft',
  starts_at:'2027-01-20T14:00:00+08:00',ends_at:'2027-01-20T16:00:00+08:00'}]:undefined});
 await assert.rejects(injected.env.exportCalendar(),/班表回應超出/);
 assert.equal(injected.downloads.length,0);
});

test('incomplete names, a capped demo snapshot, or stale scope/date cannot download a partial roster',async()=>{
 const f=calendarExportFixture({send:(table,q)=>table==='wm_members'&&!q.has('user_id')?[]:undefined});
 await assert.rejects(f.env.exportCalendar(),/不完整/);assert.equal(f.downloads.length,0);
 const demo=calendarExportFixture({mode:'demo'});demo.state.data.shifts=Array(600).fill({});
 await assert.rejects(demo.env.wfExportScopedSchedule('xlsx'),/快照不完整/);
 assert.equal(demo.downloads.length,0);
 for(const mutate of [f=>{f.state.date='2027-01-21';},f=>{f.state.tenantId=draftId(99);},f=>{f.roles.value='employee';}]){
  let release,begin;
  const waiting=new Promise(r=>{release=r;}),started=new Promise(r=>{begin=r;});
  const f=calendarExportFixture({send:name=>{if(name==='wm_shifts'){begin();return waiting;}}});
  const pending=f.env.wfExportScopedSchedule('xlsx');await started;mutate(f);release([]);
  await assert.rejects(pending,/未下載/);assert.equal(f.downloads.length,0);
 }
});


test('schedule print gets the missing selected-period rows, does not print UI and disposes its document',async()=>{
 const f=calendarExportFixture();
 assert.deepEqual(f.state.data.shifts,[],'the calendar snapshot has no shifts');
 await f.env.wfExportScopedSchedule('print');
 assert.equal(f.printed.length,1);
 assert.match(f.printed[0],/2027-01-20.*2 筆班次/);
 assert.match(f.printed[0],/另一位.*草稿/);
 assert.match(f.printed[0],/虛構員工.*2027-01-21T02:00:00.*已發布/);
 assert.doesNotMatch(f.printed[0],/data-action|取消班次|新增班次/);
 assert.equal(f.mounted.size,0);assert.equal(f.listeners.size,0);
 const employee=calendarExportFixture({role:'employee'});
 await employee.env.wfExportScopedSchedule('print');
 assert.match(employee.printed[0],/1 筆班次/);assert.doesNotMatch(employee.printed[0],/另一位|草稿/);
});
test('a print read failure or role change must not open the native print dialog',async()=>{
 const broken=calendarExportFixture({send:t=>{if(t==='wm_shifts')throw Error('unavailable');}});
 await assert.rejects(broken.env.wfExportScopedSchedule('print'),/unavailable/);
 assert.equal(broken.printed.length,0);assert.equal(broken.mounted.size,0);
 let started,release;
 const began=new Promise(r=>{started=r;}),waiting=new Promise(r=>{release=r;});
 const f=calendarExportFixture({send:t=>{if(t==='wm_shifts'){started();return waiting;}}});
 const request=f.env.wfExportScopedSchedule('print');await began;
 f.roles.value='employee';release([]);
 await assert.rejects(request,/範圍已變更/);
 assert.equal(f.printed.length,0);assert.equal(f.mounted.size,0);
});

const cancelled=(scope,overrides={})=>({id:draftId(91),tenant_id:scope.tenant,member_id:scope.other,branch_id:scope.branch,
 status:'cancelled',starts_at:'2027-01-20T23:30:00+08:00',ends_at:'2027-01-21T02:00:00+08:00',...overrides});
test('SCH-04 cancelled history reads exact local day with existing role and stays out of ordinary export',async()=>{
 const f=calendarExportFixture({send:(table,q,scope)=>{
  if(table==='wm_shifts'&&q.get('status')==='eq.cancelled'){
   assert.equal(q.get('tenant_id'),'eq.'+scope.tenant);
   assert.deepEqual(q.getAll('starts_at'),['gte.2027-01-19T16:00:00.000Z','lt.2027-01-20T16:00:00.000Z']);
   assert.doesNotMatch(q.get('select'),/created_by|updated_at|notes/);
   return [cancelled(scope)];
  }
 }});
 assert.match(f.env.wfCancelledPanel(),/尚未查詢/);
 await f.env.wfReadCancelledHistory();
 const screen=f.env.wfCancelledPanel();assert.match(screen,/另一位.*23:30:00.*02:00:00.*cancelled/);
 assert.match(screen,/class="wf-cancelled-history"/);
 const css=readFileSync(new URL('../style.css',import.meta.url),'utf8');
 assert.match(css,/@media print\s*\{\s*\.wf-cancelled-history\s*\{\s*display:\s*none\s*!important/);
 assert.doesNotMatch(screen,/批次發布|data-shift-id|moveShift|shiftAudit|cancelShift/);
 await f.env.wfExportScopedSchedule('xlsx');
 assert.deepEqual(f.downloads[0].payload.rows.slice(1).map(r=>r.at(-1)),['draft','published']);
 await f.env.exportCalendar();
 assert.doesNotMatch(f.downloads[1].payload.text,/cancelled/);
 assert.match(f.downloads[1].payload.text,/"draft".*"published"/s);
 f.state.data={shifts:[]};
 assert.match(f.env.wfCancelledPanel(),/尚未查詢/);
 await f.env.wfReadCancelledHistory();
 assert.match(f.env.wfCancelledPanel(),/另一位/);
});
test('employee or Demo cannot read or display cancellation history, and cross-tenant rows fail closed',async()=>{
 for(const args of [{role:'employee'},{mode:'demo'}]){
  const f=calendarExportFixture(args);assert.equal(f.env.wfCancelledPanel(),'');
  await assert.rejects(f.env.wfReadCancelledHistory(),/無權/);assert.equal(f.calls.length,0);
 }
 const f=calendarExportFixture({send:(table,q,scope)=>table==='wm_shifts'?[cancelled(scope,{tenant_id:draftId(99)})]:undefined});
 await f.env.wfReadCancelledHistory();
 assert.match(f.env.wfCancelledPanel(),/查詢失敗/);assert.doesNotMatch(f.env.wfCancelledPanel(),/另一位/);
});
test('late cancelled rows after A to B to A calendar navigation are discarded',async()=>{
 let release,start;const started=new Promise(r=>{start=r;}),pause=new Promise(r=>{release=r;});
 const f=calendarExportFixture({send:(table,q,scope)=>table==='wm_shifts'?(start(),pause.then(()=>[cancelled(scope)])):undefined});
 const active=f.env.wfReadCancelledHistory();await started;
 f.state.date='2027-01-21';assert.match(f.env.wfCancelledPanel(),/尚未查詢/);
 f.state.date='2027-01-20';release();await active;
 assert.match(f.env.wfCancelledPanel(),/尚未查詢/);assert.doesNotMatch(f.env.wfCancelledPanel(),/另一位/);
});


function activeCalendarFixture({canManage=true,confirmChange,patchResult}={}){
 const tenant='51200000-0000-4000-8000-000000000001';
 const a='51200000-0000-4000-8000-000000000002',b='51200000-0000-4000-8000-000000000003';
 const mk=(id,state,day)=>({id,tenant_id:tenant,member_id:'only fixture',branch_id:'branch',status:state,
  starts_at:day+'T14:00:00Z',ends_at:day+'T20:00:00Z',updated_at:'2027-01-01T00:00:00.0100+00:00'});
 const rows=[mk(a,'draft','2027-01-20'),mk(b,'published','2027-01-20'),mk('nearby','published','2027-01-21'),
  mk('late-month','published','2027-01-31'),mk('outside-month','published','2027-02-01'),mk('removed','cancelled','2027-01-20')];
 const ui={},calls=[],writes=[],confirmations=[],focused=[];
 const state={mode:'real',token:'synthetic',tenantId:tenant,tab:'schedule',date:'2027-01-20',scheduleView:'day',data:{shifts:rows}};
 let scope='fixture';
 const part=(start,end)=>{const a=app.indexOf(start),b=app.indexOf(end,a+start.length);assert.ok(a>0&&b>a);return app.slice(a,b);};
 const env=new Function('app','URLSearchParams','manager','today','taiDay','taiTime','taiStamp','dayAdd','personLabel','branch','status','rowButtons',
  'heading','panel','table','tr','esc','$','wfWorkspaceScope','confirm','call','action','document',
  part('function schedule(){','// The status is inferred')+part('function calendarRows(){','// Explicit review before publishing')+
  part('function dateCard(', "$('appContent').addEventListener('change'")+
  ';function render(){schedule();} return {schedule,calendarRows,dateCard,wfStepScheduleDate,wfChangeVisibleShiftStatus,wfPatchSingleShiftStatus,wfSelectScheduleMonthDay,wfScheduleMonthFocus};')(
   state,URLSearchParams,()=>canManage,()=> '2027-01-20',
   x=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x)),
   String,String,(d,n)=>new Date(Date.parse(d)+n*86400000).toISOString().slice(0,10),id=>id,()=>({name:'Fixture branch'}),
   v=>'<i>'+v+'</i>',id=>canManage?'act:'+id:'',
   ()=>{},(title,body)=>'<section>'+title+body+'</section>',(head,records)=>records.join(''),r=>r.join('|'),String,()=>ui,()=>scope,
   msg=>{confirmations.push(msg);return confirmChange?.(state,rows,()=>{scope='new-auth';})??true;},
   async(path,method,body,token,retry)=>{
    calls.push([path,method,body,token,retry]);return patchResult??[{id:a,tenant_id:tenant,status:'published'}];
   },async(name,params)=>{writes.push([name,params]);},{querySelector:sel=>({focus:()=>focused.push(sel)})});
 return {env,state,rows,ui,calls,writes,confirmations,focused};
}
test('day/week/month active details use the same start-date projection as cards, with labels and no cancelled action',()=>{
 const f=activeCalendarFixture();
 for(const [view,title,wanted] of [
  ['day','當日班表明細',['draft','published']],
  ['week','本週班表明細',['draft','published','nearby']],
  ['month','本月班表明細',['draft','published','nearby','late-month']]
 ]){
  f.state.scheduleView=view;f.env.schedule();const html=f.ui.innerHTML;
  const ids=[...html.matchAll(/data-shift-id="([^"]+)"/g)].map(x=>x[1]);
  assert.equal(ids.length,wanted.length);
  assert.match(html,new RegExp(title));assert.match(html,/草稿/);assert.match(html,/已發布/);
  assert.doesNotMatch(html,/act:removed|data-shift-id="removed"|act:outside-month|data-shift-id="outside-month"/);
  assert.equal(html.includes('act:nearby'),view!=='day');
  assert.equal(html.includes('act:late-month'),view==='month');
 }
 const staff=activeCalendarFixture({canManage:false});staff.env.schedule();
 assert.match(staff.ui.innerHTML,/草稿/);assert.doesNotMatch(staff.ui.innerHTML,/act:|draggable=/);
});
test('single shift confirmation accepts only the current active row and fences date, identity and version changes',async()=>{
 const f=activeCalendarFixture();
 await assert.rejects(f.env.wfChangeVisibleShiftStatus('removed','cancelled'),/找不到/);
 await assert.rejects(f.env.wfChangeVisibleShiftStatus('nearby','cancelled'),/找不到/);
 await assert.rejects(f.env.wfChangeVisibleShiftStatus(f.rows[0].id,'cancelled'),/找不到/);
 const denied=activeCalendarFixture({canManage:false});
 await assert.rejects(denied.env.wfChangeVisibleShiftStatus(denied.rows[0].id,'published'),/找不到/);
 for(const confirmChange of [
  state=>{state.date='2027-01-21';return true;},
  (state,rows)=>{rows[0].updated_at='2027-02-02T00:00:00Z';return true;},
  (state,rows,advanceScope)=>{advanceScope();return true;}
 ]){
  const stale=activeCalendarFixture({confirmChange});
  await assert.rejects(stale.env.wfChangeVisibleShiftStatus(stale.rows[0].id,'published'),/已變更/);
  assert.equal(stale.writes.length,0);
 }
 await f.env.wfChangeVisibleShiftStatus(f.rows[0].id,'published');
 assert.equal(f.writes.length,1);assert.equal(f.writes[0][1].expected_status,'draft');
 assert.equal(f.writes[0][1].expected_updated_at,f.rows[0].updated_at);
});
test('single-shift status update keeps exact tenant, prior status and version and fails without one matching returned row',async()=>{
 const data=f=>({id:f.rows[0].id,status:'published',expected_status:'draft',expected_updated_at:f.rows[0].updated_at});
 const f=activeCalendarFixture();await f.env.wfPatchSingleShiftStatus(data(f),f.state.tenantId);
 const [url,method,body,,retry]=f.calls[0],q=new URLSearchParams(url.split('?')[1]);
 assert.equal(method,'PATCH');assert.equal(body.status,'published');assert.equal(retry,false);
 assert.equal(q.get('tenant_id'),'eq.'+f.state.tenantId);assert.equal(q.get('id'),'eq.'+f.rows[0].id);
 assert.equal(q.get('status'),'eq.draft');assert.equal(q.get('updated_at'),'eq.'+f.rows[0].updated_at);
 for(const result of [[],[{id:f.rows[0].id,tenant_id:'foreign',status:'published'}]]){
  const rejected=activeCalendarFixture({patchResult:result});
  await assert.rejects(rejected.env.wfPatchSingleShiftStatus(data(rejected),rejected.state.tenantId),/未更新/);
 }
 await assert.rejects(f.env.wfPatchSingleShiftStatus({...data(f),expected_status:'cancelled'},f.state.tenantId),/版本/);
 assert.equal(f.calls.length,1);
});


test('calendar navigation labels and date steps match current day, week and clamped month',()=>{
 const f=activeCalendarFixture();
 for(const [mode,labels] of [['day',['上一天','下一天']],['week',['上一週','下一週']],['month',['上個月','下個月']]]){
  f.state.scheduleView=mode;f.env.schedule();
  for(const label of labels)assert.ok(f.ui.innerHTML.includes(label));
 }
 for(const [from,view,step,to] of [
  ['2027-01-20','day',-1,'2027-01-19'],['2027-01-31','day',1,'2027-02-01'],
  ['2026-12-30','week',1,'2027-01-06'],['2027-01-06','week',-1,'2026-12-30'],
  ['2026-12-31','month',1,'2027-01-31'],['2027-01-31','month',-1,'2026-12-31'],
  ['2027-01-31','month',1,'2027-02-28'],['2028-01-31','month',1,'2028-02-29'],
  ['2028-03-31','month',-1,'2028-02-29']
 ])assert.equal(f.env.wfStepScheduleDate(from,view,step),to);
});

function employeeCalendarFixture({onGet,adjustCount,roleValue='employee',mode='real',activeId,wire,teamLookup}={}){
 const ids=(n)=>'71900000-0000-4000-8000-'+String(n).padStart(12,'0');
 const tenant=ids(1),user=ids(2),own=ids(3),branchId=ids(4),peer=ids(5);
 const mk=(n,starts,extra={})=>({id:ids(n),tenant_id:tenant,member_id:own,branch_id:branchId,status:'published',updated_at:'2027-01-01T10:10:00Z',
  starts_at:starts,ends_at:new Date(Date.parse(starts)+7*3600000).toISOString(),...extra});
 const rows=wire||[
  mk(10,'2027-01-31T13:00:00Z'),mk(11,'2027-01-31T15:00:00Z'),
  mk(12,'2027-01-31T16:00:00Z'),mk(13,'2027-01-31T14:00:00Z',{member_id:peer}),
  mk(14,'2027-01-31T14:30:00Z',{status:'draft'}),mk(15,'2027-01-31T15:30:00Z',{status:'cancelled'})];
 const snapshot=Array.from({length:600},(_,i)=>mk(100+i,'2027-02-16T12:00:00Z'));
 const state={mode,token:'synthetic',tenantId:tenant,tab:'schedule',date:'2027-01-31',scheduleView:'day',
  user:{id:user},data:{shifts:snapshot}};
 const ui={},traffic=[];
 const part=(start,end)=>{const a=app.indexOf(start),b=app.indexOf(end,a+start.length);assert.ok(a>0&&b>a,start);return app.slice(a,b);};
 const ownRows=(criteria)=>rows.filter(r=>
  criteria.get('tenant_id')==='eq.'+r.tenant_id&&(!criteria.has('member_id')||criteria.get('member_id')==='eq.'+r.member_id||criteria.get('member_id').slice(4,-1).split(',').includes(r.member_id))&&
  (criteria.get('status')==='eq.'+r.status||(criteria.get('status')==='in.(draft,published)'&&['draft','published'].includes(r.status)))&&criteria.getAll('starts_at').every(v=>
    v.startsWith('gte.')?Date.parse(r.starts_at)>=Date.parse(v.slice(4)):Date.parse(r.starts_at)<Date.parse(v.slice(3))));
 const dayAdd=(s,n)=>new Date(Date.parse(s)+n*86400000).toISOString().slice(0,10);
 const taiDay=x=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(x));
 let draws=0,generation=0;
 const calendar=part('function calendarRows(){','function wfStepScheduleDate(');
 const scheduleSrc=part('function schedule(){','// The status is inferred');
 const dates=part('function wfStaffingDays(','function wfStaffingWindows(');
 const roleCode=part('async function wfVerifyScopedScheduleRole(','async function wfScheduleExportRows(');
 const nodeSrc=calendar+dates+roleCode+scheduleSrc+part('function dateCard(', "$('appContent').addEventListener('change'");
 const f=new Function('app','URLSearchParams','manager','role','today','taiDay','taiTime','taiStamp','dayAdd','personLabel','branch','status','rowButtons',
  'heading','panel','table','tr','esc','$','wfWorkspaceScope','query','call','wfReadTenantKeyset','onDraw',
  nodeSrc+' function render(){onDraw();schedule();} return {render,schedule,calendarRows,wfLoadPeriodCalendar,wfPeriodCalendarContext,wfPeriodCalendarCurrent,wfReadPeriodCalendarRows,drop:()=>{wfPeriodCalendarState=null;}};')(
   state,URLSearchParams,()=>roleValue!=='employee'||mode==='demo',()=>roleValue,()=> '2027-01-31',taiDay,String,String,dayAdd,
   id=>id===own?'本人虛構':'同事虛構',()=>({name:'虛構分店'}),
   s=>'<i>'+s+'</i>',()=>'',()=>{},(title,body)=>'<section>'+title+body+'</section>',(head,records)=>records.join(''),r=>r.join('|'),String,()=>ui,
   ()=>tenant+'|'+(generation),async(table,query)=>{
    const q=new URLSearchParams(query);traffic.push(['GET',table,q]);
    assert.equal(table,'wm_members');assert.equal(q.get('tenant_id'),'eq.'+tenant);
    assert.equal(q.get('user_id'),'eq.'+user);assert.equal(q.get('status'),'eq.active');
    return [{id:activeId?.()??own,tenant_id:tenant,user_id:user,role:roleValue,status:'active'}];
   },
   async(path,m,body,token)=>{
    const [route,query]=path.split('?'),q=new URLSearchParams(query);traffic.push([m,route,q]);
    assert.equal(m,'HEAD');assert.equal(token,'synthetic');assert.equal(body,null);assert.equal(q.get('select'),'id');
    const total=ownRows(q).length;return adjustCount?.(total,traffic)??total;
   },async(table,q,tenantArg,check)=>{
    traffic.push(['GET',table,q]);assert.equal(tenantArg,tenant);
    if(table==='wm_members'){
     assert.equal(roleValue,'manager');assert.equal(q.get('status'),'eq.active');
     const matches=q.get('reports_to')==='in.('+own+')'?[{id:peer,tenant_id:tenant,reports_to:own,status:'active'}]:[];
     return teamLookup?teamLookup(matches,q,traffic):matches;
    }
    assert.equal(table,'wm_shifts');assert.equal(q.get('tenant_id'),'eq.'+tenant);
    if(roleValue==='employee'){assert.equal(q.get('member_id'),'eq.'+own);assert.equal(q.get('status'),'eq.published');}
    else {assert.equal(q.get('status'),'in.(draft,published)');assert.match(q.get('select'),/updated_at/);
     assert.equal(q.get('member_id'),roleValue==='manager'?'in.('+own+','+peer+')':null);}
    check();return onGet?onGet(ownRows(q),check,traffic):ownRows(q);
   },()=>draws++);
 return {f,state,rows,ui,traffic,own,peer,tenant,draws:()=>draws,advance:()=>{generation++;}};
}
test('employee date calendar loads authenticated own published rows outside the 600 recent snapshot; cross-night stays on Taiwan start day',async()=>{
 const n=employeeCalendarFixture();
 n.f.schedule();
 assert.match(n.ui.innerHTML,/正在核對你所選期間/);
 assert.doesNotMatch(n.ui.innerHTML,/無班次|班表明細|data-shift-id/);
 for(let i=0;i<10&&n.f.wfPeriodCalendarCurrent()?.status!=='ready';i++)await new Promise(r=>setImmediate(r));
 const shown=n.f.calendarRows();
 assert.equal(shown.length,2);assert.deepEqual(shown.map(r=>r.id),n.rows.slice(0,2).map(r=>r.id));
 assert.equal(shown[1].ends_at,'2027-01-31T22:00:00.000Z');
 assert.match(n.ui.innerHTML,/當日班表明細|已發布|本人虛構/);
 assert.doesNotMatch(n.ui.innerHTML,/同事虛構|草稿|draggable=/);
 const [[, ,q]]=n.traffic.filter(x=>x[0]==='HEAD');
 assert.deepEqual(q.getAll('starts_at'),['gte.2027-01-30T16:00:00.000Z','lt.2027-01-31T16:00:00.000Z']);
 assert.equal(n.traffic.filter(x=>x[0]==='HEAD').length,2);
 assert.equal(n.traffic.filter(x=>x[1]==='wm_members').length,2);
 n.state.date='2027-02-01';await n.f.wfLoadPeriodCalendar();
 assert.deepEqual(n.f.calendarRows().map(r=>r.id),[n.rows[2].id]);
});
test('employee calendar rejects rows outside the role/date and count mismatches before rendering, and can retry',async()=>{
 let bad=true;
 const n=employeeCalendarFixture({onGet(rows){return bad?[rows[0],{...rows[1],member_id:'foreign'}]:rows;}});
 await n.f.wfLoadPeriodCalendar();
 assert.match(n.ui.innerHTML,/無法核對.*重新查詢我的班表/);
 assert.doesNotMatch(n.ui.innerHTML,/無班次|班表明細|data-shift-id/);
 bad=false;await n.f.wfLoadPeriodCalendar(true);
 assert.equal(n.f.calendarRows().length,2);
 const excessive=employeeCalendarFixture({adjustCount:()=>5001});
 await excessive.f.wfLoadPeriodCalendar();
 assert.equal(excessive.f.wfPeriodCalendarCurrent().status,'error');
 assert.equal(excessive.traffic.filter(x=>x[1]==='wm_shifts').length,0);
 const drift=employeeCalendarFixture({adjustCount:(n,t)=>t.filter(x=>x[0]==='HEAD').length===1?n:n+1});
 await drift.f.wfLoadPeriodCalendar();
 assert.equal(drift.f.wfPeriodCalendarCurrent().status,'error');
});
test('old employee calendar response cannot overwrite A→B→A, logout, or a newer calendar repeat',async()=>{
 let release;
 const n=employeeCalendarFixture({onGet(rows,check,trace){
  return trace.filter(t=>t[1]==='wm_shifts').length===1?new Promise(r=>{release=()=>r(rows.slice(0,1));}):rows;
 }});
 const old=n.f.wfLoadPeriodCalendar();
 for(let i=0;i<10&&!release;i++)await new Promise(r=>setImmediate(r));
 assert.equal(typeof release,'function');
 n.state.date='2027-02-01';await n.f.wfLoadPeriodCalendar();
 n.state.date='2027-01-31';await n.f.wfLoadPeriodCalendar();
 release();await old;assert.equal(n.f.calendarRows().length,2);
 n.advance();n.state.tab='requests';assert.equal(n.f.wfPeriodCalendarCurrent(),null);
});
test('confirmed empty employee period is allowed to say no shifts; Demo remains a local snapshot',async()=>{
 const n=employeeCalendarFixture({wire:[]});await n.f.wfLoadPeriodCalendar();
 assert.match(n.ui.innerHTML,/無班次/);
 assert.equal(n.traffic.filter(x=>x[0]==='HEAD').length,2);
 assert.equal(n.traffic.some(x=>x[1]==='wm_shifts'),false);
 for(const info of [{mode:'demo'}]){
  const p=employeeCalendarFixture(info);p.f.schedule();
  assert.equal(p.traffic.length,0);assert.equal(p.f.wfPeriodCalendarCurrent(),null);
  assert.match(p.ui.innerHTML,/當日班表明細/);
 }
});

test('management calendar recovers selected-period team draft/published shifts outside latest 600 with exact version',async()=>{
 for(const roleValue of ['manager','hr','owner']){
  const n=employeeCalendarFixture({roleValue});await n.f.wfLoadPeriodCalendar();
  assert.equal(n.f.wfPeriodCalendarCurrent().status,'ready');const rows=n.f.calendarRows();
  assert.equal(rows.length,4);assert.ok(rows.every(r=>r.updated_at==='2027-01-01T10:10:00Z'));
  assert.deepEqual(new Set(rows.map(r=>r.status)),new Set(['draft','published']));
  assert.match(n.ui.innerHTML,/本人虛構/);assert.match(n.ui.innerHTML,/同事虛構/);
 }
});
test('manager refuses out-of-team or unversioned rows instead of exposing partial results',async()=>{
 for(const override of [{member_id:'71900000-0000-4000-8000-000000000099'},{updated_at:null}]){
  const n=employeeCalendarFixture({roleValue:'manager',onGet:rows=>rows.map((r,i)=>i?r:{...r,...override})});
  await n.f.wfLoadPeriodCalendar();assert.equal(n.f.wfPeriodCalendarCurrent().status,'error');
  assert.deepEqual(n.f.calendarRows(),[]);assert.match(n.ui.innerHTML,/重新查詢管理班表/);
  assert.doesNotMatch(n.ui.innerHTML,/本人虛構|同事虛構|無班次/);
 }
});

test('manager discards completed shift query when a reporting link is revoked during loading',async()=>{
 let seen=0;
 const n=employeeCalendarFixture({roleValue:'manager',teamLookup(rows){if(!rows.length)return rows;return ++seen===1?rows:[];}});
 await n.f.wfLoadPeriodCalendar();
 assert.equal(n.f.wfPeriodCalendarCurrent().status,'error');
 assert.deepEqual(n.f.calendarRows(),[]);assert.doesNotMatch(n.ui.innerHTML,/同事虛構|無班次|data-shift-id/);
});

function movePreviewFixture({freshRow,roleChange,recheck,mode='real'}={}){
 const id=draftId(39),tenant=draftId(40),user=draftId(41);
 const row={id,tenant_id:tenant,member_id:draftId(42),branch_id:draftId(43),status:'published',
  starts_at:'2026-09-01T14:00:00.000Z',ends_at:'2026-09-01T22:00:00.000Z',updated_at:'2026-08-29T08:00:00.000Z'};
 const state={tab:'schedule',mode,data:{shifts:[row]},date:'2026-09-01',scheduleView:'month',tenantId:tenant,user:{id:user}};
 const writes=[],reads=[];
 const a=app.indexOf('let wfShiftMove=null'),b=app.indexOf("async function commitShiftMove(",a);
 const make=new Function('app','manager','calendarRows','role','wfWorkspaceScope','wfVerifyScopedScheduleRole','query','action',
  app.slice(a,b)+';return {wfShiftMoveSource,wfShiftMoveCurrent,wfShiftLocal,wfShiftMovePreview,wfSaveShiftMove};');
 const scope=()=>state.tenantId+'|'+state.user.id;
 const flow=make(state,()=>true,()=>state.data.shifts,()=> 'manager',scope,async(t,u,acting,check)=>{
  check();assert.deepEqual([t,u,acting],[tenant,user,'manager']);reads.push('role');
  if(roleChange)throw Error('權限已變更');
 },async(table,q)=>{
  assert.equal(table,'wm_shifts');q=new URLSearchParams(q);assert.equal(q.get('id'),'eq.'+id);
  assert.equal(q.get('tenant_id'),'eq.'+tenant);reads.push('shift');recheck?.(state);
  return freshRow?.(row)??[row];
 },async(type,payload)=>{writes.push([type,payload]);});
 const source=flow.wfShiftMoveSource(id),check=()=>{if(!flow.wfShiftMoveCurrent(source))throw Error('班表或企業已變更');};
 const preview=flow.wfShiftMovePreview(source,'2026-09-02T22:00');
 return {state,row,writes,reads,flow,source,check,preview,id};
}
test('SCH-14 move preview preserves seconds/date and exact overnight duration in Taiwan, including valid month rollover',async()=>{
 const f=movePreviewFixture();
 assert.equal(f.flow.wfShiftLocal(f.source.start),'2026-09-01T22:00');
 assert.equal(f.flow.wfShiftLocal(f.source.start+12345),'2026-09-01T22:00:12.345');
 assert.equal(f.flow.wfShiftMovePreview(f.source,'2026-09-01T22:00').changed,false);
 assert.equal(f.flow.wfShiftMovePreview(f.source,'2026-02-30T22:00'),null);
 assert.equal(f.flow.wfShiftMovePreview(f.source,'2026-09-30T22:00').end,Date.parse('2026-10-01T06:00:00+08:00'));
 await f.flow.wfSaveShiftMove(f.source,f.preview,f.check);
 assert.deepEqual(f.reads,['role','shift']);assert.deepEqual(f.writes,[['shift_move',{id:f.id,
  starts_at:'2026-09-02T14:00:00.000Z',expected_end:'2026-09-02T22:00:00.000Z'}]]);
});
test('SCH-14 wrong tenant/window, changed remote version, missing row, or revoked role cannot send a move',async()=>{
 for(const scenario of [
  {freshRow:r=>[{...r,updated_at:'2026-09-01T14:00:01Z'}]}, {freshRow:()=>[]},
  {recheck:s=>{s.tenantId=draftId(789);}}, {recheck:s=>{s.date='2026-09-10';}}, {roleChange:true}
 ]){
  const f=movePreviewFixture(scenario);await assert.rejects(f.flow.wfSaveShiftMove(f.source,f.preview,f.check),/變更/);
  assert.equal(f.writes.length,0);
 }
 const f=movePreviewFixture();f.row.status='draft';
 await assert.rejects(f.flow.wfSaveShiftMove(f.source,f.preview,f.check),/變更/);assert.equal(f.writes.length,0);
});

test('SCH-15 focuses a Taiwan start day without filtering export data, and show-all restores complete month',()=>{
 const x=activeCalendarFixture();x.state.scheduleView='month';x.env.schedule();
 assert.match(x.ui.innerHTML,/本月 4 筆班次/);
 x.env.wfSelectScheduleMonthDay('2027-01-20');
 assert.match(x.ui.innerHTML,/2027-01-20 班表明細/);assert.match(x.ui.innerHTML,/該日 2 筆班次/);
 assert.match(x.ui.innerHTML,/data-day="2027-01-20"[^>]*aria-pressed="true"/);
 assert.equal(x.env.calendarRows().length,4);assert.equal(x.state.date,'2027-01-20');
 assert.equal(x.calls.length+x.writes.length,0);assert.match(x.focused.at(-1),/2027-01-20/);
 x.env.wfSelectScheduleMonthDay('');assert.match(x.ui.innerHTML,/本月 4 筆班次/);
});
test('SCH-15 ignores out-of-month or invalid dates, distinguishes empty days, and clears focus after month navigation',()=>{
 const x=activeCalendarFixture();x.state.scheduleView='month';x.env.schedule();
 for(const invalid of ['2027-02-01','2027-01-32','x" >'])x.env.wfSelectScheduleMonthDay(invalid);
 assert.equal(x.env.wfScheduleMonthFocus(),'');
 x.env.wfSelectScheduleMonthDay('2027-01-25');
 assert.equal(x.env.wfScheduleMonthFocus(),'2027-01-25');assert.match(x.ui.innerHTML,/該日 0 筆班次/);
 x.state.date='2027-02-20';x.env.schedule();x.state.date='2027-01-20';x.env.schedule();
 assert.equal(x.env.wfScheduleMonthFocus(),'');assert.match(x.ui.innerHTML,/本月 4 筆班次/);
});
