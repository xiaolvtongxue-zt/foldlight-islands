import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as THREE from 'three';
import * as logic from '../src/logic';
import * as puzzles from '../src/puzzles';
import * as guidance from '../src/guidance';
import * as session from '../src/guide-session';
import * as puzzleView from '../src/puzzle-view';
import { createGuideView } from '../src/guide-view';
import { levels } from '../src/levels';
import type { GuidePreferences } from '../src/guide-runtime';
import type { GuidePresentation } from '../src/guide-ui';

// Execute the actual runtime, planner, invitation controller and Three.js view.
// Only browser DOM presentation/CSS are replaced: these tests need no WebGL or
// browser session, and do not duplicate the runtime's target/timing rules.
const compiled=ts.transpileModule(readFileSync(new URL('../src/guide-runtime.ts',import.meta.url),'utf8'),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
type RuntimeModule=typeof import('../src/guide-runtime');
function harness(options:{preferences?:Partial<GuidePreferences>;state?:logic.GameState;started?:boolean;stale?:boolean}={}){
 const level=levels[0];
 let preferences:GuidePreferences={enabled:true,ghost:true,puzzleSteps:false,reminders:true,...options.preferences};
 const frame={level,state:options.state??logic.initialState(level),started:options.started??true,paused:false,busy:false,stale:options.stale??false,graphicsLost:false,reduced:false,folding:0,visited:new Set([level.start])};
 const select={value:''};
 const document={hidden:false,hasFocus:()=>true,querySelector:()=>null,getElementById:(id:string)=>id==='guide-target'?select:null};
 let presentation:GuidePresentation|undefined,view:ReturnType<typeof createGuideView>|undefined,writes=0;
 let actions:{enable(value:boolean):void;dismiss():void}|undefined;
 const modules:Record<string,unknown>={
  './logic':logic,'./puzzles':puzzles,'./guidance':guidance,'./guide-session':session,'./puzzle-view':puzzleView,
  './guide-view':{createGuideView:()=>view=createGuideView()},
  './guide-ui':{createGuideUI:(callbacks:typeof actions)=>{actions=callbacks;return {render:(p:GuidePresentation)=>{presentation=p;},highlight:()=>{},updatePointer:()=>{}};}},
  './guidance.css':{},
 };
 const module={exports:{}};
 vm.runInNewContext(compiled,{module,exports:module.exports,document,structuredClone,require:(name:string)=>{assert.ok(name in modules,`Unexpected dependency ${name}`);return modules[name];}});
 const exported=module.exports as RuntimeModule;
 const runtime=exported.createGuidanceRuntime({scene:new THREE.Scene(),read:()=>frame,preferences:()=>preferences,savePreferences:next=>{if(frame.stale)return false;writes++;preferences=next;return true;},settings:()=>{},journal:()=>{},hint:()=>{}});
 return {runtime,frame,document,select,view:()=>view!,actions:()=>actions!,presentation:()=>presentation!,preferences:()=>preferences,writes:()=>writes,setPreferences:(next:GuidePreferences)=>{preferences=next;},dispose:()=>view?.dispose()};
}
const asJSON=<T>(value:T):T=>JSON.parse(JSON.stringify(value));

test('completing a selected task synchronizes the plan, displayed selection and saved preference to main',()=>{
 const level=levels[0],task=level.tasks.find(t=>!t.required&&!t.hiddenUntil)!;
 const h=harness({preferences:{target:{levelId:level.id,selection:{kind:'task',id:task.id}}}});
 try{
  h.runtime.refresh();assert.equal(h.select.value,'task:'+task.id);assert.equal(h.writes(),0);
  h.frame.state={...h.frame.state,flags:[...task.flags]};h.runtime.refresh();
  assert.deepEqual(asJSON(h.runtime.snapshot().target),{kind:'main'});assert.equal(h.select.value,'main');assert.equal(h.preferences().target?.selection.kind,'main');assert.equal(h.writes(),1);
  assert.equal(h.runtime.snapshot().step?.kind,'move');assert.ok(!h.presentation().objective.includes(task.label));
  assert.match(h.runtime.settingsMarkup(),/value="main" selected/);
  h.runtime.refresh();assert.equal(h.writes(),1,'Normalization must not write each frame');
 }finally{h.dispose();}
});

test('restarting a chapter removes a now-undiscovered target without leaking its label',()=>{
 const level=levels[0],task=level.tasks.find(t=>t.hiddenUntil)!;
 const h=harness({preferences:{enabled:false,target:{levelId:level.id,selection:{kind:'task',id:task.id}}},state:{...logic.initialState(level),flags:[task.hiddenUntil!]}});
 try{
  h.runtime.refresh();assert.equal(h.runtime.snapshot().target.kind,'task');
  h.runtime.restart();h.frame.state=logic.initialState(level);h.runtime.refresh();
  assert.equal(h.runtime.snapshot().target.kind,'main');assert.equal(h.select.value,'main');assert.equal(h.preferences().target?.selection.kind,'main');
  assert.ok(!h.presentation().objective.includes(task.label));assert.ok(!h.runtime.settingsMarkup().includes(task.label));assert.equal(h.writes(),1);
 }finally{h.dispose();}
});

test('a missing task and a completed discovery selection both return to main',()=>{
 const level=levels[0];
 for(const selection of [{kind:'task' as const,id:'removed-task'},{kind:'discovery' as const}]){
  const flags=selection.kind==='discovery'?level.nodes.flatMap(t=>t.hiddenUntil?[t.hiddenUntil]:[]):[];
  const h=harness({state:{...logic.initialState(level),flags},preferences:{enabled:false,target:{levelId:level.id,selection}}});
  try{h.runtime.refresh();assert.equal(h.runtime.snapshot().target.kind,'main');assert.equal(h.select.value,'main');assert.equal(h.preferences().target?.selection.kind,'main');assert.equal(h.writes(),1);}finally{h.dispose();}
 }
});

test('the intro preview does not discard a target that will be valid when its checkpoint is restored',()=>{
 const level=levels[0],task=level.tasks.find(t=>t.hiddenUntil)!;
 const h=harness({started:false,preferences:{enabled:false,target:{levelId:level.id,selection:{kind:'task',id:task.id}}}});
 try{
  h.runtime.refresh();assert.equal(h.runtime.snapshot().target.kind,'main');assert.equal(h.writes(),0);assert.ok(!h.runtime.settingsMarkup().includes(task.label));
  h.frame.started=true;h.frame.state={...logic.initialState(level),flags:[task.hiddenUntil!]};h.runtime.refresh();
  assert.equal(h.runtime.snapshot().target.kind,'task');assert.equal(h.select.value,'task:'+task.id);assert.equal(h.writes(),0);
 }finally{h.dispose();}
});

test('a target for another chapter falls back locally without overwriting that saved selection',()=>{
 const h=harness({preferences:{enabled:false,target:{levelId:1,selection:{kind:'discovery'}}}});
 try{h.runtime.refresh();assert.equal(h.runtime.snapshot().target.kind,'main');assert.equal(h.select.value,'main');assert.equal(h.preferences().target?.levelId,1);assert.equal(h.writes(),0);}finally{h.dispose();}
});

test('disabled guidance observes each state once while real stalled attempts still reach the invitation',()=>{
 let scans=0;const flags=new Proxy<string[]>([],{get:(target,key,receiver)=>{if(key==='map')scans++;return Reflect.get(target,key,receiver);}});
 const h=harness({state:{...logic.initialState(levels[0]),flags},preferences:{enabled:false}});
 try{
  h.runtime.refresh();for(let i=0;i<100;i++)h.runtime.refresh();assert.equal(scans,1);
  for(let i=0;i<6;i++){h.runtime.attempt();h.runtime.tick(15);}
  assert.equal(h.runtime.snapshot().invitation.elapsed,90);assert.equal(h.runtime.snapshot().invitation.visible,true);assert.equal(scans,1);
  h.frame.state={...h.frame.state,moves:1};h.runtime.refresh();assert.equal(scans,2);assert.equal(h.runtime.snapshot().invitation.elapsed,90,'Counters alone are not new exploration');
  h.frame.state={...h.frame.state,flags:['new-progress']};h.runtime.refresh();assert.equal(h.runtime.snapshot().invitation.elapsed,0);
 }finally{h.dispose();}
});

test('background suspension cannot re-enable the world guide through refresh',()=>{
 const h=harness();
 try{
  h.runtime.refresh();assert.equal(h.runtime.snapshot().worldVisible,true);
  h.document.hidden=true;h.runtime.suspend();assert.equal(h.runtime.snapshot().worldVisible,false);assert.equal(h.runtime.snapshot().ghost.visible,false);assert.equal(h.presentation().playing,false);
  h.runtime.refresh(true);assert.equal(h.runtime.snapshot().worldVisible,false);
  h.document.hidden=false;h.runtime.tick(.01);assert.equal(h.runtime.snapshot().worldVisible,true);
 }finally{h.dispose();}
});

test('same-position chapter restart begins the demonstration at its original position',()=>{
 const h=harness();
 try{
  h.runtime.refresh();const start=h.runtime.snapshot().ghost.displayPosition;
  for(let i=0;i<12;i++)h.runtime.tick(.1);
  assert.notDeepEqual(asJSON(h.runtime.snapshot().ghost.displayPosition),asJSON(start));
  h.runtime.restart();assert.equal(h.runtime.snapshot().worldVisible,false);h.runtime.refresh();
  assert.deepEqual(asJSON(h.runtime.snapshot().ghost.displayPosition),asJSON(start));
 }finally{h.dispose();}
});

test('stale tabs neither normalize stored preferences nor show a guide or enable one',()=>{
 const h=harness({stale:true,preferences:{target:{levelId:0,selection:{kind:'task',id:'missing'}}}});
 try{
  h.runtime.refresh();h.actions().enable(false);assert.equal(h.writes(),0);assert.equal(h.runtime.snapshot().worldVisible,false);assert.equal(h.presentation().playing,false);
  assert.equal(h.runtime.snapshot().target.kind,'main');assert.equal(h.runtime.snapshot().step,null);
 }finally{h.dispose();}
});

test('ghost evidence contains copied presentation values, with no mutable scene references',()=>{
 const h=harness();
 try{
  h.runtime.refresh();const first=h.runtime.snapshot().ghost,position=[...first.displayPosition];
  first.displayPosition[0]=999;first.bodyRotation[0]=999;first.bodyOffset[0]=999;
  const next=h.runtime.snapshot().ghost;assert.deepEqual(asJSON(next.displayPosition),asJSON(position));assert.notEqual(next.bodyRotation[0],999);assert.notEqual(next.bodyOffset[0],999);
  assert.doesNotThrow(()=>JSON.stringify(next));assert.equal(typeof next.visible,'boolean');
 }finally{h.dispose();}
});
