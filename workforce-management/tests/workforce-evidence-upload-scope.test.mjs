import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function fixture({rejectMetadata=false}={}){
 let arrive,release;
 const started=new Promise(r=>{arrive=r;}),wait=new Promise(r=>{release=r;});
 const app={mode:'real',token:'fixture-token-A',tenantId:'A',user:{id:'fictional-actor'},busy:false,
  data:{requests:[{id:'req-A',status:'pending'}],requestDocs:[]}};
 const storage=[],metadata=[],banners=[],reloads=[],modals=[];
 const file={name:'synthetic.pdf',type:'application/pdf',size:11};
 const dom={evidenceFile:{files:[file]},evidenceRequestId:{value:'req-A'}};
 const ctx=vm.createContext({
  app,wfAuthGeneration:0,wfWorkspaceGeneration:0,
  $:id=>dom[id],API:'https://fixture.invalid',KEY:'public-fixture-key',
  crypto:{randomUUID:()=> 'fixed-fixture-object'},fetch:async(url,options)=>{
   storage.push([url,options.method,options.headers.Authorization,options.body]);
   arrive();await wait;
   return {ok:true,status:200};
  },
  call:async(path,method,body,token)=>{
   metadata.push({path,method,body,token});
   if(rejectMetadata||body.tenant_id!==body.storage_path.split('/')[0])throw Error('fixture rejected attachment metadata');
  },
  closeModal:()=>modals.push(app.tenantId),reload:async()=>reloads.push(app.tenantId),
  banner:message=>banners.push(message)
 });
 const a=source.indexOf('function wfWorkspaceScope(){');
 const start=source.indexOf('async function uploadEvidence(){'),end=source.indexOf('async function downloadEvidence(',start);
 assert.ok(a>=0&&start>0&&end>start);
 vm.runInContext(source.slice(a,source.indexOf('\n}',a)+2)+source.slice(start,end),ctx);
 return {ctx,app,file,started,release,storage,metadata,banners,reloads,modals,
  start:()=>ctx.uploadEvidence(),
  select:id=>{app.tenantId=id;ctx.wfWorkspaceGeneration++;app.reloadQueued=true;dom.evidenceFile=null;},
  logout:()=>{app.user=null;app.token=null;ctx.wfAuthGeneration++;app.reloadQueued=true;},
  reconnectSameUser:()=>{app.token='new-session';ctx.wfAuthGeneration++;app.reloadQueued=true;}
 };
}

test('an already started A upload never inserts mixed B metadata and resumes queued B refresh',async()=>{
 const f=fixture(),done=f.start();
 await f.started;f.select('B');f.release();
 await done;
 assert.equal(f.storage.length,1);
 assert.match(f.storage[0][0],/wm-private-evidence\/A\/req-A\//);
 assert.equal(f.metadata.length,1);
 assert.equal(f.metadata[0].body.tenant_id,'A');
 assert.equal(f.metadata[0].body.request_id,'req-A');
 assert.equal(f.metadata[0].body.uploaded_by,'fictional-actor');
 assert.equal(f.metadata[0].body.storage_path,'A/req-A/fixed-fixture-object.pdf');
 assert.deepEqual(f.reloads,['B']);
 assert.deepEqual(f.modals,[]);
 assert.deepEqual(f.banners,[]);
});

test('logout before the storage receipt never starts a metadata write',async()=>{
 const f=fixture(),done=f.start();
 await f.started;f.logout();f.release();
 await assert.rejects(done,/登入身分已變更/);
 assert.deepEqual(f.metadata,[]);
 assert.equal(f.storage.length,1,'no cleanup or second storage request');
 assert.deepEqual(f.reloads,['A']);
 assert.equal(f.app.busy,false);
});

test('new session with same actor cannot continue previously authorized upload',async()=>{
 const f=fixture(),done=f.start();
 await f.started;f.reconnectSameUser();f.release();
 await assert.rejects(done,/登入身分已變更/);
 assert.deepEqual(f.metadata,[]);
});

test('same-session token rotation preserves A metadata and success receipt',async()=>{
 const f=fixture(),done=f.start();
 await f.started;f.app.token='rotated-same-session';f.release();
 await done;
 assert.equal(f.storage[0][2],'Bearer fixture-token-A');
 assert.equal(f.storage[0][3],f.file);
 assert.equal(f.metadata[0].token,'rotated-same-session');
 assert.equal(f.metadata[0].body.tenant_id,'A');
 assert.deepEqual(f.modals,['A']);
 assert.deepEqual(f.reloads,['A']);
 assert.match(f.banners[0],/已儲存私人附件並綁定申請單/);
});

test('an unsuccessful metadata insert neither claims that the attachment is linked nor retries or deletes it',async()=>{
 const f=fixture({rejectMetadata:true}),done=f.start();
 await f.started;f.release();
 await assert.rejects(done,/fixture rejected/);
 assert.deepEqual(f.banners,[]);
 assert.deepEqual(f.modals,[]);
 assert.equal(f.metadata.length,1);
 assert.deepEqual(f.storage.map(x=>x[1]),['POST']);
});
