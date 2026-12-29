const assert=require('node:assert/strict');
const {credit}=require('../server/famapp-credit');
const user='seller@example.invalid';
const now=Date.now();
const headers=['Received: from mail.famapp.in by mx.google.com with ESMTPS',
 'Authentication-Results: mx.google.com; dkim=pass header.i=@famapp.in header.s=s1; spf=pass; dmarc=pass header.from=famapp.in',
 'From: FamApp <no-reply@famapp.in>','To: '+user,'Message-ID: <fixture@famapp.in>',
 'Date: '+new Date().toUTCString(),'Subject: You received ₹49.0 in your FamX account','Content-Type: text/plain; charset=utf-8','',
 'Hey Seller, You have successfully received ₹49.0 from Test Sender Transaction id FMPI01234567890. Your updated balance is ₹99.0. UTR: 123456789012. If this was not done by you, contact support.'].join('\r\n');
const parse=s=>credit(Buffer.from(s),new Date(now),user,now);
(async()=>{
 const result=await parse(headers);
 assert.equal(result?.amount,4900);assert.equal(result.utr,'123456789012');
 assert(!JSON.stringify(result).includes('Sender'));
 for(const [a,b] of [['dkim=pass','dkim=fail'],['dmarc=pass','dmarc=fail'],['@famapp.in header','@example.com header'],['no-reply','spoof'],['UTR:','Ref:'],['Subject: You received','Subject: Your payment of'],['successfully received','successfully paid'],['₹49.0 from','₹48.0 from'],['123456789012','1234567890123'],['Test Sender','UTR: 222222222222'],[user,'else@example.invalid']]){
  assert.equal(await parse(headers.replace(a,b)),null,a);
 }
 assert.equal(await credit(Buffer.from(headers),new Date(now),user,now+86400100),null);
 const worker=require('../api/payment-sync.js');
 const res={status(n){this.n=n;return this},setHeader(){},end(){},json(){}};
 await worker({method:'POST',body:{utr:result.utr}},res);assert.equal(res.n,403);
 // Simulated worker with a real MIME parser and local stubs for all external services.
 const out=[],calls=[];
 process.env.GSTORE_WORKER_KEY='fixture';
 process.env.GMAIL_USER=user;
 process.env.GMAIL_APP_PASSWORD='fixture';
 require('imapflow');
 require.cache[require.resolve('imapflow')].exports={ImapFlow:class{
  on(){} async connect(){} close(){}
  async mailboxOpen(name,opts){assert.equal(name,'INBOX');assert(opts.readOnly)}
  async search(){return [1]}
  async *fetch(){yield {source:Buffer.from(headers),internalDate:new Date(now)}}
 }};
 require('nodemailer').createTransport=()=>({verify:async()=>true,sendMail:async m=>{out.push(m);return {accepted:[m.to.address]}}});
 let job=null;
 global.fetch=async(url,opts)=>{
  const {p_action:a,p_data:d}=JSON.parse(opts.body);
  calls.push(a);
  if(a==='start')return Response.json({mailbox:user,refs:[result.utr],probe:true});
  if(a==='credit'){
   assert.equal(d.amount,4900);assert.equal(d.utr,result.utr);
   job={id:'event',lease:'lease',request_id:'req',event:'confirmed',method:'cod',total:398,shipping:49,order_no:2,email:'buyer@example.invalid',bills:[{bill_no:1,kind:'shipping_receipt',snapshot:{order_no:2,items:[],shipping_paid:49,shipping_utr:d.utr,shipping:49,total:398}}]};
  }
  if(a==='claim'){const next=job;job=null;return Response.json(next)}
  if(a==='sent')assert.equal(d.lease,'lease');
  if(a==='finish')assert.equal(d.state,'ready');
  return Response.json(true);
 };
 await worker({method:'POST',body:{ticket:'c'.repeat(64),email:'other@example.invalid'}},res);
 assert.equal(res.n,200);assert.equal(out.length,1);
 assert.equal(out[0].to.address,'buyer@example.invalid');
 assert.match(out[0].html,/Delivery fee receipt/);assert.match(out[0].html,/₹349/);
 assert.deepEqual(calls,['start','credit','claim','sent','claim','finish']);
 console.log('PASS worker reads a credit and sends the buyer the fee receipt with balance');
 console.log('PASS authenticated incoming credit, sender, payee, freshness, amount, debit, UTR and worker authorization');
})().catch(e=>{console.error(e);process.exitCode=1});
