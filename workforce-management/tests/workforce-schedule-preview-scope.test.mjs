import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function excerpt(first,last){
 const a=source.indexOf(first),b=source.indexOf(last,a+first.length);
 assert.ok(a>=0&&b>a);return source.slice(a,b);
}
const nextTurn=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
const id=n=>'18110000-0000-4000-8000-'+String(n).padStart(12,'0');

function fixture(opts={}){
 const A=id(1),B=id(2),uid=id(3),authority=opts.role||'owner';
 const data=tenant=>{
  const first=tenant===A?10:20,branch=id(first+1),worker=id(first+2),owner=id(first+3);
  return {
   branches:[{id:branch,tenant_id:tenant}],members:[
    {id:worker,tenant_id:tenant,branch_id:branch,role:'employee',employee_code:'001',status:'active',reports_to:owner},
    {id:owner,tenant_id:tenant,user_id:uid,branch_id:id(first+4),role:authority,employee_code:'099',status:'active'}],
   requirements:[{id:id(first+5),tenant_id:tenant,branch_id:branch,weekday:3,starts_local:'09:00:00',ends_local:'11:00:00',needed:1}],
   shifts:[],requests:[],availability:[]
  };
 };
 let backend=data(A);
 const app={mode:'real',tab:'schedule',tenantId:A,user:{id:uid},token:'mock',date:'2027-01-20',data:data(A)};
 const banners=[],writes=[],traffic=[],verifications=[];
 const render=()=>{env.schedule();};
 const heading={content:''},activeScope=opts.activeScope||(()=>{});
 const name=table=>({wm_members:'members',wm_staffing_requirements:'requirements',wm_shifts:'shifts',wm_requests:'requests',wm_availability:'availability'})[table];
 const dataset=(table,filters)=>{
  const subset=backend[name(table)];
  const idAfter=filters.get('id')?.slice(3);
  return [...subset].sort((a,b)=>a.id.localeCompare(b.id))
   .filter(x=>(!idAfter||x.id>idAfter)&&
    (!filters.has('starts_at')||Date.parse(x.starts_at)<Date.parse(filters.get('starts_at').slice(3)))&&
    (!filters.has('ends_at')||Date.parse(x.ends_at)>Date.parse(filters.get('ends_at').slice(3))));
 };
 const env=vm.createContext({
  app,URLSearchParams,wfAuthGeneration:0,wfWorkspaceGeneration:0,
  dayAdd:(date,n)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);},
  taiDay:s=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s)),
  manager:()=>true,role:()=>authority,schedule:()=>{heading.content='';},render,
  personLabel:(_,id)=>id||'synthetic',branch:id=>({name:id}),esc:String,taiStamp:String,
  panel:(title,html)=>title+html,table:(titles,rows)=>rows.join(''),tr:parts=>parts.join('|'),
  $:()=>({insertAdjacentHTML:(position,html)=>{heading.content+=html;}}),
  confirm:()=>{opts.confirm?.(app,env);return true;},banner:(...entry)=>banners.push(entry),
  wfVerifyScopedScheduleRole:async(tenant,user,role,check)=>{
   check();assert.equal(tenant,app.tenantId);assert.equal(user,app.user.id);assert.equal(role,authority);verifications.push([tenant,user,role]);
   return backend.members.find(r=>r.user_id===user);
  },
  call:async(url,method)=>{
   const [path,qs]=url.split('?'),table=path.split('/').at(-1),q=new URLSearchParams(qs);
   traffic.push([method,table,q]);
   assert.equal(method,'HEAD');assert.equal(q.get('tenant_id'),'eq.'+app.tenantId);
   await activeScope(table,app,env);
   return opts.count&&name(table)===opts.count.name?opts.count.value:dataset(table,q).length;
  },
  query:async(table,params)=>{
   const q=new URLSearchParams(params);traffic.push(['GET',table,q]);
   assert.equal(q.get('tenant_id'),'eq.'+app.tenantId);
   assert.equal(q.get('order'),'id.asc');
   const result=dataset(table,q).slice(0,Number(q.get('limit')));
   return opts.duplicate&&name(table)===opts.duplicate&&result.length>1?[result[0],result[0]]:result;
  },
  action:async(name,{assignments})=>{
   writes.push([name,app.tenantId,Array.from(assignments,r=>({...r}))]);
   return opts.badReceipt?{draft_count:0,published:true}:{draft_count:assignments.length,published:false};
  }
 });
 vm.runInContext(excerpt('function wfWorkspaceScope(){','async function call(')+
  excerpt('app.autoSuggestions=null;\nfunction wfAutoWeekWindows(', 'document.addEventListener(\'click\',async e=>{')+
  excerpt('async function wfReadTenantKeyset(','async function wfRunStaffingCoverage('),env);
 return {app,env,A,B,uid,heading,writes,banners,traffic,verifications,get data(){return backend;},
  changeTenant:tenant=>{app.tenantId=tenant;app.data=data(tenant);backend=data(tenant);env.wfWorkspaceGeneration++;env.schedule();},
  snapshot:()=>env.wfCurrentSchedulePreview(),run:(submit=false)=>env.wfAutoOperate(submit)};
}
function overnight(f){
 return {id:id(301),tenant_id:f.app.tenantId,member_id:f.data.members[0].id,branch_id:f.data.branches[0].id,
  starts_at:'2027-01-19T15:00:00Z',ends_at:'2027-01-20T04:00:00Z'};
}
test('A suggestions are not displayed or submitted after switching to B',async()=>{
 const f=fixture();await f.run();assert.equal(f.snapshot().result.suggestions.length,1);
 f.changeTenant(f.B);assert.doesNotMatch(f.heading.content,/data-extra="autoCommit"/);
 await assert.rejects(f.run(true),/請先依/);assert.deepEqual(f.writes,[]);
});
test('an updated same-company snapshot invalidates existing schedule suggestions',async()=>{
 const f=fixture();await f.run();f.app.data={...f.app.data};f.env.schedule();
 assert.doesNotMatch(f.heading.content,/data-extra="autoCommit"/);
 await assert.rejects(f.run(true),/請先依/);assert.deepEqual(f.writes,[]);
});
test('a fresh complete preview still produces exactly one reviewed draft write under its own company',async()=>{
 const f=fixture();f.changeTenant(f.B);await f.run();
 const expected=JSON.parse(JSON.stringify(f.snapshot().result.suggestions));
 await f.run(true);assert.deepEqual(f.writes,[['auto_draft',f.B,expected]]);
});
test('approved leave, pending overnight blackout, and covering shift each prevent the old wrong draft',async()=>{
 for(const [bucket,patch] of [['availability',{status:'pending',available:false}],['requests',{kind:'leave',status:'approved'}],['shifts',{status:'published'}]]){
  const f=fixture();f.data[bucket]=[{...overnight(f),...patch}];await f.run();assert.equal(f.snapshot().result.suggestions.length,0);
  assert.equal(f.writes.length,0);
 }
});
test('same-count mutation in any of the five authoritative inputs blocks a reviewed write',async()=>{
 for(const [name,alter] of [
  ['members',rows=>rows[0].employee_code='010'],
  ['requirements',rows=>rows[0].needed=2],
  ['shifts',rows=>rows[0].status='published'],
  ['requests',rows=>rows[0].ends_at='2027-01-19T23:00:00Z'],
  ['availability',rows=>rows[0].ends_at='2027-01-20T03:00:00Z']
 ]){
  const f=fixture(),row=overnight(f),second={...f.data.members[0],id:id(702),employee_code:'002'};
  f.data.members.push(second);
  f.data.shifts=[{...row,id:id(601),member_id:second.id,branch_id:id(777),status:'draft',
   starts_at:'2027-01-19T01:00:00Z',ends_at:'2027-01-19T02:00:00Z'}];
  f.data.requests=[{...row,id:id(602),member_id:second.id,kind:'leave',status:'approved'}];
  f.data.availability=[{...row,id:id(603),member_id:second.id,available:false,status:'pending'}];
  await f.run();assert.equal(f.snapshot().result.suggestions.length,1);
  if(name==='requests')f.data.requests[0].ends_at='2027-01-20T04:30:00Z';else alter(f.data[name]);
  await f.run(true);
  assert.equal(f.snapshot(),null);assert.deepEqual(f.writes,[]);assert.match(f.banners.at(-1)[0],/已有更新/);
 }
});
test('cap, duplicate keyset rows, foreign tenant and sibling Manager each fail closed',async()=>{
 for(const opt of [{count:{name:'availability',value:3001},pattern:/超出/},{duplicate:'members',pattern:/分頁異常/},
   {foreign:true,pattern:/分頁異常/},{role:'manager',sibling:true,pattern:/人員、範圍/}]){
  const f=fixture(opt);if(opt.foreign)f.data.members[0].tenant_id=f.B;if(opt.sibling)f.data.members[0].reports_to=id(999);
  await f.run();assert.equal(f.snapshot(),null);assert.match(f.banners.at(-1)[0],opt.pattern);assert.deepEqual(f.writes,[]);
 }
});
test('date, identity or A→B→A while rechecking cannot write',async()=>{
 for(const change of [
  f=>{f.app.date='2027-01-21';},
  f=>{f.app.user={id:id(999)};f.env.wfAuthGeneration++;},
  f=>{f.env.wfWorkspaceGeneration+=2;}
 ]){
  const gate=deferred();let stall=false;
  const f=fixture({activeScope:async table=>{if(stall&&table==='wm_availability')await gate.promise;}});
  await f.run();stall=true;
  const pending=f.run(true);await nextTurn();
  change(f);gate.resolve();await pending;assert.deepEqual(f.writes,[]);
 }
});
test('changed date during confirmation and wrong draft receipt do not report success',async()=>{
 const date=fixture({confirm:app=>{app.date='2027-01-22';}});
 await date.run();await date.run(true);assert.deepEqual(date.writes,[]);
 const wrong=fixture({badReceipt:true});
 await wrong.run();await wrong.run(true);
 assert.equal(wrong.writes.length,1);assert.match(wrong.banners.at(-1)[0],/無法確認建立草稿/);
});

