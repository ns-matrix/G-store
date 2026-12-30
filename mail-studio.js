/* Seller campaign composer. No recipient list is exposed to the storefront. */
(function(root){
 const brand=root.GStoreBrandStudio,templates=brand.campaigns;
 const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const choices={subscribers:'Store subscribers',imported:'Imported contacts',all:'Everyone opted in'};
 function addresses(raw){
  const rows=[];let row=[],field='',quoted=false;
  for(let i=0;i<raw.length;i++){const c=raw[i];if(c==='"'){if(quoted&&raw[i+1]==='"'){field+='"';i++}else quoted=!quoted}else if(!quoted&&[',',';','\t','\n','\r'].includes(c)){row.push(field.trim());field='';if(c==='\n'||c==='\r'){if(row.some(Boolean))rows.push(row);row=[]}}else field+=c}
  if(quoted)return [];row.push(field.trim());if(row.some(Boolean))rows.push(row);
  const header=rows[0]||[],emailIndex=header.findIndex(v=>/^(email|email address|e-mail)$/i.test(v)),consentIndex=header.findIndex(v=>/^(consent|marketing_opt_in|opt_in)$/i.test(v));
  if(emailIndex>=0)raw=rows.slice(1).filter(row=>consentIndex<0||/^(yes|true|1)$/i.test(row[consentIndex]||'')).map(row=>row[emailIndex]).join(' ');
  const found=String(raw).match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}\b/gi)||[];
  return [...new Set(found.map(s=>s.toLowerCase()).filter(s=>s.length<=254&&!s.includes('..')))];
 }
 let products=[],seed='news',sku='',draft=null;
 function start(type,product=''){seed=type;sku=product;draft=null}
 function clear(){start('news');products=[]}
 function render(items){
  products=items.filter(p=>p.status==='published'&&p.verified&&p.slug);
  const key=draft?.template||seed,t=templates[key];
  return `<div class="seller-welcome"><div><h1>Email campaigns</h1><p>Email subscribers about a product or announcement.</p></div></div>
  <div id="news-room"><details class="seller-fold"><summary>Audience · <span id="news-size">Checking…</span></summary>
  <form class="seller-form" id="news-import">
   <label class="seller-label">Paste contacts<textarea required name="raw" rows="4" maxlength="200000" placeholder="Names and email addresses, one per line or separated by commas"></textarea></label>
   <label class="seller-label">Or load a CSV or text file<input type="file" accept=".txt,.csv" name="file"></label>
   <small id="news-found">Duplicates and unsubscribed contacts are excluded.</small>
   <label><input type="checkbox" required name="permission"> These people agreed to receive G-store promotions.</label>
   <div><button class="seller-btn secondary">Import contacts</button></div><span role="status"></span>
  </form></details>
  <div class="news-grid"><section class="seller-panel"><h2>Write your email</h2>
  <form class="seller-form" id="news-compose">
   <label class="seller-label">Template<select name="template">${Object.entries(templates).map(([k,v])=>'<option value="'+k+'" '+(k===key?'selected':'')+'>'+v.title+'</option>').join('')}</select></label>
   <label class="seller-label">Audience<select name="audience"></select></label>
   <label class="seller-label">Featured product<select name="sku"><option value="">Store collection</option>${products.map(p=>'<option value="'+E(p.sku)+'" '+(p.sku===(draft?.sku??sku)?'selected':'')+'>'+E(p.name)+'</option>').join('')}</select></label>
   <label class="seller-label">Subject<input name="subject" required minlength="2" maxlength="110" value="${E(draft?.subject??t.subject)}"></label>
   <label class="seller-label">Message<textarea rows="5" name="body" required minlength="5" maxlength="1500">${E(draft?.body??t.body)}</textarea></label>
   <label class="seller-label">Send later in India (optional)<input type="datetime-local" name="when" value="${E(draft?.when||'')}"></label>
   <small>Each person receives a separate email with an unsubscribe link. Up to 150 campaign emails per 24 hours. Order emails go first.</small>
   <button class="seller-btn primary" disabled>Review & send</button><span role="status"></span>
  </form></section>
  <section class="seller-panel"><h2>Live preview</h2><iframe id="news-preview" title="Campaign preview" sandbox="" referrerpolicy="no-referrer"></iframe></section></div>
  <section class="seller-panel"><div class="seller-panel-head"><h2>Recent campaigns</h2><button class="seller-text-btn" data-news-refresh>Refresh</button></div><div id="news-status" role="status"></div><div id="news-history"></div></section></div>`;
 }
 async function rpc(p_action,p_data={}){
  return root.CloudStore.sellerAPI('rpc/gstore_campaign',{method:'POST',data:{p_action,p_data}});
 }
 function mount(){
  const room=document.getElementById('news-room');if(!room||room.dataset.bound)return;
  room.dataset.bound='1';
  const el=s=>room.querySelector(s),form=el('#news-compose'),x=form.elements,imp=el('#news-import'),y=imp.elements,
   send=form.querySelector('button'),msg=form.querySelector('[role=status]'),feedback=imp.querySelector('[role=status]');
  let counts={},key=crypto.randomUUID(),last='',busy=false,closed=false;
  function preview(){
   const prod=products.find(p=>p.sku===x.sku.value);
   x.sku.required=x.template.value==='launch';
   const d=Object.fromEntries(new FormData(form));
   draft=d;
   el('#news-preview').srcdoc=brand.campaignMessage({...d,product:prod&&{...prod,image:prod.images?.[0]}}).html;
   const n=counts[d.audience]||0;
   send.disabled=busy||!n||closed;
   send.textContent=busy?'Queuing…':closed?'Queued':'Review & send · '+n;
  }
  function edit(){
   if(closed){closed=false;msg.textContent=''}
   preview();
  }
  async function load(){
   try{
    const data=await rpc('status');
    if(!room.isConnected)return;
    counts=data;
    el('#news-size').textContent=data.all+' eligible · Import contacts';
    const selected=x.audience.value||draft?.audience||'subscribers';
    x.audience.innerHTML=Object.entries(choices).map(([k,title])=>'<option value="'+k+'" '+(k===selected?'selected':'')+'>'+title+' ('+Number(data[k])+')</option>').join('');
    el('#news-history').innerHTML=data.runs.map(row=>'<div class="news-run"><div><b>'+E(row.subject)+'</b><small>'+new Date(row.scheduled).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' · '+row.sent+' sent · '+row.pending+' pending · '+row.failed+' failed · '+row.skipped+' skipped</small></div>'+(row.failed&&!row.cancelled?'<button class="seller-text-btn" data-retry="'+E(row.id)+'">Retry failed emails</button>':'')+(row.pending&&!row.cancelled?'<button class="seller-text-btn" data-stop="'+E(row.id)+'">Stop unsent emails</button>':'')+'</div>').join('')||'<p class="seller-muted">No campaigns yet.</p>';
    preview();
   }catch{msg.textContent='Could not load your audience. Refresh to retry.'}
  }
  form.onchange=e=>{
   if(e.target===x.template){
    const t=templates[x.template.value];
    x.subject.value=t.subject;x.body.value=t.body;
    if(x.template.value!=='launch')x.sku.value='';
   }
   edit();
  };
  form.oninput=edit;
  form.onsubmit=async e=>{
   e.preventDefault();if(busy||closed)return;
   const data=Object.fromEntries(new FormData(form)),expected=counts[data.audience];
   if(!expected||!confirm('Send “'+data.subject+'” to '+expected+' people in '+choices[data.audience]+'? This starts live email delivery.'))return;
   if(data.when){data.scheduled=data.when+':00+05:30';if(Date.parse(data.scheduled)<=Date.now()){msg.textContent='Choose a future time or clear the date.';return}}
   const signature=JSON.stringify(data);
   if(last!==signature){last=signature;key=crypto.randomUUID()}
   busy=true;preview();msg.textContent='';
   try{
    const result=await rpc('queue',{...data,expected,confirmed:true,id:key});
    msg.textContent=result.queued+' emails queued. Check delivery below.';
    closed=true;draft=null;await load();
   }catch(err){msg.textContent=err.message}
   finally{busy=false;preview()}
  };
  function scan(){el('#news-found').textContent=addresses(y.raw.value).length+' unique addresses found. Unsubscribed contacts stay excluded.'}
  y.raw.oninput=scan;
  y.file.onchange=async()=>{const file=y.file.files[0];if(!file)return;if(file.size>200000){feedback.textContent='Use a file smaller than 200 KB.';return}y.raw.value=await file.text();scan()};
  imp.onsubmit=async e=>{
   e.preventDefault();const emails=addresses(y.raw.value);
   if(!emails.length||emails.length>1000){feedback.textContent='Use 1–1000 valid email addresses at a time.';return}
   const btn=imp.querySelector('button');if(btn.disabled)return;const finish=pendingAction(btn,'Importing…');feedback.textContent='';
   try{
    const r=await rpc('import',{emails,permission:y.permission.checked});
    feedback.textContent=r.added+' added · '+(emails.length-r.added)+' already saved or excluded.';
    imp.reset();scan();await load();x.audience.value='imported';edit();
   }catch(err){feedback.textContent=actionError(err)}finally{finish()}
  };
  let historyBusy=false;
  async function campaignAction(button,action,id){
   if(historyBusy)return;
   historyBusy=true;
   const finish=pendingAction(button,{retry:'Retrying…',cancel:'Stopping…',refresh:'Refreshing…'}[action]);
   const status=el('#news-status');
   status.textContent='';
   try{
    if(id)await rpc(action,{id});
    status.textContent=id?(action==='retry'?'Retry requested.':'Stop requested.'):'';
    await load();
   }catch(err){status.textContent=actionError(err)}
   finally{historyBusy=false;finish()}
  }
  el('[data-news-refresh]').onclick=e=>campaignAction(e.currentTarget,'refresh');
  el('#news-history').onclick=e=>{
   const button=e.target.closest('button');
   if(!button||historyBusy)return;
   const {stop,retry}=button.dataset;
   if(retry&&confirm('Retry failed deliveries? Check Gmail first to avoid duplicates.'))campaignAction(button,'retry',retry);
   if(stop&&confirm('Stop unsent emails? Messages already in progress can still arrive.'))campaignAction(button,'cancel',stop);
  };
  load();
 }
 root.MailStudio={start,clear,render,addresses};
 document.addEventListener('heartcraft:render',mount);
})(window);
