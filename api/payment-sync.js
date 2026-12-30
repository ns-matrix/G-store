// Scheduled server job. No client-supplied credits, mail recipients or payment amounts.
const config=require('../cloud-config.js');
const {readCredits}=require('../server/famapp-credit.js');
const {sendJob}=require('./order-mail.js');
module.exports=async (req,res)=>{
 res.setHeader('Cache-Control','private, no-store');
 const ticket=req.body?.ticket;
 if(req.method!=='POST'||typeof ticket!=='string'||!/^[a-f0-9]{64}$/.test(ticket))return res.status(403).end();
 const secret=process.env.GSTORE_WORKER_KEY;
 if(!secret)return res.status(503).end();
 const rpc=async(action,data={},flow=false)=>{
  const r=await fetch(config.url+'/rest/v1/rpc/'+(flow?'gstore_flow_worker':'gstore_payment_worker'),{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},signal:AbortSignal.timeout(6000),redirect:'error',
   body:JSON.stringify({p_key:secret,p_ticket:ticket,p_action:action,p_data:data})});
  if(!r.ok)throw Error('Unavailable');
  return r.json();
 };
 let queue;
 try{queue=await rpc('start')}catch{return res.status(403).end()}
 const user=process.env.GMAIL_USER?.toLowerCase().trim(),pass=process.env.GMAIL_APP_PASSWORD?.replace(/\s/g,'');
 const done=async state=>{
  await rpc('finish',{state}).catch(()=>{});
  return res.status(state==='ready'?200:503).json({state});
 };
 if(!user||user!==queue.mailbox||!pass)return done('configuration_required');
 let state='ready';
 const started=Date.now();
 if(queue.refs.length||queue.probe){
  try{
   const credits=await readCredits(user,pass,queue.refs);
   for(const c of credits){
    if(credits.filter(other=>other.utr===c.utr).length===1)await rpc('credit',c);
   }
  }catch{state='verification_unavailable'}
 }
 try{
  const smtp=require('nodemailer').createTransport({host:'smtp.gmail.com',port:465,secure:true,auth:{user,pass},connectionTimeout:7000,greetingTimeout:5000,socketTimeout:10000,disableFileAccess:true,disableUrlAccess:true});
  if(queue.probe)await smtp.verify();
  for(let n=0;n<4&&Date.now()-started<35000;n++){
   const job=await rpc('claim');
   if(!job)break;
   await sendJob(smtp,user,job);
   await rpc('sent',{id:job.id,lease:job.lease});
  }
  if(Date.now()-started<24000){
   const job=await rpc('claim',{},true).catch(()=>null);
   if(job){
    const d=require('../brand-studio').draft(job.order,job.kind);
    let ok=false;
    try{
     if(d&&/^[^@\s<>,;]+@[^@\s<>,;]+$/.test(d.recipient)){
      const receipt=await smtp.sendMail({from:{name:'G-store',address:user},to:{address:d.recipient,name:''},subject:d.subject,text:d.plain,html:d.html});
      ok=!!receipt.accepted.length;
     }
    }finally{await rpc('finish',{id:job.id,ok,subject:d?.subject,body:d?.html},true)}
   }
  }
  // Always service payment receipts first. Bulk delivery errors stay separate.
  if(queue.campaigns){
   for(let i=0;i<4&&Date.now()-started<30000;i++){
    const job=await rpc('campaign_claim').catch(()=>null);
    if(!job)break;
    let ok=false;
    try{await require('../server/campaign-mail').sendCampaign(smtp,user,job);ok=true}catch{}
    await rpc(ok?'campaign_sent':'campaign_failed',{id:job.id,lease:job.lease}).catch(()=>{});
    if(!ok)break;
   }
  }
 }catch{state=state==='ready'?'mail_unavailable':'connection_failed'}
 return done(state);
};

