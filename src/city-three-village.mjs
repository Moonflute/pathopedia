import {CITY_STYLE as BASE_STYLE,NEIGHBOURHOOD_ROOFS} from './city-three-style.mjs';
import {CANAL_STYLE,canalHouse,createThemeScenery} from './city-three-canals.mjs';
import {compileThemeLayout} from './city-theme-layout.mjs';
import {CITY_BOUNDS,CITY_ENTRIES,CITY_SCALE,LANDSCAPE_RADIUS,storedPlacement} from './city-world.mjs';
import {layoutPlaceables,placeable,transformPoint,compileLayout,occupiedTiles,riverX} from './city-tile-layout.mjs';
import {createFrontierScene} from './city-three-frontier.mjs';
import {WALLS,WORKSHOP,AIRWAY_PATH} from './city-frontier-data.mjs';
import * as T from './vendor/three/three.module.min.js';
import {createPilotSurface,combinePilotSurfaces} from './city-pilot-physics.mjs';
import {addPilotLandmarks} from './city-pilot-landmarks.mjs';
import {pilotWorld} from './city-pilot-world.mjs';
import {mergeGeometries} from './vendor/three/BufferGeometryUtils.js';
import {SITES,CITY_ROADS,INTAKE_ROAD,RIVER_PATH,COTTAGES,groundPoint} from './city-three-layout.mjs';
import {createFacilities} from './city-three-facilities.mjs';
import {workStation} from './city-activity.mjs';
import {bundleModel,createBundleWalls} from './city-three-bundle.mjs';
import {createEntryTracks} from './city-entry-tracks.mjs';
import {createTissueScene} from './city-three-tissue.mjs';
import {createCityPorts} from './city-three-ports.mjs';
import {houseDesign,houseRoofGeometry} from './city-three-housing.mjs';
import {townBuilding} from './city-three-architecture.mjs';

