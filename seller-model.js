/* Independent admin GLB inspector. Only embedded assets accepted; actual model
   geometry is rendered with the existing pinned Three.js dependency. */
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
let active=null,serial=0;
const loader=new GLTFLoader();
function disposeTree(root){root?.traverse(o=>{o.geometry?.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])if(m){for(const k of Object.keys(m))if(m[k]?.isTexture)m[k].dispose();m.dispose()}})}
function dispose(){serial++;if(!active)return;const a=active;active=null;cancelAnimationFrame(a.frame);a.resize?.disconnect();a.controls.dispose();disposeTree(a.scene);a.renderer.dispose();a.renderer.domElement.remove();if(a.root.isConnected)a.root.dataset.modelReady='false'}
function camera(a,view='reset'){
 const positions={front:[0,.12,3.8],back:[0,.12,-3.8],top:[0,3.8,.08],reset:[3,1.6,3]};
 a.controls.target.set(0,0,0);a.camera.position.set(...positions[view]||positions.reset);a.controls.update();
}
async function mount(root,source){
 dispose();const gen=serial;if(!root?.isConnected||!source)return;
 const host=root.querySelector('[data-model-canvas]'),status=root.querySelector('[data-model-status]');root.dataset.modelReady='false';status.textContent='Validating embedded GLB…';
 let model, renderer, controls,scene;
 try{
  let file=source;
  if(typeof source==='string'){
   if(!source.startsWith('blob:')&&!CloudStore.isAsset(source))throw Error('Model is not from approved storage.');
   const r=await fetch(source);if(!r.ok)throw Error('Model download failed.');file=await r.blob();
  }
  const blob=await validateGLB(new File([file],'model.glb',{type:'model/gltf-binary'}));if(gen!==serial||!root.isConnected)return;
  status.textContent='Loading actual model…';
  const gltf=await loader.parseAsync(await blob.arrayBuffer(),'');model=gltf.scene;
  if(gen!==serial||!root.isConnected){disposeTree(model);return}
  const bbox=new THREE.Box3().setFromObject(model),size=bbox.getSize(new THREE.Vector3()),center=bbox.getCenter(new THREE.Vector3()),extent=Math.max(size.x,size.y,size.z);
  if(bbox.isEmpty()||!Number.isFinite(extent)||extent<=0)throw Error('The GLB has no inspectable geometry.');
  const unit=2/extent,container=new THREE.Group();model.position.sub(center);container.add(model);container.scale.setScalar(unit);
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;
  scene=new THREE.Scene();scene.add(container);scene.add(new THREE.HemisphereLight(0xffffff,0xa299aa,2.6));
  const light=new THREE.DirectionalLight(0xfff8ef,2.6);light.position.set(4,5,4);scene.add(light);const fill=new THREE.DirectionalLight(0xffffff,1.2);fill.position.set(-4,2,-4);scene.add(fill);
  const cam=new THREE.PerspectiveCamera(40,1,.01,100);controls=new OrbitControls(cam,renderer.domElement);controls.enableDamping=true;controls.enablePan=true;controls.minDistance=.7;controls.maxDistance=10;
  host.replaceChildren(renderer.domElement);renderer.domElement.setAttribute('aria-label','Interactive 3D model');renderer.domElement.setAttribute('tabindex','0');
  const a={root,renderer,scene,camera:cam,controls,frame:0,resize:null};active=a;
  camera(a);const resize=()=>{if(!root.isConnected)return;const w=host.clientWidth,h=host.clientHeight;if(w&&h){renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}};a.resize=new ResizeObserver(resize);a.resize.observe(host);root.dataset.modelReady='true';resize();
  status.textContent='GLB loaded · '+(blob.size/1024/1024).toFixed(2)+' MB';
  const tick=()=>{if(active!==a)return;if(!root.isConnected){dispose();return}controls.update();renderer.render(scene,cam);a.frame=requestAnimationFrame(tick)};tick();
  renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();if(active===a){dispose();status.textContent='WebGL context lost. Reload the model to inspect it.'}});
 }catch(err){if(gen!==serial)return;if(active?.root===root)dispose();else {controls?.dispose();if(scene)disposeTree(scene);else if(model)disposeTree(model);renderer?.dispose()}root.dataset.modelReady='false';status.textContent=/webgl|context/i.test(err.message)?'GLB validated, but WebGL is unavailable in this browser. Use a WebGL-capable browser for 3D inspection.':err.message||'Model could not be rendered.'}
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-model-camera]');if(b&&active?.root===b.closest('[data-seller-model-root]'))camera(active,b.dataset.modelCamera)});
document.addEventListener('heartcraft:render',()=>{if(active&&!active.root.isConnected)dispose()});
window.SNEHFETTIModel={mount,dispose};
const first=document.querySelector('[data-seller-model-root][data-model-url]');if(first?._pendingModel||first?.dataset.modelUrl)mount(first,first._pendingModel||first.dataset.modelUrl);
