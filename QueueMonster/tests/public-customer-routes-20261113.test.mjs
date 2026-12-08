import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const search=read("../saas/directory.html");
const history=read("../saas/my-records.html");
const header=read("../saas/assets/marketing/shared-header.js");
const directoryJs=read("../saas/assets/directory/main.js");
const merchantPage=read("../saas/app/customer-booking.js");
const sharedUi=read("../saas/app/shared-ui.js");
const siteAuth=read("../saas/site-auth.js");
const callback=read("../saas/app/line-session.js");
const menu=read("../../.github/scripts/publish_rich_menu.py");
const bot=read("../supabase/functions/line-bridge/index.ts");
const build=read("../../.github/scripts/build-line-saas.mjs");
const deploy=read("../../.github/workflows/line-saas-pages.yml");
const sitemap=read("../saas/sitemap.xml");

test("Search Stores and My Records are distinct pages in the same public top navigation",()=>{
 assert.match(header,/\["找店家","\.\/customer\.html","customer\.html"\]/);
 assert.match(header,/\["我的紀錄","\.\/my-records\.html","my-records\.html"\]/);
 assert.match(header,/qm-public-quicklinks/);
 assert.doesNotMatch(search,/<nav class="tabs"/);
 assert.doesNotMatch(history,/<nav class="tabs"/);
 assert.match(search,/<h1 class="eyebrow">找店家<\/h1>/);
 assert.match(history,/<h1 class="eyebrow">我的紀錄<\/h1>/);
 assert.match(history,/data-customer-surface="cross-store-history"/);
 assert.match(history,/id="results"/);
 assert.match(history,/搜尋跨店紀錄/);
});

test("old public store discovery and personal record links retain their meaning",()=>{
 for(const mode of ["mine","last-board"])
  assert.ok(search.includes(mode),"missing historical compatibility for "+mode);
 assert.match(search,/location\.replace\(target\.href\)/);
 assert.match(search,/query\.delete\("section"\)/);
 assert.match(directoryJs,/const isQueueSection=mode==="queue"/);
 assert.match(directoryJs,/const isHistorySection=location\.pathname\.endsWith\("\/my-records\.html"\)/);
 assert.doesNotMatch(directoryJs,/mode==="game"/);
 assert.match(search,/if\(oldMode==="game"\)query\.set\("mode","search"\)/);
 assert.match(directoryJs,/so_public_store_search/);
 assert.match(directoryJs,/so_public_popular_stores/);
});

test("platform history is cross-store; individual merchant history and detail routes remain distinct",()=>{
 assert.match(directoryJs,/so_my_platform_records/);
 assert.match(directoryJs,/Promise\.all\(kinds\.map\(p_kind=>sb\.rpc\("so_my_platform_records_page"/);
 assert.match(directoryJs,/dest\.searchParams\.set\("item",r\.id\)/);
 assert.match(directoryJs,/dest\.searchParams\.set\("ticket",r\.id\)/);
 assert.match(directoryJs,/anchor\.dataset\.oaMode==="PLATFORM"/);
 assert.match(merchantPage,/nav\("我的紀錄","mine"/);
 assert.match(merchantPage,/renderCustomerDetail/);
 assert.match(merchantPage,/href="\.\/my-records\.html">我的跨店紀錄/);
 assert.match(sharedUi,/href="\.\/my-records\.html"/);
});

test("LINE OAuth, official account and publishing all recognize the standalone history URL",()=>{
 assert.match(siteAuth,/directory\|my-records\|board/);
 assert.match(callback,/directory\|my-records\|board/);
 assert.match(menu,/"歷史紀錄".*"my-records\.html\?scope=history"/);
 assert.match(menu,/"我的進度".*"my-records\.html\?scope=active"/);
 assert.match(bot,/my-records\.html/);
 assert.match(build,/"my-records\.html"/);
 for(const page of ["directory.html","my-records.html","merchant-register.html"])assert.ok(build.includes(JSON.stringify(page)));
 assert.ok(deploy.includes('cp -R "$RUNNER_TEMP/line-saas-dist/." "$pubdir/$product/"'));
 assert.match(sitemap,/booking\/my-records\.html/);
});

test("customer reservation edit links and the record button share the verified booking editor",()=>{
 const loader=read("../saas/app/data-loading.js");
 const recordActions=read("../saas/app/actions/booking-record-actions.js");
 const editor=read("../saas/app/booking-edit.js");
 assert.match(loader,/bookingState\.manageKind==="reservation"&&bookingState\.manageMode==="edit"[\s\S]*?\.find\(x=>x\.id===bookingState\.manageItem&&x\.status==="CONFIRMED"\);[\s\S]*?if\(rec\)await beginBookingEdit\(rec\.id\);/);
 assert.match(recordActions,/a==="edit-book"\)\{await beginBookingEdit\(id\);/);
 assert.match(editor,/String\(record\.session_id\|\|record\.time\)/);
 assert.match(editor,/rpc\(sessionMode\?"so_unit_config":"so_public_state"/);
});

test("reservation editing ignores replaced availability responses including a return to the same date",()=>{
 const editor=read("../saas/app/booking-edit.js");
 assert.match(editor,/request=\+\+editSlotRequest/);
 assert.match(editor,/isCurrent=\(\)=>request===editSlotRequest[^;]+merchant===routeState\.slug&&\s*actor===authState\.session\?\.user\?\.id/);
 assert.match(editor,/const viewData=await rpc\(sessionMode\?"so_unit_config":"so_public_state",[\s\S]*?if\(!isCurrent\(\)\)return;[\s\S]*?bookingState\.editSlots=/);
 assert.match(editor,/catch\(e\)\{\s*if\(isCurrent\(\)\)editSlotFailure=scope/);
 assert.match(editor,/finally\{\s*if\(isCurrent\(\)\)\{bookingState\.editLoading=false;render\(\);\}/);
});
