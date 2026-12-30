const cfg=require('../cloud-config');
const brand=require('../brand-studio');
const {combineBills}=require('../customer-commerce');
async function directMail(auth,sale,type,smtp,user,request){
 const note=String(request.note||'').trim();
 if(note.length>500||type==='custom'&&!note)throw Error('Check note');
 if(!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(sale)||!['invoice',...brand.types.map(t=>t[0])].includes(type))throw Error('Check the order and message');
 const get=async path=>{
  const r=await fetch(cfg.url+'/rest/v1/'+path,{headers:{apikey:cfg.key,Authorization:auth},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6500)});
  if(!r.ok)throw Error('Unavailable');
  return r.json();
 };
 const [order]=await get('gstore_sales?select=*&id=eq.'+sale);
 if(!order||!['cancel','refund'].includes(type)&&(order.status==='cancelled'||order.status==='awaiting_payment'||order.payment==='refunded'||order.shipping_refunded))throw Error('Order unavailable');
 const draft=brand.draft(order,type==='invoice'?'confirmed':type,note);
 if(!draft||!validAddress(draft.recipient))throw Error('No valid buyer');
 const attachments=[];let snapshot=null;
 if(type==='invoice'){
  const doc=combineBills(await get('gstore_bills?select=kind,bill_no,issued_at,snapshot&sale_id=eq.'+sale),order.payment_method);
  snapshot=[doc,order.parcel_code];
  if(!doc)throw Error('Issue an invoice first');
  attachments.push({filename:'G-store-'+draft.number+'.pdf',content:await require('./invoice-pdf').invoicePDF({...doc,parcel:order.parcel_code}),contentType:'application/pdf'});
  draft.subject='Your G-store invoice · '+draft.number;
  draft.plain='Your invoice is attached.\n'+draft.plain;
  draft.html=draft.html.replace('Your gift order is recorded','Your invoice is attached');
 }
 const test=!!request.test;
 const recipient=test?user:draft.recipient;
 const fingerprint=require('node:crypto').createHash('sha256').update(JSON.stringify([draft.recipient,draft.subject,draft.html,snapshot])).digest('hex');
 if(request.preview)return {recipient:draft.recipient,subject:draft.subject,html:draft.html,fingerprint,pdf:attachments.length?Buffer.from(attachments[0].content).toString('base64'):null,filename:attachments[0]?.filename};
 if(request.fingerprint!==fingerprint||!request.id)throw Error('Preview again');
 const log=async(p_action,values)=>{
  const r=await fetch(cfg.url+'/rest/v1/rpc/gstore_studio',{method:'POST',headers:{apikey:cfg.key,Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify({p_action,p_data:{id:request.id,...values}}),signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw Error('Log unavailable');
 };
 const subject=(test?'[TEST] ':'')+draft.subject;
 await log('reserve',{sale,recipient,kind:test?'test':type,subject,body:draft.html});
 let result='unconfirmed';
 try{
  const r=await smtp.sendMail({from:{name:'G-store',address:user},to:{address:recipient,name:''},subject,text:draft.plain,html:draft.html,attachments});
  if(!r.accepted.length)throw Error('Declined');
  result='accepted';
 }finally{await log('finish',{result})}
 return {configured:true,sent:1};
}
function validAddress(v){return /^[^@\s<>,;]+@[^@\s<>,;]+$/.test(v)}
module.exports={directMail};

