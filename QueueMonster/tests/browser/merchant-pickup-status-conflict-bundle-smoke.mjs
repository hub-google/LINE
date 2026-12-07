import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';

const dist=path.resolve(process.argv[2]),origin='https://qm-merchant-order-conflict.invalid';
const orderId='00000000-0000-4000-8000-000000000089';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
const failed=[];
try{
 for(const [width,height] of [[390,844],[1366,768]])for(const mode of ['orders','kitchen','read-fail','other-error','read-only']){
  const role=mode==='read-only'?'STAFF':'OWNER';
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
   await page.addInitScript(({role,mode,orderId})=>{
    if(location.origin!=='https://qm-merchant-order-conflict.invalid')return;
    const user={id:'synthetic-staff',is_anonymous:false,email:'fixture-merchant@example.invalid',app_metadata:{provider:'email'}};
    const session={user,access_token:'isolated-operator-only'};
    const auth={getSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})};
    window.fixtureCustomer={auth:{...auth,getSession:async()=>({data:{session:null}})}};
    const tenant={slug:'fixture-shop',name:'隔離顧客簿店家',modules:{reservation:true,pickup:true},onboarding_complete:true};
    const qa=window.qa={calls:[],unexpected:[],orderStatus:'NEW',failedRead:false,applied:[]};
    const current=()=>({id:orderId,number:'P-089',status:qa.orderStatus,scheduled:true,pickup_at:'2026-12-07 17:30',
      prepare_at:'2026-12-07 17:00',can_prepare:true,items:[{name:'隔離蛋餅',qty:2}],total:80});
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
       case 'so_pickup_staff':
        if(qa.failedRead)return {error:{message:'暫時無法讀取商家訂單'}};
        return answer({settings:{enabled:true},orders:[current()],can_update:role!=='STAFF'});
       case 'so_pickup_history':return answer({orders:[],page:p.p_page,page_size:25,total:0});
       case 'so_pickup_update':
        if(role==='STAFF'||p.p_order_id!==orderId||p.p_slug!=='fixture-shop')qa.unexpected.push('unexpected actor, order or shop');
        if(mode==='other-error')return {error:{message:'沒有修改訂單的權限'}};
        if(p.p_expected==='NEW'){
         // Another staff member has already moved this order before this submission reaches the RPC.
         qa.orderStatus='PREPARING';
         qa.failedRead=mode==='read-fail';
         return {error:{code:'P0001',message:'訂單狀態已被其他店員更新，請重新整理'}};
        }
        if(p.p_expected!=='PREPARING'||p.p_status!=='READY')qa.unexpected.push('stale expectation reused');
        qa.orderStatus=p.p_status;
        qa.applied.push(p);
        return answer({changed:true,status:qa.orderStatus});
       default:qa.unexpected.push(name);return {error:{message:'unexpected synthetic RPC '+name}};
      }
     }};
   },{role,mode,orderId});
   await page.goto(origin+'/index.html?view=staff&merchant=fixture-shop&tab=orders'+(mode==='kitchen'?'&kitchen=1':''));
   const root=page.locator('#root'),toast=page.locator('#action-feedback');
   await root.getByRole('heading',{name:mode==='kitchen'?'廚房出餐大字看板':'取餐訂單管理',exact:true}).waitFor();
   const accept=root.getByRole('button',{name:'接單',exact:true});
   const writes=()=>page.evaluate(()=>qa.calls.filter(x=>x.name==='so_pickup_update'));
   const reads=()=>page.evaluate(()=>qa.calls.filter(x=>x.name==='so_pickup_staff').length);
   const baseline=await reads();
   if(mode==='read-only'){
    await root.getByText('P-089',{exact:true}).waitFor();
    assert.equal(await accept.count(),0);
    assert.deepEqual(await writes(),[]);
   }else{
    await accept.click();
    await toast.getByText(mode==='other-error'?/沒有修改訂單的權限/:/已被其他店員更新/).waitFor();
    assert.equal((await writes()).length,1,'the rejected status change must not be replayed automatically');
    assert.equal(await page.evaluate(()=>qa.applied.length),0);
    if(mode==='other-error'){
      assert.equal(await reads(),baseline,'ordinary permission errors should not trigger conflict recovery');
      assert.equal(await accept.isEnabled(),true);
    }else{
      assert.equal(await reads(),baseline+1,'other staff changed the order, but the site did not refresh the stale expected status');
      if(mode==='read-fail'){
        await toast.getByText(/尚未取得最新狀態/).waitFor();
        assert.equal(await accept.count(),0,'a failed refresh must remove the stale controls instead of permitting another rejected click');
        const retry=root.getByRole('button',{name:'重新讀取取餐訂單',exact:true});
        await page.evaluate(()=>{qa.failedRead=false;});
        await retry.click();
      }
      await root.getByText('製作中',{exact:true}).waitFor();
      const ready=root.getByRole('button',{name:mode==='kitchen'?'完成待取':'已完成待取',exact:true});
      await ready.click();
      await toast.getByText(/訂單狀態已更新為：已完成待取/).waitFor();
      const requests=await writes();
      assert.equal(requests.length,2);
      assert.equal(requests[0].p_expected,'NEW');
      assert.equal(requests[1].p_expected,'PREPARING','a separate click must use the authoritative state');
      assert.equal(requests[1].p_status,'READY');
      assert.equal(await page.evaluate(()=>qa.applied.length),1);
    }
   }
   assert.deepEqual(await page.evaluate(()=>qa.unexpected),[]);
   assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
   console.log(width+'x'+height+' '+mode+' PASS');
  }catch(error){failed.push(error);console.error(width+'x'+height+' '+mode+' FAIL: '+error.message);}
  finally{await ctx.close();}
 }
}finally{await browser.close();}
if(failed.length)process.exitCode=1;
