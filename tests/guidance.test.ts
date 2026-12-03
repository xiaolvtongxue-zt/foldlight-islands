import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { levels } from '../src/levels';
import type { Level, Puzzle } from '../src/types';
import { initialState, enter, toggle, interact, neighbors, isTileVisible, canFinish, taskComplete, type GameState } from '../src/logic';
import { applyPuzzleMove, puzzleState } from '../src/puzzles';
import { planGuidance, guidanceStateKey, type GuideStep, type GuideTarget } from '../src/guidance';

const measurements:{name:string;calls:number;totalMs:number;maxMs:number;actions:number;cachedMaxMs:number}[]=[];
function execute(level:Level,state:GameState,step:GuideStep,oneTile=false):GameState {
 let next=state;
 switch(step.kind){
  case 'move':{
   assert.ok(step.path.length>0);assert.equal(step.path.at(-1),step.destination);
   let cursor=state;
   for(const id of step.path){assert.ok(isTileVisible(level,state,id),'Never advertise an undiscovered node');assert.ok(neighbors(level,state,cursor.node).includes(id),'The full segment is legal before any future gate changes');assert.ok(neighbors(level,cursor).includes(id));cursor=enter(level,cursor,id);}
   next=oneTile?enter(level,state,step.path[0]):cursor;break;
  }
  case 'fold':assert.notEqual(state.mode,step.mode);next=toggle(state);assert.equal(next.mode,step.mode);break;
  case 'interact':assert.equal(state.node,step.node);{const action=interact(level,state);assert.ok(action.changed);next=action.state;}break;
  case 'puzzle':assert.equal(state.node,step.node);assert.equal(state.mode,'3d');assert.ok(level.nodes.find(t=>t.id===state.node)?.puzzle===step.puzzleId);next=applyPuzzleMove(level,state,step.puzzleId,step.index);assert.notEqual(next,state);break;
  default:assert.fail(`Cannot execute ${step.kind}: ${step.detail}`);
 }
 return canFinish(level,next)?{...next,won:true}:next;
}
function follow(level:Level,start:GameState,target:GuideTarget,name:string,oneTile=false):GameState {
 let state=start,totalMs=0,maxMs=0,cachedMaxMs=0,calls=0,actions=0;
 const seen=new Set<string>();
 for(let limit=0;limit<1200;limit++){
  const key=guidanceStateKey(level,state,target);assert.ok(!seen.has(key),`${name}: guide entered a loop`);seen.add(key);
  const begin=performance.now(),step=planGuidance(level,state,target),duration=performance.now()-begin;calls++;totalMs+=duration;maxMs=Math.max(maxMs,duration);
  const cachedBegin=performance.now();assert.deepEqual(planGuidance(level,state,target),step);cachedMaxMs=Math.max(cachedMaxMs,performance.now()-cachedBegin);
  assert.notEqual(step.kind,'unavailable',`${name}: ${step.detail}`);
  if(step.kind==='complete'){
   measurements.push({name,calls,totalMs:Math.round(totalMs*100)/100,maxMs:Math.round(maxMs*100)/100,actions,cachedMaxMs:Math.round(cachedMaxMs*100)/100});
   assert.ok(maxMs<1500,`${name}: planning blocked for ${maxMs}ms`);return state;
  }
  actions+=step.kind==='move'&&!oneTile?step.path.length:1;state=execute(level,state,step,oneTile);
 }
 assert.fail(`${name}: did not reach its objective`);
}

for(const level of levels){
 test(`${level.title}: state-driven guide completes the entire main journey, one real move at a time`,()=>{
  const start=initialState(level),copy=structuredClone(start),end=follow(level,start,{kind:'main'},`${level.id}:main`,true);
  assert.deepEqual(start,copy,'Planning must not mutate live state');assert.ok(end.won&&canFinish(level,end));assert.ok(end.folds>=2);
  assert.ok(level.tasks.filter(t=>t.required).every(t=>taskComplete(t,end)));
  assert.ok(level.nodes.filter(t=>t.hiddenUntil).every(t=>!end.flags.includes(t.hiddenUntil!)),'Main guide must not reveal optional secrets');
 });
 test(`${level.title}: selected side quests, actual discovery and hidden tasks are executable`,()=>{
  let state=initialState(level);
  for(const task of level.tasks.filter(t=>!t.required&&!t.hiddenUntil)){
   state=follow(level,state,{kind:'task',id:task.id},`${level.id}:task:${task.id}`);assert.ok(taskComplete(task,state));
  }
  for(const task of level.tasks.filter(t=>t.hiddenUntil))assert.equal(planGuidance(level,state,{kind:'task',id:task.id}).kind,'unavailable');
  state=follow(level,state,{kind:'discovery'},`${level.id}:discovery`);
  assert.ok(level.nodes.filter(t=>t.hiddenUntil).every(t=>state.flags.includes(t.hiddenUntil!)));
  for(const task of level.tasks.filter(t=>!t.required&&t.hiddenUntil)){
   state=follow(level,state,{kind:'task',id:task.id},`${level.id}:task:${task.id}`);assert.ok(taskComplete(task,state));
  }
 });
}

