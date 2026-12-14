import {CITY_BOUNDS} from './city-world.mjs';
import * as T from './vendor/three/three.module.min.js';
import {occupiedTiles,tileAllowed} from './city-tile-layout.mjs';
import {markInstanceRange} from './city-three-instances.mjs';
export function createEditorOverlay(){
 const root=new T.Group(),positions=[];root.visible=false;
 for(let x=CITY_BOUNDS.left;x<=CITY_BOUNDS.right;x++)for(let z=CITY_BOUNDS.top;z<=CITY_BOUNDS.bottom;z++)if(tileAllowed(x,z,'kidney'))for(const [a,b] of [[[-.5,-.5],[.5,-.5]],[[-.5,-.5],[-.5,.5]]])positions.push(x+a[0],.09,z+a[1],x+b[0],.09,z+b[1]);
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));const grid=new T.LineSegments(geometry,new T.LineBasicMaterial({color:0x788e84,transparent:true,opacity:.3,depthWrite:false}));root.add(grid);
 const material=new T.MeshBasicMaterial({color:0x7bb994,transparent:true,opacity:.38,side:T.DoubleSide,depthWrite:false}),tiles=new T.InstancedMesh(new T.PlaneGeometry(.94,.94),material,140),dummy=new T.Object3D();tiles.frustumCulled=false;root.add(tiles);
 dummy.rotation.set(-Math.PI/2,0,0);
 let last=null,lastId=null,lastPose=null;
 function update(e){
  root.visible=!!e;
  if(!e){last=lastId=lastPose=null;return;}
  const p=e.preview||e.draft.items[e.selected];
  if(last===e.draft&&lastId===e.selected&&lastPose===p)return;
  last=e.draft;lastId=e.selected;lastPose=p;
  material.color.setHex(e.placements().check(e.selected,p).ok?0x7fb993:0xd98170);
  tiles.count=0;
  for(const c of occupiedTiles(e.selected,p)){
   dummy.position.set(c.col,.105,c.row);dummy.updateMatrix();
   tiles.setMatrixAt(tiles.count++,dummy.matrix);
  }
  markInstanceRange(tiles.instanceMatrix,0,tiles.count);
 }
 return {root,update,pick:(e,p)=>e.placements().pick(p)};
}
