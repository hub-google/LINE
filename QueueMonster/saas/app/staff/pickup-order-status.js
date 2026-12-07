import {authState} from "../state/authState.js";
import {routeState} from "../state/routeState.js";
import {staffState} from "../state/staffState.js";
import {act,rpc} from "../data-loading.js";
import {pickupStatusLabel} from "../customer-service-status.js";

const pickupOrderConflict="訂單狀態已被其他店員更新，請重新整理";

export async function updateStaffPickupOrder(state,refresh,{id,desired,expected}){
 const merchant=routeState.slug,actor=authState.session?.user?.id,role=staffState.staff?.role;
 function currentStaffOrderScope(){
  return routeState.view==="staff"&&staffState.staffTab==="orders"&&merchant===routeState.slug&&
   actor===authState.session?.user?.id&&role===staffState.staff?.role;
 }
 if(!id||desired===expected||!merchant||!actor||!currentStaffOrderScope()||!state.staff||state.staff.can_update===false)return;
 if(["REJECTED","CANCELLED"].includes(desired)&&!confirm("確定要取消這筆訂單？"))return;
 if(desired==="PICKED_UP"&&!confirm("確認顧客已領取這筆訂單？"))return;
 await act(async()=>{
  try{
   await rpc("so_pickup_update",{p_slug:merchant,p_order_id:id,p_expected:expected,p_status:desired});
  }catch(error){
   if(error?.message?.trim()!==pickupOrderConflict||!currentStaffOrderScope())throw error;
   // Refresh only the existing order data, never replay a rejected change.
   state.staff=null;
   await refresh();
   if(!currentStaffOrderScope())throw error;
   if(!state.staff||state.staffSlug!==merchant)
    throw Error("訂單狀態已被其他店員更新，原操作未執行。尚未取得最新狀態，請重新讀取取餐訂單。");
   throw Error("訂單狀態已被其他店員更新，原操作未執行。清單已更新，請依最新狀態操作。");
  }
  return "訂單狀態已更新為："+pickupStatusLabel(desired);
 });
}
