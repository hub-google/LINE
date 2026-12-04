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
function fixture(){
 const csv='employee_code,name,branch\nTEST01,Synthetic Person,Main Branch';
 let resolve,announce;
 const gate=new Promise(r=>{resolve=r;}),started=new Promise(r=>{announce=r;});
 const input={files:[{size:csv.length,text(){announce();return gate;}}]};
 let activeInput=input;
 const app={mode:'real',tenantId:'A',user:{id:'fixture-user'},
  data:{tenant:{name:'Fixture Company A'},branches:[{id:'branch-A',name:'Main Branch'}]}};
 const confirms=[],writes=[],toasts=[];
 const env=vm.createContext({
  app,wfAuthGeneration:0,wfWorkspaceGeneration:0,
  $:id=>id==='csvFile'?activeInput:undefined,
  confirm:message=>{confirms.push(message);return true;},
  banner:message=>toasts.push(message),esc:String,
  action:async(name,{rows})=>{
   writes.push([name,app.tenantId,rows[0].branch_id]);
   return {created:1,skipped_existing:0};
  }
 });
 const workspace=source.indexOf('function wfWorkspaceScope(){');
 assert.ok(workspace>=0);
 vm.runInContext(source.slice(workspace,source.indexOf('\n}',workspace)+2)+
  between('function csvRows(','function downloadCsv(')+between('async function runCsvImport(','app.autoSuggestions=null;\nfunction proposeWorkforceWeek('),env);
 return {env,app,confirms,writes,toasts,input,started,finish:()=>resolve(csv),close:()=>{activeInput=null;},
  newInput:()=>{activeInput={files:[{...input.files[0]}]};},
  switchTo:id=>{
   env.wfWorkspaceGeneration++;
   app.tenantId=id;app.data={tenant:{name:'Fixture Company '+id},branches:[{id:'branch-'+id,name:'Main Branch'}]};
   activeInput=null;
  }
 };
}

test('a file started in A cannot be mapped to a same-named branch and submitted in B',async()=>{
 const f=fixture(),pending=f.env.runCsvImport();
 await f.started;
 f.switchTo('B');
 f.finish();
 await assert.rejects(pending,/已變更/);
 assert.deepEqual(f.confirms,[]);
 assert.deepEqual(f.writes,[]);
});

test('closing or replacing the import dialog while its file is being read cancels submission',async()=>{
 const f=fixture(),pending=f.env.runCsvImport();
 await f.started;
 f.close();f.newInput();f.finish();
 await assert.rejects(pending,/已取消/);
 assert.deepEqual(f.confirms,[]);
 assert.deepEqual(f.writes,[]);
});

test('changing the selected file before read completes cancels the previous one',async()=>{
 const f=fixture(),pending=f.env.runCsvImport();
 await f.started;
 f.input.files=[{size:12,text:async()=> 'new file'}];
 f.finish();
 await assert.rejects(pending,/已取消/);
 assert.deepEqual(f.confirms,[]);
 assert.deepEqual(f.writes,[]);
});

test('same workspace still names the destination and imports the selected rows once',async()=>{
 const f=fixture(),pending=f.env.runCsvImport();
 await f.started;
 f.finish();
 await pending;
 assert.equal(f.confirms.length,1);
 assert.match(f.confirms[0],/Fixture Company A/);
 assert.deepEqual(f.writes,[['employee_import','A','branch-A']]);
 assert.match(f.toasts[0],/已新增 1 人/);
});
