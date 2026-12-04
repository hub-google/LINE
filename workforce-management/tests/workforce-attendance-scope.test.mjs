import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function between(start,end){
 const i=source.indexOf(start),j=source.indexOf(end,i+start.length);
 assert.ok(i>=0&&j>i,'Workforce report source markers must exist');
 return source.slice(i,j);
}
function fixture(){
 const app={mode:'real',tenantId:'fixture-a',user:{id:'fixture-user'},data:{members:[]}};
 const dom={tenantPicker:{},appContent:{},pageActions:{},
  detailFrom:{value:'2026-12-01'},detailTo:{value:'2026-12-04'}};
 let resolvePage,calls=0;
 const ctx=vm.createContext({
  app,URLSearchParams,$:id=>dom[id],wfAuthGeneration:0,manager:()=>true,person:()=>null,
  clearWorkforceQr:()=>{},closeModal:()=>{},reload:async()=>{},render:()=>{},
  dayAdd:(day,n)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);},
  query:async()=>{calls++;return new Promise(r=>{resolvePage=r;});}
 });
 vm.runInContext(between("$('tenantPicker').onchange=","$('appContent').addEventListener('change'")+
  between('let wfWorkspaceGeneration=0;','async function call(')+
  between('app.attendanceDetail=null;\n','const beforeAttendanceReport=reports;'),ctx);
 return {app,ctx,change:tenant=>dom.tenantPicker.onchange({target:{value:tenant}}),
  respond:rows=>resolvePage(rows),calls:()=>calls};
}

test('switching enterprise clears old rows and blocks cached CSV',async()=>{
 const {app,ctx,change}=fixture();
 app.attendanceDetail={scope:ctx.wfWorkspaceScope?.(),rows:[{name:'Fixture'}]};
 await change('fixture-b');
 assert.equal(app.attendanceDetail,null);
 assert.throws(()=>ctx.reportDownload(),/目前企業/);
});

test('late response cannot republish old report after leaving and returning',async()=>{
 const {ctx,change,respond,calls}=fixture();
 const old=ctx.runAttendanceDetail();
 await change('fixture-b');
 await change('fixture-a');
 respond([]);
 await assert.rejects(old,/已變更/);
 assert.equal(calls(),1);
});

test('new login context cannot use a previous cached report',()=>{
 const {ctx,app}=fixture();
 app.attendanceDetail={scope:ctx.wfWorkspaceScope(),rows:[]};
 assert.equal(ctx.wfCurrentAttendanceDetail(),app.attendanceDetail);
 ctx.wfAuthGeneration++;
 assert.equal(ctx.wfCurrentAttendanceDetail(),null);
});

test('same-context request still completes and caches a valid result',async()=>{
 const {ctx,respond}=fixture();
 const pending=ctx.runAttendanceDetail();
 respond([]);
 await pending;
 assert.equal(ctx.wfCurrentAttendanceDetail().eventCount,0);
});

const reportTenant='fixture-a';
function filteredReport({manager=true,respond,fields={}}){
 const app={mode:'real',tenantId:reportTenant,user:{id:'fixture-a-user'},data:{members:[],leavePolicies:[
  {id:'old-policy',leave_kind:'annual',label:'原版特休'}]}};
 const dom=Object.fromEntries(Object.entries({
  detailFrom:'2026-12-03',detailTo:'2026-12-03',detailMode:'leave',detailJobTitle:'店員 ＆ 服務',
  detailLeaveKind:'annual',detailBranch:'north',detailDepartment:'retail',detailMember:'',...fields
 }).map(([k,value])=>[k,{value}]));
 const calls=[],csv=[],workbooks=[],names=[];
 const ctx=vm.createContext({
  app,URLSearchParams,TextEncoder,$:id=>dom[id],wfAuthGeneration:0,manager:()=>manager,person:()=>null,
  kind:id=>id==='annual'?'新版特休':id,taiStamp:String,
  taiDay:t=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t)),render:()=>{},
  dayAdd:(day,n)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);},
  query:async(table,params)=>{const q=new URLSearchParams(params);calls.push([table,q]);return respond(table,q);},
  Blob:class{constructor(parts,info){if(info.type.includes('spreadsheetml'))workbooks.push(parts);else csv.push(parts[0]);}},
  URL:{createObjectURL:()=>'',revokeObjectURL:()=>{}},setTimeout:()=>{},
  document:{createElement:()=>({click(){names.push(this.download);},remove(){}}),body:{appendChild(){}}}
 });
 vm.runInContext(between('let wfWorkspaceGeneration=0;','async function call(')+
  between('app.attendanceDetail=null;\n','const beforeAttendanceReport=reports;'),ctx);
 return {app,ctx,dom,calls,csv,workbooks,names};
}
const staff={id:'qa-member',tenant_id:reportTenant,user_id:'fixture-a-user',employee_code:'QA-1',
 display_name:'QA Employee',job_title:'店員 ＆ 服務',branch_id:'north',department_id:'retail'};
