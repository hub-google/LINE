import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const s=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function part(start,end){
 const a=s.indexOf(start),b=s.indexOf(end,a+start.length);
 assert.ok(a>=0&&b>a);
 return s.slice(a,b);
}
const selection={year:2026,month:11};
const demoId=s.match(/const DEMO_ID='([^']+)'/)[1];
function report(tenant_id,name='Person '+tenant_id){
 return {tenant_id,...selection,rows:[{name,employee_code:tenant_id,scheduled_minutes:0,observed_minutes:0,
  leave_minutes:0,incomplete_count:0,hourly_rate:50,estimated_cost:1200}]};
}
function fixture({blocked=false,demoMode=false,assignedRole='owner',deny=false,adjustments=[],adjustRead=null}={}){
 const app={mode:'real',tenantId:'A',user:{id:'fixture-user'},token:'token',busy:false,tab:'periods',data:{closures:[]}};
 if(demoMode)Object.assign(app,{mode:'demo',tenantId:demoId,user:null,token:null});
 let release,announce;
 const gate=new Promise(r=>{release=r;}),started=new Promise(r=>{announce=r;});
 const page={innerHTML:''},downloads=[],banners=[],reloads=[],reads=[];
 const env=vm.createContext({
  app,URLSearchParams,wfAuthGeneration:0,wfWorkspaceGeneration:0,action:()=>{},dayAdd:()=> '2026-11-30',today:()=> '2026-12-04',
  demo:async(name,{year,month})=>{
   assert.equal(name,'month_report');
   assert.equal(year,selection.year);assert.equal(month,selection.month);
   return report(demoId,'Synthetic Demo Employee');
  },
  call:async(path,method,{p_tenant})=>{
   assert.match(path,/wm_month_report$/);
   if(blocked){announce();await gate;}
   return report(p_tenant);
  },
  $:()=>page,heading:()=>{},esc:String,taiStamp:String,personLabel:String,
  table:(title,rows)=>rows.join(''),tr:row=>row.join('|'),panel:(title,body,actions='')=>title+'|'+actions+body,
  query:async(table,params)=>{
   const q=new URLSearchParams(params);reads.push([table,q]);
   if(table==='wm_members')return [{id:'fake-employee',user_id:app.user.id,tenant_id:app.tenantId,role:assignedRole,status:'active'}];
   assert.equal(table,'wm_period_closures');
   if(deny)throw Error('network or RLS unavailable');
   assert.equal(q.get('tenant_id'),'eq.'+app.tenantId);
   return app.data.closures.filter(c=>q.get('year')==='eq.'+c.year&&q.get('month')==='eq.'+c.month)
    .map(c=>({...c,id:'11111111-1111-4111-8111-111111111111',tenant_id:app.tenantId,status:'closed'}));
  },
  wfReadTenantKeyset:async(table,params,tenant,check)=>{
   assert.equal(table,'wm_period_adjustments');
   assert.equal(params.closure_id,'eq.11111111-1111-4111-8111-111111111111');assert.equal(tenant,app.tenantId);
   if(adjustRead)await adjustRead();
   check();return adjustments.map(a=>({...a,closure_id:'11111111-1111-4111-8111-111111111111'}));
  },
  reportCell:v=> '"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"',
  role:()=> assignedRole,manager:()=>true,closeModal:()=>{},reload:async()=>{reloads.push(app.tenantId);},
  render:()=>{env.showPeriods();},banner:(...args)=>banners.push(args),
  Blob:class {constructor(parts){downloads.push(parts.join(''));}},
  URL:{createObjectURL:()=> 'mock',revokeObjectURL:()=>{}},
  document:{createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}},setTimeout:()=>{}
 });
 const start=s.indexOf('function wfWorkspaceScope(){');
 assert.ok(start>=0);
 vm.runInContext(s.slice(start,s.indexOf('\n}',start)+2)+
  part('app.monthSelected=','function showExtraForm(')+part('function monthCsvExport(','async function showInvite('),env);
 return {env,app,page,downloads,banners,reloads,started,release,reads,
  async settled(){env.showPeriods();await env.wfPeriodState().done;env.showPeriods();},
  async run(){await this.settled();return env.action('month_report',selection);},
  switchTo:id=>{app.tenantId=id;app.data={closures:[]};env.wfWorkspaceGeneration++;}};
}

