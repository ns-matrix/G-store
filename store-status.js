/* Public storefront health and merchant launch readiness. No private data or
   fabricated provider health: online payment has not been integrated. */
(function(root){
  'use strict';
  const gateway=Object.freeze({state:'not_configured',label:'Not configured',detail:'FamApp is reachable only as a health probe. Payment verification is not connected; do not mark a payment paid from this status.'});
  const length=s=>Array.from(s).length;
  const clean=v=>String(v??'').trim();
  function validateSettings(values={},customerAuthReady=false){
    const data={public_support:clean(values.public_support),delivery_terms:clean(values.delivery_terms),requests_open:values.requests_open===true};
    const supportLength=length(data.public_support),termsLength=length(data.delivery_terms);
    const conditions={registration:customerAuthReady===true,support:supportLength>=6&&supportLength<=200,terms:termsLength>=21&&termsLength<=2000};
    const errors={};
    if(supportLength>200)errors.public_support='Support contact must contain no more than 200 characters.';
    if(termsLength>2000)errors.delivery_terms='Delivery terms must contain no more than 2,000 characters.';
    if(data.requests_open){
      if(!conditions.registration)errors.requests_open='Customer registration must be ready before opening order requests.';
      if(!conditions.support&&!errors.public_support)errors.public_support='Enter a real public support contact (at least 6 characters).';
      if(!conditions.terms&&!errors.delivery_terms)errors.delivery_terms='Enter your actual delivery and request terms (at least 21 characters).';
    }
    return {data,errors,conditions,supportLength,termsLength,valid:Object.keys(errors).length===0,ready:Object.values(conditions).every(Boolean)};
  }
  function publicStatus({ready=false,unavailable=false,offline=false,settings={}}={}){
    const state=offline||unavailable?'unavailable':ready?'connected':'checking';
    return {state,code:state==='connected'?'01':state==='unavailable'?'02':'00',
      connection:state==='connected'?'Catalogue loaded successfully':state==='unavailable'?'Store connection unavailable':'Checking store connection',
      orders:state==='connected'?(settings.requests_open===true?(settings.delivery_configured===false?'Awaiting delivery setup':'Open · request only'):'Paused'):'Not verified',
      payment:gateway.label};
  }
  function paymentState(data){return data?.reachable===true&&data?.paymentVerification===true?'connected':data?.reachable===true?'unverified':'unavailable'}
  const status={gateway,validateSettings,publicStatus,paymentState};
  if(typeof module==='object'&&module.exports)module.exports=status;
  if(!root)return;
  root.GStoreStatus=status;
  let gatewayHealth=null, emailHealth=null, lastProbe=0;
  async function probe(){
    if(Date.now()-lastProbe<60000)return;
    lastProbe=Date.now();
    const check=async url=>{try{const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000)});return r.ok?await r.json():null}catch{return null}};
    [gatewayHealth,emailHealth]=await Promise.all([check('/api/gateway-health'),check('/api/email-health')]);
    update();
  }
  function update(){
    const widget=document.getElementById('store-connection');
    if(!widget)return;
    const online=root.navigator?.onLine!==false;
    const gatewayLabel=gatewayHealth?.reachable?'Reachable':'Unavailable or not verified';
    const emailLabel=emailHealth?.configured?'Configured (delivery not verified)':emailHealth?.configured===false?'Not configured':'Not verified';
    const paymentLabel=gatewayHealth?.paymentVerification===true?'Verified':'Not verified';
    const label='FamApp: '+gatewayLabel+' | Email: '+emailLabel+' | Payment verification: '+paymentLabel;
    widget.dataset.state=!online?'unavailable':gatewayHealth?.paymentVerification===true&&emailHealth?.verified===true?'connected':gatewayHealth?.reachable||emailHealth?.configured?'unverified':'unavailable';
    widget.setAttribute('aria-label',label);widget.title=label;
    const code=document.getElementById('store-status-code');if(code)code.textContent=label;
  }
  function updatePayment(){update();probe();}
  function updateChecklist(form){
    if(!form?.elements)return;
    const v=validateSettings({public_support:form.elements.public_support.value,delivery_terms:form.elements.delivery_terms.value,requests_open:form.elements.requests_open.checked},root.CloudStore?.settings?.customer_auth_ready);
    for(const [key,passed] of Object.entries(v.conditions)){
      const item=form.querySelector('[data-launch-condition="'+key+'"]');
      if(item){item.dataset.ready=String(passed);item.querySelector('.seller-condition-state').textContent=passed?'✓ Ready':'○ Needed';}
    }
    const counts=form.querySelector('[data-launch-counts]');
    if(counts)counts.textContent='Support: '+v.supportLength+'/6 minimum · Delivery terms: '+v.termsLength+'/21 minimum';
    const help=form.querySelector('[data-launch-guidance]');
    if(help)help.textContent=v.ready?'Ready to accept customer order requests.':v.data.requests_open?'Complete all requirements before opening order requests.':'You can save these settings as a draft while order requests are paused.';
  }
  document.addEventListener('heartcraft:render',()=>{updatePayment();updateChecklist(document.getElementById('cloud-settings'));});
  document.addEventListener('DOMContentLoaded',()=>{updatePayment();root.setInterval(updatePayment,60000)});
  for(const type of ['input','change'])document.addEventListener(type,e=>{const f=e.target.closest?.('#cloud-settings');if(f)updateChecklist(f);});
  root.addEventListener('online',updatePayment);
  root.addEventListener('offline',updatePayment);
})(typeof window!=='undefined'?window:null);
