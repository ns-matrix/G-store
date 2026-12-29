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
function progressHTML(status,request=false,automatic=false){
 if(automatic&&status==='awaiting_payment')return '<p class="tracking-reference">Your items are reserved. The order is placed once the seller verifies your payment.</p>';
 const steps=request?['Received','Reviewing','Quoted','Order confirmed']:automatic?['Placed','Packing','Packed','Shipped','Delivered']:['Confirmed','Packing','Shipped','Delivered'];
 const map=request?{received:0,reviewing:1,quoted:2,closed:3}:automatic?{confirmed:0,packing:1,packed:2,shipped:3,delivered:4}:{confirmed:0,packing:1,shipped:2,delivered:3};
 const current=map[status];
 if(status==='cancelled')return '<div class="order-progress cancelled" role="status"><strong>Order cancelled</strong><span>The seller has cancelled this '+(request?'request':'order')+'. Contact G-store for help.</span></div>';
 return '<ol class="order-progress'+(automatic?' auto-steps':'')+'" aria-label="'+(request?'Request':'Order')+' progress">'+steps.map((s,i)=>'<li class="'+(i<current?'complete ':i===current?'current ':'')+'"><span class="progress-dot" aria-hidden="true">'+(i<current?'✓':String(i+1))+'</span><span>'+E(s)+'</span></li>').join('')+'</ol>';
}
function addressData(d){
 const coord=v=>v===''||v==null?null:Number(v);
 return {recipient:String(d.recipient||'').trim(),phone:String(d.phone||'').trim(),address:String(d.address||'').trim(),city:String(d.city||'').trim(),state:String(d.state||'').trim(),pin:String(d.pin||'').trim(),lat:coord(d.lat),lng:coord(d.lng)};
}
// Match the server's trimmed character limits, including multi-byte names.
function addressIssues(a,required=false){
 const errors={},size=v=>Array.from(v).length;
 if((required||a.recipient)&&(size(a.recipient)<2||size(a.recipient)>120))errors.recipient='Enter the recipient’s name (2–120 characters).';
 if((required||a.phone)&&(!/^[+]?[0-9 ()-]{7,20}$/.test(a.phone)||!/^\d{7,15}$/.test(a.phone.replace(/\D/g,''))))errors.phone='Enter a delivery phone number with 7–15 digits.';
 if((required||a.address)&&(size(a.address)<5||size(a.address)>350))errors.address='Complete the street address with your building and road (5–350 characters).';
 if((required||a.city)&&(size(a.city)<2||size(a.city)>100))errors.city='Enter your city or district (2–100 characters).';
 if((required||a.state)&&(size(a.state)<2||size(a.state)>100))errors.state='Enter your state (2–100 characters).';
 if((required||a.pin)&&!/^[1-9][0-9]{5}$/.test(a.pin))errors.pin='Enter a six-digit delivery PIN.';
 if((a.lat===null)!==(a.lng===null)||a.lat!==null&&(!Number.isFinite(a.lat)||!Number.isFinite(a.lng)||Math.abs(a.lat)>90||Math.abs(a.lng)>180)){
  const key=a.lat===null||!Number.isFinite(a.lat)||Math.abs(a.lat)>90?'lat':'lng';
  errors[key]='Enter both map coordinates or clear the pin.';
 }
 return errors;
}
function addressError(a,required=false){return Object.values(addressIssues(a,required))[0]||''}
function profilePatch(a){return {delivery_recipient:a.recipient,delivery_phone:a.phone,delivery_address:a.address,delivery_city:a.city,delivery_state:a.state,delivery_pin:a.pin,delivery_lat:a.lat,delivery_lng:a.lng}}
function fields(a={},required=false){
 const prefix=required?'ship':'profile';
 function field(key,title,attrs,wide=false){
  const value=E(key==='recipient'?(a.delivery_recipient||a.display_name||''):a['delivery_'+key]);
  const id=prefix+'-'+key,street=key==='address',manual=key==='lat'||key==='lng';
  const common='name="'+key+'" '+attrs+' aria-describedby="'+id+'-error'+(street?' '+id+'-help':'')+'"'+(required&&!manual?' required':'');
  const control=street?'<textarea '+common+' rows="2" placeholder="Flat 12, Rose Building, Main Road">'+value+'</textarea>':'<input '+common+' value="'+value+'">';
  return '<label'+(wide?' class="address-wide"':'')+'>'+title+control+(street?'<small id="'+id+'-help" class="address-tip">Include flat or house number and street · minimum 5 characters.</small>':'')+'<small data-address-error="'+key+'" id="'+id+'-error" class="address-error" role="alert" hidden></small></label>';
 }
 const pin=a.delivery_lat!=null&&a.delivery_lng!=null;
 return '<div class="delivery-fields">'+field('recipient','Recipient name','autocomplete="shipping name" maxlength="120"')+
 field('phone','Delivery phone','type="tel" autocomplete="shipping tel" maxlength="20"')+'</div>'+
 '<div class="address-pin"><div class="address-pin-actions"><button type="button" class="chip" data-cloud="locate-address">Use current location</button><button type="button" class="chip" data-cloud="clear-address-pin">Clear pin</button></div>'+
 '<p class="form-note" data-pin-message role="status">'+(pin?'Map pin saved. Confirm the street and flat number.':'Optional · Fill nearby address details from GPS.')+'</p>'+
 '<small class="address-tip">Tapping location shares rounded coordinates with Photon. Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>.</small>'+
 '<details class="address-coordinate-fields"><summary>Enter coordinates manually</summary><div class="delivery-fields">'+field('lat','Latitude','type="number" step="any" min="-90" max="90"')+field('lng','Longitude','type="number" step="any" min="-180" max="180"')+'</div></details></div>'+
 '<div class="delivery-fields">'+field('address','House, building and street','autocomplete="shipping street-address" maxlength="350"',true)+field('city','City / district','autocomplete="shipping address-level2" maxlength="100"')+field('state','State','autocomplete="shipping address-level1" maxlength="100"')+field('pin','Delivery PIN','autocomplete="shipping postal-code" maxlength="6" pattern="[1-9][0-9]{5}" inputmode="numeric"')+'</div>';
}
function deliveryResult(r){
 if(r?.eligible===true){const min=Number(r.min_days),max=Number(r.max_days);return {ok:true,dates:[],message:'Delivery available · estimated '+(min===max?min:min+'–'+max)+' day'+(max===1?'':'s')+'. Check the delivery fee before payment.'};}
 return {ok:false,dates:[],message:'Delivery is not currently confirmed for this PIN and gift selection.'};
}
function reviewHTML(r){
 if(!r)return '<p class="muted">Loading verified reviews…</p>';
 if(r.error)return '<p class="muted">Reviews could not be loaded. Check again later.</p>';
 if(!r.count)return '<p>No verified customer reviews yet.</p>';
 return '<div class="review-score"><strong>'+E(r.average)+' / 5</strong><span class="review-stars" aria-hidden="true">★★★★★</span><small>'+E(r.count)+' verified reviews</small></div>'+r.reviews.map(v=>'<article class="customer-review"><div><span class="review-stars" aria-label="'+E(v.rating)+' out of 5">'+('★'.repeat(v.rating)+'☆'.repeat(5-v.rating))+'</span><span class="review-verified">Verified purchase</span><small>'+E(date(v.date))+'</small></div><p>'+E(v.text)+'</p></article>').join('');
}
function upiPaymentHTML(o){
 const shipping=o.auto_checkout&&o.payment_method==='cod'&&o.status==='awaiting_payment';
 const amount=shipping?o.shipping:o.total;
 if((!shipping&&o.payment_method!=='upi_manual')||o.payment!=='unpaid'||o.status==='cancelled'||!(Number(amount)>0))return '';
 const claim=o.upi_submission;
 if(o.gateway_capture)return '<p class="tracking-reference">Razorpay received your payment. Awaiting seller verification. Do not pay again.</p>';
 if(claim?.status==='pending')return '<p class="tracking-reference">Payment reference '+E(claim.reference)+' is awaiting seller verification. Please do not pay again.</p>';
 if(o.hold_until&&Date.parse(o.hold_until)<=Date.now())return '<p>Reservation expired. If charged, contact the seller before paying again.</p>';
 if(o.use_razorpay)return '<div class="form-stack"><button class="button" type="button" data-cloud="online-payment" data-id="'+E(o.id)+'">Pay '+money(amount)+' with Razorpay</button>'+(o.gateway_started?'<button class="chip" type="button" data-cloud="sync-payment" data-id="'+E(o.id)+'">Check payment</button>':'')+'</div>';
 const id=o.seller_upi_id;
 if(!/^[A-Za-z0-9._-]{2,50}@[A-Za-z0-9.-]{2,50}$/.test(id))return '<p>UPI instructions are unavailable. Wait for the seller before paying.</p>';
 const url='upi://pay?pa='+encodeURIComponent(id)+'&pn=G-store&cu=INR&am='+Number(amount).toFixed(2)+'&tn='+encodeURIComponent(orderNo(o.order_no));
 const rejected=claim?.status==='rejected'?'<p class="tracking-reference">Reference declined. '+E(claim.review_note)+' Check your bank before paying again.</p>':'';
 return rejected+'<section class="upi-desk form-stack"><h3>'+(shipping?'Pay delivery fee':'Pay by UPI')+' · '+money(amount)+'</h3>'+(o.hold_until?'<small>Submit your reference by '+E(new Date(o.hold_until).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}))+' IST</small>':'')+'<div class="upi-code" data-upi-qr="'+E(url)+'" aria-label="Scan to pay for this order"></div><p>Confirm the recipient in your UPI app before paying '+money(amount)+' to <strong class="upi-address">'+E(id)+'</strong>.</p><a class="button small" href="'+E(url)+'">Open UPI app</a><button class="chip" type="button" data-cloud="copy-upi" data-id="'+E(o.id)+'">Copy UPI ID</button><form class="form-stack" id="cloud-upi-'+E(o.id)+'" data-sale="'+E(o.id)+'"><label>Already paid? Enter your UPI reference<input name="reference" required minlength="6" maxlength="80" autocomplete="off"></label><small>Never enter a PIN or OTP. The seller checks your payment before marking it paid.</small><button class="button small">Submit reference</button></form></section>';
}
function handoverHTML(o){
 if(o.status==='cancelled')return o.payment==='paid'?'<p class="tracking-reference">Payment received on a cancelled order. Contact the seller about a refund.</p>':'';
 const due=o.shipping_refunded?'<p>Delivery fee refunded.</p>':o.payment_method==='cod'&&o.payment==='unpaid'?'<p class="tracking-reference">Due at delivery · '+money(o.total-(o.auto_checkout?o.shipping:0))+'</p>':'';
 const code=o.status==='shipped'&&/^\d{6}$/.test(o.delivery_code)?'<div class="delivery-code"><small>Delivery handover code</small><strong>'+E(o.delivery_code)+'</strong><p>Share only when the gift arrives. This is separate from your sign-in code.</p></div>':'';
 return due+code;
}
function paymentStatus(o){
 if(o.gateway_capture&&o.status==='awaiting_payment')return 'Received · awaiting seller verification';
 if(o.shipping_refunded)return 'Shipping refunded';
 if(o.status==='cancelled'&&o.payment==='unpaid')return 'Cancelled';
 if(o.upi_submission?.status==='pending'&&o.payment==='unpaid')return 'Submitted · awaiting verification';
 if(o.upi_submission?.status==='rejected'&&o.payment==='unpaid')return 'Reference needs correction';
 if(o.shipping_paid&&o.payment==='unpaid')return 'Delivery fee verified · balance on delivery';
 return o.payment==='paid'?'Payment successful':pretty(o.payment);
}
function ordersHTML(orders=[]){
 if(!orders.length)return '<p class="muted">Your payments, orders and documents will appear here.</p>';
 return orders.map(o=>'<article class="customer-order-card" data-order-id="'+E(o.id)+'"><div class="customer-order-head"><div><strong>'+E(orderNo(o.order_no))+'</strong><small>Created '+E(date(o.created_at))+' · Updated '+E(date(o.updated_at||o.created_at))+'</small></div><span class="customer-order-state">'+E(o.auto_checkout&&o.status==='confirmed'?'Order placed':pretty(o.status))+'</span></div>'+progressHTML(o.status,false,o.auto_checkout)+'<div class="customer-payment-summary"><span>Payment choice</span><strong>'+E(o.gateway_started&&o.payment_method!=='cod'?'Razorpay':paymentName(o.payment_method))+'</strong><span>Payment status</span><strong>'+E(paymentStatus(o))+'</strong></div>' +upiPaymentHTML(o)+handoverHTML(o)+(o.shipping_reference?'<p class="tracking-reference"><strong>Shipment reference:</strong> '+E(o.shipping_reference)+'</p>':'')+'<div class="customer-order-items">'+[...o.items,...(o.packaging||[])].map(i=>'<p>'+E(i.name)+' × '+E(i.qty)+' <span>'+money(i.line_total??i.qty*i.unit_price)+'</span></p>').join('')+'</div>'+(o.auto_checkout?(o.discount?'<div class="customer-order-total"><span>Discount</span><strong>−'+money(o.discount)+'</strong></div>':'')+'<div class="customer-order-total"><span>Delivery fee</span><strong>'+money(o.shipping)+'</strong></div>':'')+'<div class="customer-order-total"><span>Order total</span><strong>'+money(o.total)+'</strong></div><div class="customer-bill-actions">'+[...(o.bills||[]),...(o.proforma?[o.proforma]:[])].map(b=>'<button type="button" class="chip" data-cloud="print-customer-bill" data-id="'+E(b.id)+'">'+(b.kind==='proforma'?'Print payment request':b.kind==='shipping_receipt'?'Print delivery receipt':b.kind==='receipt'?'Print / save receipt':'Print / save invoice') +'</button><button class="chip" type="button" data-cloud="download-bill" data-id="'+E(b.id)+'">Download '+(b.kind==='proforma'?'payment request':b.kind==='order_summary'?'invoice':b.kind==='shipping_receipt'?'fee receipt':'receipt')+'</button>').join('')+'</div>'+(o.status==='delivered'&&o.payment==='paid'?o.items.map(i=>{const r=(o.reviews||[]).find(x=>x.sku===i.sku);return r?'<small>Review for '+E(i.name)+': '+E(pretty(r.status))+'</small>':'<details class="review-write"><summary>Review '+E(i.name)+'</summary><form id="cloud-review-'+E(o.id)+'-'+E(i.sku)+'" data-sale="'+E(o.id)+'" data-sku="'+E(i.sku)+'" class="form-stack"><label>Rating<select name="rating" required><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Average</option><option value="2">2 — Fair</option><option value="1">1 — Poor</option></select></label><label>Your review<textarea name="body" minlength="5" maxlength="700" required rows="3" placeholder="Share your experience, without personal details"></textarea></label><button class="button small">Submit review</button></form></details>'}).join(''):'')+'</article>').join('');
}
// Render issued snapshots only. A receipt always refers to a recorded payment.
function billHTML(b){
 const s=b.snapshot||{},seller=s.seller||{},customer=s.customer||{};
 const shipping=b.kind==='shipping_receipt',receipt=b.kind==='receipt'||shipping;
 const paidNow=shipping?s.shipping_paid:s.total-(s.shipping_paid||0);
 const proforma=b.kind==='proforma',code=(proforma?'PF-':'BILL-')+String(b.bill_no).padStart(6,'0');
 const lines=values=>values.filter(Boolean).map(E).join('<br>');
 const method=/^pay_/.test(shipping?s.shipping_utr:s.payment_reference)&&s.payment_method!=='cod'?'Razorpay':shipping&&/^pay_/.test(s.shipping_utr)?'Razorpay · shipping only':shipping?'UPI · shipping only':s.payment_method==='upi_manual'?'UPI':s.payment_method==='cod'?'Cash on delivery':'';
 const row=(label,amount,accent='')=>'<div class="'+accent+'"><span>'+label+'</span><strong>'+money(amount)+'</strong></div>';
 const items=(s.items||[]).map(i=>'<tr><td>'+E(i.name)+(i.sku?'<small>'+E(i.sku)+'</small>':'')+'</td><td>'+E(i.qty)+'</td><td>'+money(i.unit_price)+'</td><td>'+money(i.line_total??i.qty*i.unit_price)+'</td></tr>').join('');
 const credit=receipt&&/^pay_/.test(shipping?s.shipping_utr:s.payment_reference)?'<p>Razorpay reference <b>'+E(shipping?s.shipping_utr:s.payment_reference)+'</b></p>':shipping?'<p>UPI reference <b>'+E(s.shipping_utr)+'</b></p>':receipt&&s.payment_method==='upi_manual'&&s.payment_reference?'<p>UPI reference <b>'+E(s.payment_reference)+'</b></p>':'';
 return '<section class="g-document"><header><div class="doc-brand"><img src="/assets/brand/g-store-mark-v2.webp" width="46" height="46" alt=""><strong>G-store</strong></div><div><h2>'+(proforma?'Pro forma invoice · unpaid':shipping?'Delivery fee receipt':receipt?'Payment receipt':'Invoice')+'</h2><b>'+E(code)+'</b></div></header>'+
  '<div class="doc-meta"><span>Order '+E(orderNo(s.order_no))+'</span><span>Issued '+E(date(b.issued_at))+'</span></div>'+
  '<div class="doc-address"><div><small>From</small>'+lines([seller.name,seller.address,seller.contact])+'</div><div><small>Bill to</small>'+lines([customer.name,customer.address,[customer.city,customer.pin].filter(Boolean).join(' ')])+'</div></div>'+
  '<table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>'+items+'</tbody></table>'+
  '<div class="doc-totals">'+row('Subtotal',s.subtotal)+row('Delivery',s.shipping)+(Number(s.discount)>0?row('Discount',-s.discount):'')+(s.shipping_paid?row('Order total',s.total)+(shipping?row('Balance at delivery',s.total-s.shipping_paid):row('Delivery fee prepaid',s.shipping_paid)):'')+row(receipt?'Amount received':s.shipping_paid?'Balance at delivery':'Invoice total',receipt?paidNow:s.total-(s.shipping_paid||0),'doc-total')+'</div>'+
  '<div class="doc-payment"><b>'+E(shipping?'Delivery fee paid':s.shipping_paid&&s.payment==='unpaid'?'Part paid':pretty(s.payment))+' at issue</b>'+(method?' · '+E(method):'')+credit+'</div>'+
  (proforma?'<p><b>Due now · '+money(s.due_now)+'</b> · Balance at delivery '+money(s.total-s.due_now)+'</p><p>Payment request only. Check My orders before paying.</p>':'')+
  '<footer>Thank you for choosing G-store.<small>Seller-issued document. Not a GST tax invoice.</small></footer></section>';
}
function downloadHTML(b){
 const css='body{max-width:680px;margin:5% auto;padding:20px;color:#292321;font:16px/1.6 system-ui}header,.doc-address,.doc-meta,.doc-totals div{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between}header{border-bottom:2px solid #c5a46d}h2,.doc-brand,.doc-total{color:#782e42;font:600 24px Georgia}small{display:block;color:#765854}table{width:100%;text-align:left;border-collapse:collapse;margin:20px 0}td,th{padding:6px;border-bottom:1px solid #dccfc6}footer,.doc-payment{margin-top:20px}';
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>G-store · '+E(b.bill_no)+'</title><style>'+css+'</style><body>'+billHTML(b).replace(/<img[^>]*>/g,'')+'</body></html>';
}
const api={downloadHTML,addressData,addressIssues,addressError,profilePatch,fields,deliveryResult,reviewHTML,progressHTML,paymentName,date,ordersHTML,billHTML};
if(typeof module==='object'&&module.exports)module.exports=api;
if(root)root.GStoreCommerce=api;
})(typeof window!=='undefined'?window:null);
