(() => {
 const frame=document.getElementById('frame'),route=document.getElementById('route'),size=document.getElementById('size'),out=document.getElementById('result');
 function measure(){
  try{const doc=frame.contentDocument,root=doc.documentElement;
   const width=root.clientWidth,scroll=root.scrollWidth,h=doc.querySelector('h1')?.innerText||'(loading)';
   const broken=[...doc.images].filter(i=>i.complete&&i.currentSrc&&!i.naturalWidth).length;
   out.textContent=(scroll<=width+1?'PASS':'FAIL')+' · '+frame.contentWindow.location.pathname+' · viewport '+width+' px · document '+scroll+' px · broken loaded images '+broken+'\nHeading: '+h;
  }catch{out.textContent='Preview unavailable.';}
 }
 frame.addEventListener('load',()=>setTimeout(measure,1450));
 route.addEventListener('change',()=>{out.textContent='Loading preview…';frame.src=route.value;});
 size.addEventListener('change',()=>{frame.width=size.value;setTimeout(measure,300)});
 document.getElementById('measure').addEventListener('click',measure);
})();
document.querySelector('#test-layout').addEventListener('click',async function(){
 const frame=document.querySelector('#frame'),report=document.querySelector('#report');
 const routes=document.querySelector('#route'),size=document.querySelector('#size');
 const widths=Array.from(size.options,o=>Number(o.value));
 const failures=[];let count=0;
 const paint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 this.disabled=routes.disabled=size.disabled=true;
 try{
  for(const option of routes.options){
   report.textContent='Testing '+option.textContent+' · '+count+' checked';
   await new Promise(resolve=>{frame.addEventListener('load',resolve,{once:true});frame.src=option.value});
   const doc=frame.contentDocument;
   // Wait for rendered text and fonts before comparing layout bounds.
   await doc.fonts.ready;
   for(const w of widths){
    frame.width=w;await paint();
    const root=doc.documentElement;
    if(root.scrollWidth>root.clientWidth+1||!doc.querySelector('#main h1,#main h2')||doc.querySelector('.seo-initial')){
     failures.push(option.textContent+' '+w+'px ('+root.scrollWidth+'px)');
    }
    count++;
   }
  }
  report.textContent=(count-failures.length)+'/'+count+' fit. '+failures.join(' · ');
 }finally{this.disabled=routes.disabled=size.disabled=false;frame.width=size.value;frame.src=routes.value}
});
