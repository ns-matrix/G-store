/* G-store brand studio: exact approved artwork and locally generated print/email drafts.
   This code never sends email, creates orders or stores customer data. */
(function(root){
 'use strict';
 const SITE='https://g-store-bice.vercel.app', BASE='/assets/brand/', KIT=BASE+'kit/', LOGO=BASE+'g-store-mail-v2.png';
 const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(v)||0);
 const orderNo=o=>o.example?'GT-EXAMPLE':'GT-'+String(o.order_no).padStart(6,'0');
 const example={id:'brand-example',example:true,order_no:0,status:'delivered',payment:'paid',total:899,customer_snapshot:{name:'Mira Kulkarni (demo)'},items:[{name:'Chocolate Bark Gift Box',qty:1,line_total:899}]};
 const logo=(kind='g-store-logo-full.png')=>KIT+kind;
 const assets=[
  ['Primary logo','Full colour · transparent PNG','g-store-logo-full.png','g-store-logo-full.png'],
  ['Wordmark','Horizontal brand lockup','g-store-wordmark.png','g-store-wordmark.png'],
  ['Burgundy mono','Single-colour print','g-store-mono-burgundy.png','g-store-mono-burgundy.png'],
  ['Champagne mono','Dark packaging and foil reference','g-store-mono-gold.png','g-store-mono-gold.png','dark'],
  ['White mono','For dark backgrounds','g-store-mono-white.png','g-store-mono-white.png','dark'],
  ['Espresso mono','Monochrome documents','g-store-mono-black.png','g-store-mono-black.png'],
  ['Website logo','Optimized transparent WebP','../g-store-mark-v2.webp','../g-store-mark-v2.webp'],
  ['Email logo','240 × 240 · PNG','../g-store-mail-v2.png','../g-store-mail-v2.png'],
  ['Favicon','32 × 32 · PNG','../favicon-v2-32.png','../favicon-v2-32.png'],
  ['App icon','512 × 512 · PNG','../favicon-v2-512.png','../favicon-v2-512.png']
 ];
 const prints=[
  ['Business card','85 × 55 mm · 2 sides · 3 mm bleed','business-card-print.pdf'],
  ['Thank-you card','105 × 148 mm · 2 sides · 3 mm bleed','thank-you-card-print.pdf'],
  ['Gift tag','50 × 80 mm · 3 mm bleed','gift-tag-print.pdf'],
  ['Packing stickers','A4 · 16 × 45 mm square stickers','packing-sticker-sheet.pdf'],
  ['Letterhead','A4 business stationery','letterhead-print.pdf'],
  ['Brand guidelines','A4 · colours, types and approved marks','brand-guide.pdf']
 ];
 const tPending=o=>o.status==='awaiting_payment'||o.payment==='refunded'||o.shipping_refunded;
 const types=[['custom','Order note'],['review','Review request'],['cancel','Cancellation confirmation'],['refund','Refund confirmation'],['thanks','Thank-you after purchase'],['tracking','Tracking link & status'],['confirmed','Recorded order confirmation'],['shipped','Dispatch update'],['paid','Payment acknowledgement'],['delivered','Delivery thank-you']];
 let orders=[],selected='',active=false;
 const eligible=(o,t)=>t==='cancel'?o?.status==='cancelled':t==='refund'?o?.payment==='refunded':!!o&&o.status!=='cancelled'&&!tPending(o)&&(t==='custom'||(t==='review'&&o.status==='delivered')||(t==='tracking'&&!!o.parcel_code)||t==='thanks'||t==='confirmed'||(t==='shipped'&&['shipped','delivered'].includes(o.status))||(t==='delivered'&&o.status==='delivered')||(t==='paid'&&o.payment==='paid'));
 function option(value,label,selected=false){return '<option value="'+E(value)+'"'+(selected?' selected':'')+'>'+E(label)+'</option>'}
 function printCard(name='',message=''){
  const recipient=String(name).trim().slice(0,80),note=String(message).trim().slice(0,220);
  return '<article class="brand-note-card"><div class="brand-note-inner"><img src="'+logo()+'" alt="G-store ribbon G" width="90" height="90"><div class="brand-note-word">G-store</div><div class="brand-note-line"></div><h2>Thank you'+(recipient?', '+E(recipient):'')+'.</h2><p>'+E(note||'Thank you for making us part of your special moment. We hope your gift brings a little more joy.')+'</p><div class="brand-note-footer">With love, G-store<br><small>Thoughtfully made. Beautifully gifted.</small></div></div></article>'
 }
 function brandedHTML({subject,first,heading,copy,rows,links=[],unsubscribe="",photo=""}){
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+E(subject)+'</title></head><body style="margin:0;background:#FAF5EB;color:#292321;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FAF5EB"><tr><td align="center" style="padding:20px 10px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:white;border:1px solid #e6d8c7"><tr><td align="center" style="background:#782E42;padding:24px;color:#FAF5EB;border-bottom:3px solid #C5A46D"><img src="'+SITE+LOGO+'" alt="G-store ribbon G logo" width="72" height="72" style="display:block;margin:0 auto 12px;border-radius:7px"><div style="font:29px Georgia,serif;letter-spacing:3px">G-store</div><p style="margin:8px 0 0;font-size:12px">Make every gift a little more you.</p></td></tr><tr><td style="padding:28px"><h1 style="color:#782E42;font:normal 28px Georgia,serif;margin:0 0 18px">'+E(heading)+'</h1><p style="font-size:15px">Hi '+E(first)+',</p><p style="font-size:15px;line-height:1.7">'+E(copy).replace(/\n/g,'<br>')+'</p>'+(photo?'<img width="440" style="display:block;width:100%;max-width:440px;border-radius:10px" src="'+E(photo)+'" alt="">':'')+'<table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="margin:22px 0;background:#FAF5EB;font-size:13px">'+rows.map(r=>'<tr><td style="border-bottom:1px solid #e6d8c7">'+E(r[0])+'</td><td align="right" style="border-bottom:1px solid #e6d8c7;word-break:break-word;font-weight:bold">'+E(r[1])+'</td></tr>').join('')+'</table>'+links.filter(([,url])=>[SITE+'/track',SITE+'/shop',SITE+'/gifts/'].some(prefix=>url.startsWith(prefix))).map(([text,url],i)=>'<a href="'+E(url)+'" style="display:inline-block;margin:0 8px 10px 0;padding:12px 16px;border-radius:6px;background:'+(i?'#FAF5EB;color:#782E42':'#782E42;color:white')+';font:bold 14px Arial,sans-serif;text-decoration:none">'+E(text)+'</a>').join('')+'<p style="margin:18px 0 0">With love,<br><strong style="color:#782E42">G-store</strong></p></td></tr><tr><td style="background:#FAF5EB;border-top:1px solid #e6d8c7;padding:20px 28px;color:#68534F;font-size:12px;line-height:1.7"><strong>Thoughtfully made. Beautifully gifted.</strong><p><a style="color:#782E42" href="'+SITE+'/">Visit G-store</a> &nbsp;·&nbsp; <a style="color:#782E42" href="'+SITE+'/policies">Privacy &amp; support</a> &nbsp;·&nbsp; <a href="'+E(unsubscribe||SITE+'/account?email=preferences')+'" style="color:#782E42">'+(unsubscribe?'Unsubscribe':'Email preferences / unsubscribe')+'</a></p><p>'+(unsubscribe?'You received this email because you signed up for G-store news and offers.':'This is an essential order message, not a promotion. Manage optional gift updates in your account.')+'</p></td></tr></table></td></tr></table></body></html>';
  return html;
 }
 const campaigns={trending:{title:'Trending gifts',subject:'Gifts to explore',body:'Explore our latest gift picks.'},launch:{title:'New arrival',subject:'Something new to unwrap',body:'Meet the latest addition to our gift collection. Take a closer look and make it yours.'},offer:{title:'Special offer',subject:'A little extra for your next gift',body:'Explore our latest offers and find something special for someone you love.'},news:{title:'Store news',subject:'A note from G-store',body:'Discover fresh ideas for birthdays, milestones and everyday surprises.'}};
 function campaignMessage(c){
  const t=campaigns[c.template],prod=c.product,link=prod?SITE+'/gifts/'+encodeURIComponent(prod.slug):SITE+'/shop';
  const unsubscribe=c.token?SITE+'/api/unsubscribe?token='+encodeURIComponent(c.token):SITE+'/account?email=preferences';
  const photo=prod&&/^[a-z0-9_-]+\/[a-f0-9-]+\/[a-z0-9_.-]+$/i.test(prod.image||'')?(root.GSTORE_CONFIG||require('./cloud-config.js')).url+'/storage/v1/object/public/gstore-public/'+prod.image:'';
  const rows=prod?[[prod.name,money(prod.price)]]:[];
  const html=brandedHTML({subject:c.subject,first:'there',heading:t.title,copy:c.body,rows,photo,unsubscribe,links:[[prod?'View gift':'Shop gifts',link]]});
  return {subject:c.subject,html,text:[c.subject,c.body,...rows.map(x=>x.join(' · ')),link,'Unsubscribe '+unsubscribe].join('\n\n'),unsubscribe};
 }
 function draft(o,type,note=''){
  if(type==='request'){
   const subject='We received your G-store request',copy='We’ll check your delivery details. View My orders for the latest status and any payment required.';
   return {subject,recipient:o.customer_snapshot.email,plain:copy+' '+SITE+'/track',html:brandedHTML({subject,first:'there',heading:subject,copy,rows:[],links:[['My orders',SITE+'/track']]})};
  }
  if(!eligible(o,type))return null;
  const first=String(o.customer_snapshot?.name||'there').trim().split(/\s+/)[0]||'there',number=orderNo(o);
  let subject,heading,copy,details=[];
  switch(type){
   case 'review':subject=number+' — how was your gift?';heading='How was your gift?';copy='Share your experience in My orders to help other shoppers.';break;
   case 'custom':subject=number+' — a note about your order';heading='A note from G-store';copy='Here is an update about your order.';break;
   case 'cancel':subject=number+' — cancellation';heading='Order cancelled';copy='Your order has been cancelled. Contact us if you need help.';break;
   case 'refund':subject=number+' — refund recorded';heading='Refund recorded';copy='We recorded a refund for this order. Your bank may take time to post it.';break;
   case 'confirmed':subject=number+' — your G-store order';heading='Your gift order is recorded';copy='Thank you for choosing G-store. We have recorded your order and will be in touch with the next steps.';details=[['Order',number],['Recorded total',money(o.total)]];break;
   case 'paid':subject=number+' — payment received';heading='Payment recorded';copy='We have recorded payment for your G-store order. Thank you for trusting us with your special gift.';details=[['Order',number],['Amount',money(o.total)]];if(o.payment_reference)details.push(['Payment reference',o.payment_reference]);break;
   case 'shipped':subject=number+' — your gift has been dispatched';heading='Your gift is on its way';copy='Your G-store order is marked as dispatched. We hope it makes someone’s day a little brighter.';details=[['Order',number]];if(o.shipping_reference)details.push(['Dispatch reference',o.shipping_reference]);break;
   case 'delivered':subject=number+' — thank you for gifting with us';heading='A little thank you';copy='Your gift order is marked as delivered. Thank you for making G-store part of such a special moment.';details=[['Order',number]];break;
   default:subject='Thank you for choosing G-store — '+number;heading='Thank you for choosing G-store';copy='We are grateful to be part of your gifting moment. We hope your thoughtful gift brings a little more joy.';details=[['Order',number]];
  }
  const items=type==='confirmed'&&Array.isArray(o.items)?o.items.map(i=>[String(i.name||i.sku)+' × '+String(i.qty),money(i.line_total)]):[];
  if(tPending(o)&&!['cancel','refund'].includes(type))return null;
  if(type==='review')details.push(['Order',number]);
  if(type==='tracking'){subject=number+' — track your gift';heading='Your delivery update';copy=o.parcel_message||'Check the latest delivery progress with your private tracking link.';details=[['Order',number],['Status',String(o.delivery_stage&&o.status==='shipped'?o.delivery_stage:o.status).replaceAll('_',' ')]]}
  if(note)copy+=' '+note;
  const rows=[...details,...items];
  const links=type==='review'?[['Review your order',SITE+'/track']]:[];
  if(!['cancel','refund'].includes(type)&&o.parcel_code&&o.status!=='awaiting_payment'){
   const commerce=root.GStoreCommerce||require('./customer-commerce.js');
   rows.push(['Tracking ID',commerce.parcelId(o.parcel_code)]);
   links.push(['Track parcel',commerce.parcelLink(o.parcel_code)]);
  }
  const plain=heading+'\n\nHi '+first+',\n\n'+copy+'\n\n'+links.map(r=>r.join(' ')+ '\n').join('')+rows.map(r=>r.join(': ')).join('\n')+'\n\nWith love, G-store\n'+SITE+'\nEmail preferences: '+SITE+'/account?email=preferences\nThis is an essential order message, not a marketing email.';
  const html=brandedHTML({subject,first,heading,copy,rows,links});
  return {subject,html,plain,recipient:String(o.customer_snapshot?.email||''),number,example:!!o.example};
 }
 function render(state){
  orders=Array.isArray(state.orders)?state.orders.filter(o=>o.status!=='cancelled'):[];selected=orders.some(o=>o.id===state.selected)?state.selected:'';active=true;
  const file=(f)=>KIT+f+'?v=hyphen';
  return '<div class="seller-welcome"><div><h1>Brand & stationery</h1><p>Use the approved ribbon-G logo in print and online.</p></div><a class="seller-btn primary" href="'+file('g-store-brand-kit.zip')+'" download>Download brand kit</a></div>'+
  '<section class="seller-panel brand-hero-panel"><div class="brand-hero-copy"><img src="'+logo()+'" alt="Approved G-store ribbon G"><div class="brand-hero-word">G-store</div><h2>Make every gift a little more you.</h2><p>Thoughtfully made. Beautifully gifted.</p><div class="brand-swatches">'+['#782E42','#FAF5EB','#C5A46D','#E7C2C6','#292321'].map(c=>'<span style="background:'+c+'" title="'+c+'"></span>').join('')+'</div></div><img class="brand-mockup" src="'+file('g-store-stationery.webp')+'" loading="lazy" alt="Illustrative luxury gift packaging, thank-you cards and tags"></section>'+
  '<section class="seller-panel"><div class="seller-panel-head"><div><h2>Logo & digital assets</h2><p>Download colour and monochrome files for web, email and print.</p></div></div><div class="brand-assets">'+assets.map(([name,desc,img,f,theme])=>'<article class="brand-asset"><div class="brand-asset-art '+(theme||'')+'"><img loading="lazy" src="'+file(img)+'" alt="'+E(name)+'"></div><b>'+E(name)+'</b><small>'+E(desc)+'</small><a class="seller-btn secondary small" href="'+file(f)+'" download>Download</a></article>').join('')+'</div></section>'+
  '<section class="seller-panel"><div class="seller-panel-head"><div><h2>Print-ready stationery</h2><p>Actual-size PDFs with embedded fonts. Printer crops at the trim size; single cards include 3 mm bleed.</p></div></div><div class="brand-prints">'+prints.map(([name,desc,f])=>'<article><div><b>'+E(name)+'</b><small>'+E(desc)+'</small></div><div class="seller-actions"><a class="seller-btn secondary small" href="'+file(f)+'" target="_blank" rel="noopener">Preview PDF</a><a class="seller-btn secondary small" href="'+file(f)+'" download>Download</a></div></article>').join('')+'</div><p class="seller-footnote"><button class="seller-btn secondary small" data-seller-nav="billing" type="button">Open billing &amp; receipts</button></p><p class="seller-footnote">Print at actual size (100%). Ask your printer about trimming, stock and foil finishing; the digital gold is not metallic foil. Business card uses the current website address only.</p></section>'+
  '<section class="seller-panel"><div class="seller-panel-head"><div><h2>Personalised thank-you card</h2><p>Create a hamper card or select an order. Order details stay private.</p></div></div><div class="brand-card-workspace"><div class="seller-form" id="brand-card-form"><label class="seller-label">Recorded order (optional)<select id="brand-card-order">'+option('','No order — generic card',!selected)+orders.map(o=>option(o.id,orderNo(o)+' · '+(o.customer_snapshot?.name||'Customer'),o.id===selected)).join('')+'</select></label><label class="seller-label">Recipient name<input id="brand-card-name" maxlength="80" value="'+E(orders.find(o=>o.id===selected)?.customer_snapshot?.name||'')+'" placeholder="Name or leave blank"></label><label class="seller-label">Personal message<textarea id="brand-card-message" maxlength="220" rows="4" placeholder="Thank you for making us part of your special moment."></textarea></label><button class="seller-btn primary" type="button" data-brand-action="print">Print or save PDF</button><small class="seller-muted">A6 artwork on an A4 sheet; use actual size and enable background graphics if needed.</small></div><div id="brand-card-preview" class="brand-card-preview">'+printCard(orders.find(o=>o.id===selected)?.customer_snapshot?.name||'')+'</div></div></section>'+
  '<section class="seller-panel"><h2>Campaign templates</h2><div class="news-templates">'+Object.entries(campaigns).map(([key,t])=>'<button type="button" data-compose="'+key+'"><b>'+t.title+'</b><span>'+t.subject+'</span></button>').join('')+'</div></section>'+
  '<section class="seller-panel"><div class="seller-panel-head"><div><h2>Customer email templates</h2><p>Draft verified order emails with the store header and email preferences footer. Drafts are never sent automatically.</p></div></div><div class="brand-email-controls"><label class="seller-label">Recorded order<select id="brand-email-order">'+option('brand-example','Example preview — not a real order',!selected)+orders.map(o=>option(o.id,orderNo(o)+' · '+(o.customer_snapshot?.name||'Customer'),o.id===selected)).join('')+'</select></label><label class="seller-label">Email type<select id="brand-email-type">'+types.map(([v,n])=>option(v,n)).join('')+'</select></label></div><div id="brand-email-preview"></div><p id="brand-studio-status" role="status" class="seller-footnote"></p></section>'+
  '<section class="seller-panel seller-print-panel brand-personal-print" id="brand-card-print">'+printCard()+'</section>';
 }
 function current(){const id=document.querySelector('#brand-email-order')?.value,type=document.querySelector('#brand-email-type')?.value;return draft(id==='brand-example'?example:orders.find(o=>o.id===id),type)}
 function refreshEmail(){
  const host=document.querySelector('#brand-email-preview');if(!host)return;
  const d=current();if(!d){host.innerHTML='<div class="brand-email-empty">Choose an order and an email that matches its recorded fulfilment or payment status.</div>';return}
  host.innerHTML=(d.example?'<p class="seller-notice">Illustrative preview only — no actual recipient or order.</p>':'')+'<div class="brand-email-meta"><div><b>To:</b> '+E(d.recipient||'No customer email recorded')+'</div><div><b>Subject:</b> '+E(d.subject)+'</div></div><iframe title="Branded customer email preview" class="brand-email-frame" sandbox srcdoc="'+E(d.html)+'"></iframe><div class="seller-actions"><button type="button" class="seller-btn primary" data-brand-action="send"'+(d.example||!d.recipient?' disabled':'')+'>Send email</button><details><summary>Export</summary><button type="button" class="seller-btn secondary" data-brand-action="copy"'+(d.example?' disabled':'')+'>Copy formatted email</button><button type="button" class="seller-btn secondary" data-brand-action="subject"'+(d.example?' disabled':'')+'>Copy subject</button><button type="button" class="seller-btn secondary" data-brand-action="html"'+(d.example?' disabled':'')+'>Download email HTML</button></details></div><p class="seller-footnote">Send to the recorded buyer or export this template.</p>';
 }
 function refreshCard(){
  const name=document.querySelector('#brand-card-name')?.value||'',message=document.querySelector('#brand-card-message')?.value||'';
  const html=printCard(name,message);
  for(const id of ['brand-card-preview','brand-card-print']){const h=document.getElementById(id);if(h)h.innerHTML=html}
 }
 function notice(v){const el=document.querySelector('#brand-studio-status');if(el)el.textContent=v}
 function clear(){orders=[];selected='';active=false}
 function mount(){if(!active||!document.querySelector('#brand-email-preview'))return;refreshEmail();refreshCard()}
 if(typeof document!=='undefined'){
  document.addEventListener('heartcraft:render',mount);
  document.addEventListener('change',e=>{if(!active)return;const id=e.target.id;if(id==='brand-card-order'){const name=document.querySelector('#brand-card-name');if(name)name.value=orders.find(o=>o.id===e.target.value)?.customer_snapshot?.name||'';refreshCard()}if(id==='brand-email-order'||id==='brand-email-type'){notice('');refreshEmail()}});
  document.addEventListener('input',e=>{if(active&&['brand-card-name','brand-card-message'].includes(e.target.id))refreshCard()});
  document.addEventListener('click',async e=>{
   const b=e.target.closest('[data-brand-action]');if(!active||!b||!document.querySelector('#brand-card-form'))return;
   e.preventDefault();const action=b.dataset.brandAction;
   if(action==='print'){refreshCard();document.body.classList.add('brand-print-card');try{window.print()}finally{document.body.classList.remove('brand-print-card')}return}
   const d=current();if(!d||d.example)return;
   if(action==='send'){
    root.EmailDesk.preview(document.querySelector('#brand-email-order').value,document.querySelector('#brand-email-type').value,b);
    return;
   }
   if(action==='html'){const url=URL.createObjectURL(new Blob([d.html],{type:'text/html;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='g-store-'+d.number.toLowerCase()+'-email.html';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notice('Email HTML prepared for download.');return}
   try{if(action==='subject'){await navigator.clipboard.writeText(d.subject);notice('Subject copied.')}
    else if(action==='copy'){if(typeof ClipboardItem!=='undefined'&&navigator.clipboard?.write){await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([d.html],{type:'text/html'}),'text/plain':new Blob([d.plain],{type:'text/plain'})})]);notice('Formatted draft copied. Paste into your email composer.')}
      else{await navigator.clipboard.writeText(d.plain);notice('Plain text copied; download HTML for the full design.')}}}
   catch(_){notice('Copy is unavailable in this browser. Use Download email HTML instead.')}
  });
 }
 const api={campaigns,campaignMessage,types,brandedHTML,render,mount,clear,draft,eligible,printCard};
 root.GStoreBrandStudio=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
