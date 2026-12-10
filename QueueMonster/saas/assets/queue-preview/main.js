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
const root=$("root"),board=$("board-preview"),feedback=$("preview-feedback"),shell=$("preview-shell");
const requestedPane=new URLSearchParams(location.search).get("pane");
const pane=parent!==window&&["staff","customer"].includes(requestedPane)?requestedPane:"";
const staffFrame=$("staff-root"),customerFrame=$("customer-root");
const send=(target,data)=>target?.postMessage(data,location.origin);
const slug="local-preview-only",tenant={slug,name:"示範維修店",modules:{calling:true,queue:true,reservation:false},menu_queue_mode:"DISABLED",queue_prefix:"R",queue_last_number:20};
let tickets=[],mineId="demo-17",session="MORNING",history=[],alerts={},customerTab="progress",staffTab="queue",nextId=21;
const today=()=>new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Taipei"});
const current=()=>tickets.find(t=>!t.deleted_at&&t.status==="CALLED");
const waiting=()=>tickets.filter(t=>!t.deleted_at&&t.status==="WAITING");
const find=id=>tickets.find(t=>t.id===id);
const ownTickets=()=>tickets.filter(t=>t.own&&!t.deleted_at);
const mine=t=>t?{...t,date:t.day,slug,shop_name:tenant.name,current:current()?.number||"",ahead:t.status==="WAITING"?waiting().findIndex(x=>x.id===t.id):null}:null;
const makeTicket=(n,id,own=false,party=1)=>({id,number:tenant.queue_prefix+String(n).padStart(3,"0"),status:"WAITING",name:own?"示範顧客":"顧客 "+n,day:today(),date:today(),party,source:"WALK_IN",created_at:new Date().toISOString(),own});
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
 resetEpoch++;
 tenant.queue_prefix="R";tenant.queue_last_number=20;
 tickets=Array.from({length:9},(_,i)=>makeTicket(i+12,"demo-"+(i+12),i===5,i%3+1));tickets[0].status="CALLED";
 mineId="demo-17";nextId=21;session="MORNING";history=[];alerts={};queueState.queuePartySize=2;
 staffHistoryState.staffHistoryDays=14;staffLayoutState.staffUiExpanded.clear();initializeStaffView();
 customerTab="progress";staffTab="queue";render("已重設試用資料。");
}
function sendBoard(){send(board.contentWindow,{type:"qm-queue-preview",current:current()?.number||"",upcoming:waiting().map(t=>t.number)})}
function setCustomerTab(tab){customerTab=tab;render()}
function snapshot(){return {tickets,session,tenant,mineId,nextId,alerts,customerTab,staffTab,canUndo:history.length>0,resetEpoch}}
let remoteCanUndo=false,resetEpoch=0;
function render(message=""){
 if(!pane){
   const state=snapshot();
   send(staffFrame.contentWindow,{type:"qm-preview-state",state});
   send(customerFrame.contentWindow,{type:"qm-preview-state",state});
   sendBoard();
   feedback.textContent=(message?message+"｜":"")+"目前叫號："+(current()?.number||"尚未叫號")+"｜候位 "+waiting().length+" 組";
   return;
 }
 const open=tickets.filter(t=>!t.deleted_at&&!["COMPLETED","CANCELLED"].includes(t.status));
 const done=tickets.filter(t=>!t.deleted_at&&["COMPLETED","CANCELLED"].includes(t.status));
 staffState.staff={tenant,role:"OWNER",active_tickets:open,processed_tickets:done,deleted_tickets:tickets.filter(t=>t.deleted_at),pending_reservations:[],processed_reservations:[],deleted_reservations:[],queue_session:{code:session}};
 sharedUiState.lastStaffChange=remoteCanUndo?{slug}:null;
 const selected=find(mineId),visible=mine(selected?.own&&!selected.deleted_at?selected:null),own=ownTickets().map(mine);
 customerState.customer={tenant,my_tickets:own,my_reservations:[],menu_items:[],current:current()?.number||"",waiting:waiting().length,queue_session:{code:session}};
 crossStoreState.customerActivity={tickets:own,reservations:[],orders:[]};
 crossStoreState.crossLastSuccessAt=new Date().toISOString();crossStoreState.crossLastSuccessShop=slug;
 queueState.progressTicketId=mineId;queueState.queueNearAlertSettings=alerts;
 if(visible&&!Object.hasOwn(alerts,visible.id))alerts[visible.id]=0;
 routeState.view=pane;routeState.customerTab=customerTab;staffState.staffTab=staffTab;
 document.body.dataset.portal=pane;document.body.dataset.customerTab=pane==="customer"?customerTab:"";
 const scroll=window.scrollY;
 if(pane==="staff"){
   root.innerHTML=renderStaffWorkspace();
   enhanceStaffUI();
   // Keep the real menu visible, but clearly mark out-of-scope features.
   for(const b of root.querySelectorAll('[data-nav="staff"]')){
    if(!["queue"].includes(b.dataset.tab)){b.disabled=true;b.dataset.previewUnavailable="true";b.title="此功能不在叫號試用範圍";}
   }
   const more=root.querySelector(".staff-mobile-more");if(more)more.querySelector("summary").title="其他功能不在叫號試用範圍";
 }else if(pane==="customer"){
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
 window.scrollTo(0,scroll);
}
function call(ticket){
 if(!ticket||ticket.deleted_at||ticket.status!=="WAITING")return;
 save();const prior=current();if(prior)prior.status="PASSED";ticket.status="CALLED";render("已叫號 "+ticket.number+"，三端同步更新。");
}
function changeStatus(ticket,status){
 if(!ticket||ticket.deleted_at||ticket.status===status)return;
 const previous=ticket.status;save();if(status==="CALLED"){const prior=current();if(prior&&prior!==ticket)prior.status="PASSED"}
 ticket.status=status;if(status==="WAITING"&&["HOLD","PASSED"].includes(previous)){tickets=tickets.filter(t=>t!==ticket);tickets.push(ticket)}render("已更新 "+ticket.number+" 狀態。");
}
// Parent is the sole owner of ticket data; children send user intents only.
const staffActions=new Set(["call","call-selected","recall","undo-staff","set-queue-session","save-number-prefix","reset-serial","status","delete"]);
const customerActions=new Set(["hold-my-number","resume-my-number","cancel-my-number","queue-refresh","cross-refresh","cross-back","open-cross-ticket","take","save-queue-near-alert","customer-tab"]);
function command(source,el){
 const action=el.act,ticket=find(el.id);
 if(!(source==="staff"?staffActions:customerActions).has(action))return;
 if(action==="status"){if(["WAITING","HOLD","CALLED","PASSED","COMPLETED","CANCELLED"].includes(el.value))changeStatus(ticket,el.value);return}
 if(action==="delete"){if(ticket){save();ticket.deleted_at=el.checked?new Date().toISOString():null;render("已更新號碼牌顯示狀態。")}return}
 if(action==="customer-tab"){if(["home","queue","mine","progress"].includes(el.tab))setCustomerTab(el.tab);return}
 if(action==="call")call(waiting()[0]); else if(action==="call-selected")call(ticket);
 else if(action==="recall")render("已模擬再次叫號 "+(current()?.number||"")+"，不會傳送 LINE。");
 else if(action==="undo-staff"){const prev=history.pop();if(prev){tickets=prev.tickets;session=prev.session;mineId=prev.mineId;nextId=prev.nextId;Object.assign(tenant,prev.tenant);render("已還原上一步。")}}
 else if(action==="set-queue-session"){if(!["MORNING","AFTERNOON","EVENING","REST"].includes(el.sessionCode))return;save();session=el.sessionCode;render("已切換取號場次。")}
 else if(action==="hold-my-number"&&ticket?.own)changeStatus(ticket,"HOLD");
 else if(action==="resume-my-number"&&ticket?.own)changeStatus(ticket,"WAITING");
 else if(action==="cancel-my-number"&&ticket?.own)changeStatus(ticket,"CANCELLED");
 else if(action==="queue-refresh"||action==="cross-refresh")render("已同步最新試用進度。");
 else if(action==="cross-back")setCustomerTab("mine");
 else if(action==="open-cross-ticket"){const t=find(el.ticket);if(t?.own&&!t.deleted_at){mineId=t.id;setCustomerTab("progress")}}
 else if(action==="take"){
   const party=Number(el.party);
   if(session==="REST"||!Number.isInteger(party)||party<1||party>20||ownTickets().some(t=>["WAITING","HOLD","CALLED","ARRIVED","ADMITTED","SERVING"].includes(t.status)))return;
   save();const n=++tenant.queue_last_number;mineId="demo-new-"+nextId++;tickets.push(makeTicket(n,mineId,true,party));customerTab="progress";render("已取得新號碼 "+find(mineId).number+"。");
 }
 else if(action==="save-queue-near-alert"&&ticket?.own){alerts[ticket.id]=[0,3,5].includes(Number(el.threshold))?Number(el.threshold):0;render("已儲存模擬提醒設定，不會發送 LINE。")}
 else if(action==="save-number-prefix"){save();tenant.queue_prefix=String(el.prefix||"").slice(0,3);render("已儲存試用編號前綴。")}
 else if(action==="reset-serial"){save();tenant.queue_last_number=0;render("已重置試用流水號。")}
}
function intent(payload){send(parent,{type:"qm-preview-intent",payload})}
if(pane){
 root.hidden=false;document.body.dataset.portal=pane;
 window.addEventListener("message",event=>{
  if(event.origin!==location.origin||event.source!==parent||event.data?.type!=="qm-preview-state")return;
  const st=event.data.state;if(!st||!Array.isArray(st.tickets))return;
  const priorTab=customerTab;
  if(resetEpoch!==st.resetEpoch){resetEpoch=st.resetEpoch;staffHistoryState.staffHistoryDays=14;staffLayoutState.staffUiExpanded.clear();initializeStaffView();queueState.queuePartySize=2}
  ({tickets,session,mineId,nextId,alerts,customerTab,staffTab}=st);Object.assign(tenant,st.tenant);remoteCanUndo=st.canUndo;
  render();if(pane==="customer"&&priorTab!==customerTab)window.scrollTo(0,0);
 });
 document.addEventListener("click",event=>{
  const boardLink=event.target.closest("[data-preview-role]");
  if(boardLink){event.preventDefault();send(parent,{type:"qm-preview-jump",panel:"board-panel"});return}
  const customerHome=event.target.closest("[data-preview-customer-tab]");
  if(customerHome){event.preventDefault();intent({act:"customer-tab",tab:"home"});return}
  const nav=event.target.closest("[data-nav]");
  if(nav){event.preventDefault();if(!nav.disabled&&pane==="customer")intent({act:"customer-tab",tab:nav.dataset.tab});return}
  const el=event.target.closest("[data-act]");if(!el||el.disabled)return;
  event.preventDefault();const act=el.dataset.act;
  if(act==="noop-queue-session")return;
  if(act==="staff-show-more"&&pane==="staff"){const key=el.dataset.listKey;staffViewState.staffVisibleLimits.set(key,(staffViewState.staffVisibleLimits.get(key)||12)+12);render();return}
  if(act==="reset-serial"&&!confirm("重置試用流水號？既有號碼不變。"))return;
  intent({act,id:el.dataset.id,sessionCode:el.dataset.sessionCode,ticket:el.dataset.ticket,party:Number($("customer-queue-party")?.value||queueState.queuePartySize),threshold:Number($("queue-near-alert-threshold")?.value||0),prefix:$("prefix-queue")?.value||""});
 });
 document.addEventListener("input",event=>{
  if(event.target.id==="customer-queue-party"){
   const n=Number(event.target.value);queueState.queuePartySize=n;
   const b=root.querySelector('[data-act="take"]');if(b)b.disabled=session==="REST"||!Number.isInteger(n)||n<1||n>20;
  }
 });
 document.addEventListener("change",event=>{
  const el=event.target;
  if(el.id==="staff-history-days"){staffHistoryState.staffHistoryDays=Number(el.value);render()}
  else if(el.dataset.statusKind==="ticket")intent({act:"status",id:el.dataset.id,value:el.value});
  else if(el.dataset.deleteKind==="ticket")intent({act:"delete",id:el.dataset.id,checked:el.checked});
 });
 send(parent,{type:"qm-preview-ready"});
}else{
 document.body.dataset.previewShell="true";shell.hidden=false;
 window.addEventListener("message",event=>{
  if(event.origin!==location.origin)return;
  const source=event.source===staffFrame.contentWindow?"staff":event.source===customerFrame.contentWindow?"customer":"";
  if(event.source===board.contentWindow&&event.data?.type==="qm-board-ready"){sendBoard();return}
  if(!source)return;
  if(event.data?.type==="qm-preview-ready")send(event.source,{type:"qm-preview-state",state:snapshot()});
  else if(event.data?.type==="qm-preview-intent"&&event.data.payload)command(source,event.data.payload);
  else if(event.data?.type==="qm-preview-jump"){const panel=$("board-panel");panel.open=true;panel.scrollIntoView({block:"start",behavior:"smooth"})}
 });
 reset();
 for(const frame of [staffFrame,board,customerFrame]){
  frame.addEventListener("load",()=>{if(frame===board)sendBoard();else send(frame.contentWindow,{type:"qm-preview-state",state:snapshot()})});
  frame.src=frame.dataset.src;
 }
 $("reset-preview").addEventListener("click",reset);
 for(const link of shell.querySelectorAll(".preview-jumps a"))link.addEventListener("click",event=>{event.preventDefault();const panel=document.getElementById(link.hash.slice(1));panel.open=true;panel.scrollIntoView({block:"start",behavior:"smooth"})});
 let lastHeight=0;
 function reportSize(){const height=Math.ceil(shell.getBoundingClientRect().height);if(parent!==window&&height>0&&height!==lastHeight){lastHeight=height;send(parent,{type:"qm-queue-preview-height",height})}}
 new ResizeObserver(reportSize).observe(shell);reportSize();
}