for(const level of levels)for(const puzzle of level.puzzles??[]){
 test(`${puzzle.title}: legal disturbances and dimension changes replan real controls`,()=>{
  const taskId='verify-puzzle',tile=level.nodes.find(t=>t.puzzle===puzzle.id)!;
  const isolated:Level={...level,tasks:[...level.tasks,{id:taskId,label:`完成${puzzle.title}`,required:false,flags:[puzzle.reward]}]};
  let state={...initialState(isolated),node:tile.id,flags:tile.hiddenUntil?[tile.hiddenUntil]:[]};
  for(let turn=0;turn<7;turn++){
   const index=(turn*3+1)%puzzle.initial.length,next=applyPuzzleMove(isolated,state,puzzle.id,index);
   if(!next.flags.includes(puzzle.reward))state=next;
  }
  state=toggle(state);
  const first=planGuidance(isolated,state,{kind:'task',id:taskId});assert.equal(first.kind,'fold');
  state=execute(isolated,state,first);
  const planned=planGuidance(isolated,state,{kind:'task',id:taskId});assert.equal(planned.kind,'puzzle');
  // Deliberately do a different valid action before following the shown plan.
  const changed=applyPuzzleMove(isolated,state,puzzle.id,(planned.kind==='puzzle'?planned.index+1:0)%puzzle.initial.length);
  state=follow(isolated,changed,{kind:'task',id:taskId},`puzzle:${puzzle.id}`);
  assert.ok(state.flags.includes(puzzle.reward));
 });
}

const fixture:Level={id:88,title:'test',subtitle:'',description:'',difficulty:'',start:'a',goal:'c',nodes:[{id:'a',x:0,y:0,z:0},{id:'b',x:0,y:0,z:1.5,kind:'key'},{id:'c',x:1.5,y:0,z:1.5,kind:'goal'}],edges:[['a','b'],['b','c']],foldEdges:[],islands:[],hints:[],tasks:[{id:'key',label:'寻找灯芯',required:true,flags:['key']}],requiredFlags:[]};
test('depth movement needs a real mode switch; missing targets and unreachable gates are explicit',()=>{
 const flat={...initialState(fixture),mode:'2d' as const};assert.deepEqual(planGuidance(fixture,flat).kind,'fold');
 assert.ok(follow(fixture,flat,{kind:'main'},'fixture:depth').won);
 const disconnected={...fixture,edges:[]};assert.equal(planGuidance(disconnected,initialState(disconnected)).kind,'unavailable');
 const gated={...fixture,gates:[{edge:['a','b'] as [string,string],requires:['impossible']} ]};assert.equal(planGuidance(gated,initialState(gated)).kind,'unavailable');
 assert.equal(planGuidance(fixture,initialState(fixture),{kind:'task',id:'missing'}).kind,'unavailable');
 assert.equal(planGuidance(fixture,{...initialState(fixture),node:'missing'}).kind,'unavailable');
 assert.equal(planGuidance(fixture,initialState(fixture),{kind:'invalid'} as unknown as GuideTarget).kind,'unavailable');
 assert.equal(planGuidance(fixture,initialState(fixture),{kind:'discovery'}).kind,'complete');
 assert.equal(planGuidance(fixture,{...initialState(fixture),flags:['key']},{kind:'task',id:'key'}).kind,'complete');
 assert.equal(planGuidance(fixture,{...initialState(fixture),won:true}).kind,'complete');
 assert.equal(planGuidance(fixture,{...initialState(fixture),won:true},{kind:'task',id:'key'}).kind,'unavailable');
});

test('semantic keys track puzzle, clues, gates and targets but ignore counters and order',()=>{
 const level=levels[2],state=initialState(level),p=level.puzzles!.find(p=>p.kind==='code')!,clue=p.clueIds![0];
 const key=guidanceStateKey(level,state);
 assert.equal(guidanceStateKey(level,{...state,moves:100,folds:33,interactions:8,memories:['cosmetic'],switched:true}),key);
 assert.notEqual(guidanceStateKey(level,{...state,clues:[clue]}),key);
 assert.notEqual(guidanceStateKey(level,{...state,puzzles:{[p.id]:p.initial.map((v,i)=>i===0?(v+1)%p.symbols!.length:v)}}),key);
 assert.notEqual(guidanceStateKey(level,{...state,flags:[p.reward]}),key);
 assert.notEqual(guidanceStateKey(level,state,{kind:'discovery'}),key);
 const a={...state,flags:['key',p.reward],clues:[clue],collected:level.nodes.flatMap(t=>t.collect?[t.collect]:[])};
 assert.equal(guidanceStateKey(level,a),guidanceStateKey(level,{...a,flags:[...a.flags].reverse(),collected:[...a.collected].reverse()}));
 const original=planGuidance(level,state);if(original.kind==='move'){const expected=[...original.path];original.path.splice(0);const again=planGuidance(level,state);assert.equal(again.kind,'move');if(again.kind==='move')assert.deepEqual(again.path,expected);}
});

