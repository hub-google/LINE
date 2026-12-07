// Personal checkout summary and its next/submit controls share one renderer.
// Updating this small region must not replace the editor or interrupt typing.
import {btn,esc} from "./shared-ui.js";
import {normalizeTaiwanPhone} from "./tw-phone.js";
import {pickupCartAmount,pickupCartCount,pickupChosen,pickupEntries} from "./pickup-upgrades.js";
import {currentPickupCoupon,pickupCouponCode} from "./pickup-coupons.js";

const money=n=>"NT$ "+Number(n||0).toLocaleString("zh-TW",{maximumFractionDigits:2});
const checkoutFields={
 "pickup-note":{key:"note"},
 "pickup-customer-phone":{key:"phone",digits:10},
 "pickup-customer-local":{key:"phoneLocal",digits:8}
};

export function pickupContactPhone(state){
 return state.phoneType==="landline"?state.phoneArea+state.phoneLocal:state.phone;
}

export function renderIndividualPickupCheckout(state){
 const data=state.customer,items=data?.items||[];
 const immediate=state.method==="immediate";
 if(!state.confirming)return btn("下一步：確認訂單內容","pickup-review","primary full",
   (!pickupCartCount(state.cart)||(immediate&&data?.settings?.open_now===false)||(!immediate&&!state.slot))?"disabled":"");
 const total=pickupCartAmount(state.cart,items);
 const coupon=currentPickupCoupon(total),couponNeedsReview=!!pickupCouponCode()&&!coupon;
 return '<div class="inset" role="group" aria-label="確認訂餐內容"><strong>請核對送出前的訂餐內容</strong>'+
   '<p>聯絡電話：'+esc(normalizeTaiwanPhone(pickupContactPhone(state)))+'</p>'+
   '<p>預計取餐：'+(immediate?'立即取餐（以店家接單為準）':esc(state.day)+' '+esc(state.slot))+'</p>'+
   '<p>餐點：'+pickupEntries(state.cart).map(line=>{
    const item=items.find(x=>x.id===line.id);
    const specs=pickupChosen(item,line.options).map(x=>x.choice_name);
    return esc(item?.name||"餐點")+esc(specs.length?"（"+specs.join("／")+"）":"")+' × '+esc(line.qty);
   }).join('、')+'</p>'+
   '<p>餐點小計：'+money(total)+'</p>'+
   (coupon?'<p>優惠折抵（'+esc(coupon.code)+'）：−'+money(coupon.discount)+'</p>':'')+
   (couponNeedsReview?'<p class="alert">請重新套用優惠碼，確認折抵金額後再下單。</p>':
     '<p><strong>預計應付：'+money(coupon?coupon.estimated_payable:total)+'</strong></p>'+
     '<p class="small">送出時以店家菜單價格及優惠條件重新核對。</p>')+
   '<p>備註：'+esc(state.note||'無')+'</p><div class="staff-actionbar">'+
   btn("返回修改","pickup-review-back","outline")+btn("確定送出訂單","pickup-submit","primary",couponNeedsReview?"disabled":"")+'</div></div>';
}

export function updatePickupCheckoutField(state,input){
 if(typeof input?.value!=="string"||!Object.hasOwn(checkoutFields,input.id))return;
 const field=checkoutFields[input.id];
 const value=field.digits?input.value.replace(/\D/g,"").slice(0,field.digits):input.value;
 if(input.value!==value)input.value=value;
 if(state[field.key]===value)return;
 state[field.key]=value;
 if(!state.confirming)return;
 state.confirming=false;
 const panel=input.closest(".content")?.querySelector("[data-pickup-review-controls]");
 if(panel)panel.innerHTML='<p class="small" role="status">訂餐內容已修改，請重新確認。</p>'+renderIndividualPickupCheckout(state);
}
