import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {chromium} from "./node_modules/playwright/index.mjs";
const dist=path.resolve(process.argv[2]), out=path.resolve(process.argv[3]);
fs.mkdirSync(out,{recursive:true});
const mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".svg":"image/svg+xml",".png":"image/png"};
const server=http.createServer((req,res)=>{
 const file=path.resolve(dist,"."+new URL(req.url,"http://local").pathname);
 if(!file.startsWith(dist+path.sep)){res.writeHead(403).end();return;}
 try{res.setHeader("Content-Type",mime[path.extname(file)]||"application/octet-stream");res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try{
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"chromium",headless:true});
 const page=await browser.newPage({viewport:{width:1686,height:900}});
 await page.goto("http://127.0.0.1:"+server.address().port+"/queue-preview.html");
 let frame=page.frameLocator("#board-preview");
 async function verify(current,upcoming,count){
  await frame.locator("#current").filter({hasText:current}).waitFor({timeout:20000});
  await frame.locator("#upcoming li").first().waitFor({timeout:20000});
  const deadline=Date.now()+10000;let rows;
  do{rows=await frame.locator("#upcoming li").allTextContents();if(JSON.stringify(rows)===JSON.stringify(upcoming))break;await page.waitForTimeout(100);}while(Date.now()<deadline);
  assert.deepEqual(rows,upcoming);
  assert.ok((await frame.locator(".panel.next .label").innerText()).includes(count+" 組等候"));
  await page.waitForTimeout(200);
  const layout=await frame.locator("#upcoming").evaluate(el=>[...el.children].map(li=>{const range=document.createRange();range.selectNodeContents(li);return {row:li.getBoundingClientRect().height,text:range.getBoundingClientRect().height}}));
  assert.ok(layout.every(x=>x.row>=x.text-2),JSON.stringify(layout));
  console.log("Queue preview verified:",current,rows,count,layout);
 }
 await verify("A012",["A013","A014"],8);
 await page.screenshot({path:path.join(out,"queue-preview-initial.png")});
 await page.locator('#staff-root .preview-primary-actions [data-act="call"]').click();
 await verify("A013",["A014","A015"],7);
 await page.screenshot({path:path.join(out,"queue-preview-after-call.png")});
 await page.locator("#reset-preview").click();
 await verify("A012",["A013","A014"],8);
 await page.goto("http://127.0.0.1:"+server.address().port+"/home.html",{waitUntil:"domcontentloaded"});
 const intro=page.getByRole("button",{name:/跳過影片/});
 if(await intro.isVisible())await intro.click();
 const preview=page.frameLocator("#qm-real-queue");
 frame=preview.frameLocator("#board-preview");
 await verify("A012",["A013","A014"],8);
 await page.locator("#qm-real-queue").scrollIntoViewIfNeeded();
 await page.locator("#qm-real-queue").screenshot({path:path.join(out,"queue-homepage-initial.png")});
 await preview.locator('#staff-root .preview-primary-actions [data-act="call"]').click();
 await verify("A013",["A014","A015"],7);
 await page.locator("#qm-real-queue").screenshot({path:path.join(out,"queue-homepage-after-call.png")});

 // Regression: the actual homepage must keep both controls on one compact row.
 for(const width of [320,360,390,412,768,1280]){
  const mobile=await browser.newPage({viewport:{width,height:width<500?844:900}});
  try{
   await mobile.goto("http://127.0.0.1:"+server.address().port+"/home.html",{waitUntil:"domcontentloaded"});
   const login=mobile.locator("#marketing-header .site-auth-merchant-login");
   await login.waitFor({state:"visible",timeout:20000});
   const skip=mobile.getByRole("button",{name:/跳過影片/});
   if(await skip.isVisible())await skip.click();
   await mobile.locator("#marketing-header .qm-public-logo img").evaluate(img=>img.decode());
   const layout=await mobile.evaluate(()=>{
    const box=s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,width:r.width}};
    const menu=document.querySelector(".qm-public-mobile>summary");
    return {header:box("#marketing-header"),brand:box(".qm-public-logo"),login:box(".site-auth-merchant-login"),menu:box(".qm-public-mobile>summary"),menuVisible:!!menu.getClientRects().length,menuAfter:getComputedStyle(menu,"::after").content,cta:box(".qm-home-primary"),secondary:box(".qm-home-secondary"),bodyWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth};
   });
   assert.ok(layout.scrollWidth<=width+1,JSON.stringify(layout));
   if(width<=620){
    assert.ok(layout.header.height<=76,JSON.stringify(layout));
    assert.ok(layout.brand.right<=layout.login.left+1 && layout.login.right<=layout.menu.left+1 && layout.menu.right<=width,JSON.stringify(layout));
    assert.ok(Math.abs((layout.login.top+layout.login.bottom)/2-(layout.menu.top+layout.menu.bottom)/2)<4,JSON.stringify(layout));
    assert.equal(layout.menuAfter,"none");
    assert.ok(Math.abs(layout.cta.top-layout.secondary.top)<2,JSON.stringify(layout));
   }
   await mobile.screenshot({path:path.join(out,"queue-home-landing-"+width+".png")});
   if(layout.menuVisible){
    await mobile.locator(".qm-public-mobile>summary").click();
    await mobile.locator(".qm-public-menu a").first().waitFor({state:"visible"});
    await mobile.keyboard.press("Escape");
    assert.equal(await mobile.locator(".qm-public-mobile").getAttribute("open"),null);
   }
   console.log("Queue homepage landing geometry:",width,JSON.stringify(layout));
  }finally{await mobile.close();}
 }
}finally{await browser?.close();server.close();}