test('walking away from a suggested segment replans from the actual position',()=>{
 const level:Level={...fixture,nodes:[...fixture.nodes,{id:'detour',x:-1.5,y:0,z:0}],edges:[...fixture.edges,['a','detour']]};
 const start=initialState(level),first=planGuidance(level,start);assert.equal(first.kind,'move');
 const detour=enter(level,start,'detour'),revised=planGuidance(level,detour);assert.equal(revised.kind,'move');
 if(revised.kind==='move')assert.equal(revised.path[0],'a');
 assert.ok(follow(level,detour,{kind:'main'},'fixture:detour').won);
});

test('an extra valve operation invalidates a cached open route and guides its reversal',()=>{
 const level:Level={...fixture,nodes:fixture.nodes.map((t,i)=>i===0?{...t,interaction:{id:'valve',title:'切换水位',text:'',toggle:'low'}}:t),gates:[{edge:['a','b'],forbids:['low']}]};
 const start=initialState(level);assert.equal(planGuidance(level,start).kind,'move');
 const changed=interact(level,start).state;assert.ok(changed.flags.includes('low'));
 const next=planGuidance(level,changed);assert.equal(next.kind,'interact');assert.ok(follow(level,changed,{kind:'main'},'fixture:valve').won);
});

test('a mistaken rune clears the sequence and the guide returns to the real first rune',()=>{
 const names=['moon','tide','sun'];
 const level:Level={...fixture,runeOrder:names,nodes:fixture.nodes.map((t,i)=>({...t,kind:'rune',interaction:{id:names[i],rune:names[i],title:names[i],text:'',grants:['aligned']}})),tasks:[{id:'runes',label:'按顺序排列符文',required:true,flags:['aligned']}]};
 const partial={...initialState(level),node:'c',runeProgress:1};
 planGuidance(level,partial,{kind:'task',id:'runes'});
 const mistake=interact(level,partial).state;assert.equal(mistake.runeProgress,0);
 const next=planGuidance(level,mistake,{kind:'task',id:'runes'});assert.equal(next.kind,'move');
 if(next.kind==='move')assert.equal(next.destination,'a');
 assert.ok(follow(level,mistake,{kind:'task',id:'runes'},'fixture:rune-mistake').flags.includes('aligned'));
});

test('already-read cipher notes inform guidance without requiring the remaining clues',()=>{
 const level=levels[2],puzzle=level.puzzles!.find(p=>p.kind==='code')!,tile=level.nodes.find(t=>t.puzzle===puzzle.id)!;
 const task=level.tasks.find(t=>t.flags.includes(puzzle.reward))!,note=level.nodes.find(t=>t.clue?.id===puzzle.clueIds![0])!;
 const state={...initialState(level),node:tile.id,clues:[note.clue!.id]};
 const step=planGuidance(level,state,{kind:'task',id:task.id});assert.equal(step.kind,'puzzle');assert.ok(step.detail.includes(note.clue!.title));
 assert.ok(follow(level,state,{kind:'task',id:task.id},'fixture:partial-clues').flags.includes(puzzle.reward));
});

test('an aligned but unclaimed restored board earns its reward through real actions',()=>{
 const puzzle:Puzzle={id:'restore',kind:'gears',title:'restore',instructions:'',reward:'aligned',size:3,initial:[0],target:[1],toggles:[[0]],hints:[]};
 const level:Level={...fixture,nodes:[{id:'a',x:0,y:0,z:0,puzzle:puzzle.id}],edges:[],puzzles:[puzzle],tasks:[{id:'align',label:'align',required:true,flags:[puzzle.reward]}]};
 const state={...initialState(level),puzzles:{[puzzle.id]:[1]}};
 const end=follow(level,state,{kind:'task',id:'align'},'fixture:restored-alignment');assert.ok(end.flags.includes(puzzle.reward));assert.deepEqual(puzzleState(puzzle,end),[1]);
});

test('record reproducible guidance performance and coverage',()=>{
 assert.ok(measurements.length>=62);assert.equal(new Set(levels.flatMap(l=>l.puzzles??[]).map(p=>p.kind)).size,6);
 mkdirSync('artifacts',{recursive:true});writeFileSync('artifacts/guidance-validation.json',JSON.stringify({schema:1,method:'Real core actions; main journeys replan after every single tile, puzzle cases disturb controls before following the guide. Timings are local measurements, not a frame-rate promise.',measurements},null,2));
});
