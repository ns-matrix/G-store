const cfg=require('../cloud-config');
const brand=require('../brand-studio');
const {combineBills}=require('../customer-commerce');
async function directMail(auth,sale,type,smtp,user){
 if(!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(sale)||!['invoice',...brand.types.map(t=>t[0])].includes(type))throw Error('Check the order and message');
 const get=async path=>{
  const r=await fetch(cfg.url+'/rest/v1/'+path,{headers:{apikey:cfg.key,Authorization:auth},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6500)});
  if(!r.ok)throw Error('Unavailable');
  return r.json();
 };
 const [order]=await get('gstore_sales?select=*&id=eq.'+sale);
 if(!order||order.status==='cancelled'||order.status==='awaiting_payment'||order.payment==='refunded'||order.shipping_refunded)throw Error('Order unavailable');
 const draft=brand.draft(order,type==='invoice'?'confirmed':type);
 if(!draft||!validAddress(draft.recipient))throw Error('No valid buyer');
 const attachments=[];
 if(type==='invoice'){
  const doc=combineBills(await get('gstore_bills?select=kind,bill_no,issued_at,snapshot&sale_id=eq.'+sale),order.payment_method);
  if(!doc)throw Error('Issue an invoice first');
  attachments.push({filename:'G-store-'+draft.number+'.pdf',content:await require('./invoice-pdf').invoicePDF({...doc,parcel:order.parcel_code}),contentType:'application/pdf'});
  draft.subject='Your G-store invoice · '+draft.number;
  draft.plain='Your invoice is attached.\n'+draft.plain;
  draft.html=draft.html.replace('Your gift order is recorded','Your invoice is attached');
 }
 const r=await smtp.sendMail({from:{name:'G-store',address:user},to:{address:draft.recipient,name:''},subject:draft.subject,text:draft.plain,html:draft.html,attachments});
 if(!r.accepted.length)throw Error('Declined');
}
function validAddress(v){return /^[^@\s<>,;]+@[^@\s<>,;]+$/.test(v)}
module.exports={directMail};
