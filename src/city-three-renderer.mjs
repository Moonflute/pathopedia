import {CITY_STYLE as STYLE} from './city-three-style.mjs';
import {CITY_BOUNDS,CITY_SCALE,CITY_ENTRIES} from './city-world.mjs';
import {siteAt,SQUARE_GRID,placeable,transformPoint,layoutPlaceables,occupiedTiles} from './city-tile-layout.mjs';
import {createEditorOverlay} from './city-three-editor.mjs';
import * as T from './vendor/three/three.module.min.js';
import {OrbitControls} from './vendor/three/OrbitControls.js';
import {GLTFLoader} from './vendor/three/GLTFLoader.js';
import {createVillage} from './city-three-village.mjs';
import {createActors} from './city-three-actors.mjs';
import {SITES,landscapeCameraRange} from './city-three-layout.mjs';
import {WALLS,FRONTS} from './city-frontier-data.mjs';
import {cityHealth} from './city-engine.mjs';
import {STAGES} from './city-biology.mjs';
import {cellObservation,buildingObservation,createCellObserver,moveFollowCamera} from './city-cell-observer.mjs';
import {createCityMotion} from './city-three-motion.mjs';
import {createAdaptiveQuality,createFramePacer} from './city-three-performance.mjs';
import {readCityQuality,CITY_QUALITY_MODES} from './city-quality.mjs';
import {residentCount} from './city-residents.mjs';
import {readCityAssets,createAssetSwitch} from './city-asset-preference.mjs';
import {readCityTheme,normalizeCityTheme} from './city-theme.mjs';
import {CANAL_STYLE} from './city-three-canals.mjs';
import {loadCityBundle} from './city-three-bundle.mjs';
import {compileVascularLayout} from './city-vascular-layout.mjs';
import {createCityAlarms} from './city-three-alarms.mjs';
import {createHostResponseScene} from './city-three-host-response.mjs';
import {createHomeostasisScene} from './city-three-homeostasis.mjs';
import {homeSites} from './city-homeostasis-data.mjs';
import {createPilotSurface} from './city-pilot-physics.mjs';
import {pilotWorld} from './city-pilot-world.mjs';
import {createFirstPerson} from './city-first-person.mjs';
export {createThreeLoop} from './city-three-performance.mjs';

