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

test('Published schedule cards correctly count overflow beyond fifty items',()=>{
 assert.ok(app.includes('(shifts.length-(compact?3:50))'));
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
