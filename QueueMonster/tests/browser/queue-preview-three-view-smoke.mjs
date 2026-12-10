import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';
const root=fileURLToPath(new URL('../../saas/',import.meta.url)),origin='https://queue-preview.fixture';
await mkdir('qa-queue-preview',{recursive:true});
const browser=await chromium.launch({headless:true});
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'};
try{
 for(const [width,height] of [[1440,1000],[390,844]]){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  const page=await context.newPage();page.setDefaultTimeout(12000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',async r=>{
   const u=new URL(r.request().url());
   if(u.href==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')return r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const createClient=()=>{throw Error("Real client not permitted in trial")}'});
   if(u.origin!==origin)return r.abort();
   if(u.pathname.endsWith('/site-auth.js')&&r.request().frame().parentFrame()===null)return r.fulfill({contentType:'text/javascript',body:''});
   const file=path.resolve(root,'.'+u.pathname);
   if(!file.startsWith(root))return r.abort();
   try{return await r.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:await readFile(file)})}catch{return r.abort()}
  });
  async function check(shell,suffix){
   const staff=shell.frameLocator('#staff-root'),board=shell.frameLocator('#board-preview'),customer=shell.frameLocator('#customer-root');
   const expectNumber=async n=>{
    await staff.locator('.queue-status-summary .stat strong').first().filter({hasText:n}).waitFor();
    await board.locator('#current').filter({hasText:n}).waitFor();
    await customer.locator('.queue-board-current').filter({hasText:n}).waitFor();
   };
   await expectNumber('R012');
   await customer.locator('.queue-board-stat').filter({hasText:'我的號碼'}).getByText('R017',{exact:true}).waitFor();
   const before=await customer.locator('.queue-board-stat').filter({hasText:'前面還有'}).innerText();
   await staff.locator('[data-act="call"]').click();
   await expectNumber('R013');
   const after=await customer.locator('.queue-board-stat').filter({hasText:'前面還有'}).innerText();
   assert.notEqual(before,after,'customer waiting count changes without tab switch');
   assert.equal((await board.locator('#upcoming').innerText()).includes('R014'),true);
   const a=await shell.locator('#staff-panel').boundingBox(),b=await shell.locator('#board-panel').boundingBox(),c=await shell.locator('#customer-panel').boundingBox();
   if(width>800&&suffix==='direct')assert.ok(b.x>a.x&&c.x>a.x,'desktop split layout');
   if(width<800)assert.ok(b.y>a.y&&c.y>b.y,'mobile stack layout');
   for(let i=14;i<=17;i++){await staff.locator('[data-act="call"]').click();await expectNumber('R0'+i)}
   await customer.getByText('已叫到您的號碼，請依現場人員指示報到。',{exact:true}).waitFor();
   await shell.locator('#reset-preview').click();await expectNumber('R012');
   await customer.locator('[data-act="hold-my-number"]').click();
   await customer.getByText('您的候位已暫時保留，不會在保留期間被叫號；恢復後會依門市規則重新排序。',{exact:true}).waitFor();
   assert.ok(!(await board.locator('#upcoming').innerText()).includes('R017'));
   await customer.locator('[data-act="resume-my-number"]').click();
   await board.locator('#upcoming li').last().filter({hasText:'R017'}).waitFor();
   await shell.locator('#reset-preview').click();await expectNumber('R012');
   await staff.locator('[data-act="call"]').click();await expectNumber('R013');
   await page.screenshot({path:'qa-queue-preview/'+width+'-'+suffix+'.png',fullPage:true});
   console.log('PASS '+width+' '+suffix+': initial, call, ahead, own call, reset, hold/resume, layout');
  }
  try{
   await page.goto(origin+'/queue-preview.html');await check(page,'direct');
   await page.goto(origin+'/demo.html?role=merchant&scene=repair');await check(page.frameLocator('#demo-live-queue-frame'),'repair');
   await page.goto(origin+'/home.html');await check(page.frameLocator('#qm-real-queue'),'home');
   assert.deepEqual(errors,[],'browser script errors');
  }finally{await context.close()}
 }
}finally{await browser.close()}
