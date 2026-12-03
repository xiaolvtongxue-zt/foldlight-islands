import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGuideView, type GuideFrame, type GuidePoint } from '../src/guide-view';
import { levels } from '../src/levels';

type View=ReturnType<typeof createGuideView>;
const normal:GuideFrame={reduced:false,paused:false,folding:0};
const straight=():GuidePoint[]=>[{x:0,y:0,z:0},{x:1.5,y:0,z:0},{x:3,y:0,z:0}];
function object(view:View,name:string){const found=view.group.getObjectByName(name);assert.ok(found,`Missing presentation object ${name}`);return found;}
function arrows(view:View){const found=object(view,'guide-arrows');assert.ok(found instanceof THREE.InstancedMesh);return found;}
function setup(view:View,points=straight(),key='walk'){
 view.setRoute(points,key);view.setTarget(points.at(-1)!,'move');view.setVisible(true);return object(view,'guide-ghost');
}
function advance(view:View,seconds:number,options:GuideFrame=normal){for(let i=0;i<Math.round(seconds/.02);i++)view.update(.02,options);}
function resources(view:View){
 const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
 view.group.traverse(o=>{if(o instanceof THREE.Mesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}});
 return {geometries,materials};
}
function visualSnapshot(view:View){
 const transforms:unknown[]=[];
 view.group.traverse(o=>transforms.push([o.uuid,o.position.toArray(),o.quaternion.toArray(),o.scale.toArray(),o.visible]));
 const materialState=[...resources(view).materials].map(m=>[m.uuid,m.opacity,m.depthTest]);
 return {transforms,materialState,instances:Array.from(arrows(view).instanceMatrix.array)};
}

test('guide is opt-in and owns copies of route and target coordinates',t=>{
 const view=createGuideView();t.after(()=>view.dispose());assert.equal(view.group.visible,false);
 const points=straight(),original=structuredClone(points),target={...points.at(-1)!};
 view.setRoute(points,'copies');view.setTarget(target,'move');assert.equal(view.group.visible,false);
 assert.deepEqual(points,original);view.setVisible(true);
 points[2].x=99;target.x=100;view.update(0,{...normal,reduced:true});
 assert.equal(object(view,'guide-ghost').position.x,original[2].x);
 assert.equal(object(view,'guide-target').position.x,original[2].x);
});

test('courier follows every supplied corner and keeps grounded feet on flat paving',t=>{
 const view=createGuideView();t.after(()=>view.dispose());
 const points=[{x:0,y:0,z:0},{x:1.5,y:0,z:0},{x:1.5,y:0,z:1.5}];
 const ghost=setup(view,points);let reachedFirstLeg=false,reachedSecondLeg=false;
 for(let i=0;i<220;i++){
  view.update(.02,normal);view.group.updateMatrixWorld(true);
  const {x,z}=ghost.position;
  assert.ok(x>=-1e-9&&x<=1.5+1e-9&&z>=-1e-9&&z<=1.5+1e-9);
  assert.ok(Math.abs(z)<1e-8||Math.abs(x-1.5)<1e-8,'No diagonal shortcut across the corner');
  reachedFirstLeg ||=x>.1&&x<1.4;reachedSecondLeg ||=z>.1&&z<1.4;
  assert.ok(new THREE.Box3().setFromObject(ghost).min.y>=.12-.005,'Feet must not sink below the paving top');
 }
 assert.ok(reachedFirstLeg&&reachedSecondLeg);
 assert.deepEqual(points,[{x:0,y:0,z:0},{x:1.5,y:0,z:0},{x:1.5,y:0,z:1.5}]);
});

test('repeated route refreshes preserve playback while a new key or replay restarts it',t=>{
 const view=createGuideView();t.after(()=>view.dispose());const ghost=setup(view);
 advance(view,.8);assert.ok(ghost.position.x>0&&ghost.position.x<1.5);
 const running=visualSnapshot(view);view.setRoute(straight(),'walk');assert.deepEqual(visualSnapshot(view),running);
 view.setRoute(straight(),'new-step');assert.equal(ghost.position.x,0);
 advance(view,.8);assert.ok(ghost.position.x>0);view.replay();assert.equal(ghost.position.x,0);
});

test('paused playback freezes pose, transparency and route presentation',t=>{
 const view=createGuideView();t.after(()=>view.dispose());setup(view);advance(view,.8);
 const before=visualSnapshot(view);
 advance(view,2,{...normal,paused:true,folding:1,reduced:true});
 assert.deepEqual(visualSnapshot(view),before);
 view.update(.02,normal);assert.notDeepEqual(visualSnapshot(view),before);
});

