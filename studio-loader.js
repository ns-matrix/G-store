// Keep the interactive photo controls available on devices without WebGL.
let studio, seller, supported;
function canRender(){
  if(supported!==undefined)return supported;
  try{
    const canvas=document.createElement('canvas');
    const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
    supported=!!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }catch{supported=false}
  return supported;
}
function photoMode(root){
  if(!root?.isConnected)return;
  root.dataset.ready='false';
  const mode=root.querySelector('[data-studio-mode]');
  if(mode)mode.textContent='Photo preview';
  const description=root.querySelector('[data-studio-description]');
  if(description)description.textContent='Showing a photo preview on this device. Drag to tilt or use the controls to zoom.';
}
function ensureStudio(){
  const root=document.querySelector('.studio3d[data-scene]');
  if(root&&!studio){
    if(canRender())studio=import('./scene3d.js').catch(()=>{studio=null;photoMode(document.querySelector('.studio3d[data-scene]'))});
    else photoMode(root);
  }
  if(document.querySelector('.seller-shell')&&!seller)
    seller=import('./seller-model.js').catch(()=>{seller=null});
}
document.addEventListener('heartcraft:render',ensureStudio);
ensureStudio();