const approved={id:'leave-1',tenant_id:reportTenant,member_id:staff.id,kind:'leave',status:'approved',leave_kind:'annual',
 leave_policy_id:'old-policy',starts_at:'2026-12-02T22:00:00+08:00',ends_at:'2026-12-03T02:00:00+08:00'};

test('approved leave matches all report filters, includes clipped cross-midnight time and exports the exact displayed row',async()=>{
 const f=filteredReport({respond:(table,q)=>{
  assert.equal(q.get('tenant_id'),'eq.'+reportTenant);
  if(table==='wm_requests'){
   assert.equal(q.get('kind'),'eq.leave');
   assert.equal(q.get('status'),'eq.approved');
   assert.equal(q.get('leave_kind'),'eq.annual');
   assert.equal(q.get('member_id'),'in.(qa-member)');
   assert.equal(q.get('starts_at'),'lt.2026-12-03T16:00:00.000Z');
   assert.equal(q.get('ends_at'),'gt.2026-12-02T16:00:00.000Z');
   return [approved,{...approved,id:'leave-2',status:'pending'},
    {...approved,id:'leave-3',leave_kind:'sick'}];
  }
  assert.equal(q.get('job_title'),'eq.店員 ＆ 服務');
  assert.equal(q.get('department_id'),'eq.retail');
  assert.equal(q.get('branch_id'),'eq.north');
  return [staff,{...staff,id:'other',job_title:'different'}];
 }});
 await f.ctx.runAttendanceDetail();
 const d=f.ctx.wfCurrentAttendanceDetail();
 assert.equal(d.rows.length,1);assert.equal(d.rows[0].overlapMinutes,120);
 assert.equal(d.rows[0].workMinutes,undefined);
 assert.equal(d.rows[0].leaveLabel,'原版特休');
 f.ctx.reportDownload();
 assert.equal(f.csv[0].split('\r\n').length,2);
 assert.match(f.csv[0],/查詢區間重疊分鐘/);
 assert.doesNotMatch(f.csv[0],/扣除假額|區間內核准分鐘/);
 assert.match(f.csv[0],/"QA-1","QA Employee","店員 ＆ 服務","原版特休".*,"120"$/);
 f.dom.detailJobTitle.value='other';
 assert.throws(()=>f.ctx.reportDownload(),/條件已變更/);
 assert.equal(f.csv.length,1);
});

test('employee report refuses unrelated roster rows and exports a deliberate zero-row result',async()=>{
 const f=filteredReport({manager:false,respond:(table,q)=>{
  assert.equal(table,'wm_members','do not fetch any events for an empty authorized match');
  assert.equal(q.get('user_id'),'eq.fixture-a-user');
  return [{...staff,id:'unrelated',user_id:'another-user'}];
 }});
 await f.ctx.runAttendanceDetail();
 assert.equal(f.ctx.wfCurrentAttendanceDetail().rows.length,0);
 f.ctx.reportDownload();
 assert.equal(f.csv[0].split('\r\n').length,1);
 assert.doesNotMatch(f.csv[0],/QA Employee/);
});

