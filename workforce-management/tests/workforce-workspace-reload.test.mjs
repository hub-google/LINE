import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function between(start,end){
 const i=source.indexOf(start),j=source.indexOf(end,i+start.length);
 assert.ok(i>=0&&j>i,'Workforce reload source markers must exist');
 return source.slice(i,j);
}
const nextTurn=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){
 let resolve,reject;
 const promise=new Promise((res,rej)=>{resolve=res;reject=rej;});
 return {promise,resolve,reject};
}
function fixture({blockedMembers,blockedBalances,fromDemo}={}){
 const requestA=deferred(),app={
  mode:'real',token:'test-token',tenantId:'fixture-a',user:{id:'fixture-user'},
  tenants:[],data:{tenant:{id:'fixture-a'},members:[]},focusMember:'',busy:false
 };
 if(fromDemo)Object.assign(app,{mode:'demo',token:null,user:null,tenantId:'demo',data:null});
 const dom={tenantPicker:{},appContent:{},pageActions:{},connectionLabel:{}};
 const renders=[],rpc=[],reads=[];
 const membersFor=tenant=>[{id:'employee-'+tenant,tenant_id:tenant,user_id:'fixture-user',role:'employee'}];
 const ctx=vm.createContext({
  app,$:id=>dom[id],esc:String,today:()=>'2026-12-04',wfAuthGeneration:0,
  clearWorkforceQr:()=>{},closeModal:()=>{},banner:()=>{},
  render:()=>renders.push({selected:app.tenantId,data:app.data?.tenant?.id}),
  query:async(table,params)=>{
   const tenant=params.match(/tenant_id=eq\.([^&]+)/)?.[1];
   reads.push([table,tenant]);
   if(table==='wm_tenants')return [{id:'fixture-a'},{id:'fixture-b'}];
   if(table==='wm_members'){
    if(tenant==='fixture-a'&&blockedMembers&&!requestA.used){
     requestA.used=true;
     await requestA.promise;
    }
    return membersFor(tenant);
   }
   return [];
  },
  demo:async()=>{
   requestA.used=true;
   await requestA.promise;
   return {tenant:{id:'demo'},members:[]};
  },
  call:async(path,method,args)=>{
   rpc.push([path,args.p_tenant,args.p_member]);
   if(path.endsWith('wm_leave_balances')&&args.p_tenant==='fixture-a'&&blockedBalances){
    await requestA.promise;
   }
   return [];
  }
 });
 vm.runInContext(
  between('let wfWorkspaceGeneration=0;','async function call(')+
  between('function role()','function banner(')+
  between('async function reload(','async function action(')+
  between('function wfSelectMember(', 'function requestShortcutButtons(')+
  between("$('tenantPicker').onchange=","$('appContent').addEventListener('change'"),ctx);
 return {app,ctx,dom,renders,rpc,reads,requestA,change:tenant=>dom.tenantPicker.onchange({target:{value:tenant}})};
}

test('switching while tenant rows are pending never issues another tenant RPC for the old member',async()=>{
 const f=fixture({blockedMembers:true});
 const pending=f.ctx.reload(true);
 await nextTurn();
 assert.ok(f.requestA.used);
 await f.change('fixture-b');
 f.requestA.resolve();
 await pending;
 assert.ok(f.rpc.some(([path,tenant,member])=>path.endsWith('wm_leave_balances')&&tenant==='fixture-b'&&member==='employee-fixture-b'));
 assert.ok(!f.rpc.some(([,tenant,member])=>tenant==='fixture-b'&&member==='employee-fixture-a'));
 assert.deepEqual(f.renders,[{selected:'fixture-b',data:'fixture-b'}]);
});

test('switching while follow-up balances are pending never mutates cleared or replacement data',async()=>{
 const f=fixture({blockedBalances:true});
 const pending=f.ctx.reload(true);
 await nextTurn();
 assert.ok(f.rpc.some(([path,tenant])=>path.endsWith('wm_leave_balances')&&tenant==='fixture-a'));
 await f.change('fixture-b');
 assert.equal(f.app.data,null);
 f.requestA.resolve();
 await pending;
 assert.equal(f.app.data.tenant.id,'fixture-b');
 assert.doesNotMatch(f.dom.appContent.innerHTML,/Cannot (?:read|set) properties/);
 assert.deepEqual(f.renders,[{selected:'fixture-b',data:'fixture-b'}]);
});

test('late stale errors do not replace the new workspace loading screen',async()=>{
 const f=fixture({blockedMembers:true});
 const pending=f.ctx.reload(true);
 await nextTurn();
 await f.change('fixture-b');
 f.requestA.reject(new Error('fixture-a private workspace error'));
 await pending;
 assert.doesNotMatch(f.dom.appContent.innerHTML,/private workspace error/);
 assert.deepEqual(f.renders,[{selected:'fixture-b',data:'fixture-b'}]);
});

test('a token rotation for the same signed-in identity does not reload all employee datasets',async()=>{
 const f=fixture({blockedMembers:true});
 const pending=f.ctx.reload(true);
 await nextTurn();
 f.app.token='rotated-token-same-user';
 f.requestA.resolve();
 await pending;
 assert.equal(f.reads.filter(([table])=>table==='wm_members').length,1);
 assert.deepEqual(f.renders,[{selected:'fixture-a',data:'fixture-a'}]);
});

test('real login discards an unfinished public demo load and selects the authenticated workspace',async()=>{
 const f=fixture({fromDemo:true});
 const demo=f.ctx.reload(true);
 await nextTurn();
 assert.ok(f.requestA.used);
 f.ctx.wfAuthGeneration++;
 Object.assign(f.app,{mode:'real',token:'real-token',user:{id:'fixture-user'},tenantId:''});
 await f.ctx.reload(true);
 f.requestA.resolve();
 await demo;
 assert.deepEqual(f.renders,[{selected:'fixture-a',data:'fixture-a'}]);
});

test('leaving and returning before an in-flight response arrives still loads a fresh snapshot',async()=>{
 const f=fixture({blockedMembers:true});
 const pending=f.ctx.reload(true);
 await nextTurn();
 await f.change('fixture-b');
 await f.change('fixture-a');
 f.requestA.resolve();
 await pending;
 assert.equal(f.reads.filter(([table])=>table==='wm_members').length,2);
 assert.equal(f.rpc.filter(([path])=>path.endsWith('wm_leave_balances')).length,1);
 assert.deepEqual(f.renders,[{selected:'fixture-a',data:'fixture-a'}]);
});