test('hiding the guide parks playback and showing it resumes without a restart or jump',t=>{
 const view=createGuideView();t.after(()=>view.dispose());const ghost=setup(view);advance(view,.8);
 const before=ghost.position.clone();view.setVisible(false);advance(view,3);
 assert.equal(view.group.visible,false);assert.ok(ghost.position.equals(before));
 view.setVisible(true);view.setRoute(straight(),'walk');assert.ok(ghost.position.equals(before));
 view.update(.02,normal);assert.ok(ghost.position.x>before.x&&ghost.position.x-before.x<.2);
});

test('reduced motion provides a still destination courier and retains route information',t=>{
 const view=createGuideView();t.after(()=>view.dispose());const points=straight(),ghost=setup(view,points);
 view.update(0,{...normal,reduced:true});assert.equal(ghost.position.x,points.at(-1)!.x);
 assert.equal(ghost.visible,true);assert.equal(arrows(view).visible,true);assert.ok(arrows(view).count>0);
 const still=visualSnapshot(view);advance(view,5,{...normal,reduced:true});assert.deepEqual(visualSnapshot(view),still);
 view.replay();assert.deepEqual(visualSnapshot(view),still);
});

test('showGhost only changes courier visibility, including while paused or reduced',t=>{
 const view=createGuideView();t.after(()=>view.dispose());const ghost=setup(view);advance(view,.8);
 for(const reduced of [false,true]){
  view.update(0,{...normal,reduced,showGhost:false});assert.equal(ghost.visible,false);
  assert.equal(arrows(view).visible,true);assert.equal(object(view,'guide-target').visible,true);
  const position=ghost.position.clone();
  view.update(.1,{...normal,reduced,paused:true});assert.equal(ghost.visible,true);assert.ok(ghost.position.equals(position));
  view.update(.1,{...normal,reduced,paused:true,showGhost:false});assert.equal(ghost.visible,false);assert.ok(ghost.position.equals(position));
 }
 view.update(0,normal);assert.equal(ghost.visible,true,'Omitting showGhost restores its default true');
});

test('action-only steps clear old movement while retaining the correct destination symbol',t=>{
 const view=createGuideView();t.after(()=>view.dispose());const ghost=setup(view);advance(view,.8);
 for(const kind of ['fold','interact','puzzle'] as const){
  view.setRoute([],kind);view.setTarget({x:4,y:1,z:-3},kind);
  assert.equal(ghost.visible,false);assert.equal(arrows(view).count,0);assert.equal(object(view,'guide-target').visible,true);
  for(const symbol of ['move','fold','interact','puzzle'])assert.equal(object(view,`guide-symbol-${symbol}`).visible,symbol===kind);
 }
 view.setTarget(null,'move');assert.equal(view.group.visible,false);
});

test('fold instructions retain their paper marks and hinge after the courier fades out',t=>{
 const view=createGuideView();t.after(()=>view.dispose());setup(view);
 const fold=object(view,'guide-symbol-fold'),body=object(view,'guide-ghost-body');
 const opacity=(root:THREE.Object3D)=>{
  const result:number[]=[];root.traverse(o=>{if(o instanceof THREE.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])result.push(m.opacity);});return result;
 };
 const stable=opacity(fold);assert.ok(stable.every(value=>value>.5));
 let appeared=false,reachedFadeOut=false;
 for(let i=0;i<500;i++){
  view.update(.02,normal);const values=opacity(body);
  appeared ||=values.every(value=>value>.4);
  if(appeared&&values.every(value=>value<.01)){reachedFadeOut=true;break;}
 }
 assert.ok(reachedFadeOut,'Exercise the real fade-out, not just a freshly created invisible ghost');
 view.setRoute([],'now-fold');view.setTarget({x:3,y:0,z:0},'fold');
 assert.equal(object(view,'guide-ghost').visible,false);assert.equal(fold.visible,true);
 assert.deepEqual(opacity(fold),stable,'Action symbols must not inherit courier playback opacity');
 advance(view,2);assert.deepEqual(opacity(fold),stable);
});

