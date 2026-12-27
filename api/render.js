// Crawlable Vercel HTML, with the same public Supabase data used by the storefront.
// No service role, no auth/session data, no customer information.
const fs=require('node:fs'), path=require('node:path');
const cfg=require('../cloud-config.js');
const {CATALOG,CATEGORIES}=require('../catalog.js');
const base=cfg.origin.replace(/\/$/,'');
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const XML=escape;
const asset=p=>typeof p==='string'&&/^[A-Z0-9_-]+\/[a-f0-9-]+\/[a-z0-9_.-]+$/i.test(p)?cfg.url+'/storage/v1/object/public/gstore-public/'+p:'';
const image=p=>p.cloud?asset(p.images[0]):'https://images.pexels.com/photos/'+p.photo+'/pexels-photo-'+p.photo+'.jpeg?auto=compress&cs=tinysrgb&w=900';
const href=p=>'/gifts/'+encodeURIComponent(p.slug||p.sku.toLowerCase());
const staticPages={
 '/':{title:'Personalised gifts & build-your-own hampers | Giftoori',description:'Discover thoughtful gifts, custom gift hampers, teddy bears, chocolates and keepsakes. Make every gift a little more you with Giftoori.',heading:'Make every gift a little more you.',text:'Explore personalised presents and create a hamper with the things your favourite person loves.'},
 '/shop':{title:'Shop thoughtful gifts and hampers | Giftoori',description:'Browse teddy bear gifts, chocolate hampers, roses and keepsakes. Find a gift by occasion, collection or budget.',heading:'Shop gifts & hampers',text:'Discover gifts for birthdays, anniversaries, Valentine’s Day and little moments worth celebrating.'},
 '/builder':{title:'Build your own personalised gift hamper | Giftoori',description:'Choose gift box packaging, select your favourite gifts and preview a personalised hamper in the interactive 3D gift studio.',heading:'Build your own gift hamper',text:'Choose a package, mix gifts you love, and preview how your hamper comes together.'},
 '/story':{title:'The Giftoori story | Thoughtful gifting',description:'Giftoori is a gifting studio for personalised presents, thoughtful surprises and beautifully wrapped little gestures.',heading:'The Giftoori story',text:'We believe gifts should feel personal. Build your own hamper or find thoughtful presents for the moments that matter.'},
 '/policies':{title:'Delivery, support and privacy | Giftoori',description:'Read about Giftoori’s store preview, order request process, delivery and support.',heading:'Delivery, support & privacy',text:'This storefront is currently in preview. Final fulfilment, return terms and delivery charges must be verified before ordering.'},
 '/bulk':{title:'Corporate & bulk gifting | Giftoori',description:'Explore gift hamper ideas for teams, events and special occasions. Bulk ordering will open after launch.',heading:'Corporate & bulk gifting',text:'Make a thoughtful gesture for a team or a special event. Contact and ordering options will be announced after launch.'}
};
async function catalog(){
 if(!cfg.key)return {rows:[],settings:{},ok:false};
 const get=async p=>{const r=await fetch(cfg.url+'/rest/v1/'+p,{headers:{apikey:cfg.key},signal:AbortSignal.timeout(4500),cache:'no-store'});if(!r.ok)throw Error('Catalog unavailable');return r.json()};
 try{const [rows,setting]=await Promise.all([get('gstore_products?select=*&status=eq.published&verified=eq.true&order=updated_at.desc'),get('gstore_settings?select=*&id=eq.1')]);if(setting?.length!==1)throw Error('Store settings unavailable');return {rows:rows.filter(p=>p.verified&&p.status==='published').map(p=>({...p,cloud:true})),settings:setting[0]||{},ok:true}}catch{return {rows:[],settings:{},ok:false}}
}
function makeSitemap(rows){return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...Object.keys(staticPages).map(p=>({p})),...rows.map(p=>({p:href(p),date:p.updated_at?.slice(0,10)}))].map(({p,date})=>'<url><loc>'+XML(base+p)+'</loc>'+(date?'<lastmod>'+XML(date)+'</lastmod>':'')+'</url>').join('')+'</urlset>'}
const jsonScript=o=>JSON.stringify(o).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
function pageHTML(route,rows,settings,ok,query={}){
 const live=rows.length>0||settings.sample_mode===false;
 const list=rows.length?rows:(ok&&!live?CATALOG:[]);
 let status=200, noindex=false, page, body='', schema=null, socialImage=base+'/assets/brand/giftoori-social-v2.webp';
 const product=route.startsWith('/gifts/')?list.find(p=>href(p)===route):null;
 if(product){
  const p=product, real=!!p.cloud; noindex=!real;page={title:p.seo_title||p.name+' | Giftoori',description:p.seo_description||p.description,heading:p.name,text:p.description};socialImage=image(p);
  body='<p>'+escape(p.description)+'</p><img src="'+escape(image(p))+'" width="520" alt="'+escape(p.name)+'"><p>'+escape(real?'Verified catalog price':'Illustrative sample price')+': ₹'+escape(real?p.price:Math.min(...p.variants.map(v=>v.price)))+'</p><h2>What’s inside</h2><ul>'+p.contents.map(c=>'<li>'+escape(c)+'</li>').join('')+'</ul><a href="/shop">Explore all gifts</a>';
  // No offer markup before actual ordering is enabled; no fabricated reviews or availability.
  if(real){schema={'@context':'https://schema.org','@type':'Product',name:p.name,description:p.description,image:p.images.map(asset).filter(Boolean),sku:p.sku,brand:{'@type':'Brand',name:'Giftoori'},url:base+route};if(settings.requests_open)schema.offers={'@type':'Offer',price:p.price,priceCurrency:'INR',availability:p.stock?'https://schema.org/InStock':'https://schema.org/OutOfStock',url:base+route};}
 }else if(staticPages[route]){
  page=staticPages[route];if(route==='/'||route==='/shop'){
   body='<p>'+escape(page.text)+'</p><p>'+escape(!ok?'Collection temporarily unavailable.':live?'Verified product collection.':'Browse our illustrative gift collection while we prepare real inventory.')+'</p><ul>'+list.map(p=>'<li><a href="'+href(p)+'">'+escape(p.name)+'</a><p>'+escape(p.description)+'</p></li>').join('')+'</ul><a href="/builder">Build your own gift hamper</a>';
   if(route==='/')schema={'@context':'https://schema.org','@type':'WebSite',name:'Giftoori',url:base+'/',description:page.description,publisher:{'@type':'Organization',name:'Giftoori',logo:base+'/assets/brand/giftoori-mail-v2.png'}};
  }else body='<p>'+escape(page.text)+'</p><a href="/shop">Explore gifts</a>';
 }else if(route.startsWith('/gifts/')){status=ok?404:503;noindex=true;page={heading:'Gift not found',title:'Gift not found | Giftoori',description:'Explore Giftoori’s gift collection.',text:'This gift may not be available.'};body='<a href="/shop">Explore all gifts</a>'}
 else{noindex=true;const names={'/account':'My account','/admin':'Secure administration','/cart':'Shopping bag','/checkout':'Order request','/track':'Your requests','/wishlist':'Wishlist','/credits':'Photo credits','/payment':'Payment preview','/complete':'Order preview'};page={title:(names[route]||'Page not found')+' | Giftoori',description:'Giftoori store.',heading:names[route]||'Page not found',text:'Open Giftoori to continue.'};if(!names[route])status=404;body='<p>'+escape(page.text)+'</p>'}
 if(route==='/shop'&&Object.keys(query).some(k=>['search','category','occasion','budget','ready','sort'].includes(k)))noindex=true;
 const canonical=base+route, title=escape(page.title),description=escape(page.description), robots=noindex?'noindex,nofollow':'index,follow';
 let template=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 template=template.replace(/<title>.*?<\/title>/s,'<title>'+title+'</title>').replace(/<meta name="description" content="[^"]*">/,'<meta name="description" content="'+description+'">').replace(/<meta name="robots" content="[^"]*">/,'<meta name="robots" content="'+robots+'">').replace(/<meta property="og:title" content="[^"]*">/,'<meta property="og:title" content="'+title+'">').replace(/<meta property="og:description" content="[^"]*">/,'<meta property="og:description" content="'+description+'">');
 template=template.replace(/<!--seo:start-->[\s\S]*?<!--seo:end-->/,'<link rel="canonical" href="'+escape(canonical)+'"><meta property="og:url" content="'+escape(canonical)+'"><meta property="og:image" content="'+escape(socialImage)+'">'+(schema?'<script type="application/ld+json">'+jsonScript(schema)+'</script>':'')+'');
 template=template.replace(/<main id="main" tabindex="-1">[\s\S]*?<\/main>/,'<main id="main" tabindex="-1"><div class="wrap seo-initial"><h1>'+escape(page.heading)+'</h1>'+body+'</div></main><script id="gstore-initial" type="application/json">'+jsonScript({rows,settings,ok})+'</script>');
 // Links remain crawlable without JavaScript.
 template=template.replace(/href="#(home|shop|builder|story|policies|bulk|track|wishlist|cart|admin|account|credits)"/g,(_,p)=>'href="'+(p==='home'?'/':'/'+p)+'"');
 return {template,status,noindex};
}
module.exports=async(req,res)=>{
 const provided=String(req.query?.route||'/'), route=provided.startsWith('/')?provided:'/'+provided;
 const {rows,settings,ok}=await catalog();
 if(route==='/sitemap.xml'){res.setHeader('Content-Type','application/xml; charset=utf-8');res.setHeader('Cache-Control','public, s-maxage=60, stale-while-revalidate=120');return res.status(200).send(makeSitemap(rows))}
 const {template,status,noindex}=pageHTML(route,rows,settings,ok,req.query||{});res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control',noindex||!ok||settings.sample_mode!==false?'no-store':'public, s-maxage=15, stale-while-revalidate=30');if(noindex)res.setHeader('X-Robots-Tag','noindex, nofollow');return res.status(status).send(template);
};
module.exports.pageHTML=pageHTML;module.exports.makeSitemap=makeSitemap;
