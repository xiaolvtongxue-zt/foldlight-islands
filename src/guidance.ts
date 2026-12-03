import type { Level, Mode, Puzzle } from './types';
import { canFinish, enter, interact, isTileVisible, neighbors, taskComplete, toggle, type GameState } from './logic';
import { applyPuzzleMove, puzzleState, solvePuzzle } from './puzzles';

export type GuideTarget={kind:'main'}|{kind:'task';id:string}|{kind:'discovery'};
export type GuideStep=
 |{kind:'move';path:string[];destination:string;title:string;detail:string}
 |{kind:'fold';mode:Mode;title:string;detail:string}
 |{kind:'interact';node:string;title:string;detail:string}
 |{kind:'puzzle';node:string;puzzleId:string;index:number;title:string;detail:string}
 |{kind:'complete'|'unavailable';title:string;detail:string};
type Action={kind:'move';node:string}|{kind:'fold'}|{kind:'interact'}|{kind:'puzzle';puzzleId:string;index:number};
type Macro=Action|{kind:'solve';puzzleId:string;indices:number[]};
type Objective={label:string;flags:string[];done:(state:GameState)=>boolean};
type CachedPlan={actions:Action[];offset:number;label:string};
type Metadata={identity:number;flags:Set<string>;collectibles:Set<string>;clues:Set<string>;secrets:Set<string>;plans:Map<string,CachedPlan>};
const metadata=new WeakMap<Level,Metadata>();
let identity=0;
function model(level:Level):Metadata {
 const cached=metadata.get(level);if(cached)return cached;
 const flags=new Set(level.requiredFlags),collectibles=new Set<string>(),clues=new Set<string>(),secrets=new Set<string>();
 for(const task of level.tasks){task.flags.forEach(f=>flags.add(f));if(task.hiddenUntil){flags.add(task.hiddenUntil);secrets.add(task.hiddenUntil);}}
 for(const gate of level.gates??[])[...(gate.requires??[]),...(gate.forbids??[])].forEach(f=>flags.add(f));
 for(const island of level.islands)if(island.hiddenUntil){secrets.add(island.hiddenUntil);flags.add(island.hiddenUntil);}
 for(const tile of level.nodes){
  if(tile.hiddenUntil){secrets.add(tile.hiddenUntil);flags.add(tile.hiddenUntil);}
  if(tile.collect){collectibles.add(tile.collect);flags.add(tile.collect);flags.add(`found:${tile.collect}`);}
  if(tile.clue)clues.add(tile.clue.id);
  const action=tile.interaction;if(!action)continue;
  [...(action.requires??[]),...(action.consumes??[])].forEach(f=>flags.add(f));
  if(action.toggle)flags.add(action.toggle);if(action.reveal){flags.add(action.reveal);secrets.add(action.reveal);}
 }
 for(const puzzle of level.puzzles??[])flags.add(puzzle.reward);
 const result={identity:++identity,flags,collectibles,clues,secrets,plans:new Map<string,CachedPlan>()};metadata.set(level,result);return result;
}
const sorted=(values:readonly string[],allowed:Set<string>)=>[...new Set(values.filter(v=>allowed.has(v)))].sort();
/** Stable across animation, counters and collection history that cannot affect a route.
 * Level definitions are immutable. Different Level objects have separate caches.
 */
export function guidanceStateKey(level:Level,state:GameState,target:GuideTarget={kind:'main'}):string {
 const m=model(level);
 return JSON.stringify([m.identity,target.kind,target.kind==='task'?target.id:null,state.node,state.mode,state.key,state.won,
  sorted(state.flags,m.flags),sorted(state.collected,m.collectibles),state.runeProgress,
  (level.puzzles??[]).filter(p=>!state.flags.includes(p.reward)).map(p=>[p.id,puzzleState(p,state)]),sorted(state.clues??[],m.clues)]);
}
const unavailable=(detail:string):GuideStep=>({kind:'unavailable',title:'暂时无法规划',detail});
const complete=(detail:string):GuideStep=>({kind:'complete',title:'引导目标已完成',detail});
function objective(level:Level,state:GameState,target:GuideTarget):Objective|GuideStep {
 if(target.kind==='task'){
  const task=level.tasks.find(t=>t.id===target.id);
  if(!task)return unavailable('这个任务不存在，请重新选择任务。');
  if(task.hiddenUntil&&!state.flags.includes(task.hiddenUntil))return unavailable('这个任务尚未发现，请先探索当前可见的海域。');
  if(taskComplete(task,state))return complete(task.label);
  return {label:task.label,flags:task.flags,done:s=>taskComplete(task,s)};
 }
 if(target.kind==='discovery'){
  const missing=[...model(level).secrets].filter(flag=>!state.flags.includes(flag));
  if(!missing.length)return complete('本章的图外区域已经全部发现。');
  return {label:'寻找可见环境中的调查线索',flags:missing,done:s=>missing.some(flag=>s.flags.includes(flag))};
 }
 if(target.kind!=='main')return unavailable('无法识别这个引导目标，请重新选择。');
 if(state.won||canFinish(level,state))return complete('本章灯塔的主线旅程已经完成。');
 const task=level.tasks.find(t=>t.required&&(!t.hiddenUntil||state.flags.includes(t.hiddenUntil))&&!taskComplete(t,state));
 return task?{label:task.label,flags:task.flags,done:s=>taskComplete(task,s)}:
  {label:'带着灯芯，在 3D 中抵达灯塔',flags:['key',...level.requiredFlags],done:s=>canFinish(level,s)||s.won};
}
/** Backward flag dependencies exclude unrelated dialogue and optional quests.
 * All currently visible gates remain in the closure, including reversible ones.
 */
