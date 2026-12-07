import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';

const root=fileURLToPath(new URL('../../saas/',import.meta.url)),origin='https://directory-fixture.invalid';
const cdn='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
const cases=[
 {label:'default',query:'?mode=search',tab:'reserve',cta:'立即預約'},
 {label:'pickup',query:'?mode=search&service='+encodeURIComponent('點餐'),tab:'order',cta:'立即點餐'},
 {label:'queue',query:'?mode=queue',tab:'queue',cta:'現場取號'},
 {label:'board',query:'?mode=search',select:'看板',file:'/board.html',cta:'叫號看板'}
];
const failures=[];
const shop={slug:'fixture-hub',name:'QA 多服務店',category:'餐飲',address:'台北市測試地址',description:'全為虛構',
 modules:{reservation:true,queue:true,calling:true,pickup:true},oa_mode:'PLATFORM',popularity_rank:1};
const upcoming=await readFile(path.join(root,'directory.html'),'utf8');
const listing=upcoming.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>tag.includes('assets/directory/main.js')?tag:'');
assert.ok(listing.includes('assets/directory/main.js'));
try{
 for(const [width,height] of [[390,844],[1366,768]])for(const c of cases){
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  try{
   const page=await ctx.newPage(),errors=[];page.setDefaultTimeout(5000);page.on('pageerror',e=>errors.push(e.message));
   await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.href===cdn)return r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`
      const store=${JSON.stringify(shop)};
      export const createClient=()=>({rpc:async (name,args={})=>{
       if(!['so_public_directory','so_public_popular_stores','so_public_store_search'].includes(name))throw Error('unexpected public fixture RPC '+name);
       window.qaCalls??=[];window.qaCalls.push({name,...args});
       return {data:name==='so_public_store_search'?{items:[store],total:1,page:1,page_size:50}:[store]};
      }});`});
    if(u.pathname==='/functions/v1/line-bridge')return r.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'{}'});
    if(u.origin!==origin)return r.abort();
    if(u.pathname==='/directory.html')return r.fulfill({contentType:'text/html',body:listing});
    if(u.searchParams.get('merchant')===shop.slug&&['/','/index.html','/board.html'].includes(u.pathname))
      return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Mock destination</title>'});
    const file=path.resolve(root,'.'+u.pathname);
    if(!file.startsWith(root))return r.abort();
    const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
    try{return await r.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:await readFile(file)})}catch{return r.abort()}
   });
   await page.goto(origin+'/directory.html'+c.query);
   if(c.select){
    const filter=page.locator('#explore-filters');
    if(!await filter.evaluate(el=>el.open))await filter.locator('summary').click();
    await page.locator('#explore-service').selectOption(c.select);
    await page.waitForFunction(service=>window.qaCalls?.some(x=>x.name==='so_public_store_search'&&x.p_service===service),c.select);
   }
   const card=page.locator('#results .merchant-card').filter({hasText:shop.name});
   const cover=card.locator('.card-cover');
   await cover.waitFor();
   const actions=card.locator('.card-actions');
   assert.equal(await actions.getByRole('link',{name:'立即預約',exact:true}).count(),1);
   if(c.cta!=='立即預約')assert.equal(await actions.getByRole('link',{name:c.cta,exact:true}).count(),1);
   const destination=new URL(await card.getByRole('link',{name:c.cta,exact:true}).getAttribute('href'),page.url());
   const clicked=await Promise.all([page.waitForURL(url=>url.pathname!=='/directory.html'),cover.click({position:{x:7,y:7}})]);
   assert.ok(clicked);
   const actual=new URL(page.url());
   assert.equal(actual.searchParams.get('merchant'),shop.slug);
   assert.equal(actual.pathname,destination.pathname,'card and chosen service must enter the same page');
   assert.equal(actual.searchParams.get('tab'),destination.searchParams.get('tab'),'card must open the selected service');
   assert.equal(actual.searchParams.get('tab'),c.tab||null);
   if(c.file)assert.equal(actual.pathname,c.file);
   assert.equal(errors.length,0,errors.join('; '));
   console.log(width+'x'+height+' '+c.label+' PASS: actual card click opens '+(c.tab||c.file));
  }catch(e){failures.push(e);console.error(width+'x'+height+' '+c.label+' FAIL:',e.message)}
  finally{await ctx.close()}
 }
}finally{await browser.close()}
if(failures.length)process.exitCode=1;
