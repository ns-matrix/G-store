/* Giftoori shared catalog and role-gated admin. The public key is not a secret;
   access is enforced by Postgres RLS and the server-owned admin allowlist. */
(() => {
  const cfg=window.GIFTOORI_CONFIG, key=cfg.key, base=cfg.url.replace(/\/$/,'');
  const SESSION='giftoori.session.v1'; let session=null, refreshTask=null, admin=false, busy=false, error='', ready=false;
  let products=[], jobs=[], requests=[], settings={requests_open:false,public_support:'',delivery_terms:''}, activeSku='', activeJob='', previews=[], customerRequests=[], message='';
  const views=['Front','Front right 45°','Right','Back right 45°','Back','Back left 45°','Left','Front left 45°','Top','Bottom'];
  const urlPath=p=>String(p).split('/').map(encodeURIComponent).join('/');
  const asset=p=>p&&/^[A-Z0-9_-]+\/[a-f0-9-]+\/[a-z0-9_.-]+$/i.test(p)?base+'/storage/v1/object/public/gstore-public/'+urlPath(p):'';
  const isAsset=u=>typeof u==='string'&&u.startsWith(base+'/storage/v1/object/public/gstore-public/')&&/^https:\/\/[a-z0-9.-]+\/storage\/v1\/object\/public\/gstore-public\/[a-z0-9_.\/-]+$/i.test(u)&&!u.includes('..');
  const readSession=()=>{try{return JSON.parse(sessionStorage.getItem(SESSION))}catch{return null}};
  function saveSession(s){session=s;try{s?sessionStorage.setItem(SESSION,JSON.stringify(s)):sessionStorage.removeItem(SESSION)}catch{}}
  session=readSession();
  async function response(r){if(r.ok){if(r.status===204)return null;const t=await r.text();return t?JSON.parse(t):null}let d={};try{d=await r.json()}catch{}throw Error(d.msg||d.message||d.error_description||d.error||'Request failed ('+r.status+')')}
  async function authCall(path,data){if(!key)throw Error('Supabase connection is not configured.');return response(await fetch(base+'/auth/v1/'+path,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(data)}))}
  function accept(data){if(!data.access_token)return false;saveSession({access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Math.floor(Date.now()/1000)+(data.expires_in||3600)});return true}
  async function token(){
    if(!session)throw Error('Sign in first.');
    if(session.expires_at>Math.floor(Date.now()/1000)+45)return session.access_token;
    if(!refreshTask)refreshTask=(async()=>{try{accept(await authCall('token?grant_type=refresh_token',{refresh_token:session.refresh_token}));return session.access_token}catch(e){saveSession(null);admin=false;throw Error('Your session expired. Sign in again.')}finally{refreshTask=null}})();
    return refreshTask;
  }
  async function api(path,{auth=false,method='GET',data,blob,headers={}}={}){
    if(!key)throw Error('Supabase connection is not configured.');
    const h={apikey:key,...headers};if(auth)h.Authorization='Bearer '+await token();if(data!==undefined)h['Content-Type']='application/json';
    return response(await fetch(base+'/rest/v1/'+path,{method,headers:h,body:data===undefined?undefined:JSON.stringify(data),cache:'no-store'}));
  }
  async function upload(bucket,path,blob){
    const r=await fetch(base+'/storage/v1/object/'+bucket+'/'+urlPath(path),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+await token(),'Content-Type':blob.type||'application/octet-stream','x-upsert':'false'},body:blob});await response(r);return path;
  }
  async function download(path){
    const r=await fetch(base+'/storage/v1/object/authenticated/gstore-captures/'+urlPath(path),{headers:{apikey:key,Authorization:'Bearer '+await token()},cache:'no-store'});
    if(!r.ok)throw Error('Private capture could not be read');return r.blob();
  }
  const mapRows=rows=>(rows||[]).map(p=>({...p,cloud:true,photo:asset(p.images[0]),images:p.images.map(asset).filter(Boolean),spin:p.spin_paths.map(asset).filter(Boolean),model:asset(p.model_path),variants:[{sku:p.sku,name:'Standard',price:p.price,stock:p.stock,perishable:p.perishable}]}));
  async function getCatalog(){
    const [rows,conf]=await Promise.all([api('gstore_products?select=*&status=eq.published&verified=eq.true&order=updated_at.desc'),api('gstore_settings?select=*&id=eq.1')]);settings=conf?.[0]||settings;
    return mapRows(rows);
  }
  function setCatalog(rows){
    // Sample products are only shown when the live catalog is empty. Never mix demo and real inventory.
    const old=read('liveCatalog',false);
    window.CloudStore.live=rows.length>0;save('liveCatalog',window.CloudStore.live);
    catalog=rows.length?rows:read('catalog',CATALOG);
    if(old!==window.CloudStore.live){cart=[];coupon='';builder.items=[];selection={variant:'',addons:[],image:0,mode:'studio'};persistCart();save('coupon','')}
    if(window.CloudStore.live){
      cart=cart.filter(l=>l.type==='builder'?l.items.every(s=>variant(s)):!!variant(l.sku));builder.items=builder.items.filter(s=>variant(s));persistCart();
      ADDONS.splice(0,ADDONS.length);coupons=[];
    } else if(!ADDONS.length) ADDONS.push({id:'card',name:'Greeting card',price:99,stock:80},{id:'lights',name:'LED fairy lights',price:149,stock:30},{id:'chocolates',name:'Extra chocolates',price:249,stock:40});
    const ann=document.querySelector('.announcement');if(ann)ann.textContent=window.CloudStore.live?'Make every gift a little more you. · '+(settings.requests_open?'Order requests open — no online payment':'Collection preview · Ordering opens after launch'):'Explore the sample collection · No real orders or payments';
    const bottom=document.querySelector('.footbottom');if(bottom)bottom.lastElementChild.textContent=window.CloudStore.live?'Order requests only; final price and delivery confirmed by the store.':'Preview only. Product photographs and prices are illustrative.';
  }
  async function reloadCatalog(renderNow=true){try{const rows=await getCatalog();ready=true;setCatalog(rows)}catch(e){error=e.message;ready=false;window.CloudStore.live=false;catalog=read('catalog',CATALOG);if(read('liveCatalog',false)){cart=[];persistCart();save('liveCatalog',false)}}if(renderNow)render()}
  async function checkAdmin(){
    admin=false;if(!session)return;
    try{admin=await api('rpc/gstore_is_admin',{method:'POST',auth:true,data:{}})===true}catch(e){error=e.message}
  }
  async function reloadAdmin(){
    await checkAdmin();if(!admin)return;
    [products,jobs,requests]=await Promise.all([
      api('gstore_products?select=*&order=updated_at.desc',{auth:true}),
      api('gstore_capture_jobs?select=*&order=created_at.desc',{auth:true}),
      api('gstore_order_requests?select=*&order=created_at.desc&limit=100',{auth:true})
    ]);
  }
  function clearPreviews(){for(const p of previews)if(p.url)URL.revokeObjectURL(p.url);previews=[]}
  const status=()=>message?'<p class="cloud-message" role="status">'+esc(message)+'</p>':'';
  const authHTML=(what)=>'<div class="panel maxwidth form-stack"><h2>Sign in</h2><p>Use your verified email and password. Customer registration is disabled until authentication is isolated from the existing WACAM application.</p><form id="cloud-signin" class="form-stack"><label>Email<input type="email" name="email" required autocomplete="email"></label><label>Password<input type="password" name="password" required minlength="8" autocomplete="current-password"></label><button class="button" type="submit">Sign in</button></form><p class="form-note">'+esc(what)+'</p>'+status()+'</div>';
  function adminHTML(){
    if(!key)return '<div class="wrap">'+heading('Giftoori administration','Cloud setup is not yet configured.')+demoNote('The shared admin is unavailable until WACAM restoration and migration are completed.')+'</div>';
    if(!session)return '<div class="wrap cloud-admin">'+heading('Giftoori Studio','Secure product and order administration')+authHTML('Only the verified, authorized store administrator can manage products.')+'</div>';
    if(!admin)return '<div class="wrap cloud-admin">'+heading('Restricted administration','This account is not authorized to manage Giftoori.')+status()+'<button class="button secondary" data-cloud="signout">Sign out</button></div>';
    const p=products.find(x=>x.sku===activeSku), j=jobs.find(x=>x.id===activeJob), val=(k,def='')=>esc(p?.[k]??def);
    return '<div class="wrap cloud-admin">'+heading('Giftoori Studio','Manage products, imagery and incoming requests')+
      '<div class="cloud-toolbar"><div><b>Secure admin</b><span class="smalltext muted"> · '+products.length+' products · '+requests.length+' requests</span></div><button class="button secondary small" data-cloud="signout">Sign out</button></div>'+status()+
      '<div class="cloud-grid"><div class="panel form-stack"><div class="cloud-title"><h2>Products</h2><button class="button small" data-cloud="new">New product</button></div>'+
      (products.length?products.map(x=>'<button class="cloud-product '+(x.sku===activeSku?'selected':'')+'" data-cloud="edit" data-sku="'+esc(x.sku)+'">'+(x.images[0]?'<img src="'+esc(asset(x.images[0]))+'" alt="">':'<div class="cloud-placeholder">'+icon('gift')+'</div>')+'<span><b>'+esc(x.name)+'</b><small>'+esc(x.sku)+' · '+esc(x.status)+' · '+rupee(x.price)+'</small></span></button>').join(''):'<p class="muted">No real products yet. Add a verified physical product.</p>')+
      '<h3>Capture reviews</h3>'+(jobs.length?jobs.map(x=>'<button class="cloud-job" data-cloud="review" data-job="'+esc(x.id)+'"><span>'+esc(x.sku)+' — '+esc(x.status)+'</span><small>'+x.captures.length+' files</small></button>').join(''):'<p class="muted smalltext">Capture jobs appear after a draft upload.</p>')+'</div>'+
      '<section class="panel form-stack"><div class="cloud-title"><h2>'+(p?'Edit '+esc(p.sku):'Add a product')+'</h2>'+(p&&p.status==='published'?'<button class="chip" data-cloud="unpublish" data-sku="'+esc(p.sku)+'">Unpublish</button>':'')+'</div><form id="cloud-product" class="form-stack"><div class="cloud-fields"><label>SKU<input name="sku" value="'+val('sku')+'" '+(p?'readonly':'')+' pattern="[A-Z0-9][A-Z0-9_-]{1,39}" required placeholder="GIFT-001"></label><label>Product name<input name="name" value="'+val('name')+'" required maxlength="120"></label><label>URL slug<input name="slug" value="'+val('slug')+'" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="auto-generated if empty"></label><label>Category<select name="category">'+CATEGORIES.map(c=>opt(c.id,c.name,p?.category||'chocolate')).join('')+'</select></label><label>Price (₹)<input name="price" type="number" min="1" max="1000000" required value="'+val('price')+'"></label><label>Available quantity<input name="stock" type="number" min="0" max="100000" required value="'+val('stock','0')+'"></label></div><label>Description<textarea name="description" required minlength="5" maxlength="2000" rows="3">'+val('description')+'</textarea></label><label>Contents (one per line)<textarea name="contents" rows="3">'+esc((p?.contents||[]).join('\n'))+'</textarea></label><label>Occasions (one per line)<textarea name="occasions" rows="2">'+esc((p?.occasions||[]).join('\n'))+'</textarea></label><label class="inline-check"><input type="checkbox" name="perishable" '+(p?.perishable?'checked':'')+'> Perishable item</label><details class="details"><summary>Search engine details</summary><label>SEO title<input name="seo_title" maxlength="70" value="'+val('seo_title')+'"></label><label>SEO description<textarea name="seo_description" maxlength="170">'+val('seo_description')+'</textarea></label></details>'+
      '<h3>Capture real product angles</h3><p class="form-note">Keep the same product, camera height and lighting. Rotate it clockwise in 45° steps on a solid contrasting background. Upload front first; other views are optional. Four or more side views enable a photo spin, not a true mesh.</p><div class="capture-grid">'+views.map((v,i)=>'<label class="capture-slot"><span>'+esc(v)+'</span><input name="view'+i+'" type="file" accept="image/jpeg,image/png,image/webp"></label>').join('')+'</div><label class="inline-check"><input type="checkbox" name="remove_bg" checked> Remove a plain background (review before publishing)</label><label>Optional textured 3D model (.glb, ≤25 MB)<input type="file" name="model" accept=".glb,model/gltf-binary"></label><button class="button" type="submit">Save draft & upload to review</button><p class="form-note">Drafts and originals are private. Saving a published product as a draft temporarily unpublishes it. Publish only after checking real stock, price and image accuracy.</p></form></section></div>'+
      (j?'<section class="panel block-gap form-stack"><h2>Review captured media · '+esc(j.sku)+'</h2><p class="muted">Inspect cutouts and all supplied angles. Only approved cutouts and GLB are copied to public storage.</p><div class="review-grid">'+previews.map(x=>x.url?'<figure><img src="'+esc(x.url)+'" alt="'+esc(x.label)+'"><figcaption>'+esc(x.label)+(x.download?' <a class="link" download="original-photo" href="'+esc(x.url)+'">Download</a>':'')+'</figcaption></figure>':'<figure><div class="cloud-placeholder">'+icon('gift')+'</div><figcaption>'+esc(x.label)+'</figcaption></figure>').join('')+'</div><div class="cloud-toolbar"><button class="button" data-cloud="publish" data-job="'+esc(j.id)+'" '+(j.status==='published'?'disabled':'')+'>Approve & publish</button><button class="button secondary" data-cloud="retake" data-job="'+esc(j.id)+'">Needs retake</button></div></section>':'')+
      '<section class="panel block-gap form-stack"><h2>Store launch controls</h2><form id="cloud-settings" class="form-stack"><label>Public support contact<input name="public_support" maxlength="200" value="'+esc(settings.public_support)+'" placeholder="Business email or phone approved for public use"></label><label>Delivery and request terms<textarea name="delivery_terms" rows="4" maxlength="2000">'+esc(settings.delivery_terms)+'</textarea></label><label class="inline-check"><input type="checkbox" name="requests_open" '+(settings.requests_open?'checked':'')+' '+(settings.customer_auth_ready?'':'disabled')+'> Accept verified customer order requests (no payment)</label><button class="button secondary">Save settings</button></form><p class="form-note">Customer registration is locked because WACAM creates CRM accounts for new users. Isolate customer authentication before opening requests; confirm business contact, privacy/returns and delivery coverage. This is a request-for-quote flow, not paid checkout.</p></section>'+
      '<section class="panel block-gap form-stack"><h2>Order requests</h2>'+(requests.length?requests.map(r=>'<div class="cloud-request"><div><b>'+esc(r.id.slice(0,8))+'</b> · '+esc(r.email)+' · '+esc(r.pin)+'<p>'+r.items.map(i=>esc(i.name)+' × '+i.qty).join(' · ')+' · '+rupee(r.subtotal)+'</p><p>'+esc(r.note)+'</p></div><label>Status<select data-cloud-request="'+esc(r.id)+'">'+['received','reviewing','quoted','cancelled','closed'].map(s=>opt(s,s,r.status)).join('')+'</select></label></div>').join(''):'<p class="muted">No real order requests yet.</p>')+'</section></div>';
  }
  function requestHTML(){
    if(!window.CloudStore.live)return checkoutPage();
    if(!cart.length)return cartPage();
    if(!settings.requests_open)return '<div class="wrap">'+heading('Order requests are not open','Our collection is available to explore. Ordering will open once delivery and support are confirmed.')+'<a class="button" href="#shop">Keep exploring</a></div>';
    if(!session)return '<div class="wrap">'+heading('Request your gift','Sign in to submit a private request to the store.')+authHTML('Your verified account is used to track your requests. No online payment is collected.')+'</div>';
    return '<div class="wrap">'+heading('Request your gift','The store confirms availability, packaging, shipping and final price before payment.')+'<form id="cloud-order" class="panel maxwidth form-stack"><label>Delivery PIN<input name="pin" required pattern="[0-9]{6}" maxlength="6" inputmode="numeric"></label><label>Gift note / packaging request<textarea name="note" maxlength="350" rows="4"></textarea></label><p class="smalltext muted">Your verified email and PIN will be shared with the store for this request. No full address, payment or phone is collected here.</p><p>'+esc(settings.delivery_terms)+'</p><label class="inline-check"><input type="checkbox" required name="consent"> I agree to share these request details with Giftoori.</label><button class="button">Submit order request</button>'+status()+'</form><a class="link" href="#track">View my requests</a></div>';
  }
  function trackHTML(){
    if(!window.CloudStore.live)return trackingPage(new URLSearchParams());
    return '<div class="wrap">'+heading('Your order requests','Track quote and fulfilment discussions with the store.')+(session?'<div class="panel form-stack maxwidth">'+status()+(customerRequests.length?customerRequests.map(r=>'<div class="cloud-request"><div><b>'+esc(r.id.slice(0,8))+'</b><p>'+esc(r.status)+' · Product subtotal '+rupee(r.subtotal)+'</p><p>'+r.items.map(i=>esc(i.name)+' × '+i.qty).join(' · ')+'</p></div></div>').join(''):'<p>No order requests loaded.</p>')+'<button class="button secondary" data-cloud="track">Load my requests</button><button class="chip" data-cloud="signout">Sign out</button></div>':authHTML('Sign in to see only your own requests.'))+'</div>';
  }
  async function processImage(file,remove){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024||!file.size)throw Error('Use JPEG, PNG or WebP photos under 8 MB.');
    const bmp=await createImageBitmap(file), c=document.createElement('canvas');let scale=Math.min(1,1400/Math.max(bmp.width,bmp.height));c.width=Math.max(1,Math.round(bmp.width*scale));c.height=Math.max(1,Math.round(bmp.height*scale));c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close();
    let out=c;if(remove&&removePlainBackground(c,40))out=trimTransparentCanvas(c);
    return new Promise((resolve,reject)=>out.toBlob(b=>b?resolve(b):reject(Error('Image conversion failed')),'image/webp',.92));
  }
  async function saveProduct(f){
    const fd=new FormData(f), str=k=>String(fd.get(k)||'').trim(), sku=str('sku').toUpperCase(), slug=str('slug')||str('name').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
    const old=products.find(p=>p.sku===sku);
    if(!slug||!str('name'))throw Error('Provide a valid product name and URL slug.');
    const files=views.map((label,i)=>({label,i,file:fd.get('view'+i)})).filter(x=>x.file?.size);
    if(files.length&&!files.some(x=>x.i===0))throw Error('Include a front photograph when uploading new angles.');
    const model=fd.get('model');if(!old&&!files.length)throw Error('A new product needs a front photograph.');
    const processed=[];for(const x of files)processed.push({...x,cut:await processImage(x.file,fd.has('remove_bg'))});
    const glb=model?.size?await validateGLB(model):null;
    const row={sku,slug,name:str('name'),description:str('description'),category:str('category'),contents:str('contents').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),occasions:str('occasions').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),price:+str('price'),stock:+str('stock'),perishable:fd.has('perishable'),seo_title:str('seo_title'),seo_description:str('seo_description'),status:'draft',verified:false,updated_at:new Date().toISOString()};
    if(old)await api('gstore_products?sku=eq.'+encodeURIComponent(sku),{auth:true,method:'PATCH',data:row});else await api('gstore_products',{auth:true,method:'POST',data:{...row,images:[],spin_paths:[],model_path:null},headers:{Prefer:'return=minimal'}});
    const id=crypto.randomUUID(), prefix=sku+'/'+id+'/', captures=[];
    for(const x of processed){const ext=x.file.type.split('/')[1].replace('jpeg','jpg'), original=await upload('gstore-captures',prefix+'original-'+x.i+'.'+ext,x.file), cutout=await upload('gstore-captures',prefix+'cutout-'+x.i+'.webp',x.cut);captures.push({label:x.label,index:x.i,original,cutout})}
    if(glb)captures.push({label:'Textured GLB model',model:await upload('gstore-captures',prefix+'model.glb',glb)});
    // Metadata-only edits still have a review step.
    await api('gstore_capture_jobs',{auth:true,method:'POST',data:{id,sku,captures,status:'review'}});
    activeSku=sku;await reloadAdmin();await reviewJob(id);await reloadCatalog(false);message='Draft saved. Inspect the files and approve publication.';
  }
  async function reviewJob(id){
    clearPreviews();activeJob=id;const job=jobs.find(j=>j.id===id);if(!job)return;activeSku=job.sku;
    for(const c of job.captures){if(c.cutout){const [original,b]=await Promise.all([download(c.original),download(c.cutout)]);previews.push({url:URL.createObjectURL(original),label:c.label+' · original',download:true},{url:URL.createObjectURL(b),label:c.label+' · cutout'})}else previews.push({label:c.label})}
  }
  async function publishJob(id){
    const job=jobs.find(j=>j.id===id), p=products.find(x=>x.sku===job?.sku);if(!p||job.status==='published')throw Error('Select a reviewable draft.');
    if(!confirm('Confirm that you own or have permission to use these photos, the product and price are verified, and the photo cutouts accurately show the real item. Publish to the public store?'))return;
    const prefix=p.sku+'/'+crypto.randomUUID()+'/', images=[], spin=[];let model=p.model_path;
    for(const c of [...job.captures].sort((a,b)=>(a.index??99)-(b.index??99))){
      if(c.cutout){let blob=await download(c.cutout);if(blob.type!=='image/webp')blob=new Blob([blob],{type:'image/webp'});const path=await upload('gstore-public',prefix+'view-'+c.index+'.webp',blob);images.push(path);if(c.index<8)spin.push(path)}
      else if(c.model){const b=await download(c.model);const checked=await validateGLB(new File([b],'model.glb',{type:'model/gltf-binary'}));model=await upload('gstore-public',prefix+'model.glb',checked)}
    }
    if(!images.length&&!p.images.length)throw Error('A front product image is required to publish.');
    await api('gstore_products?sku=eq.'+encodeURIComponent(p.sku),{auth:true,method:'PATCH',data:{images:images.length?images:p.images,spin_paths:images.length?(spin.length>=4?spin:[]):p.spin_paths,model_path:model,status:'published',verified:true,updated_at:new Date().toISOString()}});
    await api('gstore_capture_jobs?id=eq.'+id,{auth:true,method:'PATCH',data:{status:'published'}});
    await reloadAdmin();await reloadCatalog(false);clearPreviews();activeJob='';message='Product published across all devices.';
  }
  async function signout(){try{if(session)await fetch(base+'/auth/v1/logout',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+await token()}})}catch{}saveSession(null);admin=false;products=[];jobs=[];requests=[];customerRequests=[];activeSku='';activeJob='';clearPreviews();message='Signed out.'}
  async function loadTracking(){customerRequests=await api('gstore_order_requests?select=id,items,subtotal,status,created_at&order=created_at.desc&limit=50',{auth:true})}
  async function run(f){if(busy)return;busy=true;message='Working…';const controls=[...document.querySelectorAll('[data-cloud],form[id^=cloud-] button')];controls.forEach(b=>b.disabled=true); const msg=document.querySelector('.cloud-message');if(msg)msg.textContent=message;try{await f()}catch(e){message=e.message||'Request failed.'}finally{busy=false;controls.forEach(b=>b.disabled=false);render()}}
  document.addEventListener('submit',e=>{
    const f=e.target;if(!f.id?.startsWith('cloud-'))return;e.preventDefault();e.stopImmediatePropagation();
    if(f.id==='cloud-signin')run(async()=>{const data=Object.fromEntries(new FormData(f));const result=await authCall('token?grant_type=password',{email:data.email.trim(),password:data.password});if(!accept(result)){message='Check your inbox and confirm your email, then return here and sign in.';return}await reloadAdmin();if(parse().page==='track')await loadTracking();message='Signed in.'});
    else if(f.id==='cloud-product')run(()=>saveProduct(f));
    else if(f.id==='cloud-settings')run(async()=>{const d=Object.fromEntries(new FormData(f));if(d.requests_open&&!confirm('Open private order requests to verified customers? No payments are handled.')){message='Settings not changed.';return}await api('gstore_settings?id=eq.1',{auth:true,method:'PATCH',data:{public_support:d.public_support.trim(),delivery_terms:d.delivery_terms.trim(),requests_open:!!d.requests_open}});await reloadCatalog(false);message='Launch settings saved.'});
    else if(f.id==='cloud-order')run(async()=>{const d=Object.fromEntries(new FormData(f));let items=[],pack=[];for(const l of cart){if(l.type==='builder'){pack.push(l.package+' packaging × '+l.qty);for(const sku of l.items)items.push({sku,qty:l.qty})}else items.push({sku:l.sku,qty:l.qty})}const note=[d.note,...pack].filter(Boolean).join('\n');const signature=JSON.stringify({items,pin:d.pin,note});let existing;try{existing=JSON.parse(sessionStorage.getItem('giftoori.last-request')||'null')}catch{}const p_key=existing?.signature===signature?existing.key:crypto.randomUUID();sessionStorage.setItem('giftoori.last-request',JSON.stringify({signature,key:p_key}));const id=await api('rpc/gstore_create_request',{auth:true,method:'POST',data:{p_key,p_items:items,p_pin:d.pin,p_note:note}});cart=[];persistCart();sessionStorage.removeItem('giftoori.last-request');await loadTracking();message='Request received: '+id.slice(0,8)+'. No payment was collected.';nav('track')});
  },true);
  document.addEventListener('click',e=>{const b=e.target.closest('[data-cloud]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();switch(b.dataset.cloud){
    case 'new':activeSku='';activeJob='';clearPreviews();message='';render();break;
    case 'edit':activeSku=b.dataset.sku;activeJob='';clearPreviews();message='';render();break;
    case 'review':run(async()=>{await reviewJob(b.dataset.job);message='Review the actual images below.'});break;
    case 'publish':run(()=>publishJob(b.dataset.job));break;
    case 'retake':run(async()=>{await api('gstore_capture_jobs?id=eq.'+b.dataset.job,{auth:true,method:'PATCH',data:{status:'needs_retake'}});await reloadAdmin();message='Capture marked for retake.'});break;
    case 'unpublish':if(confirm('Remove this product from the public catalog?'))run(async()=>{await api('gstore_products?sku=eq.'+encodeURIComponent(b.dataset.sku),{auth:true,method:'PATCH',data:{status:'draft',verified:false}});await reloadAdmin();await reloadCatalog(false);message='Product unpublished.'});break;
    case 'signout':run(signout);break;
    case 'track':run(async()=>{await loadTracking();message='Requests refreshed.'});break;
    }},true);
  document.addEventListener('change',e=>{const el=e.target;if(el.matches('[data-cloud-request]'))run(async()=>{await api('gstore_order_requests?id=eq.'+el.dataset.cloudRequest,{auth:true,method:'PATCH',data:{status:el.value}});await reloadAdmin();message='Request status updated.'})},true);
  // SHA-free product photos come from an explicitly constrained storage origin, not arbitrary submitted URLs.
  window.CloudStore={asset,isAsset,adminHTML,requestHTML,trackHTML,live:false,booted:false,get ready(){return ready},get settings(){return settings},hydrate(){try{const raw=JSON.parse(document.getElementById('gstore-initial')?.textContent||'null');if(raw?.ok){settings=raw.settings||settings;setCatalog(mapRows(raw.rows));ready=true}}catch{}},async boot(){
    if(window.CloudStore.booted)return;window.CloudStore.booted=true;const needRender=!ready||!!session;if(!ready)await reloadCatalog(false);
    if(session){try{await reloadAdmin();if(parse().page==='track')await loadTracking()}catch(e){message=e.message}}
    if(needRender)render();
  }};
})();
