import {authState} from "../state/authState.js";
import {routeState} from "../state/routeState.js";
import {staffState} from "../state/staffState.js";
import {authReady,btn,esc} from "../shared-ui.js";

const customerBookPageSize=40;
const customerBookManagerRoles=["OWNER","MANAGER","PLATFORM"];
let customerBookPageScope="",customerBookPage=1;

function currentCustomerBookPage(rows){
 const merchant=JSON.stringify([routeState.slug,authState.session?.user?.id,staffState.staff?.role]);
 if(customerBookPageScope!==merchant){customerBookPageScope=merchant;customerBookPage=1;}
 const pages=Math.max(1,Math.ceil(rows.length/customerBookPageSize));
 customerBookPage=Math.min(customerBookPage,pages);
 return pages;
}

function renderCustomerBookRows(rows){
 const pages=currentCustomerBookPage(rows),start=(customerBookPage-1)*customerBookPageSize;
 const table=rows.slice(start,start+customerBookPageSize).map(x=>{
   const name=esc(x.name||"LINE 顧客");
   return '<tr><td>'+name+'</td><td><a class="customer-history-link" href="#customer-history" data-customer-history-id="'+
     esc(x.id)+'" aria-label="查看 '+name+' 的所有歷史預約">'+esc(x.bookings)+' 筆</a></td><td>'+
     esc(x.orders||0)+'</td><td>NT$ '+esc(Number(x.order_amount||0).toLocaleString("zh-TW"))+
     '</td><td>'+esc(x.no_shows)+'</td><td>'+esc(x.block_new_bookings?"禁止新預約":x.blacklisted?"觀察名單":"正常")+'</td></tr>';
 }).join("");
 return '<p class="small" id="customer-book-range" tabindex="-1">已載入 '+esc(rows.length)+' 位顧客，目前顯示第 '+
  esc(start+1)+'～'+esc(Math.min(start+customerBookPageSize,rows.length))+' 位（'+esc(customerBookPage)+' / '+esc(pages)+' 頁）。</p>'+
  (pages>1?'<div class="staff-actionbar" role="group" aria-label="顧客簿分頁">'+
   btn("上一頁顧客","customer-book-prev","outline",customerBookPage<=1?"disabled":"")+
   btn("下一頁顧客","customer-book-next","outline",customerBookPage>=pages?"disabled":"")+'</div>':"")+
  '<div class="scroll"><table class="rows"><tr><th>顧客</th><th>歷史預約</th><th>有效訂單</th><th>訂餐金額</th><th>未到店</th><th>狀態</th></tr>'+table+'</table></div>';
}

export function renderStaffCustomerBookTable(){
 return '<div id="staff-customer-book-table">'+renderCustomerBookRows(staffState.staffCustomerBook)+'</div>';
}

export function turnCustomerBookPage(action){
 if(!["customer-book-prev","customer-book-next"].includes(action))return false;
 if(routeState.view!=="staff"||staffState.staffTab!=="customers"||!authReady()||!customerBookManagerRoles.includes(staffState.staff?.role))return true;
 const panel=document.getElementById("staff-customer-book-table");
 const rows=staffState.staffCustomerBook;
 if(!panel||!rows.length)return true;
 const pages=currentCustomerBookPage(rows),target=customerBookPage+(action==="customer-book-next"?1:-1);
 if(target<1||target>pages)return true;
 customerBookPage=target;
 // Replace only rows and pagination; pending customer flag and notes inputs stay in place.
 panel.innerHTML=renderCustomerBookRows(rows);
 document.getElementById("customer-book-range")?.focus({preventScroll:true});
 return true;
}
