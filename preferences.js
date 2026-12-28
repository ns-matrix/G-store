// Optional first-party personalisation only. No ad or analytics scripts.
(()=>{
 const choice='giftoori.v1.preferences',historyKey='giftoori.v1.recent';
 let active='',recent=[],timer,manual=false;
 try{
  active=localStorage.getItem(choice)||'';
  const saved=active==='yes'?JSON.parse(localStorage.getItem(historyKey)||'[]'):[];
  if(Array.isArray(saved))recent=saved.filter(x=>typeof x==='string').slice(0,4);
 }catch{}
 const box=document.createElement('aside');
 box.className='gift-choice';box.hidden=true;box.setAttribute('aria-label','Cookie settings');
 box.innerHTML=`<div class="choice-heading"><span class="choice-box" aria-hidden="true"><i></i><b></b><em>♥</em></span><div><small>SNEHFETTI</small><h2>Remember your favourites?</h2></div></div>
 <p>We use essential storage for sign-in and your bag. May we also remember your last four viewed gifts on this device? Change this anytime in Cookie settings.</p>
 <div><button type="button" data-save="no">Essentials only</button><button type="button" data-save="yes">Allow recent gifts</button></div>`;
 document.body.append(box);
 let opener;
 function show(button){
  manual=!!button;opener=button;box.hidden=false;
  if(button)box.querySelector('button').focus();
 }
 function update(){
  const {page,q}=parse();
  if(!manual&&page!=='home')box.hidden=true;
  if(page==='home'&&!active&&box.hidden&&!timer)timer=setTimeout(()=>{
    timer=null;if(!active&&parse().page==='home'&&!manual)show();
  },1700);
  const item=page==='product'&&prod(q.get('sku'));
  if(active==='yes'&&item){
   recent=[item.sku,...recent.filter(x=>x!==item.sku)].slice(0,4);
   try{localStorage.setItem(historyKey,JSON.stringify(recent))}catch{}
  }
  document.getElementById('recent-gifts')?.remove();
  const valid=recent.map(prod).filter(Boolean);
  if(page==='home'&&active==='yes'&&valid.length){
    const shelf=document.createElement('section');shelf.className='wrap section slim';shelf.id='recent-gifts';
    shelf.innerHTML='<h2>Recently viewed</h2>'+productGrid(valid);
    document.getElementById('main').append(shelf);
  }
 }
 document.addEventListener('heartcraft:render',update);
 document.addEventListener('click',e=>{
  const button=e.target.closest('[data-privacy]');
  if(button)show(button);
 });
 function close(){
  manual=false;box.hidden=true;opener?.focus({preventScroll:true});
 }
 document.addEventListener('keydown',e=>{if(!box.hidden&&e.key==='Escape')close()});
 box.addEventListener('click',e=>{
  if(!e.target.dataset.save)return;
  active=e.target.dataset.save;
  if(active==='no')recent=[];
  try{
   if(active==='no')localStorage.removeItem(historyKey);
   localStorage.setItem(choice,active);
  }catch{toast('This choice only applies while this page is open.')}
  close();update();
 });
})();
