const config=require('../cloud-config.js');
const {dispatchPDF}=require('../server/dispatch-print');
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST')return res.status(405).end();
 const authorization=req.headers.authorization||'';
 if(!/^Bearer [A-Za-z0-9._-]+$/.test(authorization))return res.status(401).end();
 const {day,scope,kind,sale,method='all'}=req.body||{};
 const fail=(error,status=400)=>res.status(status).json({error});
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!['monthly','issued','ordered','ready','single'].includes(scope)||!['register','invoices','a4','label'].includes(kind)||!['all','cod','prepaid'].includes(method)||(scope==='single'&&!/^[a-f0-9-]{36}$/i.test(sale)))return fail('Check the print options.');
 try{
  const r=await fetch(config.url+'/rest/v1/rpc/gstore_dispatch_day',{method:'POST',headers:{apikey:config.key,Authorization:authorization,'Content-Type':'application/json'},body:JSON.stringify({p_day:day,p_scope:scope,p_sale:sale||null}),signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!r.ok)return fail('Sign in as the seller and check the date.',403);
  const rows=await r.json();
  const data=await dispatchPDF(rows,{scope,day,kind,method});
  if(!data)return fail('No eligible orders or issued bills for this selection.',404);
  if(data.length>4400000)return fail('This PDF is too large. Split by payment method or print individual orders.',413);
  res.setHeader('Content-Type','application/pdf');
  res.setHeader('Content-Disposition','attachment; filename="G-store-'+kind+'-'+day+'.pdf"');
  res.status(200).end(data);
 }catch(e){return fail(['missing_destination','long_address'].includes(e.message)?'Check the recipient and address length before printing labels.':'Could not prepare the print file. Try again.',422)}
};
