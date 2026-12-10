import {createStoreLiveSync} from "../../store-live-sync.js";
import {safeMerchantLogoUrl} from "../../shared-customer-links.js";
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from "../../public-config.js";
import {createClient} from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const $=id=>document.getElementById(id);
const slug=new URLSearchParams(location.search).get("merchant")||"";
const valid=/^[a-z0-9][a-z0-9-]{2,39}$/.test(slug);
$("shop-home-link").href=valid?"./?view=customer&merchant="+encodeURIComponent(slug)+"&tab=home":"./home.html";
const preview=new URLSearchParams(location.search).get("preview")==="queue"&&parent!==window;
const client=preview?null:createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{
 auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
});
let sync=null,lastSuccess=null,boardState="loading",refreshRequest=0;
const clock=(at=new Date())=>new Intl.DateTimeFormat("zh-TW",{timeZone:"Asia/Taipei",hour:"2-digit",minute:"2-digit",hour12:false}).format(at);
$("clock").textContent=clock();setInterval(()=>$("clock").textContent=clock(),1000);
const renderList=(node,orders,empty)=>{
 node.replaceChildren();
 if(!orders?.length){const el=document.createElement("p");el.className="empty";el.textContent=empty;node.append(el);return;}
 for(const x of orders){
   const c=document.createElement("div");c.className="num";
   const number=document.createElement("strong");number.textContent=String(x.number||"—");
   const time=document.createElement("small");time.textContent="約定取餐："+String(x.pickup_time||"—");
   c.append(number,time);node.append(c);
 }
};
function modeLabel(mode){
 $("sync-mode").textContent=boardState==="closed"?"已停止同步":
  boardState==="stale"?(lastSuccess?"顯示上次資料":"暫時無法同步"):
  mode==="realtime"?"訂單變動即時更新":"每 5 秒備援同步";
}
function showStaleBoard(){
 boardState="stale";
 modeLabel(sync?.mode);
 $("health").textContent=lastSuccess?"目前無法更新，畫面為 "+clock(lastSuccess)+" 上次成功同步的資料。請勿以舊號判斷取餐。":
  "目前無法讀取取餐進度，恢復連線後會再更新。";
}
function stopUnavailableBoard(){
 boardState="closed";lastSuccess=null;
 sync?.stop();
 modeLabel(sync?.mode);
 $("shop").textContent="取餐看板未開放";
 $("logo").hidden=true;$("logo").removeAttribute("src");
 document.documentElement.style.removeProperty("--accent");
 renderList($("ready"),[],"暫停顯示");
 renderList($("preparing"),[],"暫停顯示");
 $("pending").textContent="";
 $("health").textContent="門市目前未開放取餐看板，請向店家確認網址。";
}
async function refresh(){
 if(!valid||boardState==="closed")return;
 const request=++refreshRequest;
 try{
  const {data,error}=await client.rpc("so_pickup_public_board",{p_slug:slug});
  if(request!==refreshRequest||boardState==="closed")return;
  if(error){
    // The existing public RPC returns this only for a missing/inactive store.
    // A temporary transport failure must remain reconnectable.
    if(error.code==="22023"&&String(error.message||"").trim()==="找不到門市"){stopUnavailableBoard();return;}
    throw error;
  }
  if(!data?.store?.name||!Array.isArray(data.ready)||!Array.isArray(data.preparing))throw Error("未收到完整取餐看板資料");
  boardState="ready";lastSuccess=new Date();
  modeLabel(sync?.mode);
  $("shop").textContent=String(data.store.name);
  const accent=String(data.store.accent||"");
  if(/^#[0-9a-f]{6}$/i.test(accent))document.documentElement.style.setProperty("--accent",accent);
  const logo=safeMerchantLogoUrl(data.store.logo_url);
  if(logo){$("logo").src=logo;$("logo").hidden=false}else $("logo").hidden=true;
  renderList($("ready"),data.ready,"目前沒有可取餐的訂單");
  renderList($("preparing"),data.preparing,"目前沒有製作中的訂單");
  $("pending").textContent=Number(data.pending_count||0)>0?"另有 "+Number(data.pending_count)+" 筆待接單，請查看自己的取餐進度":"";
  $("health").textContent="已同步："+clock(lastSuccess)+"。本看板不顯示姓名、電話與餐點內容。";
 }catch(error){
  if(request!==refreshRequest||boardState==="closed")return;
  showStaleBoard();
 }
}
if(preview){
 $("shop-home-link").removeAttribute("href");
 $("sync-mode").textContent="模擬資料・同步更新";
 window.addEventListener("message",e=>{
  if(e.origin!==location.origin||e.source!==parent||e.data?.type!=="qm-pickup-preview")return;
  const d=e.data;$("shop").textContent=d.shop||"示範早餐店";
  renderList($("ready"),d.ready,"目前沒有可取餐的訂單");
  renderList($("preparing"),d.preparing,"目前沒有製作中的訂單");
  $("pending").textContent=d.pending?"另有 "+d.pending+" 筆待接單":"";
  $("health").textContent="模擬資料已同步，不連接正式門市。";
 });
 parent.postMessage({type:"qm-board-ready"},location.origin);
}else if(valid){
 void refresh();
 sync=createStoreLiveSync({client,slug,refresh,onModeChange:modeLabel,fallbackMs:5000,reconcileMs:60000});
 sync.start();
 window.addEventListener("offline",()=>{
  if(boardState==="closed")return;
  refreshRequest++; // A read already underway cannot make offline data look live.
  showStaleBoard();
 });
}else {$("shop").textContent="門市網址無效";$("health").textContent="請確認網址中的 merchant 參數";}
$("fullscreen").addEventListener("click",()=>{
 if(document.fullscreenElement)void document.exitFullscreen?.();else void document.documentElement.requestFullscreen?.();
});
