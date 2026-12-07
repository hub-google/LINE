import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';

const dist=path.resolve(process.argv[2]),origin='https://qm-merchant-service-load.invalid';

const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
const failed=[];
try{
 for(const [width,height] of [[390,844],[1366,768]])for(const mode of ['read-fail-open','known-closed','staff-read-fail']){
  const role=mode==='staff-read-fail'?'STAFF':mode==='known-closed'?'MANAGER':'OWNER';
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  const unexpected=[],errors=[];
  try{
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(4400);
   await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
    if(u.href==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')return route.fulfill({headers,contentType:'text/javascript',body:"export const createClient=(_url,_key,opt)=>opt?.auth?.storageKey?window.fixtureCustomer:window.fixtureMerchant"});
    if(u.pathname==='/functions/v1/line-bridge'){
     if(req.method()==='OPTIONS')return route.fulfill({headers,json:{}});
     if(req.method()==='GET'&&u.searchParams.get('action')==='config')
      return route.fulfill({headers,json:{liffId:'1234567890-Fake',merchantOaConnected:false}});
     unexpected.push('unexpected notification or bridge action');return route.fulfill({status:403,headers,json:{}});
    }
    if(u.origin!==origin)return route.abort();
    const f=path.resolve(dist,'.'+u.pathname);
    if(!f.startsWith(dist+path.sep))return route.abort();
    try{
      const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
      return route.fulfill({contentType:types[path.extname(f)]||'application/octet-stream',body:await readFile(f)});
    }catch{return route.fulfill({status:404,body:'not found'});}
   });
   await page.addInitScript(({role,mode})=>{
    if(location.origin!=='https://qm-merchant-service-load.invalid')return;
    const user={id:'synthetic-staff',is_anonymous:false,email:'fixture-merchant@example.invalid',app_metadata:{provider:'email'}};
    const session={user,access_token:'isolated-operator-only'};
    const auth={getSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})};
    window.fixtureCustomer={auth:{...auth,getSession:async()=>({data:{session:null}})}};
    const tenant={slug:'fixture-shop',name:'隔離顧客簿店家',modules:{reservation:true,queue:true},onboarding_complete:true};
    const qa=window.qa={calls:[],unexpected:[],fail:mode!=='known-closed',enabled:mode!=='known-closed',saves:[]};
    const channel={on(){return this},subscribe(fn){fn('SUBSCRIBED');return this}};
    const answer=data=>({data});
    window.fixtureMerchant={auth,channel:()=>channel,removeChannel:async()=>{},
     rpc:async(name,p={})=>{
      qa.calls.push({name,...p});
      switch(name){
       case 'so_my_context':return answer({memberships:[{slug:'fixture-shop',role,name:tenant.name}],invitations:[]});
       case 'so_staff_state':return answer({tenant,role});
       case 'so_staff_worklist':return answer({pending_reservations:[],processed_reservations:[],active_tickets:[],processed_tickets:[]});
       case 'so_get_booking_policy':case 'so_staff_resource_context':case 'so_get_customer_homepage':return answer({});
       case 'so_staff_announcements':return answer([]);
       case 'so_unit_config':return answer({multi:false,units:[],sessions:[]});
       case 'so_unit_records':return answer({reservations:[],tickets:[]});
       case 'so_pickup_staff':
        return qa.fail?{error:{message:'fixture failed to read pickup settings'}}:answer({settings:{enabled:qa.enabled,schedule_mode:'DISABLED'},orders:[]});
       case 'so_set_all_merchant_services':
        qa.saves.push(p);
        tenant.modules={reservation:p.p_reservation,queue:p.p_queue,pickup:p.p_pickup};
        qa.enabled=p.p_pickup;
        return answer({slug:p.p_slug,modules:tenant.modules,pickup_enabled:p.p_pickup});
       default:qa.unexpected.push(name);return {error:{message:'unexpected synthetic RPC '+name}};
      }
     }};
   },{role,mode});
   await page.goto(origin+'/index.html?view=staff&merchant=fixture-shop&tab=settings&section=catalog');
   const root=page.locator('#root');
   await root.getByRole('heading',{name:'顧客服務開放設定',exact:true}).waitFor();
   const save=root.getByRole('button',{name:'儲存服務開關',exact:true});
   const retry=root.getByRole('button',{name:'重新讀取服務狀態',exact:true});
   const pickup=root.getByRole('checkbox',{name:'開放線上點餐',exact:true});
   const queue=root.getByRole('checkbox',{name:'開放現場取號',exact:true});
   const writes=()=>page.evaluate(()=>qa.saves);
   if(role==='STAFF'){
    assert.equal(await save.count(),0);assert.equal(await pickup.count(),0);
    const status=root.getByText(/目前：預約.*線上點餐/);
    assert.match(await status.innerText(),/線上點餐：暫時無法確認/,"an unavailable pickup read is not a confirmed OFF status");
    assert.deepEqual(await writes(),[]);
   }else{
    if(mode==='read-fail-open'){
     if(!(await retry.count())){
      assert.equal(await pickup.isChecked(),false);
      await queue.uncheck();await save.click();
      await page.waitForFunction(()=>qa.saves.length===1);
      assert.fail('the unreachable pickup read looked OFF and saving an unrelated queue change sent p_pickup='+String((await writes())[0].p_pickup));
     }
     await root.getByText(/暫時無法確認線上點餐狀態/).waitFor();
     if(await save.count())assert.equal(await save.isDisabled(),true);
     assert.deepEqual(await writes(),[]);
     const reads=await page.evaluate(()=>qa.calls.filter(c=>c.name==='so_pickup_staff').length);
     await retry.click();
     await page.waitForFunction(n=>qa.calls.filter(c=>c.name==='so_pickup_staff').length===n+1,reads);
     await retry.waitFor();
     assert.deepEqual(await writes(),[],'a second failed read still cannot write any setting');
     await page.evaluate(()=>{qa.fail=false;});
     await retry.click();
     await pickup.waitFor();
     assert.equal(await pickup.isChecked(),true);
     assert.equal(await retry.count(),0);
    }else assert.equal(await pickup.isChecked(),false,'a confirmed OFF status must still be shown correctly');
    await queue.uncheck();await save.click();
    await page.locator('#action-feedback').getByText(/三項服務開關已同步儲存/).waitFor();
    assert.deepEqual(await writes(),[{p_slug:'fixture-shop',p_reservation:true,p_queue:false,p_pickup:mode==='read-fail-open'}]);
   }
   assert.deepEqual(await page.evaluate(()=>qa.unexpected),[]);
   assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
   console.log(width+'x'+height+' '+mode+' PASS');
  }catch(error){failed.push(error);console.error(width+'x'+height+' '+mode+' FAIL: '+error.message);}
  finally{await ctx.close();}
 }
}finally{await browser.close();}
if(failed.length)process.exitCode=1;
