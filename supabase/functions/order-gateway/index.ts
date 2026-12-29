// Browser requests require a current Supabase user. Only Razorpay-signed webhooks may skip that check.
import {createHmac,timingSafeEqual} from 'node:crypto'
import {Buffer} from 'node:buffer'
const env=(key:string)=>Deno.env.get(key)||''
const base=env('SUPABASE_URL'),server=env('SUPABASE_SERVICE_ROLE_KEY')
const key=env('RAZORPAY_KEY_ID'),secret=env('RAZORPAY_KEY_SECRET'),hook=env('RAZORPAY_WEBHOOK_SECRET')
const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'https://g-store-bice.vercel.app','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'OPTIONS, POST'}
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers})
function signed(input:Uint8Array|string,signature:string,password:string){
 if(!password||!/^[a-f0-9]{64}$/i.test(signature))return false
 return timingSafeEqual(createHmac('sha256',password).update(input).digest(),Buffer.from(signature,'hex'))
}
async function request(url:string,init:RequestInit){
 const r=await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(8000)})
 if(!r.ok)throw Error('Unavailable')
 return r.json()
}
const rpc=(args:Record<string,unknown>)=>request(base+'/rest/v1/rpc/gstore_rzp',{method:'POST',headers:{apikey:server,Authorization:'Bearer '+server,'Content-Type':'application/json'},body:JSON.stringify(args)})
const razor=(path:string,data?:unknown)=>request('https://api.razorpay.com/v1/'+path,{method:data?'POST':'GET',headers:{Authorization:'Basic '+btoa(key+':'+secret),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined})
async function capture(id:string,order:string,amount?:number){
 if(!/^pay_[A-Za-z0-9]+$/.test(id)||!/^order_[A-Za-z0-9]+$/.test(order))throw Error('Invalid reference')
 const p=await razor('payments/'+id)
 if(p.id!==id||p.order_id!==order||p.currency!=='INR'||p.status!=='captured'||p.captured!==true||p.amount_refunded||!Number.isSafeInteger(p.amount)||(amount!==undefined&&p.amount!==amount))throw Error('Awaiting capture')
 return rpc({p_action:'capture',p_order:order,p_payment:id,p_amount:p.amount})
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return reply({})
 if(req.method!=='POST')return reply({},405)
 try{
  const signature=req.headers.get('x-razorpay-signature')
  const configured=Boolean(key.startsWith('rzp_live_')&&secret&&hook)
  if(signature){
   const raw=new Uint8Array(await req.arrayBuffer())
   if(!configured||!signed(raw,signature,hook))return reply({},401)
   const event=JSON.parse(new TextDecoder().decode(raw))
   if(event.event!=='payment.captured')return reply({ignored:true})
   const p=event.payload.payment.entity
   return reply(await capture(p.id,p.order_id))
  }
  const authorization=req.headers.get('authorization')||''
  if(!authorization.startsWith('Bearer '))return reply({},401)
  const u=await request(base+'/auth/v1/user',{headers:{apikey:env('SUPABASE_ANON_KEY'),Authorization:authorization}})
  if(!u.id||!u.email_confirmed_at)return reply({},403)
  const body=await req.json()
  if(['enable','disable'].includes(body.action)){
   const admin=await request(base+'/rest/v1/rpc/gstore_is_admin',{method:'POST',headers:{apikey:env('SUPABASE_ANON_KEY'),Authorization:authorization,'Content-Type':'application/json'},body:'{}'})
   if(admin!==true)return reply({},403)
   if(body.action==='enable'){
    if(!configured)return reply({error:'Set the three live Razorpay secrets and configure the payment.captured webhook first.'},409)
    await razor('orders?count=1')
   }
   return reply(await rpc({p_action:body.action,p_actor:u.id}))
  }
  if(!['start','verify','sync'].includes(body.action)||!/^[a-f0-9-]{36}$/i.test(body.sale))return reply({},400)
  const args={p_actor:u.id,p_sale:body.sale}
  let x=await rpc({...args,p_action:'read'})
  if(!x.order&&!x.enabled)return reply({fallback:true})
  if(!configured)return reply({error:'Payment gateway unavailable. Check My orders.'},409)
  if(body.action==='verify'){
   const id=body.razorpay_payment_id
   if(!x.order||x.order!==body.razorpay_order_id||!signed(x.order+'|'+id,body.razorpay_signature||'',secret))return reply({},403)
   return reply(await capture(id,x.order,x.amount))
  }
  if(!x.order){
   if(body.action!=='start')return reply({},409)
   const order=await razor('orders',{amount:x.amount,currency:'INR',receipt:'gs_'+body.sale,payment_capture:1})
   if(order.amount!==x.amount||order.currency!=='INR')throw Error('Amount changed')
   x=await rpc({...args,p_action:'bind',p_order:order.id,p_amount:order.amount})
  }else{
   const attempts=await razor('orders/'+x.order+'/payments')
   const paid=attempts.items.find((p:{status:string})=>p.status==='captured')
   if(paid)return reply(await capture(paid.id,x.order,x.amount))
   if(body.action==='sync'||attempts.items.some((p:{status:string})=>p.status==='authorized'))return reply({pending:true})
  }
  if(!x.enabled)return reply({error:'Razorpay paused for this existing session. Contact the seller before paying again.'},409)
  return reply({key,order:x.order,amount:x.amount})
 }catch{return reply({error:'Could not confirm payment. If debited, do not pay again. Check My orders or contact the seller.'},409)}
})
