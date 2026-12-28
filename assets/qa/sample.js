// Read-only responsive previews. No Supabase client, login or network requests.
function esc(v){const el=document.createElement('span');el.textContent=String(v??'');return el.innerHTML}
(async()=>{
 const demo={id:'sample',order_no:1,total:1250,subtotal:1200,discount:0,shipping:50,status:'delivered',payment:'paid',payment_method:'cod',customer_snapshot:{name:'Sample buyer',address:'Example street',city:'Mumbai',pin:'400000'},items:[{name:'Sample gift',sku:'DEMO',qty:2,unit_price:600,line_total:1200}],created_at:'2026-12-28T00:00:00Z'};
 const bill={id:'sample',sale_id:demo.id,bill_no:1,issued_at:demo.created_at,kind:'receipt',snapshot:{...demo,customer:demo.customer_snapshot,seller:{name:'G-store sample only',address:'Example address',contact:'demo@example.invalid'}}};
 const main=document.querySelector('#main');
 const view=location.search.slice(1);
 if(view==='documents'){
  main.innerHTML='<h1 style="font-size:18px">Sample documents</h1>'+GStoreCommerce.billHTML(bill)+GStoreCommerce.billHTML({...bill,kind:'order_summary'});
 }else{
  await SellerPanel.refresh(async path=>({gstore_sales:[demo],gstore_bills:[bill],gstore_seller_profile:[{seller_name:'G-store sample only'}]})[path.split('?')[0]]||[]);
  SellerPanel.setSection(view==='orders'?'orders':'overview');
  main.innerHTML=SellerPanel.render({jobs:[],products:[],requests:[{id:'demo',email:'sample-order-address@example.invalid',pin:'400000',items:demo.items,status:'received',payment_method:'cod',subtotal:demo.subtotal}],settings:{requests_open:true}});
  document.dispatchEvent(new CustomEvent('heartcraft:render'));
 }
})();
