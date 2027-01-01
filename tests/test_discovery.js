const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {pageHTML,makeSitemap}=require('../api/render');
const seo=require('../discovery');
const real={name:'Birthday box',sku:'BD',slug:'birthday',price:650,stock:2,description:'A gift with a personal note.',cloud:true,contents:['Card'],images:['BD/abc/a.webp']};
const draft={...real,slug:'trial',description:'Gift sample card for a test'};
const rows=[real,draft];
const sitemap=makeSitemap(rows);
const main=pageHTML('/',rows,{},true).template.split('<main')[1].split('</main>')[0];
assert(main.includes('Birthday box')&&!main.includes(draft.description));
assert(sitemap.includes('/gift-guide')&&sitemap.includes('/gifts/birthday'));
for(const path of ['/bulk','/gifts/trial','/admin','/account','/checkout','/track']){
 assert(!sitemap.includes(path));assert(pageHTML(path,rows,{},true).noindex);
}
const pages=[...sitemap.matchAll(/<loc>(.+?)<\/loc>/g)].map(x=>x[1]);
const titles=new Set;
for(const url of pages){
 const {template,status,noindex}=pageHTML(new URL(url).pathname,rows,{requests_open:true},true);
 assert.equal(status,200);assert(!noindex);
 assert.equal(template.split('<h1>').length,2);
 assert(template.includes('rel="canonical" href="'+url+'"'));
 assert(template.includes('property="og:url" content="'+url+'"'));
 assert(JSON.parse(template.match(/application\/ld\+json">(.+?)<\/script>/)[1]));
 titles.add(template.match(/<title>(.+?)<\/title>/)[1]);
 if(url.endsWith('/gifts/birthday')){
  const [item,trail]=JSON.parse(template.match(/application\/ld\+json">(.+?)<\/script>/)[1]);
  assert.equal(item.offers.price,650);assert.equal(trail.itemListElement[2].item,url);
 }
}
assert.equal(titles.size,pages.length);
assert(!pageHTML('/shop',rows,{},true,{utm_source:'email'}).noindex);
const ctx={window:{GiftSEO:seo},esc:v=>String(v).replaceAll('<','&lt;'),document:{addEventListener(){}}};
vm.runInNewContext(fs.readFileSync(require.resolve('../seller.js'),'utf8').replace('window.SellerPanel={','window.SellerPanel={queryReport,'),ctx);
const report=ctx.window.SellerPanel.queryReport;
const results=report('Top queries,Clicks,Impressions,CTR,Position\r\n"gifts, <img>",1,33,3%,4.5\nother,0,50,0%,23');
assert(results.includes('83 impressions')&&results.includes('&lt;img>')&&!results.includes('other'));
assert.throws(()=>report('bad,csv'));
const icons={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../icons.js'),'utf8'),icons);global.GStoreIcon=icons.window.GStoreIcon;
const {ordersHTML}=require('../customer-commerce');
const order={id:'test',payment:'unpaid',payment_method:'upi_manual',status:'confirmed',order_no:1,total:82.5,items:[],seller_upi_id:'store@example'};
assert(ordersHTML([order]).includes('upi://pay?pa=store%40example&amp;pn=G-store&amp;cu=INR&amp;am=82.50'));
for(const diff of [{seller_upi_id:''},{payment:'paid'},{payment_method:'cod'},{status:'cancelled'},{upi_submission:{status:'pending'}}])assert(!ordersHTML([{...order,...diff}]).includes('upi://'));
console.log('PASS sitemap, metadata, product offers, breadcrumbs, Search Console CSV, UPI guards');

const {PACKAGES}=require('../catalog.js');
for(const route of ['/','/shop','/builder','/story']){
 const fragment=seo.answers(route,PACKAGES);
 const html=pageHTML(route,[],{sample_mode:false},true).template;
 assert(fragment.includes('<h3>')&&html.includes(fragment));
 assert(!html.includes('<ul></ul>'));
 assert.equal((html.match(/<h1>/g)||[]).length,1);
}
assert(pageHTML('/policies',[],{sample_mode:false},true).template.includes(seo.policy));
assert(pageHTML('/builder',[],{},true).template.includes('Classic cream box ₹199'));
assert.equal(pageHTML('/shop',[],{},false).status,503);
assert.equal(seo.schema('/gift-guide',null,{},'https://example.org')['@type'],'Article');
process.env.GOOGLE_SITE_VERIFICATION='QA_only-website-verification';
assert(pageHTML('/',[],{},false).template.includes('name="google-site-verification" content="QA_only-website-verification"'));
assert(!pageHTML('/admin',[],{},true).template.includes('QA_only-website-verification'));
delete process.env.GOOGLE_SITE_VERIFICATION;
console.log('PASS pre-rendered answers, linked content, packaging, temporary service failure and verification tag');