test('job filter is applied to punched results beyond the first fetched page',async()=>{
 const matchingIn={id:'match-in',tenant_id:reportTenant,member_id:staff.id,punched_at:'2026-12-03T09:00:00+08:00',kind:'IN'};
 const matchingOut={...matchingIn,id:'match-out',punched_at:'2026-12-03T11:00:00+08:00',kind:'OUT'};
 const f=filteredReport({fields:{detailMode:'punch'},respond:(table,q)=>{
  if(table==='wm_punches'){
   assert.equal(q.getAll('punched_at').length,2);
   assert.equal(q.get('member_id'),'in.(qa-member)');
   assert.equal(q.get('order'),'punched_at.asc,id.asc');
   if(q.get('offset')==='0')return Array.from({length:500},(_,i)=>({...matchingIn,id:'older-'+i,punched_at:'2026-12-02T09:00:00+08:00',kind:'BREAK_END'}));
   assert.equal(q.get('offset'),'500');
   return [matchingIn,matchingOut];
  }
  return [staff,{...staff,id:'other',job_title:'unmatched'}];
 }});
 await f.ctx.runAttendanceDetail();
 assert.equal(f.ctx.wfCurrentAttendanceDetail().rows.length,1);
 assert.equal(f.ctx.wfCurrentAttendanceDetail().rows[0].workMinutes,120);
 f.ctx.reportDownload();
 assert.match(f.csv[0],/"QA-1","QA Employee","店員 ＆ 服務".*,"120","已配對"$/);
});

test('unexpected tenant or repeated report page fails closed instead of publishing a partial result',async()=>{
 const f=filteredReport({respond:()=>[{...approved,tenant_id:'wrong'}]});
 await assert.rejects(f.ctx.runAttendanceDetail(),/資料異動/);
 assert.equal(f.ctx.wfCurrentAttendanceDetail(),null);
 const repeat=filteredReport({respond:(table,q)=>table==='wm_members'?[staff]:q.get('offset')==='0'?
  Array.from({length:500},(_,i)=>({...approved,id:'row-'+i})):[{...approved,id:'row-0'}]});
 await assert.rejects(repeat.ctx.runAttendanceDetail(),/資料異動/);
 assert.equal(repeat.ctx.wfCurrentAttendanceDetail(),null);
});

