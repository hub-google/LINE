// A held ticket is not rewritten here. The existing call RPC remains authoritative
// about whether it has expired and where it rejoins the queue.
export function queueCallAvailability(tickets,now=Date.now()){
 const due=new Set();
 let waiting=false,nextExpiry=null;
 for(const ticket of tickets){
  if(ticket.status==="WAITING"){waiting=true;continue;}
  if(ticket.status!=="HOLD"||!ticket.hold_until)continue;
  const expiry=Date.parse(ticket.hold_until);
  if(!Number.isFinite(expiry))continue;
  if(expiry<=now)due.add(ticket.id);
  else if(nextExpiry===null||expiry<nextExpiry)nextExpiry=expiry;
 }
 return {hasEligible:waiting||due.size>0,due,nextExpiry};
}

let holdRefreshTimer=null;
export function scheduleQueueHoldRefresh(refresh){
 if(holdRefreshTimer!==null)clearTimeout(holdRefreshTimer);
 holdRefreshTimer=null;
 const markers=[...document.querySelectorAll("[data-queue-hold-refresh],[data-queue-scope-refresh]")];
 const next=Math.min(...markers.map(marker=>Number(marker.dataset.queueHoldRefresh||marker.dataset.queueScopeRefresh)).filter(value=>Number.isFinite(value)&&value>0));
 if(!Number.isFinite(next)||next<=0)return;
 // Use one local wake-up for the next visible deadline. No polling or database calls.
 holdRefreshTimer=setTimeout(()=>{
  holdRefreshTimer=null;
  if(markers.some(marker=>marker.isConnected))refresh();
 },Math.max(1,Math.min(next-Date.now(),2147483647)));
}
