import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';

const dist=path.resolve(process.argv[2]),origin='https://qm-merchant-customer-read.invalid';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
const failed=[];
try{
 for(const [width,height] of [[390,844],[1366,768]])for(const scenario of ['OWNER','MANAGER','STAFF','OWNER-RACE']){
  const role=scenario.split('-')[0];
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
   await page.addInitScript(({role,scenario})=>{
    if(location.origin!=='https://qm-merchant-customer-read.invalid')return;
    const user={id:'synthetic-staff',is_anonymous:false,email:'fixture-merchant@example.invalid',app_metadata:{provider:'email'}};
    const session={user,access_token:'isolated-operator-only'};
    const auth={getSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})};
    window.fixtureCustomer={auth:{...auth,getSession:async()=>({data:{session:null}})}};
    const tenant={slug:'fixture-shop',name:'隔離顧客簿店家',modules:{reservation:true,pickup:true},onboarding_complete:true};
    const qa=window.qa={calls:[],unexpected:[],releaseRead:null};
    const watched=[{id:'00000000-0000-4000-8000-000000000041', name:'合成顧客 041',
     bookings:2,orders:1,order_amount:410,no_shows:1,notes:'保留既有虛構備註',tags:['常客'],blacklisted:true}];
    const channel={on(){return this},subscribe(fn){fn('SUBSCRIBED');return this}};
    const answer=data=>({data});
    window.fixtureMerchant={auth,channel:()=>channel,removeChannel:async()=>{},
     rpc:async(name,p={})=>{
      qa.calls.push({name,...p});
      switch(name){
       case 'so_my_context':return answer({memberships:[{slug:'fixture-shop',role,name:tenant.name}],invitations:[]});
       case 'so_staff_state':return answer({tenant,role});
       case 'so_line_notice_health':return answer({});
       case 'so_staff_worklist':return answer({pending_reservations:[],processed_reservations:[],active_tickets:[],processed_tickets:[]});
       case 'so_get_booking_policy':return answer({});
       case 'so_unit_config':return answer({multi:false,units:[],sessions:[]});
       case 'so_unit_records':return answer({reservations:[],tickets:[]});
       case 'so_pickup_staff':return answer({settings:{enabled:true},orders:[]});
       case 'so_pickup_repeat_customers':return answer([]);
       case 'so_pickup_coupon_admin':return answer([]);
       case 'so_staff_customer_book':{
        const read=qa.calls.filter(x=>x.name==='so_staff_customer_book').length;
        if(p.p_slug!=='fixture-shop'||role==='STAFF')qa.unexpected.push('wrong customer book merchant or role');
        if(scenario==='OWNER-RACE'){
         if(read===1)return new Promise(resolve=>{qa.releaseRead=()=>resolve(answer([]));});
         return answer(watched);
        }
        if(read===1)return role==='OWNER'?{error:{message:'temporary fixture failure'}}:answer(null);
        return new Promise(resolve=>{qa.releaseRead=()=>resolve(answer(role==='OWNER'?watched:[]));});
       }
       default:qa.unexpected.push(name);return {error:{message:'unexpected synthetic RPC '+name}};
      }
     }};
   },{role,scenario});
   await page.goto(origin+'/index.html?view=staff&merchant=fixture-shop&tab='+(scenario==='OWNER-RACE'?'dashboard':'customers'));
   const root=page.locator('#root');
   await root.getByRole('heading',{name:'隔離顧客簿店家',exact:true}).waitFor();
   const panel=root.getByRole('heading',{name:'顧客管理',exact:true}).first();
   const empty=root.getByText('本店目前沒有預約或訂餐顧客資料。',{exact:true});
   const picker=root.getByLabel('選擇顧客',{exact:true});
   const notes=root.getByLabel('服務備註（僅店家可看）',{exact:true});
   const retry=root.getByRole('button',{name:'重新讀取顧客簿',exact:true});
   const readCalls=()=>page.evaluate(()=>qa.calls.filter(x=>x.name==='so_staff_customer_book'));
   if(scenario!=='OWNER-RACE')await panel.waitFor();
   if(scenario==='OWNER-RACE'){
    const openCustomers=async()=>{
     if(width===390)await root.locator('summary[aria-label="開啟更多管理功能"]').click();
     await root.getByRole('button',{name:'顧客管理',exact:true}).click();
    };
    await openCustomers();
    await page.waitForFunction(()=>Boolean(qa.releaseRead));
    await root.getByRole('button',{name:'工作台',exact:true}).click();
    assert.match(page.url(),/tab=dashboard/);
    await openCustomers();
    await notes.waitFor();
    assert.equal(await notes.inputValue(),'保留既有虛構備註');
    await page.evaluate(async()=>{qa.releaseRead();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
    assert.equal(await empty.count(),0,'late empty result from prior tab visit must not replace newer customer data');
    assert.equal(await notes.inputValue(),'保留既有虛構備註');
    assert.deepEqual(await readCalls(),Array.from({length:2},()=>({name:'so_staff_customer_book',p_slug:'fixture-shop'})));
   }else if(role==='STAFF'){
    await root.getByText('只有店家管理者可以查看及編輯顧客資料。',{exact:true}).waitFor();
    assert.equal(await picker.count(),0);
    assert.equal(await retry.count(),0);
    assert.deepEqual(await readCalls(),[]);
   }else{
    await page.waitForFunction(()=>qa.calls.some(x=>x.name==='so_staff_customer_book'));
    assert.equal(await empty.count(),0,'an unsuccessful customer book read is reported as if the shop had no customers');
    await root.getByRole('alert').filter({hasText:'暫時無法讀取顧客簿'}).waitFor();
    assert.equal(await picker.count(),0);
    assert.equal(await root.getByRole('button',{name:'儲存顧客標籤與限制'}).count(),0);
    const normalReads=await page.evaluate(()=>qa.calls.filter(x=>x.name==='so_staff_state').length);
    await retry.click();
    await root.getByRole('status').filter({hasText:'正在讀取顧客簿'}).waitFor();
    assert.equal(await retry.count(),0);
    await page.waitForFunction(()=>Boolean(qa.releaseRead));
    await page.evaluate(()=>qa.releaseRead());
    if(role==='OWNER'){
     await picker.waitFor();
     assert.equal(await picker.inputValue(),'00000000-0000-4000-8000-000000000041');
     assert.equal(await notes.inputValue(),'保留既有虛構備註');
     assert.equal(await root.getByLabel('標記黑名單／未到店警示',{exact:true}).isChecked(),true);
     assert.equal(await empty.count(),0);
    }else{await empty.waitFor();assert.equal(await picker.count(),0);}
    assert.equal(await retry.count(),0);
    assert.equal(await page.evaluate(()=>qa.calls.filter(x=>x.name==='so_staff_state').length),normalReads,'retry need only re-read this shop customer book');
    assert.deepEqual(await readCalls(),Array.from({length:2},()=>({name:'so_staff_customer_book',p_slug:'fixture-shop'})));
   }
   assert.deepEqual(await page.evaluate(()=>qa.unexpected),[]);
   assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
   console.log(width+'x'+height+' '+scenario+' PASS');
  }catch(error){failed.push(error);console.error(width+'x'+height+' '+scenario+' FAIL: '+error.message);}
  finally{await ctx.close();}
 }
}finally{await browser.close();}
if(failed.length)process.exitCode=1;
