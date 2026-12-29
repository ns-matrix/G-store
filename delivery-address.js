/* Buyer-triggered location suggestions. Never send the order or buyer identity to the geocoder. */
(function(root){
 'use strict';
 const commerce=root?root.GStoreCommerce:require('./customer-commerce');
 const pending=new WeakMap();
 const fields=['recipient','phone','address','city','state','pin','lat','lng'];
 const addressOf=f=>commerce.addressData(Object.fromEntries(fields.map(k=>[k,f.elements[k].value])));
 const isDelivery=f=>f?.id==='cloud-order'||f?.id==='cloud-profile';
 function check(f,only){
  const errors=commerce.addressIssues(addressOf(f),f.id==='cloud-order');
  let first;
  for(const k of fields){
   if(only&&k!==only&&!(only==='coordinates'&&['lat','lng'].includes(k)))continue;
   const input=f.elements[k],hint=f.querySelector('[data-address-error="'+k+'"]');
   const error=input.validity?.badInput?'Enter a valid number.':errors[k]||'';
   if(hint){hint.textContent=error;hint.hidden=!error}
   if(error){input.setAttribute('aria-invalid','true');first=first||input}
   else input.removeAttribute('aria-invalid');
  }
  return first;
 }
 function validate(f){
  const first=check(f);
  if(!first)return true;
  const box=first.closest('details');if(box)box.open=true;
  first.focus({preventScroll:true});first.scrollIntoView({block:'center'});
  return false;
 }
 const pinStatus=f=>f.querySelector('[data-checkout-delivery]');
 async function estimate(f){
  const out=pinStatus(f);if(!out)return;
  const pin=f.elements.pin.value.trim();
  if(!/^[1-9][0-9]{5}$/.test(pin)){check(f,'pin');out.textContent='Enter a valid six-digit PIN.';return}
  const btn=f.querySelector('[data-cloud="check-checkout-pin"]');
  out.textContent='Checking PIN…';btn.disabled=true;
  try{
   const r=await root.CloudStore.checkDelivery(pin,isPerishable());
   if(f.elements.pin.value.trim()===pin){out.textContent='PIN '+pin+' · '+r.message;root.CloudStore.offer?.(f,pin,r)}
  }catch{if(f.elements.pin.value.trim()===pin)out.textContent='Delivery check unavailable. Please try again.'}
  finally{btn.disabled=false}
 }
 function nearby(data){
  const matches=(data?.features||[]).map(x=>x.properties).filter(p=>p?.countrycode?.toUpperCase()==='IN');
  const p=matches.find(p=>p.street||p.osm_key==='highway'&&p.name)||matches[0];
  if(!p)return null;
  const road=p.street||(p.osm_key==='highway'?p.name:'');
  const area=p.locality||p.suburb||p.district;
  const city=p.city||matches.find(x=>x.city)?.city||(/^Mumbai( Suburban)?( District)?$/i.test(p.county)?'Mumbai':p.county)||'';
  const state=p.state||matches.find(x=>x.state)?.state||(city==='Mumbai'?'Maharashtra':'');
  const pin=matches.find(x=>/^[1-9]\d{5}$/.test(x.postcode))?.postcode;
  const address=[...new Set([road,area].filter(x=>x&&x!==city))].join(', ');
  return {address,city,state,pin:String(pin||'')};
 }
 function merge(f,suggestion,before){
  const confirmed=addressOf(f),changes=[];
  for(const key of ['address','city','state','pin']){
   const el=f.elements[key],old=confirmed[key],value=suggestion[key];
   if(!value||old!==before[key]||old===value)continue;
   // A short flat number alone is incomplete. Retain it as the prefix.
   const next=!old?value:key==='address'&&Array.from(old).length<5?old+', '+value:'';
   if(next&&next.length<=el.maxLength){el.value=next;changes.push(key);check(f,key)}
  }
  return changes;
 }
 function cancel(f){
  pending.get(f)?.abort();pending.delete(f);
  f.querySelector('[data-cloud="locate-address"]').disabled=false;
 }
 function clear(f){
  cancel(f);f.elements.lat.value='';f.elements.lng.value='';
  check(f,'coordinates');f.querySelector('[data-pin-message]').textContent='Pin removed. Review the address before continuing.';
 }
 function locate(f,btn){
  const out=f.querySelector('[data-pin-message]');
  if(!root.navigator.geolocation){out.textContent='GPS unavailable. Enter your address below.';return}
  const before=addressOf(f),job=new AbortController();
  pending.get(f)?.abort();pending.set(f,job);
  const active=()=>!job.signal.aborted&&f.isConnected;
  const done=()=>{if(pending.get(f)===job){pending.delete(f);btn.disabled=false}};
  const fail=()=>{if(active())out.textContent='Location unavailable. Allow location access or type your address.';done()};
  btn.disabled=true;out.textContent='Finding your location…';
  try{root.navigator.geolocation.getCurrentPosition(async ({coords})=>{
   if(!active()){done();return}
   const {latitude:lat,longitude:lng,accuracy}=coords;
   if(!Number.isFinite(lat)||!Number.isFinite(lng)||accuracy>500){
    out.textContent='GPS accuracy is too low. Try precise location or enter your address.';done();return;
   }
   if(lat<18.85||lat>19.35||lng<72.72||lng>73.08){
    out.textContent='Outside the Mumbai delivery area. Enter the recipient’s address instead.';done();return;
   }
   function attach(){
    f.elements.lat.value=lat.toFixed(6);f.elements.lng.value=lng.toFixed(6);check(f,'coordinates');
   }
   function manual(){
    if(!active())return;
    const current=addressOf(f);
    const empty=!current.pin&&!current.city&&!current.state&&Array.from(current.address).length<5;
    if(empty)attach();
    out.textContent=(empty?'Pin attached. ':'')+'Could not look up the address. Enter the street, city, state and PIN manually.';
   }
   const timeout=setTimeout(()=>{if(active()){manual();cancel(f)}},7500);
   try{
    out.textContent='Looking up the nearest street…';
    const url=new URL('https://photon.komoot.io/reverse');
    url.search=new URLSearchParams({lat:lat.toFixed(4),lon:lng.toFixed(4),lang:'en',radius:'0.2',limit:'5'});
    const response=await root.fetch(url,{signal:job.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'});
    if(!response.ok)throw Error('No result');
    const suggestion=nearby(await response.json());
    if(!active())return;
    if(!suggestion)throw Error('No match');
    const current=addressOf(f);
    const conflict=['pin','city','state'].some(k=>current[k]&&suggestion[k]&&current[k].toLowerCase()!==suggestion[k].toLowerCase());
    if(conflict){
     out.textContent='GPS suggests '+[suggestion.address,suggestion.city,suggestion.state,suggestion.pin].filter(Boolean).join(', ')+'. Your existing details differ. Clear the fields you want to fill and retry.';return;
    }
    const changes=merge(f,suggestion,before);
    attach();
    out.textContent=changes.length?'Pin attached. Check the suggested address and add your flat or house number.':'Pin attached. Check your street, flat number and PIN.';
    if(!changes.includes('address')&&suggestion.address)out.textContent+=' Nearby street or area: '+suggestion.address+'.';
    if(f.elements.pin.value)void estimate(f);
   }catch{manual()}
   finally{clearTimeout(timeout);done()}
  },fail,{enableHighAccuracy:true,timeout:12000,maximumAge:30000})}catch{fail()}
 }
 const api={validate,nearby,merge,locate,clear,estimate};
 if(!root){module.exports=api;return}
 root.GStoreAddress=api;
 function update(e){
  const input=e.target,f=input.form,key=input.name;
  if(!isDelivery(f)||!fields.includes(key))return;
  const coord=key==='lat'||key==='lng';
  if(e.type==='input'){
   if(coord)cancel(f);
   if(key==='pin'&&pinStatus(f))pinStatus(f).textContent='Check delivery for this PIN.';
   if(!coord&&!input.hasAttribute('aria-invalid'))return;
  }
  if(e.type==='invalid'&&coord)input.closest('details').open=true;
  check(f,coord?'coordinates':key);
 }
 for(const name of ['input','focusout','invalid'])document.addEventListener(name,update,true);
})(typeof window!=='undefined'?window:null);
