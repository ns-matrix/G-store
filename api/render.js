// Crawlable Vercel HTML, with the same public Supabase data used by the storefront.
// No service role, no auth/session data, no customer information.
const fs=require('node:fs'), path=require('node:path');
const cfg=require('../cloud-config.js');
const {CATALOG,PACKAGES,publicListings}=require('../catalog.js');
const base=cfg.origin.replace(/\/$/,'');
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const XML=escape;
const asset=p=>typeof p==='string'&&/^[A-Z0-9_-]+\/[a-f0-9-]+\/[a-z0-9_.-]+$/i.test(p)?cfg.url+'/storage/v1/object/public/gstore-public/'+p:'';
const image=p=>p.cloud?asset(p.images[0]):'/assets/editorial/'+p.photo+'.webp';
const href=p=>'/gifts/'+encodeURIComponent(p.slug||p.sku.toLowerCase());
const info=require('../server/info.js');
const seo=require('../discovery.js');
const staticPages=Object.fromEntries(Object.keys(seo.pages).map(route=>[route,seo.page(route)]));
const verification=()=>[['google-site-verification',process.env.GOOGLE_SITE_VERIFICATION],['msvalidate.01',process.env.BING_SITE_VERIFICATION]].filter(([,v])=>v&&/^[a-zA-Z0-9_-]{8,200}$/.test(v)).map(([name,v])=>'<meta name="'+name+'" content="'+v+'">').join('');
async function catalog(profileOnly=false){
 if(!cfg.key)return {rows:[],settings:{},ok:false};
 const get=async p=>{const r=await fetch(cfg.url+'/rest/v1/'+p,{headers:{apikey:cfg.key},signal:AbortSignal.timeout(4500),cache:'no-store'});if(!r.ok)throw Error('Catalog unavailable');return r.json()};
 try{const [rows,setting]=await Promise.all([profileOnly?[]:get('gstore_products?select=*&status=eq.published&verified=eq.true&order=updated_at.desc'),get('gstore_settings?select=*&id=eq.1')]);if(setting?.length!==1)throw Error('Store settings unavailable');return {rows:publicListings(rows.filter(p=>p?.verified&&p.status==='published')),settings:setting[0]||{},ok:true}}catch{return {rows:[],settings:{},ok:false}}
}
function merchantFeed(rows,settings){
 const xml=value=>XML(String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,''));
 const rowsXML=rows.map(p=>{
  const link=base+href(p),offer=seo.offer(p,settings,base,link);
  const photo=p.images.map(asset).find(Boolean);
  if(!offer||!photo||!p.description.trim())return '';
  const fields={id:p.sku,title:p.name,description:p.description,link,image_link:photo,
   price:offer.price.toFixed(2)+' INR',availability:offer.availability.endsWith('/InStock')?'in_stock':'out_of_stock'};
  return '<item>'+Object.entries(fields).map(([k,v])=>'<g:'+k+'>'+xml(v)+'</g:'+k+'>').join('')+'</item>';
 }).join('');
 return '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>'+
  xml(settings.public_name||'G-store')+'</title><link>'+xml(base+'/shop')+'</link><description>Gifts for Mumbai Suburban delivery</description>'+rowsXML+'</channel></rss>';
}
function makeSitemap(rows){return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...Object.keys(info.pages).map(p=>({p})),...Object.keys(staticPages).filter(p=>p!=="/bulk").map(p=>({p})),...rows.filter(seo.eligible).map(p=>({p:href(p),date:p.updated_at?.slice(0,10)}))].map(({p,date})=>'<url><loc>'+XML(base+p)+'</loc>'+(date?'<lastmod>'+XML(date)+'</lastmod>':'')+'</url>').join('')+'</urlset>'}
const jsonScript=o=>JSON.stringify(o).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
function pageHTML(route,rows,settings,ok,query={}){
 if(Object.hasOwn(info.pages,route))return {status:ok?200:503,noindex:!ok,template:info.render(route,settings,base)};
 const live=rows.length>0||settings.sample_mode!==true;
 const list=rows.length?rows:(ok&&!live?CATALOG:[]);
 let status=200, noindex=false, page, body='', schema=null, socialImage=base+'/assets/brand/g-store-social-v2.webp?v=hyphen';
 const product=route.startsWith('/gifts/')?list.find(p=>href(p)===route):null;
 if(product){
  const p=product, real=!!p.cloud; noindex=!seo.eligible(p);page={title:p.seo_title||p.name+' | G-store',description:p.seo_description||p.description,heading:p.name,text:p.description};socialImage=image(p)||socialImage;
  body='<p>'+escape(p.description)+'</p>'+(image(p)?'<img src="'+escape(image(p))+'" width="520" height="390" class="initial-product" alt="'+escape(p.name)+'">':'<p>Product photo unavailable.</p>')+'<p>'+escape(real?'Verified catalog price':'Illustrative sample price')+': ₹'+escape(real?p.price:Math.min(...p.variants.map(v=>v.price)))+'</p>'+(p.contents.length?'<h2>What’s inside</h2><ul>'+p.contents.map(c=>'<li>'+escape(c)+'</li>').join('')+'</ul>':'')+'<a href="/shop">Explore all gifts</a>';
  schema=seo.schema(route,p,settings,base,p.cloud?p.images.map(asset).filter(Boolean):[]);
 }else if(Object.hasOwn(staticPages,route)){
  noindex=route==='/bulk';
  page=staticPages[route];if(route==='/'||route==='/shop'){
   const published=list.filter(p=>!live||seo.eligible(p));
   const message=!ok?'Collection temporarily unavailable.':!live?'Browse our illustrative gift collection while we prepare real inventory.':'';
   body='<p>'+escape(page.text)+'</p>'+(message?'<p>'+message+'</p>':'')+
    (published.length?'<ul>'+published.map(p=>'<li><a href="'+href(p)+'">'+escape(p.name)+'</a><p>'+escape(p.description)+'</p></li>').join('')+'</ul>':'')+
    '<a href="/builder">Build your own gift hamper</a>';
  }else if(seo.isGuide(route)){body=seo.article(route);socialImage=base+seo.cover;}
  else if(route==='/policies'&&live)body=seo.policy;
  else body='<p>'+escape(page.text)+'</p><a href="/shop">Explore gifts</a>';
  body+=seo.answers(route,PACKAGES);
  schema=seo.schema(route,null,settings,base,[],rows);
 }else if(route.startsWith('/gifts/')){status=ok?404:503;noindex=true;page={heading:'Gift not found',title:'Gift not found | G-store',description:'Explore G-store’s gift collection.',text:'This gift may not be available.'};body='<a href="/shop">Explore all gifts</a>'}
 else{noindex=true;const names={'/account':'My account','/admin':'Secure administration','/cart':'Shopping bag','/checkout':'Order request','/track':'Your requests','/wishlist':'Wishlist','/credits':'Gift gallery','/payment':'Payment preview','/complete':'Order preview'};page={title:(names[route]||'Page not found')+' | G-store',description:'G-store gifts and order services.',heading:names[route]||'Page not found',text:'Open G-store to continue.'};if(!names[route])status=404;body='<p>'+escape(page.text)+'</p>'}
 if(route==='/shop'&&!ok)status=503;
 if(route==='/shop'&&Object.keys(query).some(k=>seo.filters.includes(k)))noindex=true;
 const canonical=base+route, title=escape(page.title),description=escape(page.description), robots=noindex?'noindex,nofollow':'index,follow,max-image-preview:large';
 let template=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 template=template.replace(/<title>.*?<\/title>/s,()=>'<title>'+title+'</title>').replace(/<meta name="description" content="[^"]*">/,()=>'<meta name="description" content="'+description+'">').replace(/<meta name="robots" content="[^"]*">/,()=>'<meta name="robots" content="'+robots+'">').replace(/<meta property="og:title" content="[^"]*">/,()=>'<meta property="og:title" content="'+title+'">').replace(/<meta property="og:description" content="[^"]*">/,()=>'<meta property="og:description" content="'+description+'">');
 template=template.replace(/<!--seo:start-->[\s\S]*?<!--seo:end-->/,()=> (route==='/'?verification()+'<link rel="preload" href="/assets/brand/g-store-banner.webp" as="image" imagesrcset="/assets/brand/g-store-banner-480.webp 480w, /assets/brand/g-store-banner-768.webp 768w, /assets/brand/g-store-banner.webp 1024w" imagesizes="(max-width: 760px) 92vw, (max-width: 1500px) 52vw, 770px" fetchpriority="high">':'')+'<link rel="canonical" href="'+escape(canonical)+'"><meta property="og:url" content="'+escape(canonical)+'"><meta property="og:image" content="'+escape(socialImage)+'">'+(schema?'<script type="application/ld+json">'+jsonScript(schema)+'</script>':'')+'');
 template=template.replace(/<main id="main" tabindex="-1">[\s\S]*?<\/main>/,()=>'<main id="main" tabindex="-1"><div class="wrap seo-initial"><h1>'+escape(page.heading)+'</h1>'+body+'</div></main><script id="gstore-initial" type="application/json">'+jsonScript({rows,settings,ok})+'</script>');
 if(seo.isGuide(route))template=template.replace('<meta property="og:type" content="website">','<meta property="og:type" content="article"><meta data-guide property="og:image:width" content="1280"><meta data-guide property="og:image:height" content="720"><meta data-guide property="og:image:alt" content="'+escape(seo.coverAlt)+'">');
 // Links remain crawlable without JavaScript.
 template=template.replace(/href="#(home|shop|builder|story|policies|bulk|track|wishlist|cart|admin|account|credits)"/g,(_,p)=>'href="'+(p==='home'?'/':'/'+p)+'"');
 return {template,status,noindex};
}
module.exports=async(req,res)=>{
 const provided=String(req.query?.route||'/'), route=provided.startsWith('/')?provided:'/'+provided;
 const {rows,settings,ok}=await catalog(Object.hasOwn(info.pages,route));
 if(Object.hasOwn(info.pages,route)){
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.setHeader('Cache-Control',ok?'public, s-maxage=30, stale-while-revalidate=60':'no-store');
  if(!ok){res.setHeader('Retry-After','60');return res.status(503).send('Store information is temporarily unavailable. Please try again shortly.')}
  return res.status(200).send(pageHTML(route,rows,settings,ok).template);
 }
 if(route==='/products.xml'){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Robots-Tag','noindex');
  if(!ok){res.setHeader('Retry-After','120');return res.status(503).send('Please retry shortly.')}
  res.setHeader('Content-Type','application/xml; charset=utf-8');
  return res.status(200).send(merchantFeed(rows,settings));
 }
 if(route==='/sitemap.xml'){if(!ok){res.setHeader('Retry-After','120');return res.status(503).send('Please retry shortly.')}res.setHeader('Content-Type','application/xml; charset=utf-8');res.setHeader('Cache-Control','public, s-maxage=60, stale-while-revalidate=120');return res.status(200).send(makeSitemap(rows))}
 const {template,status,noindex}=pageHTML(route,rows,settings,ok,req.query||{});res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control',noindex||!ok||route.startsWith('/gifts/')||settings.sample_mode!==false?'no-store':'public, s-maxage=15, stale-while-revalidate=30');if(status===503)res.setHeader("Retry-After","120");if(noindex)res.setHeader('X-Robots-Tag','noindex, nofollow');return res.status(status).send(template);
};
module.exports.pageHTML=pageHTML;module.exports.makeSitemap=makeSitemap;
