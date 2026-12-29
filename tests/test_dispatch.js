const assert=require('node:assert/strict');
const {PDFDocument}=require('pdf-lib');
const {dispatchPDF,canShip,due,destination}=require('../server/dispatch-print');
const {template}=require('../api/order-mail');
const {parcelLink}=require('../customer-commerce');
const endpoint=require('../api/dispatch');
const fs=require('node:fs');

for(const [fn,spec] of Object.entries(require('../vercel.json').functions)){
 assert.ok(!spec.includeFiles||spec.includeFiles.length<=256,fn+' exceeds the Vercel includeFiles limit');
 assert.ok(fs.existsSync(fn),fn);
}

const tracking='ABCDEF123456ABCDEF123456',day='2026-12-29';
const snapshot={order_no:1,total:259,subtotal:200,shipping:59,items:[{name:'Gift',qty:1,unit_price:200}],payment:'paid'};
const cod={...snapshot,payment:'unpaid',status:'packed',payment_method:'cod',shipping_paid:59,tracking,customer_snapshot:{name:'QA',city:'Mumbai',address:'QA 1',pin:'400072'}};
const paid={...cod,payment:'paid',payment_method:'upi_manual',shipping_paid:0,bills:['order_summary','receipt'].map((kind,i)=>({kind,bill_no:i+1,issued_at:day,snapshot}))};
assert.equal(canShip(cod),true);
assert.equal(due(cod),200);
assert.equal(due(paid),0);
assert.ok(!canShip({...cod,shipping_paid:0})&&!canShip({...paid,status:'cancelled'})&&!canShip({...paid,payment:'refunded'}));
assert.match(destination(cod.customer_snapshot),/QA%201.*Mumbai.*400072/);
assert.match(destination({...cod.customer_snapshot,lat:19.1,lng:72.6}),/19.100000%2C72.600000$/);
const msg=template({event:'parcel_update',parcel_code:tracking,note:'<b>Arriving today</b>',order_no:2,stage:'out_for_delivery'});
assert.ok(msg.text.includes(parcelLink(tracking))&&msg.html.includes('g-store-mail-v2.png')&&msg.html.includes('&lt;b&gt;Arriving')&&msg.html.includes('Out for delivery'));
assert.ok(!template({event:'payment_due',order_no:1,parcel_code:tracking}).html.includes('#track?parcel'));
(async()=>{
 for(const [kind,n] of [['label',2],['a4',1],['register',1],['invoices',1]]){
  const doc=await PDFDocument.load(await dispatchPDF([cod,paid],{kind,day,scope:'issued'}));
  assert.equal(doc.getPageCount(),n,kind);
  if(kind==='label')assert.deepEqual(doc.getPage(0).getSize(),{width:288,height:432});
 }
 const res={setHeader(){},status(n){this.code=n;return this},end(b){this.body=b},json(){}};
 const req={method:'POST',headers:{},body:{day,kind:'label',scope:'ready',method:'cod'}};
 await endpoint(req,res);assert.equal(res.code,401);
 req.headers.authorization='Bearer QA';
 global.fetch=async()=>({ok:false});
 await endpoint(req,res);assert.equal(res.code,403);
 global.fetch=async(url,opts)=>{
  assert.equal(opts.headers.Authorization,'Bearer QA');
  assert.ok(url.endsWith('/rpc/gstore_dispatch_day'));
  return {ok:true,json:async()=>[paid,cod]};
 };
 await endpoint(req,res);assert.equal(res.code,200);
 assert.equal((await PDFDocument.load(res.body)).getPageCount(),1);
 console.log('PASS print authorisation, QR targets, COD balance, paid invoice batches, Vercel patterns and branded guest links');
})().catch(e=>{console.error(e);process.exitCode=1});
