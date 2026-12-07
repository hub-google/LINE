import {authState} from "../state/authState.js";
import {routeState} from "../state/routeState.js";
import {staffState} from "../state/staffState.js";
import {rpc} from "../data-loading.js";
import {render} from "../staff-layout.js";

const orderHistoryFilters=new Set(["all","active","closed"]);
const initial=Object.freeze({filter:"closed",page:1,status:"idle",data:null});
let activeRequest=null;

function historyScope(){
 const actor=authState.session?.user,tenant=staffState.staff?.tenant;
 if(routeState.view!=="staff"||staffState.staffTab!=="orders"||!routeState.slug||!actor?.id||actor.is_anonymous||!tenant)return "";
 return JSON.stringify([routeState.slug,tenant.slug||"",actor.id,staffState.staff.role]);
}

export function pickupOrderHistory(){
 const scope=historyScope();
 return scope&&activeRequest?.scope===scope?activeRequest:initial;
}

export async function loadPickupOrderHistory({filter,page,initialRender=true}={}){
 const scope=historyScope();
 if(!scope)return;
 const selection=pickupOrderHistory();
 const requestedFilter=filter??selection.filter,requestedPage=page??selection.page;
 if(!orderHistoryFilters.has(requestedFilter)||!Number.isInteger(requestedPage)||requestedPage<1)return;
 const request={scope,filter:requestedFilter,page:requestedPage,status:"loading",data:null};
 activeRequest=request;
 if(initialRender)render();
 try{
  const result=await rpc("so_pickup_history",{p_slug:routeState.slug,p_page:requestedPage,p_filter:requestedFilter});
  if(activeRequest!==request||historyScope()!==scope)return;
  if(!Array.isArray(result?.orders)||!Number.isInteger(result.total)||result.total<0||
    result.page!==requestedPage||!Number.isInteger(result.page_size)||result.page_size<1)throw Error("讀取到不完整的歷史訂單");
  request.data=result;
  request.status="ready";
 }catch(error){
  if(activeRequest!==request||historyScope()!==scope)return;
  request.status="error";
 }finally{
  if(activeRequest===request&&historyScope()===scope)render();
 }
}