test('no or invalid demand and invalid shift evidence never open draft submission',async()=>{
 const empty=fixture();empty.data.requirements=[];
 await empty.run();assert.equal(empty.snapshot().result.suggestions.length,0);
 assert.match(empty.heading.content,/尚未設定分店最低人力需求/);
 assert.deepEqual([...new Set(empty.traffic.map(r=>r[1]))],['wm_members','wm_staffing_requirements']);
 const badDemand=fixture();badDemand.data.requirements[0].starts_local='42:00:00';
 await badDemand.run();assert.equal(badDemand.snapshot(),null);assert.match(badDemand.banners.at(-1)[0],/無法驗證/);
 const badShift=fixture();badShift.data.shifts=[{...overnight(badShift),status:'published',starts_at:'2027-01-20T02:00:00Z',ends_at:'2027-01-20T01:00:00Z'}];
 await badShift.run();assert.equal(badShift.snapshot(),null);assert.match(badShift.banners.at(-1)[0],/來源時間/);
});

test('read-only upper request budget measured with 3000 rows per source',async()=>{
 const f=fixture(),p=f.data,seed=p.members[0],req=p.requirements[0],base=overnight(f);
 while(p.members.length<3000)p.members.push({...seed,id:id(10000+p.members.length),employee_code:String(p.members.length+999)});
 p.requirements=Array.from({length:3000},(_,i)=>({...req,id:id(20000+i)}));
 p.shifts=Array.from({length:3000},(_,i)=>({...base,id:id(30000+i),status:'draft'}));
 p.requests=Array.from({length:3000},(_,i)=>({...base,id:id(40000+i),kind:'leave',status:'approved'}));
 p.availability=Array.from({length:3000},(_,i)=>({...base,id:id(50000+i),available:false,status:'pending'}));
 const bundle=await f.env.wfReadAutoInputs({tenant:f.A,user:f.uid,acting:'owner',date:f.app.date,snapshot:f.app.data},()=>{});
 assert.equal(Object.values(bundle.input).reduce((n,r)=>n+r.length,0),15000);
 assert.equal(f.traffic.filter(r=>r[0]==='HEAD').length,10);assert.equal(f.traffic.filter(r=>r[0]==='GET').length,65);
 assert.equal(f.verifications.length,2);assert.equal(f.writes.length,0);
});

