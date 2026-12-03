import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { levels } from './levels';
import { initialState, neighbors, route, enter, toggle, interact, canFinish, isEdgeOpen, isTileVisible, taskComplete, getObjective, getHint, type GameState } from './logic';
import { createWorld } from './world';
import { createQuestProp, createPuzzleProp, createClueProp } from './quest-art';
import { applyPuzzleMove, resetPuzzle, puzzleState, measureBalance } from './puzzles';
import { puzzleMarkup, escapeHTML } from './puzzle-view';
import { createJourneyStore, ACTIVE_JOURNEY_KEY } from './storage';
import type { Tile, Puzzle } from './types';
import './style.css';
import { createGuidanceRuntime, readGuidePreferences, type GuidePreferences } from './guide-runtime';

const $ = <T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const canvas=$<HTMLCanvasElement>('scene');
let renderer:THREE.WebGLRenderer;
try { renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'}); }
catch { $('loading').innerHTML='<div class="error-text">此设备未能启动 WebGL 3D。请开启浏览器硬件加速，或换用支持 WebGL 2 的现代浏览器后重试。</div>';throw new Error('WebGL unavailable'); }
renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.25;
const scene=new THREE.Scene();scene.background=new THREE.Color('#dce9e3');scene.fog=new THREE.Fog('#dce9e3',38,85);
const camera=new THREE.OrthographicCamera(-15,15,9,-9,.1,140);
scene.add(new THREE.HemisphereLight('#fff4df','#72988c',2.4));
const sun=new THREE.DirectionalLight('#fff1d4',3.4);sun.position.set(-10,18,9);sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-17,right:17,top:15,bottom:-15,near:1,far:50});sun.shadow.normalBias=.035;sun.shadow.bias=-.00015;scene.add(sun);
const bounce=new THREE.DirectionalLight('#b1dfdf',.7);bounce.position.set(10,8,-8);scene.add(bounce);
let reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,quality=true,sound=false;
let audio:AudioContext|undefined;
function note(frequency=440){if(!sound)return;try{audio??=new AudioContext();void audio.resume();const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.value=frequency;o.connect(g);g.connect(audio.destination);g.gain.setValueAtTime(.0001,audio.currentTime);g.gain.exponentialRampToValueAtTime(.065,audio.currentTime+.025);g.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+.6);o.start();o.stop(audio.currentTime+.65);}catch{/* Audio is optional. */}}
interface Resume {level:number; state:GameState; visited:string[]; elapsed:number; postWinExploring?:boolean;}
interface Save {version:4; unlocked:number; current:number; memories:number[]; sideQuests:boolean[]; resume?:Resume; guide?:GuidePreferences;}
const freshSave=():Save=>({version:4,unlocked:0,current:0,memories:levels.map(()=>0),sideQuests:levels.map(()=>false)});
let save=freshSave(),journeyStale=false;
let journeyStore:ReturnType<typeof createJourneyStore>|undefined;
try {
 journeyStore=createJourneyStore(localStorage);
 const raw=JSON.parse(journeyStore.read()||'null');
 if(raw&&[1,2,3,4].includes(raw.version)&&Number.isInteger(raw.unlocked)){
  save={version:4,unlocked:Math.max(0,Math.min(levels.length,raw.unlocked)),current:Math.max(0,Math.min(levels.length-1,Number.isInteger(raw.current)?raw.current:0)),memories:levels.map((l,i)=>Math.max(0,Math.min(l.nodes.filter(t=>t.kind==='memory').length,Number(raw.memories?.[i])||0))),sideQuests:levels.map((_,i)=>raw.version===4&&raw.sideQuests?.[i]===true)};
  save.guide=readGuidePreferences(raw.guide);
  const r=raw.resume;
  if(raw.version===4&&r&&Number.isInteger(r.level)&&levels[r.level]&&r.level<=save.unlocked&&levels[r.level].nodes.some(n=>n.id===r.state?.node)&&['2d','3d'].includes(r.state.mode)&&['flags','collected','memories'].every(k=>Array.isArray(r.state[k])&&r.state[k].every((x:unknown)=>typeof x==='string'))&&['moves','folds','interactions','runeProgress'].every(k=>Number.isFinite(r.state[k])&&r.state[k]>=0)&&!r.state.won){
   const validNodes=new Set(levels[r.level].nodes.map(t=>t.id));
   const restored={...initialState(levels[r.level]),...r.state};
   restored.puzzles=Object.fromEntries((levels[r.level].puzzles??[]).map(p=>[p.id,puzzleState(p,restored)]));
   restored.clues=Array.isArray(r.state.clues)?r.state.clues.filter((id:unknown)=>typeof id==='string'&&levels[r.level].nodes.some(t=>t.clue?.id===id)):[];
   if(isTileVisible(levels[r.level],restored,restored.node))save.resume={level:r.level,state:restored,visited:Array.isArray(r.visited)?r.visited.filter((id:string)=>validNodes.has(id)&&isTileVisible(levels[r.level],restored,id)):[],elapsed:Number(r.elapsed)||0,postWinExploring:r.postWinExploring===true&&r.level<save.unlocked};
  }
 }
}catch{/* Private or invalid storage starts a new journey. */}
let guidePreferences=readGuidePreferences(save.guide);
let guidance:ReturnType<typeof createGuidanceRuntime>|undefined;
function persist(){
 if(journeyStale)return false;
 try{if(!journeyStore)throw new Error('Storage unavailable');if(!journeyStore.write(JSON.stringify(save))){invalidateJourney();return false;}$('save-note').textContent='旅途自动保存';}
 catch{$('save-note').textContent='当前浏览器无法保存进度';}
 return true;
}
function checkpoint(){if(!started||state.won||journeyStale)return !journeyStale;save.current=levelIndex;save.resume={level:levelIndex,state:structuredClone(state),visited:[...visited],elapsed,postWinExploring};return persist();}
function ensureCurrentJourney(){
 if(journeyStale)return false;
 try{if(journeyStore&&!journeyStore.isCurrent()){invalidateJourney();return false;}}catch{$('save-note').textContent='当前浏览器无法保存进度';}
 return true;
}
function invalidateJourney(message='这个页面已停止保存进度。刷新后会读取新的旅程，旧进度不会覆盖它。'){
 if(journeyStale)return;
 journeyStale=true;queue=[];travel=null;pendingWin=false;
 modal(`<div class="eyebrow">本机进度已更新</div><h2 id="modal-title">需要重新读取旅程</h2><p>${message}</p><button class="primary" id="refresh-journey">刷新并读取新旅程 <span>→</span></button>`);
 const close=$<HTMLButtonElement>('close-modal');close.disabled=true;close.classList.add('hidden');
 $('save-note').textContent='旧页面已停止保存';$('refresh-journey').onclick=()=>location.reload();$('refresh-journey').focus();
}
let levelIndex=0,level=levels[0],state=initialState(level),started=false,paused=false,graphicsLost=false,pendingWin=false,postWinExploring=false;
let world:ReturnType<typeof createWorld>,board=new THREE.Group();
const hitTiles:THREE.Mesh[]=[],tileMeshes=new Map<string,THREE.Mesh>(),items=new Map<string,THREE.Group>();
let folding=0,foldTarget=0,queue:string[]=[],travel:{from:THREE.Vector3;to:THREE.Vector3;id:string;t:number}|null=null;
let overview=false,visited=new Set<string>(),bounds={x:0,z:0,w:24,d:20},cameraFocus=new THREE.Vector3();
const gateProps=new Map<string,THREE.Group>();
const discoveryGroups=new Map<string,THREE.Group>();
function boardGroup(flag?:string){if(!flag)return board;let group=discoveryGroups.get(flag);if(!group){group=new THREE.Group();group.name=`Discovered: ${flag}`;discoveryGroups.set(flag,group);board.add(group);}return group;}
const visibleNodes=()=>level.nodes.filter(t=>isTileVisible(level,state,t.id));
const visibleTasks=()=>level.tasks.filter(t=>!t.hiddenUntil||state.flags.includes(t.hiddenUntil));
const knownMarker=(t:Tile)=>!t.unlisted||visited.has(t.id);
function canUseInteraction(t:Tile){const mode=t.interaction?.allowedMode??'3d';return mode==='either'||mode===state.mode;}
function updateBounds(){const ext=new THREE.Box3();for(const i of level.islands){if(i.hiddenUntil&&!state.flags.includes(i.hiddenUntil))continue;ext.expandByPoint(new THREE.Vector3(i.x-i.w/2,0,i.z-i.d/2-2));ext.expandByPoint(new THREE.Vector3(i.x+i.w/2,6,i.z+i.d/2));}const size=ext.getSize(new THREE.Vector3()),center=ext.getCenter(new THREE.Vector3());bounds={x:center.x,z:center.z,w:size.x+3,d:size.z+3};}
function announceDiscovery(previous:GameState){const found=level.islands.filter(i=>i.hiddenUntil&&!previous.flags.includes(i.hiddenUntil)&&state.flags.includes(i.hiddenUntil));if(found.length){note(1046);toast(`发现图外区域：${found.map(i=>i.name).join('、')}。海图已补上新路，那里的人与故事正等着你。`,8500);}}
let orbitAngle=0,zoom=1,elapsed=0,clockTime=0,toastUntil=0,lastTime=performance.now(),hintIndex=0,hoverId='';
const reusableGeo=new THREE.BoxGeometry(1,1,1);
const materials={stone:new THREE.MeshStandardMaterial({color:'#f4e7cd',roughness:.83}),edge:new THREE.MeshStandardMaterial({color:'#c1b18d',roughness:.9}),gold:new THREE.MeshStandardMaterial({color:'#c29349',metalness:.5,roughness:.32}),teal:new THREE.MeshStandardMaterial({color:'#38685c',roughness:.6}),dark:new THREE.MeshStandardMaterial({color:'#435b50',roughness:.9})};
function box(parent:THREE.Object3D,scale:number[],pos:number[],mat:THREE.Material){const m=new THREE.Mesh(reusableGeo,mat);m.scale.set(...scale as [number,number,number]);m.position.set(...pos as [number,number,number]);m.castShadow=m.receiveShadow=true;parent.add(m);return m;}
function mesh(parent:THREE.Object3D,geo:THREE.BufferGeometry,mat:THREE.Material,pos:number[]){const m=new THREE.Mesh(geo,mat);m.position.set(...pos as [number,number,number]);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
const tileGeo=new RoundedBoxGeometry(1.3,.24,1.3,2,.055);
const character=new THREE.Group(),body=new THREE.Group();character.add(body);scene.add(character);
const coat=new THREE.MeshStandardMaterial({color:'#c76943',roughness:.85}),cream=new THREE.MeshStandardMaterial({color:'#fff0d0',roughness:.9}),leather=new THREE.MeshStandardMaterial({color:'#5e5a40',roughness:1});
const bootL=box(body,[.13,.2,.22],[-.12,.12,0],leather),bootR=box(body,[.13,.2,.22],[.12,.12,0],leather);
mesh(body,new THREE.CylinderGeometry(.15,.27,.43,12),coat,[0,.4,0]);
mesh(body,new THREE.SphereGeometry(.18,16,12),cream,[0,.76,0]);
mesh(body,new THREE.CylinderGeometry(.3,.3,.055,24),materials.teal,[0,.91,0]);
mesh(body,new THREE.CylinderGeometry(.12,.18,.18,16),materials.teal,[0,1.01,0]);
box(body,[.23,.25,.15],[0,.48,-.23],leather);box(body,[.16,.075,.165],[0,.59,-.23],materials.gold);
box(body,[.16,.08,.03],[0,.66,.16],cream);
const eyes=new THREE.MeshStandardMaterial({color:'#344637'});mesh(body,new THREE.SphereGeometry(.022,8,6),eyes,[-.065,.78,.159]);mesh(body,new THREE.SphereGeometry(.022,8,6),eyes,[.065,.78,.159]);
const shadow=mesh(character,new THREE.CircleGeometry(.3,24),new THREE.MeshBasicMaterial({color:'#315b4c',transparent:true,opacity:.16,depthWrite:false}),[0,.012,0]);shadow.rotation.x=-Math.PI/2;shadow.castShadow=false;
const cursor=mesh(scene,new THREE.RingGeometry(.5,.56,32),new THREE.MeshBasicMaterial({color:'#4e9984',transparent:true,opacity:.65,side:THREE.DoubleSide,depthWrite:false}),[0,0,0]);cursor.rotation.x=-Math.PI/2;cursor.visible=false;cursor.castShadow=false;
const foldedLines=new THREE.Group();scene.add(foldedLines);
let foldBridgeMaterial=new THREE.MeshBasicMaterial({color:'#e6ba68',transparent:true,opacity:.6,depthWrite:false});
function makeItem(t:Tile){const g=new THREE.Group();g.position.set(t.x,t.y+.65,t.z);boardGroup(t.hiddenUntil).add(g);items.set(t.id,g);
 if(t.puzzle||t.clue){const p=level.puzzles?.find(p=>p.id===t.puzzle);g.add(p?createPuzzleProp(p.kind):createClueProp());g.position.set(t.x+(p?.75:.45),t.y+.13,t.z-(p?.75:.45));if(p){box(g,[.94,.14,.75],[0,-.07,0],materials.edge);const ring=mesh(g,new THREE.TorusGeometry(.38,.025,6,24),new THREE.MeshBasicMaterial({color:'#c4a06b'}),[0,.02,0]);ring.rotation.x=-Math.PI/2;ring.name='puzzle-status';}return;}
 if(['npc','parcel','shell','valve','rune','beacon'].includes(t.kind||'')){g.add(createQuestProp(t.kind!));g.position.y=t.y+.13;if(t.interaction)g.position.x+=.38;}
 if(t.kind==='key'){mesh(g,new THREE.OctahedronGeometry(.22),new THREE.MeshStandardMaterial({color:'#e6b154',metalness:.4,roughness:.2,emissive:'#9f5d15',emissiveIntensity:.3}),[0,0,0]);const ring=mesh(g,new THREE.TorusGeometry(.33,.022,6,32),materials.gold,[0,0,0]);ring.rotation.x=Math.PI/2;}
 if(t.kind==='memory'){const star=new THREE.Shape();for(let i=0;i<10;i++){const a=i*Math.PI/5+Math.PI/2,r=i%2?.09:.23;if(i===0)star.moveTo(Math.cos(a)*r,Math.sin(a)*r);else star.lineTo(Math.cos(a)*r,Math.sin(a)*r);}star.closePath();mesh(g,new THREE.ExtrudeGeometry(star,{depth:.06,bevelEnabled:true,bevelSize:.02,bevelThickness:.02,bevelSegments:1,steps:1}),materials.gold,[0,0,0]);}
 if(t.kind==='switch'){g.position.y=t.y+.25;for(const x of [-.3,.3])box(g,[.07,.72,.07],[x,.36,0],materials.teal);box(g,[.72,.08,.1],[0,.74,0],materials.teal);mesh(g,new THREE.CylinderGeometry(.12,.19,.2,12),materials.gold,[0,.48,0]);mesh(g,new THREE.SphereGeometry(.04,8,6),materials.gold,[0,.32,0]);}
 if(t.kind==='goal'){g.position.y=t.y+.13;const ring=mesh(g,new THREE.TorusGeometry(.44,.045,8,48),materials.gold,[0,.03,0]);ring.rotation.x=Math.PI/2;for(let i=0;i<4;i++){const a=i*Math.PI/2;mesh(g,new THREE.ConeGeometry(.055,.16,6),materials.gold,[Math.cos(a)*.52,.08,Math.sin(a)*.52]);}}
}
function disposeBoard(){const geometries=new Set<THREE.BufferGeometry>(),mats=new Set<THREE.Material>();board.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose();if(o instanceof THREE.Mesh){if(o.geometry!==reusableGeo&&o.geometry!==tileGeo)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])if(!Object.values(materials).includes(m as THREE.MeshStandardMaterial))mats.add(m);}});geometries.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());scene.remove(board);}
function loadLevel(index:number,restore=false){guidance?.restart();levelIndex=index;level=levels[index];state=initialState(level);queue=[];travel=null;pendingWin=false;folding=foldTarget=0;elapsed=0;hintIndex=0;hoverId='';cursor.visible=false;zoom=1;orbitAngle=0;overview=false;visited=new Set([level.start]);gateProps.clear();
 puzzleUndo.clear();
 if(world){scene.remove(world.group);world.dispose();}disposeBoard();board=new THREE.Group();scene.add(board);hitTiles.length=0;tileMeshes.clear();items.clear();discoveryGroups.clear();updateBounds();
 sun.position.set(bounds.x-12,26,bounds.z+12);sun.target.position.set(bounds.x,0,bounds.z);scene.add(sun.target);Object.assign(sun.shadow.camera,{left:-Math.max(18,bounds.w/2),right:Math.max(18,bounds.w/2),top:22,bottom:-22,far:75});sun.shadow.camera.updateProjectionMatrix();
 world=createWorld(level);scene.add(world.group);
 const paving:{p:number[];s:number[];flag?:string}[]=[],supports:{p:number[];s:number[];flag?:string}[]=[];
 for(const t of level.nodes){const mat=materials.stone.clone();const tile=mesh(boardGroup(t.hiddenUntil),tileGeo,mat,[t.x,t.y,t.z]);tile.userData.node=t.id;hitTiles.push(tile);tileMeshes.set(t.id,tile);
  const island=level.islands.find(i=>Math.abs(i.x-t.x)<i.w/2+.2&&Math.abs(i.z-t.z)<i.d/2+.2);const bottom=island?.y??-.2;
  if(t.y-bottom>.2)supports.push({s:[.95,t.y-bottom,.95],p:[t.x,(t.y+bottom)/2-.07,t.z],flag:t.hiddenUntil});
  if(level.foldEdges.some(e=>e.includes(t.id))) {for(const z of [-.54,.54])box(boardGroup(t.hiddenUntil),[1.1,.018,.035],[t.x,t.y+.125,t.z+z],materials.gold);}
  if(t.kind&&t.kind!=='start'||t.puzzle||t.clue)makeItem(t);
 }
 for(const [a,b] of level.edges){const p=level.nodes.find(n=>n.id===a)!,q=level.nodes.find(n=>n.id===b)!;const dx=q.x-p.x,dz=q.z-p.z,dy=q.y-p.y;const steps=Math.abs(dy)>.1?5:1;
  for(let i=0;i<steps;i++){const k=(i+.5)/steps;paving.push({s:[Math.abs(dx)>.1?1.5/steps:1.05,.13,Math.abs(dz)>.1?1.5/steps:1.05],p:[p.x+dx*k,p.y+dy*k-.08,p.z+dz*k],flag:p.hiddenUntil??q.hiddenUntil});}
 }
 for(const [parts,material] of [[paving,materials.stone],[supports,materials.edge]] as const)for(const flag of new Set(parts.map(p=>p.flag))){const set=parts.filter(p=>p.flag===flag);if(!set.length)continue;const batch=new THREE.InstancedMesh(reusableGeo,material,set.length),transform=new THREE.Object3D();set.forEach((part,i)=>{transform.position.fromArray(part.p);transform.scale.fromArray(part.s);transform.updateMatrix();batch.setMatrixAt(i,transform.matrix);});batch.castShadow=batch.receiveShadow=true;boardGroup(flag).add(batch);}
 // Adjacent paving bays without an authored connection have visible railings.
 const railParts:{p:THREE.Vector3;s:THREE.Vector3;flag?:string}[]=[];
 for(let i=0;i<level.nodes.length;i++)for(let j=i+1;j<level.nodes.length;j++){
  const a=level.nodes[i],b=level.nodes[j];if(Math.abs(Math.abs(a.x-b.x)+Math.abs(a.z-b.z)-1.5)>.01||Math.abs(a.y-b.y)>.5||level.edges.some(e=>e.includes(a.id)&&e.includes(b.id)))continue;
  const x=(a.x+b.x)/2,z=(a.z+b.z)/2,y=Math.max(a.y,b.y)+.12,alongX=Math.abs(a.x-b.x)>.1;
  for(const offset of [-.42,.42])railParts.push({p:new THREE.Vector3(x+(alongX?0:offset),y+.24,z+(alongX?offset:0)),s:new THREE.Vector3(.045,.48,.045),flag:a.hiddenUntil??b.hiddenUntil});
  railParts.push({p:new THREE.Vector3(x,y+.42,z),s:new THREE.Vector3(alongX?.045:.9,.04,alongX?.9:.045),flag:a.hiddenUntil??b.hiddenUntil});
 }
 for(const flag of new Set(railParts.map(p=>p.flag))){const set=railParts.filter(p=>p.flag===flag),rails=new THREE.InstancedMesh(reusableGeo,materials.teal,set.length),transform=new THREE.Object3D();set.forEach((part,i)=>{transform.position.copy(part.p);transform.scale.copy(part.s);transform.updateMatrix();rails.setMatrixAt(i,transform.matrix);});rails.castShadow=true;rails.receiveShadow=true;boardGroup(flag).add(rails);}
 for(const gate of level.gates||[]){const a=level.nodes.find(n=>n.id===gate.edge[0])!,b=level.nodes.find(n=>n.id===gate.edge[1])!;const g=new THREE.Group();const projected=Math.abs(a.z-b.z)>1.6;g.position.set(projected?a.x+Math.sign(b.x-a.x)*.5:(a.x+b.x)/2,Math.max(a.y,b.y)+.12,projected?a.z:(a.z+b.z)/2);if(Math.abs(a.x-b.x)>.1)g.rotation.y=Math.PI/2;for(const x of [-.42,.42])box(g,[.065,.6,.065],[x,.3,0],materials.teal);box(g,[.9,.14,.08],[0,.46,0],materials.gold);boardGroup(a.hiddenUntil??b.hiddenUntil).add(g);gateProps.set(gate.edge.join(':'),g);}
 foldedLines.clear();for(const [a,b] of level.foldEdges){const p=level.nodes.find(n=>n.id===a)!,q=level.nodes.find(n=>n.id===b)!;box(foldedLines,[Math.abs(p.x-q.x)+1.22,.055,.1],[(p.x+q.x)/2,p.y+.12,18],foldBridgeMaterial);}
 postWinExploring=false;
 if(restore&&save.resume?.level===index){state=structuredClone(save.resume.state);visited=new Set(save.resume.visited);visited.add(state.node);elapsed=save.resume.elapsed;folding=foldTarget=state.mode==='2d'?1:0;postWinExploring=save.resume.postWinExploring===true;pendingWin=canFinish(level,state)&&!postWinExploring;world.setLit(postWinExploring);}
 const p=level.nodes.find(n=>n.id===state.node)!;cameraFocus.set(p.x,p.y,p.z);character.position.set(p.x,p.y+.13,p.z);body.rotation.y=0;
 if(started&&!checkpoint())return;updateUI();updateCamera();
}
function toast(message:string,duration=4200){$('toast').textContent=message;$('toast').classList.add('visible');toastUntil=performance.now()+duration;}
function updateUI(){
 updateBounds();for(const [flag,group] of discoveryGroups)group.visible=state.flags.includes(flag);
 world.setMechanisms(state.flags);$('difficulty').textContent=level.difficulty;
 $('chapter-number').textContent=level.subtitle;$('chapter-title').textContent=level.title;$('chapter-count').textContent=`${String(levelIndex+1).padStart(2,'0')} / ${String(levels.length).padStart(2,'0')}`;
 $('objective').textContent=state.won?'灯塔已点亮。可留下继续探索。':postWinExploring?'灯塔已亮。继续寻找未读故事与隐秘支路，补全后可回灯塔更新收藏。':getObjective(level,state);
 ($('fold') as HTMLButtonElement).disabled=state.won;
 $('key-status').textContent=state.key?'◆ 灯芯已寻回':'◇ 灯芯未寻回';$('key-status').classList.toggle('collected',state.key);
 $('memory-status').textContent=`✧ ${state.memories.length} / ${visibleNodes().filter(n=>n.kind==='memory').length}`;
 $('exploration').textContent=`探索 ${visited.size} / ${visibleNodes().length} · 委托 ${visibleTasks().filter(t=>taskComplete(t,state)).length} / ${visibleTasks().length}`;
 $('fold-title').textContent=state.mode==='3d'?'折成 2D':'展开 3D';$('fold').setAttribute('aria-label',state.mode==='3d'?'切换到二维':'切换到三维');$('cube-icon').textContent=state.mode==='3d'?'◇':'▱';
 $('mode-label').textContent='点击展开探索地图';$('mode-tip').textContent=state.mode==='3d'?'E 互动 · J 任务 · V 全图':'深度已折叠 · 金色连接可通行';
 const adjacent=neighbors(level,state);
 for(const [id,m] of tileMeshes){m.visible=isTileVisible(level,state,id);(m.material as THREE.MeshStandardMaterial).color.set(id===state.node?'#d3ac63':adjacent.includes(id)?'#fbf0d7':visited.has(id)?'#e0dbbe':'#f0e5d1');}
 for(const [id,g] of items){const t=level.nodes.find(n=>n.id===id)!;g.visible=!(t.kind==='key'&&state.key||t.kind==='memory'&&state.memories.includes(id)||t.collect&&state.collected.includes(t.collect));const p=level.puzzles?.find(p=>p.id===t.puzzle);const done=p?state.flags.includes(p.reward):t.clue?state.clues?.includes(t.clue.id):t.interaction?.grants?.length&&t.interaction.grants.every(f=>state.flags.includes(f));g.scale.setScalar(done?.85:1);g.userData.solved=!!done;
  if(p){const v=puzzleState(p,state),ring=g.getObjectByName('puzzle-status') as THREE.Mesh; (ring.material as THREE.MeshBasicMaterial).color.set(done?'#55987d':'#c4a06b');v.slice(0,4).forEach((n,i)=>{const lever=g.getObjectByName(`switch-${i}`),dial=g.getObjectByName(`dial-${i}`),gear=g.getObjectByName(`gear-${i}`),pipe=g.getObjectByName(i?`pipe-knob-${i}`:'pipe-knob');if(lever)lever.rotation.x=n?-.4:.4;if(dial)dial.rotation.z=-n/(p.symbols?.length??4)*Math.PI*2;if(gear)gear.rotation.z=-n/p.size*Math.PI*2;if(pipe)pipe.rotation.z=-n*Math.PI/2;});const mirror=g.getObjectByName('mirror-head');if(mirror)mirror.rotation.y=v[0]===1?Math.PI/4:v[0]===2?-Math.PI/4:0;const arm=g.getObjectByName('balance-arm');if(arm){const b=measureBalance(p,v);arm.rotation.z=THREE.MathUtils.clamp((b.left-b.right)*.025,-.25,.25);for(const name of ['balance-pan-left','balance-pan-right']){const pan=g.getObjectByName(name);if(pan)pan.rotation.z=-arm.rotation.z;}}}
 }
 for(const gate of level.gates||[]){const g=gateProps.get(gate.edge.join(':'));if(g)g.visible=!isEdgeOpen(level,state,...gate.edge);}
 foldedLines.children.forEach((o,i)=>o.visible=state.mode==='2d'&&isEdgeOpen(level,state,...level.foldEdges[i]));
 const t=level.nodes.find(n=>n.id===state.node)!;
 const actionTitle=t.puzzle?level.puzzles?.find(p=>p.id===t.puzzle)?.title:t.clue?`阅读：${t.clue.title}`:t.interaction?.title;
 $('interact').classList.toggle('hidden',!actionTitle||state.won);$('interact').textContent=actionTitle?(canUseInteraction(t)?`E · ${actionTitle}`:t.interaction?.allowedMode==='2d'?'先折成 2D，观察投影':'先展开 3D，再互动'):'';
 $('view-toggle').textContent=overview?'◎ 跟随信使':'▧ 查看全图';
 const xy=(id:string)=>{const t=level.nodes.find(n=>n.id===id)!;return [12+(t.x-bounds.x+bounds.w/2)/bounds.w*156,10+(t.z-bounds.z+bounds.d/2)/bounds.d*90];};
 let svg='';for(const [a,b] of level.edges){if(!isTileVisible(level,state,a)||!isTileVisible(level,state,b))continue;const [x,y]=xy(a),[u,v]=xy(b);svg+=`<path d="M${x} ${y}L${u} ${v}" stroke="${isEdgeOpen(level,state,a,b)?'#a4b3a2':'#bc7955'}" stroke-width="1.4"/>`;}
 for(const [a,b] of level.foldEdges){if(!isTileVisible(level,state,a)||!isTileVisible(level,state,b))continue;const [x,y]=xy(a),[u,v]=xy(b);svg+=`<path d="M${x} ${y}L${u} ${v}" stroke="#c3a168" stroke-width="1" stroke-dasharray="2 3"/>`;}
 for(const t of visibleNodes()){const [x,y]=xy(t.id),known=knownMarker(t);svg+=`<circle data-node="${t.id}" cx="${x}" cy="${y}" r="${t.id===state.node?4.3:known&&(t.puzzle||t.clue||t.interaction)?3:2.4}" fill="${t.id===state.node?'#c67b43':known&&t.puzzle?'#a28b5d':known&&t.clue?'#628ca1':known&&t.interaction?'#569383':visited.has(t.id)?'#8ca392':'#d1d8c9'}" stroke="#fcf9f0" stroke-width=".7"/>`;}
 $('mini-map').innerHTML=svg;$('mini-map').setAttribute('aria-label','展开探索地图');guidance?.refresh();
}
function updateCamera(){
 const a=innerWidth/innerHeight,smooth=folding*folding*(3-2*folding),wide=overview||!started;
 const base=(wide?Math.max(20,bounds.d*.8+8,(bounds.w+8)/a):Math.max(12,(innerWidth<600?13:20)/a))/zoom;
 camera.left=-base*a/2;camera.right=base*a/2;camera.top=base/2;camera.bottom=-base/2;camera.updateProjectionMatrix();
 const focus=wide?new THREE.Vector3(bounds.x,1,bounds.z):cameraFocus;
 const shift=!started&&a>1?-bounds.w*.22:0,az=Math.atan2(13,23)+orbitAngle;
 camera.position.set(focus.x+Math.sin(az)*32*(1-smooth)+shift,focus.y+20*(1-smooth)+1.8*smooth,focus.z+Math.cos(az)*32*(1-smooth)+48*smooth);
 camera.lookAt(focus.x+shift,focus.y+.6+1.2*smooth,focus.z);camera.updateMatrixWorld(true);
}
function toggleView(){overview=!overview;updateCamera();updateUI();canvas.focus();}
function performInteraction(){
 if(!ensureCurrentJourney())return;
 if(!started||paused||graphicsLost||travel||pendingWin||state.won||Math.abs(folding-foldTarget)>.01)return;
 guidance?.attempt();
 const tile=level.nodes.find(n=>n.id===state.node)!;
 if(tile.puzzle&&state.mode==='3d'){const p=level.puzzles?.find(p=>p.id===tile.puzzle);if(p){openPuzzle(p);return;}}
 const previous=state,result=interact(level,state);state=result.state;toast(result.message,7000);if(result.changed){note(660);if(!checkpoint())return;}updateUI();announceDiscovery(previous);if(state.won)complete();
 if(tile.clue&&state.mode==='3d'){modal(`<div class="eyebrow">线索已抄入手册</div><h2 id="modal-title">${escapeHTML(tile.clue.title)}</h2><p class="clue-reading">${escapeHTML(tile.clue.text)}</p><p>你可以在任务手册和相关机关面板里重新查看这条记录。</p><button class="primary" id="clue-close">收好笔记 <span>→</span></button>`);$('clue-close').onclick=closeModal;guidance?.clueOpened();}
}
const puzzleHints=new Map<string,number>(),puzzleUndo=new Map<string,number[][]>();
function openPuzzle(p:Puzzle,focusIndex?:string){
 if(!ensureCurrentJourney())return;
 const key=`${level.id}:${p.id}`,history=puzzleUndo.get(key)??[];
 modal(puzzleMarkup(p,level,state,puzzleHints.get(key)??0,history.length>0),true);
 document.querySelectorAll<HTMLButtonElement>('[data-puzzle-move]').forEach(button=>button.onclick=()=>{
  const next=applyPuzzleMove(level,state,p.id,Number(button.dataset.puzzleMove));
  if(next===state)return;
  const previous=state;history.push(puzzleState(p,state));puzzleUndo.set(key,history);state=next;if(!checkpoint())return;updateUI();announceDiscovery(previous);note(state.flags.includes(p.reward)?880:390);openPuzzle(p,button.dataset.puzzleMove);
 });
 $('puzzle-reset').onclick=()=>{const next=resetPuzzle(level,state,p.id);if(next!==state){history.push(puzzleState(p,state));puzzleUndo.set(key,history);state=next;if(!checkpoint())return;updateUI();}openPuzzle(p);};
 $('puzzle-undo').onclick=()=>{const previous=history.pop();if(previous&&!state.flags.includes(p.reward)){state={...state,puzzles:{...state.puzzles,[p.id]:previous},interactions:state.interactions+1};if(!checkpoint())return;updateUI();}openPuzzle(p);};
 $('puzzle-hint').onclick=()=>{puzzleHints.set(key,Math.min(p.hints.length,(puzzleHints.get(key)??0)+1));openPuzzle(p);$('puzzle-hint').focus();};
 $('puzzle-close').onclick=closeModal;
 if(focusIndex)document.querySelector<HTMLButtonElement>(`[data-puzzle-move="${focusIndex}"]`)?.focus();
 guidance?.decoratePuzzle(p);
}
function journal(){
 if(!ensureCurrentJourney())return;
 const taskRows=visibleTasks().map(t=>`<div class="quest-row ${taskComplete(t,state)?'done':''}"><b>${taskComplete(t,state)?'✓':'○'}</b><div><small>${t.required?'主线委托':'可选支线'}</small><p>${t.label}</p></div></div>`).join('');
 const bag=level.nodes.filter(t=>t.collect&&state.flags.includes(t.collect)).map(t=>t.label||t.interaction?.title||({parcel:'邮包 / 材料',shell:'海岸收藏'}[t.kind as string]||'旅途物品'));
 const clues=level.nodes.filter(t=>t.clue&&state.clues?.includes(t.clue.id));
 const discoveries=level.islands.filter(i=>i.hiddenUntil&&state.flags.includes(i.hiddenUntil));
 modal(`<div class="eyebrow">${level.title} · ${level.difficulty}</div><h2 id="modal-title">信使的任务手册</h2>${taskRows}<p>探索 ${visited.size} / ${visibleNodes().length} 处地点 · 航记 ${state.memories.length} / ${visibleNodes().filter(n=>n.kind==='memory').length}</p><p>随身物品：${state.key?'灯芯 · ':''}${bag.length?bag.join(' · '):'暂无交付物品'}</p><div class="journal-section"><h3>推理笔记 <span>${clues.length} / ${visibleNodes().filter(t=>t.clue).length}</span></h3>${clues.length?clues.map(t=>`<p><b>${escapeHTML(t.clue!.title)}</b><br/>${escapeHTML(t.clue!.text)}</p>`).join(''):'<p>寻找蓝灰色书页标记，在记录前按 E 阅读。</p>'}</div><div class="journal-section"><h3>机关记录</h3>${(level.puzzles??[]).filter(p=>visibleNodes().some(t=>t.puzzle===p.id&&knownMarker(t))).map(p=>`<p>${state.flags.includes(p.reward)?'✓':'○'} ${escapeHTML(p.title)} · ${state.flags.includes(p.reward)?'已解开':'等待解答'}</p>`).join('')}</div>${state.memories.length?'<div class="eyebrow">已收集的航记</div>'+level.nodes.filter(n=>state.memories.includes(n.id)).map(n=>`<p>✧ ${n.lore||'海风记得每一个出发的人。'}</p>`).join(''):''}<button class="secondary" id="journal-hint">查看本章提示</button><button class="primary" id="journal-close">继续探索 <span>→</span></button>`);$('journal-close').onclick=closeModal;$('journal-hint').onclick=hint;
 if(discoveries.length)$('journal-close').insertAdjacentHTML('beforebegin',`<div class="discovery-notes"><strong>你发现的图外区域</strong>${discoveries.map(i=>`<p>◇ ${escapeHTML(i.name??'隐秘海岸')}</p>`).join('')}<p>新路已加入探索海图，区域里的委托和机关也记录在本页。</p></div>`);
}
function resize(){renderer.setSize(innerWidth,innerHeight,false);updateCamera();}window.addEventListener('resize',resize);
function moveTo(id:string){if(!started||paused||graphicsLost||pendingWin||travel||Math.abs(folding-foldTarget)>.01||state.won)return;const path=route(level,state,id);if(path?.length){queue=path;step();}else if(path===null)toast(state.mode==='3d'?'当前无法直达。观察金色断桥，或检查任务手册中的机关条件。':'平面里无法走向深处。展开 3D，寻找另一条路。');}
function step(){const id=queue.shift();if(!id)return;if(!neighbors(level,state).includes(id)){queue=[];return;}const t=level.nodes.find(n=>n.id===id)!;travel={from:character.position.clone(),to:new THREE.Vector3(t.x,t.y+.13,t.z),id,t:0};body.rotation.y=Math.atan2(t.x-character.position.x,t.z-character.position.z);}
function arrive(id:string){
 const previous=state;state=enter(level,state,id);visited.add(id);
 if(!previous.key&&state.key){note(880);toast('找到灯芯了。完成主线委托后，送回灯塔。');}
 if(previous.memories.length<state.memories.length){note(1174);toast(`发现航记 ${state.memories.length}：${level.nodes.find(n=>n.id===id)?.lore||'海风记得每一个出发的人。'}`,7500);}
 if(previous.collected.length<state.collected.length){note(784);toast('已收进背包。任务手册中记录了需要它的人。');}
 const t=level.nodes.find(n=>n.id===id)!;
 const title=t.clue?.title??level.puzzles?.find(p=>p.id===t.puzzle)?.title??t.interaction?.title;
 if(title&&!queue.length)toast(`${title} · ${canUseInteraction(t)?'按 E 或点击互动按钮':t.interaction?.allowedMode==='2d'?'折成 2D 观察':'展开 3D 后可互动'}`,3500);
 if(id===level.goal&&!state.won)toast(getObjective(level,state));
 if(!checkpoint())return;updateUI();if(state.won)complete();else step();
}
function fold(){if(!started||paused||graphicsLost||pendingWin||travel||state.won||Math.abs(folding-foldTarget)>.01)return;guidance?.attempt();queue=[];state=toggle(state);foldTarget=state.mode==='2d'?1:0;if(reduced){folding=foldTarget;updateCamera();}note(state.mode==='2d'?392:523);updateUI();cursor.visible=false;
 if(canFinish(level,state)){pendingWin=true;}checkpoint();
 if(state.folds===1)toast('远处的断桥在平面里相连了。点击石板，向前走。',4000);
}
function direction(dir:string){if(!started||paused||graphicsLost||pendingWin||travel||state.won||Math.abs(folding-foldTarget)>.01)return;guidance?.attempt();const p=level.nodes.find(n=>n.id===state.node)!;const axis=dir==='left'||dir==='right'?'x':'z',sign=dir==='left'||dir==='up'?-1:1;
 if(state.mode==='2d'&&axis==='z'){toast('这条路通向空间深处。先展开 3D。',2200);return;}
 const options=neighbors(level,state).map(id=>level.nodes.find(t=>t.id===id)!).filter(t=>(t[axis]-p[axis])*sign>.1).sort((a,b)=>Math.abs(a[axis]-p[axis])-Math.abs(b[axis]-p[axis]));if(options[0])moveTo(options[0].id);else toast('前方没有可走的路。观察断桥，或切换视角。',2200);
}
function reset(){if(!ensureCurrentJourney())return;modal('<div class="eyebrow">重新出发</div><h2 id="modal-title">重走这一章？</h2><p>本章的位置、机关和收集进度将重新开始。已解锁的章节和通关收藏记录仍会保留。</p><button class="secondary" id="reset-cancel">保留进度，继续探索</button><button class="primary" id="reset-confirm">重走本章 <span>↺</span></button>');$('reset-cancel').onclick=closeModal;$('reset-confirm').onclick=()=>{closeModal();loadLevel(levelIndex);toast('回到了这一章的起点。');};}
function start(index=0,restore=false){if(!ensureCurrentJourney())return;started=true;paused=false;$('intro').classList.add('hidden');$('hud').classList.remove('hidden');closeModal();loadLevel(index,restore);if(journeyStale)return;canvas.focus();toast(level.description,6500);}
let focusBefore:HTMLElement|null=null;
function modal(html:string,wide=false){focusBefore=document.activeElement as HTMLElement;paused=true;queue=[];guidance?.suspend();$('modal-content').innerHTML=html;$('modal').classList.remove('hidden');document.querySelector('.modal-card')!.classList.toggle('wide',wide);$('close-modal').focus();}
function closeModal(){if(journeyStale)return;paused=false;$('modal').classList.add('hidden');if(started)canvas.focus();else focusBefore?.focus();lastTime=performance.now();}
function complete(){
 postWinExploring=false;
 queue=[];world.setLit(true);save.unlocked=Math.max(save.unlocked,levelIndex+1);save.memories[levelIndex]=Math.max(save.memories[levelIndex],state.memories.length);save.sideQuests[levelIndex] ||=level.tasks.filter(t=>!t.required).every(t=>taskComplete(t,state));save.current=Math.min(levels.length-1,levelIndex+1);delete save.resume;if(!persist())return;note(1046);
 const final=levelIndex===levels.length-1;
 modal(`<div class="win-symbol">☼</div><div class="eyebrow">${final?'八座灯塔，连成一条归途':'一盏灯，照亮一段归途'}</div><h2 id="modal-title">${final?'谢谢你，灯塔信使。':level.title+' · 已点亮'}</h2><p>${final?'你送达了远方的信，唤醒水闸、星图与灯塔。群岛上的人，会记得你的到来。':'主线已完成。可以留在本章，继续寻找隐藏支路、居民委托与航记。'}</p><div class="win-stats"><span><strong>${state.moves}</strong>行走步数</span><span><strong>${state.interactions}</strong>互动次数</span><span><strong>${state.memories.length} / ${visibleNodes().filter(n=>n.kind==='memory').length}</strong>海岛航记</span></div><button class="primary" id="next">${final?'回看群岛':'前往下一章'} <span>→</span></button><button class="text-button" id="replay">重游与补全收藏 <span>↺</span></button>`);
 $('replay').insertAdjacentHTML('beforebegin','<button class="secondary" id="explore-after-win">留在本章，继续探索支线</button>');
 $('explore-after-win').onclick=()=>{state={...state,won:false};postWinExploring=true;closeModal();checkpoint();updateUI();toast('灯塔已亮，仍可带着现有进度探索支路。补全后回灯塔更新收藏记录。');};
 $('next').onclick=()=>{if(!final)start(levelIndex+1);else chapters();};$('replay').onclick=()=>start(levelIndex);
}
function guideSettings(){if(!ensureCurrentJourney()||!guidance)return;modal(guidance.settingsMarkup());guidance.bindSettings(()=>{closeModal();guidance?.refresh(true);});}
function settings(){if(!ensureCurrentJourney())return;modal(`<div class="eyebrow">留一点时间，听一听海</div><h2 id="modal-title">旅途手册</h2><div class="settings-row"><span>交互音效</span><button id="opt-sound">${sound?'已开启':'已关闭'}</button></div><div class="settings-row"><span>画面质量</span><button id="opt-quality">${quality?'精细':'轻盈'}</button></div><div class="settings-row"><span>减少动态效果</span><button id="opt-motion">${reduced?'已开启':'已关闭'}</button></div><div class="help-grid"><span>点击石板<br/>在当前维度自动寻路</span><span>空格 / 下方按钮<br/>折叠或展开世界</span><span>WASD / 方向键<br/>左右与前后单步行走</span><span>E 互动 · J 任务手册<br/>V 全图 · M 地图 · H 提示</span></div><p>3D 可以走向纵深；2D 会连起金色断桥。收集灯芯，并在 3D 抵达灯塔圆环。走到居民或机关旁，按 E 互动。主线委托决定灯塔能否点亮；支线与航记是可选探索奖励。青绿栏杆是固定边界，金色栏杆需要完成机关条件。</p><button class="primary" id="resume">${started?'继续旅程':'返回群岛'} <span>→</span></button>`);
 $('resume').insertAdjacentHTML('beforebegin','<section class="save-management"><h3>本机旅程</h3><p>进度保存在当前浏览器，不随魔搭账号同步。清空后会从第一章重新开始，不影响其他访客。</p><button class="secondary danger-button" id="clear-progress">清空本机全部进度</button></section>');
 $('clear-progress').onclick=confirmClearProgress;
 $('resume').insertAdjacentHTML('beforebegin','<button class="secondary" id="manual-guide">旅途引导 · 箭头与动作示范</button>');$('manual-guide').onclick=guideSettings;
 $('opt-sound').onclick=()=>{toggleSound();$('opt-sound').textContent=sound?'已开启':'已关闭';};$('opt-quality').onclick=()=>{quality=!quality;renderer.setPixelRatio(quality?Math.min(devicePixelRatio,1.7):1);renderer.shadowMap.enabled=quality;scene.traverse(o=>{if(o instanceof THREE.Mesh){for(const m of Array.isArray(o.material)?o.material:[o.material])m.needsUpdate=true;}});resize();$('opt-quality').textContent=quality?'精细':'轻盈';};$('opt-motion').onclick=()=>{reduced=!reduced;$('opt-motion').textContent=reduced?'已开启':'已关闭';};$('resume').onclick=closeModal;
}
function confirmClearProgress(){
 if(!ensureCurrentJourney())return;
 modal('<div class="eyebrow">重新开始一段旅程</div><h2 id="modal-title">清空本机全部进度？</h2><p>这会删除当前浏览器中本游戏的全部章节解锁、通关记录、收藏、隐藏区域、机关状态、引导偏好和旧版存档，且无法撤销。</p><p>其他已打开的新版游戏页面会停止保存并提示刷新。其他访客的进度不受影响。</p><button class="secondary" id="clear-progress-cancel">保留进度，返回手册</button><button class="primary danger-button" id="clear-progress-confirm">确认清空，从第一章开始</button>');
 $('clear-progress-cancel').onclick=settings;$('clear-progress-confirm').onclick=clearAllProgress;$('clear-progress-cancel').focus();
}
function clearAllProgress(){
 if(!ensureCurrentJourney())return;
 let resetCommitted=false;
 try{
  if(!journeyStore)throw new Error('Storage unavailable');
  const result=journeyStore.reset();
  if(result.status==='stale'){invalidateJourney();return;}
  resetCommitted=true;
  save=freshSave();guidePreferences=readGuidePreferences(undefined);guidance?.resetChapter();started=false;puzzleHints.clear();puzzleUndo.clear();closeModal();loadLevel(0);
  $('hud').classList.add('hidden');$('intro').classList.remove('hidden');$('continue').classList.add('hidden');$('save-note').textContent='本机进度已清空';$('start').focus();
  if(result.cleanupComplete)toast('本机全部进度已清空，可以从第一章重新出发。',6500);
  else{modal('<div class="eyebrow">新旅程已准备好</div><h2 id="modal-title">旅程已重置</h2><p>浏览器未能删除部分旧存档。这些记录已隔离，不会恢复到新旅程。</p><button class="primary" id="clear-partial-close">返回群岛</button>');$('clear-partial-close').onclick=closeModal;}
 }catch{
  if(resetCommitted){invalidateJourney('进度已清空，但页面未能重新加载场景。请刷新后开启新旅程。');return;}
  try{if(journeyStore&&!journeyStore.isCurrent()){invalidateJourney('清空过程未能完成核对。这个页面已停止保存，请刷新后读取本机最新进度。');return;}}
  catch{invalidateJourney('浏览器暂时无法读取存档，无法确认清空结果。这个页面已停止保存，请刷新后核对。');return;}
  modal('<div class="eyebrow">本机存档无法访问</div><h2 id="modal-title">暂时无法清空</h2><p>浏览器未允许清理存档，原有进度仍保留。请检查本站的存储权限后再试。</p><button class="primary" id="clear-error-close">返回旅程</button>');$('clear-error-close').onclick=closeModal;
 }
}
function chapters(){if(!ensureCurrentJourney())return;modal(`<div class="eyebrow">八片海域，一段归途</div><h2 id="modal-title">群岛航记</h2>${levels.map((l,i)=>`<button class="chapter-choice" data-chapter="${i}" ${i>save.unlocked?'disabled':''}><b>0${i+1}</b><span>${l.title}</span><small>${i<save.unlocked?'已点亮 '+`✧${save.memories[i]} ${save.sideQuests[i]?'✓':''}`:i>save.unlocked?'尚未抵达':'继续探索'}</small></button>`).join('')}<p>完成当前章节，下一座群岛就会向你开放。<br/>已完成的章节可以随时重游。</p>`);document.querySelectorAll<HTMLButtonElement>('[data-chapter]').forEach(b=>b.onclick=()=>{const index=Number(b.dataset.chapter);if(started&&index===levelIndex&&!state.won)closeModal();else start(index,save.resume?.level===index);});}
function toggleSound(){sound=!sound;$('sound').innerHTML=sound?'♫':'♫<span class="off-dot"></span>';$('sound').setAttribute('aria-label',sound?'关闭声音':'开启声音');note();}
function hint(){
 if(!ensureCurrentJourney())return;
 const p=level.puzzles?.find(p=>!state.flags.includes(p.reward)&&visibleNodes().some(t=>t.puzzle===p.id&&knownMarker(t)));
 const messages=[level.hints[0]??'留意支路里的记录和机关。',p?`${p.title}：${p.hints[0]}`:(level.hints[1]??getObjective(level,state)),hintIndex>=2?getHint(level,state,2):''];
 modal(`<div class="eyebrow">由你决定，看到哪一步</div><h2 id="modal-title">给旅途一点灵感</h2><p>${escapeHTML(getObjective(level,state))}</p>${messages.slice(0,hintIndex+1).map((m,i)=>`<div class="hint-reveal"><small>${['观察方向','推理思路','下一步建议'][i]}</small><p>${escapeHTML(m)}</p></div>`).join('')}<p>走到机关前按 E，可查看这个机关专属的三层提示。已读笔记保存在任务手册中。</p><button class="secondary" id="hint-more" ${hintIndex>=2?'disabled':''}>再展开一层提示 ${Math.min(3,hintIndex+1)} / 3</button><button class="primary" id="hint-close">继续想一想 <span>→</span></button>`);
 $('hint-more').onclick=()=>{hintIndex=Math.min(2,hintIndex+1);hint();};$('hint-close').onclick=closeModal;
}
function atlas(){
 if(!ensureCurrentJourney())return;
 const e=escapeHTML,w=900,h=Math.max(280,Math.min(650,900*bounds.d/bounds.w));
 const xy=(t:Tile)=>[35+(t.x-bounds.x+bounds.w/2)/bounds.w*(w-70),35+(t.z-bounds.z+bounds.d/2)/bounds.d*(h-70)];
 let svg='';
 for(const [links,folded] of [[level.edges,false],[level.foldEdges,true]] as const)for(const [a,b] of links){if(!isTileVisible(level,state,a)||!isTileVisible(level,state,b))continue;const [x,y]=xy(level.nodes.find(t=>t.id===a)!),[u,v]=xy(level.nodes.find(t=>t.id===b)!);svg+=`<path d="M${x} ${y}L${u} ${v}" stroke="${isEdgeOpen(level,state,a,b)?folded?'#b08c51':'#bbc7b5':'#bd7053'}" stroke-width="3" ${folded?'stroke-dasharray="5 5"':''}/>`;}
 for(const t of visibleNodes()){const [x,y]=xy(t),p=level.puzzles?.find(p=>p.id===t.puzzle);const symbol=t.id===state.node?'●':!knownMarker(t)?'':t.kind==='goal'?'◎':p?state.flags.includes(p.reward)?'✓':'⚙':t.clue?state.clues?.includes(t.clue.id)?'✓':'▤':t.kind==='memory'?'✧':t.interaction?'◇':'';
  svg+=`<g data-map-node="${t.id}" role="button" tabindex="0" aria-label="前往${e(knownMarker(t)?t.clue?.title??p?.title??t.label??'石板 '+t.id:'未探索的街角')}"><circle cx="${x}" cy="${y}" r="${symbol?9:5}" fill="${t.id===state.node?'#c77e51':t.clue?'#d5e2e3':p?'#ead9b4':visited.has(t.id)?'#d2ddc7':'#f5f4eb'}" stroke="#829786"/><text x="${x}" y="${y+4}" text-anchor="middle" font-size="12" fill="#38584a">${symbol}</text><title>${e(knownMarker(t)?t.clue?.title??p?.title??t.label??t.id:'未探索的街角')}</title></g>`;
 }
 modal(`<div class="eyebrow">${level.title} · ${visited.size} / ${visibleNodes().length} 处已探索</div><h2 id="modal-title">摊开整片海域</h2><p>点击地点，沿当前维度内可达路线行走。跨金色虚线需要折成 2D；棕色道路尚未开放。</p><svg class="full-atlas" viewBox="0 0 ${w} ${h}" aria-label="可交互探索地图">${svg}</svg><div class="map-legend"><span>● 当前位置</span><span>⚙ 机关</span><span>▤ 推理笔记</span><span>◇ 委托</span><span>✧ 航记</span><span>◎ 灯塔</span></div><button class="primary" id="atlas-close">收起海图 <span>→</span></button>`,true);
 const destinations=visibleNodes().filter(t=>knownMarker(t)&&(t.puzzle||t.clue||t.interaction||t.kind==='goal'));
 $('atlas-close').insertAdjacentHTML('beforebegin',`<details class="map-index"><summary>地点索引 · 点击前往</summary><div>${destinations.map(t=>`<button data-destination="${t.id}">${escapeHTML(t.clue?.title??level.puzzles?.find(p=>p.id===t.puzzle)?.title??t.label??t.interaction?.title??'灯塔')}</button>`).join('')}</div></details>`);
 const go=(id:string)=>{closeModal();guidance?.attempt();overview=false;moveTo(id);updateCamera();updateUI();};
 document.querySelectorAll<HTMLButtonElement>('[data-destination]').forEach(button=>button.onclick=()=>go(button.dataset.destination!));
 document.querySelectorAll<SVGElement>('[data-map-node]').forEach(el=>{el.onclick=()=>go(el.dataset.mapNode!);el.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();ev.stopPropagation();go(el.dataset.mapNode!);}};});$('atlas-close').onclick=closeModal;
}
const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();let down={x:0,y:0},dragging=false,dragAngle=0;
function pick(e:PointerEvent){if(state.mode==='2d'){const candidates=visibleNodes().map(t=>{const v=new THREE.Vector3(t.x,t.y,t.z).project(camera);return {id:t.id,d:Math.hypot((v.x+1)/2*innerWidth-e.clientX,(1-v.y)/2*innerHeight-e.clientY)};}).filter(t=>t.d<24).sort((a,b)=>a.d-b.d);return candidates.find(t=>t.id!==state.node&&route(level,state,t.id)!==null)?.id||candidates[0]?.id;}pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,camera);const hits=raycaster.intersectObjects(hitTiles.filter(t=>isTileVisible(level,state,t.userData.node)));const ids=[...new Set(hits.map(h=>h.object.userData.node as string))];return ids.find(id=>id!==state.node&&route(level,state,id)!==null)||ids[0];}
canvas.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};dragging=true;dragAngle=orbitAngle;canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener('pointerup',e=>{dragging=false;if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>8)return;const id=pick(e);if(id===state.node)performInteraction();else if(id){if(started&&!paused)guidance?.attempt();moveTo(id);}});
canvas.addEventListener('pointermove',e=>{if(!started||paused)return;if(dragging&&state.mode==='3d'&&Math.abs(e.clientX-down.x)>8){orbitAngle=THREE.MathUtils.clamp(dragAngle-(e.clientX-down.x)*.004,-.65,.65);updateCamera();cursor.visible=false;return;}hoverId=pick(e)||'';canvas.style.cursor=hoverId?'pointer':'default';const t=level.nodes.find(n=>n.id===hoverId);cursor.visible=!!t;if(t)cursor.position.set(t.x,t.y+.14,t.z);});
canvas.addEventListener('pointercancel',()=>dragging=false);
canvas.addEventListener('pointerleave',()=>cursor.visible=false);
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=THREE.MathUtils.clamp(zoom-e.deltaY*.0005,.8,1.55);updateCamera();},{passive:false});
window.addEventListener('keydown',e=>{if(e.key==='Tab'&&paused){const buttons=[...$('modal').querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(el=>el.getClientRects().length);const first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}return;}
 if(e.key==='Escape'){e.preventDefault();if(paused)closeModal();else settings();return;}if(!started||paused)return;
 if((e.target as HTMLElement).tagName==='BUTTON'&&e.key===' ')return;
 if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();
 const map:Record<string,string>={ArrowUp:'up',w:'up',W:'up',ArrowDown:'down',s:'down',S:'down',ArrowLeft:'left',a:'left',A:'left',ArrowRight:'right',d:'right',D:'right'};
 if(map[e.key])direction(map[e.key]);else if(!e.repeat){if(e.key===' ')fold();if(e.key.toLowerCase()==='r')reset();if(e.key.toLowerCase()==='h')hint();if(e.key.toLowerCase()==='e')performInteraction();if(e.key.toLowerCase()==='j')journal();if(e.key.toLowerCase()==='v')toggleView();if(e.key.toLowerCase()==='m')atlas();}
});
document.addEventListener('visibilitychange',()=>{lastTime=performance.now();if(document.hidden){guidance?.suspend();void audio?.suspend();}else{ensureCurrentJourney();if(sound)void audio?.resume();}});
window.addEventListener('focus',()=>ensureCurrentJourney());
window.addEventListener('storage',e=>{if(e.key===ACTIVE_JOURNEY_KEY||e.key===null)ensureCurrentJourney();});
$('start').onclick=()=>start(0);$('continue').onclick=()=>start(Math.min(save.resume?.level??save.current,save.unlocked,levels.length-1),true);if(save.unlocked>0||save.current>0||save.resume)$('continue').classList.remove('hidden');
$('fold').onclick=()=>{fold();if(!journeyStale)canvas.focus();};$('hint').onclick=hint;$('reset').onclick=reset;$('sound').onclick=toggleSound;$('settings').onclick=settings;$('close-modal').onclick=closeModal;$('chapters').onclick=chapters;$('journal').onclick=journal;$('interact').onclick=performInteraction;$('view-toggle').onclick=toggleView;
$('mini-map').onclick=atlas;
$('map-open').onclick=atlas;
$('zoom-in').onclick=()=>{zoom=Math.min(1.55,zoom+.12);updateCamera();};$('zoom-out').onclick=()=>{zoom=Math.max(.8,zoom-.12);updateCamera();};$('camera-reset').onclick=()=>{zoom=1;orbitAngle=0;cameraFocus.copy(character.position);updateCamera();};
document.querySelectorAll<HTMLButtonElement>('[data-dir]').forEach(b=>b.onclick=()=>direction(b.dataset.dir!));
document.querySelector('.brand')!.addEventListener('click',e=>{e.preventDefault();if(started)chapters();});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();graphicsLost=true;toast('图形上下文已暂停，恢复后将继续。',20000);});
canvas.addEventListener('webglcontextrestored',()=>{graphicsLost=false;lastTime=performance.now();toast('画面已恢复。');});
function frame(now:number){requestAnimationFrame(frame);const dt=Math.min((now-lastTime)/1000,.05);lastTime=now;if(document.hidden||graphicsLost){guidance?.suspend();return;}
 if(!paused){clockTime+=dt;if(started&&!state.won)elapsed+=dt;
 if(Math.abs(folding-foldTarget)>.001){folding=THREE.MathUtils.damp(folding,foldTarget,6,dt);if(Math.abs(folding-foldTarget)<.005)folding=foldTarget;updateCamera();}
 if(pendingWin&&folding===0){pendingWin=false;state={...state,won:true};updateUI();complete();}
 if(travel){travel.t+=dt/(reduced?.16:.34);const t=Math.min(1,travel.t);character.position.lerpVectors(travel.from,travel.to,t);if(!reduced){character.position.y+=Math.sin(t*Math.PI)*.07;bootL.position.y=.12+Math.sin(t*Math.PI*2)*.045;bootR.position.y=.12-Math.sin(t*Math.PI*2)*.045;body.rotation.z=Math.sin(t*Math.PI*2)*.035;}if(t>=1){const id=travel.id;travel=null;body.rotation.z=0;bootL.position.y=bootR.position.y=.12;arrive(id);}}
 world?.animate(clockTime,reduced);for(const [id,g] of items){const t=level.nodes.find(n=>n.id===id)!;if(t.kind==='key'||t.kind==='memory'){g.position.y=t.y+.65+(reduced?0:Math.sin(clockTime*2+t.x)*.075);g.rotation.y=reduced?0:clockTime*.6;}}
 }
 if(started&&!overview&&!paused){cameraFocus.lerp(character.position,reduced?1:1-Math.exp(-dt*7));updateCamera();}
 if(toastUntil&&now>toastUntil){$('toast').classList.remove('visible');toastUntil=0;}
 // In the flat projection, depth cannot hide the traveller behind foreground scenery.
 // Restore world depth immediately after drawing so navigation still owns real positions.
 guidance?.tick(dt);
 const actualDepth=character.position.z;
 if(folding>.9)character.position.z=THREE.MathUtils.lerp(actualDepth,18,(folding-.9)*10);
 renderer.render(scene,camera);
 character.position.z=actualDepth;
}
guidance=createGuidanceRuntime({scene,read:()=>({level,state,started,paused,busy:!!travel||Math.abs(folding-foldTarget)>.01,stale:journeyStale,graphicsLost,reduced,folding,visited}),preferences:()=>guidePreferences,savePreferences:next=>{if(!ensureCurrentJourney())return false;guidePreferences=next;save.guide=next;return persist();},settings:guideSettings,journal,hint});
loadLevel(0);resize();$('loading').classList.add('hidden');requestAnimationFrame(frame);ensureCurrentJourney();
// Read-only runtime evidence for browser QA, never a gameplay shortcut.
Object.defineProperty(window,'__foldlight',{get:()=>({level:levelIndex,state:structuredClone(state),guide:guidance?.snapshot(),overview,visited:visited.size,busy:!!travel||Math.abs(folding-foldTarget)>.01,started,paused,graphicsLost,pendingWin,folding,elapsed,render:{calls:renderer.info.render.calls,triangles:renderer.info.render.triangles},nodes:level.nodes.map(t=>{const p=new THREE.Vector3(t.x,t.y+.14,t.z).project(camera);return {id:t.id,x:(p.x+1)/2*innerWidth,y:(1-p.y)/2*innerHeight,kind:t.kind,worldX:t.x,worldZ:t.z,visible:isTileVisible(level,state,t.id),hiddenUntil:t.hiddenUntil};})})});
