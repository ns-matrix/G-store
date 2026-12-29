const path=require('node:path');
const fonts={
 regular:require.resolve('@fontsource/noto-sans/files/noto-sans-latin-400-normal.woff'),
 bold:require.resolve('@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff'),
 hindi:require.resolve('@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff')
};
const number=n=>String(n).padStart(6,'0');
const money=n=>Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const wine='#69233A',ink='#30272A',muted='#796660',gold='#C5A46D',rule='#E7DBCF',ivory='#FAF6EF';
async function invoicePDF(b){
 // Load the ESM entry so Fontkit works on serverless runtimes that disable require(ESM).
 const {default:PDF}=await import('pdfkit');
 const s=b.snapshot||{},seller=s.seller||{},buyer=s.customer||{};
 const pf=b.kind==='proforma',fee=b.kind==='shipping_receipt',paid=b.kind==='receipt'||s.payment==='paid';
 const total=Number(s.total||0),deposit=Number(s.shipping_paid||0);
 const balance=paid?0:total-deposit;
 const title=pf?'Payment request':fee?'Invoice & fee receipt':paid&&b.invoiceNo?'Paid invoice':paid?'Payment receipt':'Invoice';
 const status=b.sample?'SAMPLE · NOT VALID FOR PAYMENT':pf?'UNPAID':fee?'PART PAID':paid?'PAID':'PAYMENT DUE';
 const doc=new PDF({size:'A4',margin:0,info:{Title:'G-store | '+title+' | GT-'+number(s.order_no),Author:'G-store'}});
 const chunks=[],done=new Promise((resolve,reject)=>{doc.on('data',buf=>chunks.push(buf));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject)});
 for(const k in fonts)doc.registerFont(k,fonts[k]);
 const line=(y,c=rule)=>doc.moveTo(40,y).lineTo(555,y).lineWidth(.75).stroke(c);
 const text=(value,x,y,w,size=10,color=ink,font='regular',align='left')=>{
  const str=String(value??'').replace(/[\x00-\x1F]/g,' ').trim();
  doc.fillColor(color).font(font).fontSize(size);
  const runs=str.match(/[\u0900-\u097F₹]+|[^\u0900-\u097F₹]+/g)||[''];
  runs.forEach((r,i)=>{
   doc.font(/[\u0900-\u097F₹]/.test(r)?'hindi':font);
   const opts={width:w,align,continued:i<runs.length-1,lineGap:1};
   if(i)doc.text(r,opts);else doc.text(r,x,y,opts);
  });
  return doc.y;
 };
 const amount=(n,x,y,w,size=10,c=ink)=>{
  doc.font('bold').fontSize(size);
  const v=money(n),left=x+w-doc.widthOfString(v);
  text('₹',left-size*.82,y+size*.09,size,size,c,'hindi');
  text(v,x,y,w,size,c,'bold','right');
 };
 const tag=(v,x,y,w=180)=>text(v,x,y,w,8,muted,'bold');
 const logo=path.join(process.cwd(),'assets/brand/g-store-mail-v2.png');
 let page=0,y;
 const header=()=>{
  page++;
  doc.rect(0,0,596,7).fill(wine);
  doc.image(logo,39,31,{width:48});
  text('G-store',95,28,175,26,wine,'Times-Roman');
  text('P E R S O N A L I S E D   G I F T I N G',96,60,197,7.5,muted);
  text(title,268,28,287,23,wine,'Times-Roman','right');
  text(status,300,60,255,10,paid?'#315B45':wine,'bold','right');
  line(96,gold);
  const issued=b.issued_at?new Date(b.issued_at).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}):'';
  const ids=[['ORDER','GT-'+number(s.order_no)],[pf?'PRO FORMA':b.invoiceNo?'INVOICE':'DOCUMENT',(pf?'PF-':'BILL-')+number(b.invoiceNo||b.bill_no)]];
  if(b.invoiceNo&&(b.receiptNo||b.feeNo))ids.push(['RECEIPT','BILL-'+number(b.receiptNo||b.feeNo)]);
  ids.push(['ISSUED',issued]);
  ids.forEach(([k,v],i)=>{const x=40+i*(520/ids.length);tag(k,x,112);text(v,x,126,129,10,ink,'bold')});
  line(156);y=174;
 };
 const tracking=b.parcel&&!pf?require('../customer-commerce.js'):null;
 const trackingQR=tracking?await require('qrcode').toBuffer(tracking.parcelLink(b.parcel),{width:312,margin:4}):null;
 const footer=()=>{
  if(b.sample)text('SAMPLE   /   FOR PREVIEW ONLY',40,690,515,17,wine,'bold','center');
  line(771,gold);text('Thank you for choosing G-store.',40,785,395,14,wine,'Times-Roman');
  text('Seller-issued document. Not a GST tax invoice.',40,808,400,8,muted);
  if(trackingQR){
   doc.image(trackingQR,495,774,{width:62});
   text('Track parcel  /  Page '+page,293,786,196,9,wine,'bold','right');
   text(tracking.parcelId(b.parcel),289,804,200,9,muted,'regular','right');
  }else text('Page '+page,460,793,95,9,muted,'regular','right');
 };
 const newPage=()=>{footer();doc.addPage();header()};
 header();
 function address(label,v,x){
  tag(label,x,y);
  let pos=text(v.name,x,y+15,232,11,ink,'bold');
  for(const row of [v.address,[v.city,v.pin].filter(Boolean).join(' '),v.contact].filter(Boolean))pos=text(row,x,pos+2,235,9.5,muted);
  return pos;
 }
 y=Math.max(address('FROM',seller,40),address('BILL TO',buyer,307))+24;
 function table(){
  doc.rect(40,y,515,31).fill(wine);
  for(const [label,x,w] of [['ITEM',52,225],['QTY',290,44],['RATE',347,82],['AMOUNT',440,103]])text(label,x,y+9,w,8.5,'#ffffff','bold',x===52?'left':'right');
  y+=31;
 }
 table();
 for(const i of s.items||[]){
  const height=doc.font('bold').fontSize(10).heightOfString(i.name||'Gift',{width:225,lineGap:1})+37;
  if(y+height>734){newPage();table()}
  const nameEnd=text(i.name||'Gift',52,y+11,225,10,ink,'bold');
  const end=i.sku?text(i.sku,52,nameEnd+1,225,8,muted):nameEnd;
  text(i.qty,290,y+11,44,10,ink,'regular','right');
  amount(i.unit_price,347,y+11,82);amount(i.line_total??i.qty*i.unit_price,440,y+11,103);
  y=Math.max(y+43,end+12);line(y);
 }
 if(y>495)newPage();
 y+=23;
 const ref=fee?s.shipping_utr:s.payment_reference;
 const method=/^pay_/.test(ref||'')?'Razorpay':fee?'UPI · delivery fee':s.payment_method==='cod'?'Cash on delivery':'Direct UPI';
 const rows=[['Subtotal',s.subtotal],['Delivery fee',s.shipping]];
 if(s.discount)rows.push(['Discount',-s.discount]);
 if(deposit||!paid)rows.push(['Order total',total]);
 if(deposit)rows.push(['Delivery fee paid',deposit]);
 if(paid)rows.push([deposit?'Collected at delivery':'Amount received',total-deposit]);
 const top=y;tag(pf?'PAYMENT INSTRUCTIONS':'PAYMENT DETAILS',40,y);
 let pos=text(pf?'Pay from My orders':method,40,y+16,220,11,wine,'bold');
 if(pf)text('This is a request for payment. Check your order before paying.',40,pos+8,206,9,muted);
 else{
  if(ref){tag(/^pay_/.test(ref)?'RAZORPAY ID':method==='Cash on delivery'?'COLLECTION REFERENCE':'UPI REFERENCE',40,pos+12);pos=text(ref,40,pos+26,220,9)}
  if(!fee&&deposit&&s.shipping_utr)text('Delivery reference · '+s.shipping_utr,40,pos+6,220,8,muted);
  if(b.feeNo&&b.receiptNo)text('Fee receipt · BILL-'+number(b.feeNo),40,top+115,205,8,muted);
 }
 for(const [k,v] of rows){
  text(k,290,y,155,10,k==='Order total'?wine:muted,k==='Order total'?'bold':'regular');amount(v,440,y,103);y+=24;
 }
 y+=5;doc.roundedRect(278,y,277,42,4).fill(ivory);
 text(pf?'Due now':fee?'Due on delivery':'Balance due',290,y+12,147,11,wine,'bold');amount(pf?s.due_now:balance,440,y+11,103,12,wine);
 footer();doc.end();return done;
}
module.exports={invoicePDF,fonts};
