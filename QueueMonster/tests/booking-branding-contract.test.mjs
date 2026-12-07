import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "./helpers/source-fs.mjs";
import {readFileSync as readRawFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import path from "node:path";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8");
const app=read("saas/index.html");
const css=read("saas/booking-theme.css");
const build=read("../.github/scripts/build-line-saas.mjs");
const deploy=read("../.github/workflows/line-saas-pages.yml");

test("customer and merchant management use the real shared brand stylesheet",()=>{
 assert.match(app,/<link rel="stylesheet" href="\.\/booking-theme\.css\?build=__LINE_SAAS_BUILD__">/);
 assert.match(app,/document\.body\.dataset\.portal=view/);
 assert.match(app,/function customerRender\(\)/);
 assert.match(app,/function staffRender\(\)/);
 assert.match(css,/--booking-forest:#173e34/);
 assert.match(css,/body\[data-portal="customer"\]/);
 assert.match(css,/@media\(max-width:620px\)/);
 assert.match(css,/\.staff-record/);
 assert.match(css,/\.slots/);
 assert.match(css,/\.side-item\.active/);
 assert.match(css,/prefers-reduced-motion/);
});

test("generated staff and customer links support both GitHub Pages and custom domain roots",()=>{
 assert.match(app,/bookingPath=new URL\("\.\/",location\.href\)\.pathname\.replace\(/);
 const routeBase=url=>new URL("./",url).pathname.replace(/\/saas\/$/,"/booking/");
 assert.equal(routeBase("https://hub-google.github.io/LINE/booking/"),"/LINE/booking/");
 assert.equal(routeBase("https://hub-google.github.io/LINE/booking/home.html"),"/LINE/booking/");
 assert.equal(routeBase("https://hub-google.github.io/LINE/saas/index.html"),"/LINE/booking/");
 assert.equal(routeBase("https://app.example.test/"),"/");
 assert.equal(routeBase("https://app.example.test/merchant-center.html"),"/");
 assert.match(app,/route=\(v,s=slug,tab=""\)=>bookingPath/);
 assert.match(app,/customerEntryUrl\(merchant,/);
 assert.match(app,/new URL\(location\.origin\+location\.pathname\)/);
 assert.match(app,/customer-shop-identity/);
 assert.match(app,/data-portal|staff-mobile-nav/);
});

test("Pages builds the stylesheet and deploys only booking and legacy SaaS paths",()=>{
 assert.match(build,/await copyFile\(path\.join\(src, "booking-theme\.css"\)/);
 assert.match(deploy,/for product in booking saas/);
 assert.ok(deploy.includes('cp -R "$RUNNER_TEMP/line-saas-dist/." "$pubdir/$product/"'));
 assert.ok(build.includes('"release.json"'));
 assert.match(deploy,/git -C "\$pubdir" add -- booking\/ saas\//);
 assert.doesNotMatch(deploy,/git -C "\$pubdir" add\s+--all/);
});

test("staff backoffice keeps compact mobile controls and progressive records",()=>{
 assert.match(app,/const staffQuickNav=view==="staff"/);
 assert.match(app,/nav\("工作台","dashboard",staffTab,"staff"\)/);
 assert.match(app,/nav\("預約","bookings",staffTab,"staff"\)/);
 assert.match(app,/nav\("叫號","queue",staffTab,"staff"\)/);
 assert.match(app,/function enhanceStaffUI\(\)/);
 assert.match(app,/function staffListPage\(items,key,renderItem\)/);
 assert.match(app,/staffListPage\(visibleOpen,"booking-open",card\)/);
  assert.match(app,/listing\(openTickets,unitMode\?"unit-queue-open-"/);
  assert.match(app,/staffListPage\(records,key,card\)/);
 assert.match(app,/staffSecondaryByTab/);
 assert.match(css,/body\[data-portal="staff"\] \.staff-mobile-nav/);
 assert.match(css,/@media\(max-width:950px\)/);
 assert.match(css,/min-height:44px/);
});


test("pastel directory header keeps WCAG AA contrast on mobile",()=>{
 const monster=read("saas/monster-world.css");
 const directory=read("saas/directory.html");
 const rule=(selector)=>{
   const at=monster.indexOf(selector+"{");
   assert.ok(at>=0, "missing explicit contrast rule for "+selector);
   return monster.slice(at,monster.indexOf("}",at)+1);
 };
 const hex=(css,key)=>{
   const declaration=css.split(/[;{}]/).map(x=>x.trim()).find(x=>x.startsWith(key+":"));
   assert.ok(declaration,"missing "+key+" color: "+css);
   const match=declaration.slice(key.length+1).match(/^#[0-9a-fA-F]{6}(?=\s|!|$)/);
   assert.ok(match,"invalid "+key+" color: "+declaration);
   return match[0];
 };
 const lightness=(h)=>{
   const rgb=h.slice(1).match(/.{2}/g).map(part=>parseInt(part,16)/255);
   const c=rgb.map(x=>x<=0.04045?x/12.92:Math.pow((x+0.055)/1.055,2.4));
   return c[0]*0.2126+c[1]*0.7152+c[2]*0.0722;
 };
 const ratio=(a,b)=>{const v=[lightness(a),lightness(b)].sort((x,y)=>y-x);return (v[0]+0.05)/(v[1]+0.05)};
 const pairs=[
   [".page-header .header-links > a","#E5C3F6"],
   [".page-header .hero-heading .eyebrow","#E5C3F6"],
   [".page-header .hero-heading > p:not(.eyebrow)","#E5C3F6"],
   [".page-header .site-auth-slot.site-auth-dark .site-auth-button:not(.site-auth-login)","#E5C3F6"],
   [".main-panel .intro-copy p","#FFFFFF"],
   [".main-panel .search::placeholder","#FFFCFF"]
 ];
 for(const [selector,background] of pairs){
   const foreground=hex(rule(selector),"color");
   assert.ok(ratio(foreground,background)>=4.5,selector+" contrast is too low");
 }
 const login=rule(".site-auth-button.site-auth-login");
 assert.ok(ratio(hex(login,"background"),"#FFFFFF")>=4.5,"LINE login needs readable white type");
 assert.match(directory,/<header class="page-header">/);
 assert.match(directory,/id="marketing-header"/);
 assert.match(directory,/\.qm-public-header/,"shared public header styles are included");
 assert.doesNotMatch(directory,/class="site-auth-slot site-auth-dark"/);
 const shared=read("saas/assets/marketing/shared-header.css");
 const sharedNav=shared.match(/\.qm-public-header a\{[^}]+\}/)?.[0]||"";
 assert.ok(ratio(hex(sharedNav,"color"),"#FFFAFF")>=4.5,"public marketing navigation contrast");
 assert.match(shared,/\.qm-public-header \.qm-public-nav a\{font-size:18px;/);
 assert.doesNotMatch(shared,/\.qm-public-header \.qm-public-search\{/,"removed duplicate CTA should have no button style");
 assert.match(directory,/monster-world\.css\?build=__LINE_SAAS_BUILD__/);
 assert.ok(directory.indexOf("monster-world.css")>directory.indexOf("site-auth.css"),"contrast layer must load last");
});


test("customer-facing pages share one design system; retired template redirects to the merchant guide",()=>{
 const pages=["index","home","directory","board","merchant-register","merchant-center","privacy","terms","offline"];
 const brandCss=read("saas/monster-world.css");
 assert.match(brandCss,/branded product design system v2/);
 for(const page of pages){
  const html=read("saas/"+page+".html");
  assert.match(html,new RegExp('<body data-monster-page="'+page+'">'),page+" is missing brand scope");
  assert.match(html,/monster-world\.css/,page+" is missing shared stylesheet");
  if(page==="merchant-register"){
   const raw=readRawFileSync(path.join(root,"saas/merchant-register.html"),"utf8");
    assert.ok(raw.indexOf("monster-world.css")>raw.indexOf("assets/merchant-register/page.css"),"shared brand stylesheet must override the legacy merchant style");
  }
 }
 const legacyTemplate=read("saas/template.html");
 assert.match(legacyTemplate,/merchant-center\.html#setup/);
 assert.doesNotMatch(legacyTemplate,/商家後台設定預覽|Supabase/);
 for(const page of pages){
  assert.match(brandCss,new RegExp('data-monster-page="'+page+'"'),page+" must have tailored treatment");
 }
 assert.match(brandCss,/data-portal="staff"/);
 assert.match(brandCss,/data-portal="platform"/);
 assert.match(brandCss,/prefers-reduced-motion/);
 assert.match(brandCss,/@media print/);
});
