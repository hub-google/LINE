import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {chromium} from '../../../.github/frontend/node_modules/playwright/index.mjs';

const root=fileURLToPath(new URL('../../saas/',import.meta.url)),origin='https://directory-fixture.invalid';
const cdn='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{})});
const cases=['slow-ranking','failed-ranking','failed-catalog','slow-catalog-category'];
const failures=[];
const shop={slug:'fixture-hub',name:'QA 多服務店',category:'餐飲',address:'台北市測試地址',description:'全為虛構',
 modules:{reservation:true,queue:true,calling:true,pickup:true},oa_mode:'PLATFORM',popularity_rank:1};
const upcoming=await readFile(path.join(root,'directory.html'),'utf8');
const listing=upcoming.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>tag.includes('assets/directory/main.js')?tag:'');
assert.ok(listing.includes('assets/directory/main.js'));
try{
 for(const [width,height] of [[390,844],[1366,768]])for(const scenario of cases){
  const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block'});
  try{
   const page=await ctx.newPage(),errors=[];page.setDefaultTimeout(5000);page.on('pageerror',e=>errors.push(e.message));
   await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url());
    if(u.href===cdn)return r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`
      const store=${JSON.stringify(shop)};
      const scenario=new URLSearchParams(location.search).get('fixture');
      export const createClient=()=>({rpc:async (name,args={})=>{
       if(!['so_public_directory','so_public_popular_stores','so_public_store_search'].includes(name))throw Error('unexpected public fixture RPC '+name);
       window.qaCalls??=[];window.qaCalls.push({name,...args});
       if(name==='so_public_popular_stores'){
        if(scenario==='failed-ranking')return {error:{message:'fixture ranking offline'}};
        if(scenario==='slow-ranking')return new Promise(resolve=>window.finishRanking=()=>resolve({error:{message:'fixture ranking timed out'}}));
       }
       if(name==='so_public_directory'&&scenario==='failed-catalog')return {error:{message:'fixture filter list offline'}};
       if(name==='so_public_directory'&&scenario==='slow-catalog-category')return new Promise(resolve=>window.finishCatalog=()=>resolve({data:[store]}));
       if(name==='so_public_store_search'&&scenario==='slow-catalog-category'&&args.p_query==='餐飲')return {data:{items:[],total:0,page:1,page_size:50}};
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
   const query=scenario==='slow-catalog-category'?'餐飲':'多服務';
   await page.goto(origin+'/directory.html?mode=search&q='+encodeURIComponent(query)+'&fixture='+scenario);
   await page.waitForFunction(()=>window.qaCalls?.some(c=>c.name==='so_public_popular_stores'));
   const result=page.locator('#results .merchant-card').filter({hasText:shop.name});
   if(scenario==='slow-catalog-category'){
    await page.getByText('找不到符合條件的店家',{exact:true}).waitFor({timeout:2000});
    await page.evaluate(()=>window.finishCatalog());
    await result.waitFor();
    assert.equal(await page.evaluate(()=>window.qaCalls.filter(x=>x.name==='so_public_store_search'&&x.p_category==='餐飲'&&x.p_query===null).length),1);
   }
   try{await result.waitFor({timeout:2000});}
   catch(e){assert.fail('The supplied keyword no longer searches while an unrelated resource is delayed or fails: '+JSON.stringify(await page.evaluate(()=>window.qaCalls)));}
   assert.equal(await page.locator('#results-heading').innerText(),'搜尋結果');
   assert.equal(await page.locator('#keyword').inputValue(),query);
   assert.equal(await page.evaluate(q=>window.qaCalls.filter(x=>x.name==='so_public_store_search'&&x.p_query===q).length,query),1);
   if(scenario==='slow-ranking'){
    await page.evaluate(()=>window.finishRanking());
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await result.isVisible(),true,'a late ranking failure must not overwrite a successful search');
   }
   if(scenario==='slow-ranking'||scenario==='failed-ranking'){
    // The directory (and its category filters) works independently of ranking.
    assert.equal(await page.locator('#explore-category option[value="餐飲"]').count(),1);
    await page.locator('#keyword').fill('');
    await page.getByText('熱門排行暫時無法載入',{exact:true}).waitFor();
    assert.equal(await page.getByText('目前沒有已公開的店家',{exact:true}).count(),0);
    const filter=page.locator('#explore-filters');
    if(!await filter.evaluate(el=>el.open))await filter.locator('summary').click();
    await page.locator('#explore-service').selectOption('點餐');
    await result.waitFor();
    assert.equal(await page.evaluate(()=>window.qaCalls.filter(x=>x.name==='so_public_store_search'&&x.p_service==='點餐').length),1);
   }
   assert.equal(errors.length,0,errors.join('; '));
   console.log(width+'x'+height+' '+scenario+' PASS: keyword/filters work independently of ranking and catalog');
  }catch(e){failures.push(e);console.error(width+'x'+height+' '+scenario+' FAIL:',e.message)}
  finally{await ctx.close()}
 }
}finally{await browser.close()}
if(failures.length)process.exitCode=1;
