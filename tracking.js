(()=>{
 const $=s=>document.querySelector(s), f=$('form'), id=f.elements.tracking, email=f.elements.email;
 const status=$('#message'), box=$('#parcel-result'), panel=$('details'), summary=$('summary');
 let current, pending=false;
 const short=()=>/^GT-?\d{1,14}$/i.test(id.value.trim());
 function toggle(){
  $('#verify').hidden=!short();email.required=short();
 }
 id.addEventListener('input',toggle);
 async function refresh(){
  const q=current;
  if(!q||pending)return;
  pending=true;
  try{
   const res=await fetch(GSTORE_CONFIG.url+'/rest/v1/rpc/'+q.fn,{method:'POST',cache:'no-store',redirect:'error',
    headers:{apikey:GSTORE_CONFIG.key,'Content-Type':'application/json'},body:JSON.stringify(q.data),signal:AbortSignal.timeout(12000)});
   if(!res.ok)throw Error();
   const o=await res.json();
   if(current!==q)return;
   if(!o){
    current=null;box.replaceChildren();panel.open=true;summary.hidden=true;
    status.textContent='No confirmed parcel found. Check the details in your confirmation email.';return;
   }
   if(summary.hidden){
    summary.hidden=false;summary.querySelector('span').textContent=q.caption;panel.open=false;f.reset();toggle();
   }
   status.textContent='';
   const html=GStoreCommerce.parcelHTML(o);
   if(html!==q.last){box.innerHTML=html;q.last=html}
  }catch{if(current===q)status.textContent='Updates paused. Retrying shortly.'}
  finally{pending=false;f.querySelector('button').disabled=false;if(current&&current!==q)refresh()}
 }
 function lookup(){
  toggle();if(!f.reportValidity())return;
  const raw=id.value.toUpperCase().replace(/[\s-]/g,'');
  if(short()){
   const caption='GT-'+raw.slice(2).padStart(6,'0');
   current={fn:'gstore_lookup_order',caption,data:{p_order:caption,p_email:email.value.trim()}};
   history.replaceState(null,'',location.pathname);
  }else if(/^[A-F0-9]{24}$/.test(raw)){
   current={fn:'gstore_track_parcel',caption:GStoreCommerce.parcelId(raw),data:{p_code:raw}};
   history.replaceState(null,'',location.pathname+'#'+current.caption);
  }else{status.textContent='Use your 24-character tracking ID or GT order number.';return}
  box.replaceChildren();summary.hidden=true;status.textContent='Checking delivery…';f.querySelector('button').disabled=true;refresh();
 }
 f.onsubmit=e=>{e.preventDefault();lookup()};
 if(/^#[a-f\d-]{24,32}$/i.test(location.hash)){id.value=location.hash.slice(1);lookup()}
 setInterval(()=>{if(!document.hidden)refresh()},20000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();