test('3000-row scheduler cap is enforced in paging under concurrent same-source growth',async()=>{
 const f=fixture({count:{name:'availability',value:3000}}),base=overnight(f);
 f.data.availability=Array.from({length:3001},(_,i)=>({...base,id:id(40000+i),available:false,status:'pending'}));
 await f.run();
 const pages=f.traffic.filter(([m,t])=>m==='GET'&&t==='wm_availability');
 assert.equal(pages.length,13);
 assert.deepEqual(pages.map(r=>Number(r[2].get('limit'))),[...Array(12).fill(250),1]);
 assert.match(f.banners.at(-1)[0],/資料超過 3000 筆/);
 assert.equal(f.snapshot(),null);assert.deepEqual(f.writes,[]);
});
test('overlapping known demand preserves prior order with newly discovered ID-first demand appended',async()=>{
 const f=fixture(),base=f.data.requirements[0];
 const first={...base,id:id(220),starts_local:'09:00:00',ends_local:'11:00:00'};
 const second={...base,id:id(110),starts_local:'10:00:00',ends_local:'12:00:00'};
 const newlyFound={...base,id:id(4),starts_local:'08:30:00',ends_local:'10:30:00'};
 f.app.data.requirements=[first,second];f.data.requirements=[newlyFound,second,first];
 await f.run();
 assert.equal(f.snapshot().result.suggestions.length,1);
 assert.equal(f.snapshot().result.suggestions[0].starts_at,'2027-01-20T01:00:00.000Z');
 await f.run(true);assert.equal(f.writes.length,1);
 assert.equal(f.writes[0][2][0].starts_at,'2027-01-20T01:00:00.000Z');
});
test('Demo keeps its illustrative plan and exact draft receipt and rejects mismatched receipt',async()=>{
 for(const badReceipt of [false,true]){
  const f=fixture({badReceipt});f.app.mode='demo';
  await f.run();
  assert.match(f.heading.content,/DEMO 使用示範快照/);
  assert.equal(f.snapshot().result.suggestions.length,1);
  await f.run(true);assert.equal(f.writes.length,1);
  assert.match(f.banners.at(-1)[0],badReceipt?/無法確認建立草稿/:/已建立 1 個草稿/);
  assert.deepEqual(f.traffic,[]);assert.deepEqual(f.verifications,[]);
 }
});
