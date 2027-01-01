const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const listeners=[];let prints=0;
const context={console,URL,Intl,CATEGORIES:[{id:'chocolate',name:'Chocolate'}],esc:s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;'),document:{addEventListener(n,fn){if(n==='click')listeners.push(fn)},querySelector:s=>['.seller-shell','#seller-bill-print'].includes(s)?{}:null},render(){},window:{print(){prints++},GStoreCommerce:require('../customer-commerce.js'),GStoreStatus:require("../store-status.js")}};
context.GiftSEO=context.window.GiftSEO=require('../discovery.js');context.window.addEventListener=()=>{};vm.createContext(context);vm.runInContext(fs.readFileSync(require.resolve("../icons.js"),"utf8"),context);context.GStoreIcon=context.window.GStoreIcon;
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../brand-studio.js'),'utf8'),context);
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../seller.js'),'utf8'),context);
const panel=context.window.SellerPanel;
const product={sku:'QA-GIFT',name:'<script>test</script>',slug:'qa-gift',category:'chocolate',description:'QA fixture',price:475,stock:7,status:'published',verified:true,images:['QA-GIFT/abc/front.webp'],model_path:'QA-GIFT/abc/model.glb',contents:[],occasions:[]};
const customer={id:'c-1',name:'QA customer',email:'qa@example.invalid',phone:'',address:'Test',city:'Test',pin:'123456'};
const order={id:'o-1',order_no:1,customer_id:customer.id,customer_snapshot:customer,status:'confirmed',payment:'unpaid',channel:'phone',items:[{sku:product.sku,name:product.name,qty:2,unit_price:475,line_total:950}],total:950,subtotal:950,shipping:0,discount:0,created_at:'2026-12-25T10:00:00Z'};
const bill={id:'b-1',bill_no:1,sale_id:order.id,kind:'order_summary',snapshot:{...order,seller:{name:'QA seller',address:'Test',contact:'Test'}},issued_at:order.created_at};
const state={products:[product],jobs:[],requests:[],settings:{},activeSku:product.sku,activeJob:'',previews:[],message:'',views:['Front','Back','Left','Right'],asset:p=>'https://example.invalid/'+p};
(async()=>{
 await panel.refresh(path=>Promise.resolve(path.startsWith('gstore_customers?')?[customer]:path.startsWith('gstore_sales?')?[order]:path.startsWith('gstore_bills?')?[bill]:path.startsWith('gstore_customer_accounts?')?[{display_name:'QA registered',email:'registered@example.invalid',verified_at:order.created_at,created_at:order.created_at}]:path.startsWith('gstore_seller_profile?')?[{seller_name:'QA seller',address:'Test address',contact:'test@example.invalid'}]:[]));
 const checks={overview:['Seller overview','GT-000001','Recorded orders','Payment gateway','Not configured'],orders:['Record a new order','GT-000001','QA customer'],catalog:['Catalog & inventory','QA-GIFT','New product','&lt;script&gt;test&lt;/script&gt;'],studio:['Photo & 3D studio','cloud-model-direct','cloud-media','data-seller-model-root','model.glb'],packaging:['Box template studio','Length (mm)','Preview dieline','Download SVG'],insights:['Marketing insights','Product demand from orders','Search demand','Google Trends results'],customers:['QA customer','qa@example.invalid','Add customer','Registered store accounts','registered@example.invalid'],billing:['BILL-000001','View / print','Issue document'],brand:['Brand & stationery','Download brand kit','Personalised thank-you card','Customer email templates','GT-000001'],delivery:['Delivery zones','New range','No delivery ranges'],reviews:['Product reviews','No verified reviews'],settings:['QA seller','Launch readiness','Payment gateway status','Not configured','minimum 21 characters']};
 for(const [tab,checksForTab] of Object.entries(checks)){panel.setSection(tab);const html=panel.render(state);for(const value of checksForTab)assert.ok(html.toLowerCase().includes(value.toLowerCase()),tab+' should contain '+value);assert.ok(!html.includes('<script>test</script>'),'unsafe markup');console.log('PASS',tab)}
 function click(action,id){for(const fn of listeners)fn({target:{closest:s=>s==='[data-seller-action]'?{dataset:{sellerAction:action,id}}:null},preventDefault(){}})}
 for(const [section,kind] of [['customers','customer'],['delivery','zone']]){
  panel.setSection(section);
  const selector='data-seller-form="'+kind+'"';
  assert(!panel.render(state).includes(selector));
  click('new-'+kind);
  assert(panel.render(state).includes(selector));
  click('cancel-record');
  assert(!panel.render(state).includes(selector));
 }
 panel.setSection('billing');
 click('open-bill',bill.id);
 const preview=panel.render(state);
 assert.match(preview,/seller-bill-print.*Invoice.*BILL-000001/);
 assert.match(preview,/data-seller-action="print-bill"/);
 click('print-bill');
 assert.equal(prints,1);
 console.log('PASS issued invoice preview and print action');
 panel.clear();const empty=panel.render({...state,products:[],activeSku:''});assert.ok(empty.includes('Loading seller records'));assert.ok(!empty.includes('QA customer'));console.log('PASS private state cleared');
})().catch(e=>{console.error(e);process.exitCode=1});
