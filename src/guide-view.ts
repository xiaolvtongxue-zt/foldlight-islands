import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface GuidePoint { x:number; y:number; z:number; }
export type GuideTargetKind='move'|'fold'|'interact'|'puzzle';
export interface GuideFrame { reduced:boolean; paused:boolean; folding:number; showGhost?:boolean; }

/** Presentation only. Coordinates use Tile.y, not the top of its paving. */
export function createGuideView(){
 const group=new THREE.Group();group.name='Journey guide';group.visible=false;group.userData.presentationOnly=true;
 const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.MeshBasicMaterial>();
 const geometry=<T extends THREE.BufferGeometry>(value:T)=>{geometries.add(value);return value;};
 const material=(color:string,opacity:number)=>{
  const value=new THREE.MeshBasicMaterial({color,opacity,transparent:true,depthWrite:false,side:THREE.FrontSide,toneMapped:false});
  materials.add(value);return value;
 };
 const coat=material('#70b9a7',.64),ivory=material('#fff2d8',.68),ink=material('#326f65',.74),brass=material('#dfba76',.76);
 const routeMaterial=material('#ffffff',.87),ringMaterial=material('#72bba5',.88),paperMaterial=material('#fff3d9',.5),symbolMaterial=material('#386e60',.96);
 const symbolIvory=material('#fff2d8',.9),symbolBrass=material('#dfba76',.9);
 routeMaterial.side=ringMaterial.side=paperMaterial.side=symbolMaterial.side=THREE.DoubleSide;
 const ghostMaterials=[coat,ivory,ink,brass],baseOpacities=ghostMaterials.map(m=>m.opacity);
 const cube=geometry(new THREE.BoxGeometry(1,1,1)),sphere=geometry(new THREE.SphereGeometry(1,12,8));
 const column=geometry(new THREE.CylinderGeometry(1,1,1,16));
 const matrix=new THREE.Matrix4(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3(),position=new THREE.Vector3();
 const staticParts=new Map<THREE.MeshBasicMaterial,THREE.BufferGeometry[]>();
 function part(base:THREE.BufferGeometry,mat:THREE.MeshBasicMaterial,p:number[],s:number[],r?:THREE.Euler){
  matrix.compose(position.fromArray(p),rotation.setFromEuler(r??new THREE.Euler()),scale.fromArray(s));
  const copy=base.clone().applyMatrix4(matrix);const list=staticParts.get(mat)??[];list.push(copy);staticParts.set(mat,list);
 }
 function mesh(parent:THREE.Object3D,base:THREE.BufferGeometry,mat:THREE.MeshBasicMaterial,p:number[]= [0,0,0],s:number[]=[1,1,1]){
  const value=new THREE.Mesh(base,mat);value.position.fromArray(p);value.scale.fromArray(s);value.renderOrder=210;value.raycast=()=>{};parent.add(value);return value;
 }
 function flush(parent:THREE.Object3D){
  for(const [mat,parts] of staticParts){const merged=mergeGeometries(parts,false);parts.forEach(p=>p.dispose());if(merged)mesh(parent,geometry(merged),mat);}
  staticParts.clear();
 }

 // A smaller companion to the real courier: brim, crown, scarf and pack retain
 // the same silhouette. Limbs pivot at the hips/shoulders, with the bag on the torso.
 const ghost=new THREE.Group();ghost.name='guide-ghost';ghost.visible=false;group.add(ghost);
 const body=new THREE.Group();body.name='guide-ghost-body';body.scale.setScalar(.91);ghost.add(body);
 const coatShape=geometry(new THREE.CylinderGeometry(.135,.235,.43,16));
 part(coatShape,coat,[0,.44,0],[1,1,1]);
 part(column,ivory,[0,.685,0],[.07,.07,.07]);
 part(sphere,ivory,[0,.79,.015],[.158,.175,.153]);
 part(column,ink,[0,.94,0],[.274,.045,.274]);
 part(geometry(new THREE.CylinderGeometry(.13,.177,.13,16)),coat,[0,1.02,0],[1,1,1]);
 part(column,brass,[0,.972,0],[.174,.028,.174]);
 part(cube,ink,[0,.48,-.205],[.22,.27,.14]);
 part(cube,coat,[0,.59,-.22],[.24,.075,.16]);
 part(cube,brass,[0,.52,-.28],[.045,.055,.014]);
 for(const x of [-.13,.13])part(cube,ivory,[x,.54,-.075],[.035,.29,.04],new THREE.Euler(.12,0,x));
 part(column,ivory,[0,.65,0],[.145,.06,.145]);
 part(cube,ivory,[.115,.55,.16],[.055,.2,.027],new THREE.Euler(0,0,-.12));
 part(sphere,ink,[-.057,.81,.151],[.018,.022,.012]);part(sphere,ink,[.057,.81,.151],[.018,.022,.012]);
 part(sphere,brass,[-.085,.49,.177],[.026,.026,.012]);
 flush(body);
 const legs:THREE.Group[]=[],arms:THREE.Group[]=[];
 for(const side of [-1,1]){
  const leg=new THREE.Group();leg.position.set(side*.105,.27,0);body.add(leg);legs.push(leg);
  mesh(leg,column,ivory,[0,-.09,0],[.052,.2,.052]);mesh(leg,cube,ink,[0,-.225,.035],[.12,.09,.19]);
  const arm=new THREE.Group();arm.position.set(side*.169,.607,0);body.add(arm);arms.push(arm);
  mesh(arm,column,coat,[side*.025,-.095,0],[.062,.22,.062]);mesh(arm,sphere,ivory,[side*.03,-.22,0],[.054,.06,.052]);
  arm.rotation.z=side*.12;
 }
 const footRing=mesh(ghost,geometry(new THREE.RingGeometry(.26,.285,32)),ringMaterial,[0,.016,0]);footRing.rotation.x=-Math.PI/2;

 const arrowShape=new THREE.Shape();
 arrowShape.moveTo(-.21,.043);arrowShape.lineTo(-.015,.043);arrowShape.lineTo(-.015,.137);arrowShape.lineTo(.22,0);
 arrowShape.lineTo(-.015,-.137);arrowShape.lineTo(-.015,-.043);arrowShape.lineTo(-.21,-.043);arrowShape.closePath();
 const arrowGeometry=geometry(new THREE.ShapeGeometry(arrowShape));
 let arrowCapacity=32;
 let arrows=new THREE.InstancedMesh(arrowGeometry,routeMaterial,arrowCapacity);configureArrows();
 function configureArrows(){arrows.name='guide-arrows';arrows.count=0;arrows.frustumCulled=false;arrows.renderOrder=205;arrows.raycast=()=>{};arrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(arrows);}
 interface Arrow {point:THREE.Vector3; direction:THREE.Vector3; segment:number;}
 let arrowData:Arrow[]=[];

 const targetGroup=new THREE.Group();targetGroup.name='guide-target';targetGroup.visible=false;group.add(targetGroup);
 const halo=mesh(targetGroup,geometry(new THREE.RingGeometry(.48,.535,48)),ringMaterial);halo.rotation.x=-Math.PI/2;
 const innerHalo=mesh(targetGroup,geometry(new THREE.RingGeometry(.4,.414,40)),paperMaterial);innerHalo.rotation.x=-Math.PI/2;
 const badge=new THREE.Group();badge.name='guide-target-symbol';badge.position.y=1.25;targetGroup.add(badge);
 mesh(badge,geometry(new THREE.CircleGeometry(.205,32)),paperMaterial,[0,0,-.012]);
 mesh(badge,geometry(new THREE.RingGeometry(.2,.221,32)),ringMaterial,[0,0,-.005]);
 const symbols=new Map<GuideTargetKind,THREE.Group>();
 for(const kind of ['move','fold','interact','puzzle'] as const){const symbol=new THREE.Group();symbol.name=`guide-symbol-${kind}`;badge.add(symbol);symbols.set(kind,symbol);}
 const moveGlyph=mesh(symbols.get('move')!,arrowGeometry,symbolMaterial,[0,0,.004],[.64,.64,.64]);moveGlyph.rotation.z=-Math.PI/2;
 const foldSymbol=symbols.get('fold')!;
 for(const side of [-1,1]){
  const panel=mesh(foldSymbol,cube,symbolMaterial,[side*.07,0,.015],[.114,.2,.018]);panel.rotation.y=side*.48;
  mesh(foldSymbol,cube,symbolIvory,[side*.07,.02,.047],[.054,.012,.007]);
 }
 mesh(foldSymbol,cube,symbolBrass,[0,0,.032],[.014,.22,.018]);
 const interactSymbol=symbols.get('interact')!;
 mesh(interactSymbol,cube,symbolMaterial,[-.07,0,.01],[.035,.23,.018]);
 for(const y of [-.1,0,.1])mesh(interactSymbol,cube,symbolMaterial,[.015,y,.01],[.14,.03,.018]);
 const puzzleSymbol=symbols.get('puzzle')!;
 for(const x of [-1,1])for(const y of [-1,1]){
  const piece=mesh(puzzleSymbol,cube,symbolMaterial,[x*.064,y*.064,.012],[.096,.096,.02]);
  if(x===1&&y===1){piece.rotation.z=.2;piece.position.add(new THREE.Vector3(.013,.013,0));}
 }

 let route:THREE.Vector3[]=[],routeKey='',target:THREE.Vector3|null=null,targetKind:GuideTargetKind='move';
 let elapsed=0,requestedVisible=false,disposed=false,walkDuration=0;
 let segmentDurations:number[]=[],lastFrame:GuideFrame={reduced:false,paused:false,folding:0};
 const ground=.15,startWait=.48,endWait=1.6,fadeDuration=.32,resetWait=.42;
 const realGhostPosition=new THREE.Vector3(),tangent=new THREE.Vector3(),across=new THREE.Vector3(),normal=new THREE.Vector3();
 const orientation3d=new THREE.Quaternion(),orientation2d=new THREE.Quaternion(),basis=new THREE.Matrix4(),zAxis=new THREE.Vector3(0,0,1);
 const teal=new THREE.Color('#72bba5'),warm=new THREE.Color('#ecd5a3');
 const finite=(p:GuidePoint)=>[p.x,p.y,p.z].every(Number.isFinite);
 const flatAmount=()=>THREE.MathUtils.clamp((lastFrame.folding-.9)*10,0,1);
 const projection=(p:THREE.Vector3,flat:number)=>{p.z=THREE.MathUtils.lerp(p.z,18.035,flat);return p;};
 function syncVisibility(){group.visible=requestedVisible&&(route.length>1||target!==null)&&!disposed;}
 function resetLimbs(){for(const limb of [...legs,...arms])limb.rotation.x=0;body.position.y=0;body.rotation.z=0;}
 function pose(){
  const flat=flatAmount();
  // A stale 3D route with a depth-only edge cannot become a new 2D path.
  // Hide it instead of skipping that edge or connecting its remaining endpoints.
  const staleDepthRoute=flat>.99&&route.some((p,i)=>i>0&&Math.hypot(p.x-route[i-1].x,p.y-route[i-1].y)<.05);
  const canShowRoute=route.length>1&&!staleDepthRoute;
  ghost.visible=canShowRoute&&lastFrame.showGhost!==false;arrows.visible=canShowRoute;
  for(const mat of materials)mat.depthTest=flat<.5;
  let activeSegment=-1,walking=false,weight=1,heading=0;
  resetLimbs();
  if(canShowRoute){
   if(lastFrame.reduced){realGhostPosition.copy(route.at(-1)!);activeSegment=route.length-2;}
   else{
    const cycle=startWait+walkDuration+endWait+fadeDuration+resetWait;
    const time=elapsed%cycle;
    if(time<startWait){realGhostPosition.copy(route[0]);weight=Math.min(1,time/fadeDuration);activeSegment=0;}
    else if(time<startWait+walkDuration){
     let walkTime=time-startWait;activeSegment=0;
     while(activeSegment<segmentDurations.length-1&&walkTime>segmentDurations[activeSegment]){walkTime-=segmentDurations[activeSegment];activeSegment++;}
     const t=THREE.MathUtils.clamp(walkTime/segmentDurations[activeSegment],0,1);
     realGhostPosition.lerpVectors(route[activeSegment],route[activeSegment+1],t);walking=true;
     const stride=Math.sin(t*Math.PI*2),step=Math.sin(t*Math.PI);
     legs[0].rotation.x=stride*.32;legs[1].rotation.x=-stride*.32;
     arms[0].rotation.x=-stride*.2;arms[1].rotation.x=stride*.2;
     body.position.y=Math.abs(stride)*.012;body.rotation.z=stride*.018;
     realGhostPosition.y+=step*.022;
    }else{
     realGhostPosition.copy(route.at(-1)!);activeSegment=route.length-2;
     weight=1-THREE.MathUtils.clamp((time-startWait-walkDuration-endWait)/fadeDuration,0,1);
    }
   }
   tangent.subVectors(route[activeSegment+1],route[activeSegment]);
   heading=Math.atan2(tangent.x,tangent.z*(1-flat));
   ghost.position.copy(realGhostPosition);ghost.position.y+=ground;projection(ghost.position,flat);
   body.rotation.y=heading;
   // A parked courier has grounded feet; no ambient bobbing or spinning.
   if(!walking)resetLimbs();
   ghostMaterials.forEach((mat,i)=>mat.opacity=baseOpacities[i]*weight);
   footRing.visible=weight>.15;footRing.rotation.x=THREE.MathUtils.lerp(-Math.PI/2,0,flat);footRing.position.y=THREE.MathUtils.lerp(.016,.26,flat);
  }
  for(let i=0;i<arrowData.length;i++){
   const data=arrowData[i];tangent.copy(data.direction).normalize();
   across.set(tangent.z,0,-tangent.x);if(across.lengthSq()<.00001)across.set(0,0,-1);across.normalize();
   normal.crossVectors(tangent,across).normalize();basis.makeBasis(tangent,across,normal);orientation3d.setFromRotationMatrix(basis);
   orientation2d.setFromAxisAngle(zAxis,Math.atan2(data.direction.y,data.direction.x));
   rotation.slerpQuaternions(orientation3d,orientation2d,flat);position.copy(data.point);position.y+=ground+.022;projection(position,flat);
   const depthOnly=Math.hypot(data.direction.x,data.direction.y)<.05;
   scale.setScalar(depthOnly?1-flat:1);matrix.compose(position,rotation,scale);arrows.setMatrixAt(i,matrix);
   arrows.setColorAt(i,data.segment===activeSegment?warm:teal);
  }
  if(arrowData.length){arrows.instanceMatrix.needsUpdate=true;if(arrows.instanceColor)arrows.instanceColor.needsUpdate=true;}
  targetGroup.visible=target!==null;
  if(target){
   targetGroup.position.copy(target);targetGroup.position.y+=ground+.018;projection(targetGroup.position,flat);
   halo.rotation.x=innerHalo.rotation.x=THREE.MathUtils.lerp(-Math.PI/2,0,flat);
   halo.position.y=innerHalo.position.y=flat*.48;
   badge.rotation.set(THREE.MathUtils.lerp(-.44,0,flat),THREE.MathUtils.lerp(.48,0,flat),0);
   for(const [kind,symbol] of symbols)symbol.visible=kind===targetKind;
   ringMaterial.color.set(targetKind==='move'?'#72bba5':targetKind==='fold'?'#d6ad67':'#9dbda5');
  }
 }

 function setRoute(points:GuidePoint[],key:string){
  if(disposed)return;
  // Reject the entire invalid input: filtering it could invent a shortcut.
  const next:THREE.Vector3[]=[];
  if(points.every(finite))for(const p of points){const v=new THREE.Vector3(p.x,p.y,p.z);if(!next.length||!v.equals(next.at(-1)!))next.push(v);}
  if(key===routeKey&&next.length===route.length&&next.every((p,i)=>p.equals(route[i])))return;
  routeKey=key;route=next;elapsed=0;walkDuration=0;segmentDurations=[];arrowData=[];
  for(let i=0;i<route.length-1;i++){
   const direction=new THREE.Vector3().subVectors(route[i+1],route[i]);
   const duration=THREE.MathUtils.clamp(direction.length()*.45,.56,.94);segmentDurations.push(duration);walkDuration+=duration;
   // Two discreet, fixed arrows per authored edge, never a fabricated shortcut.
   for(const t of [.34,.72])arrowData.push({point:new THREE.Vector3().lerpVectors(route[i],route[i+1],t),direction,segment:i});
  }
  if(arrowData.length>arrowCapacity){
   group.remove(arrows);arrows.dispose();arrowCapacity=2**Math.ceil(Math.log2(arrowData.length));
   arrows=new THREE.InstancedMesh(arrowGeometry,routeMaterial,arrowCapacity);configureArrows();
  }
  arrows.count=arrowData.length;pose();syncVisibility();
 }
 function setTarget(point:GuidePoint|null,kind:GuideTargetKind){
  if(disposed)return;target=point&&finite(point)?new THREE.Vector3(point.x,point.y,point.z):null;targetKind=kind;pose();syncVisibility();
 }
 function setVisible(visible:boolean){if(disposed)return;requestedVisible=visible;syncVisibility();}
 function replay(){if(disposed)return;elapsed=0;pose();}
 function update(dt:number,options:GuideFrame){
  if(disposed)return;
  // Visibility is a user preference; it can change while playback stays paused.
  if(options.paused){lastFrame.showGhost=options.showGhost;ghost.visible=arrows.visible&&route.length>1&&options.showGhost!==false;return;}
  lastFrame={reduced:options.reduced,paused:false,folding:Number.isFinite(options.folding)?THREE.MathUtils.clamp(options.folding,0,1):0,showGhost:options.showGhost};
  const staleDepthRoute=flatAmount()>.99&&route.some((p,i)=>i>0&&Math.hypot(p.x-route[i-1].x,p.y-route[i-1].y)<.05);
  if(group.visible&&!options.reduced&&!staleDepthRoute&&Number.isFinite(dt))elapsed+=THREE.MathUtils.clamp(dt,0,.1);
  pose();
 }
 function dispose(){
  if(disposed)return;disposed=true;group.visible=false;group.removeFromParent();arrows.dispose();
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());group.clear();route=[];arrowData=[];
 }
 return {group,setRoute,setTarget,setVisible,replay,update,dispose};
}
