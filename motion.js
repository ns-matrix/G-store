/* HeartCraft's original motion system. The shopping flow never waits for animation. */
const HCMotion = (() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const small = matchMedia('(max-width: 760px)');
  let intro = null, introTimer = 0, introFrame = 0, routeKey = '', observer = null, zoomSource = null, replayNext = false;
  function isHome(){return typeof parse==='function'?parse().page==='home':(!location.hash&&location.pathname==='/')}
  function seen(){try{return sessionStorage.getItem('heartcraft.motion.seen')==='1'}catch{return false}}
  function remember(){try{sessionStorage.setItem('heartcraft.motion.seen','1')}catch{}}
  function filmButton(video) {
    const button=video.closest('.hero-film')?.querySelector('[data-film-toggle]');
    if(!button)return;
    const playing=!video.paused&&!video.ended;
    button.textContent=playing?'Pause film':video.ended?'Replay film':'Play film';
    button.setAttribute('aria-label',button.textContent);
  }
  function playFilm(){
    const video=document.querySelector('.hero-film video');
    if(video?.closest('.hero-film')?.classList.contains('show-film')&&!reduce.matches&&video.paused&&!video.ended)video.play().catch(()=>{filmButton(video);video.closest('.hero-film')?.classList.remove('show-film')});
  }
  function closeIntro(immediate=false){
    if(!intro)return;
    const element=intro;
    if(element.dataset.leaving==='true'&&!immediate)return;
    cancelAnimationFrame(introFrame); clearTimeout(introTimer);
    element.dataset.leaving='true';
    const finish=()=>{
      if(intro!==element)return;
      const restoreFocus=element.contains(document.activeElement);
      element.remove(); intro=null;
      document.body.classList.remove('hc-intro-active');
      if(restoreFocus)document.querySelector('#main')?.focus({preventScroll:true});
      playFilm();
    };
    if(immediate)finish();else introTimer=setTimeout(finish,570);
  }
  function runIntro(force=false){
    if(reduce.matches||intro||!force)return false;
    remember(); 
    const root=document.createElement('div');
    root.className='hc-intro';
    root.setAttribute('role','region');
    root.setAttribute('aria-label','Giftoori opening animation');
    root.innerHTML=`
      <div class="hc-curtain hc-curtain-left"></div><div class="hc-curtain hc-curtain-right"></div>
      <div class="hc-intro-center" aria-hidden="true">
        <img class="intro-logo" src="/assets/brand/giftoori-mark-v2.webp" width="160" height="160" alt="">
        <div class="hc-letter-grid">${[...'GIFTOORI'].map((letter,i)=>`<span style="--i:${i}">${letter}</span>`).join('')}</div>
        <div class="hc-intro-studio">STUDIO</div>
      </div>
      <div class="hc-intro-status" aria-hidden="true"><span class="hc-intro-counter">00</span><span class="hc-counter-percent">%</span><div class="hc-intro-progress"><i></i></div></div>
      <button type="button" class="hc-intro-skip">Skip intro <span aria-hidden="true">↗</span></button>`;
    intro=root; document.body.append(root); document.body.classList.add('hc-intro-active');
    const heroVideo=document.querySelector('.hero-film video');if(heroVideo){heroVideo.pause();if(force&&heroVideo.readyState>0)heroVideo.currentTime=0}
    root.querySelector('button').addEventListener('click',()=>closeIntro(true));
    const start=performance.now(),counter=root.querySelector('.hc-intro-counter'),bar=root.querySelector('.hc-intro-progress i');
    const tick=now=>{
      if(intro!==root)return;
      const p=Math.min(1,(now-start)/1210),v=Math.round(100*(1-Math.pow(1-p,1.7)));
      counter.textContent=String(v).padStart(2,'0');bar.style.width=v+'%';
      if(p<1)introFrame=requestAnimationFrame(tick);else closeIntro();
    };
    introFrame=requestAnimationFrame(tick);
    // Fail closed even in throttled tabs or if requestAnimationFrame is suspended.
    introTimer=setTimeout(()=>closeIntro(true),2300);
    return true;
  }
  function bindFilm(){
    const video=document.querySelector('.hero-film video');
    if(!video)return;
    for(const event of ['play','pause','ended','error'])video.addEventListener(event,()=>{filmButton(video);if(event==='error')video.closest('.hero-film')?.classList.remove('show-film')});
    const button=video.closest('.hero-film').querySelector('[data-film-toggle]');
    button.addEventListener('click',()=>{
      video.closest('.hero-film').classList.add('show-film');if(video.error){video.load();}
      if(video.paused||video.ended){if(video.ended)video.currentTime=0;video.play().catch(()=>{filmButton(video);video.closest('.hero-film')?.classList.remove('show-film')})}
      else video.pause();
    });
    filmButton(video);
  }
  function watchImages(){
    observer?.disconnect();
    if(reduce.matches||!('IntersectionObserver' in window))return;
    // Observe only visual cards, not whole sections or interaction controls.
    observer=new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting){
        entry.target.classList.add('hc-reveal');observer.unobserve(entry.target);
      }
    },{threshold:.12});
    [...document.querySelectorAll('.category-card,.product-card,.builder-banner')].forEach((item,i)=>{
      if(!item.classList.contains('hc-reveal')){item.style.setProperty('--reveal-delay',Math.min(i%4,3)*61+'ms');observer.observe(item)}
    });
  }
  function onRender(){
    const key=typeof parse==='function'?parse().page:(location.hash.split('?')[0]||'#home');
    const changed=key!==routeKey;routeKey=key;
    if(intro&&!isHome())closeIntro(true);
    const main=document.querySelector('#main');
    if(changed&&!reduce.matches) {
      main.classList.remove('hc-page-enter'); 
      // A new content subtree is already in the DOM; animate it without delaying navigation.
      main.classList.add('hc-page-enter');
      const head=main.querySelector('.page-head');
      if(head)head.classList.add('hc-heading-reveal');
      const studio=main.querySelector('.pdp .studio-viewport');
      if(studio)studio.classList.add('hc-zoom-enter');
    }
    bindFilm();watchImages();
    if(isHome()&&changed){const replay=replayNext;replayNext=false;if(!runIntro(replay))playFilm()}
    else if(isHome()&&!intro)playFilm();
    if(zoomSource && !document.contains(zoomSource))zoomSource=null;
  }
  // Zoom from the chosen photograph into the new product stage. Native when available;
  // the independent floating photo animation provides the same interaction elsewhere.
  function fallbackZoom(active,render){
    const image=active.querySelector('img');
    if(!image?.complete||!image.naturalWidth||!image.animate){render();return}
    const start=image.getBoundingClientRect(),src=image.currentSrc||image.src;
    render();
    const target=document.querySelector('.product-studio .studio-viewport');
    if(!target||start.width<1||start.height<1)return;
    const end=(target.querySelector('.studio-fallback .product-cutout')||target).getBoundingClientRect();
    if(end.width<1||end.height<1)return;
    const ghost=document.createElement('img');ghost.className='hc-photo-zoom';ghost.src=src;ghost.alt='';ghost.setAttribute('aria-hidden','true');
    Object.assign(ghost.style,{left:start.left+'px',top:start.top+'px',width:start.width+'px',height:start.height+'px'});
    document.body.append(ghost);
    const dx=end.left-start.left,dy=end.top-start.top,sx=end.width/start.width,sy=end.height/start.height;
    const animation=ghost.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${dx}px,${dy}px) scale(${sx},${sy})`,opacity:0.96,offset:.82},{transform:`translate(${dx}px,${dy}px) scale(${sx},${sy})`,opacity:0}],{duration:440,easing:'cubic-bezier(.22,.75,.15,1)',fill:'both'});
    const remove=()=>ghost.remove();animation.finished.then(remove,remove);setTimeout(remove,650);
  }
  function renderRoute(render,route){
    const active=zoomSource;
    zoomSource=null;
    if(reduce.matches||!active?.isConnected||route.page!=='product'){render();return}
    if(small.matches||!document.startViewTransition){fallbackZoom(active,render);return}
    active.style.viewTransitionName='hc-product-photo';
    const tx=document.startViewTransition(()=>{
      active.style.viewTransitionName='';
      render();
      const target=document.querySelector('.product-studio .studio-viewport');
      if(target)target.style.viewTransitionName='hc-product-photo';
    });
    const clear=()=>{active.style.viewTransitionName='';const target=document.querySelector('.product-studio .studio-viewport');if(target)target.style.viewTransitionName=''};
    tx.finished.then(clear,clear);tx.ready.catch(()=>{});
  }
  document.addEventListener('click',event=>{
    if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const card=event.target.closest('.product-card');
    if(card&&event.target.closest('a[href^="#product"],a[href^="/gifts/"]'))zoomSource=card.querySelector('.product-image');
    if(event.target.closest('[data-motion-replay]')){if(isHome()){window.scrollTo({top:0,behavior:'instant'});runIntro(true)}else{replayNext=true;nav('home')}}
  });
  document.addEventListener('keydown',e=>{if(!intro)return;if(e.key==='Escape'){e.preventDefault();closeIntro(true)}else if(e.key==='Tab'){e.preventDefault();intro.querySelector('button')?.focus()}});
  reduce.addEventListener?.('change',()=>{if(reduce.matches){closeIntro(true);document.querySelector('.hero-film video')?.pause();observer?.disconnect()}});
  document.addEventListener('heartcraft:render',onRender);
  document.addEventListener('heartcraft:results',watchImages);
  return {renderRoute};
})();

function motionHero(){
  return `<section class="hero cinematic-hero">
    <div class="hero-copy">
      <span class="eyebrow">Thoughtfully made. Beautifully gifted.</span>
      <h1>Make every gift a little more you.</h1>
      <p>Personalised gifts, beautifully curated hampers and an interactive gift studio. Create something as special as the person receiving it.</p>
      <div class="hero-cta"><a class="button" href="#shop">Explore gifts ${icon('arrow')}</a><a class="button secondary" href="#builder">Build your own hamper</a></div>
    </div>
    <div class="hero-visual hero-film">
      <div class="hero-film-mask">
        <img class="brand-hero-image" src="/assets/brand/giftoori-banner.webp" width="2048" height="640" fetchpriority="high" decoding="async" alt="Burgundy gift box with champagne ribbon, curated hamper and framed keepsake"><video muted playsinline preload="none" poster="/assets/heartcraft-film-poster.webp" aria-label="Silent montage of three sample gifts"><source src="/assets/heartcraft-film.webm" type="video/webm"></video>
      </div>
      <div class="film-controls"><span>Giftoori gifting collection · illustrative imagery</span><button type="button" data-film-toggle>Play film</button></div>
    </div>
  </section>`
}

function motionGiftComposition(){return `<div class="story-products" role="img" aria-label="Sample bouquet, ribbon-wrapped gift and teddy bear">
<div class="story-shadow"></div>
${cutoutImg(30592534,'','lazy')}
${cutoutImg(5713625,'','lazy')}
${cutoutImg(35579568,'','lazy')}
</div>`}
