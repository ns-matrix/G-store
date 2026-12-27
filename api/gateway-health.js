// Fixed-purpose, read-only health check. Never forward credentials, order data or payments.
const allowedOrigin='https://opal-portfolio-urologist.ngrok-free.dev';
const endpoint=new URL('/health',allowedOrigin);
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store, max-age=0');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='GET')return res.status(405).json({reachable:false});
 try{
  const r=await fetch(endpoint.href,{headers:{'ngrok-skip-browser-warning':'true',Accept:'application/json'},signal:AbortSignal.timeout(3500),redirect:'error'});
  const data=r.ok?await r.json():null;
  const reachable=data?.ok===true&&data?.service==='famapp-gateway';
  return res.status(200).json({state:reachable?'unverified':'unavailable',reachable,paymentVerification:false});
 }catch{return res.status(200).json({state:'unavailable',reachable:false,paymentVerification:false})}
};
