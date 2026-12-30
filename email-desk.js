/* Seller-only controls. Supabase and the mail endpoint enforce access independently. */
(()=>{
 const E=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const call=(p_action,p_data={})=>CloudStore.sellerAPI(['edit','archive'].includes(p_action)?'rpc/gstore_edit_flow':'rpc/gstore_studio',{method:'POST',data:{p_action,p_data}});
 const button=(id,text,style='secondary')=>'<button type="button" class="seller-btn '+style+'" data-desk="'+id+'">'+E(text)+'</button>';
 const label=(name,control)=>'<label class="seller-label">'+name+control+'</label>';
 const time=t=>t?new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
 function modal(title){
  const d=document.createElement('dialog');
  d.className='mail-modal';d.setAttribute('aria-label',title);
  d.innerHTML='<div class="desk-row"><h2>'+E(title)+'</h2>'+button('close','Close')+'</div><div class="desk-row">'+button('desktop','Desktop')+button('mobile','Mobile')+'</div><div class="desk-meta"></div><iframe sandbox title="Email preview"></iframe><section></section><p role="status"></p>';
  document.body.append(d);
  d.onclick=e=>{
   const k=e.target.dataset.desk;
   if(k==='close')d.close();
   if(['desktop','mobile'].includes(k))d.querySelector('iframe').style.maxWidth=k==='mobile'?'375px':'100%';
  };
  d.onclose=()=>{if(d.pdf)URL.revokeObjectURL(d.pdf);d.remove()};
  d.showModal();return d;
 }
 function display(d,data){
  const meta=d.querySelector('.desk-meta');
  meta.innerHTML='<strong>'+E(data.subject)+'</strong><br>To '+E(data.recipient);
  d.querySelector('iframe').srcdoc=data.html||data.body;
  if(data.pdf){
   if(d.pdf)URL.revokeObjectURL(d.pdf);
   d.pdf=URL.createObjectURL(new Blob([Uint8Array.from(atob(data.pdf),v=>v.charCodeAt(0))],{type:'application/pdf'}));
   meta.innerHTML+='<br><a target="_blank" rel="noopener" href="'+d.pdf+'">Preview '+E(data.filename)+'</a>';
  }
 }
 async function preview(sale,direct,opener){
  const d=modal('Review email'),area=d.querySelector('section'),msg=d.querySelector('[role=status]');
  area.innerHTML=label('Order note'+(direct==='custom'?' (required)':' (optional)'),'<textarea maxlength="500" rows="2"></textarea>')+
   '<div class="desk-row">'+button('refresh','Update preview')+button('test','Test to store inbox')+button('send','Send to buyer','primary')+'</div>';
  const note=area.querySelector('textarea'),all=[...area.querySelectorAll('button')];
  let draft,locked=false;
  function lock(){for(const b of all)b.disabled=locked||(!draft&&b.dataset.desk!=='refresh');note.disabled=locked}
  note.oninput=()=>{draft=null;lock();msg.textContent='Update the preview before sending.'};
  async function execute(b){
   if(locked||area.hidden)return;
   const action=b.dataset.desk,refresh=action==='refresh',test=action==='test';
   if(!refresh&&(!draft||!confirm(test?'Send a copy with order details to the configured store mailbox?':'Send this email to '+draft.recipient+'?')))return;
   locked=true;d.querySelector('[data-desk=close]').disabled=!refresh;d.oncancel=e=>{if(locked&&!refresh)e.preventDefault()};const finish=pendingAction(b,refresh?'Loading…':'Sending…');lock();msg.textContent='';
   try{
    const data=await CloudStore.studioMail({sale,direct,note:note.value,preview:refresh,test,id:crypto.randomUUID(),fingerprint:draft?.fingerprint});
    if(!d.isConnected)return;
    if(refresh){if(!data.fingerprint)throw Error('Preview unavailable.');draft=data;display(d,data)}
    else{
     if(data.sent!==1)throw Error('Email was not accepted. Check mail settings.');
     msg.textContent=test?'Test accepted by Gmail.':'Accepted by Gmail. See Email Studio for history.';
     if(!test){area.hidden=true;opener.closest('.mail-buyer')?.querySelector('[role=status]')?.replaceChildren('Accepted by Gmail.')}
    }
   }catch(e){draft=null;msg.textContent=e.message}
   finally{finish();locked=false;d.querySelector('[data-desk=close]').disabled=false;lock()}
  }
  area.onclick=e=>{const b=e.target.closest('button');if(b)execute(b)};
  if(direct==='custom'){lock();note.focus();msg.textContent='Write an order update, then preview it.'}else await execute(all[0]);
 }
 const steps=[
  ['stage','When',{confirmed:'Order confirmed',shipped:'Order shipped',delivered:'Order delivered',request:'Request received',cancelled:'Order cancelled',refunded:'Payment refunded'}],
  ['audience','For',{all:'All buyers',cod:'COD buyers',prepaid:'Prepaid buyers',subscribers:'Opted-in buyers'}],
  ['delay','Wait',{0:'Next worker run',1:'1 hour',24:'1 day',72:'3 days',168:'7 days'}],
  ['kind','Send',{thanks:'Thank you',tracking:'Tracking update',paid:'Payment receipt note',review:'Review request',request:'Request acknowledgement',cancel:'Cancellation',refund:'Refund notice'}]
 ];
 const library=[
  ['Account · automatic','Signup code and verification link','Login code and link','Password reset'],
  ['Optional automations','Request acknowledgement','Cancellation','Refund','Review request'],
  ['Orders · automatic','Payment request','Confirmation or COD fee receipt','Dispatch','Cash collection','Delivery confirmation','Parcel updates including delays, delivery attempts and arrival windows'],
  ['Order tools · manual','Invoice PDF',...GStoreBrandStudio.types.map(t=>t[1])],
  ['Campaigns · opt-in only',...Object.values(GStoreBrandStudio.campaigns).map(t=>t.title)]
 ];
 function render(){
  return '<div id="email-desk"><h1>Email Studio</h1><p>Review buyer messages in Orders. Manage promotional sends in Email & Marketing.</p><div class="desk-row">'+
   button('history','Email history')+button('flows','Automations')+button('library','Email types')+'</div><p role="status"></p><div id="desk-view"></div></div>';
 }
 function mount(){
  const root=document.querySelector('#email-desk');if(!root||root.dataset.ready)return;
  root.dataset.ready='1';
  const view=root.querySelector('#desk-view'),msg=root.querySelector('[role=status]');
  let offset=0,items=[],busy=false;
  const select=(k,title,opts)=>label(title,'<select name="'+k+'">'+Object.entries(opts).map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</select>');
  function flow(editing=null){
   view.innerHTML='<section class="seller-panel"><h2>'+(editing?'Edit paused workflow':'Build an email automation')+'</h2><p>Drag a choice to its matching step or use the menus. Only future order changes qualify. Pausing cancels scheduled messages.</p><div class="flow-palette">'+steps.map(([k,t,opts])=>'<div><strong>'+t+'</strong>'+Object.entries(opts).map(([v,n])=>'<button type="button" draggable="false" data-block="'+k+':'+v+'">'+n+'</button>').join('')+'</div>').join('')+'</div><form class="flow-steps">'+steps.map(([k,t,o],i)=>'<div data-slot="'+k+'">'+select(k,(i+1)+' · '+t,o)+'</div>').join('')+'</form><p>Review requests require delivery and an opted-in buyer. Receipts require payment. Tracking needs a parcel ID. Each automated type runs once per order, in addition to standard order notices.</p><div class="desk-row">'+button('sample','Preview example')+button('add',editing?'Save changes':'Save paused workflow','primary')+(editing?button('cancel','Cancel edit'):'')+'</div></section><h2>Saved workflows</h2>'+
    (items.map(r=>'<section class="seller-panel"><strong>'+(r.active?'Active':'Paused')+'</strong><p>'+steps.map(([k,t,o])=>E(o[k==='delay'?r.delay_hours:r[k]])).join(' → ')+'</p>'+'<div class="desk-row">'+button('toggle:'+r.id,r.active?'Pause':'Activate')+(r.active?'':button('edit:'+r.id,'Edit')+button('archive:'+r.id,'Archive'))+'</div>'+'</section>').join('')||'<p>No workflows saved.</p>');
   const form=view.querySelector('form');
   if(editing){
    form.dataset.editing=editing.id;
    for(const [key] of steps)form.elements.namedItem(key).value=editing[key==='delay'?'delay_hours':key];
    form.elements.stage.focus();
   }
   const apply=(v,slot)=>{const [k,value]=v.split(':');if(slot&&slot!==k)return;
    const field=form.elements.namedItem(k);if(!(field instanceof HTMLSelectElement)||![...field.options].some(o=>o.value===value))return;
    field.value=value;field.focus();msg.textContent='Selected '+field.selectedOptions[0].textContent};
   view.querySelectorAll('[data-block]').forEach(b=>{
    let drag;
    b.onpointerdown=e=>{
     if(e.button!==0)return;
     drag={x:e.clientX,y:e.clientY,moved:false};b.setPointerCapture(e.pointerId);
    };
    b.onpointermove=e=>{
     if(!drag)return;
     const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
     if(Math.hypot(dx,dy)>5){
      drag.moved=true;b.style.translate=dx+'px '+dy+'px';b.style.zIndex=3;
      view.querySelector('[data-slot="'+b.dataset.block.split(':')[0]+'"]').classList.add('target-slot');
     }
    };
    const clear=()=>{b.style.translate='';b.style.zIndex='';view.querySelector('.target-slot')?.classList.remove('target-slot')};
    b.onpointercancel=()=>{drag=null;clear()};
    b.onpointerup=e=>{
     clear();if(!drag?.moved)return;
     const slot=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-slot]');
     if(slot)apply(b.dataset.block,slot.dataset.slot);
    };
    b.onclick=e=>{if(!drag?.moved||!e.detail)apply(b.dataset.block);drag=null};
   });
  }
  async function history(){
   items=await call('history',{offset});
   view.innerHTML='<h2>Order and campaign emails</h2><p>Times in IST. Sent or accepted means submitted to the mail service. Inbox delivery is not tracked. Authentication codes and recovery emails are excluded.</p>'+
    label('Filter this page','<input type="search" placeholder="Order, recipient, event or status">')+
    (items.map(r=>'<article class="desk-row history-entry"><div><strong>'+E(r.subject||r.kind.replaceAll('_',' '))+'</strong><p>'+E([r.order_no?'GT-'+String(r.order_no).padStart(6,'0'):'',r.recipient].filter(Boolean).join(' · '))+'</p><small>'+E(r.state)+' · '+(r.sent_at?'Sent '+time(r.sent_at):r.state==='scheduled'?'Due '+time(r.due):'Created '+time(r.created_at))+'</small></div>'+(r.preview?button('open:'+r.id,'View email'):'<small>Event only</small>')+'</article>').join('')||'<p>No records on this page.</p>')+'<div class="desk-row">'+(offset?button('prev','Newer'):'')+(items.length===50?button('next','Older'):'')+'</div>';
   view.querySelector('input').oninput=e=>view.querySelectorAll('article').forEach(a=>a.hidden=!a.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
  }
  async function act(b){
   if(busy)return;
   const [k,id]=b.dataset.desk.split(':');msg.textContent='';
   if(k==='edit'){flow(items.find(x=>x.id===id));return}
   if(k==='cancel'){flow();return}
   const editor=view.querySelector('form[data-editing]');
   if(editor&&!['sample','add'].includes(k)&&!confirm('Discard this unfinished edit?'))return;
   busy=true;const finish=pendingAction(b,k==='add'?'Saving…':'Loading…');
   try{
    if(k==='library'){view.innerHTML=library.map(([t,...list])=>'<section class="seller-panel"><h2>'+E(t)+'</h2><ul>'+list.map(x=>'<li>'+E(x)+'</li>').join('')+'</ul></section>').join('');return}
    if(k==='open'){const data=await call('body',{id});if(root.isConnected&&data?.body)display(modal('Saved email'),data);return}
    if(['history','next','prev'].includes(k)){offset=k==='history'?0:Math.max(0,offset+(k==='next'?50:-50));await history();return}
    if(k==='add'||k==='sample'){
     const fields=Object.fromEntries(new FormData(view.querySelector('form')));
     for(const [event,kind] of Object.entries({request:'request',cancelled:'cancel',refunded:'refund'})){
      if((fields.stage===event)!==(fields.kind===kind))throw Error('Match request, cancellation and refund events with their corresponding email.');
     }
     if(fields.kind==='review'&&(fields.stage!=='delivered'||fields.audience!=='subscribers'))throw Error('Select Order delivered and Opted-in buyers for a review request.');
     if(k==='sample'){
      const d=GStoreBrandStudio.draft({example:true,order_no:0,status:fields.stage,payment:fields.stage==='refunded'?'refunded':'paid',total:899,customer_snapshot:{name:'Mira',email:'demo@example.test'},parcel_code:'000000000000000000000000'},fields.kind);
      display(modal('Example only'),d);return;
     }
     if(editor)await call('edit',{...fields,id:editor.dataset.editing});
     else await call('add',fields);
     msg.textContent='Workflow saved. It is paused.';
    }
    if(k==='archive'){
     if(!confirm('Archive this paused workflow? Previous email records will stay in history.'))return;
     await call('archive',{id});msg.textContent='Workflow archived.';
    }
    if(k==='toggle'){
     const active=!items.find(r=>r.id===id).active;
     if(!confirm(active?'Activate automatic emails for future matching orders?':'Pause this workflow and cancel its scheduled emails?'))return;
     await call('toggle',{id,active});
    }
    items=(await call('rules')).filter(r=>!r.archived_at);flow();
   }catch(e){msg.textContent=e.message||'Could not load email records. Retry.'}
   finally{
    finish();busy=false;
    if(['flows','library','history'].includes(k)&&!msg.textContent){
     root.querySelectorAll(':scope > .desk-row button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
    }
   }
  }
  root.onclick=e=>{const b=e.target.closest('[data-desk]');if(b)act(b)};
  act(root.querySelector('[data-desk]'));
 }
 document.addEventListener('heartcraft:render',()=>{document.querySelectorAll('.mail-modal').forEach(d=>d.close());mount()});
 window.EmailDesk={render,preview};
})();
