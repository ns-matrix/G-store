// Resolve sale and document from the authenticated buyer's own tracking feed.
const config=require('../cloud-config.js');
const {orderDocuments}=require('../customer-commerce.js');
const {invoicePDF}=require('../server/invoice-pdf.js');
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(x);
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method==='GET'&&req.query?.sample==='1'){
  const snapshot={order_no:0,seller:{name:'G-store',address:'Mumbai, Maharashtra'},customer:{name:'Sample buyer',address:'Example address, Mumbai'},items:[{name:'Gift Card',qty:1,unit_price:1}],subtotal:1,shipping:25,total:26,payment_method:'upi_manual',payment:'paid',payment_reference:'EXAMPLE ONLY'};
  const data=await invoicePDF({kind:'receipt',sample:true,snapshot,invoiceNo:1,receiptNo:2,issued_at:'2026-12-29T00:00:00Z'});
  res.setHeader('Cache-Control','public, max-age=300, s-maxage=3600');
  res.setHeader('Content-Type','application/pdf');
  res.setHeader('Content-Disposition','inline; filename="G-store-sample.pdf"');
  return res.status(200).end(data);
 }
 if(req.method!=='POST')return res.status(405).end();
 const authorization=req.headers.authorization||'';
 if(!/^Bearer [A-Za-z0-9._-]+$/.test(authorization))return res.status(401).end();
 const {sale,bill}=req.body||{};
 if(!uuid(sale)||!uuid(bill))return res.status(400).end();
 try{
  const r=await fetch(config.url+'/rest/v1/rpc/gstore_my_tracking',{method:'POST',headers:{apikey:config.key,Authorization:authorization,'Content-Type':'application/json'},body:JSON.stringify({p_reference:sale}),signal:AbortSignal.timeout(8000),redirect:'error'});
  if(!r.ok)return res.status(r.status===401?401:403).end();
  const order=(await r.json()).orders.find(o=>o.id===sale);
  const doc=order&&orderDocuments(order).find(b=>b.id===bill);
  if(!doc)return res.status(404).end();
  const data=await invoicePDF({...doc,parcel:order.parcel_code});
  res.setHeader('Content-Type','application/pdf');
  res.setHeader('Content-Disposition','attachment; filename="G-store-GT-'+Number(order.order_no)+'.pdf"');
  return res.status(200).end(data);
 }catch{return res.status(503).end()}
};
