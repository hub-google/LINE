import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function openGate(){
 let release,arrive;
 const ready=new Promise(r=>{arrive=r;}),wait=new Promise(r=>{release=r;});
 return {ready,wait,arrive,release};
}
function specimen({pause,denied=false}={}){
 const gate=openGate(),bytes=new Blob(['synthetic test attachment']),app={
  mode:'real',token:'credential-A',tenantId:'A',user:{id:'fixture-user'},
  data:{requestDocs:[{id:'fixture-doc',tenant_id:'A',storage_path:'A/fixture-request/fixture.pdf',filename:'fixture.pdf'}]}
 };
 const requests=[],downloads=[],objectUrls=[];
 let readCount=0;
 const ctx=vm.createContext({
  app,wfAuthGeneration:0,wfWorkspaceGeneration:0,API:'https://fixture.invalid',KEY:'fixture-public-key',
  fetch:async(url,details)=>{
   requests.push([url,details.headers.Authorization]);
   if(pause==='response'){gate.arrive();await gate.wait;}
   return {ok:!denied,status:denied?403:200,blob:async()=>{
    readCount++;
    if(pause==='body'){gate.arrive();await gate.wait;}
    return bytes;
   }};
  },
  URL:{createObjectURL:blob=>{objectUrls.push(blob);return 'blob:fixture';},revokeObjectURL(){}},
  document:{createElement:()=>({click(){downloads.push(this.download);},remove(){}}),body:{appendChild(){}}},
  setTimeout:()=>{}
 });
 const workspace=source.indexOf('function wfWorkspaceScope(){');
 const start=source.indexOf('async function downloadEvidence(id){');
 const end=source.indexOf("document.addEventListener('click'",start);
 assert.ok(workspace>=0&&start>0&&end>start);
 vm.runInContext(source.slice(workspace,source.indexOf('\n}',workspace)+2)+source.slice(start,end),ctx);
 return {ctx,app,gate,requests,downloads,objectUrls,readCount:()=>readCount,
  open:()=>ctx.downloadEvidence('fixture-doc'),switchTo:id=>{app.tenantId=id;ctx.wfWorkspaceGeneration++;},
  logout:()=>{app.user=null;app.token=null;ctx.wfAuthGeneration++;}
 };
}

test('switching company before the private response arrives cancels before reading the file',async()=>{
 const f=specimen({pause:'response'}),result=f.open();
 await f.gate.ready;
 f.switchTo('B');f.gate.release();
 await assert.rejects(result,/企業或登入身分已變更/);
 assert.equal(f.readCount(),0);
 assert.deepEqual(f.downloads,[]);
});

test('logout during body read does not create an object URL or trigger a download',async()=>{
 const f=specimen({pause:'body'}),result=f.open();
 await f.gate.ready;
 f.logout();f.gate.release();
 await assert.rejects(result,/企業或登入身分已變更/);
 assert.deepEqual(f.objectUrls,[]);
 assert.deepEqual(f.downloads,[]);
});

test('A → B → A still invalidates an old download',async()=>{
 const f=specimen({pause:'body'}),result=f.open();
 await f.gate.ready;
 f.switchTo('B');f.switchTo('A');f.gate.release();
 await assert.rejects(result,/企業或登入身分已變更/);
 assert.deepEqual(f.downloads,[]);
});

test('a same-user token rotation preserves the authorized download and exact file bytes',async()=>{
 const f=specimen({pause:'body'}),result=f.open();
 await f.gate.ready;
 f.app.token='rotated-same-identity';f.gate.release();
 await result;
 assert.deepEqual(f.requests,[
  ['https://fixture.invalid/storage/v1/object/authenticated/wm-private-evidence/A/fixture-request/fixture.pdf','Bearer credential-A']
 ]);
 assert.deepEqual(f.downloads,['fixture.pdf']);
 assert.equal(await f.objectUrls[0].text(),'synthetic test attachment');
});

test('a backend 403 is still shown as permission denial and cannot cause a download',async()=>{
 const f=specimen({denied:true});
 await assert.rejects(f.open(),/沒有檔案權限.*403/);
 assert.deepEqual(f.objectUrls,[]);
 assert.deepEqual(f.downloads,[]);
});
