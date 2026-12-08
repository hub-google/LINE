import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "./helpers/source-fs.mjs";
import {fileURLToPath} from "node:url";
import path from "node:path";
import {runInNewContext} from "node:vm";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=readFileSync(path.join(root,"saas/index.html"),"utf8");
const css=readFileSync(path.join(root,"saas/booking-theme.css"),"utf8");

test("party-size availability compares integer parties against actual remaining capacity",()=>{
 const m=app.match(/function availableForParty\(slot,party=bookingParty\)\{[\s\S]*?\n\}/);
 assert.ok(m,"must retain availability function");
 const check=runInNewContext(m[0]+"\n availableForParty;",{});
 assert.equal(check({available:1},4),false);
 assert.equal(check({available:4},4),true);
 assert.equal(check({available:0},1),false);
 assert.equal(check({available:10},0),false);
 assert.equal(check({available:10},21),false);
 assert.equal(check({available:10},2.5),false);
 assert.equal(check({available:2},2),true);
 assert.equal(check(null,2),false);
});

test("selection and submission both enforce capacity, and count is not reset on render",()=>{
 assert.match(app,/bookingParty=1;\s*queuePartySize=2;\s*bookingContactName=/);
 assert.match(app,/field\("預約人數","customer-party",bookingParty\|\|""/);
 assert.match(app,/!availableForParty\(s\)\?"disabled/);
 assert.match(app,/if\(!availableForParty\(option\)\)/);
 assert.match(app,/if\(!availableForParty\(selected,party\)\)throw Error/);
 assert.match(app,/if\(el\?\.id==="customer-party"\)syncBookingPartyInput\(el\.value\)/);
 assert.match(app,/if\(el\.id==="customer-party"\)\{syncBookingPartyInput\(el\.value\)/);
 // Only a fresh, successful availability result may invalidate the selected draft.
 assert.match(app,/serviceSlotPreview=\{key,slots:[^\n]+\};\s*if\(chosenSlot&&!selectedBookingSlotAvailable\(\)\)\{\s*chosenSlot="";bookingConfirmationKey="";/);
 assert.match(app,/const confirming=needsConfirmation&&slotReady&&bookingConfirmationKey===bookingConfirmationFingerprint\(\)/);
 assert.match(app,/function customerDataDate\(\)\{return customerTab==="queue"\?taipei\(\):day\}/);
 assert.doesNotMatch(app,/if\(nextTab==="queue"\)day=taipei\(\)/);
 assert.match(app,/!menuChoiceReady/);
});

test("customers can view a timestamped current-state proof and print or save it",()=>{
 assert.match(app,/function openBookingReceipt\(bookingId\)/);
 assert.match(app,/customer\?\.my_reservations/);
 assert.match(app,/lineLinkStatus!=="linked"/);
 assert.match(app,/查看／列印預約憑證/);
 assert.match(app,/本憑證為/);
 assert.match(app,/不是即時有效性保證/);
 assert.match(app,/舊截圖及列印內容可能失效/);
 assert.match(app,/if\(a==="receipt-print"\)\{window\.print\(\);return true;\}/);
 assert.match(css,/@media print/);
 assert.match(css,/#booking-receipt-overlay/);
 assert.match(css,/\.receipt-warning/);
});

test("unscoped customer portal no longer silently selects the fake demonstration shop",()=>{
 assert.match(app,/isUnscopedCustomer=/);
 assert.match(app,/new URL\("\.\/directory\.html\?mode=search"/);
 assert.match(app,/lineCallbackKeys=\["liff\.state","code","state","access_token","ticket","manage","recover","site_return"\]/);
});

test("booking receipt traps keyboard focus and restores its opener on both close paths without network access",()=>{
 const src=readFileSync(path.join(root,"saas/app/customer-records.js"),"utf8");
 const actions=readFileSync(path.join(root,"saas/app/actions/booking-record-actions.js"),"utf8");
 const start=src.indexOf("export function closeBookingReceipt(");
 assert.notEqual(start,-1,"receipt controller must own dismissal");
 const closeAction=actions.split("\n").find(line=>line.includes('if(a==="receipt-close")'));
 assert.ok(closeAction,"registered click action must invoke the receipt close path");
 let overlay;
 const doc={getElementById:()=>overlay};
 const control=()=>({isConnected:true,focus(){doc.activeElement=this;}});
 const [opener,print,close]=[control(),control(),control()];
 doc.activeElement=opener;
 doc.body={insertAdjacentHTML(){
  overlay={querySelectorAll:()=>[print,close],addEventListener(type,h){this[type]=h;},
   remove(){overlay=null;doc.activeElement=doc.body;}};
 }};
 const customer={my_reservations:[{id:"case-1",status:"CONFIRMED",number:"A001"}]};
 const original=JSON.stringify(customer);
 const network=()=>assert.fail("closing a receipt must not call the server");
 const handler=runInNewContext(src.slice(start).replace(/export function/g,"function")+
  "\n({open:openBookingReceipt,click:a=>{"+closeAction+"}})",{
   document:doc,routeState:{view:"customer"},lineState:{lineLinkStatus:"linked"},customerState:{customer},
   showActionFeedback:()=>assert.fail("unexpected receipt warning"), esc:String, formatTaipeiCreated:String,jsStatus:String,
   btn:()=>"<button></button>", fetch:network,rpc:network
  });
 function press(key,shiftKey=false){
  const e={key,shiftKey,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}};
  overlay.keydown(e);
  return e;
 }
 handler.open("case-1");
 assert.equal(doc.activeElement,close);
 assert.equal(press("Tab").prevented,true);assert.equal(doc.activeElement,print);
 assert.equal(press("Tab",true).prevented,true);assert.equal(doc.activeElement,close);
 assert.equal(press("Escape").stopped,true);
 assert.equal(overlay,null);assert.equal(doc.activeElement,opener);
 handler.open("case-1");
 assert.equal(handler.click("receipt-close"),true);
 assert.equal(overlay,null);assert.equal(doc.activeElement,opener);
 handler.open("case-1");opener.isConnected=false;press("Escape");
 assert.equal(doc.activeElement,doc.body);
 assert.equal(JSON.stringify(customer),original,"receipt closing must not alter the booking");
});