test('a completed A monthly preview cannot show or download in B',async()=>{
 const f=fixture();
 await f.run();
 assert.match(f.page.innerHTML,/Person A/);
 f.env.monthCsvExport();
 assert.match(f.downloads[0],/Person A/);
 f.switchTo('B');
 await f.settled();
 assert.doesNotMatch(f.page.innerHTML,/Person A/);
 f.env.monthCsvExport();
 assert.equal(f.downloads.length,1);
 assert.match(f.banners.at(-1)[0],/先試算/);
});

test('a B monthly lock remains the view and CSV source instead of an A preview',async()=>{
 const f=fixture();
 await f.run();
 f.switchTo('B');
 f.app.data.closures=[{...selection,closed_at:'2026-12-04',snapshot:report('B','Verified Person B')}];
 await f.settled();
 f.env.monthCsvExport();
 assert.match(f.page.innerHTML,/Verified Person B/);
 assert.match(f.downloads[0],/Verified Person B/);
 assert.doesNotMatch(f.downloads[0],/Person A/);
});

test('a response pending during switch is discarded and the queued workspace reload is serviced',async()=>{
 const f=fixture({blocked:true}),pending=f.run();
 await f.started;
 f.switchTo('B');f.app.reloadQueued=true;f.release();
 await pending;
 assert.deepEqual(f.reloads,['B']);
 assert.equal(f.app.busy,false);
 assert.equal(f.app.reloadQueued,false);
 assert.doesNotMatch(f.page.innerHTML,/Person A/);
 f.env.monthCsvExport();
 assert.deepEqual(f.downloads,[]);
});

test('a previous month arriving late is never exported under the new month',async()=>{
 const f=fixture({blocked:true}),pending=f.run();
 await f.started;
 f.app.monthSelected='2026-10';
 f.release();await pending;
 await f.settled();
 assert.doesNotMatch(f.page.innerHTML,/Person A/);
 f.env.monthCsvExport();
 assert.deepEqual(f.downloads,[]);
});

test('a same-company preview does not replace an existing locked monthly snapshot',async()=>{
 const f=fixture();
 f.app.data.closures=[{...selection,closed_at:'2026-12-04',snapshot:report('A','Locked Person A')}];
 await f.run();
 f.env.monthCsvExport();
 assert.match(f.page.innerHTML,/Locked Person A/);
 assert.match(f.downloads[0],/Locked Person A/);
});

test('public DEMO monthly preview accepts the shared numeric SQL result contract',async()=>{
 const f=fixture({demoMode:true});
 await f.run();
 assert.match(f.page.innerHTML,/Synthetic Demo Employee/);
 f.env.monthCsvExport();
 assert.match(f.downloads[0],/Synthetic Demo Employee/);
});

