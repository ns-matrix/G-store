const form=document.querySelector('#pin');
form.addEventListener('submit',async e=>{
 e.preventDefault();
 const pin=form.elements.postcode,output=form.querySelector('output'),button=form.querySelector('button');
 output.textContent='Checking delivery…';
 pin.readOnly=button.disabled=true;
 try{
  const {url,key}=window.GSTORE_CONFIG;
  const response=await fetch(url+'/rest/v1/rpc/gstore_delivery_check',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({p_pin:pin.value,p_fresh:false}),signal:AbortSignal.timeout(9000)});
  if(!response.ok)throw Error();
  const data=await response.json();
  if(typeof data?.eligible!=='boolean')throw Error();
  const range=data.min_days===data.max_days?data.min_days:data.min_days+'–'+data.max_days;
  output.textContent=data.eligible?'Delivery available for '+pin.value+'. Estimated '+range+' days for standard gifts. Confirm the fee and item eligibility at checkout.':'Delivery is unavailable for '+pin.value+'. Check the PIN or contact support.';
 }catch{output.textContent='We couldn’t check that PIN right now. Try again or contact support.'}
 finally{pin.readOnly=button.disabled=false}
});
form.elements.postcode.oninput=()=>form.querySelector('output').textContent='';