test('a real folded bridge projects beside the player and restores true depth on unfolding',t=>{
 const view=createGuideView();t.after(()=>view.dispose());
 const [a,b]=levels[0].foldEdges[0],from=levels[0].nodes.find(n=>n.id===a)!,to=levels[0].nodes.find(n=>n.id===b)!;
 assert.ok(Math.abs(from.z-to.z)>1.5,'Use a bridge whose depth really is folded');
 const points=[{x:from.x,y:from.y,z:from.z},{x:to.x,y:to.y,z:to.z}],original=structuredClone(points);
 const ghost=setup(view,points);view.update(0,{...normal,reduced:true,folding:1});
 const camera=new THREE.OrthographicCamera(-10,10,8,-8,.1,140);camera.position.set(0,2,48);camera.lookAt(0,2,0);camera.updateMatrixWorld(true);
 const actualPlayer=new THREE.Vector3(to.x,to.y+.13,18).project(camera),demo=ghost.position.clone().project(camera);
 assert.ok(Math.abs(actualPlayer.x-demo.x)<1e-8&&Math.abs(actualPlayer.y-demo.y)<.01,'Both couriers share the same flat screen coordinates');
 assert.ok(Math.abs(ghost.position.z-18)<.1);assert.equal(ghost.visible,true);
 const instances=arrows(view),matrix=new THREE.Matrix4(),position=new THREE.Vector3();
 for(let i=0;i<instances.count;i++){instances.getMatrixAt(i,matrix);position.setFromMatrixPosition(matrix);assert.ok(Math.abs(position.z-18)<.1);assert.ok(matrix.elements.every(Number.isFinite));}
 const projected=ghost.position.clone();advance(view,2,{...normal,reduced:true,folding:1});assert.ok(ghost.position.equals(projected),'Projection does not accumulate each frame');
 view.update(0,{...normal,reduced:true});assert.equal(ghost.position.z,to.z);assert.deepEqual(points,original);
});

test('a stale depth-only 3D route is hidden in 2D instead of inventing a projected shortcut',t=>{
 const view=createGuideView();t.after(()=>view.dispose());
 const ghost=setup(view,[{x:0,y:0,z:0},{x:0,y:0,z:1.5},{x:1.5,y:0,z:1.5}]);
 view.update(0,{...normal,reduced:true,folding:1});assert.equal(ghost.visible,false);assert.equal(arrows(view).visible,false);
 view.update(0,{...normal,reduced:true});assert.equal(ghost.visible,true);assert.equal(arrows(view).visible,true);assert.equal(ghost.position.z,1.5);
});

test('invalid coordinates clear the entire route rather than connecting across missing information',t=>{
 const view=createGuideView();t.after(()=>view.dispose());setup(view);
 for(const invalid of [NaN,Infinity,-Infinity]){
  view.setRoute([{x:0,y:0,z:0},{x:invalid,y:0,z:0},{x:3,y:0,z:0}],'invalid');view.update(.02,normal);
  assert.equal(object(view,'guide-ghost').visible,false);assert.equal(arrows(view).count,0);
  assert.equal(object(view,'guide-target').visible,true,'An independently supplied valid target remains usable');
 }
 view.setTarget({x:0,y:NaN,z:0},'fold');assert.equal(view.group.visible,false);
});

test('route changes reuse resources, pool growth releases its old instance buffer and disposal is isolated',()=>{
 const view=createGuideView(),scene=new THREE.Scene(),sentinelGeometry=new THREE.BoxGeometry(),sentinelMaterial=new THREE.MeshBasicMaterial();
 const sentinel=new THREE.Mesh(sentinelGeometry,sentinelMaterial);scene.add(sentinel,view.group);setup(view);
 const owned=resources(view);let sentinelDisposals=0;sentinelGeometry.addEventListener('dispose',()=>sentinelDisposals++);sentinelMaterial.addEventListener('dispose',()=>sentinelDisposals++);
 for(let i=0;i<100;i++)view.setRoute(Array.from({length:8},(_,j)=>({x:i+j*1.5,y:j%2*.5,z:0})),String(i));
 assert.deepEqual(resources(view),owned);
 const previous=arrows(view);let instanceDisposals=0;previous.addEventListener('dispose',()=>instanceDisposals++);
 view.setRoute(Array.from({length:24},(_,j)=>({x:j*1.5,y:0,z:0})),'larger-route');
 assert.equal(instanceDisposals,1);assert.notEqual(arrows(view),previous);assert.deepEqual(resources(view),owned);
 const counts=new Map<THREE.BufferGeometry|THREE.Material,number>();
 for(const resource of [...owned.geometries,...owned.materials]){counts.set(resource,0);resource.addEventListener('dispose',()=>counts.set(resource,counts.get(resource)!+1));}
 view.dispose();view.dispose();assert.ok([...counts.values()].every(count=>count===1));
 assert.equal(view.group.parent,null);assert.equal(view.group.children.length,0);assert.equal(sentinel.parent,scene);assert.equal(sentinelDisposals,0);
 sentinelGeometry.dispose();sentinelMaterial.dispose();
});
