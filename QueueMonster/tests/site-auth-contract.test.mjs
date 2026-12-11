import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "./helpers/source-fs.mjs";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {existsSync,readFileSync as rawReadFile} from "node:fs";
import vm from "node:vm";
import {spawnSync} from "node:child_process";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8");
const code=read("saas/site-auth.js");
const style=read("saas/site-auth.css");
const index=read("saas/index.html");
const sql=read("supabase/migrations/20261105150000_site_header_line_identity.sql");
const workflow=read("../.github/workflows/line-saas-pages.yml");
const build=read("../.github/scripts/build-line-saas.mjs");

test("all normal site pages reference the exact same header, account script and CSS",()=>{
 const pages=["index","home","merchant","customer","directory",
  "my-records","board","merchant-center","merchant-register","platform-login","privacy","terms"];
 for(const page of pages){
  // Inspect actual references: the contract helper inlines scripts/styles.
  const html=rawReadFile(path.join(root,"saas",page+".html"),"utf8");
  assert.match(html,/id="marketing-header"/,page+" missing shared header mount");
  assert.match(html,/assets\/marketing\/shared-header\.css/,page+" missing shared header CSS");
  assert.match(html,/assets\/marketing\/shared-header\.js/,page+" missing shared header JS");
  assert.match(html,/href="\.\/site-auth\.css"/,page+" missing account styling");
  assert.match(html,/src="\.\/site-auth\.js"/,page+" missing account logic");
  assert.equal((html.match(/id="marketing-header"/g)||[]).length,1,page+" duplicate header mount");
 }
 // Retired pages redirect to an actual page instead of rendering a second header.
 for(const [page,destination] of [["demo","home.html"],["for-merchants","merchant.html"],["for-customers","customer.html"]]){
  const html=rawReadFile(path.join(root,"saas",page+".html"),"utf8");
  assert.ok(html.includes("./"+destination),page+" missing destination");
  assert.match(html,/location\.replace\(/);
 }
 const shared=read("saas/assets/marketing/shared-header.js");
 const links=["功能體驗","操作教學","找店家","我的紀錄","店家版"];
 for(const label of links)assert.ok(shared.includes(label),"missing shared navigation item: "+label);
 assert.match(shared,/id="site-auth-root"/);
 assert.match(style,/\.site-auth-slot/);
 assert.match(style,/\.site-auth-name/);
 assert.match(style,/\.site-auth-login/);
 assert.match(style,/@media\(max-width:420px\)/);
 assert.match(build,/copyFile\(path\.join\(src, "site-auth\.js"/);
 assert.match(build,/copyFile\(path\.join\(src, "public-config\.js"/);
 assert.ok(workflow.includes('cp -R "$RUNNER_TEMP/line-saas-dist/." "$pubdir/$product/"'));
 assert.match(build,/copyFile\(path\.join\(src, "site-auth\.css"/);
 assert.match(workflow,/site-auth-contract\.test\.mjs/);
 assert.match(workflow,/node --check QueueMonster\/saas\/site-auth\.js/);
 const res=spawnSync(process.execPath,["--check"],{input:code,encoding:"utf8"});
 assert.equal(res.status,0,res.stderr);
});

test("shared header owns its role badge and role-specific styles independently of marketing pages",()=>{
 const shared=rawReadFile(path.join(root,"saas/assets/marketing/shared-header.css"),"utf8");
 const marketing=rawReadFile(path.join(root,"saas/assets/marketing/dual-portals.css"),"utf8");
 assert.match(shared,/#marketing-header \.qm-public-role\{[^}]*font-size:12px[^}]*background:#f2e4f9[^}]*border-radius:999px/);
 assert.match(shared,/@media\(max-width:1240px\)\{#marketing-header \.qm-public-role\{display:none\}\}/);
 assert.match(shared,/#marketing-header \.qm-header-cta\[hidden\]\{display:none!important\}/);
 assert.match(shared,/data-header-role="merchant"\] \.site-auth-customer-login\{display:none\}/);
 assert.match(shared,/data-header-role="customer"\] \.site-auth-merchant-login\{display:none\}/);
 assert.doesNotMatch(marketing,/#marketing-header|\.qm-public-role|\.qm-header-cta/);
});
test("LINE logo comes directly from the user-supplied icon asset rather than a text badge",()=>{
 const file=read("saas/line-app-icon.svg");
 assert.match(file,/<image width="320" height="320" href="data:image\/png;base64,/);
 assert.ok(file.length>3000,"must embed the supplied app icon and not a fake text logo");
 assert.match(style,/\.site-auth-button\.site-auth-login::before/);
 assert.match(style,/line-app-icon\.svg/);
 assert.doesNotMatch(style,/\.site-auth-line-logo\{display:inline-grid/);
 assert.doesNotMatch(code,/el\("span","site-auth-line-logo","LINE"\)/);
 assert.match(code,/site-auth-customer-login","消費者登入"/);
 assert.match(build,/copyFile\(path\.join\(src, "line-app-icon\.svg"\)/);
 assert.match(workflow,/line-app-icon\.svg/);
});
test("only server-verified LINE account data is shown, not anonymous Supabase user",()=>{
 assert.match(sql,/l\.user_id=\(select auth\.uid\(\)\)/);
 assert.match(sql,/l\.updated_at between \(now\(\) - interval '30 days'\)/);
 assert.match(sql,/l\.login_channel_id/);
 assert.match(sql,/revoke all on function public\.so_site_header_identity\(\) from public,anon,authenticated/);
 assert.match(sql,/grant execute on function public\.so_site_header_identity\(\) to authenticated/);
 assert.match(code,/rpc\("so_site_header_identity"\)/);
 assert.match(code,/typeof response\.data\?\.display_name==="string"/);
 assert.match(code,/auth\.signOut\(\{scope:"local"\}\)/);
 assert.match(code,/location\.reload\(\)/);
 assert.match(code,/site_return/);
 assert.match(index,/function finishPublicHeaderLogin/);
 assert.match(index,/lineLinkStatus==="linked"&&finishPublicHeaderLogin\(\)/);
 assert.match(index,/incomingParam\("site_return"\)/);
 assert.match(index,/location\.replace\(destination\.pathname\+destination\.search\)/);
});
function createScenario({lineName="",customerSession=false,staffName="",staffProvider="email",lineAlreadyLoggedIn=false,configReady=true,url="https://lab-google.github.io/LINE/booking/directory.html?mode=game"}={}){
 const state={signedOut:null,signedOutAll:[],navigated:null,reloaded:false,liffLogin:null,liffId:null};
 function node(tag){
  return {tag,className:"",textContent:"",children:[],title:"",disabled:false,handlers:{},
   setAttribute(name,value){this[name]=value},
   append(...items){this.children.push(...items)},
   appendChild(x){this.children.push(x);return x},
   replaceChildren(...items){this.children=items},
   addEventListener(event,fn){this.handlers[event]=fn}
  };
 }
 const rootNode=node("mount");
 const doc={getElementById(name){return name==="site-auth-root"?rootNode:null},
  createElement:node,createTextNode(text){const n=node("text");n.textContent=text;return n},
  addEventListener(){}};
 const current=new URL(url);
 const location={href:url,origin:current.origin,hostname:current.hostname,pathname:current.pathname,search:current.search,assign(target){state.navigated=target},reload(){state.reloaded=true}};
 const window={
  addEventListener(){},
  liff:{
   async init({liffId}){state.liffId=liffId},
   isInClient(){return false},
   isLoggedIn(){return lineAlreadyLoggedIn},
   login({redirectUri}){state.liffLogin=redirectUri}
  }
 };
 const memory={};const sessionStorage={setItem(k,v){memory[k]=v},getItem(k){return memory[k]??null},removeItem(k){delete memory[k]}};
 const localStorage={removeItem(){}};
 function clientFor(type){
  const logged=type==="customer"?customerSession:Boolean(staffName);
  return {
   auth:{
    async getSession(){return {data:{session:logged?{access_token:"session",user:{id:type+"-id",is_anonymous:type==="customer",email:staffName,app_metadata:{provider:type==="customer"?"anonymous":staffProvider}}}:null},error:null}},
    onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}}},
    async signOut(){state.signedOut=type;state.signedOutAll.push(type);return {error:null}}
   },
   async rpc(name){
    if(name==="so_site_header_identity")return {data:lineName?{display_name:lineName}:null,error:null};
    if(name==="so_my_context")return {data:{memberships:[]},error:null};
    return {data:null,error:{message:"Unknown RPC"}};
   }
  }
 }
 const clients=[clientFor("customer"),clientFor("operator")];
 let index=0;
 const createClient=()=>clients[index++];
 const fetch=async()=>({ok:configReady,async json(){return {liffId:"2012346974-bmC3fZuf"}}});
 const sandbox={createClient,document:doc,window,location,localStorage,sessionStorage,URL,URLSearchParams,Date,Promise,console,fetch};
 const executable=code.replace('const {createClient}=await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");','const createClient=globalThis.__siteAuthCreateClient;')
   .replace('const {SUPABASE_URL:SB_URL,SUPABASE_PUBLISHABLE_KEY:SB_KEY}=await import("./public-config.js");',
     'const SB_URL="https://test.supabase.co";const SB_KEY="test-publishable-key";');
 vm.runInNewContext(executable,{...sandbox,__siteAuthCreateClient:createClient},{filename:"site-auth.js",timeout:1500});
 return {rootNode,state,memory,window};
}
async function flush(){await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));}
function controls(root){
 const list=[];
 function visit(node){
  for(const child of node?.children||[]){list.push(child);visit(child)}
 }
 visit(root);
 return list;
}
test("anonymous visitor sees functional LINE login and retains return destination",async()=>{
 const ui=createScenario({customerSession:true});
 await flush();
 const controlsList=controls(ui.rootNode);
 const login=controlsList.find(x=>x.tag==="button");
 assert.ok(login,"missing login button");
 assert.equal(login.textContent,"消費者登入");
 assert.equal(controlsList.filter(x=>x.tag==="button").length,1,"guest header offers only consumer entry");
 await login.handlers.click();
 assert.equal(ui.state.navigated,null,"do not navigate to an intermediate Queue Monster login page");
 assert.equal(ui.state.liffId,"2012346974-bmC3fZuf");
 assert.ok(ui.state.liffLogin,"should invoke LIFF login immediately");
 const dest=new URL(ui.state.liffLogin);
 assert.equal(dest.pathname,"/LINE/booking/");
 assert.equal(dest.searchParams.get("view"),"customer");
 assert.equal(dest.searchParams.get("merchant"),null);
 assert.match(dest.searchParams.get("site_return")||"",/directory\.html\?mode=game/);
 assert.match(ui.memory["line-site-auth-return-v1"],/directory\.html\?mode=game/);
});
test("customer booking, queue and order login reuse the header LIFF action and preserve the selected tab",async()=>{
 for(const tab of ["reserve","queue","order"]){
  const url="https://lab-google.github.io/LINE/booking/index.html?view=customer&merchant=store-123&tab="+tab;
  const ui=createScenario({url});
  await flush();
  assert.equal(typeof ui.window.QueueMonsterAuth?.startLineLogin,"function");
  await ui.window.QueueMonsterAuth.startLineLogin();
  const dest=new URL(ui.state.liffLogin);
  assert.equal(dest.pathname,"/LINE/booking/");
  assert.equal(dest.searchParams.get("view"),"customer");
  assert.equal(dest.searchParams.get("merchant"),"store-123");
  assert.equal(dest.searchParams.get("tab"),tab);
  assert.equal(dest.searchParams.get("site_return"),null);
  assert.equal(ui.memory["line-site-auth-return-v1"],undefined);
 }
});
test("LINE login preserves the selected customer order detail",async()=>{
 const id="2bd1d3a7-0f62-492b-a8c1-8f79ca55bd5e";
 const url="https://lab-google.github.io/LINE/booking/?view=customer&merchant=store-123&tab=detail&kind=order&item="+id;
 const ui=createScenario({url});
 await flush();
 await ui.window.QueueMonsterAuth.startLineLogin();
 const dest=new URL(ui.state.liffLogin);
 assert.equal(dest.searchParams.get("tab"),"detail");
 assert.equal(dest.searchParams.get("kind"),"order");
 assert.equal(dest.searchParams.get("item"),id);
 assert.equal(dest.searchParams.has("site_return"),false);
});
test("all public LINE sign-in CTAs call one shared official LIFF login handler",()=>{
 const customer=read("saas/app/customer-booking.js");
 const records=read("saas/assets/directory/main.js");
 const badge=read("saas/app/line-session.js");
 const queueActions=read("saas/app/actions/queue-line-actions.js");
 assert.ok(customer.includes('data-site-line-login>LINE 登入</button>'));
 assert.ok(records.includes('data-site-line-login>LINE 登入後查看</button>'));
 assert.ok(!records.includes("site_login=1&site_return"));
 assert.ok(!customer.includes("loginHref"));
 assert.ok(!badge.includes("使用 LINE 登入（手機／電腦）"));
 assert.ok(queueActions.includes("window.QueueMonsterAuth?.startLineLogin"));
 assert.ok(!queueActions.includes("recoverLineLogin(true)"));
 assert.ok(code.includes("window.QueueMonsterAuth=Object.freeze({startLineLogin})"));
 assert.ok(code.includes('[data-site-line-login]'));
});

test("LINE login uses the selected merchant, not a built-in sample store",async()=>{
 const ui=createScenario({url:"https://lab-google.github.io/LINE/booking/directory.html?merchant=store-123&mode=search"});
 await flush();
 const login=controls(ui.rootNode).find(x=>x.tag==="button");
 assert.ok(login);
 await login.handlers.click();
 assert.equal(ui.state.navigated,null,"do not open an intermediate customer page");
 const dest=new URL(ui.state.liffLogin);
 assert.equal(dest.searchParams.get("merchant"),"store-123");
 assert.equal(dest.searchParams.get("view"),"customer");
 assert.match(dest.searchParams.get("site_return")||"",/merchant=store-123/);
});
test("customer and directory LINE logins do not require a merchant",async()=>{
 for(const url of ["https://lab-google.github.io/LINE/booking/customer.html",
                   "https://lab-google.github.io/LINE/booking/directory.html?mode=search",
                   "https://lab-google.github.io/LINE/booking/directory.html?mode=mine",
                   "https://lab-google.github.io/LINE/booking/my-records.html"]){
  const ui=createScenario({url});
  await flush();
  const login=controls(ui.rootNode).find(x=>x.tag==="button");
  assert.ok(login);
  assert.equal(login.textContent,"消費者登入");
  await login.handlers.click();
  assert.equal(ui.state.navigated,null);
  const dest=new URL(ui.state.liffLogin);
  assert.equal(dest.searchParams.get("view"),"customer");
  assert.equal(dest.searchParams.get("merchant"),null);
  assert.match(dest.searchParams.get("site_return")||"",/\.html/);
  assert.doesNotMatch(JSON.stringify(ui.rootNode),/請先選擇店家/);
 }
});
test("unscoped login keeps shop QR code context when present",async()=>{
 const ui=createScenario({url:"https://lab-google.github.io/LINE/booking/board.html?merchant=store-123"});
 await flush();
 const login=controls(ui.rootNode).find(x=>x.tag==="button");
 assert.ok(login);
 await login.handlers.click();
 assert.equal(ui.state.navigated,null,"do not open an intermediate customer page");
 const dest=new URL(ui.state.liffLogin);
 assert.equal(dest.searchParams.get("merchant"),"store-123");
 assert.match(dest.searchParams.get("site_return")||"",/board\.html/);
});
test("existing LIFF login reuses the session without opening another authorization window",async()=>{
 const ui=createScenario({lineAlreadyLoggedIn:true,url:"https://lab-google.github.io/LINE/booking/demo.html?role=customer"});
 await flush();
 const login=controls(ui.rootNode).find(x=>x.tag==="button");
 await login.handlers.click();
 assert.equal(ui.state.liffLogin,null);
 assert.equal(new URL(ui.state.navigated).pathname,"/LINE/booking/");
 assert.equal(new URL(ui.state.navigated).searchParams.get("site_return"),"demo.html?role=customer");
});
test("LINE configuration failure does not send customers to an intermediate login page",async()=>{
 const ui=createScenario({configReady:false});
 await flush();
 const login=controls(ui.rootNode).find(x=>x.tag==="button");
 await login.handlers.click();
 assert.equal(ui.state.navigated,null);
 assert.equal(ui.state.liffLogin,null);
 assert.match(JSON.stringify(ui.rootNode),/無法開啟 LINE 登入/);
});
test("public LINE callback allows returning to the original demo or guide",()=>{
 const session=read("saas/app/line-session.js");
 assert.match(session,/for-merchants\|for-customers\|demo/);
});
test("verified LINE user appears by real display name and logout signs out active customer session",async()=>{
 const ui=createScenario({customerSession:true,lineName:"預約人王小姐"});
 await flush();
 const controlsList=controls(ui.rootNode);
 const label=controlsList.find(x=>x.className==="site-auth-name");
 assert.ok(label);
 assert.match(label.children.map(x=>x.textContent).join(""),/預約人王小姐/);
 const logout=controlsList.find(x=>x.tag==="button");
 assert.equal(logout.textContent,"登出");
 logout.handlers.click();
 await flush();
 assert.equal(ui.state.signedOut,"customer");
 assert.equal(ui.state.reloaded,true);
});
test("staff pages show actual operator identity and logout operator account",async()=>{
 const ui=createScenario({customerSession:true,lineName:"LINE顧客",staffName:"staff@example.test",url:"https://lab-google.github.io/LINE/booking/?view=staff"});
 await flush();
 const names=controls(ui.rootNode).find(x=>x.className==="site-auth-name");
 assert.match(names.children.map(x=>x.textContent).join(""),/staff@example\.test/);
 const logout=controls(ui.rootNode).find(x=>x.tag==="button"&&x.textContent==="登出");
 assert.ok(logout,"the separate logout button must remain available");
 logout.handlers.click();await flush();
 assert.equal(ui.state.signedOut,"operator");
 assert.deepEqual(ui.state.signedOutAll,["operator"]);
});

test("first Email signup password save clears the pending setup flag",()=>{
 assert.match(code,/queue_monster_password_pending:false/);
 assert.match(code,/operator\.auth\.updateUser\(changes\)/);
});

test("Email password-change dialog accepts one character and matches the registration login encoding",async()=>{
 const registerSource=read("saas/assets/merchant-register/main.js");
 const resetSource=read("saas/assets/password-reset/main.js");
 const shared=read("saas/app/password-credential.js");
 const helper=/async function effectivePassword\(email,plaintext\)\{[\s\S]*?^\}/m;
 const inHeader=code.match(helper),canonical=shared.match(helper);
 assert.ok(inHeader&&canonical,"short-password helper must be present in shared module and site header");
 assert.equal(inHeader[0],canonical[0],"header and login must encode short passwords identically");
 assert.match(registerSource,/import \{effectivePassword\} from "\.\.\/\.\.\/app\/password-credential\.js"/);
 assert.match(resetSource,/import \{effectivePassword\} from "\.\.\/\.\.\/app\/password-credential\.js"/);
 assert.match(code,/input\.minLength=1/);
 assert.doesNotMatch(code,/minLength=8|password\.value\.length<8|至少需要 8 個字元/);
 assert.match(code,/effectivePassword\(verified\.data\.user\.email,password\.value\)/);
 assert.match(code,/const changes=\{password:effective\}/);
 assert.match(code,/input\.required=true/);
});

test("Email-password users get the password action, Google and LINE accounts do not",async()=>{
 const email=createScenario({staffName:"email@example.test",staffProvider:"email",url:"https://lab-google.github.io/LINE/booking/?view=staff"});
 await flush();
 assert.ok(controls(email.rootNode).some(x=>x.textContent==="修改密碼"),"Email password menu action missing");
 assert.ok(controls(email.rootNode).some(x=>x.tag==="summary"),"Email account is not clickable");
 const google=createScenario({staffName:"google@example.test",staffProvider:"google",url:"https://lab-google.github.io/LINE/booking/?view=staff"});
 await flush();
 assert.equal(controls(google.rootNode).some(x=>x.textContent==="修改密碼"),false);
 assert.equal(controls(google.rootNode).some(x=>x.tag==="summary"),false);
 const line=createScenario({customerSession:true,lineName:"LINE 顧客"});
 await flush();
 assert.equal(controls(line.rootNode).some(x=>x.textContent==="修改密碼"),false);
 assert.equal(controls(line.rootNode).some(x=>x.tag==="summary"),false);
});

test("merchant-only login cannot authenticate customer routes",async()=>{
 for(const path of ["customer.html","directory.html?mode=search","my-records.html","?view=customer","demo.html?role=customer"]){
  const ui=createScenario({staffName:"manager@example.test",url:"https://lab-google.github.io/LINE/booking/"+path});
  await flush();
  const list=controls(ui.rootNode);
  assert.equal(list.some(x=>x.className==="site-auth-label"),false);
  assert.deepEqual(list.filter(x=>x.tag==="button").map(x=>x.textContent),["消費者登入"]);
 }
});
test("LINE-only login cannot authenticate merchant routes",async()=>{
 for(const url of ["https://lab-google.github.io/LINE/booking/home.html","https://lab-google.github.io/LINE/booking/merchant.html","https://lab-google.github.io/LINE/booking/?view=staff","https://lab-google.github.io/LINE/booking/demo.html","https://queue.monsterport.com/"]){
  const ui=createScenario({customerSession:true,lineName:"一般顧客",url});
  await flush();
  const list=controls(ui.rootNode);
  assert.equal(list.some(x=>x.className==="site-auth-label"),false);
  assert.deepEqual(list.filter(x=>x.tag==="button").map(x=>x.textContent),["店家登入"]);
  await ui.window.QueueMonsterAuth.startLineLogin();
  assert.equal(ui.state.liffLogin,null);
  list.find(x=>x.tag==="button").handlers.click();
  assert.equal(ui.state.navigated,"./merchant-register.html?mode=login");
 }
});
test("both logins remain independent; customer logout signs out only LINE session",async()=>{
 const ui=createScenario({customerSession:true,lineName:"一般顧客",staffName:"manager@example.test"});
 await flush();
 const list=controls(ui.rootNode);
 assert.ok(list.some(x=>x.className==="site-auth-label"&&x.textContent==="一般顧客"));
 list.find(x=>x.tag==="button"&&x.textContent==="登出").handlers.click();
 await flush();
 assert.deepEqual(ui.state.signedOutAll,["customer"]);
});
test("operator header refuses LINE as merchant authentication",async()=>{
 const ui=createScenario({staffName:"line@example.test",staffProvider:"line",url:"https://lab-google.github.io/LINE/booking/home.html"});
 await flush();
 assert.deepEqual(controls(ui.rootNode).filter(x=>x.tag==="button").map(x=>x.textContent),["店家登入"]);
});
test("headquarters route shares account identity without granting administrator access",async()=>{
 const merchant=createScenario({staffName:"merchant@example.test",url:"https://lab-google.github.io/LINE/booking/?view=platform"});
 await flush();
 const list=controls(merchant.rootNode);
 assert.ok(list.some(x=>x.className==="site-auth-label"&&x.textContent==="merchant@example.test"));
 assert.ok(list.some(x=>x.tag==="button"&&x.textContent==="登出"));
 assert.equal(list.some(x=>x.textContent==="總部登入"),false,"HQ credentials must remain inside dedicated admin screen");
 const guest=createScenario({url:"https://lab-google.github.io/LINE/booking/?view=platform"});
 await flush();
 assert.deepEqual(controls(guest.rootNode).filter(x=>x.tag==="button").map(x=>x.textContent),["店家登入"]);
});

test("platform LINE identity is verified independently from store selection",()=>{
 const edge=read("supabase/functions/line-bridge/index.ts");
 const migration=read("supabase/migrations/20261110113000_platform_customer_line_identity.sql");
 const session=read("saas/app/line-session.js");
 const entry=read("saas/app/customer-booking.js");
 const gate=read("saas/app/data-loading.js");
 const redirect=read("saas/assets/index/redirect.js");
 assert.match(edge,/payload\.action === "link-platform"/);
 assert.match(edge,/payload\.action === "resume-platform"/);
 assert.match(edge,/lineVerify\(idToken,accessToken,\{channelId:platformChannel\}\)/);
 assert.match(edge,/qm_platform_line_identities/);
 assert.match(edge,/identity\(req, db\)/);
 assert.match(edge,/reusablePlatformLineIdentity\(db,user\.id,expectedChannelId\)/);
 assert.match(edge,/isReusableLineIdentity\(platform,channelId\)/);
 assert.match(edge,/\.eq\("user_id",userId\)\.eq\("login_channel_id",channelId\)/);
 assert.match(edge,/if \(!ownOa/);
 assert.match(migration,/create table if not exists public\.so_platform_line_identities/);
 assert.match(migration,/revoke all on public\.so_platform_line_identities from public, anon, authenticated/);
 assert.match(migration,/alter table public\.so_platform_line_identities enable row level security/);
 assert.match(migration,/so_site_header_identity/);
 assert.match(migration,/so_my_merchant_activity/);
 assert.match(session,/action:"resume-platform"/);
 assert.match(session,/action:"link-platform"/);
 assert.match(session,/isSafeMerchant\(routeState\.slug\)\?"&merchant="/);
 assert.match(entry,/if\(!routeState\.slug\)/);
 assert.match(gate,/routeState\.view==="customer"&&!routeState\.slug/);
 assert.match(redirect,/"site_return"/);
 assert.doesNotMatch(code,/請先選擇店家，才能進行 LINE 登入/);
});


test("iPhone customer entry asks consent before starting external LINE login",()=>{
 const session=read("saas/app/line-session.js");
 const directoryJs=read("saas/assets/directory/main.js");
 const directoryHtml=read("saas/directory.html");
 const directoryCss=read("saas/assets/directory/page.css");
 assert.match(code,/liff\.login\(\{redirectUri:start\.href\}\)/);
 assert.match(session,/new URLSearchParams\(location\.search\)\.get\("site_login"\)==="1"/);
 assert.match(session,/lineState\.lineLinkStatus="not-logged-in"/);
 assert.doesNotMatch(session,/if\(!window\.liff\.isInClient\(\)\)window\.liff\.login/);
 assert.match(directoryJs,/so_site_header_identity/);
 assert.match(directoryJs,/mineIdentityState="guest"/);
 assert.match(directoryJs,/p_category:match\[0\]/);
 assert.match(directoryHtml,/class="filter-details"/);
 assert.match(directoryCss,/\.filter-details>\.filter-summary/);
});


test("personal records show an identity pending state before network and resolve without LINE config for guests",()=>{
 const source=read("saas/assets/directory/main.js");
 const load=source.slice(source.indexOf("async function load(){"));
 assert.match(load,/if\(needsIdentity\)\{\s*render\(\);/);
 assert.match(load,/const confPromise=fetch\(bridge/);
 assert.match(load,/mineIdentityState="guest"/);
 assert.match(load,/identityTimer=setTimeout/);
 assert.match(load,/if\(identityTimer!==null\)clearTimeout\(identityTimer\)/);
 const identityStart=load.indexOf('if(needsIdentity){\n  render();');
 const fetchStart=load.indexOf('const confPromise=fetch(bridge');
 assert.ok(identityStart>=0 && identityStart<fetchStart,"pending UI must render before LINE bridge fetch");
});


test("privacy and terms pages share one legal CSS source",()=>{
 const privacy=rawReadFile(path.join(root,"saas/privacy.html"),"utf8");
 const terms=rawReadFile(path.join(root,"saas/terms.html"),"utf8");
 for(const page of [privacy,terms])
  assert.match(page,/assets\/privacy\/page\.css\?build=__LINE_SAAS_BUILD__/);
 assert.equal(existsSync(path.join(root,"saas/assets/terms/page.css")),false);
});


test("all frontends use one public Supabase URL and publishable-key definition",()=>{
 const config=read("saas/public-config.js");
 const basename="unapiwajmgqqtdkixaab.supabase.co";
 assert.match(config,/export const SUPABASE_URL=/);
 assert.match(config,/export const SUPABASE_PUBLISHABLE_KEY=/);
 assert.equal((config.match(new RegExp(basename,"g"))||[]).length,1);
 const modules=[
  "saas/site-auth.js",
  "saas/app/line-session.js",
  "saas/assets/directory/main.js",
  "saas/assets/board/main.js",
  "saas/assets/merchant-register/main.js",
  "saas/assets/platform-login/main.js",
 ];
 for(const file of modules){
  const source=read(file);
  assert.doesNotMatch(source,/unapiwajmgqqtdkixaab|sb_publishable_L09/,file+" still duplicates public config");
  assert.match(source,/public-config\.js/,file+" must use the shared configuration");
 }
});
