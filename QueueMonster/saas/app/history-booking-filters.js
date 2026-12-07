import {authState} from "./state/authState.js";
import {routeState} from "./state/routeState.js";
import {staffHistoryState} from "./state/staffHistoryState.js";
import {staffState} from "./state/staffState.js";

export const historyDefaultFilters=Object.freeze({p_search:"",p_date_from:null,p_date_to:null,p_status:"ALL",p_deleted:"active"});
const filterFields={p_search:"historical-booking-search",p_date_from:"historical-booking-from",
 p_date_to:"historical-booking-to",p_status:"historical-booking-status",p_deleted:"historical-booking-deleted"};
const filterIds=new Set(Object.values(filterFields));

export function historyFilterDraft(){
 return staffHistoryState.historicalBookingDraft||historyDefaultFilters;
}
export function readHistoryFilterDraft(){
 const read=id=>document.getElementById(id)?.value.trim();
 return Object.fromEntries(Object.entries(filterFields).map(([key,id])=>[key,read(id)||historyDefaultFilters[key]]));
}
function sameHistoryFilters(a,b){
 return Object.keys(filterFields).every(key=>a[key]===b[key]);
}
export function historyBookingScope(){
 const actor=authState.session?.user;
 if(routeState.view!=="staff"||staffState.staffTab!=="bookings"||!routeState.slug||!staffState.staff?.tenant||!actor?.id||actor.is_anonymous)return "";
 return JSON.stringify([routeState.slug,staffState.staff.tenant.slug||"",actor.id,staffState.staff.role]);
}
export function historyBookingReceipt(){
 const receipt=staffHistoryState.historicalBookingReceipt;
 return receipt&&receipt.scope===historyBookingScope()?receipt:null;
}
export function historyNeedsSearch(filters=historyFilterDraft()){
 const query=staffHistoryState.historicalBookingLoading?staffHistoryState.historicalBookingFilters:historyBookingReceipt()?.query;
 return !!query&&!sameHistoryFilters(query,filters);
}
export function readyHistoryBookingReceipt(){
 const receipt=historyBookingReceipt();
 if(staffHistoryState.historicalBookingLoading||!receipt||historyNeedsSearch(readHistoryFilterDraft()))return null;
 return receipt;
}
export function trackHistoryFilterInput(el){
 if(!filterIds.has(el?.id))return;
 staffHistoryState.historicalBookingDraft=readHistoryFilterDraft();
 const changed=historyNeedsSearch();
 const results=document.getElementById("historical-booking-results");
 if(results)results.hidden=changed;
 const download=document.querySelector('button[data-act="historical-export"]');
 if(download)download.disabled=changed||staffHistoryState.historicalBookingLoading;
 const hint=document.getElementById("historical-booking-filter-hint");
 if(hint)hint.hidden=!changed;
}
