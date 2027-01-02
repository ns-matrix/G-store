/* G-store seller workspace. Seller/customer data is fetched only after the
   verified Supabase admin check and is never cached in browser local storage. */
(() => {
 'use strict';
 const tabs=[['overview','Overview','grid'],['orders','Orders','box'],['billing','Billing & Invoices','receipt'],['catalog','Catalog','catalog'],['studio','Photo & 3D Studio','camera'],['packaging','Packaging','pack'],['campaigns','Email & Marketing','mail'],['desk','Email Studio','grid'],['customers','Customers','users'],['delivery','Delivery','truck'],['reviews','Reviews','reviews'],['brand','Branding','palette'],['settings','Settings','settings'],['insights','Marketing insights','chart']];
 const groups={overview:'Sales',catalog:'Products',campaigns:'Communication',delivery:'Store'};

 const ico=window.GStoreIcon;
 let editingRecord='',focusAfterRender='',mailStatus={},automation={},productEditorOpen=false,orderDateFilter='all';
 let fromDay='',toDay='',billState='all',billMonth='';
 let section='overview',ctx=null,customers=[],accounts=[],sales=[],bills=[],events=[],deliveryZones=[],productReviews=[],claims=[],selectedZone='',seller={},loadError='',loaded=false,selectedOrder='',selectedCustomer='',selectedBill='',selectedPacking='',filter='',orderFilter='all',payFilter='all',catalogFilter='all',localNotice='',busy=false,photoURLs=[],previewNonce=0;
 const E=v=>esc(v??'');
 const currency=n=>n==null||!Number.isFinite(Number(n))?'—':new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(n)||0);
 const date=v=>{if(!v)return '—';try{return new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(v))}catch{return '—'}};
 const number=n=>'GT-'+String(n).padStart(6,'0');
 const billNumber=n=>'BILL-'+String(n).padStart(6,'0');
 const pretty=s=>String(s||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
 const badge=s=>'<span class="seller-badge '+E(s)+'">'+E(pretty(s))+'</span>';
 const btn=(label,act,extra='',type='secondary')=>'<button type="button" class="seller-btn '+type+'" data-seller-action="'+act+'" '+extra+'>'+label+'</button>';
 const empty=(title,desc,action='')=>'<div class="seller-empty"><span class="seller-empty-icon">'+ico('box')+'</span><h3>'+E(title)+'</h3><p>'+E(desc)+'</p>'+action+'</div>';
 const panel=(title,body,extra='')=>'<section class="seller-panel '+extra+'"><div class="seller-panel-head"><h2>'+E(title)+'</h2></div>'+body+'</section>';
 const label=(name,field)=>'<label class="seller-label">'+E(name)+field+'</label>';
 const input=(name,value='',attrs='')=>'<input name="'+name+'" value="'+E(value)+'" '+attrs+'>';
 const textarea=(name,value='',attrs='')=>'<textarea name="'+name+'" '+attrs+'>'+E(value)+'</textarea>';
 const opt2=(v,n,s)=>'<option value="'+E(v)+'" '+(v===s?'selected':'')+'>'+E(n)+'</option>';
 const customerLabel=c=>c.name+(c.phone?' · '+c.phone:'');
 const cleanupPhotos=()=>{previewNonce++;for(const url of photoURLs)URL.revokeObjectURL(url);photoURLs=[]};
 function switchSection(s){editingRecord='';if(!tabs.some(t=>t[0]===s))return;if(s!=='catalog')productEditorOpen=false;cleanupPhotos();if(s!=='brand')window.GStoreBrandStudio?.clear();section=s;filter='';localNotice='';}
 async function refresh(api){
  try{
   const [c,o,b,e,s,a,z,v,u,m,worker]=await Promise.all([
    api('gstore_customers?select=*&order=updated_at.desc&limit=500'),
    api('gstore_sales?select=*&order=created_at.desc&limit=500'),
    api('gstore_bills?select=*&order=issued_at.desc&limit=500'),
    api('gstore_sale_events?select=*&order=created_at.desc&limit=1000'),
    api('gstore_seller_profile?select=*&id=eq.1'),
    api('gstore_customer_accounts?select=*&order=created_at.desc&limit=500'),
    api('gstore_delivery_zones?select=*&order=pin_start.asc&limit=500'),
    api('gstore_reviews?select=id,sku,rating,body,status,created_at&order=created_at.desc&limit=500'),
    api('gstore_upi_payment_submissions?select=sale_id,reference,amount&status=eq.pending&order=created_at.desc&limit=500'),api('rpc/gstore_order_mail',{method:'POST',data:{p_action:'status'}}),api('rpc/gstore_automation',{method:'POST',data:{p_action:'status'}}).catch(()=>({}))
   ]);
   automation=worker||{};mailStatus=m||{};customers=c||[];accounts=a||[];sales=o||[];bills=b||[];events=e||[];deliveryZones=z||[];productReviews=v||[];claims=u||[];seller=s?.[0]||{};loaded=true;loadError='';
  }catch(e){loadError=e.message||'Seller data could not be loaded.';loaded=false;customers=[];accounts=[];sales=[];bills=[];events=[];deliveryZones=[];productReviews=[];claims=[];selectedZone='';seller={}}
 }
 function clear(){window.MailStudio?.clear();mailStatus={};automation={};cleanupPhotos();window.GStoreBrandStudio?.clear();ctx=null;customers=[];accounts=[];sales=[];bills=[];events=[];deliveryZones=[];productReviews=[];claims=[];selectedZone='';seller={};loaded=false;section='overview';editingRecord='';selectedOrder='';selectedCustomer='';selectedBill='';selectedPacking='';loadError='';localNotice='';}
 function stat(label,value,sub,icon){return '<div class="seller-stat"><div class="seller-stat-top"><span>'+E(label)+'</span><span class="seller-stat-icon">'+ico(icon)+'</span></div><strong>'+E(value)+'</strong><small>'+E(sub)+'</small></div>'}
 function payLabel(method){return ({cod:'Cash on delivery',upi_manual:'Direct UPI'})[method]||'Manual payment'}
 function inboxActive(){
  return automation.state==='ready'&&automation.payee_ok&&automation.enabled&&Date.now()-Date.parse(automation.probe)<40*60000;
 }
 function automationCard(){
  const a=automation;
  const state=({ready:'Gmail connected',configuration_required:'Gmail setup required',mail_unavailable:'Receipt delivery needs attention',connection_failed:'Gmail connection failed',verification_unavailable:'Inbox check failed'})[a.state]||'Awaiting connection';
  return '<div class="gateway-switch"><b>Payment automation · '+(a.enabled?'On':'Off')+'</b><p>'+E(state)+(a.checked?' · Last check '+date(a.checked):'')+'</p><p>'+Number(a.verified||0)+' verified automatically · '+Number(mailStatus.waiting||0)+' emails queued</p>'+
   '<p>'+(inboxActive()?'Incoming FamApp credits are matched by UTR and exact amount.':'Direct UPI needs seller review until the inbox and payee are connected.')+' Unmatched payments stay in Orders. COD confirms only the delivery fee.</p>'+
   (a.state!=='ready'?'<small>Set GMAIL_USER and a fresh GMAIL_APP_PASSWORD in Vercel Production, then redeploy and check Gmail. Never share the password in chat.</small>':'')+
   '<div class="seller-actions">'+btn(a.enabled?'Pause automatic verification':'Enable automatic verification','toggle-worker')+btn('Check Gmail connection','test-worker')+'</div></div>';
 }
 function paymentGateway(){
  const upi=!!seller.upi_id,cod=ctx.settings.cod_enabled!==false;
  return '<div class="seller-gateway-status"><div><strong>Payment gateway</strong><p class="seller-muted">Direct UPI · '+(upi?(inboxActive()?'Automatic UTR matching':'Seller verification'):'Not configured')+'</p><p class="seller-muted">Cash on delivery · '+(cod?'Enabled':'Paused')+'</p></div><span class="seller-badge">'+(upi?(inboxActive()?'Connected':'Verify credits'):'Setup required')+'</span></div>';
 }
 function paymentSettings(){
  const cod=ctx.settings.cod_enabled!==false;
  return panel('Payment gateway status',paymentGateway()+automationCard()+
   '<div class="gateway-switch"><b>Razorpay · '+(ctx.settings.razorpay_enabled?'On':'Off')+'</b><p>'+(ctx.settings.razorpay_enabled?'New payments use Razorpay. Existing payment sessions stay linked.':'New payments use your direct bank UPI QR.')+'</p>'+btn(ctx.settings.razorpay_enabled?'Disable Razorpay':'Enable Razorpay','toggle-razorpay')+
   '<details><summary>Connection setup</summary><p>Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET in Supabase Edge Function secrets. Connect payment.captured in Razorpay to the webhook below. Keep keys out of the storefront.</p><code>https://usxrunyyvgvlvcfjgoyq.supabase.co/functions/v1/order-gateway</code></details></div>'+
'<p class="seller-footnote">Set your UPI ID in the billing profile to enable QR and app payments. Check unmatched credits in your bank before recording them. Both checkout options require UPI.</p>'+recordSummary('Edit delivery fee',[['Delivery fee',ctx.settings.delivery_fee?currency(ctx.settings.delivery_fee):'']])+'<form data-seller-form="delivery-fee" class="seller-inline-form"><label>Delivery fee (₹) <input name="fee" type="number" min="1" max="5000" step="1" required value="'+E(ctx.settings.delivery_fee??'')+'" placeholder="e.g. 49"></label><button class="seller-btn primary">Save fee</button>'+cancelEdit+'</form></details><p class="seller-footnote">Automatic approval is '+(ctx.settings.auto_approval?'on':'off')+'. Save your fee, select automatic ranges under Delivery zones, then enable approval. Saving a new fee resets approval.</p>'+(ctx.settings.delivery_fee?btn(ctx.settings.auto_approval?'Switch to seller review':'Enable auto approval · '+currency(ctx.settings.delivery_fee),'toggle-approval'):'')+(seller.upi_id||!cod?btn(cod?'Pause cash on delivery':'Enable cash on delivery','toggle-cod'):''));
 }
 function fulfilmentGuide(o){
  const linked=!!o.website_request_id,paid=o.payment==='paid';
  if(!linked||o.status==='cancelled'||o.status==='delivered'||o.payment==='refunded')return '';
  if(o.shipping_refunded)return '<p class="seller-notice">Shipping refunded. Cancel to restore stock.</p>';
  const step=o.status==='shipped'&&o.auto_checkout&&o.delivery_stage!=='out_for_delivery'?'Select Out for delivery and save the update before handover.':o.status==='awaiting_payment'?'Awaiting '+currency(o.payment_method==='cod'?o.shipping:o.total)+' via UPI. Check the exact bank credit before verifying.':o.status==='packing'&&o.auto_checkout?'Seal the parcel and mark packed before dispatch.':o.status==='shipped'?(paid?'Ask for the six-digit delivery code at handover. Enter it below to complete delivery.':'Collect '+currency(o.total-(o.shipping_paid||0))+' at the door. Record the cash reference before handover.'):
    o.payment_method==='upi_manual'&&!paid?'Check the UPI credit before dispatch. The buyer can pay from My orders.':
    o.status==='confirmed'?'Start packing when the items are ready.':'Check the courier and dispatch reference before marking this order shipped.';
  return '<p class="seller-notice"><strong>'+payLabel(o.payment_method)+'</strong> · '+step+'</p>';
 }
 function incomeSummary(){
  const totals={paid:0,fees:0,due:0,delivered:0};
  for(const o of sales){
   if(['returned','closed','cancelled'].includes(queueKey(o)))continue;
   const amount=Number(o.total);
   if(!Number.isFinite(amount)||amount<0)continue;
   if(o.payment==='paid'){
    totals.paid+=amount;
    if(o.status==='delivered')totals.delivered+=amount;
   }else if(o.payment_method==='cod'){
    const fee=Math.min(amount,Math.max(0,Number(o.shipping_paid)||0));
    totals.fees+=fee;
    if(o.status!=='awaiting_payment')totals.due+=amount-fee;
   }
  }
  return panel('Income & collections','<p>Latest '+sales.length+' orders (up to 500). Excludes cancelled, returned and refunded orders. Amounts include delivery charges and do not deduct costs.</p><div class="seller-stats">'+
   stat('Collected',currency(totals.paid+totals.fees),'Paid orders and COD advances','file')+
   stat('Delivered sales',currency(totals.delivered),'Paid and delivered','box')+
   stat('COD advances',currency(totals.fees),'Included in collections','file')+
   stat('COD outstanding',currency(totals.due),'Balance after advances','box')+'</div><button class="seller-btn secondary" data-seller-nav="billing">Open billing</button>');
 }
 function deliveryDesk(){
  if(!loaded)return '<p role="status">'+(loadError?'Delivery records unavailable. Refresh to retry.':'Loading deliveries…')+'</p>';
  const stages={confirmed:'Start packing',packing:'Prepare for dispatch',packed:'Dispatch parcel',shipped:'Update courier',out_for_delivery:'Complete handover'};
  const active=sales.filter(o=>Object.hasOwn(stages,queueKey(o)));
  const guide='<details class="order-guide"><summary>How to complete an order</summary><ol><li>Open Orders to approve requests and verify any required payment against the actual credit.</li><li>Open the order below, start packing and print the label. Mark packed when available.</li><li>Save courier details and dispatch reference. Publish tracking updates, then mark Out for delivery when the courier starts the final trip.</li><li>Record any COD balance collected. For website orders, ask for the delivery code at handover and confirm delivery. Never request a login code.</li><li>Open Billing to check the invoice and receipt.</li></ol></details>';
  return panel('Delivery queue · '+active.length,guide+(active.length?active.map(o=>{
   const due=o.payment_method==='cod'&&o.payment!=='paid'?Math.max(0,Number(o.total)-Number(o.shipping_paid||0)):0;
   return '<button class="dispatch-row" data-seller-action="open-order" data-id="'+E(o.id)+'"><span><strong>'+number(o.order_no)+'</strong> · '+E(pretty(queueKey(o)))+'<small>'+E(o.customer_snapshot?.name||'Customer')+(due?' · COD due '+currency(due):'')+'</small></span><b>'+stages[queueKey(o)]+' →</b></button>';
  }).join(''):'<p>No active deliveries in the latest 500 orders.</p>')+'<button class="seller-btn secondary" data-seller-nav="orders" data-queue="delivered">View delivered orders</button>');
 }
 function overview(){
  const published=ctx.products.filter(p=>p.status==='published'&&p.verified),low=published.filter(p=>p.stock<=5),statuses=['awaiting_payment','confirmed','packing','packed','shipped','delivered','cancelled'];
  return '<div class="seller-welcome"><div><h1>Seller overview</h1></div><button class="seller-btn primary" data-cloud="new">'+ico('plus')+' Add product</button></div>'+
   '<div class="seller-queue"><button class="seller-btn secondary" data-seller-nav="orders" data-queue="requests">'+ico('box')+' Requests · '+ctx.requests.filter(r=>!['closed','cancelled'].includes(r.status)).length+'</button><button class="seller-btn secondary" data-seller-nav="orders" data-queue="awaiting_payment">'+ico('check')+' Payments to verify · '+(claims.length+sales.filter(o=>o.gateway_payment&&o.status==='awaiting_payment').length)+'</button><button class="seller-btn secondary" data-seller-nav="billing">'+ico('print')+' Billing</button></div>'+
   '<div class="seller-stats">'+stat('Recorded orders',sales.length,'All loaded seller orders','box')+stat('In delivery',sales.filter(o=>['shipped','out_for_delivery'].includes(queueKey(o))).length,'Dispatched orders','box')+stat('Published products',published.length,ctx.products.filter(p=>p.status==='draft').length+' draft products','gift')+stat('Low stock',low.length,'At or below 5 units','box')+'</div>'+
   incomeSummary()+'<button class="seller-btn secondary" data-seller-nav="delivery">Open delivery queue</button>'+
   '<div class="seller-overview-grid">'+panel('Order fulfilment','<div class="seller-chart">'+statuses.map(s=>{const count=sales.filter(o=>o.status===s).length;return '<div class="seller-chart-row"><span>'+E(pretty(s))+'</span><div class="seller-bar"><i style="width:'+Math.min(100,count/Math.max(1,sales.length)*100)+'%"></i></div><b>'+count+'</b></div>'}).join('')+'</div>')+
   panel('Store readiness','<p class="seller-muted">'+(ctx.settings.requests_open?(ctx.settings.delivery_configured===false?'Add a delivery range':'Open for orders'):'Requests paused')+'</p>'+paymentGateway()+'<button class="seller-btn secondary" data-seller-nav="settings">Manage settings '+ico('arrow')+'</button>')+'</div>'+

   panel('Recent orders',sales.length?orderTable(sales.slice(0,8)):empty('No orders yet','Record a verified offline or chat order when you receive one.',btn('Create order','new-order','','primary')))+
   (low.length?panel('Restock alerts',catalogTable(low)): '')+'<details class="seller-fold"><summary>Getting started</summary><p>Add stock in Catalog and publish photos in the studio. Check delivery and billing in Settings before accepting orders.</p></details><p class="seller-footnote">Totals cover the latest 500 orders.</p>';
 }
 function catalogTable(rows){
  return rows.length?'<div class="seller-table-scroll"><table class="seller-table"><thead><tr><th>Product</th><th>Status</th><th>Price</th><th>Stock</th><th>Media</th><th>Manage</th></tr></thead><tbody>'+rows.map(p=>'<tr><td><div class="seller-product-cell">'+(p.images?.[0]?'<img width="45" height="45" loading="lazy" decoding="async" src="'+E(ctx.asset(p.images[0]))+'" alt="">':'<div class="seller-thumb" role="img" aria-label="Product photo unavailable">'+ico('camera')+'</div>')+'<div><b>'+E(p.name)+'</b><small>'+E(p.sku)+'</small></div></div></td><td>'+badge(p.status)+'</td><td>'+currency(p.price)+'</td><td><span class="'+(p.stock<=5?'seller-low':'')+'">'+E(p.stock)+'</span></td><td>'+E(p.images?.length||0)+' photo'+((p.images?.length||0)!==1?'s':'')+(p.model_path?' · GLB':'')+'</td><td><div class="seller-actions"><details class="mini-menu"><summary>Manage</summary><button class="seller-text-btn" data-cloud="edit" data-sku="'+E(p.sku)+'">Edit product</button><button class="seller-text-btn" data-seller-action="studio-product" data-sku="'+E(p.sku)+'">Preview</button>'+(p.status==='published'&&p.verified&&p.slug?'<button class="seller-text-btn" data-compose="launch" data-sku="'+E(p.sku)+'">Announce by email</button>':'')+'</details></div></td></tr>').join('')+'</tbody></table></div>':empty('No matching products','Add your first real product or change the search filter.');
 }
 function catalogRows(){return ctx.products.filter(p=>(catalogFilter==='all'||p.status===catalogFilter)&&(!filter||[p.name,p.sku,p.category].join(' ').toLowerCase().includes(filter.toLowerCase())))}
 function productEditor(p){
  const v=(k,d='')=>p?.[k]??d;
  return '<section class="seller-panel seller-product-editor"><div class="seller-panel-head"><div><h2>'+E(p?'Edit product · '+p.sku:'New product')+'</h2><p>'+E(p?.status==='published'?'Metadata changes update the live listing; new media remains in review until approved.':'Save a draft and approve real product images before publishing.')+'</p></div>'+
   (p?.status==='published'?'<button class="seller-btn secondary" data-cloud="unpublish" data-sku="'+E(p.sku)+'">Unpublish</button>':p?.images?.length?'<button class="seller-btn secondary" data-cloud="republish" data-sku="'+E(p.sku)+'">Republish</button>':'')+'</div>'+
   '<details class="seller-details" open><summary>Quick start · Add a product in 3 steps</summary><p>1. Enter the name, category, price and stock. Generate the SKU and slug.</p><p>2. Save the draft. Upload a clear front photo in Photo & 3D studio.</p><p>3. Review the photo, approve publication and check the storefront.</p><p class="seller-footnote">Keep stock at zero until inventory is ready. Never publish sample photos as real products.</p></details>'+
   '<form id="cloud-product" class="seller-form"><div class="seller-form-grid">'+
   label('SKU',input('sku',v('sku'),(p?'readonly ':'')+'required pattern="[A-Z0-9][A-Z0-9_-]{1,39}" placeholder="GIFT-001"'))+
   label('Product name',input('name',v('name'),'required maxlength="120" placeholder="e.g. Birthday chocolate hamper"'))+
   label('Product slug',input('slug',v('slug'),'pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="Auto-generated when blank"'))+
   (p?'':'<div><button type="button" class="seller-btn secondary" data-product-autofill>Generate SKU &amp; slug</button><p class="seller-footnote">Enter the product name first. Existing values are preserved.</p></div>')+
   label('Category','<select name="category">'+CATEGORIES.map(c=>opt2(c.id,c.name,v('category','chocolate'))).join('')+'</select>')+
   label('Price (₹)',input('price',v('price'),'type="number" min="1" max="1000000" step="0.01" inputmode="decimal" required'))+
   label('Available stock',input('stock',v('stock',0),'type="number" min="0" max="100000" required'))+
   '</div>'+label('Description',textarea('description',v('description'),'required minlength="5" maxlength="2000" rows="3"'))+
   '<div class="seller-form-grid">'+label('Contents (one per line)',textarea('contents',(p?.contents||[]).join('\n'),'rows="3"'))+label('Occasions (one per line)',textarea('occasions',(p?.occasions||[]).join('\n'),'rows="3"'))+'</div>'+
   '<label class="seller-check"><input type="checkbox" name="perishable" '+(p?.perishable?'checked':'')+'> Perishable product</label>'+
   '<details class="seller-details"><summary>SEO settings</summary><div class="seller-form-grid">'+label('SEO title',input('seo_title',v('seo_title'),'maxlength="70"'))+label('SEO description',textarea('seo_description',v('seo_description'),'maxlength="170" rows="2"'))+'</div><button type="button" class="seller-btn secondary small" data-seller-action="seo-generate">Suggest SEO text</button><p class="seller-footnote">Check the suggested text against this product’s details before saving.</p></details>'+ 
   '<div class="seller-editor-bottom"><button class="seller-btn primary" type="submit">'+ico('check')+' '+(p?'Save changes':'Save draft')+'</button><button class="seller-btn secondary" type="button" data-seller-nav="studio">Open media studio '+ico('arrow')+'</button></div></form></section>';
 }
 document.addEventListener('click',e=>{const b=e.target.closest('[data-cloud="new"],[data-cloud="edit"]');if(b)productEditorOpen=true},true);
 function catalog(){
  const p=ctx.products.find(x=>x.sku===ctx.activeSku);
  return '<div class="seller-welcome"><div><h1>Catalog & inventory</h1><p>Edit prices, update stock and publish gifts.</p></div><button class="seller-btn primary" data-cloud="new">'+ico('plus')+' New product</button></div>'+
  '<section class="seller-panel"><div class="seller-filter"><div class="seller-search">'+ico('search')+'<input type="search" enterkeyhint="search" data-seller-filter="catalog" aria-label="Search products" placeholder="Search by name, SKU or category" value="'+E(filter)+'" aria-label="Search catalog"></div><select aria-label="Catalog status" data-seller-catalog-status>'+['all','published','draft'].map(x=>opt2(x,pretty(x),catalogFilter)).join('')+'</select><span class="seller-muted">'+ctx.products.length+' listings</span></div><div id="seller-catalog-results">'+catalogTable(catalogRows())+'</div></section>'+
  (productEditorOpen?'<div class="seller-actions">'+btn('Close product editor','close-product-editor')+'</div>'+productEditor(p):'')+(productEditorOpen&&p?panel('Stock adjustment','<form data-seller-form="stock" data-sku="'+E(p.sku)+'" class="seller-inline-form">'+label('Set stock quantity',input('stock',p.stock,'type="number" min="0" max="100000" required'))+'<button class="seller-btn primary">Update stock</button></form><p class="seller-footnote">New orders reduce stock automatically. Use this for manual corrections.</p>'):'');
 }
 function packaging(){return '<div class="seller-welcome"><div><h1>Box template studio</h1><p>Enter product dimensions to create a printable dieline.</p></div></div>'+panel('Create a box template','<form class="seller-form" id="seller-box-template"><div class="seller-form-grid">'+label('Template name',input('name','G-store gift box','required maxlength="80"'))+label('Length (mm)',input('length','180','type="number" min="30" max="1000" required'))+label('Width (mm)',input('width','120','type="number" min="30" max="1000" required'))+label('Depth (mm)',input('depth','80','type="number" min="20" max="500" required'))+label('Glue flap (mm)',input('glue','15','type="number" min="8" max="60" required'))+'</div><p class="seller-footnote">This is a dimensioned cutting/fold guide for prototyping. Confirm board thickness, printer scale and tuck/closure allowance with your packaging vendor before production.</p><div class="seller-actions"><button class="seller-btn secondary" type="button" data-seller-action="preview-box">Preview dieline</button><button class="seller-btn primary" type="button" data-seller-action="download-box">Download SVG</button></div></form><div class="seller-box-preview" id="seller-box-preview" aria-live="polite"><p class="seller-muted">Enter dimensions and preview the printable dieline.</p></div>')+panel('How to use it','<ol class="seller-steps"><li>Measure the packed gift, including protective wrap.</li><li>Enter internal dimensions in millimetres and add your vendor’s board allowance.</li><li>Download SVG and print at 100% scale for a paper fit check.</li><li>Ask the packaging vendor to validate material, glue tabs and closure before bulk cutting.</li></ol>');}
 const checks=[
  ['Where can I build a personalised hamper in Mumbai?','/gift-guide'],
  ['Does G-store deliver to Powai or Ghatkopar?','/about.html'],
  ['How do I check a Mumbai Suburban delivery PIN?','/delivery.html'],
  ['What do I pay upfront for COD?','/payments.html'],
  ['Where can I download my invoice?','/payments.html'],
  ['How can I track a gift without signing in?','/support.html'],
  ['How long do I have to return a gift?','/legal.html'],
  ['How do I report a damaged gift?','/support.html']
 ];
 function monthly(month=new Date(Date.now()+19800000).toISOString().slice(0,7)){
  if(!/^\d{4}-\d{2}$/.test(month))return monthly();
  const sources=['On page','Google','ChatGPT'];
  let values={};
  try{values=JSON.parse(localStorage.getItem('gstore.visibility.'+month))||{}}catch{}
  const rows=checks.map(([question,path],i)=>[question,...sources.map((_,j)=>['Yes','No'].includes(values[i+'-'+j])?values[i+'-'+j]:'Unchecked')]);
  const csv=[['Month','Question',...sources],...rows.map(row=>[month,...row])].map(row=>row.map(s=>'"'+s.replaceAll('"','""')+'"').join(',')).join('\r\n');
  return `<div class="visibility"><label>Review month <input type="month" value="${month}" data-month></label>
   <a href="data:text/csv;charset=utf-8,${encodeURIComponent(csv)}" download="visibility-${month}.csv">Export CSV</a>
   <p>Check each page, then try the question in Google and a fresh ChatGPT conversation. Mark Yes only when G-store appears. Results are saved on this device by month.</p>
   ${rows.map(([q,...cells],i)=>`<div><a href="${checks[i][1]}" target="_blank" rel="noopener">${q} ↗</a>${cells.map((cell,j)=>`<label>${sources[j]}<select aria-label="${q} — ${sources[j]}" data-answer="${i}-${j}">${['Unchecked','Yes','No'].map(v=>opt2(v,v,cell)).join('')}</select></label>`).join('')}</div>`).join('')}
   <small role="status">${rows.filter(row=>row.includes('No')).length} questions with gaps · ${rows.filter(row=>row.includes('Unchecked')).length} incomplete</small></div>`;
 }
 document.addEventListener('change',e=>{
  const el=e.target,root=el.closest?.('.visibility');
  if(!root||!ctx)return;
  const month=root.querySelector('[data-month]').value;
  if(el.matches('[data-month]')){root.outerHTML=monthly(month);return}
  if(!el.matches('[data-answer]'))return;
  try{
   const key='gstore.visibility.'+month;
   localStorage.setItem(key,JSON.stringify(Object.fromEntries([...root.querySelectorAll('[data-answer]')].map(x=>[x.dataset.answer,x.value]))));
   const id=el.dataset.answer;
   root.outerHTML=monthly(month);
   document.querySelector('[data-answer="'+id+'"]')?.focus({preventScroll:true});
  }catch{root.querySelector('[role=status]').textContent='Storage unavailable. Your changes could not be saved.'}
 });
 function searchTools(){
  const held=ctx.products.filter(p=>p.status==='published'&&(!p.verified||window.GiftSEO&&!window.GiftSEO.eligible({...p,cloud:true})));
  return `<div class="seller-form">
    <h3>Search visibility</h3>
    ${held.length?'<p class="seller-notice">Excluded from search. Check verification and replace test copy in the catalog for '+held.map(p=>E(p.name)).join(', ')+'.</p>':''}
    <p>Verify the store URL in Google Search Console and Bing Webmaster Tools. Submit the sitemap and inspect the home page. Review indexing before comparing results.</p>
    <div class="seller-actions">${[['Google Search Console','https://search.google.com/search-console/'],['Bing Webmaster Tools','https://www.bing.com/webmasters/'],['Sitemap','/sitemap.xml'],['Google Trends India','https://trends.google.com/trends/explore?geo=IN']].map(([name,url])=>'<a class="seller-btn secondary small" target="_blank" rel="noopener noreferrer" href="'+url+'">'+name+'</a>').join('')}</div>
    <h3>Daily gift trends</h3>
    <p>Compare the past day in India. Check rising queries against local delivery and actual stock before planning a story.</p>
    <div class="seller-actions"><a class="seller-btn secondary" target="_blank" rel="noopener noreferrer" href="https://trends.google.com/trends/explore?date=now%201-d&amp;geo=IN&amp;q=gift%20hamper%2Cbirthday%20hamper%2Canniversary%20gift">Compare gifting searches</a></div>
    <h3>Published gift guides</h3>
    <ul>${['/gift-guide',...Object.keys(GiftSEO.topics)].map(route=>'<li><a class="seller-text-btn" href="'+route+'" target="_blank" rel="noopener">'+E(GiftSEO.page(route).heading)+'</a></li>').join('')}</ul>
    <h3>Searches with growth potential</h3>
    <p>Export Performance → Search results from Search Console. Unzip the report and choose Queries.csv in English. Results stay in this tab and clear when you leave the panel.</p>
    <label class="seller-label">Search Console queries<input type="file" accept=".csv,text/csv" data-query-file></label>
    <div data-query-results aria-live="polite"></div>
    <small>Ranked by impressions for average positions 4–20. These are your site’s impressions, separate from Google Trends results. Compare the same date range after editing the page.</small>
  </div>`;
 }
 function queryReport(csv){
  const rows=[];let row=[],field='',quoted=false;
  function fail(){throw Error('Choose an English Queries.csv with query, clicks, impressions and position columns.')}
  for(let i=0;i<=csv.length;i++){
   const c=csv[i]??'\n';
   if(c==='"'){
    if(quoted&&csv[i+1]==='"'){field+='"';i++}else quoted=!quoted;
   }else if(!quoted&&(c===','||c==='\n')){
    row.push(field.trim());field='';
    if(c==='\n'){if(row.some(Boolean))rows.push(row);row=[]}
   }else field+=c;
  }
  if(quoted||!rows.length)fail();
  const headers=rows.shift().map(x=>x.toLowerCase());
  const keys=[headers.findIndex(x=>['top queries','query','queries'].includes(x)),...['clicks','impressions','position'].map(x=>headers.indexOf(x))];
  if(keys.includes(-1))fail();
  const data=rows.map(r=>{
   const [q,...metrics]=keys.map(k=>r[k]);
   if(!q||metrics.some(v=>!v||!/^\d+(?:\.\d+)?$/.test(v)))fail();
   const [clicks,views,position]=metrics.map(Number);
   if(!Number.isSafeInteger(views)||!Number.isSafeInteger(clicks)||clicks>views||position<=0||!Number.isFinite(position))fail();
   return {q,clicks,views,position};
  });
  const views=data.reduce((s,r)=>s+r.views,0),clicks=data.reduce((s,r)=>s+r.clicks,0);
  const picks=data.filter(r=>r.position>=4&&r.position<=20&&r.views).sort((a,b)=>b.views-a.views).slice(0,15);
  return '<p>'+data.length+' queries · '+views+' impressions · '+clicks+' clicks · '+(views>0&&clicks>=0&&clicks<=views?(clicks*100/views).toFixed(1)+'% CTR':views===0&&clicks===0?'No impressions':'Check imported counts')+'</p>'+
   (picks.length?'<div class="seller-table-scroll"><table class="seller-table"><thead><tr><th>Query</th><th>Impressions</th><th>Clicks</th><th>Avg. position</th></tr></thead><tbody>'+picks.map(r=>'<tr><td>'+E(r.q)+'</td><td>'+r.views+'</td><td>'+r.clicks+'</td><td>'+r.position+'</td></tr>').join('')+'</tbody></table></div><p>Open each query in Search Console to find its landing page. Answer the shopper’s question in the title and visible copy, then link to a relevant product.</p>':'<p>No queries in the 4–20 range for this export.</p>');
 }
 document.addEventListener('change',async e=>{
  if(!ctx||!e.target.matches('[data-query-file]'))return;
  const file=e.target.files[0],output=document.querySelector('[data-query-results]');
  if(!file||!output)return;
  if(file.size>2000000){output.textContent='Use a CSV smaller than 2 MB.';return}
  try{const html=queryReport(await file.text());if(output.isConnected&&e.target.files[0]===file)output.innerHTML=html}
  catch(err){output.textContent=err.message}
 });
 function insights(){const tally=Object.create(null);for(const o of sales){if(o.status==="cancelled")continue;for(const i of o.items||[]){const k=i.name||i.sku;tally[k]=(tally[k]||0)+Number(i.qty||0)}}const top=Object.entries(tally).sort((a,b)=>b[1]-a[1]).slice(0,5),paid=sales.filter(o=>o.payment==='paid'&&o.status!=='cancelled'),revenue=paid.reduce((n,o)=>n+Number(o.total||0),0),low=ctx.products.filter(p=>p.status==='published'&&p.stock<=5);return '<div class="seller-welcome"><div><h1>Marketing insights</h1><p>Based on orders, products and customer requests.</p></div><button class="seller-btn secondary" data-seller-action="refresh">Refresh data</button></div><div class="seller-stats">'+stat('Recorded orders',sales.length,'Loaded seller orders','box')+stat('Paid revenue',currency(revenue),'Paid orders only','file')+stat('Open requests',ctx.requests.filter(r=>!['closed','cancelled'].includes(r.status)).length,'Needs seller follow-up','users')+stat('Low-stock listings',low.length,'Published with 5 or fewer units','gift')+'</div>'+panel('Product demand from orders',top.length?'<ol class="seller-insight-list">'+top.map(([n,q])=>'<li><span>'+E(n)+'</span><b>'+q+' units</b></li>').join('')+'</ol>':'<p class="seller-muted">Product rankings appear after the first completed order.</p>')+panel('Monthly visibility check',monthly())+panel('Search demand',searchTools())+panel('Suggested actions',low.length?'<ul><li>Review stock and replenishment for '+low.map(p=>E(p.name)).join(', ')+'.</li><li>Use best-selling order items in homepage and campaign creative.</li><li>Ask customers before sending marketing email; use the existing opt-in list.</li></ul>':'<ul><li>Review open requests daily and record confirmed orders.</li><li>Use best-selling order items in homepage and campaign creative.</li><li>Ask customers before sending marketing email; use the existing opt-in list.</li></ul>');}
 function modelPreview(url='',photo='',title='3D model preview',subject='Selected product'){
  return '<div class="seller-model" data-seller-model-root data-model-url="'+E(url)+'"><div class="seller-model-stage" data-model-stage>'+ (photo?'<img src="'+E(photo)+'" alt="'+E(subject)+'" decoding="async" class="seller-model-photo">':'<div class="seller-model-placeholder">'+ico('gift')+'<span>Drop or choose a GLB model</span></div>')+'<div class="seller-model-canvas" data-model-canvas></div></div><div class="seller-model-controls"><span data-model-status>'+E(url?'Loading model…':title)+'</span><div><button type="button" data-model-camera="front" class="seller-btn small secondary">Front</button><button type="button" data-model-camera="back" class="seller-btn small secondary">Back</button><button type="button" data-model-camera="top" class="seller-btn small secondary">Top</button><button type="button" data-model-camera="reset" class="seller-btn small secondary">Reset</button></div></div><p class="seller-footnote">Drag to orbit · scroll or pinch to zoom. Actual GLB geometry, not an AI-generated approximation.</p></div>';
 }
 function studio(){
  const p=ctx.products.find(x=>x.sku===ctx.activeSku),j=ctx.jobs.find(x=>x.id===ctx.activeJob),model=ctx.previews.find(v=>v.kind==='model'),cuts=ctx.previews.filter(v=>v.kind==='cutout');
  const photo=cuts[0]?.url||(p?.images?.[0]?ctx.asset(p.images[0]):''),url=model?.url||(p?.model_path?ctx.asset(p.model_path):'');
  return '<div class="seller-welcome"><div><h1>Photo & 3D studio</h1><p>Review photos, cutouts and 3D models before publishing.</p></div><button type="button" class="seller-btn secondary" data-seller-nav="catalog">Catalog '+ico('arrow')+'</button></div>'+
   '<section class="seller-panel"><div class="seller-inline-form">'+label('Select product','<select data-seller-studio-select><option value="">Choose a saved product</option>'+ctx.products.map(x=>opt2(x.sku,x.name+' · '+x.sku,p?.sku)).join('')+'</select>')+(p?badge(p.status):'<span class="seller-muted">Save a product in Catalog first.</span>')+'</div></section>'+
   (p?'<div class="seller-studio-grid">'+panel('3D inspection',modelPreview(url,photo,undefined,p?.name||'Selected product'))+
   panel('Direct GLB upload','<form id="cloud-model-direct" class="seller-form" data-sku="'+E(p.sku)+'"><div class="seller-drop">'+ico('upload')+'<strong>Upload your .GLB model</strong><small>Embedded textures · up to 25 MB</small><input name="model" type="file" accept=".glb,model/gltf-binary" required data-seller-model-input></div><p id="seller-file-meta" class="seller-footnote">Choose a file to preview before uploading.</p>'+(p.status==='published'?'<label class="seller-check"><input type="checkbox" name="publish_now"> Directly attach and publish to this existing live product after confirmation</label>':'')+'<button type="submit" class="seller-btn primary">'+ico('upload')+' Upload model</button></form><p class="seller-footnote">Models stay private unless published directly. Full 3D requires a valid, self-contained GLB.</p>')+'</div>'+
   panel('Capture real product photos','<form id="cloud-media" class="seller-form" data-sku="'+E(p.sku)+'"><p class="seller-muted">Photograph the same object at consistent angles on a plain, contrasting background. Upload at least the front view for a new photo set.</p><label class="seller-check"><input type="checkbox" name="remove_bg" checked> Remove plain backgrounds automatically</label><div class="seller-capture-grid">'+ctx.views.map((name,i)=>'<label class="seller-capture"><span class="seller-capture-thumb" data-seller-photo-thumb="'+i+'">'+ico('camera')+'</span><b>'+E(name)+'</b><input name="view'+i+'" type="file" accept="image/jpeg,image/png,image/webp" data-seller-photo="'+i+'" aria-label="'+E(name)+' photograph"></label>').join('')+'</div><button type="submit" class="seller-btn primary">'+ico('upload')+' Upload photos to review</button></form>'):'')+
   panel('Capture review queue',ctx.jobs.length?'<div class="seller-table-scroll"><table class="seller-table"><thead><tr><th>Product</th><th>Created</th><th>Files</th><th>Status</th><th>Action</th></tr></thead><tbody>'+ctx.jobs.map(x=>'<tr><td>'+E(x.sku)+'</td><td>'+E(date(x.created_at))+'</td><td>'+x.captures.length+'</td><td>'+badge(x.status)+'</td><td><button class="seller-btn small secondary" data-cloud="review" data-job="'+E(x.id)+'">Review</button>'+(x.status==='published'?'<small>Protected</small>':'<button class="seller-text-btn" data-cloud="delete-capture" data-job="'+E(x.id)+'">Delete</button>')+'</td></tr>').join('')+'</tbody></table></div>':empty('No capture jobs','Upload a photo set or model to create a private review.'))+
   (j?panel('Review · '+j.sku,'<p class="seller-muted">Inspect original captures and background-free cutouts. The GLB is loaded in the 3D inspection panel above.</p><div class="seller-review-grid">'+ctx.previews.filter(x=>x.kind!=='model').map(x=>x.url?'<figure><img width="320" height="240" loading="lazy" decoding="async" src="'+E(x.url)+'" alt=""><figcaption>'+E(x.label)+'</figcaption></figure>':'').join('')+'</div>'+(cuts.length>=4?'<div class="seller-photo-spin"><div><img id="seller-spin-photo" width="150" height="150" decoding="async" src="'+E(cuts[0].url)+'" alt="'+E(cuts[0].label||'Product angle 1')+'"></div><label>Photo spin (actual capture sequence)<input type="range" min="0" max="'+(cuts.length-1)+'" value="0" data-seller-spin></label></div>':'')+(model?'<p class="seller-notice">GLB loaded for private inspection. Use Front, Back, Top and orbit toolbar.</p>':'')+'<div class="seller-actions"><button class="seller-btn primary" data-cloud="publish" data-job="'+E(j.id)+'" '+(j.status!=='review'?'disabled':'')+'>Approve & publish</button><button class="seller-btn secondary" data-cloud="retake" data-job="'+E(j.id)+'" '+(j.status!=='review'?'disabled':'')+'>Needs retake</button></div>'):'');
 }
 function orderTable(rows){
  return rows.length?'<div class="seller-table-scroll"><table class="seller-table order-links"><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Amount</th><th>Fulfilment</th><th>Payment</th>'+'</tr></thead><tbody>'+rows.map(o=>'<tr><td><button class="seller-text-btn" data-seller-action="open-order" data-id="'+E(o.id)+'">'+number(o.order_no)+' ↗</button><small>'+E(o.auto_checkout?'Website':pretty(o.channel))+'</small></td><td>'+E(o.customer_snapshot?.name)+'</td><td>'+E(date(o.created_at))+'</td><td><b>'+currency(o.total)+'</b></td><td>'+badge(o.status==='shipped'?o.delivery_stage||'shipped':o.status)+'</td><td>'+badge(o.shipping_refunded?'fee refunded':o.payment==='unpaid'&&o.shipping_paid?'part paid':o.payment)+'<small>'+payLabel(o.payment_method)+'</small>'+((claims.some(c=>c.sale_id===o.id)||o.gateway_payment)&&o.status==='awaiting_payment'?'<small class="seller-low">Verify credit</small>':'')+'</td>'+'</tr>').join('')+'</tbody></table></div>':empty('No orders found','Create an order or select a different filter.');
 }
 const indiaDay=(days=0)=>new Date(Date.now()+days*86400000).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'});
 const payMatch=o=>payFilter==='all'||(o.payment_method==='cod'?'cod':'prepaid')===payFilter;
 const queueKey=o=>o.returned_at?'returned':o.payment==='refunded'||o.shipping_refunded||o.status==='cancelled'?'closed':o.status==='shipped'&&o.delivery_stage==='out_for_delivery'?'out_for_delivery':o.status;
 const incoming=()=>ctx.requests.filter(r=>!['closed','cancelled'].includes(r.status)&&payMatch(r)&&matchDay(r));
 const methods=v=>[['all','All payments'],['prepaid','Prepaid'],['cod','Cash on delivery']].map(([k,n])=>opt2(k,n,v)).join('');
 function matchDay(o){
  if(orderDateFilter==='all')return true;
  const d=new Date(o.created_at).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'});
  if(orderDateFilter==='custom')return (!fromDay||d>=fromDay)&&(!toDay||d<=toDay);
  if(orderDateFilter==='yesterday')return d===indiaDay(-1);
  return d>=indiaDay(1-Number(orderDateFilter))&&d<=indiaDay();
 }
 function dateFields(){
  return '<select aria-label="Order dates" data-range>'+[['all','All dates'],['1','Today'],['yesterday','Yesterday'],['7','Last 7 days'],['15','Last 15 days'],['30','Last 30 days'],['custom','Custom range']].map(([v,t])=>opt2(v,t,orderDateFilter)).join('')+'</select>'+(orderDateFilter==='custom'?input('start',fromDay,'type="date" aria-label="From date" data-from')+input('end',toDay,'type="date" aria-label="To date" data-to'):'');
 }
 const stages=[['all','All orders'],['requests','New orders'],['awaiting_payment','Payment due'],['confirmed','Confirmed'],['packing','Packing'],['packed','Ready to ship'],['shipped','Shipped'],['out_for_delivery','Out for delivery'],['delivered','Delivered'],['closed','Cancelled / refunded'],['returned','Returned']];
 function queues(){
  const rows=sales.filter(o=>payMatch(o)&&matchDay(o));
  return dateFields()+'<select data-stage aria-label="Order stage">'+stages.map(([key,name])=>{
   const count=key==='requests'?incoming().length:key==='all'?rows.length:rows.filter(o=>queueKey(o)===key).length;
   return opt2(key,name+' ('+count+')',orderFilter);
  }).join('')+'</select>';
 }
 function pdfButtons(id){
  const list=[['label','4 × 6 shipping labels'],['a4','A4 shipping labels'],['invoices','Invoices & receipts'],['register','Daily register']];
  return '<div class="print-pick"><select name="format" aria-label="Print format">'+list.filter(([k])=>!id||['label','a4'].includes(k)).map(([k,n])=>opt2(k,n,'label')).join('')+'</select>'+btn('Download PDF','dispatch-pdf','data-id="'+E(id||'')+'"','primary')+'</div>';
 }
 function printPanel(open=false){
  return '<details class="seller-fold print-batch" '+(open?'open':'')+'><summary>Print centre · Labels, invoices & register</summary><div class="seller-form-grid">'+
   label('Date in India',input('day',indiaDay(),'type="date" required'))+
   label('Include','<select name="scope"><option value="issued">Bills issued on date</option><option value="monthly">Bills in selected month</option><option value="ordered">Orders received on date</option><option value="ready">All awaiting dispatch · any date</option></select>')+
   label('Payment','<select name="method">'+methods('all')+'</select>')+'</div><p class="seller-muted">Download a PDF and print at actual size. Labels include paid or fee-cleared parcels before delivery. A4 fits two labels. The register counts receipts on the chosen date.</p><div class="seller-actions">'+pdfButtons()+'</div><small role="status" data-print-status></small></details>';
 }
 const presets=()=>'<div class="seller-actions">'+btn('Arriving today','eta-preset','data-id="0"','secondary small')+btn('Arriving tomorrow','eta-preset','data-id="1"','secondary small')+'</div>';
 function parcelTools(o){
  if(!o.parcel_code||o.status==='awaiting_payment')return '';
  const live=['confirmed','packing','packed','shipped'].includes(o.status)&&o.payment!=='refunded'&&!o.shipping_refunded;
  return '<section class="parcel-tools"><small>Tracking ID · No login required</small><strong>'+E(window.GStoreCommerce.parcelId(o.parcel_code))+'</strong><div class="seller-actions">'+btn('Copy tracking link','copy-tracking','data-id="'+E(o.parcel_code)+'"')+'</div><small role="status" data-print-status></small>'+
   (live&&o.parcel_message?'<p>Current update · '+E(o.parcel_message)+'</p>':'')+
   (live?'<details><summary>Notify buyer · delivery date and time</summary>'+presets()+'<form class="seller-form" data-seller-form="parcel-note" data-id="'+E(o.id)+'">'+label('Public delivery update','<textarea required name="note" minlength="3" maxlength="220" rows="2" placeholder="Your gift is packed and ready for collection."></textarea>')+label('Expected arrival (optional)',input('eta','','type="date" min="'+indiaDay()+'"'))+deliveryWindowFields()+'<small>Visible to anyone with the tracking ID. Avoid personal details and codes.'+(o.auto_checkout&&o.website_request_id?' Also emailed to the buyer.':'')+'</small><button class="seller-btn primary">Publish delivery update</button></form></details>':'')+'</section>';
 }
 function orderRows(){return sales.filter(o=>matchDay(o)&&payMatch(o)&&(orderFilter==='all'||queueKey(o)===orderFilter)&&(!filter||[number(o.order_no),o.customer_snapshot?.name,o.customer_snapshot?.phone,o.customer_snapshot?.email,o.courier,o.shipping_reference,o.parcel_code,window.GStoreCommerce.parcelId(o.parcel_code)].join(' ').toLowerCase().includes(filter.toLowerCase())))}
 function orderLine(){const items=ctx.products.filter(p=>p.status==='published'&&p.verified&&p.stock>0);return '<div class="seller-order-line"><label class="seller-label">Product<select data-line-sku required><option value="">Select published product</option>'+items.map(p=>'<option value="'+E(p.sku)+'">'+E(p.name)+' · '+currency(p.price)+' · '+p.stock+' available</option>').join('')+'</select></label>'+label('Qty','<input data-line-qty type="number" value="1" min="1" max="100" required>')+'<button type="button" class="seller-btn secondary small" data-seller-action="remove-line">Remove</button></div>'}
 function orderForm(){
  const active=customers.filter(c=>!c.archived);
  return panel('Record a new order',!active.length?empty('Add a customer first','Create a private customer record to associate with this order.',btn('Add customer','new-customer','','primary')):!ctx.products.some(p=>p.status==='published'&&p.verified&&p.stock>0)?empty('No sellable products','Publish a product with available stock before recording an order.','<button class="seller-btn primary" data-seller-nav="catalog">Manage catalog</button>'):'<form data-seller-form="sale" class="seller-form"><div class="seller-form-grid">'+label('Customer','<select name="customer" required><option value="">Select customer</option>'+active.map(c=>opt2(c.id,customerLabel(c),selectedCustomer)).join('')+'</select>')+label('Sales channel','<select name="channel">'+['manual','whatsapp','phone','in_person','other'].map(v=>opt2(v,pretty(v),'manual')).join('')+'</select>')+'</div><div id="seller-order-lines">'+orderLine()+'</div>'+btn(ico('plus')+' Add item','add-line')+'<div class="seller-form-grid">'+label('Delivery charge (₹)',input('shipping',0,'type="number" min="0" max="100000" required'))+label('Discount (₹)',input('discount',0,'type="number" min="0" max="100000000" required'))+'</div>' +label('Order / gift note',textarea('note','','rows="2" maxlength="500"'))+'<div class="seller-amount"><span>Estimated total</span><strong data-seller-order-estimate>₹0</strong></div><p class="seller-footnote">The database sets prices and deducts stock only when the order is created. No payment is taken.</p><button class="seller-btn primary">Create order & reserve stock</button></form>');
 }
 function deliveryWindow(d){const from=d.eta_from||'',to=d.eta_to||'';if(!from&&!to)return d.note.trim();if(!d.eta||!from||!to||from>=to)throw Error('Select an arrival date and a valid start and end time.');const fmt=t=>{const [h,m]=t.split(':').map(Number);return (h%12||12)+':'+String(m).padStart(2,'0')+' '+(h>=12?'PM':'AM')};const note='Expected delivery: '+new Date(d.eta+'T12:00:00+05:30').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'})+' between '+fmt(from)+' and '+fmt(to)+' IST. '+d.note.trim();if(note.length>220)throw Error('Shorten the delivery note to fit the tracking update.');return note.trim()}
 function deliveryWindowFields(){return '<div class="seller-form-grid">'+label('Arrival from (IST)',input('eta_from','','type="time"'))+label('Arrival until (IST)',input('eta_to','','type="time"'))+'</div><small>Optional time window. Choose a date and both times to notify the buyer.</small>'}
 function shipmentPanel(o){
  const initial=o.status===(o.auto_checkout?'packed':'packing');
  if(!o.website_request_id||(!initial&&o.status!=='shipped')||o.payment==='refunded'||o.shipping_refunded)return '';
  const options=[['out_for_delivery','Out for delivery'],['attempted','Delivery attempted'],['delayed','Delivery delayed'],['in_transit','Back in transit'],['update','Update courier or ETA']].filter(([id])=>id!==o.delivery_stage&&(id!=='attempted'||o.delivery_stage==='out_for_delivery'));
  const control=initial?'<input type="hidden" name="step" value="shipped">':label('Publish update','<select required name="step"><option value="">Select update</option>'+options.map(([id,title])=>'<option value="'+id+'" '+(id==='out_for_delivery'?'selected':'')+'>'+title+'</option>').join('')+'</select>');
  return '<section class="seller-shipment"><h3>'+(initial?'Dispatch parcel':'Shipment · '+E(pretty(o.delivery_stage||'in_transit')))+'</h3>'+presets()+'<form class="seller-form" data-seller-form="shipment" data-id="'+E(o.id)+'"><div class="seller-form-grid">'+
   label('Courier or local delivery',input('courier',o.courier||(o.parcel_code?'Local delivery':''),'required minlength="2" maxlength="80" placeholder="e.g. Local delivery"'))+
   label('Tracking or dispatch number',input('tracking',o.shipping_reference||(!o.courier&&o.parcel_code?number(o.order_no):''),'required minlength="2" maxlength="180"'))+
   label('Revised delivery date (optional)',input('eta','','type="date"'))+control+'</div>'+deliveryWindowFields()+
   label('Public delivery note','<textarea name="note" maxlength="220" rows="2" placeholder="Required for delays and delivery attempts"></textarea>')+
   '<small>Anyone with the tracking ID can see this. Leave out personal details and codes.</small><button class="seller-btn primary">'+(initial?'Mark shipped':'Publish tracking update')+'</button></form></section>';
 }
 function mailOptions(o,issued){
  if(!o?.customer_snapshot?.email||o.status==='awaiting_payment')return '';
  const brand=window.GStoreBrandStudio;
  const opts=[...(issued&&o.status!=='cancelled'&&o.payment!=='refunded'?[['invoice','Invoice PDF']]:[]),...brand.types.filter(([k])=>brand.eligible(o,k))];
  if(!opts.length)return '';
  return '<details class="work-fold mail-buyer no-print"><summary>Email buyer</summary><p>'+E(o.customer_snapshot.email)+'</p><div class="print-pick"><select aria-label="Email template">'+opts.map(([k,n])=>opt2(k,n,issued?'invoice':'tracking')).join('')+'</select>'+btn('Preview email','direct-mail','data-id="'+E(o.id)+'"','primary')+'</div><small role="status"></small></details>';
 }
  function manualOptions(o){
  if(!o||['cancelled','delivered'].includes(o.status)||o.payment==='refunded'||o.shipping_refunded||o.returned_at)return [];
  const linked=!!o.website_request_id,atDoor=!linked||!o.auto_checkout||o.delivery_stage==='out_for_delivery';
  const eligible=o.payment==='paid'||(o.payment_method==='cod'&&Number(o.shipping_paid)>=Number(o.shipping));
  const opts=[];
  if(o.payment==='unpaid'&&(!linked||(o.payment_method==='cod'?(o.auto_checkout&&o.status==='awaiting_payment'||o.status==='shipped'&&atDoor):o.payment_method==='upi_manual'||(o.status==='awaiting_payment'&&o.gateway_payment))))opts.push(['payment',o.payment_method==='cod'&&o.status==='awaiting_payment'?'Verify delivery fee':o.payment_method==='cod'?'Record cash collected':'Verify payment manually']);
  if(o.status==='confirmed'&&(!o.auto_checkout||eligible))opts.push(['packing','Start packing']);
  if(o.status==='packing'&&(!o.auto_checkout||eligible))opts.push([o.auto_checkout?'packed':'shipped',o.auto_checkout?'Mark ready to ship':'Mark shipped']);
  if(o.status==='packed'&&eligible)opts.push(['shipped','Mark shipped']);
  if(o.status==='shipped'&&linked&&o.delivery_stage!=='out_for_delivery')opts.push(['out_for_delivery','Mark out for delivery']);
  if(o.status==='shipped'&&atDoor&&o.payment==='paid')opts.push(['delivered','Confirm actual delivery manually']);
  return opts;
 }
 function manualOrderPanel(o){
  const opts=manualOptions(o);if(!opts.length)return '';
  const amount=o.payment_method==='cod'?(o.status==='awaiting_payment'?o.shipping:o.total-Number(o.shipping_paid||0)):o.total;
  const fields=key=>{
   if(key==='payment')return '<p class="seller-muted">Verify the actual credit or cash received before recording it. This does not charge the customer.</p>'+label('Verified amount (₹)',input('amount',amount,'type="number" step="0.01" min="0.01" required'))+label('Bank UTR / payment / cash receipt reference',input('reference',o.gateway_payment||claims.find(c=>c.sale_id===o.id)?.reference||'','required minlength="3" maxlength="180" autocomplete="off"'));
   if(['shipped','out_for_delivery'].includes(key))return (o.website_request_id?label('Courier',input('courier',o.courier||'','required minlength="2" maxlength="80" placeholder="e.g. Local delivery"')):'')+label('Dispatch reference',input('reference',o.shipping_reference||'','required minlength="2" maxlength="180" placeholder="Actual dispatch reference"'));
   if(key==='delivered')return '<p class="seller-notice">Only use this after confirmed handover when the normal delivery code process is unavailable. A proof reference is required.</p>'+label('Handover proof / courier confirmation reference',input('reference','','required minlength="5" maxlength="180"'));
   return '';
  };
  return '<details class="work-fold" id="manual-order-status"><summary>Edit status / manual approval</summary><p class="seller-muted">Recover a missed automatic update. Select the next valid action; all changes are recorded in Activity &amp; references.</p><form class="seller-form" data-seller-form="manual-status" data-id="'+E(o.id)+'" data-expected="'+E(o.updated_at)+'">'+label('Action','<select name="action" data-manual-status-action required>'+opts.map(([key,name])=>opt2(key,name,opts[0][0])).join('')+'</select>')+'<div class="seller-form-grid">'+opts.map(([key])=>'<fieldset style="grid-column:1/-1;min-width:0;border:0;padding:0;margin:0" data-manual-fields="'+key+'" '+(key===opts[0][0]?'':'hidden disabled')+'>'+fields(key)+'</fieldset>').join('')+'</div>'+label('Reason for manual update',textarea('reason','','required minlength="5" maxlength="250" rows="2" placeholder="e.g. bank credit verified but automatic matching failed"'))+'<label><input type="checkbox" name="verified" required> I confirm the payment or fulfilment event actually occurred.</label><button class="seller-btn primary" type="submit">Save verified update</button></form></details>';
 }
 function orderJourney(o){
 const steps=[['awaiting_payment','Payment'],['confirmed','Confirmed'],['packing','Packing'],['packed','Ready to ship'],['shipped','Shipped'],['out_for_delivery','Out for delivery'],['delivered','Delivered']];
 const current=o.status==='shipped'&&o.delivery_stage==='out_for_delivery'?'out_for_delivery':o.status;
 const index=steps.findIndex(x=>x[0]===current);
 if(o.status==='cancelled'||o.payment==='refunded'||o.shipping_refunded)return '<p class="seller-notice">Order closed · '+E(o.status==='cancelled'?'Cancelled':'Refund recorded')+'</p>';
 const next={awaiting_payment:'Verify payment or delivery fee',confirmed:'Start packing',packing:'Finish packing',packed:'Download label and dispatch',shipped:'Update delivery progress',out_for_delivery:o.payment==='paid'?'Confirm delivery with buyer code':'Record COD collection, then confirm delivery',delivered:'Order complete'}[current]||'Review order';
 return '<section class="seller-panel"><div class="seller-panel-head"><h2>Order progress</h2>'+ (manualOptions(o).length?btn('Edit status','edit-order-status'):'')+'</div><p class="seller-muted">Payment: <strong>'+E(pretty(o.payment))+'</strong>'+ (o.payment_method==='cod'?' · Delivery fee received: '+currency(o.shipping_paid||0):'')+'</p><p class="seller-muted">Next action: <strong>'+E(next)+'</strong></p><div class="order-progress" style="display:flex;flex-wrap:wrap;gap:8px">'+steps.map(([key,name],i)=>'<span style="border:1px solid currentColor;border-radius:8px;padding:8px 12px;'+(i===index?'font-weight:700;':'')+'" '+(i===index?'aria-current="step"':'')+'>'+E((index>=0&&i<index?'✓ ':i===index?'● ':'○ ')+name)+'</span>').join('')+'</div></section>';
 }
 function orderDetail(o){
  if(!o)return '';
  const c=o.customer_snapshot||{},next={confirmed:'packing',packing:o.auto_checkout?'packed':'shipped',packed:'shipped',shipped:'delivered'}[o.status],canCancel=['awaiting_payment','confirmed','packing','packed'].includes(o.status)&&!claims.some(u=>u.sale_id===o.id)&&o.payment!=='paid'&&(!o.shipping_paid||o.shipping_refunded),docs=bills.filter(b=>b.sale_id===o.id);
  const linked=!!o.website_request_id, canShip=o.payment!=='refunded'&&(o.payment_method==='cod'||o.payment==='paid');
  const readyAtDoor=!linked||!o.auto_checkout||o.delivery_stage==='out_for_delivery';
  const advance=next&&(!linked||next!=='shipped')&&(next!=='delivered'||readyAtDoor)&&!o.shipping_refunded&&o.payment!=='refunded'&&(!linked||(next==='packing'||next==='packed'||(next==='shipped'?canShip:o.payment==='paid')));
  const canRecord=o.payment==='unpaid'&&o.status!=='cancelled'&&(!linked||(o.payment_method==='cod'?o.status==='shipped'&&readyAtDoor:o.payment_method==='upi_manual'&&claims.some(c=>c.sale_id===o.id)));
  const captured=o.gateway_payment&&o.status==='awaiting_payment';
  const feeClaim=o.auto_checkout&&o.payment_method==='cod'&&o.status==='awaiting_payment'&&claims.some(u=>u.sale_id===o.id);
  const hint=linked&&next==='delivered'&&o.payment==='paid'&&readyAtDoor?'Six-digit delivery code':captured?'Razorpay payment ID':feeClaim?'Verified delivery fee UTR':canRecord&&o.payment_method==='cod'?'Cash receipt number':'Payment or refund reference';
  const refundFee=o.shipping_paid&&!o.shipping_refunded&&o.payment==='unpaid'&&['confirmed','packing','packed'].includes(o.status);
  const refund=o.payment==='paid'&&(!o.auto_checkout||o.status!=='shipped');
  const action=(key,title,style='primary')=>btn(title,'sale-transition','data-id="'+E(o.id)+'" data-transition="'+key+'"',style);
  const primary=captured?action('approve_capture','Confirm Razorpay credit'):feeClaim?action('verify_shipping','Verify delivery fee'):canRecord?action('paid',o.payment_method==='cod'?'Record cash collected':'Verify full payment'):'';
  const exceptions=(refundFee?action('refund_shipping','Record fee refund','secondary'):'')+(refund?action('refunded','Record refund','secondary'):'')+(canCancel&&!captured?action('cancelled','Cancel order','danger'):'');
  const needsRef=primary||advance&&['shipped','delivered'].includes(next);
  const labelReady=['confirmed','packing','packed','shipped'].includes(o.status)&&!o.shipping_refunded&&o.payment!=='refunded'&&(o.payment==='paid'||o.payment_method==='cod'&&o.shipping_paid>=o.shipping);
  return orderJourney(o)+panel('Order '+number(o.order_no),'<div class="seller-order-summary"><div><h3>'+E(c.name)+'</h3><p>'+E([c.phone,c.email].filter(Boolean).join(' · '))+'</p><p>'+E([c.address,c.city,c.pin].filter(Boolean).join(', '))+'</p></div><div>'+badge(o.status==='shipped'?o.delivery_stage||'shipped':o.status)+' '+badge(o.payment)+'<h3>'+currency(o.total)+'</h3><p>'+E(date(o.created_at))+'</p></div></div>'+locationLink(c)+'<details class="work-fold order-items"><summary>Items & totals · '+currency(o.total)+'</summary><div class="seller-table-scroll"><table class="seller-table"><thead><tr><th>Item</th><th>Quantity</th><th>Unit price</th><th>Subtotal</th></tr></thead><tbody>'+[...o.items,...(o.customer_snapshot?.packaging||[])].map(i=>'<tr><td>'+E(i.name)+'<small>'+E(i.sku)+'</small></td><td>'+i.qty+'</td><td>'+currency(i.unit_price)+'</td><td>'+currency(i.line_total)+'</td></tr>').join('')+'</tbody></table></div><div class="seller-totals"><div><span>Items</span><b>'+currency(o.subtotal)+'</b></div><div><span>Delivery</span><b>'+currency(o.shipping)+'</b></div><div><span>Discount</span><b>−'+currency(o.discount)+'</b></div><div><span>Total</span><b>'+currency(o.total)+'</b></div></div>'+'</details>'+
   manualOrderPanel(o)+shipmentPanel(o)+(o.gateway_payment?'<p class="seller-notice">Razorpay captured · '+currency(o.payment_method==='cod'?o.shipping:o.total)+' · <b>'+E(o.gateway_payment)+'</b> · '+(captured?'Match in Razorpay, then enter the payment ID below.':o.status==='cancelled'?'Check for a late payment and reconcile externally.':'Recorded')+'</p>':'')+fulfilmentGuide(o)+claims.filter(u=>u.sale_id===o.id&&o.payment==='unpaid'&&o.status!=='cancelled').map(u=>'<p class="seller-notice">Unverified UPI reference <strong>'+E(u.reference)+'</strong> · '+currency(u.amount)+'. Check your bank statement for the exact credit and reference. Only then enter the reference below and record payment.</p>'+btn('Reject reference','reject-upi','data-id="'+E(o.id)+'"','danger')).join('')+
   '<div class="order-next">'+(needsRef?label(hint,input('action_reference','','id="seller-order-reference" maxlength="180" autocomplete="off"')):'')+
   (primary|| (advance?action(next,({packing:'Start packing',packed:'Mark packed',shipped:'Mark shipped',delivered:'Confirm delivery'})[next]):''))+'</div>'+
   parcelTools(o)+mailOptions(o,docs.length)+
   (o.returned_at?'<p>Returned · '+E(date(o.returned_at))+'</p>':o.status==='delivered'?btn('Record return','return','data-id="'+E(o.id)+'"'):'')+
   '<details class="work-fold"><summary>Notification history</summary><div data-log="'+E(o.id)+'">Loading…</div></details>'+
   '<details class="work-fold order-paper"><summary>Print & documents</summary>'+(labelReady?pdfButtons(o.id):'')+'<small role="status" data-print-status></small>'+
   '<div class="seller-actions">'+btn(ico('print')+' Packing slip','open-packing','data-id="'+E(o.id)+'"')+(!docs.some(d=>d.kind==='order_summary')&&!['cancelled','awaiting_payment'].includes(o.status)?btn(ico('file')+' Issue invoice','issue-bill','data-id="'+E(o.id)+'" data-kind="order_summary"'):'')+(!docs.some(d=>d.kind==='receipt')&&o.payment==='paid'&&o.status!=='cancelled'?btn('Issue paid receipt','issue-bill','data-id="'+E(o.id)+'" data-kind="receipt"','primary'):'')+[window.GStoreCommerce.combineBills(docs,o.payment_method)].filter(Boolean).map(b=>btn(ico('print')+(b.invoiceNo&&b.receiptNo?' Print paid invoice':b.kind==='shipping_receipt'?' Print fee receipt':b.kind==='receipt'?' Print receipt':' Print invoice'),'open-bill','data-id="'+E(b.id)+'"')).join('')+'</div></details>'+
   (exceptions?'<details class="work-fold"><summary>Refund or cancel</summary>'+(refund||refundFee?label('Refund reference',input('refund','','id="seller-refund-reference" maxlength="180"')):'')+'<div class="seller-actions">'+exceptions+'</div></details>':'')+
   '<details class="work-fold"><summary>Activity & references</summary>'+
   (o.shipping_reference?'<p class="seller-notice">Dispatch reference: '+E(o.shipping_reference)+'</p>':'')+(o.payment_reference?'<p class="seller-muted">Recorded payment: '+E(o.payment_reference)+'</p>':'')+(o.note?'<p class="seller-muted">Order note: '+E(o.note)+'</p>':'')+   '<div class="seller-timeline">'+events.filter(e=>e.sale_id===o.id).map(e=>'<div><span></span><div><b>'+E(pretty(e.event_type))+'</b><small>'+E(e.detail)+' · '+E(date(e.created_at))+'</small></div></div>').join('')+'</div></details>');
 }
  function locationLink(c={}){
  return c.lat!=null&&c.lng!=null&&Number.isFinite(Number(c.lat))&&Number.isFinite(Number(c.lng))?'<a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps?q='+encodeURIComponent(c.lat+','+c.lng)+'">Open map pin '+ico('external')+'</a>':'';
 }
 function orderBoard(){
  const area=new Map(),active=sales.filter(o=>!['cancelled','delivered'].includes(o.status));
  for(const o of active){
   const key=o.customer_snapshot?.pin||'No PIN';
   if(!area.has(key))area.set(key,[]);
   area.get(key).push(o);
  }
  const locations=[...area].sort((a,b)=>b[1].length-a[1].length).map(([pin,orders])=>'<details><summary>'+E(pin)+' · '+orders.length+' active</summary>'+orders.map(o=>'<div class="dispatch-line">'+btn(number(o.order_no),'open-order','data-id="'+E(o.id)+'"')+'<span>'+E(o.customer_snapshot?.name)+' · '+E(pretty(o.status))+'</span>'+locationLink(o.customer_snapshot)+'</div>').join('')+'</details>').join('');
  return '<details class="seller-fold"><summary>Delivery board · '+active.length+' active across '+area.size+' PINs</summary><p class="seller-muted">Latest 500 orders. Only pins shared at checkout are available.</p>'+(locations||'No active deliveries.')+'</details>'+
   '<details class="seller-fold"><summary>Order guide &amp; payment rules</summary><ol class="order-guide"><li>Set the delivery fee and approve a request for 24 hours, or save a fee in Settings and enable automatic 60-minute reservations. A submitted reference holds stock during verification.</li><li>Compare the exact reference and amount with your bank. Never accept a screenshot as proof. Reject a mismatch with a correction note.</li><li>UPI covers the full order. For COD, verify the delivery fee first. Both actions issue an invoice and a receipt for the amount received.</li><li>Mark packing, then packed. Add the courier and tracking number, dispatch, then publish Out for delivery before handover.</li><li>Collect the remaining COD balance once. Record the cash reference, then check the buyer’s six-digit code at handover.</li><li>Refund externally before recording a refund and cancelling. This dashboard cannot transfer funds.</li></ol></details>'+
   '<details class="seller-fold"><summary>Order emails · '+Number(mailStatus.waiting||0)+' queued</summary><p>Sent '+Number(mailStatus.sent||0)+' · Automatic on confirmation, dispatch, COD collection and delivery. Failed sends stay queued for retry after five minutes.</p>'+btn('Send queued emails','send-mail')+'</details>';
 }
 async function deliverMail(){
  try{
   const r=await CloudStore.sendOrderMail();
   localNotice+=(r.configured===false?' Email queued. Connect Gmail in Vercel settings.':r.sent?' Email sent.':' No messages due.');
  }catch{localNotice+=' Email pending. Check Gmail settings and retry from Order emails.'}
 }
 function orders(){
  const o=sales.find(o=>o.id===selectedOrder);
  if(o)return '<div class="seller-orders-focus">'+btn(ico('back')+' All orders','back-orders')+orderDetail(o)+'</div>'+(selectedPacking===o.id?packingPaper(o):'');
  return '<div class="seller-welcome"><div><h1>Orders</h1></div><div class="seller-actions">'+btn('Export CSV','export-orders')+btn(ico('plus')+' New order','new-order','','primary')+'</div></div>'+
  printPanel()+'<section class="seller-panel"><div class="seller-filter">'+(orderFilter==='requests'?'':'<div class="seller-search">'+ico('search')+'<input type="search" enterkeyhint="search" data-seller-filter="orders" aria-label="Search orders" placeholder="Order, tracking ID or customer" value="'+E(filter)+'" aria-label="Search orders"></div>')+'<select data-payment-filter aria-label="Payment method">'+methods(payFilter)+'</select>'+queues()+'</div><nav class="queue-tabs" aria-label="Order stage">'+stages.map(([k,n])=>'<button aria-pressed="'+(orderFilter===k)+'" data-seller-action="queue" data-id="'+k+'">'+n+' · '+(k==='requests'?incoming().length:sales.filter(o=>matchDay(o)&&payMatch(o)&&(k==='all'||queueKey(o)===k)).length)+'</button>').join('')+'</nav>'+
  (orderFilter==='requests'?'':'<div id="seller-order-results">'+orderTable(orderRows())+'</div>')+'</section>'+
  (orderFilter==='requests'||orderFilter==='all'&&incoming().length?panel('Incoming website requests',incoming().length?'<p class="seller-muted">Check the address and fee. Approve for payment to reserve stock and send the buyer a payment request.</p>'+'<div class="seller-table-scroll"><table class="seller-table"><thead><tr><th>Customer</th><th>Items</th><th>Estimate</th><th>Status</th></tr></thead><tbody>'+incoming().map(r=>'<tr><td>'+E(r.email)+'<small>PIN '+E(r.pin)+'</small>'+requestAddress(r)+'</td><td>'+[...r.items,...(r.delivery_address?.packaging||[])].map(i=>E(i.name)+' × '+E(i.qty)).join('<br>')+'<small>'+E(r.note)+'</small></td><td>'+currency(r.subtotal)+'<small>'+payLabel(r.payment_method)+'</small></td><td><select data-cloud-request="'+E(r.id)+'" aria-label="Request status">'+['received','reviewing','quoted','cancelled','closed'].map(s=>opt2(s,pretty(s),r.status)).join('')+'</select>'+convertForm(r)+'</td></tr>').join('')+'</tbody></table></div>':empty('No website requests','New buyer requests will appear here.')):'')+
  '<details class="seller-fold" id="manual-order" hidden><summary>Record a new order</summary>'+orderForm()+'</details>'+orderBoard();
 }
 function customersTable(rows){return rows.length?'<div class="seller-table-scroll"><table class="seller-table"><thead><tr><th>Customer</th><th>Contact</th><th>Location</th><th>Recorded orders</th><th>Status</th><th></th></tr></thead><tbody>'+rows.map(c=>'<tr><td><b>'+E(c.name)+'</b><small>'+E(date(c.created_at))+'</small></td><td>'+E(c.phone||'—')+'<small>'+E(c.email)+'</small></td><td>'+E([c.city,c.pin].filter(Boolean).join(' · ')||'—')+'</td><td>'+sales.filter(o=>o.customer_id===c.id).length+'</td><td>'+badge(c.archived?'archived':'active')+'</td><td>'+btn('Edit','edit-customer','data-id="'+E(c.id)+'"','secondary small')+'</td></tr>').join('')+'</tbody></table></div>':empty('No customers yet','Add customer records for real seller-managed orders.')}
 function customerRows(){return customers.filter(c=>!filter||[c.name,c.phone,c.email,c.city].join(' ').toLowerCase().includes(filter.toLowerCase()))}
 function registeredAccounts(){return panel('Registered store accounts',accounts.length?'<div class="seller-table-scroll"><table class="seller-table"><thead><tr><th>Name</th><th>Email</th><th>Registration</th><th>Verification</th><th>Optional emails</th></tr></thead><tbody>'+accounts.map(a=>'<tr><td>'+E(a.display_name||'—')+'</td><td>'+E(a.email)+'</td><td>'+E(date(a.created_at))+'</td><td>'+badge(a.verified_at?'verified':'pending')+'</td><td>'+E(a.marketing_opt_in?'Subscribed':'Unsubscribed')+'</td></tr>').join('')+'</tbody></table></div>':empty('No registered accounts','New customers will appear here after creating their G-store account.'))}
 function customerPage(){const c=customers.find(c=>c.id===selectedCustomer);return '<div class="seller-welcome"><div><h1>Customers</h1><p>Manage store accounts and private sales contacts.</p></div>'+btn(ico('plus')+' Add customer','new-customer','','primary')+'</div>'+registeredAccounts()+'<section class="seller-panel"><div class="seller-filter"><div class="seller-search">'+ico('search')+'<input type="search" enterkeyhint="search" data-seller-filter="customers" aria-label="Search customers" placeholder="Search name, phone, email" value="'+E(filter)+'" aria-label="Search customers"></div></div><div id="seller-customer-results">'+customersTable(customerRows())+'</div></section>'+
  (editingRecord==='customer'?panel(c?'Edit customer':'New customer','<form data-seller-form="customer" data-id="'+E(c?.id||'')+'" class="seller-form"><div class="seller-form-grid">'+label('Customer name',input('name',c?.name,'required maxlength="120"'))+label('Phone',input('phone',c?.phone,'type="tel" maxlength="40"'))+label('Email',input('email',c?.email,'type="email" maxlength="200"'))+label('City',input('city',c?.city,'maxlength="100"'))+label('PIN code',input('pin',c?.pin,'pattern="[0-9]{6}" inputmode="numeric" maxlength="6"'))+'</div>'+label('Shipping address',textarea('address',c?.address,'maxlength="500" rows="3"'))+label('Private notes',textarea('notes',c?.notes,'maxlength="500" rows="2"'))+(c?'<label class="seller-check"><input type="checkbox" name="archived" '+(c.archived?'checked':'')+'> Archive customer (preserve historical orders)</label>':'')+'<div class="seller-actions"><button class="seller-btn primary">Save customer</button><button type="button" class="seller-btn secondary" data-seller-action="cancel-record">Cancel</button>'+(c&&!c.archived?btn('Create order for customer','order-for-customer','data-id="'+E(c.id)+'"'):'')+'</div></form><p class="seller-footnote">Admins only. Collect only what you need for customer service and fulfilment.</p>'):'');}
 function packingPaper(o){const c=o.customer_snapshot||{};return '<section class="seller-panel seller-print-panel"><div class="seller-panel-head no-print"><h2>Packing slip preview</h2>'+btn(ico('print')+' Print or save PDF','print-bill','','primary')+'</div><article id="seller-bill-print" class="seller-bill-paper"><div class="seller-bill-head"><div><img class="bill-brand-logo" src="/assets/brand/g-store-mark-v2.webp" alt="G-store logo" width="68"><div class="bill-wordmark">G-store</div><h2>'+E(seller.seller_name||'G-store')+'</h2><p>'+E(seller.contact||'')+'</p></div><div><h1>Packing slip</h1><b>'+number(o.order_no)+'</b><p>'+E(date(o.created_at))+'</p><p>'+E(pretty(o.status))+'</p></div></div><div class="seller-bill-customer"><h3>Deliver to</h3><b>'+E(c.name)+'</b><p>'+E([c.address,c.city,c.pin].filter(Boolean).join(', '))+'</p><p>'+E(c.phone||'')+'</p></div><table class="seller-bill-table"><thead><tr><th>Product / SKU</th><th>Quantity</th><th>Checked</th></tr></thead><tbody>'+[...o.items,...(o.customer_snapshot?.packaging||[])].map(i=>'<tr><td>'+E(i.name)+'<small>'+E(i.sku)+'</small></td><td>'+E(i.qty)+'</td><td>□</td></tr>').join('')+'</tbody></table>'+(o.shipping_reference?'<p class="seller-bill-payment">Dispatch reference: '+E(o.shipping_reference)+'</p>':'')+(o.note?'<p class="seller-bill-payment">Packing note: '+E(o.note)+'</p>':'')+'<p class="seller-bill-disclaimer">Internal packing document. Not a courier-issued label or tax invoice.</p><div class="seller-bill-foot"><strong>Thoughtfully made. Beautifully gifted.</strong><small>G-store · g-store-bice.vercel.app</small></div></article></section>'}
 function billPaper(b){if(!b)return '';const order=sales.find(o=>o.id===b.sale_id);
  b=window.GStoreCommerce.combineBills(bills.filter(x=>x.sale_id===b.sale_id),order?.payment_method);
  return '<section class="seller-panel seller-print-panel"><div class="seller-panel-head no-print"><h2>Document preview</h2><div class="seller-actions">'+btn(ico('print')+' Print or save PDF','print-bill','','primary')+'</div></div>'+(order?.status==='cancelled'||order?.payment==='refunded'?'<p class="seller-notice no-print">Current order is '+E(order.status)+' / '+E(order.payment)+'. This document is the historical issued snapshot.</p>':'')+
   mailOptions(order,true)+'<article id="seller-bill-print">'+window.GStoreCommerce.billHTML(b)+'</article></section>'}
 function billing(){
  const grouped=new Map();
  for(const bill of bills){
   if(!grouped.has(bill.sale_id))grouped.set(bill.sale_id,[]);
   grouped.get(bill.sale_id).push(bill);
  }
  const issued=Array.from(grouped.values(),group=>window.GStoreCommerce.combineBills(group)).filter(x=>(!billMonth||new Date(x.issued_at).toLocaleDateString('sv-SE',{timeZone:'Asia/Kolkata'}).startsWith(billMonth))&&(billState==='all'||(x.receiptNo||x.snapshot.payment==='paid'?'paid':'unpaid')===billState));
  const b=bills.find(b=>b.id===selectedBill);
  if(b)return btn(ico('back')+' Billing','back-billing')+billPaper(b);
  return '<div class="seller-welcome"><div><h1>Billing & print</h1><p>Store orders get an invoice when confirmed and a receipt when paid.</p></div><button class="seller-btn secondary" data-seller-nav="settings">Billing profile '+ico('arrow')+'</button></div>'+printPanel(true)+(b?billPaper(b):'')+panel('Issue document',sales.length?'<form data-seller-form="issue" class="seller-inline-form">'+label('Order','<select name="sale" required><option value="">Select order</option>'+sales.filter(o=>!['cancelled','awaiting_payment'].includes(o.status)).map(o=>opt2(o.id,number(o.order_no)+' · '+o.customer_snapshot?.name,selectedOrder)).join('')+'</select>')+label('Document','<select name="kind"><option value="order_summary">Invoice</option><option value="receipt">Paid receipt</option></select>')+'<button class="seller-btn primary">Generate</button></form>':empty('No orders to bill','Create a seller order in Orders first.'))+
   '<section class="seller-panel"><div class="seller-filter"><input type="month" data-bill-month aria-label="Billing month" value="'+billMonth+'"><select data-bill-state aria-label="Payment status">'+['all','paid','unpaid'].map(k=>opt2(k,pretty(k),billState)).join('')+'</select>'+btn('Export CSV','bill-csv')+'</div></section>'+panel('Issued documents',issued.length?'<div class="seller-table-scroll"><table class="seller-table"><thead><tr><th>Bill</th><th>Order</th><th>Type</th><th>Issued</th><th>Total</th><th></th></tr></thead><tbody>'+issued.map(b=>'<tr><td><b>'+billNumber(b.invoiceNo||b.bill_no)+'</b></td><td>'+number(b.snapshot.order_no)+'</td><td>'+(b.invoiceNo&&b.receiptNo?'Paid invoice':b.invoiceNo&&b.feeNo?'Invoice · fee paid':b.kind==='shipping_receipt'?'Delivery fee receipt':b.kind==='receipt'?'Receipt':'Invoice')+'</td><td>'+E(date(b.issued_at))+'</td><td>'+currency(b.snapshot.total)+'</td><td>'+btn('View / print','open-bill','data-id="'+E(b.id)+'"','secondary small')+'</td></tr>').join('')+'</tbody></table></div>':empty('No bills issued','Confirm an order or issue a document above.'))}
 function deliveryPage(){
  const z=deliveryZones.find(x=>x.id===selectedZone)||{};
  return '<h1>Delivery</h1>'+deliveryDesk()+'<div class="seller-welcome"><div><h2>Delivery zones</h2><p>Set the exact PIN ranges served by G-store. Customers see eligibility and estimated days only, never your internal ranges.</p></div>'+btn('New range','new-zone','','primary')+'</div>'+
  (editingRecord==='zone'?panel(z.id?'Edit delivery range':'Add a PIN range','<form class="seller-form" data-seller-form="zone" data-id="'+E(z.id||'')+'">'+label('Internal area label',input('label',z.label||'','required maxlength="100" placeholder="e.g. Local service area"'))+label('Public seller contact for this area (optional)',input('public_contact',z.public_contact||'','maxlength="160" placeholder="Store support email or phone"'))+'<div class="seller-form-grid">'+label('First six-digit PIN',input('pin_start',z.pin_start??'','required inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="6"'))+label('Last six-digit PIN',input('pin_end',z.pin_end??'','required inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="6"'))+label('Earliest days',input('min_days',z.min_days??'','type="number" min="0" max="60" required'))+label('Latest days',input('max_days',z.max_days??'','type="number" min="0" max="60" required'))+'</div><label class="seller-check"><input type="checkbox" name="fresh" '+(z.fresh?'checked':'')+'> Accept perishable gifts in this range</label><label class="seller-check"><input type="checkbox" name="enabled" '+(z.enabled!==false?'checked':'')+'> Enable range</label><label class="seller-check"><input type="checkbox" name="auto_approve" '+(z.auto_approve?'checked':'')+'> Automatically approve eligible orders in this range</label>'+label('Optional fee for this range (₹)',input('fee_override',z.fee_override??'','type="number" min="1" max="5000" placeholder="Use store fee"'))+'<button class="seller-btn primary">Save delivery range</button><button type="button" class="seller-btn secondary" data-seller-action="cancel-record">Cancel</button></form><p class="seller-footnote">Narrower matching ranges take priority. The store-wide switch is '+(ctx.settings.auto_approval?'on':'off')+'. Save this range, then enable automatic approval in Settings. Unselected ranges require a quote.</p>'):'')+
  panel('Configured ranges',deliveryZones.length?'<div class="seller-table-scroll"><table class="seller-table"><thead><tr><th>Area</th><th>PIN range</th><th>Estimate</th><th>Fresh</th><th>Approval</th><th>Status</th><th></th></tr></thead><tbody>'+deliveryZones.map(x=>'<tr><td>'+E(x.label)+'</td><td>'+E(x.pin_start)+' – '+E(x.pin_end)+'</td><td>'+E(x.min_days)+'–'+E(x.max_days)+' days</td><td>'+(x.fresh?'Yes':'No')+'</td><td>'+(x.auto_approve?(ctx.settings.auto_approval&&x.enabled?'Auto · '+currency(x.fee_override??ctx.settings.delivery_fee):'Selected · paused'):'Seller quote')+'</td><td>'+badge(x.enabled?'active':'disabled')+'</td><td>'+btn('Edit','edit-zone','data-id="'+E(x.id)+'"','secondary small')+'</td></tr>').join('')+'</tbody></table></div>':empty('No delivery ranges','Add your real serviceable PIN ranges before accepting order requests.'));
 }
 function reviewPage(){
  return '<div class="seller-welcome"><div><h1>Product reviews</h1><p>Only paid, delivered purchases can submit reviews. Approve genuine reviews before publication; keep criticism unless it violates your moderation policy.</p></div></div>'+panel('Review moderation',productReviews.length?'<div class="seller-form">'+productReviews.map(r=>'<article class="seller-gateway-status"><div><strong>'+E(ctx.products.find(p=>p.sku===r.sku)?.name||r.sku)+'</strong><p>'+E(Number.isInteger(r.rating)&&r.rating>=1&&r.rating<=5?'★'.repeat(r.rating):'Rating unavailable')+' · '+E(date(r.created_at))+' · '+E(r.status)+'</p><p>'+E(r.body)+'</p><div class="seller-actions">'+(r.status!=='approved'?btn('Approve','review-status','data-id="'+E(r.id)+'" data-transition="approved"','primary small'):'')+(r.status!=='rejected'?btn('Reject / hide','review-status','data-id="'+E(r.id)+'" data-transition="rejected"','secondary small'):'')+'</div></div></article>').join('')+'</div>':empty('No verified reviews','Reviews will appear after confirmed, paid orders are delivered.'));
 }
 function requestAddress(r){
  const a=r.delivery_address||{};
  if(!a.address)return '<small>No delivery address saved (older request)</small>';
  const map=a.lat!=null&&a.lng!=null&&Number.isFinite(Number(a.lat))&&Number.isFinite(Number(a.lng))?'<a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps?q='+encodeURIComponent(a.lat+','+a.lng)+'">Open map pin</a>':'';
  return '<small>'+E(a.recipient)+' · '+E(a.phone)+'</small><small>'+E([a.address,a.city,a.state,r.pin].join(', '))+'</small>'+map;
 }
 function convertForm(r){return ['received','reviewing','quoted'].includes(r.status)&&r.delivery_address?.address?'<form class="seller-form" data-seller-form="convert-request" data-id="'+E(r.id)+'">'+label('Agreed shipping (₹)',input('shipping',ctx.settings.delivery_fee??'','type="number" min="1" max="5000" required'))+label('Agreed discount (₹)',input('discount','0','type="number" min="0" required'))+'<button class="seller-btn primary small">Approve for payment</button></form>':'';}
 function recordSummary(label,values){
  return '<dl class="record-summary">'+values.map(([k,v])=>'<div><dt>'+E(k)+'</dt><dd>'+E(v||'Not set')+'</dd></div>').join('')+'</dl><details class="edit-record"><summary>'+label+'</summary>';
 }
 const cancelEdit='<button class="seller-btn secondary" type="button" data-cloud="cancel-edit">Cancel</button>';
 const noticeLabels={featured:'Spotlight',offer:'Offer',latest:'New arrivals',trending:'Trending',sale:'Sale'};
 function noticesEditor(){
  const saved=ctx.settings.store_notices||{};
  const available=ctx.products.filter(p=>p.verified&&p.status==='published'&&Number(p.stock)>0);
  const entries=Object.entries(noticeLabels);
  const rows=entries.map(([key,title])=>{
   const n=saved[key]||{},missing=n.sku&&!available.some(p=>p.sku===n.sku);
   return '<fieldset><legend>'+title+'</legend>'+label('Message',input('text_'+key,n.text||'','maxlength="80" placeholder="Leave blank to hide"'))+
    label('Link to','<select name="sku_'+key+'">'+opt2('','All gifts',n.sku)+(missing?opt2(n.sku,'Unavailable · choose a replacement',n.sku):'')+available.map(p=>opt2(p.sku,p.name,n.sku)).join('')+'</select>')+'</fieldset>';
  }).join('');
  return panel('Announcement bar',recordSummary('Edit announcements',entries.map(([k,title])=>[title,saved[k]?.text?(saved[k].text+(saved[k].sku&&!available.some(p=>p.sku===saved[k].sku)?' (hidden · unavailable)':'')):'Hidden']))+
   '<form class="seller-form notice-editor" data-seller-form="notices"><p>Messages scroll automatically alongside delivery information. Clear a message to hide it. Set prices in Catalog before advertising a sale. These messages do not change prices.</p>'+rows+'<div class="seller-actions"><button type="submit" class="seller-btn primary">Save announcements</button>'+cancelEdit+'</div></form></details>');
 }
 function settings(){const p=ctx.settings;return '<div class="seller-welcome"><div><h1>Settings</h1><p>Update announcements, billing and order availability.</p></div></div>'+noticesEditor()+panel('Seller billing profile',recordSummary('Edit billing profile',[['Seller',seller.seller_name||'G-store'],['Address',seller.address],['Contact',seller.contact],['UPI ID',seller.upi_id]])+'<form data-seller-form="profile" class="seller-form">'+label('Seller / business display name',input('seller_name',seller.seller_name||'G-store','required maxlength="150"'))+label('Business address',textarea('address',seller.address,'required minlength="5" maxlength="500" rows="3"'))+label('Business contact',input('contact',seller.contact,'required minlength="3" maxlength="200"'))+label('Merchant UPI ID for confirmed orders',input('upi_id',seller.upi_id||'','maxlength="100" autocomplete="off" placeholder="Leave blank to disable payment links"'))+'<button class="seller-btn primary">Save billing profile</button>'+cancelEdit+'</form></details><p class="seller-footnote">This information appears on newly issued order bills and receipts; existing documents are unchanged. GST-compliant tax invoicing is not configured.</p>')+
  panel('Public storefront',recordSummary('Edit store details',[['Business',p.public_name],['Support hours',p.public_hours],['WhatsApp',p.public_support],['Email',p.public_email],['Public address',p.public_address],['Planned domain',p.public_domain],['Returns',p.return_days?p.return_days+' days':''],['Order requests',p.requests_open?'Open':'Paused'],['Return instructions',p.return_terms],['Delivery',p.delivery_terms]])+'<form id="cloud-settings" class="seller-form"><h3>Customer care and returns</h3><p>These details appear on the public help and policy pages. The billing profile is separate.</p><div class="seller-form-grid">'+
 label('Business name',input('public_name',ctx.settings.public_name,'required minlength="2" maxlength="80"'))+
 label('Support and grievance email',input('public_email',ctx.settings.public_email,'type="email" required maxlength="150"'))+
 label('Support hours',input('public_hours',ctx.settings.public_hours,'required minlength="2" maxlength="100"'))+
 label('Public address',textarea('public_address',ctx.settings.public_address,'required minlength="5" maxlength="240"'))+
 label('Return window in days',input('return_days',ctx.settings.return_days,'type="number" required min="1" max="365"'))+
 label('Planned domain',input('public_domain',ctx.settings.public_domain,'required pattern="[A-Za-z0-9.\\-]+" maxlength="150"'))+'</div><small>Saving a domain records your preference. Connect DNS and verify hosting before switching public URLs.</small>'+
 label('Return instructions',textarea('return_terms',ctx.settings.return_terms,'required minlength="10" maxlength="900"'))+
 label('WhatsApp number (+91)',input('public_support',ctx.settings.public_support,'maxlength="200" autocomplete="off" aria-describedby="launch-support-error"'))+'<small class="seller-field-error" id="launch-support-error" data-settings-error="public_support"></small>'+label('Delivery and request terms (minimum 21 characters)',textarea('delivery_terms',ctx.settings.delivery_terms,'maxlength="2000" rows="4" aria-describedby="launch-terms-error"'))+'<small class="seller-field-error" id="launch-terms-error" data-settings-error="delivery_terms"></small><div class="seller-launch-checklist"><strong>Launch readiness</strong><div data-launch-condition="registration"><span>Customer registration</span><span class="seller-condition-state">'+(ctx.settings.customer_auth_ready?'✓ Ready':'○ Needed')+'</span></div><div data-launch-condition="support"><span>Public support contact</span><span class="seller-condition-state">○ Needed</span></div><div data-launch-condition="terms"><span>Delivery terms</span><span class="seller-condition-state">○ Needed</span></div><small data-launch-counts></small></div><label class="seller-check"><input type="checkbox" name="requests_open" aria-describedby="launch-guidance launch-requests-error" '+(ctx.settings.requests_open?'checked':'')+'> Accept customer order requests</label><small class="seller-field-error" id="launch-requests-error" data-settings-error="requests_open"></small><p class="seller-notice" id="launch-guidance" data-launch-guidance>Complete the launch checklist to open requests, or save as a draft with requests paused.</p><button class="seller-btn primary">Save store settings</button>'+cancelEdit+'</form></details>')+panel('Delivery readiness','<p class="seller-muted">'+(ctx.settings.delivery_configured?'Enabled delivery ranges configured.':'No active delivery ranges configured. Customers cannot submit delivery requests until you add a range.')+'</p><button class="seller-btn secondary" data-seller-nav="delivery">Manage delivery ranges</button>')+paymentSettings()}
 function renderSeller(state){
  ctx=state;const views={overview,desk:()=>EmailDesk.render(),campaigns:()=>window.MailStudio.render(ctx.products)+'<button class="seller-text-btn" data-seller-nav="insights">Marketing insights '+ico('arrow')+'</button>',catalog,studio,packaging,insights,orders,customers:customerPage,billing,delivery:deliveryPage,reviews:reviewPage,brand:()=>window.GStoreBrandStudio.render({orders:sales,selected:selectedOrder}),settings},body=!loaded&&['overview','insights'].includes(section)?(loadError?'':'<p role="status">Loading seller records…</p>'):views[section]();
  return '<div class="seller-shell"><aside class="seller-sidebar"><a href="/" class="seller-brand"><img src="/assets/brand/g-store-mark-v2.webp" width="42" height="42" alt=""><span><b>G-store</b><small>Seller studio</small></span></a><select class="seller-section-picker" aria-label="Seller section">'+tabs.map(([id,title])=>opt2(id,title,section)).join('')+'</select><nav aria-label="Seller navigation">'+tabs.map(([id,title,icon])=>(groups[id]?'<small class="studio-group">'+groups[id]+'</small>':'')+'<button class="seller-nav '+(section===id?'active':'')+'" data-seller-nav="'+id+'" '+(section===id?'aria-current="page"':'')+'>'+ico(icon)+'<span>'+E(title)+'</span></button>').join('')+'</nav><div class="seller-sidebar-bottom"><span class="seller-online"><i></i> Connected</span><a href="/" class="seller-store-link">'+ico('external')+' View storefront</a><button class="seller-nav" data-cloud="signout">Sign out '+ico('logout')+'</button></div></aside><div class="seller-workspace"><header class="seller-topbar"><div><span>Seller studio</span><span class="seller-top-sep">/</span><b>'+E(tabs.find(t=>t[0]===section)?.[1])+'</b></div><div class="seller-top-right"><button class="seller-btn secondary small" data-seller-action="refresh" aria-label="Refresh records">'+ico('refresh')+' Refresh</button><span class="seller-avatar" role="img" aria-label="Seller account">'+ico('user')+'</span></div></header><div class="seller-content"><div id="seller-message" role="status" '+(!localNotice&&!ctx.message&&!loadError?'hidden':'')+' class="seller-notice">'+E(localNotice||loadError||ctx.message)+'</div>'+(!loaded&&loadError?'<p class="seller-notice">Seller records are unavailable. Refresh after checking the database connection.</p>':'')+body+'</div></div></div>';
 }
 async function performMutation(task,button){if(busy)return;busy=true;const notice=document.querySelector('#seller-message');if(notice){notice.hidden=true;notice.textContent=''}const controls=[...document.querySelectorAll('.seller-shell button')];const finish=pendingAction(button,button?.dataset.sellerAction==='refresh'?'Refreshing…':button?.form?'Saving…':'Updating…');controls.forEach(b=>{b.dataset.wasDisabled=b.disabled?'1':'0';b.disabled=true});try{await task();await CloudStore.sellerRefresh();if(loadError)throw Error('Saved request, but data could not be refreshed. Reload before retrying.');if(section==='orders'&&selectedOrder){const current=sales.find(x=>x.id===selectedOrder);if(current)orderFilter=queueKey(current)}const feedback=localNotice||'';
  const brief=!!feedback&&feedback.length<=60&&!/error|failed|warning|could not|queued|retry/i.test(feedback);
  if(brief)localNotice='';
  render();
  if(brief&&typeof toast==='function')toast(feedback)}catch(e){if(notice){notice.setAttribute('role','alert');notice.hidden=false;notice.textContent=actionError(e);notice.scrollIntoView?.({block:'nearest'})}localNotice=actionError(e);if(!notice?.isConnected)toast(localNotice)}finally{busy=false;controls.forEach(b=>{b.disabled=b.dataset.wasDisabled==='1';delete b.dataset.wasDisabled});finish()}}
 const api=(path,opts={})=>CloudStore.sellerAPI(path,opts);
 const rpc=(name,data)=>api('rpc/'+name,{method:'POST',data});
 async function issue(id,kind){selectedBill=await rpc('gstore_seller_issue_bill',{p_sale:id,p_kind:kind});switchSection('billing');localNotice='Document ready.';focusAfterRender='.seller-print-panel';}
 function estimate(){const f=document.querySelector('[data-seller-form=sale]');if(!f)return;let amount=0;f.querySelectorAll('.seller-order-line').forEach(l=>{const p=ctx.products.find(p=>p.sku===l.querySelector('[data-line-sku]').value);amount+=(p?.price||0)*(Number(l.querySelector('[data-line-qty]').value)||0)});amount+=Number(f.elements.shipping.value)||0;amount-=Number(f.elements.discount.value)||0;f.querySelector('[data-seller-order-estimate]').textContent=currency(Math.max(0,amount))}
 function formSubmission(e){const f=e.target;if(!f.matches('[data-seller-form]')||!ctx)return;e.preventDefault();e.stopImmediatePropagation();const d=Object.fromEntries(new FormData(f));if(busy)return;localNotice='';const mutate=task=>performMutation(task,e.submitter||f.querySelector('button[type=submit],button:not([type])'));mutate(async()=>{
  switch(f.dataset.sellerForm){
   case 'notices':{
    const notices={};
    for(const k of Object.keys(noticeLabels)){
     const text=d['text_'+k].trim();
     if(text)notices[k]={text,sku:d['sku_'+k]};
    }
    await rpc('gstore_save_notices',{p_notices:notices});
    localNotice='Announcements saved.';break;
   }
   case 'parcel-note':{
    await rpc('gstore_parcel_message',{p_sale:f.dataset.id,p_note:deliveryWindow(d),p_eta:d.eta||null});
    localNotice='Tracking message published.';
    if(sales.find(x=>x.id===f.dataset.id)?.auto_checkout)await deliverMail();
    break;
   }
   case 'manual-status':{
     const o=sales.find(x=>x.id===f.dataset.id);
     if(!o||!manualOptions(o).some(([key])=>key===d.action)||!d.verified)throw Error('Review and confirm the current order action.');
     await rpc('gstore_manual_order_update',{p_sale:o.id,p_action:d.action,p_expected:f.dataset.expected,p_reference:(d.reference||'').trim(),p_amount:d.action==='payment'?Number(d.amount):null,p_courier:(d.courier||'').trim(),p_reason:d.reason.trim()});
     localNotice='Manual update saved.';
     if(o.auto_checkout&&['payment','shipped','out_for_delivery','delivered'].includes(d.action))await deliverMail();
     break;
    }
    case 'shipment':{
    const note=deliveryWindow(d);
    if(['delayed','attempted'].includes(d.step)&&d.note.trim().length<3)throw Error('Add a delivery note for the buyer.');
    await rpc('gstore_shipment_update',{p_sale:f.dataset.id,p_step:d.step,p_courier:d.courier.trim(),p_reference:d.tracking.trim(),p_eta:d.eta||null,p_note:note});
    localNotice='Tracking updated for the buyer.';
    await deliverMail();
    break;
   }
   case 'delivery-fee':await rpc('gstore_set_delivery_fee',{p_fee:Number(d.fee)});localNotice='Fee saved. Enable automatic approval separately when ready.';break;
   case 'zone':{const row={label:d.label.trim(),pin_start:Number(d.pin_start),pin_end:Number(d.pin_end),min_days:Number(d.min_days),max_days:Number(d.max_days),fresh:!!d.fresh,enabled:!!d.enabled,public_contact:d.public_contact.trim(),auto_approve:!!d.auto_approve,fee_override:d.fee_override?Number(d.fee_override):null};if(row.pin_start>row.pin_end||row.min_days>row.max_days)throw Error('Start PIN and earliest days must precede their ending values.');const r=await api('gstore_delivery_zones'+(f.dataset.id?'?id=eq.'+encodeURIComponent(f.dataset.id):''),{method:f.dataset.id?'PATCH':'POST',headers:{Prefer:'return=representation'},data:row});if(r?.length!==1)throw Error('Delivery range could not be saved.');selectedZone=r[0].id;editingRecord='';localNotice='Delivery range saved.';break;}
   case 'convert-request':{if(!confirm('Confirm the customer agreed to the current product price, delivery details, shipping and discount? This records an unpaid order and reserves stock.')){localNotice='Conversion cancelled.';break}selectedOrder=await rpc('gstore_approve_request',{p_request:f.dataset.id,p_shipping:Number(d.shipping),p_discount:Number(d.discount)});localNotice='Quote approved. The buyer can pay from My orders within 24 hours.';await deliverMail();break;}
   case 'customer':{const row={name:d.name.trim(),email:d.email.trim(),phone:d.phone.trim(),address:d.address.trim(),city:d.city.trim(),pin:d.pin.trim(),notes:d.notes.trim(),archived:!!d.archived,updated_at:new Date().toISOString()};if(f.dataset.id){await api('gstore_customers?id=eq.'+encodeURIComponent(f.dataset.id),{method:'PATCH',data:row});selectedCustomer=f.dataset.id}else{const r=await api('gstore_customers',{method:'POST',data:row,headers:{Prefer:'return=representation'}});selectedCustomer=r[0].id}editingRecord='';localNotice='Customer saved.';break}
   case 'profile':if(!d.upi_id.trim()&&ctx.settings.requests_open)throw Error('Pause ordering first. The COD delivery fee also requires UPI.');await api('gstore_seller_profile?id=eq.1',{method:'PATCH',data:{seller_name:d.seller_name.trim(),address:d.address.trim(),contact:d.contact.trim(),upi_id:d.upi_id.trim(),updated_at:new Date().toISOString()}});localNotice='Billing profile saved.';break;
   case 'stock':{const p=ctx.products.find(p=>p.sku===f.dataset.sku),r=await api('gstore_products?sku=eq.'+encodeURIComponent(p.sku)+'&updated_at=eq.'+encodeURIComponent(p.updated_at),{method:'PATCH',data:{stock:Number(d.stock),updated_at:new Date().toISOString()},headers:{Prefer:'return=representation'}});if(!r?.length)throw Error('Stock changed in another session. Refresh and review the new quantity.');localNotice='Inventory updated.';break}
   case 'sale':{const items=[...f.querySelectorAll('.seller-order-line')].map(l=>({sku:l.querySelector('[data-line-sku]').value,qty:Number(l.querySelector('[data-line-qty]').value)}));const sig=JSON.stringify([d.customer,items,d.shipping,d.discount,d.channel,d.note]);if(f.dataset.signature!==sig){f.dataset.signature=sig;f.dataset.key=crypto.randomUUID()}selectedOrder=await rpc('gstore_seller_create_sale',{p_key:f.dataset.key,p_customer:d.customer,p_items:items,p_shipping:Number(d.shipping),p_discount:Number(d.discount),p_channel:d.channel,p_note:d.note});localNotice='Order recorded and stock deducted.';break}
   case 'issue':await issue(d.sale,d.kind);break;
  }
 })}
 function exportOrders(){const csvCell=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"',lines=[['Order','Created','Channel','Status','Payment','Subtotal INR','Shipping INR','Discount INR','Total INR'],...sales.map(o=>[number(o.order_no),o.created_at,o.channel,o.status,o.payment,o.subtotal,o.shipping,o.discount,o.total])],blob=new Blob([lines.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='g-store-orders.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
 document.addEventListener('submit',formSubmission,true);
 document.addEventListener('click',e=>{
  const trigger=e.target.closest('[data-compose]');
  if(!trigger||!ctx||!window.MailStudio||!document.querySelector('.seller-shell'))return;
  window.MailStudio.start(trigger.dataset.compose,trigger.dataset.sku);
  switchSection('campaigns');render();window.scrollTo(0,0);
 });
 document.addEventListener('click',e=>{const nav=e.target.closest('[data-seller-nav]'),b=e.target.closest('[data-seller-action]');if(!ctx||(!nav&&!b)||!document.querySelector('.seller-shell'))return;if(busy){e.preventDefault();return}const mutate=task=>performMutation(task,b);if(nav){e.preventDefault();
  const dest=nav.dataset.sellerNav;
  if(dest==='orders'){selectedOrder=selectedPacking='';orderFilter=nav.dataset.queue||'all';payFilter='all'}
  if(dest==='billing')selectedBill='';
  switchSection(dest);render();window.scrollTo(0,0);return}e.preventDefault();const {sellerAction:a,id,sku,transition,kind}=b.dataset;localNotice='';
  switch(a){
   case 'cancel-record':editingRecord='';render();break;
   case 'new-zone':selectedZone='';switchSection('delivery');editingRecord='zone';focusAfterRender='[data-seller-form=zone]';render();break;
   case 'edit-zone':selectedZone=id;switchSection('delivery');editingRecord='zone';focusAfterRender='[data-seller-form=zone]';render();break;
   case 'review-status':mutate(async()=>{const result=await api('gstore_reviews?id=eq.'+encodeURIComponent(id),{method:'PATCH',headers:{Prefer:'return=representation'},data:{status:transition}});if(result?.length!==1)throw Error('Review could not be updated.');localNotice='Review '+transition+'.';});break;
   case 'return':if(confirm('Record returned goods? Refund and stock adjustments are separate.'))mutate(()=>rpc('gstore_seller_return',{p_sale:id}));break;
   case 'queue':orderFilter=id;filter='';selectedOrder=selectedPacking='';render();break;
   case 'edit-order-status':{const panel=document.querySelector('#manual-order-status');if(panel){panel.open=true;panel.scrollIntoView({block:'nearest'});panel.querySelector('select')?.focus()}break;}
   case 'back-orders':selectedOrder=selectedPacking='';render();break;
   case 'eta-preset':{
    const f=b.closest('details,.seller-shipment').querySelector('form');
    f.elements.eta.value=indiaDay(Number(id));
    f.elements.note.value='Your parcel is expected to arrive '+(id==='0'?'today.':'tomorrow.');
    f.elements.note.focus();break;
   }
   case 'copy-tracking':{
    const url=window.GStoreCommerce.parcelLink(id);
    if(navigator.clipboard)navigator.clipboard.writeText(url).then(()=>b.textContent='Link copied').catch(()=>prompt('Copy tracking link',url));
    else prompt('Copy tracking link',url);
    break;
   }
   case 'dispatch-pdf':{
    const area=b.closest('.print-batch,.order-paper'),status=area.querySelector('[data-print-status]');
    const get=name=>area.querySelector('[name='+name+']')?.value;
    if(!id&&!get('day')){status.textContent='Select a date.';break}
    b.disabled=true;status.textContent='Preparing PDF…';
    CloudStore.dispatchPrint({kind:kind||get('format'),day:id?indiaDay():get('day'),scope:id?'single':get('scope'),method:get('method')||'all',sale:id||null})
      .then(()=>status.textContent='PDF downloaded. Open it to print at actual size.').catch(e=>status.textContent=e.message).finally(()=>b.disabled=false);break;
   }
   case 'close-product-editor':{const f=document.querySelector('#cloud-product');if(f&&!confirm('Close the product editor? Unsaved changes will be lost.'))break;productEditorOpen=false;render();break;}
   case 'new-order':switchSection('orders');selectedOrder='';focusAfterRender='#manual-order';render();break;
   case 'open-order':if(section!=='orders')switchSection('orders');selectedOrder=id;selectedPacking='';focusAfterRender='.seller-orders-focus';render();break;
   case 'new-customer':switchSection('customers');selectedCustomer='';editingRecord='customer';focusAfterRender='[data-seller-form=customer]';render();break;
   case 'edit-customer':switchSection('customers');selectedCustomer=id;editingRecord='customer';focusAfterRender='[data-seller-form=customer]';render();break;
   case 'order-for-customer':selectedCustomer=id;switchSection('orders');selectedOrder='';focusAfterRender='#manual-order';render();break;
   case 'studio-product':switchSection('studio');CloudStore.selectProduct(sku);render();break;
   case 'add-line':{const host=document.querySelector('#seller-order-lines');if(host?.children.length<20)host.insertAdjacentHTML('beforeend',orderLine());estimate();break}
   case 'remove-line':{const line=b.closest('.seller-order-line');if(line?.parentElement.children.length>1)line.remove();estimate();break}
   case 'refresh':mutate(async()=>{localNotice='Records refreshed.'});break;
   case 'toggle-razorpay':mutate(async()=>{const result=await CloudStore.setRazorpay(!ctx.settings.razorpay_enabled);localNotice=result.enabled?'Razorpay enabled.':'Direct bank QR restored for new payments.'});break;
   case 'toggle-approval':mutate(async()=>{await rpc('gstore_toggle_approval',{p_enabled:!ctx.settings.auto_approval,p_expected_fee:ctx.settings.delivery_fee});localNotice='Approval setting saved.'});break;
   case 'toggle-cod':mutate(async()=>{
    const rows=await api('gstore_settings?id=eq.1',{method:'PATCH',headers:{Prefer:'return=representation'},data:{cod_enabled:ctx.settings.cod_enabled===false}});
    if(rows?.length!==1)throw Error('Could not update payment options.');
    localNotice='Checkout options updated.';
   });break;
   case 'reject-upi':{
    const u=claims.find(c=>c.sale_id===id);
    if(!u)return;
    const reason=prompt('Why was this reference declined? The buyer will see your reason.');
    if(reason?.trim())mutate(async()=>{await rpc('gstore_reject_upi',{p_sale:id,p_reference:u.reference,p_reason:reason.trim()});localNotice='Reference declined. The buyer can submit a correction.'});
    break;
   }
   case 'toggle-worker':mutate(async()=>{await rpc('gstore_automation',{p_action:automation.enabled?'pause':'resume'});localNotice='Verification preference updated.'});break;
   case 'test-worker':mutate(async()=>{await rpc('gstore_automation',{p_action:'test'});localNotice='Check scheduled. Refresh after one minute for the result.'});break;
   case 'send-mail':mutate(deliverMail);break;
   case 'sale-transition':{const ref=document.querySelector(['refund_shipping','refunded'].includes(transition)?'#seller-refund-reference':'#seller-order-reference')?.value||'';if(transition==='cancelled'&&!confirm('Cancel this order and restore its stock?'))return;if(['approve_capture','paid','refunded','verify_shipping','refund_shipping'].includes(transition)&&!confirm('Confirm this '+transition+' event occurred externally. This button records it but does not move money.'))return;mutate(async()=>{await rpc('gstore_seller_change_sale',{p_sale:id,p_action:transition,p_reference:ref});localNotice='Order updated.';if(['approve_capture','paid','verify_shipping','shipped','delivered'].includes(transition)&&sales.some(x=>x.id===id&&x.auto_checkout))await deliverMail()});break}
   case 'issue-bill':mutate(()=>issue(id,kind));break;
   case 'bill-csv':{
    const rows=[...document.querySelectorAll('.seller-table tr')].map(tr=>[...tr.cells].slice(0,-1).map(td=>'"'+td.textContent.trim().replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(','));
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+rows.join('\r\n')],{type:'text/csv'}));a.download='G-store-bills.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);break;
   }
   case 'back-billing':selectedBill='';render();break;
   case 'direct-mail':{
    const group=b.closest('.mail-buyer'),control=group.querySelector('select'),status=group.querySelector('[role=status]');
    EmailDesk.preview(id,control.value,b);break;
   }
   case 'open-bill':switchSection('billing');selectedBill=id;focusAfterRender='.seller-print-panel';render();break;
   case 'brand-order':selectedOrder=id;switchSection('brand');render();break;
   case 'open-packing':selectedPacking=id;render();document.querySelector('.seller-print-panel')?.scrollIntoView({block:'start',behavior:'smooth'});break;
   case 'print-bill':if(document.querySelector('#seller-bill-print'))window.print();break;
   case 'export-orders':exportOrders();break;
   case 'seo-generate':{const f=document.querySelector('#cloud-product');if(!f)return;const name=f.elements.name.value.trim(),desc=f.elements.description.value.trim(),category=f.elements.category.selectedOptions?.[0]?.textContent||'gift';if(!name||!desc){localNotice='Add a product name and description first.';render();break}f.elements.seo_title.value=(name+' | '+category+' gift | G-store').slice(0,70);f.elements.seo_description.value=(desc+' Shop this thoughtful '+category.toLowerCase()+' gift from G-store.').slice(0,170);localNotice='SEO suggestions added. Review them, then save the product.';document.querySelector('#seller-message').textContent=localNotice;break}
   case 'preview-box':case 'download-box':{const f=document.querySelector('#seller-box-template');if(!f?.reportValidity())break;const d=Object.fromEntries(new FormData(f)),L=Number(d.length),W=Number(d.width),H=Number(d.depth),G=Number(d.glue),pad=14,scale=2,x0=G+pad,y0=H+pad,boxW=2*(L+W)+G,boxH=3*H+2*W,sw=(boxW+2*pad)*scale,sh=(boxH+2*pad)*scale;const x=[x0,x0+L,x0+L+W,x0+2*L+W],y=y0;let shapes=`<rect x="${pad*scale}" y="${y0*scale}" width="${G*scale}" height="${H*scale}" fill="#f8eee5" stroke="#782e42"/>`;for(let i=0;i<4;i++)shapes+=`<rect x="${x[i]*scale}" y="${y*scale}" width="${(i%2?W:L)*scale}" height="${H*scale}" fill="#fffaf5" stroke="#782e42"/>`;for(let i=0;i<4;i++){const w=(i%2?W:L)*scale;shapes+=`<rect x="${x[i]*scale}" y="${(y-H)*scale}" width="${w}" height="${W*scale}" fill="#f4e8dc" stroke="#782e42"/><rect x="${x[i]*scale}" y="${(y+H)*scale}" width="${w}" height="${W*scale}" fill="#f4e8dc" stroke="#782e42"/>`;if(i<3)shapes+=`<line x1="${(x[i]+(i%2?W:L))*scale}" y1="${y*scale}" x2="${(x[i]+(i%2?W:L))*scale}" y2="${(y+H)*scale}" stroke="#c5a46d" stroke-dasharray="8 5"/>`}const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${sw/scale}mm" height="${sh/scale}mm" viewBox="0 0 ${sw} ${sh}"><rect width="100%" height="100%" fill="white"/>${shapes}<text x="${pad*scale}" y="${(sh/scale-3)*scale}" font-family="sans-serif" font-size="20" fill="#292321">${E(d.name)} · L ${L} × W ${W} × D ${H} mm · solid=cut · dashed=fold</text></svg>`;if(a==='preview-box'){document.querySelector('#seller-box-preview').innerHTML=svg;break}const blob=new Blob([svg],{type:'image/svg+xml'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=(d.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'g-store-box')+'-dieline.svg';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);localNotice='SVG dieline downloaded. Have your packaging vendor verify it before production.';render();break}
  }
 });
 document.addEventListener('click',e=>{const b=e.target.closest('[data-product-autofill]');if(!b||!ctx)return;const f=b.closest('form');const name=f.elements.name.value.trim();if(!name){f.elements.name.focus();f.elements.name.reportValidity();return}const slug=name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');if(!slug){f.elements.slug.focus();return}if(!f.elements.slug.value)f.elements.slug.value=slug;if(!f.elements.sku.value){const prefix=slug.toUpperCase().slice(0,28).replace(/-$/,'');let sku=prefix+'-'+crypto.randomUUID().slice(0,8).toUpperCase();while(ctx.products.some(p=>p.sku===sku))sku=prefix+'-'+crypto.randomUUID().slice(0,8).toUpperCase();f.elements.sku.value=sku}});
 document.addEventListener('input',e=>{if(!ctx)return;const el=e.target;if(el.matches('[data-seller-filter]')){filter=el.value;const k=el.dataset.sellerFilter,target=document.querySelector('#seller-'+(k==='customers'?'customer':k==='orders'?'order':'catalog')+'-results');if(target)target.innerHTML=k==='customers'?customersTable(customerRows()):k==='orders'?orderTable(orderRows()):catalogTable(catalogRows())}if(el.closest('[data-seller-form=sale]'))estimate();if(el.matches('[data-seller-spin]')){const cuts=ctx.previews.filter(p=>p.kind==='cutout'),im=document.querySelector('#seller-spin-photo');const view=cuts[Number(el.value)];if(im&&view){im.alt=view.label||'Product angle '+(Number(el.value)+1);im.src=view.url;}}});
 document.addEventListener('change',async e=>{if(!ctx)return;const el=e.target;
  if(el.matches('[data-range]')){orderDateFilter=el.value;render();return}
  if(el.matches('[data-from]')){fromDay=el.value;render();return}
  if(el.matches('[data-to]')){toDay=el.value;render();return}
  if(el.matches('[data-bill-state]')){billState=el.value;render();return}
  if(el.matches('[data-bill-month]')){billMonth=el.value;render();return}
  if(el.matches('[data-stage]')){orderFilter=el.value;render();return}
  if(el.matches('.seller-section-picker')){selectedOrder=selectedPacking=selectedBill='';orderFilter=payFilter='all';switchSection(el.value);render();window.scrollTo(0,0);return}
  if(el.matches('[data-seller-studio-select]')){switchSection('studio');CloudStore.selectProduct(el.value);render()}
  if(el.matches('[data-seller-catalog-status]')){catalogFilter=el.value;document.querySelector('#seller-catalog-results').innerHTML=catalogTable(catalogRows())}
  if(el.matches('[data-manual-status-action]')){for(const field of el.form.querySelectorAll('[data-manual-fields]')){const active=field.dataset.manualFields===el.value;field.hidden=!active;field.disabled=!active;}}
   if(el.matches('[data-payment-filter]')){payFilter=el.value;selectedOrder=selectedPacking='';render()}
  if(el.closest('[data-seller-form=sale]'))estimate();
  if(el.matches('[data-seller-model-input]')){const f=el.files[0];if(!f)return;const info=document.querySelector('#seller-file-meta'),root=document.querySelector('[data-seller-model-root]');if(info)info.textContent='Validating model…';try{const blob=await validateGLB(f);if(!el.isConnected)return;if(info)info.textContent=f.name+' · '+(blob.size/1024/1024).toFixed(2)+' MB · Valid GLB';if(root){root.dataset.modelUrl='';root._pendingModel=blob;if(window.GStoreModel)window.GStoreModel.mount(root,blob);else root.querySelector('[data-model-status]').textContent='GLB validated. Waiting for the WebGL viewer.'}}catch(err){el.value='';if(info)info.textContent=err.message}}
  if(el.matches('[data-seller-photo]')){const f=el.files[0],thumb=el.closest('.seller-capture')?.querySelector('.seller-capture-thumb');if(!f||!thumb)return;const nonce=previewNonce;thumb.textContent='Processing…';try{const blob=await CloudStore.previewImage(f,el.form.elements.remove_bg.checked);if(!el.isConnected||nonce!==previewNonce)return;const u=URL.createObjectURL(blob);photoURLs.push(u);thumb.innerHTML='<img src="'+E(u)+'" alt="Processed photo preview">'}catch(err){el.value='';thumb.textContent=err.message}}
 });
 function labelTables(root){
  for(const table of root.querySelectorAll('.seller-table')){
   const headers=Array.from(table.querySelectorAll('thead th'),th=>th.textContent.trim());
   for(const row of table.querySelectorAll('tbody tr'))Array.from(row.cells).forEach((cell,i)=>{
    if(headers[i]&&cell.colSpan===1)cell.dataset.label=headers[i];
   });
  }
 }
 document.addEventListener('heartcraft:render',()=>{
  const shell=document.querySelector('.seller-shell');
  if(!shell)return;
  labelTables(shell);
  const log=shell.querySelector('[data-log]');
  if(log)rpc('gstore_mail_log',{p_sale:log.dataset.log}).then(rows=>log.innerHTML=rows.map(r=>'<p>'+E(pretty(r.event))+' · '+E(r.sent_at?'Sent '+date(r.sent_at):'Queued · '+r.attempts+' attempts')+'</p>').join('')||'No email events.').catch(()=>log.textContent='History unavailable.');
  if(focusAfterRender){
   const el=shell.querySelector(focusAfterRender);
   focusAfterRender='';
   if(el){el.hidden=false;if(el.tagName==='DETAILS')el.open=true;el.scrollIntoView({block:'start'})}
  }
 });
 document.addEventListener('heartcraft:render',()=>{if(!document.querySelector('.seller-shell')){cleanupPhotos();return}const root=document.querySelector('[data-seller-model-root]');if(root?.dataset.modelUrl&&window.GStoreModel)window.GStoreModel.mount(root,root.dataset.modelUrl);});
 for(const type of ['input','change'])document.addEventListener(type,e=>{
  if(!e.target.closest?.('.seller-filter'))return;
  const shell=document.querySelector('.seller-shell');if(shell)labelTables(shell);
 });
 window.SellerPanel={render:renderSeller,refresh,clear,setSection:switchSection,get section(){return section}};
})();