test('selective roster limits event URL batches and does not consume unrelated event capacity',async()=>{
 const requested=[];
 const matching=Array.from({length:51},(_,i)=>({...staff,id:'approved-staff-'+i}));
 const f=filteredReport({respond:(table,q)=>{
  if(table==='wm_members'){
   assert.equal(q.get('job_title'),'eq.店員 ＆ 服務');
   return [...matching,{...staff,id:'unrelated-staff',job_title:'unmatched'}];
  }
  const list=q.get('member_id');
  assert.match(list,/^in\.\(/);
  assert.doesNotMatch(list,/unrelated/);
  requested.push(list.slice(4,-1).split(','));
  return requested.length===2?[{...approved,member_id:matching.at(-1).id}]:[];
 }});
 await f.ctx.runAttendanceDetail();
 assert.deepEqual(requested.map(x=>x.length),[50,1]);
 assert.equal(f.ctx.wfCurrentAttendanceDetail().rows.length,1);
 const injected=filteredReport({respond:table=>table==='wm_members'?[staff]:[{...approved,member_id:'unrelated'}]});
 await assert.rejects(injected.ctx.runAttendanceDetail(),/超出員工範圍/);
 assert.equal(injected.ctx.wfCurrentAttendanceDetail(),null);
});

test('native Excel and existing CSV use the same authorized detail row and an unchanged, safe filename base',async()=>{
 const f=filteredReport({respond:table=>table==='wm_members'?[staff]:[approved]});
 await f.ctx.runAttendanceDetail();
 f.ctx.reportDownload();
 f.ctx.wfReportDetailExport('xlsx');
 assert.deepEqual(f.names,['workforce-approved-leave-2026-12-03-2026-12-03.csv','workforce-approved-leave-2026-12-03-2026-12-03.xlsx']);
 assert.match(f.csv[0],/"QA-1","QA Employee".*,"120"$/);
 const zip=f.workbooks[0];
 assert.equal(zip[0][0],0x50);assert.equal(zip[0][1],0x4b);
 const t=new TextDecoder().decode(zip.find(part=>new TextDecoder().decode(part).includes('<sheetData>')));
 assert.match(t,/QA Employee/);
 assert.match(t,/<c r="G2" t="n"><v>120<\/v><\/c>/);
 f.dom.detailMode.value='punch';
 assert.throws(()=>f.ctx.wfReportDetailExport('xlsx'),/條件已變更/);
 assert.throws(()=>f.ctx.reportDownload(),/條件已變更/);
 assert.equal(f.workbooks.length,1);
 f.app.tenantId='B';
 assert.throws(()=>f.ctx.wfReportDetailExport('xlsx'),/目前企業/);
});

test('workbook escapes SpreadsheetML odd strings, limits text, and never creates a spreadsheet formula or link',()=>{
 const f=filteredReport({respond:()=>[]});
 const parts=f.ctx.wfDetailXlsxParts([
  ['員工編號','說明','分鐘','備註','名稱'],
  ['0001','=HYPERLINK("https://example.invalid")',0,'<n> & _x000D_ \r\u0000\uD800','繁體中文 🐉']
 ],'punch');
 assert.equal(parts.length,5);
 assert.ok(parts.every(([path,xml])=>!path.includes('external')&&!xml.includes('TargetMode="External"')));
 const xml=parts.at(-1)[1];
 assert.match(xml,/r="A2" t="inlineStr".*0001/);
 assert.match(xml,/r="B2" t="inlineStr".*HYPERLINK/);
 assert.match(xml,/r="C2" t="n"><v>0<\/v>/);
 assert.match(xml,/&lt;n&gt; &amp; _x005F_x000D_ _x000D_��/);
 assert.match(xml,/繁體中文 🐉/);
 assert.doesNotMatch(xml,/<f[ >]|<hyperlink|\u0000|\uD800/u);
 assert.throws(()=>f.ctx.wfDetailXlsxParts([['x'.repeat(32768)]],'punch'),/長度/);
});

const compareDay='2026-12-03';
const raw=(id,kind,time,member=staff.id)=>({id,kind,punched_at:time,member_id:member,tenant_id:reportTenant});
const plan=(id,start,end,member=staff.id)=>({id,starts_at:start,ends_at:end,status:'published',member_id:member,tenant_id:reportTenant});
const overnightPlan=plan('p-overnight','2026-12-03T22:00:00+08:00','2026-12-04T06:00:00+08:00');
const overnightRaw=[
 raw('in','IN','2026-12-03T22:05:00+08:00'),raw('break','BREAK_START','2026-12-04T00:00:00+08:00'),
 raw('resume','BREAK_END','2026-12-04T00:30:00+08:00'),raw('out','OUT','2026-12-04T05:50:00+08:00')
];

test('comparison attributes the entire Taiwan overnight pairing and break, dedupes planned spans and exports the exact observed difference',async()=>{
 const f=filteredReport({fields:{detailMode:'compare'},respond:(table,q)=>{
  if(table==='wm_members')return [staff];
  assert.equal(q.get('member_id'),'in.('+staff.id+')');
  if(table==='wm_punches'){
   assert.deepEqual(q.getAll('punched_at'),['gte.2026-11-30T16:00:00.000Z','lt.2026-12-05T16:00:00.000Z']);
   return overnightRaw;
  }
  assert.equal(table,'wm_shifts','approved leaves never become actual working minutes');
  assert.equal(q.get('status'),'eq.published');
  assert.equal(q.get('ends_at'),'gt.2026-12-02T16:00:00.000Z');
  assert.equal(q.get('starts_at'),'lt.2026-12-03T16:00:00.000Z');
  return [overnightPlan,plan('same-day-overlap','2026-12-03T23:30:00+08:00','2026-12-04T04:00:00+08:00')];
 }});
 await f.ctx.runAttendanceDetail();
 const d=f.ctx.wfCurrentAttendanceDetail();
 assert.equal(d.rows.length,1);assert.equal(d.rows[0].day,compareDay);
 assert.deepEqual([d.rows[0].plannedMinutes,d.rows[0].observedMinutes,d.rows[0].deltaMinutes,d.rows[0].comparisonStatus],[480,435,-45,'已配對可比較']);
 f.ctx.reportDownload();f.ctx.wfReportDetailExport('xlsx');
 assert.equal(f.names[0],'workforce-schedule-attendance-comparison-2026-12-03-2026-12-03.csv');
 assert.match(f.csv[0],/"2026-12-03","480","435","-45","已配對可比較"$/);
 assert.equal(f.names[1],'workforce-schedule-attendance-comparison-2026-12-03-2026-12-03.xlsx');
 const bytes=f.workbooks[0].find(p=>new TextDecoder().decode(p).includes('<sheetData>'));
 assert.match(new TextDecoder().decode(bytes),/<c r="G2" t="n"><v>-45<\/v><\/c>/);
});

test('planned-only, observed-only, and padded-edge open or invalid breaks never produce a false delta',()=>{
 const f=filteredReport({fields:{detailMode:'compare'},respond:()=>[]});
 const known=new Map([[staff.id,staff]]);
 const row=(events,shifts)=>f.ctx.wfCompareReportRows(events,shifts,compareDay,compareDay,known)[0];
 let r=row([], [overnightPlan]);assert.deepEqual([r.plannedMinutes,r.observedMinutes,r.deltaMinutes,r.comparisonStatus],[480,null,null,'無原始打卡']);
 r=row(overnightRaw,[]);assert.deepEqual([r.plannedMinutes,r.observedMinutes,r.deltaMinutes,r.comparisonStatus],[null,435,null,'無已發布排班']);
 r=row([raw('open','IN','2026-12-03T23:58:00+08:00')],[overnightPlan]);
 assert.deepEqual([r.plannedMinutes,r.observedMinutes,r.deltaMinutes,r.comparisonStatus],[480,null,null,'原始打卡不完整']);
 r=row([overnightRaw[0],overnightRaw[1],overnightRaw[3]],[overnightPlan]);
 assert.deepEqual([r.plannedMinutes,r.observedMinutes,r.deltaMinutes,r.comparisonStatus],[480,null,null,'原始打卡不完整']);
 r=row([raw('orphan','OUT','2026-12-03T09:00:00+08:00')],[]);
 assert.deepEqual([r.plannedMinutes,r.observedMinutes,r.deltaMinutes,r.comparisonStatus],[null,null,null,'原始打卡不完整']);
 r=row(overnightRaw.concat(raw('unfinished-earlier','IN','2026-12-03T09:00:00+08:00')),[overnightPlan]);
 assert.equal(r.observedMinutes,null,'a correctly paired interval must not hide an incomplete session on the same day');
});

test('reconciliation detects preceding-day plan conflicts and never displays the preceding day as current',()=>{
 const f=filteredReport({fields:{detailMode:'compare'},respond:()=>[]});
 const known=new Map([[staff.id,staff]]);
 const preceding=plan('previous','2026-12-02T22:00:00+08:00','2026-12-03T02:00:00+08:00');
 const conflicting=plan('new-day','2026-12-03T01:00:00+08:00','2026-12-03T03:00:00+08:00');
 assert.throws(()=>f.ctx.wfCompareReportRows([],[preceding,conflicting],compareDay,compareDay,known),/跨日.*重疊/);
 assert.equal(f.ctx.wfCompareReportRows([],[preceding],compareDay,compareDay,known).length,0);
 const lastYear=plan('year-edge','2026-12-31T23:00:00+08:00','2027-01-01T02:00:00+08:00');
 assert.equal(f.ctx.wfCompareReportRows([],[lastYear],'2026-12-31','2026-12-31',known)[0].plannedMinutes,180);
 assert.equal(f.ctx.wfCompareReportRows([],[lastYear],'2027-01-01','2027-01-01',known).length,0);
});

test('comparison rejects unauthorized, draft or repeated published shift data instead of a partial report',async()=>{
 for(const bad of [{...overnightPlan,status:'draft'},{...overnightPlan,member_id:'not-authorized'}]){
  const f=filteredReport({fields:{detailMode:'compare'},respond:table=>table==='wm_members'?[staff]:table==='wm_shifts'?[bad]:[]});
  await assert.rejects(f.ctx.runAttendanceDetail(),/班表不符合/);
  assert.equal(f.ctx.wfCurrentAttendanceDetail(),null);
 }
 const plannedOnly=filteredReport({fields:{detailMode:'compare'},respond:table=>table==='wm_members'?[staff]:table==='wm_shifts'?[overnightPlan]:[]});
 await plannedOnly.ctx.runAttendanceDetail();
 plannedOnly.ctx.wfReportDetailExport('xlsx');
 const xml=plannedOnly.workbooks[0].map(p=>new TextDecoder().decode(p)).find(p=>p.includes('<sheetData>'));
 assert.match(xml,/<c r="E2" t="n"><v>480<\/v><\/c><c r="F2"\/><c r="G2"\/>/);
 const repeat=filteredReport({fields:{detailMode:'compare'},respond:table=>table==='wm_members'?[staff]:table==='wm_shifts'?[overnightPlan,overnightPlan]:[]});
 await assert.rejects(repeat.ctx.runAttendanceDetail(),/資料異動/);
 assert.equal(repeat.ctx.wfCurrentAttendanceDetail(),null);
});

const weeklyId=n=>n.toString(16).padStart(8,'0')+'-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function weeklyFixture({employee=false,respond,onPunch,expectedMode='real'}={}){
 const who={...staff,id:weeklyId(1),employee_code:'=QA-001',role:employee?'employee':'manager',status:'active'};
 const other={...staff,id:weeklyId(2),employee_code:'QA-002',user_id:'different-fake',display_name:'Assigned QA employee'};
 const key='2026-10-01',app={mode:expectedMode,tenantId:reportTenant,user:{id:who.user_id},token:'test',date:key,tab:'reports',
  data:{members:[who,other],punches:Array.from({length:600},()=>({punched_at:'2026-12-01T08:00:00Z'}))}};
 const page={},calls=[],files=[],errors=[];
 const ctx=vm.createContext({URLSearchParams,app,wfAuthGeneration:0,role:()=>who.role,manager:()=>!employee,
  esc:String,branch:()=>({name:'QA branch'}),heading(){},stat:()=>'',panel:(t,s)=>s,table:(t,r)=>r.join('~'),tr:r=>r.join('|'),$:()=>page,person:()=>null,
  taiDay:t=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t)),
  taiStamp:String,dayAdd:(day,n)=>new Date(Date.parse(day)+n*864e5).toISOString().slice(0,10),
  query:async(table,raw)=>{
   const q=new URLSearchParams(raw);calls.push([table,q]);
   assert.equal(q.get('tenant_id'),'eq.'+reportTenant);
   if(table==='wm_members'){
    if(q.get('status'))return [who];
    if(q.get('id'))return [];
    if(employee)assert.equal(q.get('user_id'),'eq.'+who.user_id);
    return employee?[who]:[who,other];
   }
   assert.equal(table,'wm_punches');
   if(onPunch)await onPunch();
   return respond?respond(q,who,other):[];
  },
  banner:(...a)=>errors.push(a),render:()=>ctx.reports(),setTimeout:()=>{},
  Blob:class{constructor(parts){files.push(parts[0]);}},URL:{createObjectURL:()=>'',revokeObjectURL:()=>{}},
  document:{createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}}
 });
 vm.runInContext(between('let wfWorkspaceGeneration=0;','async function call(')+
  between('let wfWeeklyReport=null','function settings(){')+between('function csvSave(){','let wfPendingPunch')+
  between('async function wfReadTenantKeyset(','async function wfRunStaffingCoverage(')+
  between('app.attendanceDetail=null;\n','const beforeAttendanceReport=reports;'),ctx);
 return {app,ctx,page,calls,files,errors};
}
const weeklyPunch=(n,person,kind,iso)=>({id:weeklyId(n),tenant_id:reportTenant,member_id:person.id,kind,punched_at:iso});
test('weekly exact scoped history overrides 600 newer cached events and pairs an overnight break',async()=>{
 const w=weeklyFixture({respond:(q,who,other)=>{
  assert.equal(q.get('member_id'),'in.('+who.id+','+other.id+')');
  assert.deepEqual(q.getAll('punched_at'),['gte.2026-09-28T16:00:00.000Z','lt.2026-10-09T16:00:00.000Z']);
  if(q.has('id'))return [];
  return [weeklyPunch(10,who,'IN','2026-10-07T22:00:00+08:00'),
   weeklyPunch(11,who,'BREAK_START','2026-10-08T00:00:00+08:00'),
   weeklyPunch(12,who,'BREAK_END','2026-10-08T00:30:00+08:00'),
   weeklyPunch(13,who,'OUT','2026-10-08T06:00:00+08:00'),
   weeklyPunch(14,other,'IN','2026-10-02T10:00:00+08:00')];
 }});
 w.ctx.reports();assert.match(w.page.innerHTML,/尚未取得/);assert.throws(()=>w.ctx.csvSave(),/請先查詢/);
 await w.ctx.wfQueryWeeklyReport();
 assert.match(w.page.innerHTML,/QA Employee\|QA branch\|1\|7\.50 小時/);
 assert.match(w.page.innerHTML,/Assigned QA employee\|QA branch\|1\|—\|有/);
 w.ctx.csvSave();assert.match(w.files[0],/'=QA-001.*"7\.50"/);assert.match(w.files[0],/Assigned QA employee","QA branch","1","","有"/);
 assert.equal(w.calls.filter(([t,q])=>t==='wm_members'&&q.has('status')).length,2);
 w.app.date='2026-10-10';assert.throws(()=>w.ctx.csvSave(),/請先查詢/);
});
test('weekly employee may query only their own IDs and rejects an event outside response scope',async()=>{
 const w=weeklyFixture({employee:true,respond:(q,who)=>{assert.equal(q.get('member_id'),'in.('+who.id+')');return [];}});
 await w.ctx.wfQueryWeeklyReport();assert.doesNotMatch(w.page.innerHTML,/Assigned QA employee/);
 const invalid=weeklyFixture({employee:true,respond:(q,who,other)=>q.has('id')?[]:[weeklyPunch(10,other,'IN','2026-10-02T08:00:00Z')]});
 await assert.rejects(invalid.ctx.wfQueryWeeklyReport(),/超出員工範圍/);
 assert.throws(()=>invalid.ctx.csvSave(),/請先查詢/);
});
test('incomplete paging and an in-flight date change never export a partial week',async()=>{
 const capped=weeklyFixture({respond:(q,who)=>Array.from({length:251},(_,i)=>weeklyPunch(i+10,who,'IN','2026-10-02T08:00:00Z'))});
 await assert.rejects(capped.ctx.wfQueryWeeklyReport(),/分頁無法驗證/);
 assert.throws(()=>capped.ctx.csvSave(),/請先查詢/);
 let entered,finish;
 const started=new Promise(r=>{entered=r;}),gate=new Promise(r=>{finish=r;});
 const pending=weeklyFixture({onPunch:async()=>{entered();await gate;}});
 const request=pending.ctx.wfQueryWeeklyReport();await started;
 pending.app.date='2026-10-10';finish();
 await assert.rejects(request,/已變更/);
 assert.throws(()=>pending.ctx.csvSave(),/請先查詢/);
});

test('weekly CSV separates no events from a later valid same-day pair on an incomplete day and preserves other clean days',async()=>{
 const rs=(q,who)=>{
  if(q.has('id'))return [];
  return [
   weeklyPunch(10,who,'OUT','2026-10-01T07:30:00+08:00'),
   weeklyPunch(11,who,'IN','2026-10-01T08:00:00+08:00'),
   weeklyPunch(12,who,'OUT','2026-10-01T12:00:00+08:00')
  ];
 };
 const unknown=weeklyFixture({respond:rs});await unknown.ctx.wfQueryWeeklyReport();unknown.ctx.csvSave();
 const lines=unknown.files[0].split('\r\n');
 assert.match(lines[1],/,"3","","有"$/);
 assert.match(lines[2],/,"0","0\.00",""$/);
 const subtotal=weeklyFixture({respond:(q,who)=>{
  if(q.has('id'))return [];
  return [...rs(q,who),weeklyPunch(13,who,'IN','2026-10-02T08:00:00+08:00'),
   weeklyPunch(14,who,'OUT','2026-10-02T10:00:00+08:00')];
 }});
 await subtotal.ctx.wfQueryWeeklyReport();subtotal.ctx.csvSave();
 assert.match(subtotal.files[0].split('\r\n')[1],/,"5","2\.00","有"$/);
});

test('weekly successfully follows authorized keyset through exact continuation and refuses the real cap',async()=>{
 const fixtureOf=count=>weeklyFixture({employee:true,respond:(q,who)=>{
  assert.equal(q.get('member_id'),'in.('+who.id+')');
  const last=q.get('id'),start=last?parseInt(last.slice(3,11),16)+1:1;
  const size=Math.min(250,Math.max(0,count-start+1));
  return Array.from({length:size},(_,i)=>weeklyPunch(start+i,who,'IN','2026-10-02T08:00:00+08:00'));
 }});
 const completed=fixtureOf(251);await completed.ctx.wfQueryWeeklyReport();completed.ctx.csvSave();
 assert.equal(completed.calls.filter(([t])=>t==='wm_punches').length,3);
 assert.match(completed.files[0],/,"251","","有"$/);
 const tooMany=fixtureOf(5001);
 await assert.rejects(tooMany.ctx.wfQueryWeeklyReport(),/資料超過 5000 筆.*未產生七日工時/);
 assert.throws(()=>tooMany.ctx.csvSave(),/請先查詢/);
});
