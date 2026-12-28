/* Customer address, checkout, review and document presentation. Private account
   data is kept in the session memory, not the browser's persistent storage. */
(function(root){
'use strict';
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(v)||0);
const date=v=>v?new Date(v).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}):'';
const orderNo=n=>'GT-'+String(n).padStart(6,'0');
const pretty=s=>String(s||'').replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
function paymentName(s){return s==='cod'?'Cash on delivery':s==='upi_manual'?'UPI (seller verified)':s==='razorpay'?'Online · Razorpay':'Seller recorded'}
function progressHTML(status,request=false){
 const steps=request?['Received','Reviewing','Quoted','Order confirmed']:['Confirmed','Packing','Shipped','Delivered'];
 const map=request?{received:0,reviewing:1,quoted:2,closed:3}:{confirmed:0,packing:1,shipped:2,delivered:3};
 const current=map[status];
 if(status==='cancelled')return '<div class="order-progress cancelled" role="status"><strong>Order cancelled</strong><span>The seller has cancelled this '+(request?'request':'order')+'. Contact G-store for help.</span></div>';
 return '<ol class="order-progress" aria-label="'+(request?'Request':'Order')+' progress">'+steps.map((s,i)=>'<li class="'+(i<current?'complete ':i===current?'current ':'')+'"><span class="progress-dot" aria-hidden="true">'+(i<current?'✓':String(i+1))+'</span><span>'+E(s)+'</span></li>').join('')+'</ol>';
}
function addressData(d){
 const coord=v=>v===''||v==null?null:Number(v);
 return {recipient:String(d.recipient||'').trim(),phone:String(d.phone||'').trim(),address:String(d.address||'').trim(),city:String(d.city||'').trim(),state:String(d.state||'').trim(),pin:String(d.pin||'').trim(),lat:coord(d.lat),lng:coord(d.lng)};
}
function addressError(a,required=false){
 if(a.pin&&!/^[1-9][0-9]{5}$/.test(a.pin))return 'Enter a valid six-digit India PIN.';
 if(a.phone&&(!/^[+]?[0-9 ()-]{7,20}$/.test(a.phone)||a.phone.replace(/\D/g,'').length<7||a.phone.replace(/\D/g,'').length>15))return 'Enter a valid delivery phone.';
 if((a.lat===null)!==(a.lng===null)||a.lat!==null&&(!Number.isFinite(a.lat)||!Number.isFinite(a.lng)||Math.abs(a.lat)>90||Math.abs(a.lng)>180))return 'Choose valid map coordinates or clear the map pin.';
 if(required&&(!a.pin||a.recipient.length<2||!a.phone||a.address.length<5||a.city.length<2||a.state.length<2))return 'Complete the recipient, phone, street, city, state and PIN.';
 return '';
}
function profilePatch(a){return {delivery_recipient:a.recipient,delivery_phone:a.phone,delivery_address:a.address,delivery_city:a.city,delivery_state:a.state,delivery_pin:a.pin,delivery_lat:a.lat,delivery_lng:a.lng}}
function fields(a={},required=false){
 const req=required?' required':'';
 const val=k=>E(a['delivery_'+k]??'');
 return '<div class="delivery-fields"><label>Recipient name<input name="recipient" autocomplete="shipping name" maxlength="120" value="'+E(a.delivery_recipient||a.display_name||'')+'"'+req+'></label><label>Delivery phone<input name="phone" type="tel" autocomplete="shipping tel" maxlength="20" value="'+val('phone')+'"'+req+'></label><label class="address-wide">House, building and street<textarea name="address" autocomplete="shipping street-address" maxlength="350" rows="2"'+req+'>'+val('address')+'</textarea></label><label>City / district<input name="city" autocomplete="shipping address-level2" maxlength="100" value="'+val('city')+'"'+req+'></label><label>State<input name="state" autocomplete="shipping address-level1" maxlength="100" value="'+val('state')+'"'+req+'></label><label>Delivery PIN<input name="pin" autocomplete="shipping postal-code" maxlength="6" pattern="[1-9][0-9]{5}" inputmode="numeric" value="'+val('pin')+'"'+req+'></label></div><div class="address-pin"><details class="address-coordinate-fields"><summary>Enter coordinates manually</summary><div class="delivery-fields"><label>Latitude<input name="lat" type="number" step="any" min="-90" max="90" value="'+val('lat')+'"></label><label>Longitude<input name="lng" type="number" step="any" min="-180" max="180" value="'+val('lng')+'"></label></div></details><div><strong>Map pin (optional)</strong><p class="form-note" data-pin-message>'+((a.delivery_lat!=null&&a.delivery_lng!=null)?'Map coordinates saved.':'Attach your current location to help the seller find your address.')+'</p></div><div class="address-pin-actions"><button type="button" class="chip" data-cloud="locate-address">Use current location</button><button type="button" class="chip" data-cloud="clear-address-pin">Clear pin</button></div></div>';
}
function deliveryResult(r){
 if(r?.eligible===true){const min=Number(r.min_days),max=Number(r.max_days);return {ok:true,dates:[],message:'Delivery available · estimated '+(min===max?min:min+'–'+max)+' day'+(max===1?'':'s')+'. Final date and shipping confirmed by the store.'};}
 return {ok:false,dates:[],message:'Delivery is not currently confirmed for this PIN and gift selection.'};
}
function reviewHTML(r){
 if(!r)return '<p class="muted">Loading verified reviews…</p>';
 if(r.error)return '<p class="muted">Reviews could not be loaded. Check again later.</p>';
 if(!r.count)return '<p>No verified customer reviews yet.</p>';
 return '<div class="review-score"><strong>'+E(r.average)+' / 5</strong><span class="review-stars" aria-hidden="true">★★★★★</span><small>'+E(r.count)+' verified reviews</small></div>'+r.reviews.map(v=>'<article class="customer-review"><div><span class="review-stars" aria-label="'+E(v.rating)+' out of 5">'+('★'.repeat(v.rating)+'☆'.repeat(5-v.rating))+'</span><span class="review-verified">Verified purchase</span><small>'+E(date(v.date))+'</small></div><p>'+E(v.text)+'</p></article>').join('');
}
function upiPaymentHTML(o){
 if(o.payment_method!=='upi_manual'||o.payment!=='unpaid'||o.status==='cancelled'||!(Number(o.total)>0))return '';
 const claim=o.upi_submission;
 if(claim?.status==='pending')return '<p class="tracking-reference">Payment reference '+E(claim.reference)+' is awaiting seller verification. Please do not pay again.</p>';
 const id=o.seller_upi_id;
 if(!/^[A-Za-z0-9._-]{2,50}@[A-Za-z0-9.-]{2,50}$/.test(id))return '<p>UPI instructions are unavailable. Wait for the seller before paying.</p>';
 const url='upi://pay?pa='+encodeURIComponent(id)+'&pn=G-store&cu=INR&am='+Number(o.total).toFixed(2)+'&tn='+encodeURIComponent(orderNo(o.order_no));
 const rejected=claim?.status==='rejected'?'<p class="tracking-reference">Reference declined. '+E(claim.review_note)+' Check your bank before paying again.</p>':'';
 return rejected+'<section class="upi-desk form-stack"><h3>Pay by UPI</h3><div class="upi-code" data-upi-qr="'+E(url)+'" aria-label="Scan to pay for this order"></div><p>Confirm the recipient in your UPI app before paying '+money(o.total)+' to <strong class="upi-address">'+E(id)+'</strong>.</p><a class="button small" href="'+E(url)+'">Open UPI app</a><button class="chip" type="button" data-cloud="copy-upi" data-id="'+E(o.id)+'">Copy UPI ID</button><form class="form-stack" id="cloud-upi-'+E(o.id)+'" data-sale="'+E(o.id)+'"><label>Already paid? Enter your UPI reference<input name="reference" required minlength="6" maxlength="80" autocomplete="off"></label><small>Never enter a PIN or OTP. The seller checks your payment before marking it paid.</small><button class="button small">Submit reference</button></form></section>';
}
function handoverHTML(o){
 if(o.status==='cancelled')return o.payment==='paid'?'<p class="tracking-reference">Payment received on a cancelled order. Contact the seller about a refund.</p>':'';
 const due=o.payment_method==='cod'&&o.payment==='unpaid'?'<p class="tracking-reference">Due at delivery · '+money(o.total)+'</p>':'';
 const code=o.status==='shipped'&&/^\d{6}$/.test(o.delivery_code)?'<div class="delivery-code"><small>Delivery handover code</small><strong>'+E(o.delivery_code)+'</strong><p>Share only when the gift arrives. This is separate from your sign-in code.</p></div>':'';
 return due+code;
}
function ordersHTML(orders=[]){
 if(!orders.length)return '<p class="muted">Confirmed orders and issued bills will appear here after the seller approves your request.</p>';
 return orders.map(o=>'<article class="customer-order-card"><div class="customer-order-head"><div><strong>'+E(orderNo(o.order_no))+'</strong><small>Placed '+E(date(o.created_at))+' · Updated '+E(date(o.updated_at||o.created_at))+'</small></div><span class="customer-order-state">'+E(pretty(o.status))+'</span></div>'+progressHTML(o.status)+'<div class="customer-payment-summary"><span>Payment choice</span><strong>'+E(paymentName(o.payment_method))+'</strong><span>Payment status</span><strong>'+E(pretty(o.payment))+'</strong></div>' +upiPaymentHTML(o)+handoverHTML(o)+(o.shipping_reference?'<p class="tracking-reference"><strong>Shipment reference:</strong> '+E(o.shipping_reference)+'</p>':'')+'<div class="customer-order-items">'+o.items.map(i=>'<p>'+E(i.name)+' × '+E(i.qty)+' <span>'+money(i.line_total??i.qty*i.unit_price)+'</span></p>').join('')+'</div><div class="customer-order-total"><span>Order total</span><strong>'+money(o.total)+'</strong></div><div class="customer-bill-actions">'+(o.bills||[]).map(b=>'<button type="button" class="chip" data-cloud="print-customer-bill" data-id="'+E(b.id)+'">'+(b.kind==='receipt'?'Print / save receipt':'Print / save invoice') +'</button>').join('')+'</div>'+(o.status==='delivered'&&o.payment==='paid'?o.items.map(i=>{const r=(o.reviews||[]).find(x=>x.sku===i.sku);return r?'<small>Review for '+E(i.name)+': '+E(pretty(r.status))+'</small>':'<details class="review-write"><summary>Review '+E(i.name)+'</summary><form id="cloud-review-'+E(o.id)+'-'+E(i.sku)+'" data-sale="'+E(o.id)+'" data-sku="'+E(i.sku)+'" class="form-stack"><label>Rating<select name="rating" required><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Average</option><option value="2">2 — Fair</option><option value="1">1 — Poor</option></select></label><label>Your review<textarea name="body" minlength="5" maxlength="700" required rows="3" placeholder="Share your experience, without personal details"></textarea></label><button class="button small">Submit review</button></form></details>'}).join(''):'')+'</article>').join('');
}
// Render issued snapshots only. A receipt always refers to a recorded payment.
function billHTML(b){
 const s=b.snapshot||{},seller=s.seller||{},customer=s.customer||{};
 const receipt=b.kind==='receipt';
 const code='BILL-'+String(b.bill_no).padStart(6,'0');
 const lines=values=>values.filter(Boolean).map(E).join('<br>');
 const method=s.payment_method==='upi_manual'?'UPI':s.payment_method==='cod'?'Cash on delivery':'';
 const row=(label,amount,accent='')=>'<div class="'+accent+'"><span>'+label+'</span><strong>'+money(amount)+'</strong></div>';
 const items=(s.items||[]).map(i=>'<tr><td>'+E(i.name)+(i.sku?'<small>'+E(i.sku)+'</small>':'')+'</td><td>'+E(i.qty)+'</td><td>'+money(i.unit_price)+'</td><td>'+money(i.line_total??i.qty*i.unit_price)+'</td></tr>').join('');
 const credit=receipt&&s.payment_method==='upi_manual'&&s.payment_reference?'<p>UPI reference <b>'+E(s.payment_reference)+'</b></p>':'';
 return '<section class="g-document"><header><div class="doc-brand"><img src="/assets/brand/g-store-mark-v2.webp" width="46" height="46" alt=""><strong>G-store</strong></div><div><h2>'+(receipt?'Payment receipt':'Invoice')+'</h2><b>'+E(code)+'</b></div></header>'+
  '<div class="doc-meta"><span>Order '+E(orderNo(s.order_no))+'</span><span>Issued '+E(date(b.issued_at))+'</span></div>'+
  '<div class="doc-address"><div><small>From</small>'+lines([seller.name,seller.address,seller.contact])+'</div><div><small>Bill to</small>'+lines([customer.name,customer.address,[customer.city,customer.pin].filter(Boolean).join(' ')])+'</div></div>'+
  '<table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>'+items+'</tbody></table>'+
  '<div class="doc-totals">'+row('Subtotal',s.subtotal)+row('Delivery',s.shipping)+(Number(s.discount)>0?row('Discount',-s.discount):'')+row(receipt?'Amount received':'Invoice total',s.total,'doc-total')+'</div>'+
  '<div class="doc-payment"><b>'+E(pretty(s.payment))+' at issue</b>'+(method?' · '+E(method):'')+credit+'</div>'+
  '<footer>Thank you for choosing G-store.<small>Seller-issued document. Not a GST tax invoice.</small></footer></section>';
}
const api={addressData,addressError,profilePatch,fields,deliveryResult,reviewHTML,progressHTML,paymentName,date,ordersHTML,billHTML};
if(typeof module==='object'&&module.exports)module.exports=api;
if(root)root.GStoreCommerce=api;
})(typeof window!=='undefined'?window:null);
