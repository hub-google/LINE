// Isolated fixture adapter. No application startup, authentication, RPC, or real writes.
import {renderStaffWorkspace} from "../../app/staff-view.js";
import {customerRender} from "../../app/customer-booking.js";
import {initializeSharedUi} from "../../app/shared-ui.js";
import {initializeRouteState} from "../../app/route-state.js";
import {initializeStaffLayout,enhanceStaffUI} from "../../app/staff-layout.js";
import {initializeStaffView} from "../../app/staff-list.js";
import {staffState} from "../../app/state/staffState.js";
import {staffHistoryState} from "../../app/state/staffHistoryState.js";
import {serviceUnitsState} from "../../app/state/serviceUnitsState.js";
import {routeState} from "../../app/state/routeState.js";
import {sharedUiState} from "../../app/state/sharedUiState.js";
import {queueState} from "../../app/state/queueState.js";
import {customerState} from "../../app/state/customerState.js";
import {crossStoreState} from "../../app/state/crossStoreState.js";
import {lineState} from "../../app/state/lineState.js";
import {staffViewState} from "../../app/state/staffViewState.js";
import {staffLayoutState} from "../../app/state/staffLayoutState.js";

const $=id=>document.getElementById(id);
const root=$("root"),board=$("board-preview"),feedback=$("preview-feedback");
const slug="local-preview-only",tenant={slug,name:"示範維修店",modules:{calling:true,queue:true,reservation:false},menu_queue_mode:"DISABLED",queue_prefix:"A",queue_last_number:20};
let tickets=[],mineId="demo-17",session="MORNING",history=[],alerts={},role="staff",customerTab="progress",staffTab="queue",nextId=21;
const today=()=>new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Taipei"});
const current=()=>tickets.find(t=>!t.deleted_at&&t.status==="CALLED");
const waiting=()=>tickets.filter(t=>!t.deleted_at&&t.status==="WAITING");
const find=id=>tickets.find(t=>t.id===id);
const ownTickets=()=>tickets.filter(t=>t.own&&!t.deleted_at);
const mine=t=>t?{...t,date:t.day,slug,shop_name:tenant.name,current:current()?.number||"",ahead:t.status==="WAITING"?waiting().findIndex(x=>x.id===t.id):null}:null;
const makeTicket=(n,id,own=false,party=1)=>({id,number:tenant.queue_prefix+n,status:"WAITING",name:own?"示範顧客":"顧客 "+n,day:today(),date:today(),party,source:"WALK_IN",created_at:new Date().toISOString(),own});
initializeRouteState();
initializeSharedUi();
initializeStaffLayout();
initializeStaffView();
routeState.slug=slug;
serviceUnitsState.unitEnabled=()=>false;
lineState.lineLinkStatus="linked";lineState.lineDisplayName="示範顧客";lineState.lineConfig={messagingReady:false};
document.documentElement.dataset.storeLiveMode="realtime";
function save(){history.push({tickets:structuredClone(tickets),session,tenant:structuredClone(tenant),mineId,nextId});if(history.length>50)history.shift()}
function reset(){
 tenant.queue_prefix="A";tenant.queue_last_number=20;
 tickets=Array.from({length:9},(_,i)=>makeTicket(i+12,"demo-"+(i+12),i===5,i%3+1));tickets[0].status="CALLED";
 mineId="demo-17";nextId=21;session="MORNING";history=[];alerts={};queueState.queuePartySize=2;
 staffHistoryState.staffHistoryDays=14;staffLayoutState.staffUiExpanded.clear();initializeStaffView();
 customerTab="progress";staffTab="queue";render("已重設試用資料。");
}
function sendBoard(){board.contentWindow?.postMessage({type:"qm-queue-preview",current:current()?.number||"",upcoming:waiting().map(t=>t.number)},location.origin)}
function setRole(value){role=value;render();window.scrollTo(0,0)}
function setCustomerTab(tab){customerTab=tab;render();window.scrollTo(0,0)}
function render(message=""){
 const open=tickets.filter(t=>!t.deleted_at&&!["COMPLETED","CANCELLED"].includes(t.status));
 const done=tickets.filter(t=>!t.deleted_at&&["COMPLETED","CANCELLED"].includes(t.status));
 staffState.staff={tenant,role:"OWNER",active_tickets:open,processed_tickets:done,deleted_tickets:tickets.filter(t=>t.deleted_at),pending_reservations:[],processed_reservations:[],deleted_reservations:[],queue_session:{code:session}};
 sharedUiState.lastStaffChange=history.length?{slug}:null;
 const visible=mine(find(mineId)?.own&&!find(mineId)?.deleted_at?find(mineId):null),own=ownTickets().map(mine);
 customerState.customer={tenant,my_tickets:own,my_reservations:[],menu_items:[],current:current()?.number||"",waiting:waiting().length,queue_session:{code:session}};
 crossStoreState.customerActivity={tickets:own,reservations:[],orders:[]};
 crossStoreState.crossLastSuccessAt=new Date().toISOString();crossStoreState.crossLastSuccessShop=slug;
 queueState.progressTicketId=mineId;queueState.queueNearAlertSettings=alerts;
 if(visible&&!Object.hasOwn(alerts,visible.id))alerts[visible.id]=0;
 routeState.view=role==="customer"?"customer":"staff";routeState.customerTab=customerTab;staffState.staffTab=staffTab;
 document.body.dataset.portal=routeState.view;document.body.dataset.customerTab=role==="customer"?customerTab:"";
 root.hidden=role==="board";$("board-panel").hidden=role!=="board";
 document.querySelectorAll("[data-preview-role]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.previewRole===role)));
 if(role==="staff"){
   root.innerHTML=renderStaffWorkspace();
   enhanceStaffUI();
   // Keep the real menu visible, but clearly mark out-of-scope features.
   for(const b of root.querySelectorAll('[data-nav="staff"]')){
    if(!["queue"].includes(b.dataset.tab)){b.disabled=true;b.dataset.previewUnavailable="true";b.title="此功能不在叫號試用範圍";}
   }
   const more=root.querySelector(".staff-mobile-more");if(more)more.querySelector("summary").title="其他功能不在叫號試用範圍";
 }else if(role==="customer"){
   root.innerHTML=customerRender({data:{current:current()?.number||"",mine:visible},at:new Date().toISOString()});
   if(!mineId){for(const b of root.querySelectorAll('[data-act="cross-current-store"]'))b.disabled=true}
 }else root.replaceChildren();
 // No operational link may escape the fixture to a real store.
 for(const link of root.querySelectorAll("a[href]")){
   const href=link.getAttribute("href")||"";
   if(href.includes("board.html")){link.href="#board-panel";link.removeAttribute("target");link.dataset.previewRole="board";}
   else if(link.classList.contains("customer-shop-avatar")){link.href="#root";link.dataset.previewCustomerTab="home";}
   else {link.removeAttribute("href");link.setAttribute("aria-disabled","true");link.dataset.previewUnavailable="true";link.title="此連結不在叫號試用範圍";}
 }
 feedback.textContent=message;sendBoard();
}
function call(ticket){
 if(!ticket||ticket.deleted_at||ticket.status!=="WAITING")return;
 save();const prior=current();if(prior)prior.status="PASSED";ticket.status="CALLED";render("已叫號 "+ticket.number+"，三端同步更新。");
}
function changeStatus(ticket,status){
 if(!ticket||ticket.deleted_at||ticket.status===status)return;
 save();if(status==="CALLED"){const prior=current();if(prior&&prior!==ticket)prior.status="PASSED"}
 ticket.status=status;render("已更新 "+ticket.number+" 狀態。");
}
document.addEventListener("click",event=>{
 const roleButton=event.target.closest("[data-preview-role]");
 if(roleButton){event.preventDefault();setRole(roleButton.dataset.previewRole);return}
 const customerHome=event.target.closest("[data-preview-customer-tab]");
 if(customerHome){event.preventDefault();setCustomerTab(customerHome.dataset.previewCustomerTab);return}
 const nav=event.target.closest("[data-nav]");
 if(nav){event.preventDefault();if(nav.disabled)return;if(nav.dataset.nav==="customer"&&["home","queue","mine"].includes(nav.dataset.tab))setCustomerTab(nav.dataset.tab);else if(nav.dataset.nav==="staff"&&nav.dataset.tab==="queue"){staffTab="queue";render()}return}
 const el=event.target.closest("[data-act]");if(!el||el.disabled)return;
 event.preventDefault();
 const action=el.dataset.act,ticket=find(el.dataset.id);
 if(action==="call")call(waiting()[0]);
 else if(action==="call-selected")call(ticket);
 else if(action==="recall")render("已模擬再次叫號 "+(current()?.number||"")+"，不會傳送 LINE。");
 else if(action==="undo-staff"){const prev=history.pop();if(prev){tickets=prev.tickets;session=prev.session;mineId=prev.mineId;nextId=prev.nextId;Object.assign(tenant,prev.tenant);render("已還原上一步。")}}
 else if(action==="set-queue-session"){save();session=el.dataset.sessionCode;render("已切換取號場次。")}
 else if(action==="noop-queue-session")return;
 else if(action==="staff-show-more"){const key=el.dataset.listKey;staffViewState.staffVisibleLimits.set(key,(staffViewState.staffVisibleLimits.get(key)||12)+12);render()}
 else if(action==="hold-my-number"&&ticket?.own)changeStatus(ticket,"HOLD");
 else if(action==="resume-my-number"&&ticket?.own)changeStatus(ticket,"WAITING");
 else if(action==="cancel-my-number"&&ticket?.own)changeStatus(ticket,"CANCELLED");
 else if(action==="queue-refresh"||action==="cross-refresh")render("已同步最新試用進度。");
 else if(action==="cross-back")setCustomerTab("mine");
 else if(action==="open-cross-ticket"){const t=find(el.dataset.ticket);if(t?.own&&!t.deleted_at){mineId=t.id;setCustomerTab("progress")}}
 else if(action==="take"){
   const party=Number($("customer-queue-party")?.value||queueState.queuePartySize);
   if(session==="REST"||!Number.isInteger(party)||party<1||party>20||ownTickets().some(t=>["WAITING","HOLD","CALLED","ARRIVED","ADMITTED","SERVING"].includes(t.status)))return;
   save();const n=++tenant.queue_last_number;mineId="demo-new-"+nextId++;tickets.push(makeTicket(n,mineId,true,party));customerTab="progress";render("已取得新號碼 "+find(mineId).number+"。");
 }
 else if(action==="save-queue-near-alert"&&ticket?.own){alerts[ticket.id]=Number($("queue-near-alert-threshold")?.value||0);render("已儲存模擬提醒設定，不會發送 LINE。")}
 else if(action==="save-number-prefix"){save();tenant.queue_prefix=String($("prefix-queue")?.value||"").slice(0,3);render("已儲存試用編號前綴。")}
 else if(action==="reset-serial"){if(!confirm("重置試用流水號？既有號碼不變。"))return;save();tenant.queue_last_number=0;render("已重置試用流水號。")}
 else feedback.textContent="此操作不在叫號試用範圍。";
});
document.addEventListener("input",event=>{
 if(event.target.id==="customer-queue-party"){
  const n=Number(event.target.value);queueState.queuePartySize=n;
  const b=root.querySelector('[data-act="take"]');if(b)b.disabled=session==="REST"||!Number.isInteger(n)||n<1||n>20;
 }
});
document.addEventListener("change",event=>{
 const el=event.target,ticket=find(el.dataset.id);
 if(el.id==="staff-history-days"){staffHistoryState.staffHistoryDays=Number(el.value);render()}
 else if(el.dataset.statusKind==="ticket")changeStatus(ticket,el.value);
 else if(el.dataset.deleteKind==="ticket"&&ticket){save();ticket.deleted_at=el.checked?new Date().toISOString():null;render("已更新號碼牌顯示狀態。")}
});
window.addEventListener("message",event=>{if(event.origin===location.origin&&event.source===board.contentWindow&&event.data?.type==="qm-board-ready")sendBoard()});
board.addEventListener("load",sendBoard);
$("reset-preview").addEventListener("click",reset);
reset();
