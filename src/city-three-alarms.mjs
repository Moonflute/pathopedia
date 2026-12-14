import * as T from './vendor/three/three.module.min.js';
import {markInstanceRange} from './city-three-instances.mjs';
import {WALLS,wallOpen} from './city-frontier-data.mjs';
import {CITY_ENTRIES} from './city-world.mjs';
import {groundPoint} from './city-three-layout.mjs';
import {siteAt} from './city-tile-layout.mjs';

export function cityAlarmPoints(s){
 const groups=new Map();
 for(const e of [...s.enemies.filter(e=>!e.dead),...s.spawn,...(s.physiology?.virions||[]),...(s.immunity?.infected||[]).map(h=>({...h,front:h.site==='gut'?'gut':'airway',entered:true}))]){
  const key=e.front==='skin'?'skin:'+e.wall:e.front||'airway',inside=!!e.entered,site=e.site||(key==='gut'?'gut':'lung');
  let g=groups.get(key);if(!g){g={key,count:0,inside:0,striking:0,x:0,z:0,site,wall:e.wall,front:e.front||'airway'};groups.set(key,g);}
  g.count++;if(!inside&&e.invasion?.stage==='barrier')g.striking++;if(inside){const p=groundPoint(e);g.inside++;g.x+=p.x;g.z+=p.z;}
 }
 const out=[...groups.values()].map(g=>{const p=g.inside?{x:g.x/g.inside,z:g.z/g.inside}:g.front==='skin'?WALLS[g.wall]:CITY_ENTRIES[g.front]?.portal||siteAt(s.layout,g.site),name=g.front==='skin'?WALLS[g.wall].name:g.front==='gut'?'소화기':g.front==='blood'?'혈류':'호흡기';return {...g,point:p,text:name+' · '+(g.inside?'침입 ':g.front==='skin'&&wallOpen(s.frontier.walls[g.wall])?'장벽 붕괴 ':g.striking?'장벽 공격 ':'접근 ')+g.count,color:g.inside?0xf45f38:0xe6a947};});
 for(const [id,b] of Object.entries(s.biology?.sites||{})){const burden=Object.values(b.strains).reduce((a,b)=>a+b,0);if(burden<8||out.some(a=>a.site===id&&a.inside))continue;out.push({key:'site:'+id,count:Math.round(burden),point:siteAt(s.layout,id),text:siteAt(s.layout,id).label+' · 감염',color:0xe47742});}
 const blood=s.physiology?.blood,burden=Object.values(blood?.strains||{}).reduce((a,b)=>a+b,0);if(blood?.sepsis||burden>8)out.push({key:'blood-systemic',inside:blood.sepsis?100:1,count:Math.round(burden),point:siteAt(s.layout,'heart'),text:blood.sepsis?'전신 염증 · 관류 '+Math.round(blood.perfusion)+'%':'혈류 감염 · 전파 위험',color:0xef5658});
 return out.sort((a,b)=>(b.inside||0)-(a.inside||0)||b.count-a.count).slice(0,8);
}
export function createCityAlarms(map,{focus,signal}){
 const root=new T.Group(),dummy=new T.Object3D(),color=new T.Color(),compact=matchMedia('(max-width:760px), (max-width:1100px) and (max-height:620px)');
 const rings=new T.InstancedMesh(new T.TorusGeometry(1,.055,4,40),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.72,depthWrite:false}),24);
 const beacons=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:0xffffff}),16);root.add(rings,beacons);
 for(const m of [rings,beacons]){m.frustumCulled=false;m.instanceMatrix.setUsage(T.DynamicDrawUsage);}root.name='infection-location-alarms';
 const feed=document.createElement('nav');feed.className='cc-infection-feed';feed.setAttribute('aria-label','감염 현장 경보');map.append(feed);
 let active=[],last=-Infinity,animated=-Infinity,run=null;
 rings.count=beacons.count=0;feed.hidden=true;
 const buttons=Array.from({length:8},(_,i)=>{const b=document.createElement('button');b.type='button';b.className='cc-alarm-location';b.addEventListener('click',()=>{focus(active[i]?.point,true);expand(false);},{signal});feed.append(b);return b;});
 const more=document.createElement('button');more.type='button';more.className='cc-alarm-more';more.setAttribute('aria-expanded','false');feed.append(more);
 function expand(value){feed.dataset.expanded=String(value);more.setAttribute('aria-expanded',String(value));more.textContent=value?'접기':active.length+'곳';more.setAttribute('aria-label',value?'감염 경보 접기':'감염 경보 '+active.length+'곳 펼치기');}
 more.addEventListener('click',()=>expand(feed.dataset.expanded!=='true'),{signal});
 feed.addEventListener('keydown',e=>{if(e.key==='Escape'&&feed.dataset.expanded==='true'){e.stopPropagation();expand(false);more.focus();}},{signal});
 function put(m,index,p,y,sx,sy,sz,tint,flat=false){dummy.position.set(p.x,y,p.z);dummy.rotation.set(flat?Math.PI/2:0,0,0);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();m.setMatrixAt(index,dummy.matrix);if(tint!=null)m.setColorAt(index,color.setHex(tint));}
 function refresh(s){
  const previous=active;
  run=s;last=s.time;active=cityAlarmPoints(s);
  for(let i=0;i<buttons.length;i++){
   const a=active[i],button=buttons[i];
   if(button.hidden!==!a)button.hidden=!a;
   if(a&&previous[i]?.text!==a.text)button.textContent='⚠ '+a.text+' ↗';
   if(!a)continue;
   put(beacons,2*i,a.point,3.9,.18,1.3,.18,a.color);
   put(beacons,2*i+1,a.point,2.9,.24,.24,.24,a.color);
  }
  if(active.length!==previous.length)expand(active.length>1&&feed.dataset.expanded==='true');
  beacons.count=2*active.length;rings.count=3*active.length;
  markInstanceRange(beacons.instanceMatrix,0,beacons.count);
  markInstanceRange(beacons.instanceColor,0,beacons.count);
 }
 return {root,update(s,hidden=false){
  root.visible=!hidden;
  if(hidden){if(!feed.hidden)feed.hidden=true;run=null;return;}
  const changed=run!==s||s.time<last||s.time-last>.3;
  if(changed)refresh(s);
  if(feed.hidden!==!active.length)feed.hidden=!active.length;
  if(!active.length)return;
  const hideMore=active.length<(compact.matches?2:4);
  if(more.hidden!==hideMore)more.hidden=hideMore;
  if(!changed&&animated===s.time)return;
  animated=s.time;
  let n=0;
  for(const [i,a] of active.entries()){
   for(let j=0;j<3;j++){const q=(s.time*.38+i*.13+j/3)%1,r=1.5+q*(a.inside?6:4);put(rings,n++,a.point,.13+j*.018,r,r,r,changed?a.color:null,true);}
  }
  markInstanceRange(rings.instanceMatrix,0,n);
  if(changed)markInstanceRange(rings.instanceColor,0,n);
 },dispose(){feed.remove();}};
}
