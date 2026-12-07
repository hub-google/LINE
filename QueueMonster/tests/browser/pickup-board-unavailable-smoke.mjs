import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';

const root=fileURLToPath(new URL('../../saas/',import.meta.url)),origin='https://pickup-board-fixture.invalid';
const cdn='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
const raw=await readFile(path.join(root,'pickup-board.html'),'utf8');
const html=raw.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>tag.includes('assets/pickup-board/main.js')?tag:'');
const failures=[];
try{
 for(const [width,height] of [[390,844],[1366,768]])for(const scenario of ['closed','interrupted','browser-offline','late-old-snapshot']){
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  try{
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(2500);
   await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.href===cdn)return r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`
      const scenario=new URLSearchParams(location.search).get('fixture');
      const qa=window.qa={phase:scenario==='late-old-snapshot'?'held':'first',calls:0,removed:0,replies:0};
      const image=number=>({data:{store:{name:'QA 虛構取餐門市',accent:'#112233'},
        ready:[{number:'P'+number,pickup_time:'15:00',customer_name:'虛構姓名測試'}],
        preparing:[{number:'P020',pickup_time:'15:30'}],pending_count:2}});
      export const createClient=()=>({
       rpc:async (name,args)=>{
        if(name!=='so_pickup_public_board'||args.p_slug!=='fixture-shop')throw Error('unexpected public fixture RPC '+name);
        qa.calls++;
        if(qa.phase==='closed'||(qa.phase==='held'&&qa.calls>1))return {error:{code:'22023',message:'找不到門市'}};
        if(qa.phase==='offline')return {error:{code:'PGRST001',message:'PRIVATE_INTERNAL_PROVIDER_MARKER'}};
        if(qa.phase==='held'){
         const result=await new Promise(resolve=>qa.releaseOld=()=>resolve(image('019')));
         qa.replies++;return result;
        }
        return image(qa.phase==='recovered'?'021':'019');
       },
       channel:()=>{
        const channel={on:(_kind,_filter,handler)=>{qa.invalidate=()=>handler({payload:{kind:'pickup'}});return channel;},
         subscribe:status=>{qa.connect=()=>status('SUBSCRIBED');return channel;}};
        return channel;
       },
       removeChannel:async()=>{qa.removed++;}
      });
    `});
    if(u.origin!==origin)return r.abort();
    if(u.pathname==='/pickup-board.html')return r.fulfill({contentType:'text/html',body:html});
    const file=path.resolve(root,'.'+u.pathname);
    if(!file.startsWith(root))return r.abort();
    const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
    try{return await r.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:await readFile(file)})}catch{return r.abort()}
   });
   await page.clock.install({time:new Date('2026-12-07T04:00:00Z')});
   await page.goto(origin+'/pickup-board.html?merchant=fixture-shop&fixture='+scenario);
   const old=page.getByText('P019',{exact:true}),health=page.locator('#health');
   const waitHealth=text=>page.waitForFunction(t=>document.getElementById('health').textContent.includes(t),text);
   await page.waitForFunction(()=>!!window.qa?.invalidate);
   if(scenario==='late-old-snapshot'){
    await page.waitForFunction(()=>!!window.qa.releaseOld);
    await page.evaluate(()=>{window.qa.phase='closed';window.qa.invalidate()});
    await page.clock.runFor(2000);
    await waitHealth('未開放取餐看板');
    await page.evaluate(()=>window.qa.releaseOld());
    await page.waitForFunction(()=>window.qa.replies===1);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await old.count(),0,'old in-flight data must not repopulate a closed board');
   }else{
    await old.waitFor();
    assert.equal(await page.getByText('虛構姓名測試',{exact:true}).count(),0);
    const next=scenario==='closed'?'closed':'offline';
    if(scenario==='browser-offline')await ctx.setOffline(true);
    else{
     await page.evaluate(phase=>{window.qa.phase=phase;window.qa.invalidate()},next);
     await page.clock.runFor(2000);
    }
    if(scenario==='closed'){
     assert.equal(await old.count(),0,'inactive store still publicly displays old ready orders');
     assert.equal(await page.locator('#preparing .num').count(),0,'inactive store still displays preparing numbers');
     assert.equal(await page.locator('#pending').innerText(),'');
     await waitHealth('未開放取餐看板');
     const n=await page.evaluate(()=>window.qa.calls);
     await page.clock.runFor(16000);
     assert.equal(await page.evaluate(()=>window.qa.calls),n,'confirmed unavailable store must stop automatic requests');
     assert.ok(await page.evaluate(()=>window.qa.removed>=1),'existing channel should stop');
    }else{
     assert.equal(await old.isVisible(),true,'last good number should be available during a temporary error');
     await waitHealth('上次成功同步');
     assert.doesNotMatch(await health.innerText(),/PRIVATE_INTERNAL_PROVIDER_MARKER/);
     if(scenario==='browser-offline'){
      await page.evaluate(()=>{window.qa.phase='recovered'});
      const n=await page.evaluate(()=>window.qa.calls);
      await page.clock.runFor(6000);
      assert.equal(await page.evaluate(()=>window.qa.calls),n);
      await ctx.setOffline(false);
     }else{
      await page.evaluate(()=>{window.qa.phase='recovered';window.qa.invalidate()});
      await page.clock.runFor(2000);
     }
     await page.getByText('P021',{exact:true}).waitFor();
     assert.equal(await old.count(),0);
     assert.match(await health.innerText(),/已同步/);
    }
   }
   assert.equal(errors.length,0,errors.join('; '));
   console.log(width+'x'+height+' '+scenario+' PASS: availability and real snapshot stay consistent');
  }catch(e){failures.push(e);console.error(width+'x'+height+' '+scenario+' FAIL:',e.message,await ctx.pages()[0]?.evaluate(()=>({health:document.getElementById('health')?.textContent,calls:window.qa?.calls,phase:window.qa?.phase,replies:window.qa?.replies})).catch(()=>null))}
  finally{await ctx.close()}
 }
}finally{await browser.close()}
if(failures.length)process.exitCode=1;
