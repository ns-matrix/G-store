// Only seller-authorized, database-issued events. Never accept a recipient or message from the browser.
const config=require('../cloud-config.js');
const {brandedHTML}=require('../brand-studio.js');
const {parcelId,parcelLink,combineBills}=require('../customer-commerce.js');
const money=n=>'₹'+Number(n).toLocaleString('en-IN');
const origin='https://g-store-bice.vercel.app';
function template(job){
 const trackingUrl=origin+'/track'+(job.request_id?'?order='+encodeURIComponent(job.request_id):'');
 const id='GT-'+String(job.order_no).padStart(6,'0'),cod=job.method==='cod';
 const messages={
  parcel_update:[({confirmed:'Order confirmed',packing:'Packing your gift',packed:'Your gift is packed',out_for_delivery:'Out for delivery',delayed:'Delivery delayed',attempted:'Delivery attempted',in_transit:'Your gift is in transit'})[job.stage]||'Delivery update','Your seller has updated the delivery details. Follow the tracking link for the latest status.'],
  payment_due:['Payment request','Your delivery is approved. Review the unpaid pro forma invoice and pay '+money(cod?job.shipping:job.total)+' from My orders.'+(cod?' The remaining '+money(job.total-job.shipping)+' is due at delivery.':'')+' If you already paid, submit your reference or check the payment status.'],
  confirmed:[cod?'Delivery fee received · order confirmed':'Payment received · order confirmed',cod?'Your delivery fee of '+money(job.shipping)+' is verified. Pay '+money(job.total-job.shipping)+' when your order arrives.':'Your payment of '+money(job.total)+' is verified. Your order is confirmed.'],
  shipped:['Your gift has shipped',job.status==='shipped'?'Open My orders for your private delivery code. Share it only when you receive your parcel.':'Your parcel was dispatched. Check My orders for the latest status.'],
  collected:['Cash payment received','We recorded '+money(job.total-job.shipping)+' at delivery. Your delivery fee was already paid.'],
  delivered:['Order delivered','Thank you for choosing G-store. You can review your gifts and print your documents in My orders.']
 };
 const [title,body]=messages[job.event];
 const doc=combineBills(job.bills,job.method);
 const name=doc&&({order_summary:'Invoice',receipt:doc.invoiceNo?'Paid invoice':'Payment receipt',shipping_receipt:'Delivery fee receipt',proforma:'Pro forma invoice'}[doc.kind]);
 const rows=[['Order',id]],links=[];
 if(doc)rows.push([name+' attached',(doc.kind==='proforma'?'PF-':'BILL-')+String(doc.invoiceNo||doc.bill_no||job.order_no).padStart(6,'0')]);
 if(job.event==='shipped'&&job.tracking)rows.push(['Courier reference',job.tracking]);
 if(job.parcel_code&&job.event!=='payment_due'){
  rows.push(['Tracking ID',parcelId(job.parcel_code)]);
  links.push(['Track without signing in',parcelLink(job.parcel_code)]);
 }
 if(job.eta)rows.push(['Expected arrival',new Date(job.eta+'T00:00:00+05:30').toLocaleDateString('en-IN',{dateStyle:'medium',timeZone:'Asia/Kolkata'})]);
 if(job.note)rows.push(['Seller update',job.note]);
 links.push([job.event==='payment_due'?'Review & pay':'My orders & invoices',trackingUrl]);
 const subject='G-store · '+title+' · '+id;
 const text=[title,body,...rows.map(r=>r.join(': ')),...links.map(r=>r.join(' ')),'With love, G-store'].join('\n');
 return {subject,text,html:brandedHTML({subject,heading:title,copy:body,first:String(job.buyer||'there').trim().split(/\s+/)[0],rows,links})};
}
async function sendJob(smtp,user,job){
   if(!/^[^@\s<>,;]+@[^@\s<>,;]+$/.test(job.email))throw Error('Address unavailable');
   const doc=combineBills(job.bills,job.method);
   const attachments=doc?[{filename:'G-store-'+(doc.kind==='proforma'?'request-':'')+'GT-'+String(job.order_no).padStart(6,'0')+'.pdf',content:await require('../server/invoice-pdf.js').invoicePDF({...doc,parcel:job.parcel_code}),contentType:'application/pdf'}]:[];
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
 try{if(!sale||req.body?.direct)await rpc({p_action:'status'})}catch{return res.status(403).end()}
 const user=process.env.GMAIL_USER,pass=process.env.GMAIL_APP_PASSWORD?.replace(/\s/g,'');
 if(!req.body?.preview&&(!user||!pass))return res.status(200).json({configured:false,sent:0});
 let sent=0;
 try{
  const smtp=require('nodemailer').createTransport({host:'smtp.gmail.com',port:465,secure:true,auth:{user,pass},connectionTimeout:7000,greetingTimeout:7000,socketTimeout:12000,disableFileAccess:true,disableUrlAccess:true});
  if(req.body?.direct){
   return res.status(200).json(await require('../server/direct-mail').directMail(authorization,sale,req.body.direct,smtp,user,req.body));
  }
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

