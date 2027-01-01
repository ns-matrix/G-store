const assert=require('node:assert/strict');
const render=require('../api/render');
const {origin}=require('../cloud-config');
const settings={requests_open:true,return_days:7,sample_mode:false,public_name:'G-store'};
const gift={name:'Rose & ribbon',sku:'ROSE',slug:'rose',description:'Pink roses',price:'425.50',stock:1,status:'published',verified:true,images:['ROSE/ab12/main.webp']};
const rows=[gift,{...gift,sku:'TEST',description:'Gift sample card for the test'},{...gift,sku:'PRIVATE',status:'draft'},{...gift,sku:'HIDDEN',verified:false}];
const original=global.fetch;
let offline=false;
global.fetch=async url=>({ok:!offline,json:async()=>url.includes('gstore_settings')?[settings]:rows});
async function get(route,status=200){
 const res={setHeader(){},status(code){assert.equal(code,status);return this},send(s){return s}};
 return render({query:{route}},res);
}
async function data(path){
 const html=await get(path);
 return JSON.parse(html.match(/type="application\/ld\+json">(.+?)<\/script>/)[1]);
}
(async()=>{
 const home=await data('/');
 assert.equal(home.publisher['@type'],'OnlineStore');
 const policy=home.publisher.hasMerchantReturnPolicy;
 assert.equal(policy.applicableCountry,'IN');
 assert.equal(policy.merchantReturnDays,7);
 assert.equal(policy.merchantReturnLink,origin+'/legal.html#returns');
 assert.equal((await data('/shop')).mainEntity.numberOfItems,1);
 const [item]=await data('/gifts/rose');
 assert.equal(item.offers.price,425.5);
 assert.equal(item.offers.priceCurrency,'INR');
 assert.equal(item.offers.availability,'https://schema.org/InStock');
 const feed=await get('/products.xml');
 assert.match(feed,/425\.50 INR/);assert.match(feed,/Rose &amp; ribbon/);
 assert.equal(feed.split('<item>').length,2);
 assert(!/TEST|HIDDEN|PRIVATE/.test(feed));
 gift.price=513;gift.stock=0;settings.return_days=10;
 const [changed]=await data('/gifts/rose');
 assert.equal(changed.offers.price,513);
 assert.equal(changed.offers.availability,'https://schema.org/OutOfStock');
 assert.equal(changed.offers.seller.hasMerchantReturnPolicy.merchantReturnDays,10);
 assert.match(await get('/legal.html'),/10 days of delivery/);
 assert.match(await get('/products.xml'),/513\.00 INR.*out_of_stock/);
 settings.requests_open=false;
 assert(!(await data('/gifts/rose'))[0].offers);
 assert(!(await get('/products.xml')).includes('<item>'));
 offline=true;await get('/products.xml',503);
 console.log('PASS database price, stock, settings, policy, sample exclusions and feed failure');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{global.fetch=original});
