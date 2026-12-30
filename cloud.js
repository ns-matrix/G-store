/* G-store shared catalog and role-gated admin. The public key is not a secret;
   access is enforced by Postgres RLS and the server-owned admin allowlist. */
(() => {
  const cfg=window.GSTORE_CONFIG, key=cfg.key, base=cfg.url.replace(/\/$/,'');
  const SESSION='giftoori.session.v1'; let session=null, refreshTask=null, admin=false, busy=false, error='', ready=false;
  let products=[], jobs=[], requests=[], settings={requests_open:false,public_support:'',delivery_terms:''}, activeSku='', activeJob='', previews=[], customerRequests=[], customerOrders=[], message='', authMode='signin', currentUser=null, customerAccount=null, recoveryToken=null,authEmail='',authName='';
  const views=['Front','Front right 45°','Right','Back right 45°','Back','Back left 45°','Left','Front left 45°','Top','Bottom'];
  const urlPath=p=>String(p).split('/').map(encodeURIComponent).join('/');
  const asset=p=>p&&/^[A-Z0-9_-]+\/[a-f0-9-]+\/[a-z0-9_.-]+$/i.test(p)?base+'/storage/v1/object/public/gstore-public/'+urlPath(p):'';
  const isAsset=u=>typeof u==='string'&&u.startsWith(base+'/storage/v1/object/public/gstore-public/')&&/^https:\/\/[a-z0-9.-]+\/storage\/v1\/object\/public\/gstore-public\/[a-z0-9_.\/-]+$/i.test(u)&&!u.includes('..');
  const CUSTOMER_SESSION='gstore.customer.session.v2';
  let persistent=false,linkSession=null;
  function readCustomer(){
    try{return JSON.parse(localStorage.getItem(CUSTOMER_SESSION))}catch{return null}
  }
  try{session=JSON.parse(sessionStorage.getItem(SESSION))}catch{}
  if(!session){session=readCustomer();persistent=!!session}
  function saveSession(next){
    session=next;
    try{
      if(persistent){
        if(next)localStorage.setItem(CUSTOMER_SESSION,JSON.stringify(next));
        else localStorage.removeItem(CUSTOMER_SESSION);
      }
      if(!next||persistent)sessionStorage.removeItem(SESSION);
      else sessionStorage.setItem(SESSION,JSON.stringify(next));
    }catch{if(next)message='Browser storage unavailable. Sign in again after closing this page.'}
    if(!next)persistent=false;
  }
  function rememberCustomer(){
    if(!session||admin||!currentUser?.email_confirmed_at||!customerAccount?.verified_at)return;
    persistent=true;saveSession(session);
  }
  window.addEventListener('storage',event=>{
    if(event.key!==CUSTOMER_SESSION)return;
    if(!session&&authMode==='verify-code'&&event.newValue){location.reload();return}
    if(!persistent)return;
    const next=readCustomer();
    if(next&&next.userId===session?.userId)session=next;
    else location.reload();
  });
  if(location.pathname.replace(/\/$/,'')==='/account'){
    const callback=new URLSearchParams(location.hash.slice(1));
    const query=new URLSearchParams(location.search);
    if(callback.has('access_token')||callback.has('error')||callback.has('error_code')){
      // Remove secrets from the address bar immediately. Recovery credentials stay in memory,
      // never in local/session storage, and cannot be used as a regular seller/customer session.
      history.replaceState(null,'',location.pathname+location.search);
      if(query.get('recovery')==='1'&&callback.get('type')==='recovery'&&callback.get('access_token')&&!callback.has('error')&&!callback.has('error_code')){
        saveSession(null);recoveryToken=callback.get('access_token');authMode='reset';message='Choose a new password for your G-store account.';
      }else if(!session&&query.get('confirmed')==='1'&&['signup','magiclink','email'].includes(callback.get('type'))&&callback.get('access_token')&&callback.get('refresh_token')&&!callback.has('error')){
        linkSession=Object.fromEntries(callback);
      }else message=callback.has('error')||callback.has('error_code')||query.has('recovery')?'The authentication link is invalid or expired. Request a new email.':'Email confirmation completed. Use your password or request a fresh email code.';
    }else if(query.has('confirmed'))message='If you confirmed your email, sign in with your password or request a fresh code.';
    else if(query.has('recovery'))message='Open the password reset link from your email or request a new one.';

  }

  async function response(r){if(r.ok){if(r.status===204)return null;const t=await r.text();return t?JSON.parse(t):null}let d={};try{d=await r.json()}catch{}throw Object.assign(Error(d.msg||d.message||d.error_description||d.error||'Request failed ('+r.status+')'),{status:r.status})}
  async function authCall(path,data){if(!key)throw Error('Supabase connection is not configured.');return response(await fetch(base+'/auth/v1/'+path,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(data)}))}
  function accept(data){if(!data.access_token)return false;saveSession({userId:data.user?.id||session?.userId,access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Math.floor(Date.now()/1000)+Number(data.expires_in||3600)});return true}
  function clearAuthState(){trackingLoadedFor='';trackingError=false;lastChecked=0;recentRequests.clear();openFor='';trackingVersion++;saveSession(null);admin=false;currentUser=null;customerAccount=null;products=[];jobs=[];requests=[];customerRequests=[];customerOrders=[];clearPreviews();window.SellerPanel?.clear()}
  function isInvalidSession(e){return /session not found|session_not_found|invalid jwt|jwt expired|token has expired/i.test(String(e?.message||e))}
  async function token(){
    if(!session)throw Error('Sign in first.');
    if(session.expires_at>Math.floor(Date.now()/1000)+45)return session.access_token;
    if(!refreshTask){
      const initial=session;
      const renew=async()=>{
        if(persistent)session=readCustomer();
        if(!session||session.userId!==initial.userId)throw Error('Sign in again.');
        if(session.expires_at>Date.now()/1000+45)return session.access_token;
        const before=session;
        try{
          const data=await authCall('token?grant_type=refresh_token',{refresh_token:before.refresh_token});
          if(session!==before||!accept(data))throw Error('Session changed. Reload this page.');
          return session.access_token;
        }catch(e){
          if(session===before&&[400,401,403].includes(e.status)){clearAuthState();throw Error('Your session expired. Sign in again.')}
          throw e;
        }
      };
      refreshTask=(persistent&&navigator.locks?navigator.locks.request(CUSTOMER_SESSION,renew):renew()).finally(()=>{refreshTask=null});
    }
    return refreshTask;
  }
  async function api(path,{auth=false,method='GET',data,blob,headers={}}={}){
    if(!key)throw Error('Supabase connection is not configured.');
    const h={apikey:key,...headers};if(auth)h.Authorization='Bearer '+await token();if(data!==undefined)h['Content-Type']='application/json';
    try{return await response(await fetch(base+'/rest/v1/'+path,{method,headers:h,body:data===undefined?undefined:JSON.stringify(data),cache:'no-store'}))}catch(e){if(auth&&isInvalidSession(e)){clearAuthState();throw Error('Your session expired. Sign in again.')}throw e}
  }
  async function upload(bucket,path,blob){
    const r=await fetch(base+'/storage/v1/object/'+bucket+'/'+urlPath(path),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+await token(),'Content-Type':blob.type||'application/octet-stream','x-upsert':'false'},body:blob});await response(r);return path;
  }
  async function download(path){
    const r=await fetch(base+'/storage/v1/object/authenticated/gstore-captures/'+urlPath(path),{headers:{apikey:key,Authorization:'Bearer '+await token()},cache:'no-store'});
    if(!r.ok)throw Error('Private capture could not be read');return r.blob();
  }
  const mapRows=rows=>publicListings(rows).map(p=>({...p,cloud:true,photo:p.images.map(asset).find(Boolean)||null,images:p.images.map(asset).filter(Boolean),spin:p.spin_paths.map(asset).filter(Boolean),model:asset(p.model_path),variants:[{sku:p.sku,name:'Standard',price:p.price,stock:p.stock,perishable:p.perishable}]}));
  async function getCatalog(){
    const [rows,conf]=await Promise.all([api('gstore_products?select=*&status=eq.published&verified=eq.true&order=updated_at.desc'),api('gstore_settings?select=*&id=eq.1')]);if(conf?.length!==1)throw Error('Store settings unavailable.');settings=conf[0];
    return mapRows(rows);
  }
  let stopNotices=()=>{};
  function startNotices(bar,rows){
    stopNotices();
    if(!bar||!window.CloudStore.live||!settings.requests_open||settings.delivery_configured===false)return;
    const slides=[{text:bar.textContent}];
    for(const [key,label] of Object.entries({featured:'Spotlight',offer:'Offer',latest:'New arrivals',trending:'Trending',sale:'Sale'})){
      const n=settings.store_notices?.[key];
      if(!n?.text||n.sku&&!rows.some(p=>p.sku===n.sku&&p.stock>0))continue;
      slides.push({text:label+' · '+n.text,url:n.sku?link('product',{sku:n.sku}):link('shop')});
    }
    if(slides.length===1)return;
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    let index=0,timer,paused=motion.matches,hover=false;
    const track=document.createElement('div');
    track.className='notice-track';
    const controls=document.createElement('div');controls.className='notice-controls';
    const buttons=['Previous announcement','Pause announcements','Next announcement'].map((name,i)=>{
      const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',name);
      b.textContent=['‹','Ⅱ','›'][i];controls.append(b);return b;
    });
    const items=slides.map(({text,url})=>{
      const el=document.createElement(url?'a':'span');el.textContent=text;
      if(url)el.href=url;
      track.append(el);return el;
    });
    function show(delta){
      index=(index+delta+items.length)%items.length;
      items.forEach((el,i)=>{el.classList.toggle('is-current',i===index);el.inert=i!==index});
    }
    function schedule(){
      clearInterval(timer);
      if(!paused&&(!hover||buttons[1]===document.activeElement)&&(!bar.contains(document.activeElement)||buttons[1]===document.activeElement)&&!document.hidden)timer=setInterval(()=>show(1),6000);
    }
    function pause(value){
      paused=value;buttons[1].textContent=value?'▶':'Ⅱ';
      buttons[1].setAttribute('aria-label',value?'Play announcements':'Pause announcements');
      track.setAttribute('aria-live',paused?'polite':'off');schedule();
    }
    buttons[0].onclick=()=>{pause(true);show(-1)};
    buttons[2].onclick=()=>{pause(true);show(1)};
    buttons[1].onclick=()=>pause(!paused);
    bar.replaceChildren(track,controls);bar.classList.add('notice-bar');
    bar.onmouseenter=()=>{hover=true;schedule()};bar.onmouseleave=()=>{hover=false;schedule()};
    bar.onfocusin=schedule;bar.onfocusout=()=>queueMicrotask(schedule);
    document.addEventListener('visibilitychange',schedule);
    show(0);pause(paused);
    stopNotices=()=>{
      clearInterval(timer);document.removeEventListener('visibilitychange',schedule);
      bar.onmouseenter=bar.onmouseleave=bar.onfocusin=bar.onfocusout=null;
      bar.classList.remove('notice-bar');stopNotices=()=>{};
    };
  }
  function setCatalog(rows){
    // A durable server flag retires samples on the first verified publication.
    const old=read('liveCatalog',null);
    window.CloudStore.live=rows.length>0||settings.sample_mode!==true;
    catalog=window.CloudStore.live?rows:clone(CATALOG);
    const scope=window.CloudStore.live?'live.':'sample.';
    if(basketScope!==scope){
      // Copy legacy choices only into the matching mode. Leave original keys intact.
      basketScope='';
      for(const key of ['cart','wishlist','coupon']){
        const legacy=read(key,null);
        if(old===window.CloudStore.live&&legacy!==null&&read(scope+key,null)===null)
          save(scope+key,legacy);
      }
      basketScope=scope;
      cart=read('cart',[]);wish=read('wishlist',[]);coupon=read('coupon','');
      builder.items=[];selection={variant:'',addons:[],image:0,mode:'auto'};
    }
    if(window.CloudStore.live){
      cart=cart.filter(l=>l.type==='builder'?l.items.every(s=>variant(s)):!!variant(l.sku));builder.items=builder.items.filter(s=>variant(s));updateCounts();
      ADDONS.splice(0,ADDONS.length);coupons=[];
    } else if(!ADDONS.length) ADDONS.push({id:'card',name:'Greeting card',price:99,stock:80},{id:'lights',name:'LED fairy lights',price:149,stock:30},{id:'chocolates',name:'Extra chocolates',price:249,stock:40});
    const ann=document.querySelector('.announcement');if(ann)ann.textContent=window.CloudStore.live?(settings.requests_open?(settings.delivery_configured===false?'Delivery setup pending':'Delivery in Mumbai Suburban'):'Preview only · Ordering opens after launch'):'Sample gifts · No real orders or payments';
    startNotices(ann,rows);
    const bottom=document.querySelector('.footbottom');if(bottom)bottom.lastElementChild.textContent=window.CloudStore.live?'Prices and delivery confirmed before payment.':'Preview only. Product photographs and prices are illustrative.';
  }
  async function reloadCatalog(renderNow=true){try{const rows=await getCatalog();ready=true;error='';setCatalog(rows)}catch(e){error=e.message;ready=false;settings.requests_open=false;if(!catalog.some(p=>p.cloud)){window.CloudStore.live=true;catalog=[];settings.requests_open=false;}stopNotices();const ann=document.querySelector('.announcement');if(ann)ann.textContent='Collection temporarily unavailable · Please try again shortly'}if(renderNow)render()}
  async function getUser(){if(!session){currentUser=null;customerAccount=null;return;}try{currentUser=await response(await fetch(base+'/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+await token()},cache:'no-store'}))}catch(e){if(isInvalidSession(e)){clearAuthState();throw Error('Your session expired. Sign in again.')}throw e}}
  async function loadAccount(){await getUser();if(!currentUser?.id||admin){customerAccount=null;return}const a=await api('gstore_customer_accounts?select=display_name,email,verified_at,created_at,marketing_opt_in,marketing_updated_at,delivery_pin,delivery_recipient,delivery_phone,delivery_address,delivery_city,delivery_state,delivery_lat,delivery_lng&user_id=eq.'+encodeURIComponent(currentUser.id),{auth:true});customerAccount=a?.[0]||null;}
  async function checkAdmin(){
    admin=false;if(!session)return;
    try{admin=await api('rpc/gstore_is_admin',{method:'POST',auth:true,data:{}})===true}catch(e){error=e.message}
  }
  async function reloadAdmin(){
    await checkAdmin();if(!admin){products=[];jobs=[];requests=[];clearPreviews();window.SellerPanel?.clear();return;}
    [products,jobs,requests]=await Promise.all([
      api('gstore_products?select=*&order=updated_at.desc',{auth:true}),
      api('gstore_capture_jobs?select=*&order=created_at.desc',{auth:true}),
      api('gstore_order_requests?select=*&order=created_at.desc&limit=100',{auth:true})
    ]);
    await window.SellerPanel?.refresh((path,opts={})=>api(path,{...opts,auth:true}));
  }
  function clearPreviews(){for(const p of previews)if(p.url)URL.revokeObjectURL(p.url);previews=[]}
  const status=()=>'<p class="cloud-message" role="status" aria-live="polite" '+(message?'':'hidden')+'>'+esc(message)+'</p>';
  const emailField=(login=false)=>'<label>Email address<input name="email" type="email" required maxlength="320" autocomplete="'+(login?'username':'email')+'" inputmode="email" autocapitalize="none" spellcheck="false" value="'+esc(authEmail)+'" placeholder="you@example.com"></label>';
  const passwordField=(name,label,mode)=>'<label>'+label+'<span class="password-field"><input name="'+name+'" type="password" required '+(mode==='new-password'?'minlength="8" maxlength="128" ':'')+'autocomplete="'+mode+'"><button type="button" class="password-toggle" data-cloud="toggle-password" aria-label="Show '+label.toLowerCase()+'" aria-pressed="false">'+GStoreIcon('eye')+'</button></span></label>';
  let googleEnabled=false;
  const googleKey='gstore.google.verifier';
  const googleButton=()=>googleEnabled?'<button type="button" class="button secondary" data-cloud="google">Continue with Google</button>':'';
  const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  async function googleStart(){
    const verifier=base64url(crypto.getRandomValues(new Uint8Array(48)));
    const challenge=base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    sessionStorage.setItem(googleKey,verifier);
    const query=new URLSearchParams({provider:'google',redirect_to:cfg.origin+'/account?confirmed=1',code_challenge:challenge,code_challenge_method:'s256'});
    location.assign(base+'/auth/v1/authorize?'+query);
  }
  async function googleReturn(){
    const url=new URL(location.href),code=url.searchParams.get('code');
    if(!code||url.pathname!=='/account'||session)return;
    history.replaceState(null,'','/account');
    try{
      const code_verifier=sessionStorage.getItem(googleKey);
      sessionStorage.removeItem(googleKey);
      if(!code_verifier)throw Error();
      const result=await authCall('token?grant_type=pkce',{auth_code:code,code_verifier});
      if(!result.user?.email_confirmed_at||!result.user?.app_metadata?.providers?.includes('google')||!accept(result))throw Error();
      const seller=await api('rpc/gstore_is_admin',{method:'POST',auth:true,data:{}});
      if(seller!==false)throw Error();
      message='Signed in.';
    }catch{clearAuthState();message='Google sign-in did not finish. Try again or use an email code.'}
  }
  const authHTML=(what,customer=false,standalone=false)=>{
    const canRegister=customer&&settings.customer_auth_ready;
    const tag=standalone?'h1':'h2';
    const wrap=(title,desc,form,actions)=>'<div class="panel maxwidth form-stack auth-panel"><'+tag+'>'+esc(title)+'</'+tag+'>'+(desc?'<p>'+esc(desc)+'</p>':'')+(canRegister&&['signin','signup'].includes(authMode)?googleButton():'')+form+status()+'<div class="auth-actions">'+actions+'</div></div>';
    const back='<button type="button" class="button secondary" data-cloud="auth-signin">Back to sign in</button>';
    if(canRegister&&authMode==='email-code')return wrap('Sign in by email','We’ll email a one-time code. New buyers get a free account.','<form id="cloud-code-send" class="form-stack">'+emailField()+'<button type="submit" class="button">Email me a code</button></form>',back);
    if(canRegister&&authMode==='verify-code')return wrap('Check your email','Enter the latest code sent to '+esc(authEmail)+' or open the verification link in your email.','<form id="cloud-code-verify" class="form-stack"><label>One-time email code<input name="code" type="text" required autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6,10}" maxlength="10" autofocus></label><button class="button">Verify and sign in</button></form>','<div class="code-actions"><button type="button" data-cloud="auth-code">Change email</button><button type="button" data-cloud="resend-code">Resend code</button></div>'+back);
    if(customer&&authMode==='reset'&&recoveryToken)return wrap('Choose a new password','Use at least 8 characters. Don’t reuse another password.','<form id="cloud-reset" class="form-stack">'+passwordField('password','New password','new-password')+passwordField('confirm','Confirm new password','new-password')+'<button class="button" type="submit">Update password</button></form>',back);
    if(customer&&authMode==='forgot')return wrap('Reset your password','Enter your email. We will send a secure recovery link if your account is eligible.','<form id="cloud-forgot" class="form-stack">'+emailField()+'<button class="button" type="submit">Send reset link</button></form>',back);
    if(canRegister&&authMode==='signup')return wrap('Create your account','Save delivery details and track orders.','<form id="cloud-signup" class="form-stack"><label>Full name<input type="text" name="name" required maxlength="120" autocomplete="name" value="'+esc(authName)+'" placeholder="Your name"></label>'+emailField()+passwordField('password','Password','new-password')+'<p class="form-note">Use at least 8 characters. Verify by email code or link. You’ll stay signed in on this browser. <a href="#policies" class="link">Privacy & support</a></p><button class="button" type="submit">Send verification email</button></form>','<button class="button secondary" data-cloud="auth-signin">Already have an account? Sign in</button>');
    if(canRegister&&authMode==='resend')return wrap('Resend verification','Check your inbox and spam folder for the confirmation email.','<form id="cloud-resend" class="form-stack">'+emailField()+'<button class="button" type="submit">Resend confirmation</button></form>',back);
    return wrap(customer?(standalone?'Sign in to G-store':'Sign in'):'Seller sign-in','','<form id="cloud-signin" class="form-stack">'+emailField(true)+passwordField('password','Password','current-password')+'<button class="button" type="submit">Sign in</button></form>'+(what?'<p class="form-note">'+esc(what)+'</p>':''),(canRegister?'<button type="button" class="button secondary" data-cloud="auth-code">Use an email code</button><button type="button" class="chip" data-cloud="auth-signup">Create account</button><button type="button" class="chip" data-cloud="auth-resend">Resend email</button>':'')+(customer?'<button type="button" class="chip" data-cloud="auth-forgot">Forgot password?</button>':''));
  };
  function accountHTML(){
    if(!session)return '<div class="wrap"><div class="account-entry"><aside class="account-aside"><img src="/assets/brand/g-store-gold-v2.webp" width="86" height="86" alt=""><strong class="account-intro">My account</strong><p>Manage delivery details, track orders and choose which offers to receive.</p><a href="#shop">Shop gifts</a></aside><div class="account-entry-main">'+authHTML(parse().q?.get('email')==='preferences'?'Sign in to manage your optional email updates.':settings.customer_auth_ready?'':'Registration is temporarily unavailable.',true,true)+'</div></div></div>';
    const name=customerAccount?.display_name||'Your account',email=customerAccount?.email||currentUser?.email||'', verified=!!customerAccount?.verified_at;
    const a=customerAccount||{};
    const address=[a.delivery_address,a.delivery_city,a.delivery_state,a.delivery_pin].filter(Boolean).map(esc).join(', ');
    const edit=(label,body,open=false)=>'<details class="edit-record"'+(open?' open':'')+'><summary>'+label+'</summary>'+body+'</details>';
    const cancel='<button type="button" class="cancel-record" data-cloud="cancel-edit">Cancel</button>';
    const profile=verified?edit(address?'Edit details':'Add details',
      '<form id="cloud-profile" class="form-stack"><label>Full name<input name="name" autocomplete="name" required maxlength="120" value="'+esc(a.display_name||'')+'"></label><h3>Delivery address</h3>'+window.GStoreCommerce.fields(a)+'<div class="record-actions"><button class="button" type="submit">Save details</button>'+cancel+'</div></form>'):'';
    const preferences=verified?edit('Edit preferences','<form id="cloud-email-prefs"><label class="mail-choice"><input type="checkbox" name="marketing" '+(a.marketing_opt_in?'checked':'')+'>Send me offers and gift ideas</label><div class="record-actions"><button class="button" type="submit">Save preferences</button>'+cancel+'</div></form>',parse().q?.get('email')==='preferences'):'';
    return '<div class="wrap account-hub"><header class="account-top"><h1>My account</h1><a class="button" href="#track">Track my orders '+GStoreIcon('arrow')+'</a></header>'+status()+
      '<div class="account-grid"><section class="account-card identity-card"><span class="account-avatar" aria-hidden="true">'+(a.display_name?.trim()?esc(Array.from(a.display_name.trim())[0].toUpperCase()):GStoreIcon('user'))+'</span><div><h2>'+esc(name)+'</h2><p>'+esc(email)+'</p>'+(verified?'<span class="verified-mark">'+GStoreIcon('verified')+' Email verified</span>':admin?'<a class="button" href="#admin">Seller studio</a>':'<p>Confirm your email, then refresh your account.</p>')+'</div><div class="record-actions"><button data-cloud="account-refresh">'+GStoreIcon('refresh')+' Refresh account</button><button data-cloud="signout">'+GStoreIcon('logout')+' Sign out</button></div></section>'+
      (verified?'<div class="account-sections"><section class="account-card"><h2>Profile &amp; delivery</h2><p><strong>'+esc(a.delivery_recipient||name)+'</strong></p><p>'+esc(a.delivery_phone||'')+'</p><p>'+(address||'Add your delivery address to autofill checkout.')+'</p>'+(a.delivery_lat!=null&&a.delivery_lng!=null?'<small>Map pin saved</small>':'')+profile+'</section>'+
      '<section class="account-card"><h2>Email preferences</h2><p>Offers and gift ideas · <strong>'+(a.marketing_opt_in?'Subscribed':'Off')+'</strong></p><p>You’ll still receive order and account emails.</p>'+preferences+'</section></div>':'')+'</div></div>';
  }
  function adminHTML(){
    if(!key)return '<div class="seller-auth"><h1>Cloud setup unavailable</h1><p>Check your Supabase configuration.</p></div>';
    if(!session)return '<div class="seller-auth"><div class="seller-auth-aside"><img src="/assets/brand/g-store-gold-v2.webp" alt="" width="64"><h1>G-store <br>Seller studio</h1><p>Orders, inventory and billing.</p><a href="/">Back to storefront</a></div><div class="seller-auth-main">'+authHTML('Authorised sellers only.')+'</div></div>';
    if(!admin)return '<div class="seller-auth seller-auth-restricted"><div class="seller-auth-main"><div class="panel form-stack"><img class="restricted-brand-mark" src="/assets/brand/g-store-mark-v2.webp" width="56" height="56" alt="G-Store"><h1>Admin access restricted</h1><p>Sign out and use an authorised G-store admin account.</p>'+status()+'<button class="button secondary" data-cloud="signout">'+GStoreIcon('logout')+' Sign out</button></div></div></div>';
    if(['orders','billing','campaigns','desk','brand','insights','settings'].includes(parse().q.get('section'))){window.SellerPanel.setSection(parse().q.get('section'));history.replaceState(null,'',link('admin'))}
    return window.SellerPanel.render({products,jobs,requests,settings,activeSku,activeJob,previews,message,views,asset});
  }
  // Resolve pricing from the selected delivery PIN. Never trust a cached fee when creating an order.
  const quotes=new WeakMap();
  function paintQuote(f,quote){
    if(!f?.isConnected)return;
    const old=f.elements.payment_method?.value;
    const auto=!!quote?.automatic,fee=auto?quote.fee:0;
    const summary=f.querySelector('.customer-payment-summary');
    summary.innerHTML='<span>Items</span><strong>'+rupee(calc().subtotal)+'</strong><span>Delivery</span><strong>'+(auto?rupee(fee):quote?.ok?'Seller quote':quote?'Unavailable':'Enter PIN')+'</strong>'+(auto?'<span>Total</span><strong>'+rupee(calc().subtotal+fee)+'</strong>':'');
    if(quote?.ok&&quote.contact)summary.insertAdjacentHTML('beforeend','<span>Local support</span><strong style="overflow-wrap:anywhere">'+esc(quote.contact)+'</strong>');
    const choices=f.querySelector('.payment-choice');
    choices.innerHTML='<legend>How would you like to pay?</legend>'+paymentChoices(quote);
    const previous=Array.from(choices.querySelectorAll('input')).find(el=>el.value===old);
    if(previous)previous.checked=true;
    const submit=f.querySelector('[data-place]');
    submit.textContent=auto?'Continue to payment':quote?.ok?'Request delivery quote':'Check delivery and continue';
    f.querySelector('[data-pay-note]').textContent=auto?'Reserve for 60 minutes. We confirm your order after payment verification.':quote?.ok?'Review your delivery quote in My orders before paying.':'Check your PIN to see payment options.';
  }
  function offer(f,pin,quote){
    if(f?.id!=='cloud-order'||f.elements.pin.value.trim()!==pin||!f.isConnected)return;
    quotes.set(f,{pin,...quote});paintQuote(f,quote);
  }
  let pinTimer,openFor='',recentRequests=new Set();
  function refreshPin(f){
    const pin=f.elements.pin.value.trim();
    clearTimeout(pinTimer);
    if(quotes.get(f)?.pin===pin)return;
    quotes.delete(f);paintQuote(f,null);
    if(/^[1-9][0-9]{5}$/.test(pin))pinTimer=setTimeout(()=>{if(f.isConnected)window.GStoreAddress.estimate(f)},300);
  }
  document.addEventListener('paste',e=>{
    const field=e.target;if(!field.matches?.('form[id^=cloud-upi-] input[name=reference]'))return;
    const raw=e.clipboardData?.getData('text/plain')||'',ref=window.GStoreCommerce.extractUTR(raw);
    if(ref){e.preventDefault();field.value=ref}
    else if(/\s/.test(raw.trim())||raw.length>80){e.preventDefault();field.form.querySelector('[data-utr-help]').textContent='Could not find a single UTR. Paste only the reference number.'}
  });
  document.addEventListener('input',e=>{if(e.target.name==='pin'&&e.target.form?.id==='cloud-order')refreshPin(e.target.form)});
  async function gateway(action,sale,details={}){
    const res=await fetch(base+'/functions/v1/order-gateway',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:JSON.stringify({...details,action,sale}),cache:'no-store',redirect:'error'});
    const payload=await res.json();
    if(!res.ok)throw Error(payload.error||'Payment service unavailable. Check My orders.');
    return payload;
  }
  function allBills(){
    return customerOrders.flatMap(window.GStoreCommerce.orderDocuments);
  }
  async function downloadBill(id){
    const b=allBills().find(v=>v.id===id);if(!b)return;
    const o=customerOrders.find(x=>window.GStoreCommerce.orderDocuments(x).some(d=>d.id===id));
    let file,ext='pdf';
    try{
      const r=await fetch('/api/invoice',{method:'POST',headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:JSON.stringify({sale:o.id,bill:id}),cache:'no-store',redirect:'error'});
      if(!r.ok||!r.headers.get('content-type')?.includes('application/pdf'))throw Error();
      file=await r.blob();
    }catch{
      file=new Blob([window.GStoreCommerce.downloadHTML(b)],{type:'text/html;charset=utf-8'});ext='html';
      const msg=document.querySelector('.journey .cloud-message');if(msg){msg.hidden=false;msg.textContent='PDF unavailable. Downloaded a printable HTML copy instead.'}
    }
    const a=document.createElement('a');a.href=URL.createObjectURL(file);
    a.download='G-store-GT-'+String(o.order_no).padStart(6,'0')+'.'+ext;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  async function payOnline(id,sync=false){
    if(busy)return;
    const order=customerOrders.find(x=>x.id===id);if(!order)return;
    const notify=async text=>{try{await loadTracking();message=text}catch{message=text+' Refresh My orders for the latest status.'}busy=false;render()};
    busy=true;
    try{
      const x=await gateway(sync?'sync':'start',id);
      if(x.received)return await notify(x.confirmed?'Payment verified. Your order is confirmed.':'Payment received. Review pending. Please do not pay again.');
      if(x.pending)return await notify('Capture pending. Check again before paying.');
      if(x.fallback){openFor=id;return await notify('Razorpay is paused. Use the bank QR below.')}
      if(!window.Razorpay)await new Promise((resolve,reject)=>{
        const script=document.createElement('script');script.src='https://checkout.razorpay.com/v1/checkout.js';
        script.onload=resolve;script.onerror=()=>reject(Error('Unable to load Razorpay. Retry from My orders.'));document.head.append(script);
      });
      const checkout=new window.Razorpay({key:x.key,order_id:x.order,amount:x.amount,currency:'INR',name:'G-store',description:order.payment_method==='cod'?'Delivery fee':'Gift order',
        modal:{ondismiss:async()=>{try{await loadTracking()}catch{message='Refresh My orders to check payment before trying again.'}finally{busy=false;render()}}},
        handler:async receipt=>{
         try{const result=await gateway('verify',id,receipt);await notify(result.confirmed?'Payment verified. Your order is confirmed.':'Payment received. Check My orders before paying again.')}
         catch{message='Payment check pending. If charged, do not pay again. Use Check payment.';try{await loadTracking()}catch{}render()}
         finally{busy=false}
        }});
      checkout.open();
    }catch(err){busy=false;message=err.message||'Check payment status before retrying.';try{await loadTracking()}catch{}render()}
  }
  function showPayment(id){
    const order=customerOrders.find(x=>x.id===id);if(!order||order.status!=='awaiting_payment'||order.gateway_capture||order.upi_submission?.status==='pending'||order.hold_until&&Date.parse(order.hold_until)<=Date.now())return;
    if(order.use_razorpay){void payOnline(id);return}
    const card=[...document.querySelectorAll('[data-order-id]')].find(el=>el.dataset.orderId===id);
    const desk=card?.querySelector('.upi-desk');if(!desk)return;
    const dialog=document.createElement('dialog');if(!dialog.showModal)return;
    dialog.className='pay-window';dialog.setAttribute('aria-label','Pay G-store');
    dialog.innerHTML='<button type="button" class="chip">Close</button>';
    desk.before(dialog);dialog.append(desk);
    dialog.firstElementChild.onclick=()=>dialog.close();
    dialog.onclose=()=>{dialog.before(desk);dialog.remove()};
    dialog.showModal();
  }
  document.addEventListener('heartcraft:render',()=>{
    const f=document.getElementById('cloud-order');if(f)refreshPin(f);
    if(parse().page!=='track'||!currentUser?.id||admin)return;
    // Open only once after checkout or when a new seller quote has just arrived.
    const id=openFor;openFor='';
    if(id)setTimeout(()=>{if(parse().page==='track'&&!busy)showPayment(id)},160);
  });

  function paymentChoices(quote){
    const options=[];
    const fee=Number(quote?.fee),auto=quote?.automatic;
    if(settings.cod_enabled!==false&&settings.upi_ready)options.push(['cod','Cash on delivery',!auto?'Pay the delivery fee online first, then the item balance at your door.':'Pay '+rupee(fee)+' delivery now, then '+rupee(calc().subtotal)+' at your door.']);
    if(settings.upi_ready)options.push(['upi_manual',settings.razorpay_enabled?'Online · Razorpay':'UPI · QR or payment app',!auto?'Pay the full amount after the seller confirms delivery charges.':'Pay '+rupee(calc().subtotal+fee)+' now, including delivery.']);
    return options.map(([id,title,detail],i)=>'<label><input type="radio" name="payment_method" required value="'+id+'" '+(!i?'checked':'')+'><span><strong>'+title+'</strong><small>'+detail+'</small></span></label>').join('')||'<p>No payment method is available. Contact the seller.</p>';
  }
  function requestHTML(){
    if(!ready)return '<div class="wrap">'+heading('Collection temporarily unavailable','Please try again shortly. No order has been submitted.')+'</div>';if(!window.CloudStore.live)return '<div class="wrap">'+heading('Collection preview','Sample gifts are not available for real orders. Sign in to prepare your account for launch.')+(session?'<a class="button" href="#account">My account</a>':authHTML('Create or sign in to your verified customer account.',true))+'<a class="button secondary" href="#shop">Continue browsing</a></div>';
    if(!cart.length)return cartPage();
    if(settings.delivery_configured===false)return '<div class="wrap">'+heading('Delivery setup pending','Gift requests will become available when the seller configures delivery PIN ranges.')+'<a class="button secondary" href="#shop">Keep exploring</a></div>';
    if(!settings.requests_open)return '<div class="wrap">'+heading('Ordering is paused','Browse gifts while we confirm delivery and support.')+'<a class="button" href="#shop">Keep exploring</a></div>';
    if(!session)return '<div class="wrap">'+heading('Checkout')+authHTML('Sign in or use a one-time email code.',true)+'</div>';
    if(!customerAccount?.verified_at||admin)return '<div class="wrap">'+heading('Verify your account','Confirm your email and sign in with a customer account before requesting a gift.')+'<a class="button" href="#account">My account</a></div>';
    return '<div class="wrap">'+heading('Checkout','Confirm your delivery address and payment.')+'<form id="cloud-order" class="panel maxwidth form-stack"><div class="order-identity"><b>'+esc(customerAccount.display_name||'Your account')+'</b><br>'+esc(customerAccount.email)+'</div><div class="customer-payment-summary"><span>Items</span><strong>'+rupee(calc().subtotal)+'</strong><span>Delivery</span><strong>Enter PIN</strong></div><h2>Delivery details</h2>'+window.GStoreCommerce.fields(customerAccount,true)+'<button type="button" class="button secondary small" data-cloud="check-checkout-pin">Check delivery estimate</button><p data-checkout-delivery class="form-note" role="status">Enter your PIN to check delivery.</p><label class="inline-check"><input type="checkbox" name="save_address"> Save these delivery details to my account</label><label>Gift note / packaging request<textarea name="note" maxlength="350" rows="4"></textarea></label><fieldset class="payment-choice"><legend>How would you like to pay?</legend>'+paymentChoices()+'</fieldset><p data-pay-note class="smalltext muted">Check your PIN before placing an order.</p><details class="details"><summary>Seller’s delivery terms</summary><p>'+esc(settings.delivery_terms)+'</p></details><label class="inline-check"><input type="checkbox" required name="consent"> Share my email, phone, address and optional map pin with G-store for delivery.</label><button data-place class="button" '+(settings.upi_ready?'':'disabled')+'>'+('Check delivery and continue')+'</button>'+status()+'</form><a class="link" href="#track">View my orders</a></div>';
  }
  async function dispatchPrint(opts){
    if(!admin)throw Error('Seller required');
    const r=await fetch('/api/dispatch',{method:'POST',headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:JSON.stringify(opts),cache:'no-store',redirect:'error'});
    if(!r.ok||!r.headers.get('content-type')?.includes('application/pdf'))throw Error((await r.json().catch(()=>({})))?.error||'Could not download PDF. Refresh and try again.');
    const a=document.createElement('a');
    a.href=URL.createObjectURL(await r.blob());a.download='G-store-'+opts.kind+'-'+opts.day+'.pdf';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  function trackHTML(){
    const c=window.GStoreCommerce,route=parse(),ref=route.q.get('order'),view=route.q.get('view')||'all';
    const wrap=body=>'<div class="wrap journey">'+body+'</div>';
    if(route.q.has('parcel')){
      location.replace(c.parcelLink(route.q.get('parcel')).replace('https://g-store-bice.vercel.app',''));
      return wrap('Opening parcel tracking…');
    }
    const lookup='<a class="journey-back" href="/tracking">Track a parcel without signing in '+GStoreIcon('arrow')+'</a>';
    if(!session)return wrap(lookup+'<div class="journey-login"><div><h1>My orders</h1><p>Use your checkout email to view payments, delivery updates and invoices.</p></div>'+authHTML('',true)+'</div>');
    if(admin)return wrap(lookup+'<h1>Order tracking</h1><p>You’re signed in as a seller.</p><a class="button" href="#admin?section=orders">Manage orders</a>');
    if(currentUser?.id&&customerAccount&&!customerAccount.verified_at)return wrap(lookup+'<h1>My orders</h1><a href="#account">Verify your account to view orders</a>');
    const records=[...customerOrders,...customerRequests],selected=ref&&records.find(o=>o.id===ref||c.trackKey(o)===ref);
    const controls='<div class="journey-live"><span role="status" data-sync>'+esc(syncMessage())+'</span><button class="chip" data-cloud="track">Refresh</button></div>';
    const content=!trackingLoadedFor?(trackingError?'<p>Could not load orders. Check your connection or sign in again.</p><a href="#account">Go to account</a>':'<p role="status">Loading your orders…</p>'):ref?selected?c.purchaseDetail(selected):'<section class="journey-panel"><h2>Order unavailable</h2><p>Check that you’re signed in with the email used at checkout.</p></section>':c.trackList(records,view);
    return wrap((ref?'':lookup)+(ref?'<a class="journey-back" href="#track">'+GStoreIcon('back')+' All orders</a>':'')+'<div class="journey-heading"><h1>'+(ref?'Track order':'My orders')+'</h1>'+controls+'</div>'+status()+'<details class="order-guide"><summary>How delivery works</summary><ol><li>Check your delivery quote. Pay the full amount for prepaid orders or the requested delivery fee for COD.</li><li>After payment verification, we pack and dispatch your gift. Check this page for courier updates.</li><li>At handover, pay any remaining COD balance. Share the delivery code only when your parcel arrives. Never share a sign-in code.</li><li>Find your invoice and receipt here when issued.</li></ol></details>'+content);
  }
  function syncMessage(){
    return trackingError?'Updates paused · retry':lastChecked?'Checked '+new Date(lastChecked).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',second:'2-digit'})+' · every 15s':'Checking orders…';
  }
  function refreshIndicator(){
    const node=document.querySelector('[data-sync]');if(node)node.textContent=syncMessage();
  }
  async function processImage(file,remove){
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024||!file.size)throw Error('Use JPEG, PNG or WebP photos under 8 MB.');
    const bmp=await createImageBitmap(file), c=document.createElement('canvas');let scale=Math.min(1,1400/Math.max(bmp.width,bmp.height));c.width=Math.max(1,Math.round(bmp.width*scale));c.height=Math.max(1,Math.round(bmp.height*scale));c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close();
    let out=c;if(remove&&removePlainBackground(c,40))out=trimTransparentCanvas(c);
    return new Promise((resolve,reject)=>out.toBlob(b=>b?resolve(b):reject(Error('Image conversion failed')),'image/webp',.92));
  }
  async function saveProduct(f){
    const fd=new FormData(f), str=k=>String(fd.get(k)||'').trim(), sku=str('sku').toUpperCase(), slug=str('slug')||str('name').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
    const old=products.find(p=>p.sku===sku);if(old&&activeSku!==sku)throw Error('This SKU already exists. Select its Edit action.');
    if(!slug||!str('name'))throw Error('Provide a valid product name and URL slug.');
    const row={sku,slug,name:str('name'),description:str('description'),category:str('category'),contents:str('contents').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),occasions:str('occasions').split(/\r?\n/).map(x=>x.trim()).filter(Boolean),price:+str('price'),stock:+str('stock'),perishable:fd.has('perishable'),seo_title:str('seo_title'),seo_description:str('seo_description'),status:old?.status||'draft',verified:!!old?.verified,updated_at:new Date().toISOString()};
    if(old){const r=await api('gstore_products?sku=eq.'+encodeURIComponent(sku)+'&updated_at=eq.'+encodeURIComponent(old.updated_at),{auth:true,method:'PATCH',data:row,headers:{Prefer:'return=representation'}});if(!r?.length)throw Error('Product changed in another session. Refresh before saving.')}
    else await api('gstore_products',{auth:true,method:'POST',data:{...row,images:[],spin_paths:[],model_path:null},headers:{Prefer:'return=minimal'}});
    activeSku=sku;await reloadAdmin();await reloadCatalog(false);message=old?'Product details saved.':'Draft product created. Open the Photo & 3D studio to upload real images.';
  }
  async function newCapture(sku,captures,id){
    await api('gstore_capture_jobs',{auth:true,method:'POST',data:{id,sku,captures,status:'review'}});
    activeSku=sku;window.SellerPanel.setSection('studio');await reloadAdmin();await reviewJob(id);
  }
  async function uploadMedia(f){
    const sku=f.dataset.sku, p=products.find(x=>x.sku===sku);if(!p)throw Error('Save a product first.');
    const fd=new FormData(f), files=views.map((label,i)=>({label,i,file:fd.get('view'+i)})).filter(x=>x.file?.size);
    if(!files.some(x=>x.i===0))throw Error('Include a front photograph in the photo set.');
    const processed=[];for(const x of files)processed.push({...x,cut:await processImage(x.file,fd.has('remove_bg'))});
    const id=crypto.randomUUID(),prefix=sku+'/'+id+'/',captures=[];
    for(const x of processed){const ext=x.file.type.split('/')[1].replace('jpeg','jpg'),original=await upload('gstore-captures',prefix+'original-'+x.i+'.'+ext,x.file),cutout=await upload('gstore-captures',prefix+'cutout-'+x.i+'.webp',x.cut);captures.push({label:x.label,index:x.i,original,cutout})}
    await newCapture(sku,captures,id);message='Photo set uploaded privately. Inspect the originals and cutouts before publication.';
  }
  async function uploadModel(f){
    const sku=f.dataset.sku,p=products.find(x=>x.sku===sku);if(!p)throw Error('Select a saved product.');
    const fd=new FormData(f),file=fd.get('model');if(!file?.size)throw Error('Choose a GLB file.');
    const glb=await validateGLB(file),id=crypto.randomUUID(),path=await upload('gstore-captures',sku+'/'+id+'/model.glb',glb);
    await newCapture(sku,[{label:'Textured GLB model',model:path}],id);
    message='GLB uploaded privately. Inspect the model, then approve publication.';
    if(fd.has('publish_now')&&p.status==='published'){await publishJob(id)}
  }
  async function reviewJob(id){
    clearPreviews();activeJob=id;const job=jobs.find(j=>j.id===id);if(!job)return;activeSku=job.sku;
    for(const c of [...job.captures].sort((a,b)=>(a.index??99)-(b.index??99))){
      if(c.cutout){const [original,b]=await Promise.all([download(c.original),download(c.cutout)]);previews.push({url:URL.createObjectURL(original),label:c.label+' · original',kind:'original',download:true},{url:URL.createObjectURL(b),label:c.label+' · cutout',kind:'cutout',index:c.index})}
      else if(c.model){const b=await download(c.model),checked=await validateGLB(new File([b],'model.glb',{type:'model/gltf-binary'}));previews.push({url:URL.createObjectURL(checked),label:c.label,kind:'model'})}
    }
  }
  async function publishJob(id){
    const job=jobs.find(j=>j.id===id), p=products.find(x=>x.sku===job?.sku);if(!p||job.status!=='review')throw Error('Select an active review.');
    if(!p.images.length&&!job.captures.some(c=>c.index===0&&c.cutout))throw Error('Approve a front photo before publishing this model.');
    if(!confirm('Confirm that you own or have permission to use these photos, the product and price are verified, and the photo cutouts accurately show the real item. Publish to the public store?'))return;
    const prefix=p.sku+'/'+crypto.randomUUID()+'/', images=[], spin=[];let model=p.model_path;
    for(const c of [...job.captures].sort((a,b)=>(a.index??99)-(b.index??99))){
      if(c.cutout){let blob=await download(c.cutout);if(blob.type!=='image/webp')blob=new Blob([blob],{type:'image/webp'});const path=await upload('gstore-public',prefix+'view-'+c.index+'.webp',blob);images.push(path);if(c.index<8)spin.push(path)}
      else if(c.model){const b=await download(c.model);const checked=await validateGLB(new File([b],'model.glb',{type:'model/gltf-binary'}));model=await upload('gstore-public',prefix+'model.glb',checked)}
    }
    if(!images.length&&!p.images.length)throw Error('A front product image is required to publish. Upload and approve photos first.');
    await api('gstore_products?sku=eq.'+encodeURIComponent(p.sku),{auth:true,method:'PATCH',data:{images:images.length?images:p.images,spin_paths:images.length?(spin.length>=4?spin:[]):p.spin_paths,model_path:model,status:'published',verified:true,updated_at:new Date().toISOString()}});
    await api('gstore_capture_jobs?id=eq.'+id,{auth:true,method:'PATCH',data:{status:'published'}});
    await reloadAdmin();await reloadCatalog(false);clearPreviews();activeJob='';message='Product published across all devices.';
  }
  async function signout(){let revoked=true;trackingError=false;lastChecked=0;trackingVersion++;openFor='';recentRequests.clear();trackingLoadedFor='';try{document.getElementById('customer-print-root')?.remove();document.body.classList.remove('customer-print-mode')}catch{}try{if(session)revoked=(await fetch(base+'/auth/v1/logout',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+await token()}})).ok}catch{revoked=false}saveSession(null);admin=false;currentUser=null;customerAccount=null;authMode='signin';authEmail='';authName='';products=[];jobs=[];requests=[];customerRequests=[];customerOrders=[];try{sessionStorage.removeItem('giftoori.last-request')}catch{}activeSku='';activeJob='';clearPreviews();window.SellerPanel?.clear();message=revoked?'Signed out.':'Signed out here. Could not confirm sign-out on other devices. Check your connection.'}
  let trackingError=false,lastChecked=0,trackingVersion=0;
  async function loadTracking(){
    const version=++trackingVersion;
    try{
      await getUser();
      if(!currentUser?.id||admin){customerRequests=[];customerOrders=[];return}
      const uid=currentUser.id,ref=parse().q.get('order');
      const feed=await api('rpc/gstore_my_tracking',{auth:true,method:'POST',data:{p_reference:/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(ref||'')?ref:null}});
      if(!session||currentUser?.id!==uid||admin||version!==trackingVersion)return;
      const {orders,requests}=feed;
      if(!Array.isArray(orders)||!Array.isArray(requests))throw Error('Tracking is unavailable. Refresh to retry.');
      customerOrders=orders;customerRequests=requests;
      const released=orders.find(o=>recentRequests.has(o.request_id)&&o.status==='awaiting_payment'&&o.request_id===ref);
      if(released&&!openFor)openFor=released.id;
      recentRequests=new Set(requests.filter(x=>!['closed','cancelled'].includes(x.status)).map(x=>x.id));
      trackingLoadedFor=uid;trackingError=false;lastChecked=Date.now();
    }catch(e){trackingError=true;throw e}finally{refreshIndicator()}
  }
  // Keep failed edits open. Discard the draft only when the editor closes.
  document.addEventListener('toggle',e=>{
    const record=e.target;
    if(!record.matches?.('details.edit-record'))return;
    const form=record.querySelector('form');
    if(!form)return;
    if(record.open){
      if(form.id==='cloud-profile')record.cleanProfile=form.cloneNode(true);
      return;
    }
    if(record.cleanProfile)form.replaceWith(record.cleanProfile);
    else form.reset();
    record.cleanProfile=null;
  },true);
  function run(task){return perform(task,null)}
  async function perform(f,button,label){
    if(busy)return;busy=true;message='';const controls=[...document.querySelectorAll('[data-cloud],form[id^=cloud-] button,.seller-shell button')],states=controls.map(b=>b.disabled);
    const finish=pendingAction(button,label);
    controls.forEach(b=>b.disabled=true);const msg=document.querySelector('#seller-message,.cloud-message');if(msg){msg.hidden=true;msg.textContent=''}
    try{
      await f();
      const routine=/^(Signed in\.|Signed out\.|Account refreshed\.|Email verified\.|Account created\. You are signed in\.|Your details and delivery address are saved\.|Optional email updates subscribed\.|Unsubscribed from optional email updates\.|Store settings saved\. Order requests are (open|paused)\.|Settings not changed\.|Product details saved\.|Capture review deleted\.|Product republished\.|Product unpublished\.|Request status updated\.)$/.test(message);
      const confirmation=routine?message:'';
      if(routine)message='';
      render();
      if(confirmation&&typeof toast==='function')toast(confirmation);
    }catch(e){
      message=actionError(e);
      const dialog=button?.closest('dialog[open]');
      let output=dialog?dialog.querySelector('.cloud-message'):document.querySelector('#seller-message,.cloud-message');
      if(!output&&button?.isConnected){
        output=document.createElement('p');output.className='cloud-message';button.before(output);
      }
      if(output){output.setAttribute('role','alert');output.setAttribute('aria-live','assertive');output.hidden=false;output.textContent=message;output.scrollIntoView({block:'nearest'})}
      else toast(message);
    }finally{busy=false;controls.forEach((b,i)=>b.disabled=states[i]);finish()}
  }
  document.addEventListener('input',e=>{const f=e.target.closest?.('form[id^=cloud-]');if(!f||!['cloud-signin','cloud-signup','cloud-forgot','cloud-resend'].includes(f.id))return;if(e.target.name==='email')authEmail=e.target.value;if(e.target.name==='name')authName=e.target.value;});
  document.addEventListener('submit',e=>{
    const f=e.target;if(!f.id?.startsWith('cloud-'))return;e.preventDefault();e.stopImmediatePropagation();
    if(busy)return;
    const labels={'cloud-signin':'Signing in…','cloud-signup':'Creating account…','cloud-forgot':'Sending reset link…','cloud-order':'Submitting order…','cloud-code-send':'Sending code…','cloud-code-verify':'Verifying…','cloud-media':'Uploading…','cloud-model-direct':'Uploading…'};
    const run=task=>perform(task,e.submitter||f.querySelector('button[type=submit],button:not([type])'),labels[f.id]||'Saving…');
    if((f.id==='cloud-profile'||f.id==='cloud-order')&&!window.GStoreAddress.validate(f))return;
    if(f.id==='cloud-code-send')run(async()=>{
      if(!settings.customer_auth_ready||parse().page==='admin'||session)return;
      authEmail=f.elements.email.value.trim().toLowerCase();
      try{await authCall('otp?redirect_to='+encodeURIComponent(cfg.origin+'/account?confirmed=1'),{email:authEmail,create_user:true})}
      catch{throw Error('Could not send a code. Wait a minute before trying again or sign in with a password.')}
      authMode='verify-code';message='';
    });
    else if(f.id==='cloud-code-verify')run(async()=>{
      if(!settings.customer_auth_ready||authMode!=='verify-code'||parse().page==='admin'||session)return;
      let result;
      try{result=await authCall('verify',{type:'email',email:authEmail,token:f.elements.code.value.trim()})}catch{}
      if(!result?.user?.email_confirmed_at||!accept(result))throw Error('Unable to verify that code. Try the latest code or request a new one.');
      authMode='signin';await checkAdmin();
      if(admin){await signout();throw Error('Use the seller sign-in page for this account.')}
      await loadAccount();rememberCustomer();if(parse().page==='track'&&!parse().q.has('parcel'))await loadTracking();message='Email verified.';
    });
    else if(f.id==='cloud-signin')run(async()=>{const data=Object.fromEntries(new FormData(f));authEmail=data.email.trim();let result;try{result=await authCall('token?grant_type=password',{email:authEmail,password:data.password})}catch(err){if(err instanceof TypeError)throw err;throw Error('Unable to sign in. Check your details and try again.')}if(!accept(result))throw Error('Unable to sign in. Check your details and try again.');authMode='signin';await reloadAdmin();if(parse().page==='admin'&&!admin){await signout();throw Error('Unable to sign in. Check your details and try again.')}await loadAccount();rememberCustomer();if(parse().page==='track'&&!parse().q.has('parcel'))await loadTracking();message='Signed in.'});
    else if(f.id==='cloud-signup')run(async()=>{if(!settings.customer_auth_ready)throw Error('Customer registration is unavailable.');const d=Object.fromEntries(new FormData(f));authEmail=d.email.trim().toLowerCase();authName=d.name.trim();if(!authName)throw Error('Enter your full name.');const redirect=cfg.origin+'/account?confirmed=1';const r=await authCall('signup?redirect_to='+encodeURIComponent(redirect),{email:d.email.trim(),password:d.password,data:{display_name:d.name.trim()}});if(r.access_token){await authCall('otp?redirect_to='+encodeURIComponent(redirect),{email:authEmail,create_user:false})}
      authMode='verify-code';message='';});
    else if(f.id==='cloud-resend')run(async()=>{if(!settings.customer_auth_ready)throw Error('Customer registration is unavailable.');const d=Object.fromEntries(new FormData(f));await authCall('resend?redirect_to='+encodeURIComponent(cfg.origin+'/account?confirmed=1'),{type:'signup',email:d.email.trim()});authEmail=d.email.trim();authMode='verify-code';message='Check your inbox for the latest verification email.';});
    else if(f.id==='cloud-forgot')run(async()=>{const d=Object.fromEntries(new FormData(f));await authCall('recover?redirect_to='+encodeURIComponent(cfg.origin+'/account?recovery=1'),{email:d.email.trim()});authMode='signin';message='If an eligible account exists, check your inbox for a password reset email.';});
    else if(f.id==='cloud-reset')run(async()=>{if(!recoveryToken)throw Error('Open a fresh recovery link first.');const d=Object.fromEntries(new FormData(f));if(d.password.length<8||d.password!==d.confirm)throw Error('Passwords must match and contain at least 8 characters.');const access=recoveryToken;await response(await fetch(base+'/auth/v1/user',{method:'PUT',headers:{apikey:key,Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({password:d.password})}));recoveryToken=null;saveSession(null);try{await fetch(base+'/auth/v1/logout?scope=local',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+access}})}catch{}history.replaceState(null,'',location.pathname);authMode='signin';message='Password updated. Sign in with your new password.';});
    else if(f.id==='cloud-profile')run(async()=>{if(!customerAccount?.verified_at||!currentUser?.id||admin)throw Error('Sign in to a verified customer account.');const d=Object.fromEntries(new FormData(f)),name=d.name.trim(),a=window.GStoreCommerce.addressData(d),err=window.GStoreCommerce.addressError(a);if(!name||name.length>120||err)throw Error(err||'Enter a valid name.');await response(await fetch(base+'/auth/v1/user',{method:'PUT',headers:{apikey:key,Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:JSON.stringify({data:{display_name:name}})}));const changed=await api('gstore_customer_accounts?user_id=eq.'+encodeURIComponent(currentUser.id),{auth:true,method:'PATCH',headers:{Prefer:'return=representation'},data:window.GStoreCommerce.profilePatch(a)});if(changed?.length!==1)throw Error('Address could not be saved. Refresh your account.');await loadAccount();message='Your details and delivery address are saved.';});
    else if(f.id==='cloud-email-prefs')run(async()=>{if(!customerAccount?.verified_at||!currentUser?.id)throw Error('Sign in to a verified customer account.');const requested=f.elements.marketing.checked;await api('gstore_customer_accounts?user_id=eq.'+encodeURIComponent(currentUser.id),{auth:true,method:'PATCH',data:{marketing_opt_in:requested}});await loadAccount();if(customerAccount?.marketing_opt_in!==requested)throw Error('Could not verify your email preference. Refresh your account before retrying.');if(parse().q?.get('email')==='preferences')history.replaceState(null,'',link('account'));message=customerAccount?.marketing_opt_in?'Optional email updates subscribed.':'Unsubscribed from optional email updates.';});
    else if(f.id==='cloud-product')run(()=>saveProduct(f));
    else if(f.id==='cloud-media')run(()=>uploadMedia(f));
    else if(f.id==='cloud-model-direct')run(()=>uploadModel(f));
    else if(f.id==='cloud-settings')run(async()=>{
      if(!admin)throw Error('Administrator access required.');
      // Read the current readiness flag from the server, not a stale HTML snapshot.
      const current=await api('gstore_settings?select=id,customer_auth_ready,requests_open,public_support,delivery_terms&id=eq.1',{auth:true});
      if(current?.length!==1)throw Error('Store settings could not be loaded. Please refresh and try again.');
      const values=Object.fromEntries(new FormData(f));
      const validation=window.GStoreStatus.validateSettings({...values,requests_open:f.elements.requests_open.checked},current[0].customer_auth_ready);
      if(f.elements.public_name){
        for(const key of ['public_name','public_hours','public_email','public_address','return_terms','public_domain'])validation.data[key]=values[key].trim();
        validation.data.return_days=Number(values.return_days);
        validation.data.public_domain=validation.data.public_domain.toLowerCase();
        const phone=validation.data.public_support.replace(/[^0-9]/g,'');
        if(!/^(91)?[6-9][0-9]{9}$/.test(phone))throw Error('Enter a ten-digit Indian WhatsApp number with optional +91.');
        validation.data.public_support='+91 '+phone.slice(-10);
      }
      const fields=['public_support','delivery_terms','requests_open'];
      for(const name of fields){f.elements[name].removeAttribute('aria-invalid');const hint=f.querySelector('[data-settings-error="'+name+'"]');if(hint)hint.textContent=validation.errors[name]||'';if(validation.errors[name])f.elements[name].setAttribute('aria-invalid','true');}
      if(!validation.valid){f.elements[fields.find(name=>validation.errors[name])]?.focus();throw Error('Settings not saved. '+Object.values(validation.errors).join(' ')+' To save a draft, turn off order requests.');}
      if(validation.data.requests_open&&!current[0].requests_open&&!confirm('Open private order requests to verified customers? Payment follows seller confirmation.')){message='Settings not changed.';return}
      let updated;
      try{updated=await api('gstore_settings?id=eq.1',{auth:true,method:'PATCH',headers:{Prefer:'return=representation'},data:validation.data});}
      catch(e){if(/gstore_settings_check|check constraint/i.test(e.message))throw Error('Settings not saved: customer registration, a real support contact and delivery terms must be ready before opening order requests. Refresh and check the launch checklist, or save with requests paused.');throw e;}
      if(updated?.length!==1)throw Error('Store settings could not be saved. Refresh and check administrator access.');
      settings=updated[0];await reloadCatalog(false);
      message=ready?(settings.requests_open?'Store settings saved. Order requests are open.':'Store settings saved. Order requests remain paused.'):'Settings saved, but the public catalogue could not be refreshed. Please reload.';
    });
    else if(f.id==='cloud-order')run(async()=>{if(!ready||!window.CloudStore.live||!settings.requests_open||!customerAccount?.verified_at||admin)throw Error('Verified customer account and live ordering required.');const d=Object.fromEntries(new FormData(f));if(!d.consent)throw Error('Confirm sharing delivery details with the seller.');if(!({cod:settings.cod_enabled!==false,upi_manual:settings.upi_ready})[d.payment_method])throw Error('Choose a payment option.');const address=window.GStoreCommerce.addressData(d),err=window.GStoreCommerce.addressError(address,true);if(err)throw Error(err);let items=[],pack=[],boxes=[];for(const l of cart){if(l.type==='builder'){boxes.push({kind:l.package,qty:l.qty});pack.push(l.package+' packaging × '+l.qty);for(const sku of l.items)items.push({sku,qty:l.qty})}else items.push({sku:l.sku,qty:l.qty})}const note=[d.note,...pack].filter(Boolean).join('\n');const payload=new TextEncoder().encode(JSON.stringify({customer:currentUser.id,items,address,note,payment_method:d.payment_method}));const signature=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',payload)),b=>b.toString(16).padStart(2,'0')).join('');let existing;try{existing=JSON.parse(sessionStorage.getItem('giftoori.last-request')||'null')}catch{}const p_key=existing?.signature===signature?existing.key:crypto.randomUUID();sessionStorage.setItem('giftoori.last-request',JSON.stringify({signature,key:p_key}));const seen=quotes.get(f);
      const actual=await checkDelivery(address.pin,isPerishable());
      offer(f,address.pin,actual);
      if(!actual.ok)throw Error(actual.message);
      if(!seen||seen.pin!==address.pin||seen.automatic!==actual.automatic||seen.fee!==actual.fee)throw Error('Review the delivery options and confirm again.');
      const useFee=actual.automatic;const id=await api(useFee?'rpc/gstore_checkout':'rpc/gstore_create_delivery_request',{auth:true,method:'POST',data:{p_key,...(useFee?{p_fee:actual.fee,p_subtotal:calc().subtotal}:{}),p_items:items,p_pin:address.pin,p_note:note,p_address:{...address,boxes},p_payment_method:d.payment_method}});if(useFee){
        openFor=id;
        void token().then(t=>fetch('/api/order-mail',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify({sale:id}),keepalive:true})).catch(()=>{});
      }
      let addressSaved=true;if(d.save_address){try{const updated=await api('gstore_customer_accounts?user_id=eq.'+encodeURIComponent(currentUser.id),{auth:true,method:'PATCH',headers:{Prefer:'return=representation'},data:window.GStoreCommerce.profilePatch(address)});addressSaved=updated?.length===1;await loadAccount()}catch{addressSaved=false}}cart=[];const cleared=persistCart();cart=[];try{sessionStorage.removeItem('giftoori.last-request')}catch{}let refreshed=true;try{await loadTracking()}catch{refreshed=false}message=(!refreshed?'Order request received. Refresh My orders before paying or submitting again.':useFee?'Checkout approved. Complete payment below. Check My orders before paying again.':'Request received. Review the delivery fee here once the seller approves your quote.')+(!addressSaved?' Your address was attached to the request but could not be saved to your profile.':'')+(!cleared?' Device storage could not clear your bag. Check My orders before ordering again.':'');const placed=customerOrders.find(o=>o.id===id);nav('track?order='+encodeURIComponent(placed?.request_id||id))});
    else if(f.id.startsWith('cloud-upi-'))run(async()=>{
      if(!customerAccount?.verified_at||admin)throw Error('Sign in as a verified buyer.');
      const reference=f.elements.reference.value.trim();
      if(!/^[A-Za-z0-9-]{6,80}$/.test(reference))throw Error('Check your transaction reference.');
      await api('rpc/gstore_submit_upi_reference',{auth:true,method:'POST',data:{p_sale:f.dataset.sale,p_reference:reference}});
      try{await loadTracking()}catch{throw Error('Reference received. Refresh My orders to see its status. Do not pay again.')}message='Reference received. We’ll confirm your order after checking the credit. Please don’t pay again.';
    });
    else if(f.id.startsWith('cloud-review-')){
      const btn=f.querySelector('button'),error=f.querySelector('[role=alert]');
      if(btn.disabled)return;error.hidden=true;const finish=pendingAction(btn,'Submitting…');
      const d=Object.fromEntries(new FormData(f));
      api('rpc/gstore_submit_review',{auth:true,method:'POST',data:{p_sale:f.dataset.sale,p_sku:f.dataset.sku,p_rating:Number(d.rating),p_body:d.body.trim()}}).then(()=>{
        const order=customerOrders.find(x=>x.id===f.dataset.sale);
        if(order){order.reviews=order.reviews||[];order.reviews.push({sku:f.dataset.sku,status:'pending'})}
        f.closest('.review-write').outerHTML='<p role="status" class="review-note">Thank you. Your review is pending approval.</p>';
      }).catch(e=>{error.hidden=false;error.textContent=actionError(e)}).finally(finish);
    }
  },true);
  document.addEventListener('click',e=>{const b=e.target.closest('[data-cloud]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();if(busy)return;const run=task=>perform(task,b,({'resend-code':'Sending…','account-refresh':'Refreshing…',track:'Checking…',signout:'Signing out…',publish:'Publishing…','delete-capture':'Deleting…'})[b.dataset.cloud]);switch(b.dataset.cloud){
    case 'cancel-edit':{
      const record=b.closest('.edit-record');
      record.open=false;
      record.querySelector('summary').focus();
      break;
    }
    case 'copy-upi':{const o=customerOrders.find(x=>x.id===b.dataset.id);if(!o?.seller_upi_id)break;if(!navigator.clipboard){toast('Select the UPI ID above to copy it.');break}const finish=pendingAction(b,'Copying…');navigator.clipboard.writeText(o.seller_upi_id).then(()=>toast('UPI ID copied.')).catch(()=>toast('Select the UPI ID above to copy it.')).finally(finish);break;}
    case 'locate-address':window.GStoreAddress.locate(b.closest('form'),b);break;
    case 'clear-address-pin':window.GStoreAddress.clear(b.closest('form'));break;
    case 'check-checkout-pin':window.GStoreAddress.estimate(b.closest('form'));break;
    case 'online-payment':{const finish=pendingAction(b,'Opening checkout…');void payOnline(b.dataset.id).finally(finish);break}
    case 'sync-payment':{const finish=pendingAction(b,'Checking payment…');void payOnline(b.dataset.id,true).finally(finish);break}
    case 'paste-utr':{
      const form=b.closest('form'),hint=form.querySelector('[data-utr-help]');
      const fallback=()=>{hint.textContent='Paste the 12-digit UTR in the field above.';form.elements.reference.focus()};
      if(!navigator.clipboard?.readText){fallback();break}
      navigator.clipboard.readText().then(raw=>{
        const ref=window.GStoreCommerce.extractUTR(raw);
        if(!ref)return fallback();
        form.elements.reference.value=ref;hint.textContent='UTR found. Check the 12 digits and submit once.';
      }).catch(fallback);break;
    }
    case 'copy-parcel':{
      const url=window.GStoreCommerce.parcelLink(b.dataset.code);
      if(navigator.clipboard)navigator.clipboard.writeText(url).then(()=>b.textContent='Link copied').catch(()=>prompt('Copy tracking link',url));
      else prompt('Copy tracking link',url);break;
    }
    case 'download-bill':void downloadBill(b.dataset.id);break;
    case 'print-customer-bill':{const bill=allBills().find(x=>x.id===b.dataset.id);if(!bill)break;const old=document.getElementById('customer-print-root');if(old)old.remove();const el=document.createElement('div');el.id='customer-print-root';el.innerHTML=window.GStoreCommerce.billHTML(bill);document.body.append(el);document.body.classList.add('customer-print-mode');const cleanup=()=>{document.body.classList.remove('customer-print-mode');el.remove()};window.addEventListener('afterprint',cleanup,{once:true});try{window.print()}catch{cleanup()}break;}
    case 'toggle-password':{const input=b.closest('.password-field')?.querySelector('input');if(!input)break;const show=input.type==='password';input.type=show?'text':'password';b.setAttribute('aria-pressed',String(show));b.setAttribute('aria-label',(show?'Hide ':'Show ')+(input.name==='confirm'?'confirm new password':input.autocomplete==='new-password'?'new password':'password'));break;}
    case 'new':activeSku='';activeJob='';clearPreviews();window.SellerPanel.setSection('catalog');message='';render();document.querySelector('.seller-product-editor')?.scrollIntoView({block:'start',behavior:'smooth'});break;
    case 'edit':activeSku=b.dataset.sku;activeJob='';clearPreviews();window.SellerPanel.setSection('catalog');message='';render();document.querySelector('.seller-product-editor')?.scrollIntoView({block:'start',behavior:'smooth'});break;
    case 'review':run(async()=>{window.SellerPanel.setSection('studio');await reviewJob(b.dataset.job);message='Review the actual photos and model.'});break;
    case 'publish':run(()=>publishJob(b.dataset.job));break;
    case 'delete-capture':{const j=jobs.find(x=>x.id===b.dataset.job);if(!j||j.status==='published')break;if(!confirm('Delete this unpublished capture review? Published product media will not be removed.'))break;run(async()=>{const rows=await api('gstore_capture_jobs?id=eq.'+encodeURIComponent(j.id)+'&status=neq.published',{auth:true,method:'DELETE',headers:{Prefer:'return=representation'}});if(!Array.isArray(rows)||rows.length!==1)throw Error('Capture could not be deleted. Check database permissions.');if(activeJob===j.id){activeJob='';clearPreviews()}await reloadAdmin();message='Capture review deleted.'});break;}
    case 'retake':run(async()=>{await api('gstore_capture_jobs?id=eq.'+b.dataset.job,{auth:true,method:'PATCH',data:{status:'needs_retake'}});await reloadAdmin();message='Capture marked for retake.'});break;
    case 'republish':if(confirm('Republish this previously approved product and media?'))run(async()=>{const p=products.find(x=>x.sku===b.dataset.sku);if(!p?.images?.length)throw Error('Approve photos before republishing.');await api('gstore_products?sku=eq.'+encodeURIComponent(p.sku),{auth:true,method:'PATCH',data:{status:'published',verified:true,updated_at:new Date().toISOString()}});await reloadAdmin();await reloadCatalog(false);message='Product republished.'});break;
    case 'unpublish':if(confirm('Remove this product from the public catalog?'))run(async()=>{await api('gstore_products?sku=eq.'+encodeURIComponent(b.dataset.sku),{auth:true,method:'PATCH',data:{status:'draft',verified:false}});await reloadAdmin();await reloadCatalog(false);message='Product unpublished.'});break;
    case 'resend-code':
      if(authMode==='verify-code'&&authEmail&&!session&&settings.customer_auth_ready)run(async()=>{
        try{await authCall('otp?redirect_to='+encodeURIComponent(cfg.origin+'/account?confirmed=1'),{email:authEmail,create_user:false})}
        catch(e){if(e.status===429)throw Error('Please wait a minute before requesting another code.');throw e}
        message='Check your email for the latest code.';
      });
      break;
    case 'auth-code':if(settings.customer_auth_ready&&parse().page!=='admin'){authMode='email-code';message='';render()}break;
    case 'auth-signup':if(settings.customer_auth_ready){authMode='signup';message='';render()}break;
    case 'google':{
      if(!googleEnabled||session||b.disabled)break;
      const finish=pendingAction(b,'Connecting…');
      googleStart().catch(()=>{finish();toast('Could not start Google sign-in. Use an email code.')});
      break;
    }
    case 'auth-signin':recoveryToken=null;authMode='signin';message='';render();break;
    case 'auth-forgot':recoveryToken=null;authMode='forgot';message='';render();break;
    case 'unsubscribe':run(async()=>{if(!customerAccount?.verified_at||!currentUser?.id)throw Error('Sign in to a verified customer account.');await api('gstore_customer_accounts?user_id=eq.'+encodeURIComponent(currentUser.id),{auth:true,method:'PATCH',data:{marketing_opt_in:false}});await loadAccount();if(customerAccount?.marketing_opt_in!==false)throw Error('Could not verify your email preference. Refresh your account before retrying.');message='Unsubscribed from optional email updates.';});break;
    case 'auth-resend':if(settings.customer_auth_ready){authMode='resend';message='';render()}break;
    case 'account-refresh':run(async()=>{await loadAccount();message='Account refreshed.'});break;
    case 'signout':run(signout);break;
    case 'track':run(async()=>{await loadTracking();message=''});break;
    }},true);
  document.addEventListener('change',e=>{const el=e.target;if(el.matches('[data-cloud-request]'))run(async()=>{await api('gstore_order_requests?id=eq.'+el.dataset.cloudRequest,{auth:true,method:'PATCH',data:{status:el.value}});await reloadAdmin();message='Request status updated.'})},true);
  // SHA-free product photos come from an explicitly constrained storage origin, not arbitrary submitted URLs.
  const deliveryCache=new Map();
  async function checkDelivery(p,fresh=false){try{const r=await api('rpc/gstore_delivery_check',{method:'POST',data:{p_pin:p,p_fresh:!!fresh}}),v={...window.GStoreCommerce.deliveryResult(r),automatic:r?.automatic===true&&Number(r?.fee)>0,fee:Number(r?.fee)||0,contact:r?.contact||""};deliveryCache.set(p+':'+!!fresh,v);return v}catch{const v={ok:false,message:'Delivery check temporarily unavailable. Please try again.',dates:[]};deliveryCache.set(p+':'+!!fresh,v);return v}}
  document.addEventListener('heartcraft:render',()=>{
    document.querySelectorAll('[data-upi-qr]').forEach(el=>{
      if(!window.QRCode||el.childElementCount)return;
      try{new window.QRCode(el,{text:el.dataset.upiQr,width:180,height:180,correctLevel:window.QRCode.CorrectLevel.M});el.removeAttribute('title')}catch{el.hidden=true}
    });
  });
  let trackingLoading=false,trackingLoadedFor='';
  let trackingPoll=null;
  function syncTrackingPoll(){const active=parse().page==='track'&&!parse().q.has('parcel')&&customerAccount?.verified_at&&currentUser?.id&&!admin;if(!active){if(trackingPoll){clearInterval(trackingPoll);trackingPoll=null}return}if(!trackingPoll)trackingPoll=setInterval(async()=>{if(document.hidden||document.querySelector('.pay-window[open]')||trackingLoading||busy||document.activeElement?.closest?.('.customer-order-card form')||parse().page!=='track')return;trackingLoading=true;const before=JSON.stringify([customerRequests,customerOrders]);try{await loadTracking();if((before!==JSON.stringify([customerRequests,customerOrders])||!document.querySelector('.journey-detail,.journey-list'))&&parse().page==='track'){message='';render()}}catch{}finally{trackingLoading=false}},15000)}
  document.addEventListener('heartcraft:render',()=>{syncTrackingPoll();if(parse().page==='track'&&!parse().q.has('parcel')&&customerAccount?.verified_at&&currentUser?.id&&!admin&&trackingLoadedFor!==currentUser.id&&!trackingLoading&&!trackingError){trackingLoading=true;loadTracking().then(()=>{if(parse().page==='track')render()}).catch(()=>{if(parse().page==='track')render()}).finally(()=>{trackingLoading=false;syncTrackingPoll()})}const node=document.getElementById('live-product-reviews');
    if(!node||node.dataset.loaded)return;
    const sku=node.dataset.sku;node.dataset.loaded=sku;
    const req={method:'POST',data:{p_sku:sku}};
    const eligible=!session?Promise.resolve({guest:true}):admin?Promise.resolve({}):api('rpc/gstore_review_eligibility',{...req,auth:true}).catch(()=>({error:true}));
    Promise.all([api('rpc/gstore_product_reviews',req).catch(()=>({error:true})),eligible]).then(([r,x])=>{
      if(!node.isConnected)return;
      const c=window.GStoreCommerce;
      node.innerHTML=c.reviewHTML(r)+c.productReviewBox(sku,x);
      const title=node.parentElement.querySelector('summary');if(title&&r&&!r.error&&Number.isSafeInteger(r.count)&&r.count>=0)title.textContent='Customer reviews ('+r.count+')';
    });
  });
  window.CloudStore={async studioMail(request){
    if(!admin)throw Error('Seller sign-in required.');
    const response=await fetch('/api/order-mail',{method:'POST',headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:JSON.stringify(request),cache:'no-store'});
    if(!response.ok)throw Error(request.preview?'Preview unavailable. Check order eligibility.':'Send unconfirmed. Check history and Gmail before retrying.');
    return response.json();
  },dispatchPrint,checkDelivery,offer,async setRazorpay(active){if(!admin)throw Error('Seller required');return gateway(active?'enable':'disable')},deliveryResult(p,fresh){return deliveryCache.get(p+':'+!!fresh)||{ok:false,message:'Check delivery availability for this PIN.',dates:[]}},asset,isAsset,adminHTML,requestHTML,trackHTML,accountHTML,previewImage:processImage,selectProduct(sku){if(!admin)return;activeSku=sku;activeJob='';clearPreviews();message=''},async sendOrderMail(){
      if(!admin)throw Error('Administrator access required');
      const r=await fetch('/api/order-mail',{method:'POST',headers:{Authorization:'Bearer '+await token()},cache:'no-store'});
      if(!r.ok)throw Error('Order saved. Email queued. Check Gmail settings or retry in Orders.');
      return r.json();
    },async sellerAPI(path,opts={}){if(!admin)throw Error('Administrator access required');return api(path,{...opts,auth:true})},async sellerRefresh(){if(!admin)throw Error('Administrator access required');await reloadAdmin();await reloadCatalog(false);},live:false,booted:false,get ready(){return ready},get unavailable(){return !ready&&!!error},get settings(){return settings},hydrate(){try{const raw=JSON.parse(document.getElementById('gstore-initial')?.textContent||'null');if(raw?.ok){settings=raw.settings||settings;setCatalog(mapRows(raw.rows));ready=true}else if(raw){window.CloudStore.live=true;catalog=[];error='Collection temporarily unavailable';}}catch{}},async boot(){
    if(window.CloudStore.booted)return;window.CloudStore.booted=true;const needRender=!ready||!!session||!!linkSession;if(!ready)await reloadCatalog(false);
    if(!session&&!linkSession&&settings.customer_auth_ready){
      await googleReturn();
      if(!session)fetch(base+'/auth/v1/settings',{headers:{apikey:key}}).then(response).then(data=>{
        googleEnabled=data.external?.google===true;
        const form=document.querySelector('#cloud-signin,#cloud-signup');
        if(googleEnabled&&form&&parse().page!=='admin'&&!document.querySelector('[data-cloud=google]'))form.insertAdjacentHTML('beforebegin',googleButton());
      }).catch(()=>{});
    }
    if(linkSession){
      const candidate=linkSession;linkSession=null;
      try{
        const user=await response(await fetch(base+'/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+candidate.access_token},cache:'no-store'}));
        if(session||!user?.email_confirmed_at||!user.id)throw Error();
        const isSeller=await response(await fetch(base+'/rest/v1/rpc/gstore_is_admin',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+candidate.access_token,'Content-Type':'application/json'},body:'{}'}));
        if(isSeller!==false)throw Error();
        accept({...candidate,user});message='Email verified.';
      }catch{message='Could not verify this link. Request a fresh email code or sign in.'}
    }
    if(session){try{await reloadAdmin();await loadAccount();if(!persistent)rememberCustomer();if(parse().page==='track'&&!parse().q.has('parcel'))await loadTracking()}catch(e){message=e.message}}
    if(needRender)render();
  }};
})();
