import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';
const root=fileURLToPath(new URL('../../saas/',import.meta.url)),origin='https://home-preview.fixture';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.png':'image/png','.jpg':'image/jpeg'};
await mkdir('qa-four-scenes',{recursive:true});
const browser=await chromium.launch({headless:true});
let failures=[];
try{
 await Promise.all([[1440,1000],[390,844]].map(async ([width,height])=>{
 const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
 const page=await ctx.newPage();page.setDefaultTimeout(12000);
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('PAGE ERROR',width,e.message)});
 await ctx.route('**/*',async r=>{
 const u=new URL(r.request().url());
 if(u.href==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')return r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const createClient=()=>{throw Error("Real client not permitted")}'});
 if(u.origin!==origin)return r.abort();
 if(u.pathname.endsWith('/site-auth.js')&&r.request().frame().parentFrame()===null)return r.fulfill({contentType:'text/javascript',body:''});
 const file=path.resolve(root,'.'+u.pathname);if(!file.startsWith(root))return r.abort();
 try{return await r.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:await readFile(file)})}catch{return r.abort()}
 });
 const frame=scene=>page.frameLocator('[data-experience="'+scene+'"]');
 const staff=s=>frame(s).frameLocator('#staff-root'),customer=s=>frame(s).frameLocator('#customer-root'),board=s=>frame(s).frameLocator('#board-preview');
 const choose=async s=>{await page.locator('[data-industry="'+s+'"]').click();await page.locator('iframe[data-experience="'+s+'"]').waitFor({state:'visible'})};
 const run=async (name,fn)=>{try{await fn();console.log('PASS',width,name);await page.locator('#features').screenshot({path:'qa-four-scenes/'+width+'-'+name+'.png',animations:'disabled',timeout:15000})}catch(e){failures.push(width+' '+name+' '+e.message);console.error('FAIL',width,name,e.message);await page.screenshot({path:'qa-four-scenes/'+width+'-'+name+'-failure.png'}).catch(()=>{})}};
 try{
 await page.goto(origin+'/home.html');assert.equal(await page.locator('#features').count(),1);assert.equal(await page.locator('#industries').count(),0);
 await run('repair',async()=>{await staff('repair').locator('[data-act=call]').click();await board('repair').locator('#current').filter({hasText:'R013'}).waitFor();await customer('repair').locator('.queue-board-current').filter({hasText:'R013'}).waitFor()});
 await run('salon',async()=>{await choose('salon');await staff('salon').getByText('P001',{exact:false}).first().waitFor();await customer('salon').locator('[data-slot]').first().click();await customer('salon').locator('[data-act=book]').click();await customer('salon').locator('[data-act=book-final]').click();await customer('salon').locator('[data-customer-detail=reservation]').getByText('預約編號 P003').waitFor();await staff('salon').getByText('P003',{exact:false}).first().waitFor();await frame('salon').locator('#board-panel').waitFor({state:'hidden'});await staff('salon').locator('[data-nav=staff][data-tab=calendar]:visible').first().click();await staff('salon').getByText('預約日／週／月曆',{exact:true}).waitFor()});
 await run('clinic',async()=>{await choose('clinic');const row=staff('clinic').locator('.staff-record').filter({hasText:'預約 P001'}).first();await row.locator('input[value=CHECKED_IN]').check();await customer('clinic').locator('.queue-board-current').waitFor();await staff('clinic').locator('[data-nav=staff][data-tab=queue]:visible').first().click();await staff('clinic').locator('[data-act=unit-call]').click();await board('clinic').locator('.unit-card').filter({hasText:'第一診間'}).locator('.unit-now').filter({hasText:'C1-2'}).waitFor();await board('clinic').locator('.unit-card').filter({hasText:'第二診間'}).locator('.unit-now').filter({hasText:'C2-1'}).waitFor();await customer('clinic').locator('.queue-board-current').filter({hasText:'C1-2'}).waitFor()});
 await run('breakfast',async()=>{await choose('breakfast');await customer('breakfast').locator('[data-act=pickup-qty][data-delta="1"]').first().click();await customer('breakfast').locator('[data-act=pickup-review]').click();await customer('breakfast').locator('[data-act=pickup-submit]').click();await customer('breakfast').locator('[data-customer-detail=order]').getByText('訂單編號 B003').waitFor();const card=staff('breakfast').locator('.inset').filter({hasText:'B001'}).first();await card.locator('[data-act=pickup-status][data-status=ACCEPTED]').click();await card.locator('[data-act=pickup-status][data-status=READY]').click();await board('breakfast').locator('#ready').getByText('B001',{exact:true}).waitFor()});
 await run('retain',async()=>{await choose('repair');await board('repair').locator('#current').filter({hasText:'R013'}).waitFor();await customer('repair').locator('.queue-board-current').filter({hasText:'R013'}).waitFor()});
 await run('redirect',async()=>{await page.goto(origin+'/demo.html?role=merchant&scene=salon');await page.waitForURL('**/home.html?scene=salon#features');await customer('salon').locator('[data-slot]').first().waitFor()});
 if(errors.length)failures.push(width+' script errors: '+errors.join('; '));
 }finally{await ctx.close()}
 }));
}finally{await browser.close()}
if(failures.length){console.error(failures.join('\n'));process.exitCode=1}
