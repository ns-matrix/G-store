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
