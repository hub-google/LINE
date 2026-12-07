import {btn,esc,taipei} from "./shared-ui.js";

const SPECIAL_DATE_PAGE_SIZE=12;
const specialDatePages=new WeakMap();
function adjacent(a,b){
 const before=Date.parse(a+"T12:00:00Z"),after=Date.parse(b+"T12:00:00Z");
 return Number.isFinite(before)&&after-before===86400000;
}
function groupedExceptions(exceptions){
 const result=[];
 for(const x of (exceptions||[]).slice().sort((a,b)=>a.date.localeCompare(b.date))){
  const signature=JSON.stringify([x.mode,x.template_key,x.windows,x.note]);
  const prev=result[result.length-1];
  if(prev&&prev.signature===signature&&adjacent(prev.end,x.date)){prev.end=x.date;continue;}
  result.push({...x,start:x.date,end:x.date,signature});
 }
 return result;
}
function specialDatePage(exceptions,today,requestedPage){
 const groups=groupedExceptions(exceptions);
 // Keep active ranges intact and show today's and future changes before recent history.
 const ordered=[...groups.filter(x=>x.end>=today),...groups.filter(x=>x.end<today).reverse()];
 const total=ordered.length;
 const pageCount=Math.max(1,Math.ceil(total/SPECIAL_DATE_PAGE_SIZE));
 const page=Math.min(pageCount,Math.max(1,Number.isInteger(requestedPage)?requestedPage:1));
 return {page,pageCount,total,rows:ordered.slice((page-1)*SPECIAL_DATE_PAGE_SIZE,page*SPECIAL_DATE_PAGE_SIZE)};
}
export function specialDateList(config,requestedPage=specialDatePages.get(config)){
 const {page,pageCount,total,rows}=specialDatePage(config.exceptions,taipei(),requestedPage);
 specialDatePages.set(config,page);
 if(!total)return '<p class="muted">目前沒有設定特殊日期。</p>';
 return rows.map(x=>'<div class="listline"><span><strong>'+esc(x.start)+(x.end!==x.start?'～'+esc(x.end):"")+'</strong><div class="small">'+
   esc(x.mode==="CLOSED"?"公休（0 場）":"臨時營業（"+(x.windows?.length||config.templates?.[x.template_key]?.length||0)+" 場）")+
   (x.note?' · '+esc(x.note):"")+'</div></span>'+
   btn("編輯","schedule-special-edit","outline",'data-start="'+esc(x.start)+'" data-end="'+esc(x.end)+'"')+
   btn("移除此設定","schedule-special-remove","outline",'data-start="'+esc(x.start)+'" data-end="'+esc(x.end)+'"')+'</div>').join("")+
  (pageCount>1?'<div class="staff-actionbar" role="group" aria-label="特殊日期分頁">'+
   btn("上一頁","schedule-special-page","outline",'data-page="'+(page-1)+'"'+(page===1?' disabled':''))+
   '<span id="schedule-special-page-status" class="small" tabindex="-1">第 '+page+' / '+pageCount+' 頁・共 '+total+' 組</span>'+
   btn("下一頁","schedule-special-page","outline",'data-page="'+(page+1)+'"'+(page===pageCount?' disabled':''))+'</div>':"");
}
export function changeSpecialDatePage(config,requestedPage){
 const list=document.getElementById("schedule-special-list");
 if(!config||!list)return;
 // Replace only the list, preserving even uncommitted input elsewhere in the editor.
 list.innerHTML=specialDateList(config,requestedPage);
 document.getElementById("schedule-special-page-status")?.focus({preventScroll:true});
}
