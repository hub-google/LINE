import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';

const dist=path.resolve(process.argv[2]),origin='https://qm-merchant-customer-book.invalid';
const selected='00000000-0000-4000-8000-000000000041';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
const failed=[];
try{
 for(const [width,height] of [[390,844],[1366,768]])for(const role of ['OWNER','MANAGER','STAFF']){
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
   await page.addInitScript(({role,selected})=>{
    if(location.origin!=='https://qm-merchant-customer-book.invalid')return;
    const user={id:'synthetic-staff',is_anonymous:false,email:'fixture-merchant@example.invalid',app_metadata:{provider:'email'}};
    const session={user,access_token:'isolated-operator-only'};
    const auth={getSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})};
    window.fixtureCustomer={auth:{...auth,getSession:async()=>({data:{session:null}})}};
    const tenant={slug:'fixture-shop',name:'隔離顧客簿店家',modules:{reservation:true,pickup:true},onboarding_complete:true};
    const fakeRows=Array.from({length:51},(_,i)=>{
     const n=i+1,no=String(n).padStart(3,'0');
     return {id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),name:'合成顧客 '+no,
      bookings:n,orders:n%4,order_amount:n*10,no_shows:0,notes:'',tags:[]};
    });
    const qa=window.qa={calls:[],unexpected:[]};
    const channel={on(){return this},subscribe(fn){fn('SUBSCRIBED');return this}};
    const answer=data=>({data});
    window.fixtureMerchant={auth,channel:()=>channel,removeChannel:async()=>{},
     rpc:async(name,p={})=>{
      qa.calls.push({name,...p});
      switch(name){
       case 'so_my_context':return answer({memberships:[{slug:'fixture-shop',role,name:tenant.name}],invitations:[]});
       case 'so_staff_state':return answer({tenant,role});
       case 'so_staff_worklist':return answer({pending_reservations:[],processed_reservations:[],active_tickets:[],processed_tickets:[]});
       case 'so_get_booking_policy':return answer({});
       case 'so_unit_config':return answer({multi:false,units:[],sessions:[]});
       case 'so_unit_records':return answer({reservations:[],tickets:[]});
       case 'so_pickup_staff':return answer({settings:{enabled:true},orders:[]});
       case 'so_pickup_repeat_customers':return answer([]);
       case 'so_pickup_coupon_admin':return answer([]);
       case 'so_staff_customer_book':return answer(fakeRows);
       case 'so_staff_customer_reservation_history':{
        if(role==='STAFF'||p.p_slug!=='fixture-shop'||p.p_customer_user_id!==selected)qa.unexpected.push('wrong history customer/merchant/role');
        return answer({page:1,total:1,has_more:false,items:[{number:'BOOK-QA-041',status:'CONFIRMED',day:'2026-12-08',time:'15:30',name:'合成顧客 041',party:2}]});
       }
       default:qa.unexpected.push(name);return {error:{message:'unexpected synthetic RPC '+name}};
      }
     }};
   },{role,selected});
   await page.goto(origin+'/index.html?view=staff&merchant=fixture-shop&tab=customers');
   const root=page.locator('#root');
   await root.getByRole('heading',{name:'隔離顧客簿店家',exact:true}).waitFor();
   const next=root.getByRole('button',{name:'下一頁顧客',exact:true});
   const previous=root.getByRole('button',{name:'上一頁顧客',exact:true});
   const detail=root.getByRole('link',{name:'查看 合成顧客 041 的所有歷史預約',exact:true});
   const picker=root.getByLabel('選擇顧客',{exact:true}),notes=root.getByLabel('服務備註（僅店家可看）',{exact:true});
   if(role==='STAFF'){
    assert.equal(await next.count(),0);assert.equal(await picker.count(),0);assert.equal(await detail.count(),0);
   }else{
    await picker.waitFor();
    assert.equal(await picker.locator('option').count(),51);
    await picker.selectOption(selected);
    assert.equal(await picker.inputValue(),selected);
    assert.equal(await detail.count(),0,'the fixture initially shows only the first page');
    assert.equal(await next.count(),1,'customer 41 is in the actual customer picker, but cannot be reached in the history table');
    const reads=()=>page.evaluate(()=>qa.calls.filter(x=>x.name==='so_staff_customer_book').length);
    const loaded=await reads(),draft='未儲存的虛構備註';
    await notes.fill(draft);
    await next.click();await detail.waitFor();
    assert.equal(await notes.inputValue(),draft,'flipping table page cannot erase the pending staff note');
    assert.equal(await picker.inputValue(),selected);
    await detail.locator('xpath=ancestor::tr').getByText('NT$ 410',{exact:true}).waitFor();
    assert.equal(await next.isDisabled(),true);
    await previous.click();
    assert.equal(await detail.count(),0);
    assert.equal(await previous.isDisabled(),true);
    assert.equal(await notes.inputValue(),draft);
    await next.click();
    assert.equal(await reads(),loaded,'the existing receipt already includes customer 41; no additional list request');
    await detail.click();
    const modal=page.getByRole('dialog',{name:'合成顧客 041｜歷史預約',exact:true});
    await modal.getByText(/BOOK-QA-041/).waitFor();
    const history=await page.evaluate(()=>qa.calls.filter(x=>x.name==='so_staff_customer_reservation_history'));
    assert.deepEqual(history, [{name:'so_staff_customer_reservation_history',p_slug:'fixture-shop',p_customer_user_id:selected,p_page:1,p_page_size:25}]);
   }
   assert.equal(await page.evaluate(()=>qa.calls.filter(x=>x.name==='so_staff_customer_reservation_history').length),role==='STAFF'?0:1);
   assert.deepEqual(await page.evaluate(()=>qa.unexpected),[]);
   assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
   console.log(width+'x'+height+' '+role+' PASS');
  }catch(error){failed.push(error);console.error(width+'x'+height+' '+role+' FAIL: '+error.message);}
  finally{await ctx.close();}
 }
}finally{await browser.close();}
if(failed.length)process.exitCode=1;
