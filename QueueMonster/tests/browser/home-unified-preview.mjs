import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';
const root=fileURLToPath(new URL('../../saas/',import.meta.url)),origin='https://home-preview.fixture';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.png':'image/png','.jpg':'image/jpeg'};
await mkdir('qa-home-unified',{recursive:true});
const browser=await chromium.launch({headless:true});
try{
 for(const [width,height] of [[1440,1000],[390,844]]){
 const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
 const page=await ctx.newPage();page.setDefaultTimeout(15000);
 await ctx.route('**/*',async r=>{
 const u=new URL(r.request().url());
 if(u.href==='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm')return r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const createClient=()=>{throw Error("Real client not permitted")}'});
 if(u.origin!==origin)return r.abort();
 if(u.pathname.endsWith('/site-auth.js')&&r.request().frame().parentFrame()===null)return r.fulfill({contentType:'text/javascript',body:''});
 const file=path.resolve(root,'.'+u.pathname);if(!file.startsWith(root))return r.abort();
 try{return await r.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:await readFile(file)})}catch{return r.abort()}
 });
 await page.goto(origin+'/home.html');
 const shell=page.frameLocator('#qm-real-queue'),staff=shell.frameLocator('#staff-root'),board=shell.frameLocator('#board-preview'),customer=shell.frameLocator('#customer-root');
 await staff.locator('[data-act="call"]').waitFor();
 await board.locator('#current').filter({hasText:'R012'}).waitFor();
 await customer.locator('.queue-board-current').filter({hasText:'R012'}).waitFor();
 await board.locator('#upcoming li').filter({hasText:'R014'}).waitFor();
 assert.equal(await board.locator('#upcoming li').count(),2);
 await page.locator('#features').scrollIntoViewIfNeeded();
 await page.locator('#features').screenshot({path:'qa-home-unified/'+width+'-before-call.png',animations:'disabled'});
 await staff.locator('[data-act="call"]').click();
 await board.locator('#current').filter({hasText:'R013'}).waitFor();
 await customer.locator('.queue-board-current').filter({hasText:'R013'}).waitFor();
 await page.locator('#features').screenshot({path:'qa-home-unified/'+width+'-after-call.png',animations:'disabled'});
 console.log('PASS '+width+' unified home: two initial waiting tickets and synchronized call');
 await ctx.close();
 }
}finally{await browser.close()}