const assetRoot=new URL('../assets/city3d/',import.meta.url);
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const release=root=>{const geometries=new Set(),materials=new Set(),textures=new Set();root?.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.geometry)geometries.add(o.geometry);for(const m of [o.material].flat().filter(Boolean)){materials.add(m);if(m.map)textures.add(m.map);}});for(const g of geometries)g.dispose();for(const t of textures)t.dispose();for(const m of materials)m.dispose();};
export function createCityThreeRenderer(canvas,onSelect,onCameraChange,onEdit,onPilotChange){
 const map=canvas.parentElement,game=canvas.closest('.cc-game'),abort=new AbortController(),compactHud=matchMedia('(max-width:760px), (max-width:1100px) and (max-height:620px)');
 const status=document.createElement('div');status.className='cc-three-loading';status.setAttribute('role','status');status.textContent='작은 마을을 짓는 중…';map.append(status);
 let renderer;
 try{renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'low-power'});}
 catch{status.innerHTML='이 기기에서 3D 화면을 열 수 없습니다. <a href="#city">기존 도시 열기 →</a>';return {draw(){},zoom(){},reset(){},invalidate(){},dispose(){status.remove();},cameraInfo(){return {scale:1,min:1,max:1};}};}
 const adaptive=createAdaptiveQuality(map.clientWidth,devicePixelRatio,readCityQuality(),map.clientHeight),profile=adaptive.profile,motion=createCityMotion(profile),shouldRender=createFramePacer();let quality=profile,interpolation=1;
 const scene=new T.Scene();scene.background=new T.Color(STYLE.sky);scene.fog=new T.Fog(STYLE.sky,105,220);
 renderer.setPixelRatio(profile.dpr);renderer.shadowMap.enabled=profile.shadow>0;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
 renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
 scene.add(new T.HemisphereLight(0xeaf3ff,0x78866c,1.7));
 const sun=new T.DirectionalLight(0xfff0dc,2.5);sun.position.set(-24,38,18);sun.castShadow=profile.shadow>0;sun.shadow.mapSize.setScalar(profile.shadow||512);Object.assign(sun.shadow.camera,{left:-70,right:70,top:70,bottom:-70,near:1,far:190});sun.shadow.bias=-.0007;sun.shadow.normalBias=.05;scene.add(sun);
 const camera=new T.OrthographicCamera(-20,20,15,-15,.1,260);camera.position.set(20,32,32);
 const controls=new OrbitControls(camera,canvas);controls.enableDamping=true;controls.dampingFactor=.14;controls.screenSpacePanning=false;controls.panSpeed=.8;controls.rotateSpeed=.55;
 controls.minPolarAngle=Math.PI*.2;controls.maxPolarAngle=Math.PI*.36;controls.minAzimuthAngle=-.6;controls.maxAzimuthAngle=1.45;
 controls.mouseButtons={LEFT:T.MOUSE.PAN,MIDDLE:T.MOUSE.DOLLY,RIGHT:T.MOUSE.ROTATE};controls.touches={ONE:T.TOUCH.PAN,TWO:T.TOUCH.DOLLY_ROTATE};controls.zoomToCursor=true;
 const actor=createActors(profile);scene.add(actor.root);
 let editOverlay=null,assetCache=null,villageLayout=null,currentEditor=null,currentRun=null,newBundle=null;
 const selection=new T.Mesh(new T.TorusGeometry(2.33,.035,4,60),new T.MeshBasicMaterial({color:0xd1ae6c}));selection.rotation.x=-Math.PI/2;scene.add(selection);
 let framed=false,village=null,homeScene=null,disposed=false,ready=false,dirty=true,lastFrame=0,lastShadow=0,shadowPending=false,lastStats=0,frames=0,minCalls=Infinity,peakCalls=0,peakTriangles=0,width=0,height=0,fit=1,zoomTarget=null,zoomAnchor=null,inset=0,lastInspect=0,inspectHeight=170,focusTarget=null;
 let theme=readCityTheme();
 const calmSky=new T.Color(theme==='2'?CANAL_STYLE.sky:STYLE.sky),illSky=new T.Color(0xd69b91),warmSun=new T.Color(0xfff0dc),illSun=new T.Color(0xffc1b2);
 const watching=createCellObserver();
 const pilot=createFirstPerson(canvas,{map,game,theme:()=>theme,selectedCell:()=>watching.id,onMode(mode){clearObservation();zoomTarget=null;zoomAnchor=null;focusTarget=null;spawnPointer=null;pointers.clear();down=panStart=null;controls.enabled=(mode==='exit'||mode==='choose')&&!currentEditor;dirty=true;onPilotChange?.(mode);}});scene.add(pilot.root);
 const labelLayer=document.createElement('div');labelLayer.className='cc-three-labels';map.append(labelLayer);
 let observedBuilding=null;
 const alarms=createCityAlarms(map,{focus,signal:abort.signal});scene.add(alarms.root);
 const hostScene=createHostResponseScene(map);scene.add(hostScene.root);abort.signal.addEventListener('abort',()=>{scene.remove(hostScene.root);hostScene.dispose();},{once:true});
 const labels=Object.entries(SITES).map(([id,s])=>{const b=document.createElement('button');b.type='button';b.className='cc-three-label'+(s.detail?' cc-three-label--main':'');b.innerHTML=`<i style="background:#${s.color.toString(16)}">${{heart:'♥',lung:'O₂',gut:'▤',kidney:'≋',marrow:'✚',lymph:'Y'}[id]}</i><span>${s.label}</span><small>${s.detail?'':'연결 거점'}</small>`;b.setAttribute('aria-label',s.label+' 선택');b.addEventListener('click',()=>onSelect(id),{signal:abort.signal});labelLayer.append(b);const stage=document.createElement('em');b.append(stage);return {id,element:b,stage,supply:b.querySelector('small')};});
 const outletLabel=document.createElement('span');outletLabel.className='cc-outlet-label';outletLabel.textContent='↗ 배출구';outletLabel.hidden=true;labelLayer.append(outletLabel);
 const inspect=document.createElement('section');inspect.className='cc-three-inspect';inspect.hidden=true;inspect.setAttribute('aria-label','선택한 세포');
 inspect.innerHTML='<header><strong data-cell-name></strong><button type="button" class="cc-cell-follow" aria-label="세포 따라가기" aria-pressed="false">◎ 따라가기 OFF</button><button type="button" class="cc-cell-close" aria-label="세포 관찰 닫기">×</button></header><dl><dt>작업</dt><dd data-cell-task></dd><dt>목적지</dt><dd data-cell-destination></dd><dt>운반 물자</dt><dd data-cell-cargo></dd><dt>항원 특이성</dt><dd data-cell-specificity></dd><dt>다음</dt><dd data-cell-next></dd><dt>대기 원인</dt><dd data-cell-waiting></dd><dt>상태</dt><dd data-cell-condition></dd></dl>';
 map.append(inspect);
 const fields=Object.fromEntries(['name','task','destination','cargo','specificity','next','waiting','condition'].map(key=>[key,inspect.querySelector('[data-cell-'+key+']')]));
 const followButton=inspect.querySelector('.cc-cell-follow');
 followButton.addEventListener('click',()=>setFollowing(!watching.following),{signal:abort.signal});
 inspect.querySelector('.cc-cell-close').addEventListener('click',clearObservation,{signal:abort.signal});
 inspect.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();clearObservation();}},{signal:abort.signal});
 const viewFrustum=new T.Frustum(),viewMatrix=new T.Matrix4(),actorSphere=new T.Sphere(new T.Vector3(),2.5);
 const actorVisible=p=>{actorSphere.center.set(p.x,1,p.z);return viewFrustum.intersectsSphere(actorSphere);};
 const vec=new T.Vector3(),viewOffset=new T.Vector3(),followPoint=new T.Vector3();
 function syncFollowing(){
  const on=watching.following;
  followButton.setAttribute('aria-pressed',String(on));followButton.textContent='◎ 따라가기 '+(on?'ON':'OFF');
  controls.zoomToCursor=!on;game.dataset.cellFollowing=String(on);
 }
 function setFollowing(on){
  watching.setFollowing(on);zoomAnchor=null;focusTarget=null;
  if(watching.following){const damping=controls.enableDamping;controls.enableDamping=false;controls.update();controls.enableDamping=damping;}
  syncFollowing();dirty=true;
 }
 function clearObservation(){
  if(inspect.contains(document.activeElement))canvas.focus({preventScroll:true});
  watching.select(null);observedBuilding=null;inspect.hidden=true;game.dataset.cellObserved='false';syncFollowing();dirty=true;
 }
 function updateInspection(s,cell,now){
  if(!cell&&!observedBuilding){if(!inspect.hidden)clearObservation();return;}
  const changed=inspect.hidden||inspect.dataset.cellId!==String(watching.id);
  if(!changed&&now-lastInspect<200)return;
  lastInspect=now;inspect.hidden=false;inspect.dataset.cellId=String(watching.id);game.dataset.cellObserved='true';
  const detail=observedBuilding?buildingObservation(s,observedBuilding):cellObservation(s,cell);if(!observedBuilding)detail.name+=' #'+detail.id;followButton.hidden=!!observedBuilding;inspect.setAttribute('aria-label',observedBuilding?'선택한 건물':cell?.observedPathogen?'선택한 병원체':'선택한 세포');
  for(const key of Object.keys(fields))if(fields[key].textContent!==detail[key])fields[key].textContent=detail[key];
  const labels=observedBuilding?['활동','기관·용도','재고','분류','유지 관리','대기','상태']:cell?.observedPathogen?['행동','침투 위치','운반물','기전','진행','장벽 반응','생존 상태']:cell?.somatic?['생활','거주 기관','운반물','세포 분류','다음 활동','회복 조건','건강']:['작업','목적지','운반 물자','항원 특이성','다음','대기 원인','상태'];
  for(const [i,label] of inspect.querySelectorAll('dt').entries()){label.textContent=labels[i];const hidden=(cell?.somatic||cell?.observedPathogen)&&i===2||cell?.somatic&&i===5;label.hidden=!!hidden;label.nextElementSibling.hidden=!!hidden;}
  inspectHeight=inspect.offsetHeight;
 }
 function trackCell(cell,seconds){
  const point=motion.point(cell,watching.id);viewOffset.subVectors(camera.position,controls.target);
  // Keep the cell above the observation card and any open mobile management sheet.
  const narrow=compactHud.matches,available=height-inset-(narrow?inspectHeight+62:80);
  const focusY=narrow?Math.max(65,(Math.min(102,available*.4)+available)/2):height*.46;
  const horizontal=Math.hypot(viewOffset.x,viewOffset.z),elevation=viewOffset.y/viewOffset.length();
  const shift=(height/2-focusY)*(camera.top-camera.bottom)/(height*camera.zoom*Math.max(.2,elevation));
  followPoint.set(point.x+viewOffset.x/horizontal*shift,0,point.z+viewOffset.z/horizontal*shift);
  if(moveFollowCamera(camera.position,controls.target,followPoint,seconds))dirty=true;
 }
 function applyQuality(){
  quality=adaptive.profile;
  if(renderer.getPixelRatio()!==quality.dpr)renderer.setPixelRatio(quality.dpr);
  const shadows=quality.shadow>0;
  if(renderer.shadowMap.enabled!==shadows){
   renderer.shadowMap.enabled=shadows;sun.castShadow=shadows;
   const materials=new Set();scene.traverse(o=>{for(const m of [o.material].flat().filter(Boolean))materials.add(m);});for(const m of materials)m.needsUpdate=true;
  }
  if(!shadows||sun.shadow.mapSize.x!==quality.shadow){sun.shadow.map?.dispose();sun.shadow.map=null;if(quality.shadow)sun.shadow.mapSize.setScalar(quality.shadow);}
  renderer.shadowMap.needsUpdate=shadows;dirty=true;
 }
 function resize(){
  const w=map.clientWidth,h=map.clientHeight;if(!w||!h||w===width&&h===height)return;
  width=w;height=h;adaptive.resize(width,devicePixelRatio,performance.now(),height);applyQuality();renderer.setSize(w,h,false);
  // A portrait viewport starts close to the two featured districts; zoom-out reveals all.
  const vertical=h<400?17:w<h?32:27,aspect=w/h;camera.left=-vertical*aspect/2;camera.right=vertical*aspect/2;camera.top=vertical/2;camera.bottom=-vertical/2;camera.updateProjectionMatrix();
  fit=Math.min(Math.min(w/h<1?.42:.76,w/h<1?w/h*.66:1.06)/CITY_SCALE*(44/58),h<400?vertical/120:1);controls.minZoom=fit;controls.maxZoom=3.3;camera.zoom=clamp(camera.zoom,fit,3.3);camera.updateProjectionMatrix();dirty=true;
 }
 resize();controls.target.set(-3,0,-3);camera.zoom=profile.mobile?.78:.82;camera.updateProjectionMatrix();controls.update();
 function cameraInfo(){return {scale:camera.zoom,min:controls.minZoom,max:controls.maxZoom};}
 controls.addEventListener('change',()=>{dirty=true;onCameraChange?.(cameraInfo());});
 controls.addEventListener('start',()=>{zoomTarget=null;zoomAnchor=null;focusTarget=null;});
 const observer=new ResizeObserver(resize);observer.observe(map);
 canvas.addEventListener('contextmenu',e=>e.preventDefault(),{signal:abort.signal});
 canvas.addEventListener('wheel',e=>{e.preventDefault();e.stopImmediatePropagation();const r=canvas.getBoundingClientRect();zoom(-clamp(e.deltaY,-200,200)*.002);if(!watching.following)zoomAnchor=new T.Vector2((e.clientX-r.left)/width*2-1,1-(e.clientY-r.top)/height*2);},{capture:true,passive:false,signal:abort.signal});
 const editorPointers=new Map();let editDrag=null,editGesture=null;
 function hitAt(x,y){const rect=canvas.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((x-rect.left)/width*2-1,1-(y-rect.top)/height*2),camera);return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3());}
 function spawnHitAt(x,y){
  const rect=canvas.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((x-rect.left)/width*2-1,1-(y-rect.top)/height*2),camera);
  // Use the visible surface so a roof click cannot select a hidden lane behind it.
  const surface=village&&ray.intersectObject(village.root,true).find(h=>h.object.visible&&h.object.material?.opacity!==0);
  return surface?.point||ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3());
 }
 function gesture(){const a=[...editorPointers.values()];return {x:a.reduce((n,p)=>n+p.x,0)/a.length,y:a.reduce((n,p)=>n+p.y,0)/a.length,d:a.length>1?Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y):0};}
 function consume(e){e.preventDefault();e.stopImmediatePropagation();}
 canvas.addEventListener('pointerdown',e=>{
  if(!currentEditor)return;consume(e);canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true});editorPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});editGesture=gesture();
  if(editorPointers.size>1){editDrag=null;onEdit?.('preview',null);return;}
  const hit=hitAt(e.clientX,e.clientY),id=currentEditor.isStored(currentEditor.selected)?currentEditor.selected:hit&&editOverlay.pick(currentEditor,hit);
  if(id&&e.button===0){onEdit?.('select',id);const a=currentEditor.draft.items[id];const stored=currentEditor.isStored(id);editDrag={pointer:e.pointerId,dx:stored?0:hit.x-a.col,dz:stored?0:hit.z-a.row};if(stored)onEdit?.('preview',{...SQUARE_GRID.fromWorld(hit),rot:a.rot});}else editDrag=null;
 },{capture:true,signal:abort.signal});
 canvas.addEventListener('pointermove',e=>{
  if(!currentEditor||!editorPointers.has(e.pointerId))return;consume(e);editorPointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const now=gesture();
  if(editDrag&&editorPointers.size===1){const hit=hitAt(e.clientX,e.clientY);if(hit){const p=SQUARE_GRID.fromWorld({x:hit.x-editDrag.dx,z:hit.z-editDrag.dz});onEdit?.('preview',{...p,rot:currentEditor.draft.items[currentEditor.selected].rot});}}
  else if(editGesture){const before=hitAt(editGesture.x,editGesture.y);if(now.d&&editGesture.d){camera.zoom=clamp(camera.zoom*now.d/editGesture.d,fit,3.3);camera.updateProjectionMatrix();}const after=hitAt(now.x,now.y);if(before&&after){before.sub(after);controls.target.add(before);camera.position.add(before);}dirty=true;}
  editGesture=now;
 },{capture:true,signal:abort.signal});
 const finishEditPointer=e=>{if(!currentEditor||!editorPointers.has(e.pointerId))return;consume(e);if(editDrag?.pointer===e.pointerId)onEdit?.(e.type==='pointercancel'?'preview':'drop',null);editDrag=null;editorPointers.delete(e.pointerId);if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);editGesture=editorPointers.size?gesture():null;};
 canvas.addEventListener('pointerup',finishEditPointer,{capture:true,signal:abort.signal});canvas.addEventListener('pointercancel',finishEditPointer,{capture:true,signal:abort.signal});
 canvas.addEventListener('keydown',e=>{if(!currentEditor)return;const key=e.key.toLowerCase();if(key==='r'){consume(e);onEdit?.('rotate',e.shiftKey?-1:1);}else if((e.ctrlKey||e.metaKey)&&key==='z'){consume(e);onEdit?.(e.shiftKey?'redo':'undo');}else if(key.startsWith('arrow')){consume(e);onEdit?.('nudge',key==='arrowleft'?[-1,0]:key==='arrowright'?[1,0]:key==='arrowup'?[0,-1]:[0,1]);}},{capture:true,signal:abort.signal});
 let down=null,panStart=null,spawnPointer=null;const pointers=new Map();
 const remainingPointer=()=>pointers.size===1?{...pointers.values().next().value}:null;
 canvas.addEventListener('pointerdown',e=>{
  if(currentEditor||pilot.busy&&!pilot.choosing)return;const modified=e.ctrlKey||e.metaKey||e.shiftKey;
  const point={x:e.clientX,y:e.clientY,id:e.pointerId,button:e.button,time:performance.now(),pan:e.pointerType==='touch'||e.button===0&&!modified||e.button===2&&modified};
  pointers.set(e.pointerId,point);down=remainingPointer();panStart=remainingPointer();
 },{signal:abort.signal});
 canvas.addEventListener('pointermove',e=>{
  if(currentEditor||pilot.busy&&!pilot.choosing)return;const point=pointers.get(e.pointerId);if(point){point.x=e.clientX;point.y=e.clientY;}
  if(pilot.choosing){spawnPointer={x:e.clientX,y:e.clientY};dirty=true;}
  if(panStart&&panStart.id===e.pointerId&&Math.hypot(e.clientX-panStart.x,e.clientY-panStart.y)>7){
   if(panStart.pan)setFollowing(false);panStart=null;down=null;
  }
 },{signal:abort.signal});
 canvas.addEventListener('pointerup',e=>{
  if(currentEditor||pilot.busy&&!pilot.choosing)return;const tap=down&&down.id===e.pointerId&&down.button===0&&performance.now()-down.time<600&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<7;pointers.delete(e.pointerId);down=null;panStart=remainingPointer();if(!tap||!ready)return;
  if(pilot.choosing){pilot.chooseSpawn(spawnHitAt(e.clientX,e.clientY));dirty=true;return;}
  const rect=canvas.getBoundingClientRect(),px=e.clientX-rect.left,py=e.clientY-rect.top;
  const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(px/width*2-1,1-py/height*2),camera);
  const obstruction=village?ray.intersectObject(village.root,true).find(h=>h.object.visible&&h.object.material?.opacity!==0):null;
  let nearest=null,distance=22;
  for(const p of actor.pickPositions){vec.set(p.x,p.height??.5,p.z).project(camera);const d=Math.hypot((vec.x+1)*width/2-px,(1-vec.y)*height/2-py);if(d<distance){const depth=new T.Vector3(p.x,p.height??.5,p.z).sub(ray.ray.origin).dot(ray.ray.direction);if(!obstruction||depth<obstruction.distance+.65){nearest=p;distance=d;}}}
  if(nearest){onSelect('observe');setFollowing(false);zoomTarget=null;observedBuilding=null;watching.select(nearest.id);lastInspect=0;dirty=true;return;}
  clearObservation();const footprint=obstruction&&obstruction.point.y>.22?layoutPlaceables(currentRun.layout).find(d=>occupiedTiles(d.id,currentRun.layout.items[d.id]).some(p=>p.col===Math.round(obstruction.point.x)&&p.row===Math.round(obstruction.point.z))):null;if(footprint){if(SITES[footprint.id])onSelect(footprint.id);else{onSelect('observe');observedBuilding=footprint.id;lastInspect=0;}dirty=true;return;}
  if(obstruction?.point.y>.25){const b=village?.root.userData.themePlan?.blocks,p=obstruction.point,plots=b?[...b.frontages.map((q,i)=>({...q,name:(theme==='2'?'수변 주택 ':'민가 ')+(i+1)})),...b.tissues.map((q,i)=>({...q,w:1.35,d:1.35,name:'조직 주택 '+(i+1)})),...b.lung.map((q,i)=>({...q,w:2.6,d:2.8,name:'호흡 작업장 '+(i+1)}))]:[],plot=plots.find(q=>{const turn=Math.abs(Math.sin(q.angle||0))>.5;return Math.abs(p.x-q.x)<(turn?q.d:q.w)/2+.15&&Math.abs(p.z-q.z)<(turn?q.w:q.d)/2+.15;});if(plot){onSelect('observe');observedBuilding={name:plot.name,site:plot.district||'lung'};lastInspect=0;dirty=true;return;}}
  const hit=obstruction?.point.y>.25?obstruction.point:ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3());
  if(hit){let chosen=null,dist=3.5;for(const id of Object.keys(SITES)){const s=siteAt(currentRun?.layout,id),d=Math.min(Math.hypot(hit.x-s.x,hit.z-s.z),Math.hypot(hit.x-s.building[0],hit.z-s.building[1]));if(d<dist){chosen=id;dist=d;}}for(const o of homeSites(currentRun?.layout)){const d=Math.hypot(hit.x-o.x,hit.z-(o.z-3.5));if(d<dist){chosen='home:'+o.id;dist=d;}}if(chosen)onSelect(chosen);else{const wall=WALLS.find(w=>Math.hypot(hit.x-w.x,hit.z-w.z)<2.5);if(wall)onSelect('wall:'+wall.id);}}dirty=true;
 },{signal:abort.signal});
 canvas.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);down=null;panStart=remainingPointer();},{signal:abort.signal});
 canvas.addEventListener('pointerleave',()=>{if(!pointers.size){spawnPointer=null;pilot.previewSpawn(null);dirty=true;}},{signal:abort.signal});
 canvas.addEventListener('keydown',e=>{
  if(pilot.busy)return;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','+','=','-','Home','q','e','Q','E'].includes(e.key))e.preventDefault();
  if(e.key==='Home')reset();else if(e.key==='+'||e.key==='=')zoom(.22);else if(e.key==='-')zoom(-.22);else if(e.key.toLowerCase()==='q')rotate(-1);else if(e.key.toLowerCase()==='e')rotate(1);else if(e.key==='Escape'){clearObservation();}else if(e.key.startsWith('Arrow')){setFollowing(false);const amount=1.1/camera.zoom,dx=e.key==='ArrowLeft'?-amount:e.key==='ArrowRight'?amount:0,dz=e.key==='ArrowUp'?-amount:e.key==='ArrowDown'?amount:0;camera.position.x+=dx;camera.position.z+=dz;controls.target.x+=dx;controls.target.z+=dz;dirty=true;}
 },{signal:abort.signal});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;status.hidden=false;status.innerHTML='3D 화면이 중단되었습니다. <button type="button" data-city3d-retry>다시 열기</button> · <a href="#city">기존 도시</a>';},{signal:abort.signal});
 function zoom(delta){zoomAnchor=null;zoomTarget=clamp((zoomTarget??camera.zoom)*Math.exp(delta),fit,3.3);dirty=true;}
 function rotate(direction){const offset=camera.position.clone().sub(controls.target),spherical=new T.Spherical().setFromVector3(offset);spherical.theta=clamp(spherical.theta+direction*.22,controls.minAzimuthAngle,controls.maxAzimuthAngle);camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));controls.update();dirty=true;}
 function focus(point,closer=false){if(!point)return;setFollowing(false);focusTarget=new T.Vector3(point.x,0,point.z);if(closer)zoomTarget=Math.max(camera.zoom,width<761?1:1.08);dirty=true;}
 function home(s=currentRun){const p=siteAt(currentEditor?.draft||s?.layout,'heart')||SITES.heart;setFollowing(false);focusTarget=null;zoomAnchor=null;zoomTarget=null;controls.target.set(p.x,0,p.z+1);camera.position.set(p.x+17,30,p.z+32);camera.zoom=width<761?1:1.04;camera.updateProjectionMatrix();controls.update();dirty=true;}
 function reset(){focusTarget=null;setFollowing(false);controls.target.set(-1,0,1);camera.position.set(19,32,33);zoomAnchor=null;zoomTarget=fit;controls.update();dirty=true;}
 const frontText=id=>({skin:'보수 공방',airway:'기관지 · 환기 관문',gut:theme==='2'?'식도 · 식량 부두':'식도 · 식량 보급소'}[id]);
 const frontLabels=Object.entries(FRONTS).map(([id,p])=>{const b=document.createElement('button');b.type='button';b.className='cc-three-label cc-front-label';b.textContent=frontText(id);b.setAttribute('aria-label',b.textContent+' 선택');b.addEventListener('click',()=>onSelect('front:'+id),{signal:abort.signal});labelLayer.append(b);return {id,site:CITY_ENTRIES[id]?.mouth||CITY_ENTRIES[id]?.portal||p,element:b};});
 const entryChoices=[...WALLS.map(w=>({key:'skin:'+w.id,front:'skin',label:w.name,point:w})),...['airway','gut'].map(front=>({key:front,front,label:front==='airway'?'호흡기 입구':'소화기 입구',point:CITY_ENTRIES[front].mouth||CITY_ENTRIES[front].portal})),{key:'blood',front:'blood',label:'정맥 투여대',point:null}];
 const entryRings=new T.InstancedMesh(new T.TorusGeometry(1,.06,4,24),new T.MeshBasicMaterial({color:0x53d8b3,depthTest:false}),entryChoices.length);entryRings.name='infection-entry-highlights';entryRings.frustumCulled=false;entryRings.visible=false;scene.add(entryRings);const entryDummy=new T.Object3D();
 for(const entry of entryChoices){const b=document.createElement('button');b.type='button';b.className='cc-entry-choice';b.textContent=entry.label;b.setAttribute('aria-label',entry.label+' 침투 위치 선택');b.dataset.infectionEntry=entry.key;b.hidden=true;b.addEventListener('click',()=>onSelect('entry:'+entry.key),{signal:abort.signal});map.append(b);entry.button=b;}
 function updateEntryChoices(s,options){
  const active=!!options.infectionPick&&!pilot.busy&&!currentEditor;
  if(!active&&!entryRings.visible)return;
  entryRings.visible=active;let n=0;
  for(const entry of entryChoices){
   const show=active&&options.infectionRoutes?.includes(entry.front);entry.button.hidden=!show;if(!show)continue;
   const p=entry.point||siteAt(s.layout,'heart'),r=1.2+Math.sin(s.time*3)*.12;entryDummy.position.set(p.x,.2,p.z);entryDummy.rotation.set(-Math.PI/2,0,0);entryDummy.scale.set(r,r,r);entryDummy.updateMatrix();entryRings.setMatrixAt(n++,entryDummy.matrix);
   vec.set(p.x,entry.front==='skin'?2:3,p.z).project(camera);const x=(vec.x+1)*width/2,y=(1-vec.y)*height/2;entry.button.hidden=x<20||x>width-20||y<45||y>height-35;entry.button.style.transform=`translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
  }
  entryRings.count=n;entryRings.instanceMatrix.needsUpdate=active;
 }
 const circuitLabels=['체순환 · 심장 → 전신 → 심장','폐순환 · 심장 ⇄ 폐'].map(text=>{const e=document.createElement('span');e.className='cc-circuit-label';e.textContent=text;labelLayer.append(e);return e;});
 // Placement and collision avoidance depend on the view. Infection and oxygen
 // can change while that view is stationary, so refresh their text separately.
 const labelMatrix=new T.Matrix4();
 let labelRects=[],lastLabels=null;
 function updateLabels(s,options){
  const last=lastLabels;
  if(!last||last.layout!==s.layout||last.selected!==options.selected||last.width!==width||
   last.height!==height||last.inset!==inset||last.compact!==compactHud.matches||!labelMatrix.equals(viewMatrix)){
   labelMatrix.copy(viewMatrix);
   lastLabels={layout:s.layout,selected:options.selected,width,height,inset,compact:compactHud.matches};
   placeLabels(s,options);
  }
  for(const {id,element,stage,supply} of labels){
   if(element.hidden)continue;
   const next=s.biology?.sites[id]?.stage||'clear';
   if(element.dataset.infection!==next){
    element.dataset.infection=next;
    stage.textContent=next==='clear'?'':STAGES[next];
   }
   const text=options.layer==='supply'?`O₂ ${Math.round(s.districts[id].oxygen)}%`:'';
   if(supply.textContent!==text)supply.textContent=text;
  }
 }
 function placeLabels(s,options){
  const occupied=labelRects=[],compact=camera.zoom<.58,top=compactHud.matches?(height<330?60:102):125;

  const ordered=[...labels].sort((a,b)=>(b.id===options.selected?2:b.id==='heart'?1:0)-(a.id===options.selected?2:a.id==='heart'?1:0));
  for(const {id,element} of ordered){
   const site=siteAt(s.layout,id);vec.set(site.building[0],STYLE.labelHeight[id]||3.8,site.building[1]).project(camera);
   const x=(vec.x+1)*width/2,y=(1-vec.y)*height/2,w=compact?30:100,rect={x:x-w/2,y:y-30,w,h:30};
   const hidden=x<20||x>width-20||y<top||y>height-inset-52||occupied.some(r=>rect.x<r.x+r.w+5&&rect.x+rect.w+5>r.x&&rect.y<r.y+r.h+5&&rect.y+rect.h+5>r.y);
   element.hidden=hidden;element.dataset.compact=String(compact);
   if(hidden)continue;occupied.push(rect);element.style.transform=`translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
   element.classList.toggle('is-selected',options.selected===id);
  }
  for(const {id,site:base,element} of frontLabels){if(element.dataset.theme!==theme){element.textContent=frontText(id);element.setAttribute('aria-label',element.textContent+' 선택');element.dataset.theme=theme;}const site=id==='skin'?transformPoint(s.layout,'workshop',base):base;vec.set(site.x,id==='airway'?6.6:id==='gut'?5:2.3,site.z).project(camera);const x=(vec.x+1)*width/2,y=(1-vec.y)*height/2;
   element.hidden=x<45||x>width-45||y<top||y>height-inset-60||(id==='skin'&&camera.zoom<.85)||occupied.some(r=>Math.abs(x-r.x-r.w/2)<85&&Math.abs(y-r.y)<40);
   if(!element.hidden)element.style.transform=`translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
  }
  const outlet=village?.outlet;outletLabel.hidden=!outlet;if(outletLabel.dataset.theme!==theme){outletLabel.textContent=theme==='2'?'↗ 배출구':'↗ 정화 연못';outletLabel.dataset.theme=theme;}
  const vascular=theme==='2'&&s.layout?compileVascularLayout(s.layout):null;
  for(let n=0;n<circuitLabels.length;n++){const e=circuitLabels[n],path=n?vascular?.pulmonary[0].points:vascular?.systemic.arterial.points,p=path?.[Math.floor(path.length*(n?.5:.45))];e.hidden=!p;if(!p)continue;vec.set(p.x,.6,p.z).project(camera);const x=(vec.x+1)*width/2,y=(1-vec.y)*height/2;e.hidden=x<90||x>width-90||y<top||y>height-inset-65||occupied.some(r=>x>r.x-85&&x<r.x+r.w+85&&y>r.y-15&&y<r.y+r.h+15);if(!e.hidden)e.style.transform=`translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-50%)`;}
  if(outlet){vec.set(outlet.portal.x,1.7,outlet.portal.z).project(camera);const x=(vec.x+1)*width/2,y=(1-vec.y)*height/2;outletLabel.hidden=x<35||x>width-35||y<top||y>height-inset-60||occupied.some(r=>Math.abs(x-r.x-r.w/2)<65&&Math.abs(y-r.y)<35);if(!outletLabel.hidden)outletLabel.style.transform=`translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;}
 }
 function draw(s,options={}){
  if(disposed||document.hidden)return;inset=options.inset||0;const previousRun=currentRun;currentRun=s;if(pilot.busy&&(previousRun!==s||options.editor||s.status!=='running'))pilot.exit();if(!framed){reset();framed=true;}const changedEditor=!!currentEditor!==!!options.editor;currentEditor=options.editor||null;
  if(changedEditor){
   clearObservation();controls.enabled=!currentEditor;editorPointers.clear();editDrag=null;
   if(currentEditor&&!editOverlay){editOverlay=createEditorOverlay();scene.add(editOverlay.root);}
   actor.root.visible=!currentEditor;
   if(!currentEditor){editOverlay.update(null);village?.selectPreview(null);}
   renderer.shadowMap.needsUpdate=true;
  }
  const layout=sceneLayout(),editId=currentEditor?.selected||null;
  if(assetCache&&layout!==villageLayout)rebuild();
  const now=performance.now();
  if(options.frameTime!=null&&adaptive.sample(options.frameTime,ready&&!options.paused&&!currentEditor))applyQuality();
  if(!shouldRender(now,quality.fps))return;
  if(options.interpolation!=null)interpolation=options.interpolation;
  if(!currentEditor)motion.prepare(s,interpolation,options.paused);
  const firstPerson=pilot.active,pilotView=firstPerson?pilot.render(now,options.paused?1:interpolation):null,renderCamera=firstPerson?pilot.camera:camera;
  if(!firstPerson){
  const cell=watching.resolve(s);
  if(followButton.getAttribute('aria-pressed')!==String(watching.following))syncFollowing();
  updateInspection(s,cell,now);
  if(zoomTarget!==null){const ray=new T.Raycaster(),plane=new T.Plane(new T.Vector3(0,1,0),0);let before=null;if(zoomAnchor){ray.setFromCamera(zoomAnchor,camera);before=ray.ray.intersectPlane(plane,new T.Vector3());}camera.zoom+=(zoomTarget-camera.zoom)*.24;if(Math.abs(camera.zoom-zoomTarget)<.002){camera.zoom=zoomTarget;zoomTarget=null;}camera.updateProjectionMatrix();if(before){ray.setFromCamera(zoomAnchor,camera);const after=ray.ray.intersectPlane(plane,new T.Vector3());if(after){before.sub(after);controls.target.add(before);camera.position.add(before);}}dirty=true;}
  if(focusTarget){
   viewOffset.subVectors(camera.position,controls.target);const horizontal=Math.hypot(viewOffset.x,viewOffset.z),elevation=viewOffset.y/viewOffset.length(),focusY=Math.max(80,((compactHud.matches?(height<330?60:102):130)+height-inset-(compactHud.matches?62:110))/2),shift=(height/2-focusY)*(camera.top-camera.bottom)/(height*camera.zoom*Math.max(.2,elevation));
   followPoint.set(clamp(focusTarget.x+viewOffset.x/horizontal*shift,CITY_BOUNDS.left+3,CITY_BOUNDS.right-3),0,clamp(focusTarget.z+viewOffset.z/horizontal*shift,CITY_BOUNDS.top+2,CITY_BOUNDS.bottom-2));
   moveFollowCamera(camera.position,controls.target,followPoint,(now-lastFrame)/1000);if(controls.target.distanceTo(followPoint)<.02)focusTarget=null;dirty=true;
  }
  if(watching.following&&cell)trackCell(cell,(now-lastFrame)/1000);
  controls.update();const cx=clamp(controls.target.x,CITY_BOUNDS.left+3,CITY_BOUNDS.right-3),cz=clamp(controls.target.z,CITY_BOUNDS.top+2,CITY_BOUNDS.bottom-2);camera.position.x+=cx-controls.target.x;camera.position.z+=cz-controls.target.z;controls.target.x=cx;controls.target.z=cz;
  viewOffset.subVectors(camera.position,controls.target);const distance=viewOffset.length(),range=landscapeCameraRange(camera.top-camera.bottom,camera.zoom,viewOffset.y/distance);
  camera.position.copy(controls.target).addScaledVector(viewOffset,range.distance/distance);
  if(Math.abs(camera.far-range.far)>.01){camera.far=range.far;camera.updateProjectionMatrix();}
  scene.fog.near=range.fogNear;scene.fog.far=range.fogFar;camera.updateMatrixWorld();
  }else{const height=pilotView?.height||0;scene.fog.near=35+height;scene.fog.far=100+height;}
  // Keep damping, inspection and the final shadow refresh responsive. An
  // otherwise stationary paused view needs only the once-a-second stats frame.
  if(dirty||!options.paused||firstPerson)shadowPending=true;
  const shadowDue=quality.shadow&&shadowPending&&now-lastShadow>quality.shadowInterval;
  if(options.paused&&!dirty&&!firstPerson&&!shadowDue&&now-lastFrame<1000)return;
  if(currentEditor){
   editOverlay.update(currentEditor);
   village?.selectPreview(editId);
   village?.movePreview(currentEditor.preview||layout.items[editId]);
  }
  lastFrame=now;
  const hideHost=!!currentEditor||game.dataset.start==='true',hideLabels=!!currentEditor||pilot.busy;
  if(labelLayer.hidden!==hideLabels)labelLayer.hidden=hideLabels;
  alarms.update(s,hideHost||pilot.busy);
  if(!currentEditor){
   viewMatrix.multiplyMatrices(renderCamera.projectionMatrix,renderCamera.matrixWorldInverse);
   viewFrustum.setFromProjectionMatrix(viewMatrix);
   const pixelScale=firstPerson?Infinity:height*camera.zoom/(camera.top-camera.bottom);
   actor.draw(s,{...options,motion,quality,pixelScale,canals:village?.canals,visible:actorVisible,
    hiddenCell:firstPerson?pilot.cell?.id:null,eyePosition:pilotView?{...pilotView.position,y:pilotView.eye}:null,
    selectedCell:watching.id,readability:clamp(30/pixelScale,1,1.5)});
  }
  village?.update(layout===s.layout?s:{...s,layout},{...options,camera:renderCamera,target:firstPerson?renderCamera.position:controls.target});
  homeScene?.update(s,options.homeLoop);
  if(!hideLabels)updateLabels(s,options);
  updateEntryChoices(s,options);
  const site=!hideLabels&&siteAt(s.layout,options.selected);
  selection.visible=!!site;
  if(site){selection.material.color.setHex(0xd1ae6c);selection.position.set(site.x,.08,site.z);selection.scale.setScalar(site.detail?1:.7);}
  if(pilot.choosing){if(spawnPointer&&dirty)pilot.previewSpawn(spawnHitAt(spawnPointer.x,spawnPointer.y));const point=pilot.spawnPreview;selection.visible=!!point;if(point){selection.position.set(point.x,.12,point.z);selection.scale.setScalar(.3);selection.material.color.setHex(point.valid?0x8fffd2:0xff796d);}}
  if(shadowDue){renderer.shadowMap.needsUpdate=true;lastShadow=now;shadowPending=false;}
  const illness=clamp(Math.max((75-cityHealth(s))/65,(s.inflammation-30)/70),0,1);scene.background.copy(calmSky).lerp(illSky,illness*.8);scene.fog.color.copy(scene.background);sun.color.copy(warmSun).lerp(illSun,illness);
  hostScene.update(s,hideHost);hostScene.project(renderCamera,width,height,inset,hideHost||hideLabels||!!game.dataset.panel);
  homeScene?.project(s,renderCamera,width,height,inset,hideHost||hideLabels,labelRects);
  renderer.info.autoReset=false;renderer.info.reset();renderer.render(scene,renderCamera);if(firstPerson)pilot.renderHands(renderer);if(ready&&!options.paused&&!currentEditor)adaptive.rendered(performance.now()-now);dirty=false;frames++;minCalls=Math.min(minCalls,renderer.info.render.calls);peakCalls=Math.max(peakCalls,renderer.info.render.calls);peakTriangles=Math.max(peakTriangles,renderer.info.render.triangles);
  if(now-lastStats>1000){const label=game.querySelector('[data-city-performance]');if(label)label.textContent=`${options.paused?'일시정지':Math.round(frames*1000/(now-lastStats))+' fps'} · ${CITY_QUALITY_MODES[quality.mode]} · 목표 ${quality.fps} · DPR ${quality.dpr.toFixed(2)} · 그림자 ${quality.shadow||'OFF'} · ${minCalls===peakCalls?peakCalls:minCalls+'–'+peakCalls} draws · ${Math.round(peakTriangles/1000)}k tris · 세포 ${actor.stats.cells+actor.stats.residents}/${s.cells.length+residentCount(s)}`;lastStats=now;frames=0;minCalls=Infinity;peakCalls=0;peakTriangles=0;}
 }
 function sceneLayout(){return currentEditor?.sceneLayout()||currentRun?.layout;}
 function rebuild(){
  const layout=sceneLayout();
  // A pristine draft (including undo to the original) shares the live scene.
  // Only a changed draft omits first-person surfaces and observation roofs.
  const id=layout===currentRun?.layout?null:currentEditor?.selected;
  const next=createVillage(assetCache,layout,id,newBundle,theme);
  let nextHome=null;
  try{
   if(layout){
    nextHome=createHomeostasisScene({layout,theme,bundle:newBundle,map,onSelect});
    next.root.add(nextHome.root);
    if(!id)pilotWorld(layout,theme).setAnnexSurface(createPilotSurface(nextHome.buildings));
   }
  }catch(error){
   nextHome?.dispose();next.dispose();throw error;
  }
  homeScene?.dispose();homeScene=nextHome;
  if(village){scene.remove(village.root);village.dispose();}
  village=next;villageLayout=layout;lastLabels=null;
  scene.add(village.root);renderer.shadowMap.needsUpdate=true;adaptive.suspend(performance.now());dirty=true;
 }
 function setTheme(value){const next=normalizeCityTheme(value);if(next===theme)return true;const previous=theme;theme=next;try{if(assetCache)rebuild();pilot.setTheme(theme);calmSky.setHex(theme==='2'?CANAL_STYLE.sky:STYLE.sky);dirty=true;return true;}catch(error){theme=previous;console.error('City theme failed',error);return false;}}
 function showAssetState(state,error){
  game.dataset.newAssets=state;
  const note=game.querySelector('[data-city-asset-state]');
  if(note)note.textContent=state==='loading'?'불러오는 중…':state==='error'?'불러오기 실패 · 다시 체크':'';
  if(error)console.error('Village asset load failed',error);
 }
 const assetSwitch=createAssetSwitch({load:loadCityBundle,state:showAssetState,apply(bundle){
  const previous=newBundle;newBundle=bundle;
  if(ready)try{rebuild();}catch(error){newBundle=previous;throw error;}
 }});
 const startWithBundle=readCityAssets();
 let desiredAssets=startWithBundle,baseLoading=true,bundleRequest;
 function setNewAssets(enabled){
  desiredAssets=!!enabled;
  // When starting without the bundle all five decoder slots are in use.
  if(baseLoading&&!startWithBundle){showAssetState(desiredAssets?'loading':'off');return;}
  bundleRequest=assetSwitch.set(desiredAssets);
 }
 async function load(){
  // Keep the existing ceiling of five concurrent decodes. Give the optional
  // bundle a head start so a warm cache needs only one village and collision tree.
  const batchSize=startWithBundle?2:5;
  setNewAssets(startWithBundle);
  const loader=new GLTFLoader(),assets={},response=await fetch(new URL('sources.json',assetRoot));if(!response.ok)throw Error('Asset manifest');const manifest=await response.json();
  const names=manifest.kenney.models;let sharedMaterial=null,failed=0;
  for(let i=0;i<names.length&&!disposed;i+=batchSize)await Promise.all(names.slice(i,i+batchSize).map(async name=>{
   try{const gltf=await loader.loadAsync(new URL(`kenney/${name}.glb`,assetRoot).href);if(disposed){release(gltf.scene);return;}
    gltf.scene.traverse(m=>{if(!m.isMesh)return;m.userData.kenney=true;m.castShadow=true;m.receiveShadow=true;
     if(!sharedMaterial){sharedMaterial=m.material;sharedMaterial.roughness=1;sharedMaterial.metalness=0;}
     else if(m.material!==sharedMaterial){m.material.map?.dispose();m.material.dispose();m.material=sharedMaterial;}
    });assets[name]=gltf.scene;
   }catch{failed++;}
  }));
  baseLoading=false;
  if(desiredAssets&&!disposed&&!newBundle){
   // An offline or slow optional download must not hold up the playable town.
   let timer;
   const pending=bundleRequest??assetSwitch.set(true);
   try{await Promise.race([pending,new Promise(resolve=>{timer=setTimeout(resolve,200);})]);}
   finally{clearTimeout(timer);}
  }
  if(disposed){for(const a of Object.values(assets))release(a);return;}
  assetCache=assets;
  try{rebuild();}catch(error){
   if(!newBundle)throw error;
   await assetSwitch.set(false);
   if(disposed)return;
   rebuild();showAssetState('error',error);
  }
  ready=true;dirty=true;renderer.shadowMap.needsUpdate=true;
  game.dataset.renderer='three';game.dataset.assets=failed?'partial':'ready';status.hidden=!failed;if(failed){status.classList.add('cc-three-loading--warning');status.textContent='일부 마을 소품을 불러오지 못했습니다.';}
 }
 load().catch(error=>{if(disposed)return;console.error('3D village load failed',error);status.innerHTML='마을을 불러오지 못했습니다. <button type="button" data-city3d-retry>다시 열기</button> · <a href="#city">기존 도시</a>';});
 return {draw,zoom,rotate,reset,focus,home,cameraInfo,setQuality(value){adaptive.setMode(value,performance.now());applyQuality();},clearObservation,inspectPathogen(record){for(const [prefix,list] of [['enemy',currentRun?.enemies],['virus',currentRun?.physiology?.virions],['host',currentRun?.immunity?.infected],['parasite',currentRun?.immunity?.parasites]]){const target=list?.find(p=>p.recordId===record&&!p.dead);if(target){onSelect('observe');setFollowing(false);zoomTarget=null;observedBuilding=null;watching.select(prefix+target.id);lastInspect=0;dirty=true;return true;}}return false;},setNewAssets,setTheme,openPilot(){if(ready&&!currentEditor&&currentRun)pilot.open(currentRun);},exitPilot:()=>pilot.exit(),updatePilot:(s,dt)=>pilot.tick(s,dt),captureMotion:s=>motion.capture(s),beginLayout(){pilot.exit();clearObservation();zoomAnchor=null;zoomTarget=null;focusTarget=null;},invalidate(){dirty=true;},dispose(){disposed=true;pilot.dispose();scene.remove(pilot.root);abort.abort();observer.disconnect();controls.dispose();motion.reset();sun.shadow.dispose();homeScene?.dispose();if(village){scene.remove(village.root);village.dispose();}release(scene);assetSwitch.dispose();if(assetCache)for(const a of Object.values(assetCache))release(a);renderer.dispose();renderer.forceContextLoss();status.remove();labelLayer.remove();inspect.remove();for(const e of entryChoices)e.button.remove();alarms.dispose();delete game.dataset.cellObserved;delete game.dataset.cellFollowing;delete game.dataset.newAssets;}};
}
