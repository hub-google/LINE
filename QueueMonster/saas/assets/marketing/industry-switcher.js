// Four scenes, one public experience. Loaded frames retain their independent local state.
(()=>{
 const root=document.getElementById("industry-switcher"),host=document.getElementById("experience-frames");
 if(!root||!host)return;
 const tabs=[...root.querySelectorAll("[data-industry]")];
 const descriptions={
 repair:["現場與線上同步叫號","店家一鍵叫號，電視看板與顧客手機同步更新。"],
 breakfast:["線上點餐與取餐","顧客送出訂單，店家接單並更新取餐進度。"],
 salon:["線上預約與報到","顧客預約時段，店家管理報到與服務紀錄。"],
 clinic:["分診間預約與叫號","各診間獨立叫號；報到後連動候診進度。"]};
 const original=host.querySelector("iframe"),src=new URL(original.dataset.src,location.href);
 function choose(key,focus=false){
  if(!Object.hasOwn(descriptions,key))return;
  tabs.forEach(t=>{const yes=t.dataset.industry===key;t.setAttribute("aria-selected",String(yes));t.tabIndex=yes?0:-1;if(yes&&focus)t.focus()});
  root.dataset.industryCurrent=key;
  root.querySelector("#qm-industry-panel").setAttribute("aria-labelledby","qm-industry-"+key);
  document.getElementById("experience-title").textContent=descriptions[key][0];
  document.getElementById("experience-description").textContent=descriptions[key][1];
  let frame=host.querySelector('[data-experience="'+key+'"]');
  if(!frame){frame=document.createElement("iframe");frame.dataset.experience=key;frame.title=descriptions[key][0]+"體驗";frame.allowFullscreen=true;host.append(frame)}
  for(const el of host.querySelectorAll("iframe"))el.hidden=el!==frame;
  if(!frame.getAttribute("src")){const u=new URL(src);u.searchParams.set("scene",key);u.searchParams.set("embed","1");frame.src=u.href}
  const u=new URL(location.href);u.searchParams.set("scene",key);history.replaceState(null,"",u.pathname+u.search+u.hash);
 }
 window.addEventListener("message",e=>{if(e.origin!==location.origin||e.data?.type!=="qm-queue-preview-height")return;const frame=[...host.querySelectorAll("iframe")].find(x=>x.contentWindow===e.source);const n=Number(e.data.height);if(frame&&Number.isFinite(n)&&n>=300&&n<=20000)frame.style.height=n+"px"});
 tabs.forEach((t,i)=>{t.addEventListener("click",()=>choose(t.dataset.industry));t.addEventListener("keydown",e=>{if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key))return;e.preventDefault();choose(tabs[e.key==="Home"?0:e.key==="End"?tabs.length-1:(i+(["ArrowRight","ArrowDown"].includes(e.key)?1:-1)+tabs.length)%tabs.length].dataset.industry,true)})});
 const scene=new URLSearchParams(location.search).get("scene");choose(Object.hasOwn(descriptions,scene)?scene:"repair");
})();