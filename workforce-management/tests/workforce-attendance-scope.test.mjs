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
  app,$:id=>dom[id],wfAuthGeneration:0,manager:()=>true,person:()=>null,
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
