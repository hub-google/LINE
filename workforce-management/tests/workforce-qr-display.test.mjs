import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const now=Date.parse('2026-12-04T02:00:00.000Z');
const token='ab'.repeat(24),expires_at=new Date(now+90000).toISOString();
function fixture(){
 const a=source.indexOf('app.issuedQr=null;'),b=source.indexOf('async function clockWorkforceQr',a);
 assert.ok(a>=0&&b>a);
 const app={mode:'real',token:'fixture-token',tenantId:'tenant-a',tab:'qr',
  data:{qrSettings:[],branches:[{id:'branch-a',name:'門市甲'}]}};
 const dom={appContent:{},wmQrBranch:{value:'branch-a'},wmQrIssued:{textContent:''}};
 const notices=[],timers=new Map(),queries=[];
 let clock=now,scope='workspace-a',timerId=0;
 class FixtureDate extends Date {static now(){return clock}}
 const context=vm.createContext({app,Date:FixtureDate,location:{href:'https://example.invalid/mini/'},URL,render:()=>{},
  $:id=>dom[id],manager:()=>app.mode==='real',role:()=> 'owner',wfWorkspaceScope:()=>scope,
  heading:()=>{},panel:(title,body)=>title+body,taiStamp:s=>s,esc:String,
  options:()=>'',kind:String,tr:()=>'',table:()=>'',banner:s=>notices.push(s),
  setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id},
  clearTimeout:id=>timers.delete(id),
  call:(path,method,args)=>new Promise(resolve=>queries.push({path,method,args,resolve}))
 });
 vm.runInContext(source.slice(a,b),context);
 return {app,dom,context,notices,timers,queries,
  switchWorkspace(){app.tenantId='tenant-b';scope='workspace-b';},
  advance(ms){clock+=ms;},
  response(index=0){queries[index].resolve({token,expires_at});}};
}

test('QR output is identified by its authorized branch and removed at expiry',async()=>{
 const f=fixture(),task=f.context.issueWorkforceQr();f.response();await task;
 assert.match(f.dom.appContent.innerHTML,/門市甲/);
 assert.match(f.dom.appContent.innerHTML,/測試 QR 連結/);
 assert.equal(f.queries[0].args.p_branch,'branch-a');
 assert.equal(f.timers.size,1);
 const timer=[...f.timers.values()][0];assert.equal(timer.ms,90000);
 f.advance(90000);timer.fn();
 assert.equal(f.app.issuedQr,null);
 assert.match(f.dom.wmQrIssued.textContent,/已逾時/);
 f.context.qrPage();assert.doesNotMatch(f.dom.appContent.innerHTML,/測試 QR 連結/);
});
test('switching workspace cannot display the prior enterprise QR',async()=>{
 const f=fixture(),task=f.context.issueWorkforceQr();f.response();await task;
 f.switchWorkspace();f.context.qrPage();
 assert.doesNotMatch(f.dom.appContent.innerHTML,/測試 QR 連結/);
});
test('late issuance after enterprise switch or navigation does not replace the current UI',async()=>{
 for(const change of [f=>f.switchWorkspace(),f=>{f.app.tab='reports';}]){
  const f=fixture(),task=f.context.issueWorkforceQr();
  change(f);f.dom.appContent.innerHTML='Current view';f.response();await task;
  assert.equal(f.app.issuedQr,null);
  assert.equal(f.dom.appContent.innerHTML,'Current view');
  assert.equal(f.notices.length,0);
 }
});
test('an earlier QR expiring does not cancel a fresh issue already in flight',async()=>{
 const f=fixture(),first=f.context.issueWorkforceQr();f.response();await first;
 const second=f.context.issueWorkforceQr();
 const expiry=[...f.timers.values()][0];f.advance(90000);expiry.fn();
 f.queries[1].resolve({token,expires_at:new Date(now+180000).toISOString()});
 await second;
 assert.equal(f.app.issuedQr.expires_at,new Date(now+180000).toISOString());
});
test('anonymous demo cannot request a real QR',async()=>{
 const f=fixture();f.app.mode='demo';f.app.token=null;
 await assert.rejects(f.context.issueWorkforceQr(),/需登入/);assert.equal(f.queries.length,0);
});
