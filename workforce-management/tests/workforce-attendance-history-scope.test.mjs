import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function between(start,end){
 const first=source.indexOf(start),last=source.indexOf(end,first+start.length);
 assert.ok(first>=0&&last>first);
 return source.slice(first,last);
}
function deferred(){
 let release,seen;
 const ready=new Promise(r=>{seen=r;});
 const wait=new Promise(r=>{release=r;});
 return {ready,wait,seen,release};
}
const firstDay='2026-11-11',secondDay='2026-11-12';
function fixture({pause,recordCount=1}={}){
 const tenant='fixture-a', member='fixture-employee';
 const app={mode:'real',token:'original-token',tenantId:tenant,user:{id:'fixture-user'},
  data:{members:[{id:member,user_id:'fixture-user',display_name:'Synthetic Name'}]}};
 const gate=deferred(), pages=[], downloads=[];
 const ctx=vm.createContext({
  app,wfAuthGeneration:0,wfWorkspaceGeneration:0,manager:()=>false,
  dayAdd:(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);},
  reportCell:String,kind:String,taiStamp:String,status:String,Blob,setTimeout:()=>{},
  URL:{createObjectURL:()=> 'fixture-url',revokeObjectURL:()=>{}},
  document:{createElement:()=>({click(){downloads.push(this.download);},remove(){}}),body:{appendChild(){}}},
  call:async()=>{
   if(pause==='authorize'){gate.seen();await gate.wait;}
   return {tenant_id:tenant,member_id:member,as_of:'2026-11-16T00:00:00Z',export_id:'fixture-export',
    punch_count:recordCount,correction_count:0,action_count:0,adjustment_count:0};
  },
  query:async(table,params)=>{
   const qp=new URLSearchParams(params),offset=Number(qp.get('offset')),limit=Number(qp.get('limit'));
   pages.push({tenant:qp.get('tenant_id'),table,offset,token:app.token});
   if(pause==='first-page'&&offset===0){gate.seen();await gate.wait;}
   return Array.from({length:limit},(_,n)=>({id:'punch-'+(n+offset),punched_at:'2026-11-11T02:00:00Z',kind:'IN'}));
  }
 });
 const start=source.indexOf('function wfWorkspaceScope(){');
 assert.ok(start>=0);
 vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2)+
  between('function wfHistoryRange(', "$('appContent').addEventListener('submit',async event=>{"),ctx);
 return {app,ctx,gate,pages,downloads,begin:()=>ctx.wfExportAttendanceHistory(firstDay,secondDay,member),
  switchTo:id=>{app.tenantId=id;ctx.wfWorkspaceGeneration++;}};
}

test('A → B → A while authorization is pending never reads or downloads the old export',async()=>{
 const f=fixture({pause:'authorize'});
 const pending=f.begin();
 await f.gate.ready;
 f.switchTo('fixture-b');f.switchTo('fixture-a');
 f.gate.release();
 await assert.rejects(pending,/已變更/);
 assert.deepEqual(f.pages,[]);
 assert.deepEqual(f.downloads,[]);
});

test('A → B → A during paging cancels before the second page and never downloads',async()=>{
 const f=fixture({pause:'first-page',recordCount:501});
 const pending=f.begin();
 await f.gate.ready;
 f.switchTo('fixture-b');f.switchTo('fixture-a');
 f.gate.release();
 await assert.rejects(pending,/已變更/);
 assert.deepEqual(f.pages.map(p=>p.offset),[0]);
 assert.deepEqual(f.downloads,[]);
});

test('same-account token rotation is not a workspace change and exports all records',async()=>{
 const f=fixture({pause:'first-page',recordCount:501});
 const pending=f.begin();
 await f.gate.ready;
 f.app.token='renewed-token';
 f.gate.release();
 const result=await pending;
 assert.equal(result.events,501);
 assert.deepEqual(f.pages.map(p=>[p.tenant,p.offset,p.token]),[
  ['eq.fixture-a',0,'original-token'],['eq.fixture-a',500,'renewed-token']
 ]);
 assert.deepEqual(f.downloads,['workforce-history-fixture--2026-11-11-2026-11-12.csv']);
});
