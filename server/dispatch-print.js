// The register, invoices and route labels can only be generated from seller RPC results.
const QR=require('qrcode');
const {invoicePDF,fonts}=require('./invoice-pdf.js');
const {combineBills,parcelLink,parcelId}=require('../customer-commerce');
const path=require('node:path');
const ink='#2B2021',wine='#71253D',muted='#645855';
const order=o=>'GT-'+String(o.order_no).padStart(6,'0');
const money=n=>'INR '+Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const closed=o=>o.status==='cancelled'||o.payment==='refunded'||o.shipping_refunded;
const due=o=>!closed(o)&&o.payment_method==='cod'&&o.payment!=='paid'?Math.max(0,o.total-o.shipping_paid):0;
function canShip(o){
 return ['confirmed','packing','packed','shipped'].includes(o.status)&&!closed(o)&&(o.payment==='paid'||o.payment_method==='cod'&&o.shipping_paid>=o.shipping);
}
function destination(c){
 const gps=c.lat!=null&&c.lng!=null&&String(c.lat).trim()&&String(c.lng).trim()&&Math.abs(+c.lat)<=90&&Math.abs(+c.lng)<=180&&(+c.lat||+c.lng);
 const query=gps?Number(c.lat).toFixed(6)+','+Number(c.lng).toFixed(6):[c.address,c.city,c.pin,'India'].filter(Boolean).join(', ');
 return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query);
}
function qr(doc,url,x,y,w){
 const q=QR.create(url,{errorCorrectionLevel:'M'}).modules;
 const unit=w/(q.size+8);
 doc.rect(x,y,w,w).fill('white');
 doc.fillColor('black');
 for(let row=0;row<q.size;row++){
  for(let col=0;col<q.size;col++){
   if(!q.get(row,col))continue;
   const first=col;
   while(col+1<q.size&&q.get(row,col+1))col++;
   doc.rect(x+(first+4)*unit,y+(row+4)*unit,(col-first+1)*unit+.04,unit+.04);
  }
  doc.fill();
 }
}
async function dispatchPDF(records,{kind,scope,day,method='all'}){
 const rows=records.filter(o=>method==='all'||(method==='cod'?o.payment_method==='cod':o.payment_method!=='cod'));
 const labels=kind==='label'||kind==='a4';
 const usable=labels?rows.filter(canShip):kind==='invoices'?rows.filter(o=>o.bills?.length):rows;
 if(!usable.length)return null;
 if(kind==='invoices'){
  const {PDFDocument}=require('pdf-lib');
  const merged=await PDFDocument.create();
  for(const o of usable){
   const src=await PDFDocument.load(await invoicePDF({...combineBills(o.bills,o.payment_method),parcel:o.tracking}));
   for(const p of await merged.copyPages(src,src.getPageIndices()))merged.addPage(p);
  }
  return Buffer.from(await merged.save());
 }
 const {default:PDF}=await import('pdfkit');
 const doc=new PDF({margin:0,autoFirstPage:false,compress:true,info:{Title:'G-store · '+day}});
 const chunks=[],result=new Promise((resolve,reject)=>{doc.on('data',v=>chunks.push(v));doc.on('error',reject);doc.on('end',()=>resolve(Buffer.concat(chunks)))});
 Object.keys(fonts).forEach(k=>doc.registerFont(k,fonts[k]));
 const write=(value,x,y,width,size=10,bold=false,color=ink,align='left')=>{
  const v=String(value??'').replace(/\s+/g,' ').trim();
  const runs=v.match(/[\u0900-\u097F₹]+|[^\u0900-\u097F₹]+/g)||[''];
  doc.fontSize(size).fillColor(color);
  runs.forEach((str,i)=>{
   const opts={width,align,continued:i<runs.length-1};
   doc.font(/[\u0900-\u097F₹]/.test(str)?'hindi':bold?'bold':'regular');
   if(i)doc.text(str,opts);else doc.text(str,x,y,opts);
  });
  return doc.y;
 };
 const logo=path.join(process.cwd(),'assets/brand/g-store-mail-v2.png');
 if(labels){
  for(const [i,o] of usable.entries()){
   const c=o.customer_snapshot||{};
   if(!c.address||!o.tracking)throw Error('missing_destination');
   if(kind==='a4'){
    if(i%2===0)doc.addPage({margin:0,size:'A4'});
    doc.save().translate(297.64,210.47+420.94*(i%2)).rotate(90).translate(-144,-216);
   }else{doc.addPage({margin:0,size:[288,432]});doc.save()}
   doc.rect(5,5,278,422).lineWidth(.7).stroke('#BCA694');
   doc.image(logo,15,14,{width:29});
   write('G-store',49,15,95,15,true,wine);
   write(order(o),144,16,127,12,true,ink,'right');
   doc.rect(15,50,258,35).fill(wine);
   write(due(o)>0?'COD   •   Collect '+money(due(o)):'PAID   •   Collect nothing',18,59,252,11,true,'white','center');
   write('DELIVER TO',16,96,170,8,true,muted);
   const fit=(value,top,maxHeight,initial,bold)=>{
    let size=initial;
    const v=String(value||'').replace(/\s+/g,' ').trim();
    doc.font(bold?'bold':'regular');
    while(size>7&&doc.fontSize(size).heightOfString(v,{width:252})>maxHeight)size-=.5;
    const end=write(v,16,top,255,size,bold);
    if(end>top+maxHeight+3)throw Error('long_address');
    return end;
   };
   const pos=fit(c.name,109,31,13,true);
   fit([c.address,c.city,c.pin].filter(Boolean).join(', '),pos+3,195-pos,11,false);
   write('Tel  '+(c.phone||'—'),16,200,254,10,true);
   write([o.courier||'Local delivery',o.ref||''].filter(Boolean).join(' · ').slice(0,45),16,218,253,8,true,muted);
   doc.moveTo(16,243).lineTo(272,243).stroke('#CCBFAE');
   qr(doc,destination(c),18,249,113);qr(doc,parcelLink(o.tracking),157,249,113);
   write('Destination',16,363,116,9,true,ink,'center');write('Track parcel',155,363,116,9,true,ink,'center');
   write(parcelId(o.tracking),13,389,262,10,true,wine,'center');
   write('g-store-bice.vercel.app/tracking',13,405,262,8,false,muted,'center');
   doc.restore();
  }
 }else{
  const scopeText={monthly:'Monthly bills',ready:'Open packing queue',issued:'Bills issued',ordered:'Orders received',single:'Order record'}[scope];
  const sum=key=>usable.reduce((n,o)=>n+Number(key(o)||0),0);
  for(const [i,o] of usable.entries()){
   const n=i%21;
   if(!n){
    doc.addPage({margin:0,size:'A4'});
    doc.image(logo,34,28,{width:36});write('G-store   /   Daily register',80,30,320,17,true,wine);
    write((scope==='monthly'?day.slice(0,7):day)+' IST',400,33,160,12,true,ink,'right');
    write(scopeText+'   ·   '+method.toUpperCase()+'   ·   '+usable.length+' orders',36,82,523,11,true);
    write('Receipts in period   '+money(sum(x=>x.received))+'      |      COD outstanding   '+money(sum(due)),36,104,525,10,true,wine);
    doc.rect(35,138,525,26).fill(wine);
    write('ORDER',42,145,85,8,true,'white');write('METHOD',130,145,70,8,true,'white');write('STATUS',198,145,116,8,true,'white');
    ['TOTAL','RECEIVED','COLLECT'].forEach((t,j)=>write(t,301+j*85,145,80,8,true,'white','right'));
    write('Receipts show gross amounts recorded in the selected period. Refunds require separate reconciliation.',36,772,495,8,false,muted);
    write('Internal use only   ·   '+(Math.floor(i/21)+1)+' / '+Math.ceil(usable.length/21),36,794,523,9,true,wine,'right');
   }
   const y=172+n*28;
   write(order(o),42,y,88,9,true);write(o.payment_method==='cod'?'COD':o.payment_method==='upi_manual'?'Prepaid':'Other',130,y,65,9);
   write(closed(o)?o.payment==='refunded'||o.shipping_refunded?'Refunded':'Cancelled':o.status.replaceAll('_',' '),198,y,100,9);
   [o.total,o.received,due(o)].forEach((v,j)=>write(money(v).slice(4),301+j*85,y,80,9,j===2,ink,'right'));
   doc.moveTo(35,y+20).lineTo(560,y+20).stroke('#E6D8C7');
  }
 }
 doc.end();return result;
}
module.exports={dispatchPDF,destination,canShip,due};
