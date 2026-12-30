/* Customer address, checkout, review and document presentation. Private account
   data is kept in the session memory, not the browser's persistent storage. */
(function(root){
'use strict';
const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(v)||0);
const date=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'}):'';
const orderNo=n=>'GT-'+String(n).padStart(6,'0');
const pretty=s=>String(s||'').replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
function paymentName(s){return s==='cod'?'Cash on delivery':s==='upi_manual'?'Direct UPI':s==='razorpay'?'Online · Razorpay':'Seller recorded'}
function progressHTML(status,request=false,automatic=false){
 if(automatic&&status==='awaiting_payment')return '<p class="tracking-reference">Items reserved. We’ll place your order once payment is verified.</p>';
 const steps=request?['Received','Reviewing','Quoted','Order confirmed']:automatic?['Placed','Packing','Packed','Shipped','Delivered']:['Confirmed','Packing','Shipped','Delivered'];
 const map=request?{received:0,reviewing:1,quoted:2,closed:3}:automatic?{confirmed:0,packing:1,packed:2,shipped:3,delivered:4}:{confirmed:0,packing:1,shipped:2,delivered:3};
 const current=map[status];
 if(status==='cancelled')return '<div class="order-progress cancelled" role="status"><strong>Order cancelled</strong><span>The seller has cancelled this '+(request?'request':'order')+'. Contact G-store for help.</span></div>';
 return '<ol class="order-progress'+(automatic?' auto-steps':'')+'" aria-label="'+(request?'Request':'Order')+' progress">'+steps.map((s,i)=>'<li class="'+(i<current?'complete ':i===current?'current ':'')+'"><span class="progress-dot" aria-hidden="true">'+(i<current?GStoreIcon('check'):String(i+1))+'</span><span>'+E(s)+'</span></li>').join('')+'</ol>';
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
  return '<label'+(wide?' class="address-wide"':'')+'>'+title+control+(street?'<small id="'+id+'-help" class="address-tip">Enter your flat or house number and street (at least 5 characters).</small>':'')+'<small data-address-error="'+key+'" id="'+id+'-error" class="address-error" role="alert" hidden></small></label>';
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
 if(r.error)return '<p class="muted">Couldn’t load reviews. Try again later.</p>';
 if(!Number.isSafeInteger(r.count)||r.count<0||r.count>0&&(!Array.isArray(r.reviews)||!r.reviews.length||r.reviews.length>r.count||
   !(Number(r.average)>=1&&Number(r.average)<=5)||r.reviews.some(v=>!Number.isInteger(v?.rating)||v.rating<1||v.rating>5)))
   return '<p role="status">Review details unavailable. Try again later.</p>';
 if(!r.count)return '<p>No verified customer reviews yet.</p>';
 return '<div class="review-score"><strong>'+E(r.average)+' / 5</strong><span class="review-stars" aria-hidden="true">'+('★'.repeat(Math.round(r.average))+'☆'.repeat(5-Math.round(r.average)))+'</span><small>'+E(r.count)+(r.count===1?' verified review':' verified reviews')+'</small></div>'+r.reviews.map(v=>'<article class="customer-review"><div><span class="review-stars" aria-label="'+E(v.rating)+' out of 5">'+('★'.repeat(v.rating)+'☆'.repeat(5-v.rating))+'</span><span class="review-verified">Verified purchase</span><small>'+E(date(v.date))+'</small></div><p>'+E(v.text)+'</p></article>').join('');
}
function upiPaymentHTML(o){
 const shipping=o.auto_checkout&&o.payment_method==='cod'&&o.status==='awaiting_payment';
 const amount=shipping?o.shipping:o.total;
 if((!shipping&&o.payment_method!=='upi_manual')||o.payment!=='unpaid'||o.status==='cancelled'||!(Number(amount)>0))return '';
 const claim=o.upi_submission;
 if(o.gateway_capture)return '<p class="tracking-reference">Razorpay received your payment. Awaiting seller verification. Do not pay again.</p>';
 if(claim?.status==='pending')return '<p class="tracking-reference">Payment reference '+E(claim.reference)+' is being checked against the incoming credit. Please do not pay again.</p>';
 if(o.hold_until&&Date.parse(o.hold_until)<=Date.now())return '<p>Reservation expired. If charged, contact the seller before paying again.</p>';
 if(o.use_razorpay)return '<div class="form-stack"><button class="button" type="button" data-cloud="online-payment" data-id="'+E(o.id)+'">Pay '+money(amount)+' with Razorpay</button>'+(o.gateway_started?'<button class="chip" type="button" data-cloud="sync-payment" data-id="'+E(o.id)+'">Check payment</button>':'')+'</div>';
 const id=o.seller_upi_id;
 if(!/^[A-Za-z0-9._-]{2,50}@[A-Za-z0-9.-]{2,50}$/.test(id))return '<p>UPI instructions are unavailable. Wait for the seller before paying.</p>';
 const url='upi://pay?pa='+encodeURIComponent(id)+'&pn=G-store&cu=INR&am='+Number(amount).toFixed(2)+'&tn='+encodeURIComponent(orderNo(o.order_no));
 const rejected=claim?.status==='rejected'?'<p class="tracking-reference">Reference declined. '+E(claim.review_note)+' Check your bank before paying again.</p>':'';
 return rejected+'<section class="upi-desk form-stack"><h3>'+(shipping?'Pay delivery fee':'Pay by UPI')+' · '+money(amount)+'</h3>'+(o.hold_until?'<small>Submit your reference by '+E(new Date(o.hold_until).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}))+' IST</small>':'')+'<div class="upi-code" data-upi-qr="'+E(url)+'" aria-label="Scan to pay for this order"></div><p>Confirm the recipient in your UPI app before paying '+money(amount)+' to <strong class="upi-address">'+E(id)+'</strong>.</p><a class="button small" href="'+E(url)+'">Open UPI app</a><button class="chip" type="button" data-cloud="copy-upi" data-id="'+E(o.id)+'">Copy UPI ID</button><form class="form-stack" id="cloud-upi-'+E(o.id)+'" data-sale="'+E(o.id)+'"><label>Already paid? Enter the 12-digit UTR<input name="reference" placeholder="UPI reference number" required minlength="6" maxlength="80" autocomplete="off" autocapitalize="off" spellcheck="false"></label><button class="chip" type="button" data-cloud="paste-utr">Paste UPI reference (UTR)</button><small data-utr-help role="status">Copy the reference or payment details from your UPI app. Check the number. Never enter a PIN or OTP.</small><button class="button small">Submit UPI reference</button></form></section>';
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
// The request ID survives conversion to a sale. All tracking records come from the signed-in buyer RPC.
const trackKey=o=>o.request_id||o.id;
const trackRef=o=>o.order_no?orderNo(o.order_no):'Request '+String(o.id).slice(0,8).toUpperCase();
const localTime=t=>t?new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'}):'';
const dayLabel=t=>new Date(t+'T12:00:00+05:30').toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'});
const orderTotal=o=>o.total??o.subtotal;
const allItems=o=>[...(o.items||[]),...(o.packaging||[])];
const isEnded=o=>['cancelled','delivered','closed'].includes(o.status)||o.shipping_refunded||o.payment==='refunded';
function trackingState(o){
 const cash=o.payment_method==='cod',claim=o.upi_submission?.status;
 if(o.payment==='refunded'||o.shipping_refunded)return ['Refund recorded','Check your original payment account. Contact the seller if the credit is missing.',-1];
 if(o.status==='cancelled'){
  if(o.gateway_capture||o.payment==='paid')return ['Payment needs review','Contact the seller about the credit on this cancelled order.',-1];
  return o.history?.some(x=>x.type==='expired')?['Reservation expired','If you paid, contact the seller before trying again.',-1]:['Cancelled','This order is closed. No payment is due.',-1];
 }
 if(o.status==='awaiting_payment'){
  if(o.gateway_capture||claim==='pending')return ['Payment under review','We’re checking the incoming payment. Please don’t pay again.',1];
  if(o.hold_until&&Date.parse(o.hold_until)<=Date.now())return ['Reservation expired','Contact the seller if you have already paid.',-1];
  if(claim==='rejected')return ['Check payment reference','Review the seller’s note and correct the reference below.',1];
  return [cash?'Pay the delivery fee':'Payment due',money(cash?o.shipping:o.total)+' due now'+(cash?' · '+money(o.total-o.shipping)+' on delivery':'')+'.',1];
 }
 if(o.status==='shipped'){
  if(o.delivery_stage==='out_for_delivery')return ['Out for delivery',cash&&o.payment==='unpaid'?'Keep '+money(o.total-(o.shipping_paid||0))+' ready. Share the code only at handover.':'Share the code only when the parcel is in your hands.',4];
  if(o.delivery_stage==='delayed')return ['Delivery delayed','Check the latest dispatch update below.',4];
  if(o.delivery_stage==='attempted')return ['Delivery attempted','Check the next delivery arrangement below.',4];
  return ['Shipped','Your parcel is with the courier.',4];
 }
 return ({
  received:['Request received','The seller will check availability and quote delivery. No payment is due yet.',0],
  reviewing:['Checking delivery','The seller is reviewing your request. No payment is due yet.',0],
  quoted:['Quote in progress','Wait for the seller to release the payment request.',0],
  closed:['Request closed','There is no confirmed order linked to this request.',-1],
  confirmed:['Order placed',cash&&o.payment==='unpaid'?'Delivery fee verified. Pay the remaining balance at your door.':'Payment verified. Your gift is next in line for packing.',2],
  packing:['Packing your gift','The seller is preparing your items.',3],
  packed:['Packed','Your parcel is ready for the courier.',3],
  delivered:['Delivered','Your order is complete. Find your documents and leave a review below.',5]
 })[o.status]||[pretty(o.status),'Check the latest update below.',0];
}
function etaText(o){
 if(isEnded(o)||o.status==='awaiting_payment'||!o.eta_to)return '';
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'});
 if(o.eta_to<today)return 'Past the estimated date · awaiting an update';
 return 'Estimated delivery · '+(o.eta_from&&o.eta_from!==o.eta_to?dayLabel(o.eta_from)+' – ':'')+dayLabel(o.eta_to);
}
function milestones(step){
 if(step<0)return '';
 return '<ol class="journey-bar" aria-label="Order progress">'+['Request','Payment','Placed','Packing','Shipped','Delivered'].map((s,i)=>'<li'+(i===step?' aria-current="step"':'')+' class="'+(i<step||step===5?'done':i===step?'now':'later')+'"><span>'+(i<step||step===5?GStoreIcon('check'):i+1)+'</span>'+s+'</li>').join('')+'</ol>';
}
function historyHTML(o){
 const labels={received:'Request received',reviewing:'Seller reviewing request',quoted:'Quote prepared',approved:'Payment requested',submitted:'Payment reference submitted',gateway_capture:'Razorpay payment received',upi_rejected:'Payment reference declined',paid:o.payment_method==='cod'?'Cash collected':'Payment verified · order confirmed',verify_shipping:'Delivery fee verified · order confirmed',packing:'Packing started',packed:'Packed',shipped:'Handed to courier',out_for_delivery:'Out for delivery',attempted:'Delivery attempted',delayed:'Delivery delayed',in_transit:'Back in transit',shipment_update:'Courier details updated',delivered:'Delivery code verified · delivered',cancelled:'Cancelled',expired:'Reservation expired',refunded:'Refund recorded',refund_shipping:'Delivery fee refunded',closed:'Request closed'};
 const rows=[{type:'received',at:o.request_created||o.created_at},...(o.request_history||o.tracking_history||[]).filter(e=>!(o.order_no&&e.type==='closed'))];
 if(o.order_no)rows.push({type:'approved',at:o.created_at},...(o.history||[]));
 else if(o.status!=='received'&&!rows.some(e=>e.type===o.status))rows.push({type:o.status,at:o.updated_at});
 const html=rows.filter(e=>e.at&&Object.hasOwn(labels,e.type)).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)).reverse().map(e=>'<li><b>'+labels[e.type]+'</b><time datetime="'+E(e.at)+'">'+E(localTime(e.at))+'</time></li>').join('');
 return '<section class="journey-panel journey-history-panel"><h3>Order history</h3><ol class="journey-history">'+html+'</ol></section>';
}
function trackList(records,view='all'){
 const groups=[['all','All'],['active','Active'],['past','Past']];
 const filtered=records.filter(o=>view==='active'?!isEnded(o):view==='past'?isEnded(o):true).sort((a,b)=>Number(isEnded(a))-Number(isEnded(b))||Date.parse(b.updated_at)-Date.parse(a.updated_at));
 const filters='<nav class="journey-filter" aria-label="Order filters">'+groups.map(([k,label])=>'<a href="#track'+(k==='all'?'':'?view='+k)+'" '+(view===k?'aria-current="page"':'')+'>'+label+' <small>'+records.filter(o=>k==='all'||(k==='past')===Boolean(isEnded(o))).length+'</small></a>').join('')+'</nav>';
 return filters+'<div class="journey-list">'+(filtered.map(o=>{
  const [title,,step]=trackingState(o),items=allItems(o),name=items.map(i=>i.name+' × '+i.qty).join(' · ');
  const action=step===1&&!o.gateway_capture&&o.upi_submission?.status!=='pending'?'Review payment':isEnded(o)?'View order':'Track order';
  return '<a class="journey-row" href="#track?order='+encodeURIComponent(trackKey(o))+'"><div><small>'+E(trackRef(o))+' · '+E(date(o.request_created||o.created_at))+'</small><h2>'+E(title)+'</h2><p>'+E(name)+'</p>'+(etaText(o)?'<p>'+E(etaText(o))+'</p>':'')+'</div><div class="journey-cost"><b>'+(o.order_no?'':'Subtotal ')+money(orderTotal(o))+'</b><span>'+action+' '+GStoreIcon('arrow')+'</span></div></a>';
 }).join('')||'<section class="journey-panel"><h2>No '+(view==='all'?'':view+' ')+'orders yet</h2><a class="button" href="#shop">Shop gifts</a></section>')+'</div>';
}
function purchaseDetail(o){
 const [title,hint,step]=trackingState(o);
 const liveOrder=!!o.order_no;
 const shipping=o.shipping_reference?'<section class="journey-panel journey-priority"><h3>'+E(o.courier||'Shipment')+'</h3><p>Tracking number <b>'+E(o.shipping_reference)+'</b></p>'+(o.shipment_note&&!o.parcel_message&&o.status==='shipped'?'<p>'+E(o.shipment_note)+'</p>':'')+'</section>':'';
 const payment=liveOrder?'<section class="journey-panel journey-priority"><h3>Payment</h3><p>'+E(o.gateway_started&&o.payment_method!=='cod'?'Razorpay':paymentName(o.payment_method))+' · '+E(paymentStatus(o))+'</p>'+upiPaymentHTML(o)+handoverHTML(o)+'</section>':'';
 const breakdown='<section class="journey-panel"><h3>Order summary</h3><div class="customer-order-items">'+allItems(o).map(i=>'<p>'+E(i.name)+' × '+E(i.qty)+'<span>'+money(i.line_total??i.qty*i.unit_price)+'</span></p>').join('')+'</div>'+(o.discount?'<p class="customer-order-total">Discount <strong>−'+money(o.discount)+'</strong></p>':'')+(liveOrder?'<p class="customer-order-total">Delivery fee <strong>'+money(o.shipping)+'</strong></p>':'<p>Delivery fee pending</p>')+'<p class="customer-order-total"><b>'+(liveOrder?'Total':'Item subtotal')+'</b><strong>'+money(orderTotal(o))+'</strong></p></section>';
 const files=orderDocuments(o);
 const docs=files.length?'<section class="journey-panel"><h3>Billing</h3>'+files.map(b=>{
  const name=b.invoiceNo&&b.receiptNo?'paid invoice':b.invoiceNo&&b.feeNo?'invoice with fee receipt':({proforma:'payment request',order_summary:'invoice',shipping_receipt:'delivery receipt',receipt:'receipt'})[b.kind]||'bill';
  return '<div class="journey-doc"><small>'+E(date(b.issued_at))+' · '+E(pretty(name))+'</small><div class="customer-bill-actions"><button class="chip" data-cloud="download-bill" data-id="'+E(b.id)+'">Download '+name+' PDF</button><button class="chip" data-cloud="print-customer-bill" data-id="'+E(b.id)+'">Print / save '+name+'</button></div></div>';
 }).join('')+'</section>':'';
 return '<article class="journey-detail customer-order-card" data-order-id="'+E(o.id)+'"><header class="journey-hero"><small>'+E(trackRef(o))+' · '+E(date(o.request_created||o.created_at))+'</small><h2>'+E(title)+'</h2><p>'+E(hint)+'</p>'+(etaText(o)?'<strong>'+E(etaText(o))+'</strong>':'')+'</header>'+milestones(step)+'<div class="journey-grid"><div>'+parcelCard(o)+shipping+payment+breakdown+docs+reviewsHTML(o)+'</div><div>'+historyHTML(o)+'</div></div></article>';
}
function ordersHTML(orders=[]){return orders.map(purchaseDetail).join('')}

