// Only seller-authorized, database-issued events. Never accept a recipient or message from the browser.
const config=require('../cloud-config.js');
const {combineBills}=require('../customer-commerce.js');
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
 const doc=combineBills(job.bills,job.method);
 const name=doc&&({order_summary:'Invoice',receipt:doc.invoiceNo?'Paid invoice':'Payment receipt',shipping_receipt:'Delivery fee receipt',proforma:'Pro forma invoice'}[doc.kind]);
 const info=doc?'<p style="margin:18px 0;padding:12px 14px;background:#faf5eb;color:#642736;border-left:3px solid #c5a46d;font-size:14px"><b>'+name+'</b> · '+(doc.kind==='proforma'?'PF-':'BILL-')+String(doc.invoiceNo||doc.bill_no||job.order_no).padStart(6,'0')+'<br>Keep the attached PDF for your records.</p>':'';
 const tracking=job.event==='shipped'?'<p>Tracking reference <b>'+escape(job.tracking)+'</b></p>':'';
 return {subject:'G-store · '+title+' · '+id,text:title+' · '+id+'\n'+body+'\n'+(doc?name+' attached.\n':'')+trackingUrl,
  html:'<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><meta charset="utf-8"></head><body style="margin:0;background:#faf6ef;font:16px/1.55 Arial,sans-serif;color:#30272a"><div style="max-width:545px;margin:18px auto;border-top:5px solid #69233a;padding:24px;background:#fff"><div style="border-bottom:1px solid #c5a46d;padding-bottom:16px"><img width="42" height="42" alt="" src="'+origin+'/assets/brand/g-store-mail-v2.png" style="vertical-align:middle"><span style="font:28px Georgia,serif;color:#69233a;vertical-align:middle"> G-store</span></div><p style="color:#75615b;font-size:13px;letter-spacing:1px">ORDER '+id+'</p><h1 style="font:26px Georgia,serif;color:#69233a;margin:12px 0">'+title+'</h1><p>'+body+'</p>'+tracking+info+'<a href="'+trackingUrl+'" style="display:inline-block;background:#69233a;color:#fff;padding:11px 19px;border-radius:8px;text-decoration:underline">View order &amp; track delivery</a><p style="color:#675750;font-size:12px;margin-top:24px">Never share a bank PIN or sign-in OTP. <a style="color:#69233a" href="'+origin+'/account">Email preferences</a></p></div></body></html>'};
}
async function sendJob(smtp,user,job){
   if(!/^[^@\s<>,;]+@[^@\s<>,;]+$/.test(job.email))throw Error('Address unavailable');
   const doc=combineBills(job.bills,job.method);
   const attachments=doc?[{filename:'G-store-'+(doc.kind==='proforma'?'request-':'')+'GT-'+String(job.order_no).padStart(6,'0')+'.pdf',content:await require('../server/invoice-pdf.js').invoicePDF(doc),contentType:'application/pdf'}]:[];
   const result=await smtp.sendMail({attachments,from:{name:'G-store',address:user},to:{address:job.email,name:''},messageId:'<'+job.id+'@g-store-bice.vercel.app>',...template(job)});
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
