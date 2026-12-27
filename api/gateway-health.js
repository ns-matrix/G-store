// Fixed-purpose, read-only health check. Never forward credentials, order data or payments.
const endpoint='https://opal-portfolio-urologist.ngrok-free.dev/health';
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','public, s-maxage=20, stale-while-revalidate=10');
 if(req.method!=='GET')return res.status(405).json({reachable:false});
 try{
  const r=await fetch(endpoint,{headers:{'ngrok-skip-browser-warning':'true',Accept:'application/json'},signal:AbortSignal.timeout(3500),redirect:'error'});
  const data=r.ok?await r.json():null;
  return res.status(200).json({reachable:data?.ok===true&&data?.service==='famapp-gateway',paymentVerification:false});
 }catch{return res.status(200).json({reachable:false,paymentVerification:false})}
};
