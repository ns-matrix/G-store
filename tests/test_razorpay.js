// Isolated Edge Function checks. No network requests or credentials.
const assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const {stripTypeScriptTypes}=require('node:module');
const source=require('node:fs').readFileSync(require.resolve('../supabase/functions/order-gateway/index.ts'),'utf8');
const env={SUPABASE_URL:'https://fixture.invalid',RAZORPAY_KEY_ID:'rzp_live_fixture',RAZORPAY_KEY_SECRET:'mock',RAZORPAY_WEBHOOK_SECRET:'fixture-only'};
let handler,admin=false,enabled=true,binding=null,received=0,amount=4900;
const service=async(url,opts)=>{
 const p=opts.body?JSON.parse(opts.body):{};
 if(url.endsWith('/user'))return Response.json({id:'mock',email_confirmed_at:'yes'});
 if(url.endsWith('/gstore_is_admin'))return Response.json(admin);
 if(url.endsWith('/gstore_rzp')){
  if(p.p_action==='capture'){received++;return Response.json({received:true})}
  if(p.p_action==='bind')binding=p.p_order;
  return Response.json({order:binding,amount:4900,enabled});
 }
 if(url.endsWith('/v1/orders'))return Response.json({amount:p.amount,id:'order_ABC',currency:'INR'});
 if(url.endsWith('/v1/payments/pay_123'))return Response.json({id:'pay_123',order_id:'order_ABC',amount,currency:'INR',status:'captured',captured:true});
 throw Error('Unexpected request');
};
const js=stripTypeScriptTypes(source).replace(/^import .*$/gm,'');
new Function('Deno','fetch','createHmac','timingSafeEqual',js)({env:{get:k=>env[k]},serve:f=>handler=f},service,createHmac,require('node:crypto').timingSafeEqual);
const call=(body,headers={authorization:'Bearer mock'})=>handler(new Request('https://fixture.invalid/',{method:'POST',headers,body:JSON.stringify(body)}));
const sign=(body,key)=>createHmac('sha256',key).update(body).digest('hex');
(async()=>{
 const sale='00000000-0000-0000-0000-000000000001';
 assert.equal((await call({action:'start',sale},{})).status,401);
 assert.equal((await call({action:'enable'})).status,403);
 enabled=false;assert.equal((await (await call({action:'start',sale})).json()).fallback,true);
 enabled=true;const response=await (await call({action:'start',sale,amount:1})).json();
 assert.equal(response.amount,4900);
 const payment={action:'verify',sale,razorpay_payment_id:'pay_123',razorpay_order_id:binding,razorpay_signature:sign(binding+'|pay_123','mock')};
 assert.equal((await call({...payment,razorpay_signature:'wrong'})).status,403);
 amount=1;assert.equal((await call(payment)).status,409);assert.equal(received,0);
 amount=4900;assert.equal((await call(payment)).status,200);
 const event={event:'payment.captured',payload:{payment:{entity:{id:'pay_123',order_id:binding}}}};
 assert.equal((await call(event,{'x-razorpay-signature':'wrong'})).status,401);
 assert.equal((await call(event,{'x-razorpay-signature':sign(JSON.stringify(event),'fixture-only')})).status,200);
 assert.equal(received,2);
 console.log('PASS authenticated checkout, toggle permissions, QR fallback, amount, signature and webhook checks');
})().catch(e=>{console.error(e);process.exitCode=1});
