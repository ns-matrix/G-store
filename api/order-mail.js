// Only seller-authorized, database-issued events. Never accept a recipient or message from the browser.
const config=require('../cloud-config.js');
const {billHTML}=require('../customer-commerce.js');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'₹'+Number(n).toLocaleString('en-IN');
const origin='https://g-store-bice.vercel.app';
function template(job){
 const trackingUrl=origin+'/track'+(job.request_id?'?order='+encodeURIComponent(job.request_id):'');
 const id='GT-'+String(job.order_no).padStart(6,'0'),cod=job.method==='cod';
 const messages={
  payment_due:['Payment request','Your delivery is approved. Review the unpaid pro forma invoice and pay '+money(cod?job.shipping:job.total)+' from My orders.'+(cod?' The remaining '+money(job.total-job.shipping)+' is due at delivery.':'')+' If you already paid, submit your reference or check the payment status.'],
  confirmed:[cod?'Delivery fee received · order confirmed':'Payment received · order confirmed',cod?'Your delivery fee of '+money(job.shipping)+' is verified. Pay '+money(job.total-job.shipping)+' when your order arrives.':'Your payment of '+money(job.total)+' is verified. Your order is confirmed.'],
  shipped:['Your gift has shipped',job.status==='shipped'?'Open My orders for your private delivery code. Share it only when you receive your parcel.':'Your parcel was dispatched. Check My orders for the latest status.'],
  collected:['Cash payment received','We recorded '+money(job.total-job.shipping)+' at delivery. Your delivery fee was already paid.'],
  delivered:['Order delivered','Thank you for choosing G-store. You can review your gifts and print your documents in My orders.']
 };
 const [title,body]=messages[job.event];
 const docs=job.bills.map(b=>billHTML(b).replace('src="/assets/','src="'+origin+'/assets/')).join('');
 const tracking=job.event==='shipped'?'<p>Tracking reference <b>'+escape(job.tracking)+'</b></p>':'';
 return {subject:'G-store · '+title+' · '+id,text:title+' · '+id+'\n'+body+'\n'+trackingUrl,
  html:'<!doctype html><html><head><meta charset="utf-8"><style>.g-document{border-top:1px solid #c5a46d;margin-top:24px;padding-top:18px;font-size:14px}.g-document h2,.doc-brand{color:#782e42}.doc-brand img{vertical-align:middle;margin-right:12px}.doc-address div,.doc-meta span{margin:10px 0;display:block}.doc-address small,footer small,td small{display:block;color:#675550}table{border-collapse:collapse;width:100%;margin:18px 0}th,td{text-align:left;padding:6px;border-bottom:1px solid #e9dcd2}.doc-totals strong{margin-left:16px}.doc-total{color:#782e42;font-weight:bold}footer{margin-top:18px}</style></head><body style="margin:0;background:#faf5eb;font:16px/1.5 Arial,sans-serif;color:#292321"><div style="max-width:600px;margin:auto;padding:24px;background:white"><div style="background:#782e42;color:#fff6eb;padding:18px;font:28px Georgia,serif">G-store</div><p>'+id+'</p><h1 style="font:30px Georgia,serif;color:#782e42">'+title+'</h1><p>'+body+'</p>'+tracking+'<a href="'+trackingUrl+'" style="display:inline-block;background:#782e42;color:white;border-radius:8px;padding:12px 20px;text-decoration:none">View order &amp; print documents</a>'+docs+'<p style="font-size:12px;color:#68534f">Service update for your G-store purchase. Never share a bank PIN or sign-in OTP. <a href="'+origin+'/account">Email preferences</a></p></div></body></html>'};
}
async function sendJob(smtp,user,job){
   if(!/^[^@\s<>,;]+@[^@\s<>,;]+$/.test(job.email))throw Error('Address unavailable');
   const result=await smtp.sendMail({from:{name:'G-store',address:user},to:{address:job.email,name:''},messageId:'<'+job.id+'@g-store-bice.vercel.app>',...template(job)});
   if(!result.accepted.length)throw Error('Mail declined');
}
module.exports=async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='POST')return res.status(405).end();
 const authorization=req.headers.authorization||'';
 if(!/^Bearer [A-Za-z0-9._-]+$/.test(authorization))return res.status(401).end();
 const rpc=async data=>{
  const r=await fetch(config.url+'/rest/v1/rpc/gstore_order_mail',{method:'POST',headers:{apikey:config.key,Authorization:authorization,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(6000),redirect:'error'});
  if(!r.ok)throw Error('Unauthorized');
  return r.json();
 };
 const sale=req.body?.sale;
 if(sale&&!/^[a-f0-9-]{36}$/i.test(sale))return res.status(400).end();
 try{if(!sale)await rpc({p_action:'status'})}catch{return res.status(403).end()}
 const user=process.env.GMAIL_USER,pass=process.env.GMAIL_APP_PASSWORD?.replace(/\s/g,'');
 if(!user||!pass)return res.status(200).json({configured:false,sent:0});
 let sent=0;
 try{
  const smtp=require('nodemailer').createTransport({host:'smtp.gmail.com',port:465,secure:true,auth:{user,pass},connectionTimeout:7000,greetingTimeout:7000,socketTimeout:12000,disableFileAccess:true,disableUrlAccess:true});
  for(let i=0;i<(sale?1:4);i++){
   const job=await rpc(sale?{p_action:'notice',p_id:sale}:{p_action:'claim'});
   if(!job)break;
   await sendJob(smtp,user,job);
   await rpc({p_action:sale?'notice_sent':'sent',p_id:job.id,p_lease:job.lease});sent++;
  }
  return res.status(200).json({configured:true,sent});
 }catch{return res.status(503).json({sent,retry:true})}
};
module.exports.template=template;
module.exports.sendJob=sendJob;
