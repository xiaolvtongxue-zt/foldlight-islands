import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { levels } from '../src/levels';
import { initialState,neighbors,enter,toggle,route,interact,canFinish,taskComplete,getHint,isTileVisible,isEdgeOpen,getObjective,type GameState } from '../src/logic';
import type { Level } from '../src/types';
import { puzzleState,applyPuzzleMove,solvePuzzle } from '../src/puzzles';
type Action={type:'move';node:string}|{type:'fold'}|{type:'interact'}|{type:'solve';puzzleId:string;moves:number[]};
// Keep every condition read by navigation, inventory, tasks or devices. Terminal
// dialogue acknowledgements affect only repeat text, so they are cosmetic just
// like the journal; multiplying those booleans cannot expose a new quest state.
const flagCache=new WeakMap<Level,Set<string>>();
function relevantFlags(l:Level):Set<string>{
 let flags=flagCache.get(l);if(flags)return flags;
 flags=new Set(l.requiredFlags);
 for(const task of l.tasks){task.flags.forEach(f=>flags!.add(f));if(task.hiddenUntil)flags.add(task.hiddenUntil);}
 for(const gate of l.gates??[])[...(gate.requires??[]),...(gate.forbids??[])].forEach(f=>flags!.add(f));
 for(const puzzle of l.puzzles??[])flags.add(puzzle.reward);
 for(const tile of l.nodes){
  if(tile.hiddenUntil)flags.add(tile.hiddenUntil);
  if(tile.collect){flags.add(tile.collect);flags.add(`found:${tile.collect}`);}
  const a=tile.interaction;if(!a)continue;
  [...(a.requires??[]),...(a.consumes??[])].forEach(f=>flags!.add(f));
  if(a.toggle)flags.add(a.toggle);if(a.reveal)flags.add(a.reveal);
  if(a.requires?.length||a.consumes?.length||a.toggle||a.rune||a.reveal)(a.grants??[]).forEach(f=>flags!.add(f));
 }
 flagCache.set(l,flags);return flags;
}
const key=(l:Level,s:GameState)=>JSON.stringify([s.node,s.mode,s.key,s.flags.filter(f=>relevantFlags(l).has(f)).sort(),s.collected.slice().sort(),s.runeProgress,s.won]);
function apply(l:Level,s:GameState,a:Action):GameState {
 let next=s;
 if(a.type==='move')next=enter(l,s,a.node);else if(a.type==='interact')next=interact(l,s).state;else if(a.type==='fold')next=toggle(s);
 else for(const index of a.moves)next=applyPuzzleMove(l,next,a.puzzleId,index);
 return canFinish(l,next)?{...next,won:true}:next;
}
function actions(l:Level,s:GameState,fold=true):Action[]{
 if(s.won)return [];
 const tile=l.nodes.find(t=>t.id===s.node),result:Action[]=[...neighbors(l,s).map(node=>({type:'move' as const,node})),...(interact(l,s).changed&&(!tile?.clue||interact(l,s).state.flags.join('|')!==s.flags.join('|')||interact(l,s).state.runeProgress!==s.runeProgress)?[{type:'interact' as const}]:[]),...(fold?[{type:'fold' as const}]:[])];
 const p=l.puzzles?.find(p=>p.id===tile?.puzzle);
 if(p&&s.mode==='3d'&&!s.flags.includes(p.reward)){const moves=solvePuzzle(p,puzzleState(p,s));if(moves?.length)result.push({type:'solve',puzzleId:p.id,moves});}
 return result;
}
function expand(actions:Action[]){return actions.flatMap(a=>a.type==='solve'?a.moves.map(index=>({type:'puzzle' as const,puzzleId:a.puzzleId,index})):[a]);}
function path(l:Level,start:GameState,target:(s:GameState)=>boolean,allowWin=true):{state:GameState;actions:Action[]}|null {
 const q=[{s:start,parent:-1,a:null as Action|null}],seen=new Set([key(l,start)]);
 for(let i=0;i<q.length;i++){const entry=q[i];if(target(entry.s)){const result:Action[]=[];for(let j=i;q[j].parent>=0;j=q[j].parent)result.push(q[j].a!);return {state:entry.s,actions:result.reverse()};}
  for(const a of actions(l,entry.s)){const s=apply(l,entry.s,a);if(!allowWin&&s.won)continue;const k=key(l,s);if(!seen.has(k)){seen.add(k);q.push({s,parent:i,a});}}
  assert.ok(q.length<160000,`state search unexpectedly large: ${l.title}`);
 }return null;
}
const reports:unknown[]=[];
const lockedPuzzleClueChecks:{level:number;puzzleId:string;exploredStates:number;clues:{id:string;node:string;readIn3D:boolean;steps:number}[]}[]=[];
for(const l of levels){
 test(`${l.title}: authored geometry and task contracts`,()=>{
  assert.ok(l.nodes.length>=80&&l.nodes.length<=160);assert.ok(l.islands.length>=5&&l.islands.length<=9);
  assert.equal(new Set(l.nodes.map(n=>n.id)).size,l.nodes.length);assert.equal(new Set(l.nodes.map(n=>[n.x,n.y,n.z].join(','))).size,l.nodes.length);
  assert.ok(l.tasks.filter(t=>t.required).length>=2&&l.tasks.filter(t=>t.required).length<=8);assert.ok(l.tasks.filter(t=>!t.required).length>=1);
  assert.ok(l.nodes.filter(n=>n.kind==='memory').length>=2);
  for(const [a,b] of [...l.edges,...l.foldEdges])assert.ok(l.nodes.some(n=>n.id===a)&&l.nodes.some(n=>n.id===b));
  for(const [a,b] of l.foldEdges){const p=l.nodes.find(n=>n.id===a)!,q=l.nodes.find(n=>n.id===b)!;assert.equal(p.y,q.y);assert.equal(Math.abs(p.x-q.x),1.5);assert.ok(Math.abs(p.z-q.z)>1.5);}
  for(const [a,b] of l.edges){const p=l.nodes.find(n=>n.id===a)!,q=l.nodes.find(n=>n.id===b)!;assert.equal(Math.abs(p.x-q.x)+Math.abs(p.z-q.z),1.5);assert.ok(Math.abs(p.y-q.y)<=.5);}
 });
 test(`${l.title}: exhaustive quest states are solvable, all nodes reachable, no stranded states`,()=>{
  const start=initialState(l),q=[start],ids=new Map([[key(l,start),0]]),reverse:number[][]=[[]],parents=[-1],via:(Action|null)[]=[null];
  const visitedNodes=new Set<string>(),winners:number[]=[];
  for(let i=0;i<q.length;i++){
   const s=q[i];visitedNodes.add(s.node);if(s.won)winners.push(i);
   for(const a of actions(l,s)){const v=apply(l,s,a),k=key(l,v);let next=ids.get(k);if(next===undefined){next=q.length;ids.set(k,next);q.push(v);reverse.push([]);parents.push(i);via.push(a);}reverse[next].push(i);}
   assert.ok(q.length<400000,`${l.title} state space overflow`);
  }
  assert.ok(winners.length>0);assert.equal(visitedNodes.size,l.nodes.length);
  const reversible=new Set<number>(),back:number[]=[];
  q.forEach((s,i)=>{if(s.node===l.start){reversible.add(i);back.push(i);}});
  for(let i=0;i<back.length;i++)for(const previous of reverse[back[i]])if(!reversible.has(previous)){reversible.add(previous);back.push(previous);}
  q.forEach((s,i)=>{if(!s.won)assert.ok(reversible.has(i),`Cannot return to start from ${s.node}: ${s.flags.join(',')}`);});
  // Returning to a start-position state does not prove it can still win after a
  // consumed item or irreversible action. Seed the reverse closure at actual wins.
  const winningClosure=new Set(winners),winningQueue=[...winners];
  for(let i=0;i<winningQueue.length;i++)for(const previous of reverse[winningQueue[i]])if(!winningClosure.has(previous)){winningClosure.add(previous);winningQueue.push(previous);}
  q.forEach((s,i)=>assert.ok(winningClosure.has(i),`No winning continuation from ${s.node}: ${s.flags.join(',')}`));
  assert.equal(winningClosure.size,q.length,'Every reachable abstract quest state must have a real winning continuation.');
  const main:Action[]=[];for(let i=winners[0];parents[i]>=0;i=parents[i])main.push(via[i]!);main.reverse();
  let current=initialState(l);const completionist:Action[]=[];
  for(const task of l.tasks.filter(t=>t.required)){if(taskComplete(task,current))continue;const found=path(l,current,s=>taskComplete(task,s),false);assert.ok(found,task.label);completionist.push(...found.actions);current=found.state;}
  const secretFlags=[...new Set(l.nodes.map(t=>t.hiddenUntil).filter((f):f is string=>!!f))];
  for(const flag of secretFlags){if(current.flags.includes(flag))continue;const found=path(l,current,s=>s.flags.includes(flag),false);assert.ok(found,`Undiscoverable secret: ${flag}`);completionist.push(...found.actions);current=found.state;}
  for(const task of l.tasks.filter(t=>!t.required)){const found=path(l,current,s=>taskComplete(task,s),false);assert.ok(found,task.label);completionist.push(...found.actions);current=found.state;}
  for(const tile of l.nodes.filter(t=>t.collect)){if(current.collected.includes(tile.collect!))continue;const found=path(l,current,s=>s.collected.includes(tile.collect!),false);assert.ok(found,`Uncollectible relic/item: ${tile.id}`);completionist.push(...found.actions);current=found.state;}
  for(const memory of l.nodes.filter(t=>t.kind==='memory')){if(current.memories.includes(memory.id))continue;const found=path(l,current,s=>s.node===memory.id,false);assert.ok(found,memory.id);completionist.push(...found.actions);current=found.state;}
  for(const tile of l.nodes.filter(t=>t.clue)){if(current.clues?.includes(tile.clue!.id))continue;const found=path(l,current,s=>s.node===tile.id&&s.mode==='3d',false);assert.ok(found,tile.id);completionist.push(...found.actions);current=found.state;const reading=interact(l,current);assert.ok(reading.changed);completionist.push({type:'interact'});current=reading.state;}
  const finish=path(l,current,s=>s.won);assert.ok(finish);completionist.push(...finish.actions);current=finish.state;
  assert.ok(secretFlags.every(flag=>current.flags.includes(flag)));assert.ok(l.nodes.filter(t=>t.collect).every(t=>current.collected.includes(t.collect!)));
  assert.equal(current.memories.length,l.nodes.filter(n=>n.kind==='memory').length);assert.ok(l.tasks.every(t=>taskComplete(t,current)));
  const t0=performance.now(),hint=getHint(l,initialState(l),2),hintMs=performance.now()-t0;assert.ok(hint.length>0);assert.ok(hintMs<1000,`Hint blocks input for ${hintMs}ms`);
  reports.push({level:l.id,title:l.title,nodeCount:l.nodes.length,islands:l.islands.length,secretFlags,allCollectibles:current.collected,questStates:q.length,winningStates:winners.length,winReachableStates:winningClosure.size,main:expand(main),completionist:expand(completionist),hintMs:Math.round(hintMs*10)/10,final:current});
 });
 test(`${l.title}: both dimensions required; no arbitrary jumps`,()=>{
  for(const mode of ['3d','2d'] as const){const s={...initialState(l),mode};const queue=[s],seen=new Set([key(l,s)]);let won=false;
   for(let i=0;i<queue.length;i++){if(queue[i].won)won=true;for(const a of actions(l,queue[i],false)){const v=apply(l,queue[i],a),k=key(l,v);if(!seen.has(k)){seen.add(k);queue.push(v);}}}assert.equal(won,false,mode);
  }
  const s=initialState(l);assert.equal(route(l,s,l.goal),null);assert.equal(enter(l,s,l.goal),s);
 });
}
test('ordinary interaction is 3D-only and completed deliveries remain completed',()=>{
 const l=levels.find(l=>l.nodes.some(t=>t.interaction?.grants?.length&&!t.interaction.toggle&&!t.interaction.rune&&(!t.interaction.allowedMode||t.interaction.allowedMode==='3d')))!;
 const node=l.nodes.find(t=>t.interaction?.grants?.length&&!t.interaction.toggle&&!t.interaction.rune&&(!t.interaction.allowedMode||t.interaction.allowedMode==='3d'))!;
 const flat={...initialState(l),node:node.id,mode:'2d' as const,key:true,flags:[...(node.interaction!.requires??[])]};assert.equal(interact(l,flat).changed,false);
 const first=interact(l,{...flat,mode:'3d'});assert.equal(first.changed,true);assert.equal(interact(l,first.state).changed,false);
});
for(const l of levels)for(const puzzle of (l.puzzles??[]).filter(p=>p.kind==='code')){
 test(`${l.title} / ${puzzle.title}: every required clue can be read before solving its own lock`,()=>{
  const wanted=new Set(puzzle.clueIds??[]);assert.ok(wanted.size>=4);
  const q=[{s:initialState(l),steps:0}],seen=new Set([key(l,q[0].s)]),found=new Map<string,{id:string;node:string;readIn3D:boolean;steps:number}>();
  let explored=0;
  for(let i=0;i<q.length&&found.size<wanted.size;i++){
   const {s,steps}=q[i];explored++;assert.ok(!s.flags.includes(puzzle.reward),'The lock under review must stay unsolved throughout the search.');
   const tile=l.nodes.find(t=>t.id===s.node)!;
   if(s.mode==='3d'&&tile.clue&&wanted.has(tile.clue.id)&&!found.has(tile.clue.id)){
    const reading=interact(l,s);assert.ok(reading.state.clues?.includes(tile.clue.id));assert.ok(reading.changed);
    found.set(tile.clue.id,{id:tile.clue.id,node:tile.id,readIn3D:true,steps:steps+1});
   }
   for(const action of actions(l,s)){
    if(action.type==='solve'&&action.puzzleId===puzzle.id)continue;
    const next=apply(l,s,action);if(next.flags.includes(puzzle.reward))continue;
    const k=key(l,next);if(!seen.has(k)){seen.add(k);q.push({s:next,steps:steps+(action.type==='solve'?action.moves.length:1)});}
   }
   assert.ok(q.length<160000,'Locked-clue reachability search exceeded the authored task-state budget.');
  }
  assert.deepEqual([...found.keys()].sort(),[...wanted].sort(),`Some clues are behind their own lock: ${[...wanted].filter(id=>!found.has(id)).join(', ')}`);
  lockedPuzzleClueChecks.push({level:l.id,puzzleId:puzzle.id,exploredStates:explored,clues:[...found.values()]});
 });
}
for(const l of levels)test(`${l.title}: main journey remains completable without revealing any optional region`,()=>{
 const secrets=new Set(l.nodes.map(t=>t.hiddenUntil).filter((f):f is string=>!!f));
 const queue=[initialState(l)],seen=new Set([key(l,queue[0])]);let won=false;
 for(let i=0;i<queue.length;i++){const s=queue[i];if(s.won){won=true;break;}for(const a of actions(l,s)){const next=apply(l,s,a);if(next.flags.some(f=>secrets.has(f)))continue;const k=key(l,next);if(!seen.has(k)){seen.add(k);queue.push(next);}}}
 assert.ok(won,'An optional hidden-area reward must not be necessary for the main ending.');
});
test('undiscovered regions are excluded from navigation and advertised objectives',()=>{
 for(const l of levels){const s=initialState(l),hidden=l.nodes.filter(t=>t.hiddenUntil);assert.ok(hidden.length>=5,`${l.title} needs an authored hidden area`);
  for(const tile of hidden){assert.equal(isTileVisible(l,s,tile.id),false);assert.equal(route(l,s,tile.id),null);for(const [a,b] of [...l.edges,...l.foldEdges])if(a===tile.id||b===tile.id)assert.equal(isEdgeOpen(l,s,a,b),false);}
  for(const task of l.tasks.filter(t=>t.hiddenUntil))assert.ok(!getObjective(l,s).includes(task.label));
 }
});
test('write reproducible browser QA action sequences',()=>{mkdirSync('artifacts',{recursive:true});writeFileSync('artifacts/v4-solutions.json',JSON.stringify({schema:1,notes:'Actions use only normal game transitions. Main is shortest in the macro task graph, with each puzzle macro expanded to verified real clicks. Completionist includes every secret discovery, collectible/relic, optional task, memory and clue. The reverse graph is seeded with actual winning states and proves all reachable abstract quest states can still win; a separate reverse closure checks return to the start position. Puzzle microstates are not multiplied into the world graph: each macro executes the real verified click sequence, while puzzles.test.ts independently enumerates circuit and gear reachability, mirror orientations, code candidates, cargo assignments and physical pipe orientations and verifies recovery/reset. Pipe solutions require a sealed inlet-connected component that reaches its receiver; dry spare pipes do not carry water. Each code puzzle additionally has a dedicated search with its own solving macro/reward disabled, proving every listed clue is reachable and readable in 3D before that lock is solved. Cosmetic memory/clue history and terminal dialogue acknowledgements are omitted from the quest graph key because they do not gate navigation, inventory, task conditions or devices. Every flag read by those systems, every collected item and every secret-discovery flag is retained.',levels:reports,lockedPuzzleClueChecks},null,2));assert.equal(reports.length,8);assert.equal(lockedPuzzleClueChecks.length,5);});
