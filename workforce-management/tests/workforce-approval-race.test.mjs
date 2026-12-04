import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function fixture({type='correction',reply='approved',failure,foreign=false,demoMode=false}={}){
 const app={mode:demoMode?'demo':'real',token:'fixture',user:{id:'fixture-actor'},
  tenantId:'A',busy:false,data:{requests:[{id:'request',status:'pending',kind:type,member_id:'employee'}]}};
 const requests=[],notes=[],dialogs=[],refreshes=[];
 let closed=0;
 const ctx=vm.createContext({
  app,wfWorkspaceGeneration:0,wfAuthGeneration:0,manager:()=>true,
  confirm:()=>true,esc:String,personLabel:String,kind:String,modalForm:(name,fields,submit)=>({name,fields,submit}),
  openModal:(title,contents)=>dialogs.push({title,contents}),
  closeModal:()=>{closed++;},
  call:async(url,method,body)=>{
   requests.push({url,method,body});
   if(foreign){app.tenantId='B';app.reloadQueued=true;ctx.wfWorkspaceGeneration++;}
   if(failure)throw failure;
   return {status:reply};
  },
  demo:async(kind,body)=>{requests.push({url:'demo:'+kind,body});return {status:reply};},
  reload:async()=>{refreshes.push(app.tenantId);app.data.requests[0].status=reply;},
  banner:message=>notes.push(message)
 });
 const a=source.indexOf('function wfWorkspaceScope(){');
 const b=source.indexOf('function wfPendingRequestReview(');
 const c=source.indexOf("document.querySelector('#nav')",b);
 assert.ok(a>=0&&b>0&&c>b);
 vm.runInContext(source.slice(a,source.indexOf('\n}',a)+2)+source.slice(b,c),ctx);
 return {ctx,app,requests,notes,dialogs,refreshes,closed:()=>closed};
}

test('correction rejection prompts for and sends its actual reason',async()=>{
 const f=fixture({reply:'rejected'});
 await f.ctx.approve('request',false);
 assert.equal(f.dialogs[0].contents.name,'request_rejection');
 assert.ok(f.dialogs[0].contents.fields.some(x=>x.name==='note'&&x.html.includes('<textarea')));
 assert.deepEqual(f.requests,[]);
 await assert.rejects(f.ctx.wfReviewRequest('request',false,'   '),/請輸入駁回原因/);
 await assert.rejects(f.ctx.wfReviewRequest('request',false,'x'.repeat(501)),/最多 500 字/);
 await f.ctx.wfReviewRequest('request',false,'  確認時段與原證據不符  ',{isConnected:true});
 assert.equal(f.requests[0].url,'/rest/v1/rpc/wm_decide_request');
 assert.equal(f.requests[0].body.p_note,'確認時段與原證據不符');
 assert.deepEqual(f.refreshes,['A']);
 assert.equal(f.closed(),1);
 assert.deepEqual(f.notes,['這筆申請已駁回']);
});

test('another session winning causes one refresh, no write retry and no false receipt',async()=>{
 const f=fixture({failure:Object.assign(Error('已處理，不能重複審核'),{httpStatus:400})});
 await assert.rejects(f.ctx.wfReviewRequest('request',false,'測試理由',{isConnected:true}),/已處理/);
 assert.deepEqual(f.refreshes,['A']);
 assert.equal(f.requests.length,1);
 assert.deepEqual(f.notes,[]);
 assert.equal(f.closed(),1);
 await assert.rejects(f.ctx.approve('request',true),/已處理/);
 assert.equal(f.requests.length,1);
});

test('partial leave stays pending, and a competing 403 reloads without claiming approval',async()=>{
 const f=fixture({type:'leave',reply:'pending'});
 await f.ctx.approve('request',true);
 assert.equal(f.requests[0].url,'/rest/v1/rpc/wm_review_request_step');
 assert.equal(f.app.data.requests[0].status,'pending');
 assert.match(f.notes[0],/待下一位主管/);
 const denied=fixture({type:'leave',failure:Object.assign(Error('沒有審核權限或申請已處理'),{httpStatus:403})});
 await assert.rejects(denied.ctx.approve('request',true),/沒有審核權限/);
 assert.deepEqual(denied.refreshes,['A']);
 assert.equal(denied.requests.length,1);
 assert.deepEqual(denied.notes,[]);
});

test('offline failure does not retry or close the editable rejection draft',async()=>{
 const f=fixture({failure:Error('offline')});
 await assert.rejects(f.ctx.wfReviewRequest('request',false,'測試理由',{isConnected:true}),/offline/);
 assert.equal(f.requests.length,1);
 assert.deepEqual(f.refreshes,[]);
 assert.equal(f.closed(),0);
 assert.equal(f.app.busy,false);
});

test('an old response does not close the next workspace dialog or show success there',async()=>{
 const f=fixture({foreign:true});
 await f.ctx.wfReviewRequest('request',false,'測試理由',{isConnected:true});
 assert.equal(f.requests.length,1);
 assert.deepEqual(f.refreshes,['B']);
 assert.equal(f.closed(),0);
 assert.deepEqual(f.notes,[]);
});

test('public DEMO uses its original RPC action and the explicit rejection reason',async()=>{
 const f=fixture({demoMode:true,reply:'rejected'});
 await f.ctx.wfReviewRequest('request',false,'純測試理由',{isConnected:true});
 assert.equal(f.requests[0].url,'demo:decide');
 assert.equal(f.requests[0].body.note,'純測試理由');
});
