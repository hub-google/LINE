import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';
const root=fileURLToPath(new URL('../../saas/',import.meta.url)),origin='https://merchant-fixture.invalid';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
const failures=[];
try{
 for(const [width,height] of [[390,844],[1366,768]])for(const mode of ['ordinary','session']){
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  try{
  const page=await ctx.newPage(),errors=[];page.setDefaultTimeout(3500);page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.href==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')return r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const createClient=()=>{throw Error("network client not permitted")}'});
   if(u.origin!==origin)return r.abort();
   const file=path.resolve(root,'.'+u.pathname);
   if(!file.startsWith(root))return r.abort();
   if(u.pathname==='/index.html'){
    const html=await readFile(file,'utf8');
    return r.fulfill({contentType:'text/html',body:html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')});
   }
   const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
   try{return await r.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:await readFile(file)})}catch{return r.abort()}
  });
  const at='2026-12-07T03:45:00Z';
  await page.clock.install({time:new Date(at)});
  await page.goto(origin+'/index.html?view=staff&merchant=fixture-shop&tab=queue');
  await page.evaluate(async({mode,at})=>{
   const mod=async name=>import('./app/'+name+'.js');
   for(const [file,fn] of [['route-state','initializeRouteState'],['service-units','initializeServiceUnits'],['shared-ui','initializeSharedUi'],['merchant-brand','initializeMerchantBrand'],['staff-list','initializeStaffView'],['staff-layout','initializeStaffLayout'],['click-actions','initializeClickActions'],['form-events','initializeFormEvents']])(await mod(file))[fn]();
   const {lineState}=await mod('state/lineState');
   const account={id:'fixture-owner',email:'owner@example.invalid'},slug='fixture-shop',multi=mode==='session';
   const tenant={name:'QA 排隊門市',slug,modules:{reservation:true,queue:true,calling:true},onboarding_complete:true};
   const qa=window.qa={calls:[],clicked:[]};
   const sessionA={id:'fixture-sa',active:true,name:'午班 A',start:'13:00',unit_id:'fixture-a'};
   const sessionB={id:'fixture-sb',active:true,name:'午班 B',start:'13:00',unit_id:'fixture-b'};
   const tickets=[{id:'fixture-held-a',number:'Q-017',status:'HOLD',name:'依期回隊列',hold_until:new Date(Date.parse(at)+60000).toISOString(),service_session_id:multi?sessionA.id:null},
    {id:'fixture-held-absent',number:'Q-018',status:'HOLD',name:'沒有期限',hold_until:null,service_session_id:multi?sessionA.id:null}];
   if(multi)tickets.push({id:'fixture-held-b',number:'B-019',status:'HOLD',name:'另一個窗口',hold_until:new Date(Date.parse(at)+20000).toISOString(),service_session_id:sessionB.id});
   lineState.lineConfig={};lineState.lineConfigSlug=slug;
   lineState.supa={auth:{getSession:async()=>({data:{session:{user:account}}})},
    rpc:async(name,p={})=>{
     qa.calls.push({name,...p});
     switch(name){
      case 'so_my_context':return {data:{memberships:[{slug,role:'OWNER'}]}};
      case 'so_staff_state':return {data:{role:'OWNER',tenant}};
      case 'so_staff_worklist':return {data:{pending_reservations:[],active_tickets:tickets}};
      case 'so_get_booking_policy':return {data:{}};
      case 'so_unit_config':return {data:{multi,units:[{id:'fixture-a',name:'窗口 A'},{id:'fixture-b',name:'窗口 B'}],sessions:[sessionA,sessionB]}};
      case 'so_unit_records':return {data:{reservations:[],tickets:multi?tickets.map(t=>({id:t.id,session_id:t.service_session_id})):[]}};
      case 'so_pickup_staff':return {data:{orders:[],settings:{enabled:false}}};
      case 'so_staff_action':
      case 'so_unit_call':{
       qa.clicked.push({name,...p});
       const ticket=tickets[0];
       if(Date.parse(ticket.hold_until)>Date.now()||p.p_session_id!==(multi?sessionA.id:undefined))throw Error('fixture result cannot call before eligibility/in another session');
       ticket.status='CALLED';ticket.hold_until=null;
       return {data:{number:ticket.number,ticket_id:ticket.id}};
      }
      default:throw Error('unexpected fixture RPC '+name);
     }
    }};
   await (await mod('data-loading')).load();
  },{mode,at});
  const main=page.locator('#root'),call=main.getByRole('button',{name:'叫下一位',exact:true});
  await call.waitFor();
  assert.equal(await call.isDisabled(),true,'still held cannot call next');
  await page.clock.runFor(30000);
  assert.equal(await call.isDisabled(),true,'another session or an unexpired hold cannot make this lane callable');
  const readCalls=await page.evaluate(()=>window.qa.calls.length);
  await page.clock.runFor(35000);
  assert.equal(await call.isEnabled(),true,'expired last held ticket still cannot be called without refreshing');
  await main.getByText('保留已到期，下次叫號時依店家規則回到隊列。',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.qa.calls.length),readCalls,'timer must never poll or submit a call');
  await call.click();
  await main.getByText('Q-017',{exact:true}).first().waitFor();
  await page.locator('#action-feedback').getByText(/已叫號 Q-017/).waitFor();
  const clicked=await page.evaluate(()=>window.qa.clicked);
  assert.equal(clicked.length,1);
  assert.equal(clicked[0].name,mode==='session'?'so_unit_call':'so_staff_action');
  assert.equal(clicked[0].p_session_id,mode==='session'?'fixture-sa':undefined);
  assert.equal(await call.isDisabled(),true,'missing expiration is not eligible even after the confirmed mock call');
  assert.equal(errors.length,0,errors.join('; '));
  console.log(width+'x'+height+' '+mode+' PASS: hold expires on screen, no timer requests, exactly one mocked correct-lane call');
  }catch(e){failures.push(e);console.error(width+'x'+height+' '+mode+' FAIL:',e.message)}
  finally{await ctx.close()}
 }
}finally{await browser.close()}
if(failures.length)process.exitCode=1;
