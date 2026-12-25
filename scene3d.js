/* WebGL studio. True 3D packaging; photo-derived relief meshes or user-supplied GLB models. */
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

let active=null, refreshSerial=0, unavailable=false;
const loader=new GLTFLoader(), clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const prefersReduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const data=window.HCStudioData;
function disposeObject(obj){obj.traverse(o=>{if(o.geometry)o.geometry.dispose();const materials=Array.isArray(o.material)?o.material:[o.material];for(const m of materials)if(m){for(const k of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap','alphaMap','aoMap'])if(m[k])m[k].dispose();m.dispose()}})}
function clear(group){for(const x of [...group.children]){group.remove(x);disposeObject(x)}}
function imageFrom(src){return new Promise((resolve,reject)=>{const im=new Image();if(!/^data:/.test(src))im.crossOrigin='anonymous';im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Photo could not be loaded'));im.src=src})}
function material(c,roughness=.85){return new THREE.MeshStandardMaterial({color:c,roughness,metalness:0})}
function cuboid(w,h,d,mat,x,y,z,shadow=true){const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);mesh.castShadow=shadow;mesh.receiveShadow=true;return mesh}
function disk(r,h,mat,y){const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,96),mat);m.position.y=y;m.castShadow=true;m.receiveShadow=true;return m}
function setCaption(a,mode,caption){a.mode=mode;a.caption=caption;if(a.root?.isConnected){const m=a.root.querySelector('[data-studio-mode]'),c=a.root.querySelector('[data-studio-description]');if(m)m.textContent=mode;if(c)c.textContent=caption;const b=a.root.querySelector('[data-studio-action="back"]');if(b){b.disabled=mode!=='360° model';b.setAttribute('aria-disabled',String(b.disabled));b.title=b.disabled?'Attach a real GLB model to inspect the back':'Back view'}}}
function configureCamera(a,view='angle'){
 const kind=a.kind,full=a.mode==='360° model';const target=kind==='product'?new THREE.Vector3(0,1.3,0):new THREE.Vector3(0,.8,0);
 const distance=kind==='product'?6.0:7.7;
 let angle=kind==='product'?.27:.61,polar=kind==='product'?1.35:.99;
 if(view==='front'){angle=0;polar=kind==='product'?1.47:1.13}
 if(view==='back'&&full){angle=Math.PI;polar=1.47}
 if(view==='top'){angle=0;polar=.34}
 a.controls.target.copy(target);a.camera.position.copy(target).add(new THREE.Vector3(distance*Math.sin(polar)*Math.sin(angle),distance*Math.cos(polar),distance*Math.sin(polar)*Math.cos(angle)));
 a.controls.update();a.camera.updateProjectionMatrix();
}
function makeRenderer(root,kind){
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));renderer.setClearColor(0x000000,0);
 renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 renderer.domElement.setAttribute('aria-hidden','true');renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();if(active?.renderer===renderer){active.root.dataset.ready='false';release()}});
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(40,1,.05,100),controls=new OrbitControls(camera,renderer.domElement);
 controls.enableDamping=true;controls.dampingFactor=.09;controls.enablePan=false;controls.minDistance=kind==='product'?3.0:4.1;controls.maxDistance=kind==='product'?9.0:11.8;controls.minPolarAngle=.33;controls.maxPolarAngle=1.49;
 if(kind==='product'){controls.minAzimuthAngle=-1.03;controls.maxAzimuthAngle=1.03}
 scene.add(new THREE.HemisphereLight(0xffffff,0xb89e8f,2.3));
 const key=new THREE.DirectionalLight(0xfff7e9,2.2);key.position.set(3.4,8,5);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-4;key.shadow.camera.right=4;key.shadow.camera.top=4;key.shadow.camera.bottom=-4;key.shadow.normalBias=.025;key.shadow.bias=-.0004;key.shadow.radius=3;scene.add(key);
 const fill=new THREE.DirectionalLight(0xffffff,.7);fill.position.set(-5,4,-3);scene.add(fill);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(24,24),new THREE.ShadowMaterial({color:0x806758,opacity:.20}));floor.rotation.x=-Math.PI/2;floor.position.y=-.03;floor.receiveShadow=true;scene.add(floor);
 const base=new THREE.Group(),content=new THREE.Group();scene.add(base,content);
 const a={root,kind,renderer,scene,camera,controls,base,content,items:new Map(),resize:null,frame:null,lid:null,closed:false,serial:0,mode:'Photo depth',caption:'',colorKey:'',productKey:'',modelPending:false};
 if(kind==='product'){
   base.add(disk(1.46,.18,material(0xe4d2bf),.09),disk(1.40,.055,material(0xf5e9db),.194));
   const ring=new THREE.Mesh(new THREE.TorusGeometry(1.414,.012,8,80),material(0xb4946a,.65));ring.rotation.x=Math.PI/2;ring.position.y=.226;base.add(ring);
 }
 return a;
}
function attach(a,root){
 if(a.resize)a.resize.disconnect();
 a.root=root;const host=root.querySelector('.scene-host');host.appendChild(a.renderer.domElement);
 const fit=()=>{if(!host.isConnected)return;let w=host.clientWidth,h=host.clientHeight;if(w<8||h<8)return;a.renderer.setSize(w,h,false);a.camera.aspect=w/h;a.camera.updateProjectionMatrix()};
 a.resize=new ResizeObserver(fit);a.resize.observe(host);fit();root.dataset.ready='true';
 if(a.caption)setCaption(a,a.mode,a.caption);
}
function release(){if(!active)return;const a=active;active=null;a.serial++;cancelAnimationFrame(a.frame);a.resize?.disconnect();a.controls.dispose();disposeObject(a.scene);a.renderer.dispose();a.renderer.domElement.remove()}
function animate(a){
 if(active!==a)return;
 a.controls.update();
 const ease=prefersReduced?1:.12;
 if(a.lid){a.lid.rotation.x+=( (a.closed?0:-1.48)-a.lid.rotation.x)*ease;
   for(const v of a.items.values()){
     const g=v.group;if(!g)continue;const closed=a.closed;
     const targetScale=(closed?.22:1)*(v.baseScale||1);const targetY=closed?.31:v.targetY;
     g.scale.lerp(new THREE.Vector3(targetScale,targetScale,targetScale),ease);g.position.y+=(targetY-g.position.y)*ease;
     g.visible=!closed||a.lid.rotation.x<-.20;
   }
 }
 a.renderer.render(a.scene,a.camera);a.frame=requestAnimationFrame(()=>animate(a));
}
// Each occupied pixel cell becomes a textured volume. The alpha silhouette is retained;
// shallow depth is inferred, not a scan. The camera limits rotation to truthful front/side previews.
async function relief(src,height,maxWidth){
 const im=await imageFrom(src),texture=new THREE.Texture(im);texture.colorSpace=THREE.SRGBColorSpace;texture.needsUpdate=true;texture.anisotropy=4;
 const aspect=im.naturalWidth/im.naturalHeight;let h=Math.min(height,maxWidth/aspect),w=h*aspect;
 const long=92,nx=aspect>=1?long:Math.max(24,Math.round(long*aspect)),ny=aspect>=1?Math.max(24,Math.round(long/aspect)):long;
 const canvas=document.createElement('canvas');canvas.width=nx;canvas.height=ny;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,nx,ny);let pixels;
 try{pixels=ctx.getImageData(0,0,nx,ny).data}catch{pixels=null}
 const occupied=(x,y)=>x>=0&&y>=0&&x<nx&&y<ny&&(!pixels||pixels[(y*nx+x)*4+3]>72);
 const dist=new Float32Array(nx*ny);for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const k=j*nx+i;dist[k]=occupied(i,j)?(i===0||j===0||i===nx-1||j===ny-1?1:100):0;if(i)dist[k]=Math.min(dist[k],dist[k-1]+1);if(j)dist[k]=Math.min(dist[k],dist[k-nx]+1)}
 for(let j=ny-1;j>=0;j--)for(let i=nx-1;i>=0;i--){const k=j*nx+i;if(i+1<nx)dist[k]=Math.min(dist[k],dist[k+1]+1);if(j+1<ny)dist[k]=Math.min(dist[k],dist[k+nx]+1)}
 const depth=(x,y)=>Math.min(1,Math.max(dist[clamp(y,0,ny-1)*nx+clamp(x,0,nx-1)]||0,1)/14)*h*.09+.025;
 const front={p:[],u:[]},sides={p:[],u:[]},back={p:[],u:[]};
 const pt=(i,j,z)=>[(i/nx-.5)*w,(.5-j/ny)*h+h/2,z,i/nx,1-j/ny];
 function quad(arr,a,b,c,d){for(const q of [a,b,c,a,c,d]){arr.p.push(q[0],q[1],q[2]);arr.u.push(q[3],q[4])}}
 const rear=-Math.max(.035,h*.035);
 for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)if(occupied(x,y)){
   const tl=pt(x,y,depth(x,y)),bl=pt(x,y+1,depth(x,y+1)),br=pt(x+1,y+1,depth(x+1,y+1)),tr=pt(x+1,y,depth(x+1,y));
   const a=pt(x,y,rear),b=pt(x,y+1,rear),c=pt(x+1,y+1,rear),d=pt(x+1,y,rear);
   quad(front,tl,bl,br,tr);quad(back,d,c,b,a);
   if(!occupied(x-1,y))quad(sides,a,b,bl,tl);
   if(!occupied(x+1,y))quad(sides,tr,br,c,d);
   if(!occupied(x,y-1))quad(sides,tl,tr,d,a);
   if(!occupied(x,y+1))quad(sides,b,c,br,bl);
 }
 const geo=o=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(o.p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(o.u,2));g.computeVertexNormals();g.computeBoundingSphere();return g};
 const group=new THREE.Group();
 const fm=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,alphaTest:.16});
 const sm=new THREE.MeshStandardMaterial({map:texture,color:0xa79488,roughness:1,side:THREE.DoubleSide,alphaTest:.12});
 const bm=new THREE.MeshStandardMaterial({color:0x8d7769,roughness:1,side:THREE.DoubleSide});
 for(const [arr,mat] of [[front,fm],[sides,sm],[back,bm]]){if(arr.p.length){const m=new THREE.Mesh(geo(arr),mat);m.castShadow=true;m.receiveShadow=false;group.add(m)}}
 group.userData.photoRelief=true;group.userData.height=h;return group
}
async function productObject(info,height,maxWidth){
 const model=await data.model(info.sku);
 if(model){try{const gltf=await loader.parseAsync(await model.arrayBuffer(),'');const obj=gltf.scene;const bounds=new THREE.Box3().setFromObject(obj),size=bounds.getSize(new THREE.Vector3());if(size.lengthSq()===0)throw Error('Empty mesh');const s=Math.min(height/Math.max(size.y,.001),maxWidth/Math.max(size.x,size.z,.001));obj.scale.setScalar(s);const box=new THREE.Box3().setFromObject(obj),center=box.getCenter(new THREE.Vector3());obj.position.set(-center.x,-box.min.y,-center.z);obj.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}});const group=new THREE.Group();group.add(obj);group.userData.realModel=true;return group}catch(err){console.warn('Attached model could not load; using photo preview.',err.message)}}
 return relief(info.src,height,maxWidth)
}
async function mountProduct(a,info){
 if(!info)return;const key=info.sku+'|'+info.src.slice(0,100)+'|'+info.src.length;
 if(a.productKey===key)return;a.productKey=key;const serial=++a.serial;
 clear(a.content);setCaption(a,'Photo depth','Loading background-free product preview…');
 try{const g=await productObject(info,2.22,2.55);if(active!==a||serial!==a.serial){disposeObject(g);return}g.position.y=.23;a.content.add(g);
 const real=!!g.userData.realModel;a.controls.minAzimuthAngle=real?-Infinity:-1.03;a.controls.maxAzimuthAngle=real?Infinity:1.03;
 setCaption(a,real?'360° model':'Photo depth',real?'Drag to inspect the attached 3D model from every angle.':'Original photograph on a shallow 3D relief. The actual back and dimensions require a real model.');
 configureCamera(a,'angle');
 }catch(err){a.root.dataset.ready='false';console.warn('Product photo preview unavailable:',err.message)}
}
function basketMaterial(color){const canvas=document.createElement('canvas');canvas.width=canvas.height=128;const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,128,128);for(let y=0;y<128;y+=14)for(let x=0;x<128;x+=18){ctx.fillStyle=(x/18+y/14)%2?'#bca081':'#9c7957';ctx.fillRect(x,y,17,7);ctx.fillStyle='#d4b696';ctx.fillRect(x,y+8,17,2)}const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(3,2);return new THREE.MeshStandardMaterial({map:t,roughness:.95})}
function makeBox(a,pack){
 clear(a.base);a.lid=null;const w=3.45,d=2.55,wall=.16,bottom=.19,baseY=.12,wallH=.63;
 const outer=()=>pack.id==='basket'?basketMaterial(pack.color):material(pack.color),inside=()=>material(0xf0dcca),ribbon=()=>material(0xa7254f,.65);
 a.base.add(cuboid(w,bottom,d,outer(),0,baseY,0));
 const y=baseY+bottom/2+wallH/2;
 for(const x of [-w/2+wall/2,w/2-wall/2]){a.base.add(cuboid(wall,wallH,d,outer(),x,y,0));a.base.add(cuboid(.035,wallH-.04,d-.15,inside(),x>0?x-.09:x+.09,y,0))}
 for(const z of [-d/2+wall/2,d/2-wall/2]){a.base.add(cuboid(w-2*wall,wallH,wall,outer(),0,y,z));a.base.add(cuboid(w-.35,wallH-.04,.03,inside(),0,y,z>0?z-.09:z+.09))}
 const paper=material(0xe9cbb5);a.base.add(cuboid(w-.32,.1,d-.32,paper,0,.27,0));
 // Small folded paper elements give the box a physical interior texture.
 const tissue=new THREE.Group();for(let i=0;i<12;i++){let x=-1.42+(i%6)*.56,z=i<6?-.95:.95;const fold=cuboid(.34,.08,.22,material(i%2?0xf6e2d6:0xe9c5bb),x,.36,z,false);fold.rotation.y=(i%3-1)*.25;tissue.add(fold)}a.base.add(tissue);
 const pivot=new THREE.Group();pivot.position.set(0,.91,-d/2-.03);a.base.add(pivot);
 pivot.add(cuboid(w+.15,.13,d+.15,outer(),0,0,d/2));
 pivot.add(cuboid(w+.17,.17,.11,outer(),0,-.055,d+.03));pivot.add(cuboid(w+.17,.17,.11,outer(),0,-.055,-.03));for(const x of [-w/2-.045,w/2+.045])pivot.add(cuboid(.11,.17,d+.18,outer(),x,-.055,d/2));
 pivot.add(cuboid(.27,.013,d+.16,ribbon(),0,.077,d/2));pivot.add(cuboid(w+.15,.013,.25,ribbon(),0,.078,d/2));
 // Ribbon loops on the real lid geometry.
 const bowMat=material(0xb82f58,.5);for(const sign of [-1,1]){const loop=new THREE.Mesh(new THREE.TorusGeometry(.24,.047,12,32),bowMat.clone());loop.scale.set(1.55,.65,1);loop.rotation.x=-Math.PI/2;loop.rotation.z=sign*.22;loop.position.set(sign*.25,.13,d/2);loop.castShadow=true;pivot.add(loop)}
 pivot.add(cuboid(.20,.11,.19,bowMat,0,.14,d/2));
 a.lid=pivot;pivot.rotation.x=a.closed?0:-1.48;a.colorKey=pack.id;
}
const spots={1:[[0,0]],2:[[-.79,-.12],[.79,-.12]],3:[[-.84,-.55],[.84,-.55],[0,.62]],4:[[-.82,-.56],[.82,-.56],[-.82,.55],[.82,.55]]};
async function mountHamper(a,info){
 a.closed=info.closed;if(a.colorKey!==info.package.id)makeBox(a,info.package);
 const key=info.items.map(x=>x.variant+'|'+x.src.length+'|'+x.src.slice(-24)).join('~');
 if(a.productKey===key){return}a.productKey=key;const serial=++a.serial;
 const keep=new Set(info.items.map(x=>x.variant));for(const [id,v] of a.items.entries())if(!keep.has(id)){if(v.group){a.content.remove(v.group);disposeObject(v.group)}a.items.delete(id)}
 const n=info.items.length,positions=spots[n]||[],height=n===1?1.68:n===2?1.45:1.18,width=n===1?2.1:n===2?1.39:1.12;
 const tasks=info.items.map(async (p,i)=>{const [x,z]=positions[i];const existing=a.items.get(p.variant);if(existing?.group){existing.group.position.x=x;existing.group.position.z=z;existing.targetY=.38;existing.baseScale=Math.min(height/existing.height,width/existing.width);existing.group.rotation.y=0;return}
 try{const g=await productObject(p,height,width);if(active!==a||serial!==a.serial){disposeObject(g);return}g.position.set(x,prefersReduced?.38:1.65,z);g.scale.setScalar(a.closed?.22:1);g.visible=!a.closed;a.content.add(g);a.items.set(p.variant,{group:g,targetY:.38,height,width,baseScale:1});}catch(err){console.warn('Hamper item could not render:',p.name,err.message)}});
 await Promise.all(tasks);if(active!==a||serial!==a.serial)return;setCaption(a,'3D packaging','Orbit the 3D box and preview wrapping. Products use original photo reliefs or attached GLB models; physical fit is illustrative.')
}
async function refresh(){
 let thisRefresh=++refreshSerial;const root=document.querySelector('.studio3d[data-scene]');
 if(!root){release();return}
 if(unavailable)return;
 const kind=root.dataset.scene,sku=root.dataset.sku||'';
 if(!active||active.kind!==kind||(kind==='product'&&active.sku!==sku)){
   release();try{active=makeRenderer(root,kind);active.sku=sku;attach(active,root);configureCamera(active,'angle');animate(active)}
   catch(err){unavailable=true;root.dataset.ready='false';console.warn('3D renderer unavailable, using photo preview:',err.message);return}
 }else attach(active,root);
 const a=active;if(kind==='product')await mountProduct(a,data.product(sku));else await mountHamper(a,data.hamper());
}
document.addEventListener('heartcraft:render',refresh);
document.addEventListener('heartcraft:wrap',()=>{if(active?.kind==='hamper')active.closed=data.hamper().closed});
document.addEventListener('click',e=>{const b=e.target.closest('[data-studio-action]');if(!b||!active||!active.root.contains(b)||active.root.dataset.ready!=='true')return;let action=b.dataset.studioAction;if(['front','angle','back','top','reset'].includes(action)){configureCamera(active,action==='reset'?'angle':action);return}const a=active,delta=a.camera.position.clone().sub(a.controls.target),factor=action==='zoomin'?.83:1.2;const length=clamp(delta.length()*factor,a.controls.minDistance,a.controls.maxDistance);a.camera.position.copy(a.controls.target).add(delta.setLength(length));a.controls.update()});
document.addEventListener('keydown',e=>{if(!active||!active.root.contains(e.target)||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;const a=active;if(a.root.dataset.ready!=='true')return;e.preventDefault();const s=new THREE.Spherical().setFromVector3(a.camera.position.clone().sub(a.controls.target));if(e.key==='ArrowLeft')s.theta-=.16;if(e.key==='ArrowRight')s.theta+=.16;if(e.key==='ArrowUp')s.phi-=.13;if(e.key==='ArrowDown')s.phi+=.13;s.theta=clamp(s.theta,a.controls.minAzimuthAngle,a.controls.maxAzimuthAngle);s.phi=clamp(s.phi,a.controls.minPolarAngle,a.controls.maxPolarAngle);a.camera.position.copy(a.controls.target).add(new THREE.Vector3().setFromSpherical(s));a.controls.update()});
window.addEventListener('pagehide',release);
refresh();