// All decorative meshes are baked once by material. Only working machinery moves.
export function createVillage(assets,layout=null,editId=null,newAssets=null,theme='1'){
 const canal=theme==='2',STYLE=canal?{...BASE_STYLE,plaster:0xf1dfbf,plasterWarm:0xebcfa9,trim:0xd4b991,roofs:CANAL_STYLE.roofs,water:CANAL_STYLE.water,waterLight:0x84c7bc}:BASE_STYLE;
 const root=new T.Group(),fixed=new T.Group(),moving=new T.Group(),supply=new T.Group(),districts={};root.add(fixed,moving,supply);supply.visible=false;
 root.userData.bundleModels={};
 root.userData.theme=canal?'2':'1';
 const plan=compileThemeLayout(layout,theme);root.userData.themePlan=plan;
 let owner=null;const owners={fixed:new Map(),moving:new Map()};
 function scope(id){owner=id;}
 function group(type,id=owner){const parent=type==='fixed'?fixed:moving;if(!id)return parent;let g=owners[type].get(id);if(!g){g=new T.Group();g.userData.layoutId=id;parent.add(g);owners[type].set(id,g);}return g;}
 const animated={add(...objects){group('moving').add(...objects);}};
 const staticParent=p=>p===fixed?group('fixed'):p===animated?group('moving'):p;
 const network=layout?compileLayout(layout):null;
 const roads=plan?plan.vascular.vessels:CITY_ROADS;
 const intake=network?network.entries.gut:INTAKE_ROAD;
 function applyTransform(g,id,a=layout?.items[id]){if(!a)return;g.visible=!storedPlacement(a);const q=transformPoint({items:{[id]:a}},id,{x:0,z:0});g.position.set(q.x,0,q.z);g.rotation.y=-a.rot*Math.PI/2;}

 const materials=new Map();
 const mat=color=>{if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:STYLE.roughness}));return materials.get(color);};
 const make=(geo,color,x,y,z,parent=fixed)=>{const m=new T.Mesh(geo,mat(color));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;staticParent(parent).add(m);return m;};
 const box=(x,y,z,w,h,d,c,parent)=>make(new T.BoxGeometry(w,h,d),c,x,y,z,parent);
 const cylinder=(x,y,z,rt,rb,h,c,parent)=>make(new T.CylinderGeometry(rt,rb,h,12),c,x,y,z,parent);
 const orb=(x,y,z,r,c,parent)=>make(new T.IcosahedronGeometry(r,1),c,x,y,z,parent);
 const architecture=[];
 const building=spec=>{const g=townBuilding({box,make,parent:group('fixed'),theme},spec);architecture.push({owner,...spec});return g;};
 root.userData.architecture=architecture;
 const model=(name,x,y,z,size=1,angle=0,parent=fixed)=>{
  const proto=assets[name];if(!proto)return null;const g=proto.clone(true);g.position.set(x,y,z);g.rotation.y=angle;g.scale.setScalar(size);staticParent(parent).add(g);return g;
 };
 const newModel=newAssets?((name,x,y,z,height=1,angle=0,parent=fixed,maxWidth=Infinity)=>{if(canal&&name==='cart')return null;const g=bundleModel(newAssets,name,height,maxWidth);if(!g)return null;if(name==='gate'||name==='harbour-crane')g.traverse(m=>{if(m.isMesh)m.material=mat(name==='gate'?STYLE.plaster:STYLE.timber);});if(name==='tree-round'||name==='tree-cube')g.traverse(m=>{if(!m.isMesh)return;if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();m.material=mat(m.geometry.boundingBox.min.y>.4?STYLE.foliage[name==='tree-round'?0:1]:STYLE.timber);});g.name='bundle-'+name;root.userData.bundleModels[name]=(root.userData.bundleModels[name]||0)+1;g.position.set(x,y,z);g.rotation.y=angle;staticParent(parent).add(g);return g;}):null;
 const disc=(x,z,r,c,y=.012)=>{const m=make(new T.CircleGeometry(r,32),c,x,y,z);m.rotation.x=-Math.PI/2;m.castShadow=false;return m;};
 function ribbon(points,width,color,height=.025){
  if(points.length<2)return;
  points=points.filter((p,i)=>!i||Math.hypot(p.x-points[i-1].x,p.z-points[i-1].z)>.001);
  const rounded=[points[0]];for(let i=1;i<points.length-1;i++){const a=points[i-1],p=points[i],b=points[i+1],la=Math.hypot(p.x-a.x,p.z-a.z),lb=Math.hypot(b.x-p.x,b.z-p.z),dot=((p.x-a.x)*(b.x-p.x)+(p.z-a.z)*(b.z-p.z))/(la*lb);if(Math.abs(dot)>.96){rounded.push(p);continue;}const r=Math.min(.28,la*.22,lb*.22),u={x:p.x-(p.x-a.x)*r/la,z:p.z-(p.z-a.z)*r/la},v={x:p.x+(b.x-p.x)*r/lb,z:p.z+(b.z-p.z)*r/lb};rounded.push(u);for(let j=1;j<=3;j++){const t=j/3;rounded.push({x:(1-t)**2*u.x+2*t*(1-t)*p.x+t*t*v.x,z:(1-t)**2*u.z+2*t*(1-t)*p.z+t*t*v.z});}}rounded.push(points.at(-1));points=rounded;
  const pos=[],idx=[];
  for(let i=0;i<points.length;i++){const p=points[i],a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],length=Math.hypot(b.x-a.x,b.z-a.z)||1,dx=-(b.z-a.z)/length*width/2,dz=(b.x-a.x)/length*width/2;pos.push(p.x+dx,height,p.z+dz,p.x-dx,height,p.z-dz);if(i<points.length-1){const n=i*2;idx.push(n,n+2,n+1,n+1,n+2,n+3);}}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));for(let i=0;i<idx.length;i+=3){const [a,b,c]=idx.slice(i,i+3).map(n=>n*3),cross=(pos[b+2]-pos[a+2])*(pos[c]-pos[a])-(pos[b]-pos[a])*(pos[c+2]-pos[a+2]);if(cross<0)[idx[i+1],idx[i+2]]=[idx[i+2],idx[i+1]];}geo.setIndex(idx);const normals=new Float32Array(pos.length);for(let i=1;i<normals.length;i+=3)normals[i]=1;geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));const m=make(geo,color,0,0,0);m.castShadow=false;return m;
 }
 const smooth=points=>new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(x,0,z))).getPoints(90).map(p=>({x:p.x,z:p.z}));
 function road(points,width=1.4){if(canal)return;ribbon(points,width+.26,STYLE.roadEdge,.025);ribbon(points,width,STYLE.road,.035);}
 const roofColors=STYLE.roofs;
 function leaf(x,y,z,r,color,parent){const m=orb(x,y,z,r,color,parent);m.scale.y=.78;return m;}
 function gardenTree(x,z,height=2.5,variant=0,parent=fixed){
  if(newModel){const tree=newModel(variant%2?'tree-cube':'tree-round',x,0,z,height,variant*.7,parent,height*.8);if(tree)return tree;}
  const trunk=0x76654c,green=STYLE.foliage[variant%3];
  cylinder(x,height*.37,z,.075,.13,height*.74,trunk,parent);
  leaf(x,height*.72,z,height*.31,green,parent);
  leaf(x-height*.16,height*.65,z+height*.08,height*.22,0x8aa27b,parent);
  leaf(x+height*.14,height*.86,z-height*.03,height*.24,green,parent);
 }
 function cottage(x,z,size=1.5,angle=0,large=false,parent=group('fixed'),variant,district){
  const index=variant??(owner?.startsWith('house-')?Number(owner.slice(6)):Object.keys(SITES).indexOf(placeable(owner)?.district||owner)+6);
  if(canal)return canalHouse({box,make,model,mat,parent},x,z,size,Math.max(0,index),angle);
  const palette=NEIGHBOURHOOD_ROOFS[district||placeable(owner)?.district||owner]||roofColors;
  const design=houseDesign('1',index),roofColor=palette[(index+palette.length)%palette.length],height=design.height,tall=height>1.25;
  const building=new T.Group(),g=new T.Group();building.position.set(x,0,z);building.rotation.y=angle;building.scale.setScalar(size);parent.add(building);building.add(g);g.scale.set(design.width/1.08,1,design.depth);
  // Compact plaster cottages share the existing CC0 roofs and chimneys.
  box(0,.075,0,1.2,.15,1.16,0x9a9a85,g);
  box(0,.16+height/2,0,1.08,height,1.02,index%3===0?STYLE.plasterWarm:STYLE.plaster,g);
  box(0,.24,0,1.13,.12,1.07,STYLE.trim,g);
  for(const px of [-.51,.51])for(const pz of [-.49,.49])box(px,.16+height/2,pz,.07,height,.07,STYLE.timber,g);
  box(0,height+.14,0,1.14,.09,1.08,STYLE.timber,g);
  const roof=design.roof==='shed'?null:model(design.roof==='hip'?'roof-point':'roof-gable',0,height+.17,0,1.13,design.turn*Math.PI/2,g);
  if(roof)roof.traverse(m=>{if(m.isMesh)m.material=mat(roofColor);});
  else{const m=make(houseRoofGeometry(design.roof),roofColor,0,height+.17,0,g);m.scale.set(1.28,design.rise,1.22);m.rotation.y=design.turn*Math.PI/2;}
  model('chimney',-.27,height+.4,-.19,.58,0,g);
  box(0,.53,.527,.27,.66,.045,0x6c7062,g);box(0,.9,.56,.38,.08,.13,roofColor,g);
  box(.1,.51,.558,.035,.035,.025,0xd1af65,g);
  function window(px,py,pz,side=false){
   const w=side?.05:.28,d=side?.28:.05;
   box(px,py,pz,w+.055,.33,d+.055,0xf0ddba,g);box(px+(side?.055:0),py,pz+(side?0:.055),w,.24,d,STYLE.glass,g);
   if(side)box(px+.09,py,pz,.035,.26,.035,0xe5d5b4,g);else box(px,py,pz+.09,.035,.26,.035,0xe5d5b4,g);
  }
  window(-.32,.75,.535);window(.32,.75,.535);window(.555,.77,0,true);
  box(0,.78,-.54,.35,.36,.06,STYLE.trim,g);box(0,.78,-.579,.27,.27,.025,STYLE.glass,g);
  if(design.feature==='porch'){box(0,.94,.68,.79,.07,.4,roofColor,g);for(const px of [-.34,.34])box(px,.51,.82,.04,.8,.04,STYLE.timber,g);}
  if(design.feature==='shop'){box(-.12,.8,.57,.66,.07,.18,STYLE.timber,g);box(-.12,.68,.58,.56,.27,.05,STYLE.glass,g);const awning=box(0,1.01,.68,.94,.06,.34,STYLE.sage,g);awning.rotation.x=.18;box(.42,.61,.64,.2,.32,.04,STYLE.timber,g);}
  if(design.feature==='dormer'){box(-.17,height+.38,.1,.46,.38,.46,STYLE.plaster,g);window(-.17,height+.4,.345);const r=make(houseRoofGeometry('gable'),roofColor,-.17,height+.57,.1,g);r.scale.set(.58,.26,.57);}
  if(design.feature==='shutters')for(const px of [-.32,.32])for(const side of [-1,1])box(px+side*.2,.75,.59,.09,.32,.045,STYLE.sage,g);
  if(design.feature==='timber')for(const side of [-1,1]){const brace=box(side*.26,1.27,.55,.05,.45,.04,STYLE.timber,g);brace.rotation.z=side*.7;}
  if(tall){box(0,1.08,0,1.14,.075,1.08,0x9b8261,g);window(0,1.35,.535);window(.555,1.35,0,true);}
  for(let n=0;n<3;n++)box(0,.055,.72+n*.15,.34,.055,.13,0xe0d4b9,g);
  box(-.38,.19,.66,.29,.16,.18,0xb39172,g);
  for(let n=0;n<3;n++)leaf(-.47+n*.09,.31,.66,.09,n===1?0xc58c7e:0x819369,g);
  return building;
 }
 // Ground extends into the landscape: no floating square board or map edge.
 const meadowColor=canal?CANAL_STYLE.water:STYLE.meadow,ground=disc(0,0,LANDSCAPE_RADIUS,meadowColor,canal?-.16:-.035);ground.name=canal?'lagoon':'meadow';
 if(canal){ground.material.roughness=.48;ground.material.metalness=.12;}
 // Broad, quiet grass patches break up the expanded ground without a tile grid.
 if(!canal)for(let i=0;i<26;i++){const x=CITY_BOUNDS.left+6+(i*17.3)%72,z=CITY_BOUNDS.top+5+(i*23.7)%65,m=disc(x,z,3.2+i%4,i%2?STYLE.grassLight:STYLE.grassDark,-.026+i*.0001);m.scale.set(1.6,1,1);m.rotation.z=i*.7;}
 const terrain=[];
 if(!canal)for(let i=0;i<13;i++){const x=(-33+i*5.1)*CITY_SCALE,z=(-26-Math.sin(i*.8)*5)*CITY_SCALE;const hill=orb(x,-2,z,1,newAssets?(i%2?0x9fb28e:0xabbc98):(i%2?0xadb8a0:0xb8bda7));hill.scale.set(5+i%3,5+i%4,4.6);terrain.push(hill);}
 if(!canal)for(let i=0;i<7;i++){const hill=orb((-26-i%2*3)*CITY_SCALE,-1,(-14+i*6)*CITY_SCALE,1,newAssets?0xaabd97:0xb9c2a7);hill.scale.set(5,3.5+i%3,5);terrain.push(hill);}
 if(!canal&&!plan){const river=smooth([[32,-420],[32,-150],...RIVER_PATH,[54,150],[75,420]]);ribbon(river,4.15,0xc4c1a1,-.005);ribbon(river,3.25,STYLE.water,.004);ribbon(river,1.65,STYLE.waterLight,.006);}
 if(network&&!canal){const width=level=>level===2?STYLE.mainRoad:level===1?1.1:STYLE.alley;for(const r of network.streets.runs)road(r.points,width(r.level));for(const p of network.streets.junctions){disc(p.x,p.z,width(p.level)/2+.13,STYLE.roadEdge,.026);disc(p.x,p.z,width(p.level)/2,STYLE.road,.036);}}
 if(network)for(const r of network.access)road(r.points,r.width);
 for(const r of roads.filter(r=>r.points.length>1)){if(!network)road(r.points,STYLE.mainRoad);
  const pts=r.points.map(p=>new T.Vector3(p.x,.08,p.z));
  const line=canal?new T.Line(new T.BufferGeometry().setFromPoints(pts),new T.LineBasicMaterial({color:r.oxygenated?0xd48d77:0x78b5d1})):new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),32,.075,4,false),new T.MeshBasicMaterial({color:r.pulmonary?0x4f9aa9:newAssets?0xc77f77:0xc89b63}));supply.add(line);
 }
 if(network)createEntryTracks({entries:network.entries,make,cylinder,isWater:canal?plan.source.isWater:null});
 else{road(intake,1.05);road(AIRWAY_PATH.map(groundPoint),1.8);}
 if(!layout)road(WALLS.map(w=>groundPoint(w.inside)).concat([groundPoint(WALLS[0].inside)]),.65);
 if(!layout)road([{x:-5,z:10},{x:-10,z:10},{x:WORKSHOP.x+1,z:WORKSHOP.z+.5}],.85);
 if(!layout)road([{x:19,z:-4},{x:15,z:-4},{x:11.7,z:-3.4},{x:8,z:-3}],1.2);
 for(const [id,site] of Object.entries(SITES)){
  scope(id);
  if(!canal){disc(site.x,site.z,id==='heart'?3.1:2.35,0xb8b7a1,.041);disc(site.x,site.z,id==='heart'?2.9:2.13,STYLE.plaza,.044);}
  if(id==='heart'&&!canal){const ring=make(new T.RingGeometry(2.55,2.6,40),STYLE.trim,site.x,.046,site.z);ring.rotation.x=-Math.PI/2;ring.castShadow=false;for(const [x,z] of [[-2.65,1],[-2.65,4.1]]){cylinder(x,.18,z,.35,.28,.35,STYLE.trim);leaf(x,.45,z,.35,STYLE.foliage[1]);model('lantern',x,0,z-.55,.9);}}
  const [bx,bz]=site.building;road([{x:site.x,z:site.z},{x:bx,z:bz+1.4}],.9);
  if(!layout)for(const role of ['oxygen','dock',...(id==='lymph'?['produce']:id==='marrow'||id==='gut'?['fabricate']:[])])for(let slot=0;slot<(role==='dock'?1:3);slot++){const bay=workStation(id,role,slot);road([{x:site.x,z:site.z},groundPoint(bay.stand),groundPoint(bay.target)],.48);}
  districts[id]={...site,work:new T.Group(),tower:new T.Group(),level:new T.Group()};animated.add(districts[id].work,districts[id].tower,districts[id].level);
  const work=districts[id].work,siteWork=groundPoint(workStation(id,'build').target);work.position.set(siteWork.x,0,siteWork.z);
  const frame=[];
  const plank=(x,y,z,w,h,d)=>{const g=new T.BoxGeometry(w,h,d);g.translate(x,y,z);frame.push(g);};
  for(const x of [-.48,.48]){plank(x,.55,-.4,.08,1.1,.08);plank(x,.27,.4,.08,.54,.08);}
  // An open frame keeps the worker and hammer visible from the game camera.
  plank(0,1.1,-.4,1.1,.08,.08);plank(0,.2,0,.65,.4,.65);
  make(mergeGeometries(frame),0xa68355,0,0,0,work);for(const g of frame)g.dispose();
  work.userData.progress=box(0,.45,0,.64,.22,.65,0xd9b579,work);
  const tower=districts[id].tower;tower.position.set(site.x+2,0,site.z+1.5);cylinder(0,.8,0,.5,.7,1.6,0xd8caae,tower);cylinder(0,1.65,0,.7,.7,.16,0xb19a79,tower);const shield=orb(0,1.95,0,.32,site.color,tower);shield.scale.y=1.3;
  // Upgrade modules are drawn by the bounded frontier instance pools.
 }
 for(const d of layoutPlaceables(layout).filter(d=>d.kind==='house')){const i=Number(d.id.slice(6)),p=d.origin;scope(d.id);
  if(i%5===3)building({kind:'merchant',district:d.district||'heart',x:p.x,z:p.z,w:2.05,d:1.95,height:3.1+(i%3)*.25,angle:layout?0:d.angle});
  else cottage(p.x,p.z,d.size,layout?0:d.angle,i%3===0);
  if(layout)road([{x:p.x,z:p.z+.8},{x:p.x,z:p.z+2}],STYLE.alley);if(i%3===0)model('lantern',p.x+.85,0,p.z+.7,.8);}
 for(const d of layoutPlaceables(layout).filter(d=>d.kind==='depot'||d.kind==='production')){
  scope(d.id);const {x,z}=d.origin;
  building({kind:d.kind==='depot'?'warehouse':'guildhall',district:d.district,x,z:z-.8,w:2.85,d:2,height:d.kind==='depot'?2.8:3.65});
  if(d.kind==='depot'){
   if(newModel){newModel('crate',x-.8,.03,z+1,.6,0,fixed,.7);newModel('logs',x+.7,.03,z+1,.55,0,fixed,.9);}
   else{box(x-.7,.3,z+1,.7,.6,.6,0xc1aa7d);box(x+.7,.3,z+1,.7,.6,.6,0xc1aa7d);}
  }else for(let n=0;n<3;n++){if(newModel)newModel('table',x-1+n,.02,z+1,.55,0,fixed,.75);else box(x-1+n,.28,z+1,.7,.55,.5,0xbba580);}
 }

 const facilities=createFacilities({fixed,animated,make,box,cylinder,orb,model,newModel,cottage,building,road,scope});
 scope(null);
 // A protected respiratory portal emerges from the northern hillside.
 const {portal,screen,start:airStart}=CITY_ENTRIES.airway;
 if(!canal){const intakeHill=orb(airStart.x,-.7,airStart.z,1,0xb6bda7);intakeHill.scale.set(4.5,3.7,4);}else box(portal.x,-.12,portal.z,5,.4,3.2,CANAL_STYLE.stone);
 const portalStart=fixed.children.length;
 if(newModel)newModel('gate',portal.x,0,portal.z,3.4,0,fixed,3.6);
 else{if(!network)box(portal.x,1.2,portal.z-.25,2.6,2.4,.13,0x587a72);
  for(const x of [portal.x-1.4,portal.x+1.4])box(x,.8,portal.z,.4,1.6,.75,0xe3d3b6);
  const arch=make(new T.TorusGeometry(1.4,.25,6,16,Math.PI),0xe3d3b6,portal.x,1.5,portal.z);arch.castShadow=true;}
 if(!network)for(const x of [portal.x-1.5,portal.x+1.5]){road([{x,z:portal.z},{x,z:screen.z},{x,z:screen.z+3}],.24);box(x,.18,(portal.z+screen.z)/2,.25,.36,screen.z-portal.z,0xc0c4a6);}
 // Mark the respiratory entrance above the duct.
 box(portal.x,4.2,portal.z+.7,1.8,.88,.16,STYLE.teal);
 const oxygenO=make(new T.TorusGeometry(.27,.065,5,18),0xf2fff1,portal.x-.35,4.22,portal.z+.8);oxygenO.castShadow=false;
 for(const [dx,dy,w,h] of [[.28,.2,.34,.07],[.42,.08,.07,.27],[.28,-.04,.34,.07],[.14,-.18,.07,.27],[.28,-.31,.34,.07]])box(portal.x+dx,4.28+dy,portal.z+.81,w,h,.04,0xf2fff1);
 if(network)for(const mesh of fixed.children.slice(portalStart))mesh.position.y+=1.65;
 const portsScene=createCityPorts({layout,theme,make,box,cylinder,model,newModel,fixed,moving,road});
 scope('workshop');
 if(newModel){
  const shop=cottage(WORKSHOP.x,WORKSHOP.z-1,1.9,.05,true);shop.scale.x*=1.25;
  newModel('logs',WORKSHOP.x-1.5,.03,WORKSHOP.z+.1,.7,.2,fixed,1.1);
  newModel('crate',WORKSHOP.x+1.1,.03,WORKSHOP.z+.5,.7,.1,fixed,.75);
  newModel('table',WORKSHOP.x+.7,.03,WORKSHOP.z+1.4,.65,0,fixed,1.1);
  newModel('hammer',WORKSHOP.x+.7,.7,WORKSHOP.z+1.4,.24,.6,fixed,.4);
  newModel('bucket',WORKSHOP.x-.7,.03,WORKSHOP.z+1.1,.45,0,fixed,.5);
  newModel('cart',WORKSHOP.x+1.9,.03,WORKSHOP.z+2,.8,.4,fixed,1.5);
  newModel('palisade',WORKSHOP.x-1.9,.02,WORKSHOP.z+1.1,.9,Math.PI/2,fixed,2.4);
  newModel('repair-scaffold',WORKSHOP.x-1.15,.02,WORKSHOP.z-.6,1.35,Math.PI/2,fixed,1.45);
  newModel('repair-ladder',WORKSHOP.x-.9,.02,WORKSHOP.z-1.4,1.35,.15,fixed,.5);
  newModel('repair-planks',WORKSHOP.x+1.3,.02,WORKSHOP.z+1.6,.3,.4,fixed,1.05);
 }else{cottage(WORKSHOP.x,WORKSHOP.z-1,1.7,.05,true);box(WORKSHOP.x+1.1,.35,WORKSHOP.z+.5,.7,.7,.65,0xb9a078);}
 model('banner-red',WORKSHOP.x+.9,.8,WORKSHOP.z-1,.8);
 if(newModel){scope('heart');newModel('bench',-2,.04,3.6,.65,.15,fixed,1.5);}
 scope(null);
 const frontier=createFrontierScene({detailedWalls:!!newAssets}),bundleWalls=newAssets?createBundleWalls(newAssets):null;root.add(frontier.root);if(bundleWalls)root.add(bundleWalls.root);
 const allRoads=[...roads.map(r=>r.points),intake,network?network.entries.airway:AIRWAY_PATH.map(groundPoint),...(network?network.connections.filter(c=>c.kind==='walk').map(c=>c.points):[])];
 function nearRoad(x,z,clearance=1.5){return allRoads.some(points=>points.slice(1).some((b,i)=>{const a=points[i],dx=b.x-a.x,dz=b.z-a.z,l=dx*dx+dz*dz,t=l?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/l)):0;return Math.hypot(x-a.x-dx*t,z-a.z-dz*t)<clearance;}));}
 const occupied=layout?Object.entries(layout.items).flatMap(([id,a])=>occupiedTiles(id,a)):[];
 const clear=(x,z,r=1.2)=>!nearRoad(x,z,r+1)&&!occupied.some(p=>Math.abs(x-p.col)<r+.6&&Math.abs(z-p.row)<r+.6)&&Math.hypot(x-portal.x,z-portal.z)>5&&Math.hypot(x-CITY_ENTRIES.gut.portal.x,z-CITY_ENTRIES.gut.portal.z)>5;
 // Outside groves frame the wall; its inner patrol/repair strip remains empty.
 let sceneryCount=0;
 if(!canal)for(const [i,w] of WALLS.entries())for(let n=0;n<3;n++){
  const t=(n+.5)/3,x=w.a.x+(w.b.x-w.a.x)*t+w.nx*(4+n%2*2),z=w.a.z+(w.b.z-w.a.z)*t+w.nz*(4+n%2*2);
  if(!clear(x,z)||Math.abs(x-riverX(z))<2.5)continue;
  gardenTree(x,z,2.8+(i+n)%3*.35,i+n);sceneryCount++;
 }
 // Waterside reeds and smooth stones make the river part of the landscape.
 if(!canal&&!plan)for(let n=0;n<20;n++){const z=-32+n*3.2,x=riverX(z)+2.2;if(!clear(x,z,.45))continue;
  for(let j=0;j<3;j++)cylinder(x+j*.18,.34,z+j*.17,.025,.04,.65+(j%2)*.25,STYLE.sage);
  const stone=orb(x+.5,.12,z-.3,.35,STYLE.stone);stone.scale.set(1.5,.55,1);
 }
 const commons={heart:[[-13,4],[-11,-4],[-9,10]],lung:[[5,-1],[6,-7],[-13,-10]],gut:[[-10,-7],[-8,-3]],kidney:[[-7,-6],[7,-3],[-12,10]],marrow:[[7,-3],[-8,-7],[-13,6]],lymph:[[9,4],[-9,-2],[-12,11]]};
 const plantedCommons=[];
 if(!canal&&!plan)for(const [id,candidates] of Object.entries(commons)){const origin=layout?.items[id],site=SITES[id];if(!origin)continue;
  for(const [dx,dz] of candidates){const x=origin.col+dx,z=origin.row+dz;if(!clear(x,z,1.8)||Math.abs(x-riverX(z))<4||plantedCommons.some(p=>Math.hypot(p.x-x,p.z-z)<5))continue;plantedCommons.push({id,x,z});
   disc(x,z,2.1,STYLE.grassLight,.01);const water=id==='kidney',color=id==='marrow'?STYLE.rose:id==='gut'?STYLE.brass:STYLE.sage;
   for(const side of [-1,1]){const gx=x+side*1.2,gz=z-.9;if(!water)gardenTree(gx,gz,2.1,id==='gut'?2:1);else{disc(gx,gz,.5,STYLE.stone,.03);disc(gx,gz,.4,STYLE.water,.035);}sceneryCount++;}
   box(x,.22,z+1.15,1.4,.12,.35,STYLE.timber);for(const dx of [-.5,.5])box(x+dx,.1,z+1.15,.1,.2,.3,STYLE.stone);
   for(let n=0;n<5;n++)leaf(x-1+n*.5,.12,z+1.8,.12,color);break;
  }
 }
 root.userData.landscapeTrees=sceneryCount;root.userData.commons=plan?plan.blocks.gardens:plantedCommons;
 // Gardens sit inside each saved footprint and move with the building.
 if(layout&&!canal){for(const d of layoutPlaceables(layout)){scope(d.id);const [x0,z0,x1,z1]=d.bounds,w=x1-x0,h=z1-z0,cx=d.origin.x+(x0+x1-1)/2,cz=d.origin.z+(z0+z1-1)/2;
  const tile=make(new T.PlaneGeometry(w-.1,h-.1),d.kind==='house'?STYLE.meadow:0xd0c7ad,cx,.017,cz);tile.rotation.x=-Math.PI/2;tile.castShadow=false;
  if(d.kind==='house'){
   const i=Number(d.id.slice(6)),x=d.origin.x,z=d.origin.z;
   // Short planted edges open onto the common lane; no full fenced square.
   for(const side of [-1,1])box(x+side*.95,.13,z+1.3,.7,.2,.18,STYLE.foliage[1]);
   if(i%3===0)gardenTree(x+1.1,z-.75,1.4+(i%2)*.12,i);
   else{box(x+1.05,.09,z-.5,.55,.16,.65,STYLE.trim);for(let n=0;n<3;n++)leaf(x+1.05,.24,z-.7+n*.2,.14,i%3===1?STYLE.sage:STYLE.rose);}
  }else{
   const accent=d.color||0x7a9c87;
   for(const px of [cx-w/2+.2,cx+w/2-.2])box(px,.075,cz,.1,.1,h-.3,0xb3ac91);
   for(const pz of [cz-h/2+.2,cz+h/2-.2])box(cx,.075,pz,w-.3,.1,.1,0xb3ac91);
   if(d.kind==='organ'){
    const sx=d.origin.x+x0+.6,sz=d.origin.z+z1-1;
    cylinder(sx,1.2,sz,.035,.045,2.4,0x8a7b5f);box(sx+.27,2.12,sz,.5,.62,.05,accent);box(sx+.27,2.12,sz+.031,.3,.08,.018,0xf1e4c8);
    // The working court stays free of tall foliage.
   }
  }
 }
 scope(null);
 }
 const scenery=plan?createThemeScenery({layout,theme,plan,make,box,cylinder,model,newModel,cottage,mat,scope,fixed,moving,ribbon,road}):null;
 const tissueScene=layout?createTissueScene(layout,plan.blocks.tissues,plan.blocks.lung,newAssets,theme):null;if(tissueScene)moving.add(tissueScene.root);
 for(const [id,g] of owners.fixed)applyTransform(g,id);for(const [id,g] of owners.moving)applyTransform(g,id);
 // Keep the collision mesh exclusive to play mode.
 let landmarks=null,tissueSurfaceVersion=-1;
 const pilotSurface=layout&&!editId?createPilotSurface(fixed,undefined,heightAt=>{
  landmarks=addPilotLandmarks(fixed,layout,heightAt);
  return landmarks;
 }):null;
 if(!pilotSurface)fixed.updateMatrixWorld(true);
 const batches=new Map(),vertexMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:STYLE.roughness});
 function prepareGeometry(g,original,colored){
  const source=original.vertexColors?g.getAttribute('color'):null;
  for(const k of Object.keys(g.attributes))if(!['position','normal','uv'].includes(k))g.deleteAttribute(k);
  if(!g.attributes.normal)g.computeVertexNormals();
  if(!g.attributes.uv)g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
  if(colored||source){
   const colors=new Float32Array(g.attributes.position.count*3),c=colored?original.color:{r:1,g:1,b:1};
   for(let i=0;i<g.attributes.position.count;i++){colors[i*3]=(source?source.getX(i):1)*c.r;colors[i*3+1]=(source?source.getY(i):1)*c.g;colors[i*3+2]=(source?source.getZ(i):1)*c.b;}
   g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  }
  g.clearGroups();return g;
 }
 const sources=new Set(),centre=new T.Vector3();
 fixed.traverse(m=>{
  if(!m.isMesh||Array.isArray(m.material))return;
  if(!m.userData.kenney&&!m.userData.cityAsset)sources.add(m.geometry);
  let facility=null,roof=false;
  for(let parent=m;parent;parent=parent.parent){
   if(parent===landmarks)roof=true;
   if(layout&&parent.userData.layoutId)facility=parent;
   else if(!parent.visible)return;
  }
  const original=m.material,colored=!original.map&&m!==ground,material=colored?vertexMaterial:original;
  const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();
  g.applyMatrix4(m.matrixWorld);
  // Traversal visits each facility contiguously. Keep its parts in the same
  // region so each material needs only one movable range per facility.
  let region;
  if(roof)region='roofs';
  else if(facility){
   const a=layout.items[facility.userData.layoutId];
   region=facility.visible?Math.floor(a.col/16)+','+Math.floor(a.row/16):'stored';
  }else{
   g.computeBoundingBox();g.boundingBox.getCenter(centre);
   region=m===ground?'ground':Math.floor(centre.x/16)+','+Math.floor(centre.z/16);
  }
  const key=material.uuid+':'+m.castShadow+':'+region;
  let batch=batches.get(key);
  if(!batch){
   batch={material,shadow:m.castShadow,geometries:[],ranges:new Map(),count:0,roof};
   batches.set(key,batch);
  }
  prepareGeometry(g,original,colored);
  if(facility){
   if(!batch.ranges.has(facility))batch.ranges.set(facility,{start:batch.count,count:0});
   batch.ranges.get(facility).count+=g.attributes.position.count;
  }
  batch.count+=g.attributes.position.count;
  batch.geometries.push(g);
 });
 const baked=new T.Group(),previews=new Map(),preview=layout?new T.Group():null,roofMeshes=[];
 root.remove(fixed);root.add(baked);
 if(preview)root.add(preview);
 for(const b of batches.values()){
  const geo=mergeGeometries(b.geometries),mesh=new T.Mesh(geo,b.material);
  if(b.roof)roofMeshes.push(mesh);
  mesh.castShadow=b.shadow;mesh.receiveShadow=true;geo.computeBoundingSphere();mesh.name='town-region';
  baked.add(mesh);
  for(const g of b.geometries)g.dispose();
  if(!b.ranges.size)continue;
  // A preview is just a view of the same GPU attributes. The other buildings
  // stay batched on either side of its range, including during a drag.
  const view=new T.BufferGeometry();
  for(const [name,attr] of Object.entries(geo.attributes))view.setAttribute(name,attr);
  const part=new T.Mesh(view,b.material);
  part.castShadow=b.shadow;part.receiveShadow=true;part.frustumCulled=false;
  part.matrixAutoUpdate=false;
  for(const [facility,{start,count}] of b.ranges){
   const id=facility.userData.layoutId;
   if(!previews.has(id))previews.set(id,[]);
   previews.get(id).push({mesh,part,start,count,total:b.count,inverse:facility.matrixWorld.clone().invert()});
   if(!facility.visible)mesh.visible=false;
  }
 }
 for(const g of sources)g.dispose();
 fixed.clear();owners.fixed.clear();batches.clear();sources.clear();
 const retainedMaterials=new Set();root.traverse(m=>{if(m.material)for(const mat of [m.material].flat())retainedMaterials.add(mat);});
 for(const m of materials.values())if(!retainedMaterials.has(m))m.dispose();
 let selected=null,lastPose=null;
 function movePreview(a){
  if(!selected||!a||a===lastPose)return;
  lastPose=a;
  const movingGroup=owners.moving.get(selected);
  applyTransform(preview,selected,a);
  if(movingGroup)applyTransform(movingGroup,selected,a);
 }
 function selectPreview(id){
  if(!preview||id===selected)return;
  preview.clear();preview.userData.layoutId=id;
  for(const roof of roofMeshes)roof.visible=!id;
  for(const {mesh,part} of previews.get(selected)||[]){
   mesh.geometry.clearGroups();mesh.material=part.material;
  }
  const movingGroup=owners.moving.get(selected);
  if(movingGroup)applyTransform(movingGroup,selected);
  selected=id;lastPose=null;
  for(const {mesh,part,start,count,total,inverse} of previews.get(id)||[]){
   const geo=mesh.geometry;
   mesh.material=[part.material];
   if(start)geo.addGroup(0,start,0);
   if(start+count<total)geo.addGroup(start+count,total-start-count,0);
   part.geometry.setDrawRange(start,count);
   part.matrix.copy(inverse);part.matrixWorldNeedsUpdate=true;
   preview.add(part);
  }
  movePreview(layout?.items[id]);
 }
 selectPreview(editId);
 function dispose(){
  bundleWalls?.dispose();
  const gs=new Set(),ms=new Set();
  for(const ranges of previews.values())for(const {part} of ranges)gs.add(part.geometry);
  root.traverse(m=>{
   if(m.isInstancedMesh)m.dispose();
   if(m.userData.kenney||m.userData.cityAsset)return;
   if(m.geometry)gs.add(m.geometry);
   if(m.material)for(const mat of [m.material].flat())ms.add(mat);
  });
  for(const g of gs)g.dispose();
  for(const m of ms)if(!m.map)m.dispose();
 }
 return {root,districts,canals:scenery?.canals,outlet:scenery?.outlet,selectPreview,movePreview,dispose,update(s,options){
  moving.visible=true;frontier.root.visible=true;supply.visible=!options.editor&&options.layer==='supply';portsScene.update(s);
  facilities.update(s);frontier.update(s,options);bundleWalls?.update(s,options);scenery?.update(s);tissueScene?.update(s);
  if(pilotSurface&&tissueSurfaceVersion!==(tissueScene?.collisionVersion??0)){tissueSurfaceVersion=tissueScene?.collisionVersion??0;const tissues=tissueScene?createPilotSurface(tissueScene.root,m=>m.name==='tissue-cottages'||m.name.startsWith('tissue-roofs-')):null;pilotWorld(layout,theme).setSurface(combinePilotSurfaces(pilotSurface,tissues));}
  for(const [id,d] of Object.entries(districts)){const state=s.districts[id];d.work.visible=!!state.building;d.tower.visible=state.tower>0;d.tower.scale.y=state.tower>1?1.25:1;const progress=state.building?.remaining==null?0:1-state.building.remaining/state.building.duration;d.work.userData.progress.scale.y=.3+progress*2;d.work.userData.progress.position.y=.4+d.work.userData.progress.scale.y*.11;d.level.children.forEach((m,i)=>m.visible=i<state.level-1);}
  ground.material.color.setHex(canal?CANAL_STYLE.water:s.host==='neutropenia'?0xd7c8a7:meadowColor);
 }};
}
