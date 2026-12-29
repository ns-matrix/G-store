// GET only displays a confirmation. Email security scanners must not opt customers out.
const config=require('../cloud-config');
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('X-Robots-Tag','noindex');
 res.setHeader('Content-Type','text/html; charset=utf-8');
 const token=req.query?.token;
 const page=(code,content)=>res.status(code).end('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>G-store · Email preferences</title><body style="margin:10vh auto;padding:20px;max-width:440px;font:17px/1.6 system-ui;color:#502136;background:#faf6ef"><h1 style="font:36px Georgia">G-store</h1>'+content+'<p>Order and payment emails will continue.</p></body></html>');
 if(typeof token!=='string'||!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(token))return page(400,'Invalid unsubscribe link.');
 if(req.method==='GET')return page(200,'<form method="post"><p>Stop receiving G-store news and offers?</p><button style="border:0;background:#782e42;color:white;font:inherit;border-radius:10px;padding:12px 20px">Unsubscribe</button></form>');
 if(req.method!=='POST')return res.status(405).end();
 try{
  const result=await fetch(config.url+'/rest/v1/rpc/gstore_news_stop',{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify({p_token:token}),signal:AbortSignal.timeout(6000),redirect:'error'});
  if(result.ok)return await result.json()===true?page(200,'You have unsubscribed from news and offers.'):page(404,'Check your unsubscribe link.');
 }catch{}
 return page(503,'Could not save your preference. Please try again.');
};
