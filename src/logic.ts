import type { Level, Mode, Task } from './types';
import { applyPuzzleMove, puzzleState, solvePuzzle } from './puzzles';
export interface GameState {
  node:string; mode:Mode; key:boolean; switched:boolean; memories:string[]; moves:number; folds:number; won:boolean;
  flags:string[]; collected:string[]; runeProgress:number; interactions:number; puzzles?:Record<string,number[]>; clues?:string[];
}
export const initialState=(l:Level):GameState=>({node:l.start,mode:'3d',key:false,switched:false,memories:[],moves:0,folds:0,won:false,flags:[],collected:[],runeProgress:0,interactions:0,puzzles:{},clues:[]});
const graphCache=new WeakMap<Level,Map<string,{id:string;flat:boolean;fold:boolean}[]>>();
function graph(l:Level){let g=graphCache.get(l);if(g)return g;g=new Map(l.nodes.map(t=>[t.id,[]]));const tiles=new Map(l.nodes.map(t=>[t.id,t]));for(const [links,fold] of [[l.edges,false],[l.foldEdges,true]] as const)for(const [a,b] of links){const flat=Math.abs(tiles.get(a)!.x-tiles.get(b)!.x)>.1;g.get(a)!.push({id:b,flat,fold});g.get(b)!.push({id:a,flat,fold});}graphCache.set(l,g);return g;}
const has=(s:GameState,flags:string[]=[])=>flags.every(f=>s.flags.includes(f));
export const taskComplete=(task:Task,s:GameState)=>has(s,task.flags);
export const canFinish=(l:Level,s:GameState)=>isTileVisible(l,s,l.goal)&&s.node===l.goal&&s.mode==='3d'&&s.key&&has(s,l.requiredFlags);
export function isTileVisible(l:Level,s:GameState,id:string):boolean {
 const tile=l.nodes.find(t=>t.id===id);return !!tile&&(!tile.hiddenUntil||s.flags.includes(tile.hiddenUntil));
}
const permanentCache=new WeakMap<Level,Set<string>>();
function permanentFlags(l:Level):Set<string>{let flags=permanentCache.get(l);if(!flags){flags=new Set([...l.nodes.map(t=>t.hiddenUntil),...l.nodes.map(t=>t.interaction?.reveal),...l.islands.map(i=>i.hiddenUntil),...l.tasks.map(t=>t.hiddenUntil)].filter((f):f is string=>!!f));permanentCache.set(l,flags);}return flags;}
export function isEdgeOpen(l:Level,s:GameState,a:string,b:string):boolean {
  if(!isTileVisible(l,s,a)||!isTileVisible(l,s,b))return false;
  return (l.gates??[]).filter(g=>(g.edge[0]===a&&g.edge[1]===b)||(g.edge[0]===b&&g.edge[1]===a))
    .every(g=>has(s,g.requires)&&!(g.forbids??[]).some(f=>s.flags.includes(f)));
}
export function neighbors(l:Level,s:GameState,id=s.node):string[] {
  return (graph(l).get(id)??[]).filter(e=>(e.fold?s.mode==='2d':s.mode==='3d'||e.flat)&&isEdgeOpen(l,s,id,e.id)).map(e=>e.id);
}
export function route(l:Level,s:GameState,target:string):string[]|null {
  if(!isTileVisible(l,s,s.node)||!isTileVisible(l,s,target))return null;
  const queue:string[][]=[[s.node]],seen=new Set([s.node]);
  for(let i=0;i<queue.length;i++){const path=queue[i],last=path.at(-1)!;if(last===target)return path.slice(1);for(const id of neighbors(l,s,last))if(!seen.has(id)){seen.add(id);queue.push([...path,id]);}}
  return null;
}
export function enter(l:Level,s:GameState,id:string):GameState {
  if(s.won||!neighbors(l,s).includes(id))return s;
  const t=l.nodes.find(n=>n.id===id)!;
  const next={...s,node:id,moves:s.moves+1,memories:[...s.memories],flags:[...s.flags],collected:[...s.collected]};
  if(t.kind==='key'){next.key=true;if(!next.flags.includes('key'))next.flags.push('key');}
  if(t.kind==='memory'&&!next.memories.includes(id))next.memories.push(id);
  if(t.collect&&!next.collected.includes(t.collect)){next.collected.push(t.collect);next.flags.push(t.collect,`found:${t.collect}`);}
  next.flags=[...new Set(next.flags)];next.won=canFinish(l,next);return next;
}
export function toggle(s:GameState):GameState {return s.won?s:{...s,mode:s.mode==='3d'?'2d':'3d',folds:s.folds+1};}
export function interact(l:Level,s:GameState):{state:GameState;message:string;changed:boolean} {
  const tile=l.nodes.find(t=>t.id===s.node),action=tile?.interaction;
  const noChange=(message:string)=>({state:s,message,changed:false});
  if(s.won)return noChange('这一章的灯已经点亮。可以继续远航，或重新探索。');
  if(!isTileVisible(l,s,s.node))return noChange('这片区域还未被发现。');
  const allowed=action?.allowedMode??'3d';
  if(allowed!=='either'&&s.mode!==allowed)return noChange(allowed==='2d'?'这处轮廓需要在 2D 中观察。先把世界折成平面。':'先展开 3D，才能与人物和机关互动。');
  let current=s,note='';
  if(tile?.clue){
    note=`${tile.clue.title}：${tile.clue.text}`;
    if(!s.clues?.includes(tile.clue.id))current={...s,clues:[...(s.clues??[]),tile.clue.id],interactions:s.interactions+1};
  }
  const finish=(message:string)=>({state:current,message,changed:current!==s});
  if(tile?.puzzle)return finish('按 E 打开机关面板；观察结构与已收集的线索，再尝试你的解法。');
  if(!action)return finish(note?(current!==s?'已记入手册 · ':'')+note:'这里没有需要操作的机关。继续寻找灯芯、信使或有标记的装置。');
  const grants=[...(action.grants??[]),...(action.reveal?[action.reveal]:[])];
  if(!action.toggle&&!action.rune&&grants.length&&has(current,grants))return finish(`已完成：${action.title}。可以继续探索其他岛屿。`);
  if(!has(current,action.requires))return finish(action.text);
  const next={...current,flags:[...current.flags],collected:[...current.collected],memories:[...current.memories],interactions:current.interactions+(current===s?1:0)};
  let message=action.success??`已完成：${action.title}。相关通路已更新。`;
  if(action.rune){
    const order=l.runeOrder??[];
    if(!order.length)return finish('石碑没有记录可辨认的顺序。');
    if(grants.length&&has(current,grants))return finish('星图已经对齐，无需再次输入。');
    if(action.rune!==order[current.runeProgress]){next.runeProgress=0;return {state:next,message:'顺序未对齐，星图回到起点。碑文提示：月 → 潮 → 日。',changed:true};}
    next.runeProgress=current.runeProgress+1;
    if(next.runeProgress<order.length)return {state:next,message:`符文回应了你（${next.runeProgress} / ${order.length}）。继续寻找下一座石碑。`,changed:true};
    message='月、潮、日依次亮起。星图已对齐，通往灯塔的投影桥苏醒了。';
  }
  const permanent=permanentFlags(l);
  for(const flag of action.consumes??[])if(!permanent.has(flag))next.flags=next.flags.filter(f=>f!==flag);
  for(const flag of grants)if(!next.flags.includes(flag))next.flags.push(flag);
  if(action.toggle){const on=!next.flags.includes(action.toggle);if(!permanent.has(action.toggle))next.flags=next.flags.filter(f=>f!==action.toggle);if(on)next.flags.push(action.toggle);message=on?'水位降低，露出的石阶可以通行。取回物品后，记得回到此处恢复水位。':'水位恢复，浮桥回到连接主路的位置。';}
  if(tile?.kind==='switch'||tile?.kind==='beacon'||action.toggle)next.switched=true;
  const changed=next.runeProgress!==current.runeProgress||next.flags.join('|')!==current.flags.join('|');
  if(!changed)return finish(note||action.text);
  next.won=canFinish(l,next);return {state:next,message,changed:true};
}
export function getObjective(l:Level,s:GameState):string {
  if(s.won)return '灯塔已点亮，下一段航路正在等待。';
  const task=l.tasks.find(t=>t.required&&(!t.hiddenUntil||s.flags.includes(t.hiddenUntil))&&!taskComplete(t,s));
  return task?task.label:'主线已完成。带着灯芯，在 3D 中抵达灯塔圆环。';
}
/** First observe, then reason; a deliberately requested third tier gives a legal next action. */
export function getHint(l:Level,s:GameState,tier=0):string {
  if(s.won)return '旅程已完成，可以在章节图中重访岛屿。';
  const depth=Math.max(0,Math.min(2,Math.floor(tier))),tile=l.nodes.find(t=>t.id===s.node);
  const puzzle=l.puzzles?.find(p=>p.id===tile?.puzzle);
  if(puzzle&&!s.flags.includes(puzzle.reward)){
    if(depth<2)return puzzle.hints[Math.min(depth,puzzle.hints.length-1)]??'观察机关中彼此影响的部分，先推演一次，再尝试你的解法。';
    if(s.mode!=='3d')return '先展开 3D，再打开这里的机关面板。';
    const moves=solvePuzzle(puzzle,puzzleState(puzzle,s));
    if(moves?.length)return `下一步可操作第 ${moves[0]+1} ${puzzle.kind==='mirrors'?'面镜片':puzzle.kind==='code'?'枚旋钮':puzzle.kind==='gears'?'组齿轮':puzzle.kind==='balance'?'个砝码':puzzle.kind==='pipes'?'段管道':'格开关'}一次（按面板编号）。这只是当前状态的一步，之后可以重新观察或再次求助。`;
  }
  if(tile?.clue&&!s.clues?.includes(tile.clue.id))return '这块碑文还没有记入手册。展开 3D，在这里按 E 阅读，线索会留在笔记中。';
  if(canFinish(l,s))return '你已抵达灯塔，灯芯可以归位了。';
  if(depth<2)return l.hints[Math.min(depth,l.hints.length-1)]??'观察远近、高度与尚未点亮的标记，留意已收集物品和笔记之间的联系。';
  return navigationHint(l,s);
}
function navigationHint(l:Level,s:GameState):string {
  const task=l.tasks.find(t=>t.required&&(!t.hiddenUntil||s.flags.includes(t.hiddenUntil))&&!taskComplete(t,s)),target=(v:GameState)=>task?taskComplete(task,v):canFinish(l,v);
  const key=(v:GameState)=>JSON.stringify([v.node,v.mode,v.flags.slice().sort(),v.collected.slice().sort(),v.runeProgress]);
  const queue:{s:GameState;first:string}[]=[{s,first:''}],seen=new Set([key(s)]);
  const add=(next:GameState,first:string)=>{const k=key(next);if(!seen.has(k)){seen.add(k);queue.push({s:next,first});}};
  for(let i=0;i<queue.length&&i<30000;i++){
    const current=queue[i],v=current.s;
    if(target(v)){
      if(current.first==='interact')return `就在这里，按 E 或「互动」：${l.nodes.find(n=>n.id===s.node)?.interaction?.title??'操作机关'}。`;
      if(current.first.startsWith('puzzle:'))return '就在这里，展开 3D 并打开机关面板。面板中的第三层提示可给出当前局面的一步。';
      if(current.first==='fold')return s.mode==='3d'?'先折成 2D，让金色断桥在平面里相接。':'先展开 3D，走向纵深里的支路与机关。';
      const next=l.nodes.find(n=>n.id===current.first),here=l.nodes.find(n=>n.id===s.node)!;if(!next)break;
      const dir=Math.abs(next.x-here.x)>.1?(next.x>here.x?'右（D / →）':'左（A / ←）'):(next.z>here.z?'下（S / ↓）':'上（W / ↑）');
      return `下一步向${dir}走一块石板。${getObjective(l,s)}`;
    }
    for(const id of neighbors(l,v))add(enter(l,v,id),current.first||id);
    const tile=l.nodes.find(t=>t.id===v.node),action=interact(l,v);if(action.changed&&(!tile?.clue||action.state.flags.join('|')!==v.flags.join('|')||action.state.runeProgress!==v.runeProgress))add(action.state,current.first||'interact');
    const puzzle=l.puzzles?.find(p=>p.id===tile?.puzzle);
    if(puzzle&&!v.flags.includes(puzzle.reward)&&v.mode==='3d'){
      const moves=solvePuzzle(puzzle,puzzleState(puzzle,v));
      if(moves){let solved=v;for(const index of moves)solved=applyPuzzleMove(l,solved,puzzle.id,index);if(solved.flags.includes(puzzle.reward))add(solved,current.first||`puzzle:${puzzle.id}`);}
    }
    add(toggle(v),current.first||'fold');
  }
  return '暂未找到短路线。检查当前岛屿的未完成机关；水闸可回到原阀门恢复，错误的机关布局也可以在面板中重置。';
}
