import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';

const dist=path.resolve(process.argv[2]),origin='https://qm-merchant-session-undo.invalid';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
const failed=[];
try{
 for(const [width,height] of [[390,844],[1366,768]])for(const scenario of ['ordinary','session','session-conflict']){
  const role=scenario==='ordinary'?'OWNER':'STAFF';
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  const unexpected=[],errors=[],notices=[];
  try{
   const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(4400);
   await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
    if(u.href==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')return route.fulfill({headers,contentType:'text/javascript',body:"export const createClient=(_url,_key,opt)=>opt?.auth?.storageKey?window.fixtureCustomer:window.fixtureMerchant"});
    if(u.pathname==='/functions/v1/line-bridge'){
     if(req.method()==='OPTIONS')return route.fulfill({headers,json:{}});
     if(req.method()==='GET'&&u.searchParams.get('action')==='config')
      return route.fulfill({headers,json:{liffId:'1234567890-Fake',merchantOaConnected:false}});
     if(req.method()==='POST'&&req.postDataJSON()?.action==='notify'){
       notices.push(req.postDataJSON());return route.fulfill({headers,json:{reason:'CUSTOMER_NOT_LINKED'}});
     }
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
    if(location.origin!=='https://qm-merchant-session-undo.invalid')return;
    const user={id:'synthetic-staff',is_anonymous:false,email:'fixture-merchant@example.invalid',app_metadata:{provider:'email'}};
    const session={user,access_token:'isolated-operator-only'};
    const auth={getSession:async()=>({data:{session}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})};
    window.fixtureCustomer={auth:{...auth,getSession:async()=>({data:{session:null}})}};
    const sessionMode=scenario!=='ordinary',tenant={slug:'fixture-shop',name:'隔離叫號門市',modules:{reservation:true,queue:true,calling:true},onboarding_complete:true};
    const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
    const units=[{id:uuid(11),name:'一號窗口'},{id:uuid(12),name:'二號窗口'}];
    const sessions=units.map((u,i)=>({id:uuid(21+i),unit_id:u.id,name:'測試班次 '+(i+1),start:'13:00',active:true}));
    const tickets=[{id:uuid(31),number:'A-001',status:'WAITING',name:'合成客人甲',service_session_id:sessionMode?sessions[0].id:null}];
    if(sessionMode)tickets.push({id:uuid(32),number:'B-001',status:'WAITING',name:'合成客人乙',service_session_id:sessions[1].id});
    const qa=window.qa={calls:[],unexpected:[],tickets,sessions};
    const channel={on(){return this},subscribe(fn){fn('SUBSCRIBED');return this}};
    const answer=data=>({data});
    window.fixtureMerchant={auth,channel:()=>channel,removeChannel:async()=>{},
     rpc:async(name,p={})=>{
      qa.calls.push({name,...p});
      switch(name){
       case 'so_my_context':return answer({memberships:[{slug:'fixture-shop',role,name:tenant.name}],invitations:[]});
       case 'so_staff_state':return answer({tenant,role});
       case 'so_line_notice_health':return answer({});
       case 'so_staff_worklist':return answer({pending_reservations:[],processed_reservations:[],active_tickets:structuredClone(tickets),processed_tickets:[]});
       case 'so_get_booking_policy':return answer({});
       case 'so_unit_config':return answer({multi:sessionMode,units,sessions:sessionMode?sessions:[]});
       case 'so_unit_records':return answer({reservations:[],tickets:sessionMode?tickets.map(t=>({id:t.id,session_id:t.service_session_id})):[]});
       case 'so_pickup_staff':return answer({settings:{enabled:false},orders:[]});
       case 'so_pickup_repeat_customers':return answer([]);
       case 'so_pickup_coupon_admin':return answer([]);
       case 'so_staff_action':
       case 'so_unit_call':{
        const expected=sessionMode?'so_unit_call':'so_staff_action', ticket=tickets[0];
        if(name!==expected||p.p_slug!=='fixture-shop'||p.p_session_id!==(sessionMode?sessions[0].id:undefined)||p.p_action!=='call'||ticket.status!=='WAITING')qa.unexpected.push('wrong call ticket/session');
        ticket.status='CALLED';
        return answer({id:ticket.id,ticket_id:ticket.id,number:ticket.number,status:ticket.status,line_call_event_id:uuid(90)});
       }
       case 'so_staff_set_ticket_status':
       case 'so_unit_set_ticket_status':{
        const expected=sessionMode?'so_unit_set_ticket_status':'so_staff_set_ticket_status',ticket=tickets[0];
        if(name!==expected||p.p_slug!=='fixture-shop'||p.p_ticket_id!==ticket.id||p.p_status!=='WAITING'||p.p_expected_status!=='CALLED'){
          qa.unexpected.push('unsafe undo mutation');return {error:{message:'unsafe synthetic change'}};
        }
        if(ticket.status!==p.p_expected_status)return {error:{message:'狀態已被其他員工更新，請重新整理'}};
        ticket.status=p.p_status;
        return answer({changed:true,number:ticket.number,ticket_id:ticket.id});
       }
       default:qa.unexpected.push(name);return {error:{message:'unexpected synthetic RPC '+name}};
      }
     }};
   },{role,scenario});
   await page.goto(origin+'/index.html?view=staff&merchant=fixture-shop&tab=queue');
   const main=page.locator('#root');
   const call=main.getByRole('button',{name:'叫下一位',exact:true});
   const undo=main.getByRole('button',{name:'還原上一步',exact:true});
   const session=main.getByLabel('操作隊列',{exact:true});
   const feedback=page.locator('#action-feedback');
   const undoCalls=()=>page.evaluate(()=>qa.calls.filter(x=>/set_ticket_status/.test(x.name)));
   await call.waitFor();
   assert.equal(await call.isEnabled(),true);
   const [first,second]=await page.evaluate(()=>qa.sessions.map(s=>s.id));
   if(scenario!=='ordinary')assert.equal(await session.inputValue(),first);
   await call.click();
   await feedback.getByText(/已叫號 A-001/).waitFor();
   assert.equal(await undo.count(),1,'the completed call cannot be undone in the actual merchant queue interface');
   if(scenario!=='ordinary'){
    await session.selectOption(second);
    assert.equal(await undo.count(),0,'the undo control belongs to the original session, not this one');
    assert.deepEqual(await undoCalls(),[]);
    await session.selectOption(first);
    await undo.waitFor();
   }
   if(scenario==='session-conflict')await page.evaluate(()=>{qa.tickets[0].status='ARRIVED';});
   await undo.click();
   if(scenario==='session-conflict'){
    await feedback.getByText(/狀態已被其他員工更新/).waitFor();
    assert.equal(await page.evaluate(()=>qa.tickets[0].status),'ARRIVED');
   }else{
    await feedback.getByText(/已還原 A-001 為「等候中」/).waitFor();
    assert.equal(await call.isEnabled(),true);
    assert.equal(await undo.count(),0);
    assert.equal(await page.evaluate(()=>qa.tickets[0].status),'WAITING');
   }
   const changes=await undoCalls();
   assert.deepEqual(changes,[{name:scenario==='ordinary'?'so_staff_set_ticket_status':'so_unit_set_ticket_status',
    p_slug:'fixture-shop',p_ticket_id:'00000000-0000-4000-8000-000000000031',p_status:'WAITING',p_expected_status:'CALLED'}]);
   if(scenario!=='ordinary')assert.equal(await page.evaluate(()=>qa.tickets[1].status),'WAITING','session B cannot be modified');
   assert.deepEqual(await page.evaluate(()=>qa.unexpected),[]);
   assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
   assert.deepEqual(notices,[{action:"notify",slug:"fixture-shop",number:"A-001",ticketId:"00000000-0000-4000-8000-000000000031",eventId:"00000000-0000-4000-8000-000000000090"}]);
   console.log(width+'x'+height+' '+scenario+' PASS');
  }catch(error){failed.push(error);console.error(width+'x'+height+' '+scenario+' FAIL: '+error.message);}
  finally{await ctx.close();}
 }
}finally{await browser.close();}
if(failed.length)process.exitCode=1;
