import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "./helpers/source-fs.mjs";
const sql=readFileSync(new URL("../supabase/migrations/20261112_qm_verified_issues_notice_indexes_closure.sql",import.meta.url),"utf8");
const app=readFileSync(new URL("../saas/app/schedule-settings.js",import.meta.url),"utf8");
test("pickup foreign keys have leading-column indexes",()=>{
 assert.match(sql,/qm_pickup_orders_user_id_fk_idx[\s\S]*?qm_pickup_orders \(user_id\)/);
 assert.match(sql,/qm_pickup_notice_events_order_id_fk_idx[\s\S]*?qm_pickup_notice_events \(order_id\)/);
});
test("closure conflict preview is manager-only and counts without editing customer records",()=>{
 assert.match(sql,/private\.so_role\(v_tenant\.id\)/);
 assert.match(sql,/CREATE OR REPLACE FUNCTION public\.so_schedule_closure_impact/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.so_schedule_closure_impact/);
 assert.match(sql,/r\.status IN \('CONFIRMED','CHECKED_IN'\)/);
 assert.match(sql,/o\.status IN \('NEW','ACCEPTED','PREPARING','READY'\)/);
 assert.match(app,/rpc\("so_schedule_closure_impact"/);
 assert.match(app,/if\(!window\.confirm\(message\)\)return true/);
 assert.match(app,/已停止儲存/);
});

test("special-date pages retain every range, put upcoming first, and keep groups crossing today together",()=>{
 const source=readFileSync(new URL("../saas/app/schedule-special-dates.js",import.meta.url),"utf8");
 const helpers=source.slice(source.indexOf("const SPECIAL_DATE_PAGE_SIZE="),source.indexOf("export function specialDateList("));
 const {specialDatePage}=new Function(helpers+";return {specialDatePage};")();
 const today="2026-12-07";
 const addDay=n=>new Date(Date.parse(today+"T12:00:00Z")+n*86400000).toISOString().slice(0,10);
 const entries=Array.from({length:52},(_,i)=>({date:addDay(i-7),mode:"CLOSED",note:i===6||i===7?"連續公休":"分開："+i})).reverse();
 const {pageCount,total,rows}=specialDatePage(entries,today,0);
 assert.equal(total,51);
 assert.equal(pageCount,5);
 assert.deepEqual([rows[0].start,rows[0].end],[addDay(-1),today]);
 assert.equal(rows.length,12);
 const paged=Array.from({length:pageCount},(_,i)=>specialDatePage(entries,today,i+1).rows).flat();
 assert.equal(new Set(paged.map(row=>row.start)).size,total);
 assert.equal(paged.at(-7).start,addDay(44));
 assert.equal(paged.at(-1).start,addDay(-7));
 const clamped=specialDatePage(entries,today,500);
 assert.equal(clamped.page,5);
 assert.equal(clamped.rows.length,3);
 assert.deepEqual(specialDatePage([],today,8),{page:1,pageCount:1,total:0,rows:[]});
});
