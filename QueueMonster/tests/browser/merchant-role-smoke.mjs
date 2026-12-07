import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';
const root=fileURLToPath(new URL('../../saas/',import.meta.url)),origin='https://merchant-fixture.invalid';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
try{
 for(const [width,height] of [[390,844],[1366,768]]){
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  const page=await ctx.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.href==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')return r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const createClient=()=>{throw Error("network client not permitted")}'});
   if(u.origin!==origin)return r.abort();
   const file=path.resolve(root,'.'+u.pathname);
   if(!file.startsWith(root))return r.abort();
   if(u.pathname==='/index.html'){
    const doc=await readFile(file,'utf8');return r.fulfill({contentType:'text/html',body:doc.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')});
   }
   const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
   try{return await r.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:await readFile(file)})}catch{return r.abort()}
  });
  await page.goto(origin+'/index.html?view=staff&merchant=fixture-shop');
  await page.evaluate(async()=>{
   const mod=async name=>import('./app/'+name+'.js');
   for(const [file,fn] of [['route-state','initializeRouteState'],['service-units','initializeServiceUnits'],['shared-ui','initializeSharedUi'],['merchant-brand','initializeMerchantBrand'],['staff-list','initializeStaffView'],['staff-layout','initializeStaffLayout'],['click-actions','initializeClickActions']])(await mod(file))[fn]();
   const {staffState:s}=await mod('state/staffState'),{authState:a}=await mod('state/authState'),{lineState:l}=await mod('state/lineState'),{calendarState:c}=await mod('state/calendarState'),{pickupState:p}=await mod('pickup-mode');
   a.session={user:{id:'fixture-owner',email:'owner@example.invalid'}};a.context={memberships:[{slug:'fixture-shop',role:'OWNER'}]};
   const tenant={name:'QA 門市',slug:'fixture-shop',modules:{reservation:true,queue:true,calling:true},onboarding_complete:true};
   const work={pending_reservations:[],active_tickets:[{id:'fixture-ticket',number:'Q-019',name:'測試候位',status:'WAITING'}]};
   s.staff={role:'OWNER',tenant,...work,members:[{role:'STAFF',email:'fixture@example.invalid',user_id:'fixture-staff'}]};
   s.staffCustomerBook=[]; s.staffAnnouncements=[];s.businessGroups=[{id:'group',name:'QA 群組',branches:[{name:'QA 分店',slug:'fixture-branch',status:'ACTIVE',today_reservations:3,waiting:1,today_orders:2,today_order_amount:358}]}];p.staff={orders:[],settings:{enabled:true}};
   let failure=true;
   l.supa={rpc:async name=>{if(name==='so_staff_reservation_calendar'&&failure){failure=false;return {error:{message:'fixture booking temporarily unavailable'}}}
    if(name==='so_staff_reservation_calendar')return {data:{total:0,items:[],daily:[]}};
    if(name==='so_pickup_calendar')return {data:{total:1,amount:179,orders:[{number:'QA-0179',total:179,items:[]}]}};
    throw Error('unexpected RPC '+name);
   }};
   const {render}=await mod('staff-layout');
   window.qa={open:(tab,section)=>{s.staffTab=tab;if(section)s.settingsSection=section;render()},
    role:r=>{s.staff.role=r;render()},calendar:async()=>{s.staffTab='calendar';c.calendarMode='day';await (await mod('booking-calendar')).loadBookingCalendar()}};
   window.qa.open('dashboard');
  });
  const main=page.locator('#root');assert.match(await main.innerText(),/Q-019/);
  await main.locator('[data-act="open-queue"]').click();
  assert.match(await main.innerText(),/叫號操作/);assert.match(await main.innerText(),/Q-019/);
  for(const [tab,section,label] of [['bookings','','預約'],['orders','','取餐'],['members','','fixture@example.invalid'],['analytics','','營運統計區間'],['customers','','顧客管理'],['settings','profile','店家基本資料'],['settings','operations','預設營業時段'],['settings','catalog','顧客服務開放設定'],['settings','public','顧客專屬網址']]){
   await page.evaluate(([t,s])=>window.qa.open(t,s),[tab,section]);assert.ok((await main.textContent()).includes(label),tab+':'+label);
  }
  await page.evaluate(()=>window.qa.open('settings','public'));
  const pickupQR=main.locator('[data-act="show-service-qr"][data-url*="pickup-board.html?merchant=fixture-shop"]');
  await pickupQR.click();
  const qr=page.getByRole('dialog',{name:'店家專屬 QR Code'});
  const canvas=qr.locator('canvas');await canvas.waitFor({state:'attached'});
  assert.match(await qr.innerText(),/https:\/\/merchant-fixture\.invalid\/pickup-board\.html\?merchant=fixture-shop/);
  assert.ok(await canvas.evaluate(c=>c.width===256&&c.height===256&&
    c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((value,index)=>index%4===0&&value<20)),
    'the vendored library generates a real nonblank QR code');
  await qr.getByRole('button',{name:'關閉'}).click();
  await qr.waitFor({state:'detached'});
  await page.evaluate(()=>window.qa.open('settings','profile'));
  const row=main.getByRole('row').filter({hasText:'QA 分店'});assert.equal(await row.locator('td').count(),7,'branch data must align with seven headings');
  assert.equal(await row.locator('td').nth(4).innerText(),'2');assert.equal(await row.locator('td').nth(5).innerText(),'NT$ 358');
  assert.ok(await row.locator('td').nth(6).getByRole('button',{name:'移出總店'}).count());
  await page.evaluate(()=>{window.qa.role('STAFF');window.qa.open('customers')});
  assert.ok((await main.innerText()).includes('只有店家管理者'));assert.equal(await main.locator('[data-act="invite-staff"]').count(),0);
  await page.evaluate(()=>{window.qa.open('members')});assert.equal(await main.locator('[data-act="invite-staff"]').count(),0);
  await page.evaluate(()=>{window.qa.role('OWNER');return window.qa.calendar()});await main.getByText('QA-0179',{exact:true}).waitFor();
  assert.ok(await main.locator('[role="alert"]').count()>0);
  await main.locator('[data-act="calendar-refresh"]').first().click();await main.locator('[role="alert"]').waitFor({state:'detached'});
  assert.match(await main.innerText(),/QA-0179/);assert.equal(errors.length,0,errors.join('; '));
  console.log(width+'x'+height+' PASS: dashboard→queue, role panels, four settings sections, staff visibility, pickup QR rendered, partial calendar error→retry');await ctx.close();
 }
}finally{await browser.close()}
