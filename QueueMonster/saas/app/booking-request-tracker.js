// Keep pending retry IDs per verified customer and exact intent, not just the last submit.
export const bookingRetryStorageKey="line-saas-customer-booking-submission-v2";
export const pickupOrderRetryStorageKey="line-saas-customer-pickup-order-submission-v1";
const legacyBookingKey="line-saas-customer-booking-submission-v1";
const lifetime=24*60*60*1000;
const maxPending=64;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isCurrent=(entry,t)=>typeof entry?.id==="string"&&uuid.test(entry.id)&&
 Number.isFinite(entry.createdAt)&&t>=entry.createdAt&&t-entry.createdAt<lifetime;

export function createBookingRequestTracker(storage=()=>sessionStorage,options={}){
 return createCustomerRequestTracker(storage,options,{key:bookingRetryStorageKey,legacyKey:legacyBookingKey,label:"預約"});
}
export function createPickupOrderRequestTracker(storage=()=>sessionStorage,options={}){
 return createCustomerRequestTracker(storage,options,{key:pickupOrderRetryStorageKey,label:"點餐"});
}
function createCustomerRequestTracker(storage,{now=()=>Date.now(),crypt=globalThis.crypto},{key,legacyKey,label}){
 let pending={};
 function read(key){
  try{return JSON.parse(storage().getItem(key)||"null");}catch(_){return null;}
 }
 function remove(key){
  try{storage().removeItem(key);}catch(_){/* Storage may be unavailable. */}
 }
 function current(t){
  const saved={...read(key),...pending};
  return Object.fromEntries(Object.entries(saved).filter(([hash,entry])=>/^[0-9a-f]{64}$/.test(hash)&&isCurrent(entry,t)));
 }
 function persist(entries){
  pending=entries;
  try{storage().setItem(key,JSON.stringify(entries));return true;}
  catch(_){return false;}
 }
 async function intentKey(serialized,identity){
  if(!identity)throw Error("請先完成 LINE 身分驗證。");
  if(!crypt?.randomUUID||!crypt.subtle)throw Error("瀏覽器不支援安全"+label+"識別，請更新瀏覽器。");
  const data=new TextEncoder().encode(JSON.stringify([identity,serialized]));
  const digest=await crypt.subtle.digest("SHA-256",data);
  return Array.from(new globalThis.Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
 }
 // Hash first; decide synchronously whether to reserve a new ID immediately before dispatch.
 async function prepare(details,identity){
  const old=JSON.stringify(details);
  const hash=await intentKey(old,identity);
  return (allowNew=true)=>{
   const t=now(),entries=current(t);
   if(entries[hash])return entries[hash].id;
   if(!allowNew)return null;
   const legacy=legacyKey?read(legacyKey):null;
   const compatible=isCurrent(legacy,t)&&legacy.fingerprint===old;
   if(legacy&&!isCurrent(legacy,t))remove(legacyKey);
   if(!compatible&&Object.keys(entries).length>=maxPending)
    throw Error("未確認的"+label+"請求過多，請先到「我的紀錄」確認，再重試原有"+label+"。");
   const entry=compatible?{id:legacy.id,createdAt:legacy.createdAt}:{id:crypt.randomUUID(),createdAt:t};
   entries[hash]=entry;
   // Never persist new raw names or contact numbers. Remove legacy data only when its ID is safe.
   if(persist(entries)&&compatible)remove(legacyKey);
   return entry.id;
  };
 }
 return {
  async existingIdFor(details,identity){
   const hash=await intentKey(JSON.stringify(details),identity);
   // Read only; never mint a request ID merely because checkout is blocked.
   return current(now())[hash]?.id||null;
  },
  async idFor(details,identity){
   return (await prepare(details,identity))();
  },
  prepareIdForDispatch:prepare,
  clear(id){
   const entries=current(now());
   persist(Object.fromEntries(Object.entries(entries).filter(([,entry])=>entry.id!==id)));
   if(legacyKey&&read(legacyKey)?.id===id)remove(legacyKey);
  }
 };
}
