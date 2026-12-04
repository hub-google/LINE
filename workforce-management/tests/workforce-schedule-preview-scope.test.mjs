import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function excerpt(first,last){
 const a=source.indexOf(first),b=source.indexOf(last,a+first.length);
 assert.ok(a>=0&&b>a);
 return source.slice(a,b);
}
function appData(tenant){
 const id='branch-'+tenant;
 return {members:[{id:'employee-'+tenant,branch_id:id,status:'active',employee_code:tenant}],
  requirements:[{branch_id:id,weekday:1,starts_local:'09:00:00',ends_local:'11:00:00',needed:1}]};
}
function fixture(){
 const app={mode:'real',tenantId:'A',user:{id:'test-user'},date:'2026-12-04',data:appData('A')};
 const heading={content:''},writes=[],banners=[];
 let click;
 const env=vm.createContext({
  app,wfAuthGeneration:0,wfWorkspaceGeneration:0,
  document:{addEventListener:(type,handler)=>{if(type==='click')click=handler;}},
  dayAdd:(date,n)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);},
  taiDay:value=>value.slice(0,10),manager:()=>true,schedule:()=>{heading.content='';},render:()=>env.schedule(),
  personLabel:id=>id,branch:id=>({name:id}),esc:String,taiStamp:String,
  panel:(title,html)=>title+html,table:(titles,rows)=>rows.join(''),tr:parts=>parts.join('|'),
  $:()=>({insertAdjacentHTML:(position,html)=>{heading.content+=html;}}),
  confirm:()=>true,banner:(...entry)=>banners.push(entry),
  action:async(name,{assignments})=>{
   writes.push([name,app.tenantId,assignments[0].member_id]);
   return {draft_count:assignments.length};
  }
 });
 const start=source.indexOf('function wfWorkspaceScope(){');
 assert.ok(start>=0);
 vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2)+
  excerpt('app.autoSuggestions=null;\nfunction proposeWorkforceWeek(', "$('overlay').addEventListener('click',async e=>{"),env);
 return {env,app,heading,writes,banners,
  click:extra=>click({target:{closest:()=>({dataset:{extra}})}}),
  switchTo:tenant=>{app.tenantId=tenant;app.data=appData(tenant);env.wfWorkspaceGeneration++;env.schedule();}};
}

test('A suggestions are not displayed or submitted after switching to B',async()=>{
 const f=fixture();
 await f.click('autoPreview');
 assert.match(f.heading.content,/employee-A/);
 f.switchTo('B');
 assert.doesNotMatch(f.heading.content,/employee-A|data-extra="autoCommit"/);
 await f.click('autoCommit');
 assert.deepEqual(f.writes,[]);
});

test('an updated same-company snapshot invalidates existing schedule suggestions',async()=>{
 const f=fixture();
 await f.click('autoPreview');
 f.app.data=appData('A');
 f.env.schedule();
 assert.doesNotMatch(f.heading.content,/data-extra="autoCommit"/);
 await f.click('autoCommit');
 assert.deepEqual(f.writes,[]);
});

test('a fresh preview still produces exactly one draft write under its own company',async()=>{
 const f=fixture();
 f.switchTo('B');
 await f.click('autoPreview');
 assert.match(f.heading.content,/employee-B/);
 await f.click('autoCommit');
 assert.deepEqual(f.writes,[['auto_draft','B','employee-B']]);
});