test('redacted managerial wages render as unavailable without inserting cost into CSV',async()=>{
 const f=fixture();
 const existing=report('A','Cost hidden');
 const row=existing.rows[0];
 delete row.hourly_rate;
 delete row.estimated_cost;
 f.app.data.closures=[{...selection,closed_at:'2026-12-04',snapshot:existing}];
 await f.settled();
 assert.match(f.page.innerHTML,/Cost hidden\|A\|0\.00\|0\.00\|0\.00\|0\|—/);
 assert.doesNotMatch(f.page.innerHTML,/NT\$|NaN|非數值/);
 f.env.monthCsvExport();
 assert.match(f.downloads[0],/Cost hidden","A","0","0","0","0",""$/);
});

test('monthly report distinguishes an actual zero estimated cost from missing or invalid cost',async()=>{
 const f=fixture();
 const existing=report('A','Cost zero');
 const source=existing.rows[0];
 existing.rows=[
  {...source,estimated_cost:0},
  {...source,name:'Cost not available',estimated_cost:null},
  {...source,name:'Cost not finite',estimated_cost:'bad'}
 ];
 f.app.data.closures=[{...selection,closed_at:'2026-12-04',snapshot:existing}];
 await f.settled();
 assert.match(f.page.innerHTML,/Cost zero\|A\|0\.00\|0\.00\|0\.00\|0\|NT\$ 0/);
 assert.match(f.page.innerHTML,/Cost not available\|A\|0\.00\|0\.00\|0\.00\|0\|—/);
 assert.match(f.page.innerHTML,/Cost not finite\|A\|0\.00\|0\.00\|0\.00\|0\|—/);
});

test('only Owner/HR may say open after exact year/month and membership recheck',async()=>{
 const manager=fixture({assignedRole:'manager'});await manager.settled();
 assert.match(manager.page.innerHTML,/無權查看月結狀態/);assert.equal(manager.reads.length,0);
 assert.doesNotMatch(manager.page.innerHTML,/monthClose|目前未月結/);
 const owner=fixture();owner.env.showPeriods();
 assert.match(owner.page.innerHTML,/正在確認/);assert.doesNotMatch(owner.page.innerHTML,/monthClose/);
 await owner.settled();assert.match(owner.page.innerHTML,/目前未月結/);
 assert.deepEqual(owner.reads.map(r=>r[0]),['wm_members','wm_period_closures','wm_members']);
 const query=owner.reads[1][1];assert.equal(query.get('year'),'eq.2026');assert.equal(query.get('month'),'eq.11');
 assert.doesNotMatch(owner.page.innerHTML,/monthClose/);
 const broken=fixture({deny:true});await broken.settled();
 assert.match(broken.page.innerHTML,/無法確認月結狀態/);assert.doesNotMatch(broken.page.innerHTML,/monthClose|目前未月結/);
});
const adjustment={id:'a1',staff:{employee_code:'=QA-CODE'},minutes_delta:-30,reason:'internal reason',created_at:'2026-12-04T08:00:00Z'};
function locked(f){f.app.data.closures=[{...selection,closed_at:'2026-12-04',snapshot:report('A','Owner Snapshot')}];return f;}
test('closed adjustment CSV reads fresh complete data, retains signed numeric minutes, and excludes reason and actor',async()=>{
 const f=locked(fixture({adjustments:[adjustment]}));await f.settled();
 assert.match(f.page.innerHTML,/已鎖定/);assert.match(f.page.innerHTML,/匯出月結更正 CSV/);
 assert.match(f.page.innerHTML,/internal reason/);
 await f.env.wfExportPeriodAdjustments();
 assert.match(f.downloads[0],/2026-11.*'=QA-CODE.*,-30,/);
 assert.doesNotMatch(f.downloads[0],/internal reason|a1|Owner Snapshot/);
 assert.equal(f.reads.filter(r=>r[0]==='wm_period_closures').length,2);
});
test('failed or stale adjustment lookup cannot offer a partial download',async()=>{
 const missing=locked(fixture({adjustRead:async()=>{throw Error('pagination cap');}}));await missing.settled();
 assert.match(missing.page.innerHTML,/無法取得完整更正資料/);assert.doesNotMatch(missing.page.innerHTML,/monthAdjustmentExport|newAdjustment/);
 await assert.rejects(missing.env.wfExportPeriodAdjustments(),/未下載/);
 let finish,start,count=0;
 const started=new Promise(r=>{start=r;}),wait=new Promise(r=>{finish=r;});
 const f=locked(fixture({adjustments:[adjustment],adjustRead:async()=>{if(++count>1){start();await wait;}}}));
 await f.settled();const download=f.env.wfExportPeriodAdjustments();await started;
 f.app.monthSelected='2026-10';await f.settled();finish();
 await assert.rejects(download,/未下載/);assert.equal(f.downloads.length,0);
});