const canReview=o=>o.payment==='paid'&&!o.shipping_refunded&&['confirmed','packing','packed','shipped','delivered'].includes(o.status);
function reviewForm(sale,sku){
 return '<form id="cloud-review-'+E(sale)+'-'+E(sku)+'" data-sale="'+E(sale)+'" data-sku="'+E(sku)+'" class="form-stack purchase-review"><fieldset><legend>Rate this gift</legend><div class="rate-stars">'+[1,2,3,4,5].map(n=>'<label><input required type="radio" name="rating" value="'+n+'" aria-label="'+n+' out of 5 stars"><span aria-hidden="true">★</span></label>').join('')+'</div></fieldset><label>Your review<textarea name="body" minlength="5" maxlength="700" rows="3" placeholder="How did it look and feel? Leave out personal details." required></textarea></label><small>Verified purchase · Published after seller review</small><p role="alert" hidden></p><button class="button small">Submit review</button></form>';
}
function reviewsHTML(o){
 return canReview(o)?o.items.map(i=>{
  const r=(o.reviews||[]).find(x=>x.sku===i.sku);
  return r?'<small>Review for '+E(i.name)+' · '+E(pretty(r.status))+'</small>':'<details class="review-write"><summary>Review '+E(i.name)+'</summary>'+reviewForm(o.id,i.sku)+'</details>';
 }).join(''):'';
}
function productReviewBox(sku,x){
 if(x.error)return '<p>Sign in again to check your purchases.</p>';
 if(x.sale&&x.status)return '<p class="review-note">Your review · '+E(pretty(x.status))+'</p>';
 if(x.sale)return '<details class="review-write"><summary>Write a review</summary>'+reviewForm(x.sale,sku)+'</details>';
 return x.guest?'<a href="#account" class="chip">Sign in to review a purchase</a>':'<small>Reviews are open to buyers who have paid for this gift in full.</small>';
}
function extractUTR(raw){
 const s=String(raw||'').trim().slice(0,3000);
 if(/^\d{12}$/.test(s))return s;
 const refs=new Set(Array.from(s.matchAll(/\b(?:UTR|RRN|UPI\s*(?:transaction\s*id|ref(?:erence)?)|bank\s*ref(?:erence)?)(?:\s*(?:no\.?|number|id))?\s*[:#=–-]?\s*(\d{12})\b/gi),m=>m[1]));
 return refs.size===1?[...refs][0]:'';
}
// Group only the documents of a single sale. Keep immutable bill identifiers.
function combineBills(bills=[],method){
 const summary=bills.find(b=>b.kind==='order_summary'),fee=bills.find(b=>b.kind==='shipping_receipt'),paid=bills.find(b=>b.kind==='receipt');
 const b=paid||fee||summary||bills[0];
 if(!b)return null;
 const snapshot={...summary?.snapshot,...b.snapshot};
 snapshot.payment_method=method||snapshot.payment_method||(fee||snapshot.shipping_paid?'cod':snapshot.payment_reference?'upi_manual':'');
 return {...b,snapshot,invoiceNo:summary?.bill_no,feeNo:fee?.bill_no,receiptNo:paid?.bill_no};
}
function orderDocuments(o){
 const doc=combineBills(o.bills,o.payment_method);
 return doc?[doc]:o.status==='awaiting_payment'&&o.proforma?[o.proforma]:[];
}
// Render issued snapshots only. A receipt always refers to a recorded payment.
function billHTML(b){
 const s=b.snapshot||{},seller=s.seller||{},customer=s.customer||{};
 const shipping=b.kind==='shipping_receipt',receipt=b.kind==='receipt'||shipping;
 const paidNow=shipping?s.shipping_paid:s.total-(s.shipping_paid||0);
 const proforma=b.kind==='proforma',code=(proforma?'PF-':'BILL-')+String(b.bill_no).padStart(6,'0');
 const title=b.invoiceNo&&b.receiptNo?'Paid invoice':b.invoiceNo&&b.feeNo?'Invoice · delivery fee paid':proforma?'Pro forma invoice · unpaid':shipping?'Delivery fee receipt':receipt?'Payment receipt':'Invoice';
 const ids=[b.invoiceNo?'Invoice BILL-'+String(b.invoiceNo).padStart(6,'0'):'',b.feeNo?'Fee receipt BILL-'+String(b.feeNo).padStart(6,'0'):'',b.receiptNo?'Receipt BILL-'+String(b.receiptNo).padStart(6,'0'):''].filter(Boolean);
 const lines=values=>values.filter(Boolean).map(E).join('<br>');
 const method=/^pay_/.test(shipping?s.shipping_utr:s.payment_reference)&&s.payment_method!=='cod'?'Razorpay':shipping&&/^pay_/.test(s.shipping_utr)?'Razorpay · shipping only':shipping?'UPI · shipping only':s.payment_method==='upi_manual'?'UPI':s.payment_method==='cod'?'Cash on delivery':'';
 const row=(label,amount,accent='')=>'<div class="'+accent+'"><span>'+label+'</span><strong>'+money(amount)+'</strong></div>';
 const items=(s.items||[]).map(i=>'<tr><td>'+E(i.name)+(i.sku?'<small>'+E(i.sku)+'</small>':'')+'</td><td>'+E(i.qty)+'</td><td>'+money(i.unit_price)+'</td><td>'+money(i.line_total??i.qty*i.unit_price)+'</td></tr>').join('');
 const credit=receipt&&/^pay_/.test(shipping?s.shipping_utr:s.payment_reference)?'<p>Razorpay reference <b>'+E(shipping?s.shipping_utr:s.payment_reference)+'</b></p>':shipping?'<p>UPI reference <b>'+E(s.shipping_utr)+'</b></p>':receipt&&s.payment_method==='upi_manual'&&s.payment_reference?'<p>UPI reference <b>'+E(s.payment_reference)+'</b></p>':'';
 return '<section class="g-document"><header><div class="doc-brand"><img src="/assets/brand/g-store-mail-v2.png" width="46" height="46" alt=""><strong>G-store</strong></div><div><h2>'+title+'</h2><b>'+E(ids.join(' · ')||code)+'</b></div></header>'+
  '<div class="doc-meta"><span>Order '+E(orderNo(s.order_no))+'</span><span>Issued '+E(date(b.issued_at))+'</span></div>'+
  '<div class="doc-address"><div><small>From</small>'+lines([seller.name,seller.address,seller.contact])+'</div><div><small>Bill to</small>'+lines([customer.name,customer.address,[customer.city,customer.pin].filter(Boolean).join(' ')])+'</div></div>'+
  '<table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>'+items+'</tbody></table>'+
  '<div class="doc-totals">'+row('Subtotal',s.subtotal)+row('Delivery',s.shipping)+(Number(s.discount)>0?row('Discount',-s.discount):'')+(s.shipping_paid?row('Order total',s.total)+(shipping?row('Balance at delivery',s.total-s.shipping_paid):row('Delivery fee prepaid',s.shipping_paid)):'')+row(receipt?'Amount received':s.shipping_paid?'Balance at delivery':'Invoice total',receipt?paidNow:s.total-(s.shipping_paid||0),'doc-total')+'</div>'+
  '<div class="doc-payment"><b>'+E(shipping?'Delivery fee paid':s.shipping_paid&&s.payment==='unpaid'?'Part paid':pretty(s.payment))+' at issue</b>'+(method?' · '+E(method):'')+credit+(receipt&&!shipping&&s.payment==='paid'?'<p>Balance due <b>'+money(0)+'</b></p>':'')+'</div>'+
  (proforma?'<p><b>Due now · '+money(s.due_now)+'</b> · Balance at delivery '+money(s.total-s.due_now)+'</p><p>Payment request only. Check My orders before paying.</p>':'')+
  '<footer>Thank you for choosing G-store.<small>Seller-issued document. Not a GST tax invoice.</small></footer></section>';
}
function downloadHTML(b){
 const css='body{max-width:680px;margin:5% auto;padding:20px;color:#292321;font:16px/1.6 system-ui}header,.doc-address,.doc-meta,.doc-totals div{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between}header{border-bottom:2px solid #c5a46d}h2,.doc-brand,.doc-total{color:#782e42;font:600 24px Georgia}small{display:block;color:#765854}table{width:100%;text-align:left;border-collapse:collapse;margin:20px 0}td,th{padding:6px;border-bottom:1px solid #dccfc6}footer,.doc-payment{margin-top:20px}';
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>G-store · '+E(b.bill_no)+'</title><style>'+css+'</style><body>'+billHTML(b).replace(/<img[^>]*>/g,'')+'</body></html>';
}
function parcelId(code){
 return (String(code||'').toUpperCase().replace(/[\s-]/g,'').match(/.{1,4}/g)||[]).join('-');
}
function parcelLink(code){return 'https://g-store-bice.vercel.app/tracking#'+encodeURIComponent(parcelId(code))}
function parcelHTML(o){
 const stages={returned:'Returned',confirmed:'Order confirmed',packing:'Packing your gift',packed:'Packed and ready',shipped:'Shipped',in_transit:'In transit',out_for_delivery:'Out for delivery',attempted:'Delivery attempted',delayed:'Delivery delayed',delivered:'Delivered',cancelled:'Cancelled',shipment_update:'Delivery update'};
 const key=o.status==='shipped'&&o.stage||o.status;
 const events=(o.events||[]).filter(v=>Object.hasOwn(stages,v.type)).reverse().map(v=>'<li><b>'+E(stages[v.type])+'</b><time>'+E(localTime(v.at))+'</time></li>').join('');
 const steps=['Confirmed','Packing','Packed','Shipped','Delivered'],step=['confirmed','packing','packed','shipped','delivered'].indexOf(o.status);
 return '<article class="journey-detail"><header class="journey-hero"><small>G-store · Updates every 20 seconds</small><h2>'+E(stages[key]||'Order update')+'</h2><strong>'+E(etaText(o))+'</strong>'+(o.message?'<p>'+E(o.message)+'</p>':'')+'</header>'+
 (step<0?'':'<ol class="journey-bar parcel-steps">'+steps.map((label,i)=>'<li class="'+(i<step||step===4?'done':i===step?'now':'later')+'" '+(step===i?'aria-current="step"':'')+'><span>'+(i<step||step===4?GStoreIcon('check'):i+1)+'</span>'+label+'</li>').join('')+'</ol>')+
 (events?'<section class="journey-panel"><h3>Delivery history</h3><ol class="journey-history">'+events+'</ol></section>':'')+'</article>';
}
function parcelCard(o){
 if(!o.parcel_code||o.status==='awaiting_payment')return '';
 return '<section class="journey-panel parcel-card"><h3>Tracking ID</h3><b>'+E(parcelId(o.parcel_code))+'</b>'+(o.parcel_message&&!isEnded(o)?'<p>'+E(o.parcel_message)+'</p>':'')+'<p>Anyone with the link can see delivery updates.</p><button class="chip" data-cloud="copy-parcel" data-code="'+E(o.parcel_code)+'">Copy tracking link</button></section>';
}
const api={parcelHTML,parcelLink,parcelId,combineBills,orderDocuments,productReviewBox,extractUTR,trackList,trackingState,trackKey,purchaseDetail,downloadHTML,addressData,addressIssues,addressError,profilePatch,fields,deliveryResult,reviewHTML,progressHTML,paymentName,date,ordersHTML,billHTML};
if(typeof module==='object'&&module.exports)module.exports=api;
if(root)root.GStoreCommerce=api;
})(typeof window!=='undefined'?window:null);