function neededFlags(level:Level,state:GameState,goal:Objective):Set<string> {
 const needed=new Set(goal.flags);
 for(const gate of level.gates??[])if(gate.edge.every(id=>isTileVisible(level,state,id)))
  [...(gate.requires??[]),...(gate.forbids??[])].forEach(flag=>needed.add(flag));
 let changed=true;
 while(changed){changed=false;for(const tile of level.nodes){const a=tile.interaction;if(!a)continue;
  if([...(a.grants??[]),a.toggle,a.reveal].some(f=>!!f&&needed.has(f)))for(const flag of a.requires??[])if(!needed.has(flag)){needed.add(flag);changed=true;}
 }}
 return needed;
}
function apply(level:Level,state:GameState,action:Macro):GameState {
 if(action.kind==='move')return enter(level,state,action.node);
 if(action.kind==='fold')return toggle(state);
 if(action.kind==='interact')return interact(level,state).state;
 if(action.kind==='puzzle')return applyPuzzleMove(level,state,action.puzzleId,action.index);
 let next=state;for(const index of action.indices)next=applyPuzzleMove(level,next,action.puzzleId,index);return next;
}
function puzzleMoves(level:Level,state:GameState,puzzle:Puzzle):number[]|null {
 const moves=solvePuzzle(puzzle,puzzleState(puzzle,state));if(moves?.length||moves===null)return moves;
 // A restored board can be aligned without a reward flag. Re-enter the winning
 // arrangement through real controls instead of injecting the missing reward.
 const cycle=puzzle.kind==='circuit'?2:puzzle.kind==='gears'?puzzle.size:puzzle.kind==='pipes'?4:puzzle.kind==='code'?(puzzle.symbols?.length??10):3;
 for(let index=0;index<puzzle.initial.length;index++){let next=state;const clicks:number[]=[];
  for(let i=0;i<cycle;i++){const moved=applyPuzzleMove(level,next,puzzle.id,index);if(moved===next)break;next=moved;clicks.push(index);if(next.flags.includes(puzzle.reward))return clicks;}
 }
 return null;
}
function search(level:Level,start:GameState,target:GuideTarget,goal:Objective):Action[]|null {
 const needed=neededFlags(level,start,goal),secrets=model(level).secrets;
 const relevantItems=new Set(level.nodes.filter(t=>t.collect&&(needed.has(t.collect)||needed.has(`found:${t.collect}`))).map(t=>t.collect!));
 const key=(s:GameState)=>JSON.stringify([s.node,s.mode,s.key,s.won,sorted(s.flags,needed),sorted(s.collected,relevantItems),s.runeProgress]);
 const queue=[{state:start,parent:-1,action:null as Macro|null}],seen=new Set([key(start)]);
 const add=(state:GameState,parent:number,action:Macro)=>{const k=key(state);if(!seen.has(k)){seen.add(k);queue.push({state,parent,action});}};
 for(let i=0;i<queue.length&&i<60000;i++){
  const entry=queue[i],s=entry.state;
  if(goal.done(s)){
   const result:Macro[]=[];for(let j=i;queue[j].parent>=0;j=queue[j].parent)result.push(queue[j].action!);
   return result.reverse().flatMap(a=>a.kind==='solve'?a.indices.map(index=>({kind:'puzzle' as const,puzzleId:a.puzzleId,index})):[a]);
  }
  if(s.won)continue;
  const tile=level.nodes.find(t=>t.id===s.node)!;
  const puzzle=level.puzzles?.find(p=>p.id===tile.puzzle);
  if(puzzle&&s.mode==='3d'&&needed.has(puzzle.reward)&&!s.flags.includes(puzzle.reward)){
   const indices=puzzleMoves(level,s,puzzle);if(indices?.length){const action:Macro={kind:'solve',puzzleId:puzzle.id,indices};add(apply(level,s,action),i,action);}
  }
  const action=tile.interaction;
  if(action&&[...(action.grants??[]),action.toggle,action.reveal].some(f=>!!f&&needed.has(f))){
   const result=interact(level,s);
   const reveals=[...secrets].some(flag=>!s.flags.includes(flag)&&result.state.flags.includes(flag));
   if(result.changed&&(target.kind==='discovery'||!reveals))add(result.state,i,{kind:'interact'});
  }
  for(const id of neighbors(level,s))add(enter(level,s,id),i,{kind:'move',node:id});
  add(toggle(s),i,{kind:'fold'});
 }
 return null;
}
function remember(level:Level,state:GameState,target:GuideTarget,actions:Action[],label:string){
 const plans=model(level).plans;let next=state;
 for(let offset=0;offset<actions.length;offset++){
  plans.set(guidanceStateKey(level,next,target),{actions,offset,label});
  next=apply(level,next,actions[offset]);
 }
 while(plans.size>1024)plans.delete(plans.keys().next().value!);
}
function describe(level:Level,state:GameState,plan:CachedPlan):GuideStep {
 const action=plan.actions[plan.offset],tile=level.nodes.find(t=>t.id===state.node)!;
 if(action.kind==='move'){
  const path:string[]=[];let next=state;
  for(let i=plan.offset;i<plan.actions.length;i++){
   const a=plan.actions[i];if(a.kind!=='move'||!neighbors(level,next).includes(a.node)||!isTileVisible(level,state,a.node))break;
   // Keep one segment usable by the current-mode pathfinder. Automatic pickup
   // can open a gate, so let the next state refresh the route at that pickup.
   if(!neighbors(level,state,next.node).includes(a.node))break;
   path.push(a.node);const moved=enter(level,next,a.node);
   const changed=moved.key!==next.key||moved.flags.join('|')!==next.flags.join('|');next=moved;if(changed||next.won)break;
  }
  if(!path.length)return unavailable('路线条件已经变化，请重新选择目标。');
  const destination=path.at(-1)!,end=level.nodes.find(t=>t.id===destination)!;
  return {kind:'move',path,destination,title:`沿${state.mode==='3d'?'立体':'平面'}石径前进 ${path.length} 步`,detail:`前往${end.label??'下一处石板'}。${plan.label}`};
 }
 if(action.kind==='fold'){
  const observing=plan.actions[plan.offset+1]?.kind==='interact'&&tile.interaction?.allowedMode==='2d';
  return {kind:'fold',mode:state.mode==='3d'?'2d':'3d',title:state.mode==='3d'?'折成 2D':'展开 3D',detail:state.mode==='3d'?(observing?'按空格或维度按钮，从平面观察这里的环境线索。':'按空格或维度按钮，让当前投影通路相接。'):'按空格或维度按钮，继续走向纵深，或在当前地点操作装置。'};
 }
 if(action.kind==='interact')return {kind:'interact',node:state.node,title:tile.interaction?.title??'阅读线索',detail:`就在这里按 E 或互动按钮。${plan.label}`};
 const puzzle=level.puzzles!.find(p=>p.id===action.puzzleId)!;
 const notes=level.nodes.filter(t=>t.clue&&puzzle.clueIds?.includes(t.clue.id)&&state.clues?.includes(t.clue.id));
 const noun={circuit:'格开关',mirrors:'面镜片',code:'枚旋钮',gears:'组齿轮',balance:'个砝码',pipes:'段管道'}[puzzle.kind];
 return {kind:'puzzle',node:state.node,puzzleId:puzzle.id,index:action.index,title:`${puzzle.title}：操作第 ${action.index+1} ${noun}`,detail:`${notes.length?`先对照已读笔记《${notes[0].clue!.title}》。`:''}按 E 打开面板，操作标记的控件一次；随后会根据新局面更新引导。`};
}

/** Call on semantic state changes, never from the render loop. Cached plans
 * include real intermediate puzzle clicks and every walking suffix; deviations
 * cannot reuse a plan unless all planning inputs still agree.
 */
export function planGuidance(level:Level,state:GameState,target:GuideTarget={kind:'main'}):GuideStep {
 if(!isTileVisible(level,state,state.node))return unavailable('当前位置无效或尚未发现，无法从这里规划路线。');
 const goal=objective(level,state,target);if('kind' in goal)return goal;
 if(state.won)return unavailable('这一章已结算。先选择继续探索，再为支线或发现目标开启引导。');
 const k=guidanceStateKey(level,state,target),plans=model(level).plans,cached=plans.get(k);
 if(cached)return describe(level,state,cached);
 const actions=search(level,state,target,goal);
 if(!actions?.length)return unavailable('当前条件下没有找到可执行路线。可检查未完成机关，或复原无法继续的机关布局后重试。');
 remember(level,state,target,actions,goal.label);
 return describe(level,state,plans.get(k)??{actions,offset:0,label:goal.label});
}
