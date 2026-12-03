import type { Level, Puzzle } from './types';
import type { GameState } from './logic';
export interface BeamResult { path:{row:number;col:number}[];hit:boolean;reason:'receiver'|'blocked'|'edge'|'loop'|'invalid'; }
const radix=(p:Puzzle)=>p.kind==='circuit'?2:p.kind==='mirrors'||p.kind==='balance'?3:p.kind==='pipes'?4:p.kind==='gears'?p.size:(p.symbols?.length??10);
function validValues(p:Puzzle,v:readonly number[]):boolean {const length=p.kind==='circuit'||p.kind==='pipes'?p.size*p.size:p.kind==='mirrors'?(p.mirrors?.length??0):p.kind==='gears'?p.initial.length:p.kind==='balance'?(p.weights?.length??0):p.size;return Number.isInteger(p.size)&&p.size>0&&radix(p)>=2&&p.initial.length===length&&v.length===length&&v.every(n=>Number.isInteger(n)&&n>=0&&n<radix(p));}
/** Copy out: renderers cannot mutate authoritative puzzle state by accident. */
export function puzzleState(p:Puzzle,s:GameState):number[]{const saved=s.puzzles?.[p.id];return [...(Array.isArray(saved)&&validValues(p,saved)?saved:p.initial)];}
export function traceBeam(p:Puzzle,values:number[]):BeamResult {
 const result:BeamResult={path:[],hit:false,reason:'invalid'};
 if(p.kind!=='mirrors'||!p.source||!p.receiver||!Number.isInteger(p.size)||p.size<1||!validValues(p,values))return result;
 let {row,col,dir}=p.source;const dr=[0,1,0,-1],dc=[1,0,-1,0],seen=new Set<string>();
 const mirrorMap=new Map((p.mirrors??[]).map((cell,i)=>[cell,values[i]])),walls=new Set(p.blocked??[]);
 result.path.push({row,col});
 for(let steps=0;steps<p.size*p.size*4+2;steps++){
  row+=dr[dir];col+=dc[dir];result.path.push({row,col});
  if(row<0||row>=p.size||col<0||col>=p.size){result.reason='edge';return result;}
  const key=`${row},${col},${dir}`;if(seen.has(key)){result.reason='loop';return result;}seen.add(key);
  const index=row*p.size+col;if(walls.has(index)){result.reason='blocked';return result;}
  if(row===p.receiver.row&&col===p.receiver.col){result.hit=true;result.reason='receiver';return result;}
  const mirror=mirrorMap.get(index)??0;if(mirror===1)dir=(3-dir) as typeof dir;else if(mirror===2)dir=(dir^1) as typeof dir;
 }
 result.reason='loop';return result;
}
export interface PipeResult {
 path:{row:number;col:number}[]; segments:{from:{row:number;col:number};to:{row:number;col:number}}[];
 leaks:{row:number;col:number;dir:number}[];hit:boolean;reachedReceiver:boolean;reason:'receiver'|'leak'|'disconnected'|'invalid';
}
export function rotatedPipeMask(mask:number,turns:number):number {const r=((turns%4)+4)%4;return ((mask<<r)|(mask>>(4-r)))&15;}
const directions={dr:[0,1,0,-1],dc:[1,0,-1,0]};
function validPipes(p:Puzzle,values:number[]):boolean{return p.kind==='pipes'&&validValues(p,values)&&!!p.source&&!!p.receiver&&p.pipeMasks?.length===p.size*p.size&&p.pipeMasks.every(m=>Number.isInteger(m)&&m>=0&&m<16);}
/** Only the inlet's connected component carries water. Every wet port must seal. */
export function tracePipes(p:Puzzle,values:number[]):PipeResult {
 const result:PipeResult={path:[],segments:[],leaks:[],hit:false,reachedReceiver:false,reason:'invalid'};
 if(!validPipes(p,values))return result;
 const n=p.size,source=p.source!,receiver=p.receiver!,{dr,dc}=directions,blocked=new Set(p.blocked??[]);
 const inside=(r:number,c:number)=>r>=0&&c>=0&&r<n&&c<n;
 const mask=(r:number,c:number)=>blocked.has(r*n+c)?0:rotatedPipeMask(p.pipeMasks![r*n+c],values[r*n+c]);
 const first={row:source.row+dr[source.dir],col:source.col+dc[source.dir]};
 if(inside(source.row,source.col)||!inside(first.row,first.col)||!inside(receiver.row,receiver.col))return result;
 result.path.push({row:source.row,col:source.col});
 if(!(mask(first.row,first.col)&(1<<((source.dir+2)%4)))){result.leaks.push({...source});result.reason='leak';return result;}
 const queue=[first],visited=new Set([first.row*n+first.col]),segments=new Set<string>();
 const segment=(from:{row:number;col:number},to:{row:number;col:number})=>{const key=[`${from.row},${from.col}`,`${to.row},${to.col}`].sort().join('|');if(!segments.has(key)){segments.add(key);result.segments.push({from:{...from},to:{...to}});}};
 segment(source,first);
 for(let i=0;i<queue.length;i++){
  const cell=queue[i];result.path.push(cell);if(cell.row===receiver.row&&cell.col===receiver.col)result.reachedReceiver=true;
  const ports=mask(cell.row,cell.col);
  for(let d=0;d<4;d++)if(ports&(1<<d)){
   const next={row:cell.row+dr[d],col:cell.col+dc[d]};
   if(next.row===source.row&&next.col===source.col){segment(cell,next);continue;}
   if(!inside(next.row,next.col)||!(mask(next.row,next.col)&(1<<((d+2)%4)))){result.leaks.push({...cell,dir:d});continue;}
   segment(cell,next);const index=next.row*n+next.col;if(!visited.has(index)){visited.add(index);queue.push(next);}
  }
 }
 result.hit=result.reachedReceiver&&result.leaks.length===0;result.reason=result.hit?'receiver':result.leaks.length?'leak':'disconnected';return result;
}
export function measureBalance(p:Puzzle,values:number[]){
 const arms=p.arms??[1,1],weights=p.weights??[];
 const leftMass=weights.reduce((v,w,i)=>v+(values[i]===1?w:0),0),rightMass=weights.reduce((v,w,i)=>v+(values[i]===2?w:0),0);
 const left=leftMass*arms[0],right=rightMass*arms[1],leftCount=values.filter(v=>v===1).length,rightCount=values.filter(v=>v===2).length;
 return {left,right,leftMass,rightMass,leftCount,rightCount,loaded:leftCount+rightCount,total:weights.length,balanced:Math.abs(left-right)<1e-9};
}
function solvePipes(p:Puzzle,values:number[]):number[]|null {
 if(!validPipes(p,values))return null;
 const n=p.size,{dr,dc}=directions,source=p.source!,receiver=p.receiver!,blocked=new Set(p.blocked??[]),inside=(r:number,c:number)=>r>=0&&c>=0&&r<n&&c<n;
 if(inside(source.row,source.col))return null;
 let best:number[]|null=null;
 type Port={row:number;col:number;dir:number};
 const search=(v:number[],assigned:Set<number>,pending:Port[],cost:number)=>{
  if(best!==null&&cost>=best.length)return;
  if(!pending.length){if(tracePipes(p,v).hit){best=[];v.forEach((angle,i)=>{for(let j=0;j<(angle-values[i]+4)%4;j++)best!.push(i);});}return;}
  const [port,...rest]=pending,{row,col,dir}=port;if(!inside(row,col)||blocked.has(row*n+col))return;
  const index=row*n+col,base=p.pipeMasks![index];if(!base)return;
  if(assigned.has(index)){if(rotatedPipeMask(base,v[index])&(1<<dir))search(v,assigned,rest,cost);return;}
  const options=new Map<number,{angle:number;cost:number}>();
  for(let c=0;c<4;c++){const angle=(values[index]+c)%4,mask=rotatedPipeMask(base,angle);if((mask&(1<<dir))&&!options.has(mask))options.set(mask,{angle,cost:c});}
  for(const [mask,option] of options){
   const pendingNext=[...rest];let viable=true;
   for(let d=0;d<4;d++)if(d!==dir&&(mask&(1<<d))){const r=row+dr[d],c=col+dc[d];if(r===source.row&&c===source.col)continue;if(!inside(r,c)){viable=false;break;}pendingNext.push({row:r,col:c,dir:(d+2)%4});}
   if(!viable)continue;const next=[...v];next[index]=option.angle;search(next,new Set([...assigned,index]),pendingNext,cost+option.cost);
  }
 };
 search([...values],new Set(),[{row:source.row+dr[source.dir],col:source.col+dc[source.dir],dir:(source.dir+2)%4}],0);
 return best;
}

/** Machine-readable counterparts of the handwritten cipher clues. */
export function matchesCodeRules(p:Puzzle,values:number[]):boolean {
 if(p.kind!=='code'||!validValues(p,values))return false;
 return (p.codeRules??[]).every(rule=>{
  if(rule.indices.some(i=>!Number.isInteger(i)||i<0||i>=values.length))return false;
  const v=rule.indices.map(i=>values[i]);
  switch(rule.kind){
   case 'sum':return v.reduce((a,b)=>a+b,0)===rule.value;
   case 'difference':return v.length===2&&v[0]-v[1]===rule.value;
   case 'less':return v.length===2&&v[0]<v[1];
   case 'equal':return v.length===1?v[0]===rule.value:v.length===2&&v[0]===v[1];
   case 'not':return v.length===1?v[0]!==rule.value:v.length===2&&v[0]!==v[1];
   case 'allDifferent':return new Set(v).size===v.length;
  }
 });
}
export function isPuzzleSolved(p:Puzzle,values:number[]):boolean {
 if(!validValues(p,values))return false;
 if(p.kind==='mirrors')return traceBeam(p,values).hit;
 if(p.kind==='pipes')return tracePipes(p,values).hit;
 if(p.kind==='balance'){
  if(!p.weights?.length||!p.weights.every(w=>Number.isFinite(w)&&w>0)||!(p.arms??[1,1]).every(a=>Number.isFinite(a)&&a>0))return false;
  const b=measureBalance(p,values);return b.loaded===b.total&&b.balanced&&(!p.balanceCounts||(b.leftCount===p.balanceCounts[0]&&b.rightCount===p.balanceCounts[1]));
 }
 const target=p.target??(p.kind==='circuit'?p.initial.map(()=>1):[]);
 return target.length===values.length&&values.every((n,i)=>n===target[i])&&(p.kind!=='code'||matchesCodeRules(p,values));
}
function toggles(p:Puzzle,index:number):number[]{
 if(p.kind==='gears'&&!p.toggles)return [index];
 if(p.toggles)return [...new Set(p.toggles[index]??[])];
 const r=Math.floor(index/p.size),c=index%p.size;
 return [index,...[[r-1,c],[r+1,c],[r,c-1],[r,c+1]].filter(([y,x])=>y>=0&&x>=0&&y<p.size&&x<p.size).map(([y,x])=>y*p.size+x)];
}
function canOperate(l:Level,s:GameState,id:string):Puzzle|undefined {
 const tile=l.nodes.find(t=>t.id===s.node);
 if(s.won||s.mode!=='3d'||tile?.puzzle!==id||(tile.hiddenUntil&&!s.flags.includes(tile.hiddenUntil)))return;
 const p=l.puzzles?.find(p=>p.id===id);return p&&!s.flags.includes(p.reward)?p:undefined;
}
export function applyPuzzleMove(l:Level,s:GameState,puzzleId:string,index:number):GameState {
 const p=canOperate(l,s,puzzleId);if(!p)return s;
 const values=puzzleState(p,s);if(!validValues(p,values)||!Number.isInteger(index)||index<0||index>=values.length)return s;
 if(p.kind==='pipes'&&(!p.pipeMasks?.[index]||p.blocked?.includes(index)))return s;
 if(p.kind==='circuit'||p.kind==='gears'){
  const affected=toggles(p,index);if(!affected.length||affected.some(i=>!Number.isInteger(i)||i<0||i>=values.length))return s;
  for(const i of affected)values[i]=(values[i]+1)%radix(p);
 }else values[index]=(values[index]+1)%radix(p);
 const solved=isPuzzleSolved(p,values);
 return {...s,puzzles:{...(s.puzzles??{}),[p.id]:values},flags:solved?[...s.flags,p.reward]:[...s.flags],interactions:s.interactions+1};
}
export function resetPuzzle(l:Level,s:GameState,puzzleId:string):GameState {
 const p=canOperate(l,s,puzzleId);if(!p)return s;
 return {...s,puzzles:{...(s.puzzles??{}),[p.id]:[...p.initial]},interactions:s.interactions+1};
}
const solutionCache=new WeakMap<Puzzle,Map<string,number[]|null>>();
/** Actual button presses; no flags are injected by the solver. */
export function solvePuzzle(p:Puzzle,values:number[]=[...p.initial]):number[]|null {
 if(!validValues(p,values))return null;
 const k=values.join(','),cache=solutionCache.get(p)??new Map<string,number[]|null>();solutionCache.set(p,cache);
 if(cache.has(k)){const found=cache.get(k);return found?[...found]:null;}
 let result:number[]|null=null;
 if(isPuzzleSolved(p,values))result=[];
 else if(p.kind==='pipes')result=solvePipes(p,values);
 else if(p.kind==='balance'){
  const n=values.length;if(n<=16)for(let mask=0;mask<2**n;mask++){
   const v=values.map((_,i)=>1+((mask>>i)&1));if(!isPuzzleSolved(p,v))continue;
   const moves:number[]=[];v.forEach((n,i)=>{for(let j=0;j<(n-values[i]+3)%3;j++)moves.push(i);});if(result===null||moves.length<result.length)result=moves;
  }
 }else if(p.kind==='gears'){
  const queue=[{v:[...values],parent:-1,button:-1}],seen=new Set([values.join(',')]);
  for(let i=0;i<queue.length;i++){
   if(isPuzzleSolved(p,queue[i].v)){result=[];for(let j=i;queue[j].parent>=0;j=queue[j].parent)result.push(queue[j].button);result.reverse();break;}
   for(let button=0;button<values.length;button++){const v=[...queue[i].v];for(const index of toggles(p,button))v[index]=(v[index]+1)%p.size;const key=v.join(',');if(!seen.has(key)){seen.add(key);queue.push({v,parent:i,button});}}
   if(queue.length>200000)break;
  }
 }else if(p.kind==='code'){
  if(p.target&&isPuzzleSolved(p,p.target)){result=[];p.target.forEach((v,i)=>{for(let j=0;j<(v-values[i]+radix(p))%radix(p);j++)result!.push(i);});}
 }else if(p.kind==='circuit'){
  // Gaussian elimination over GF(2), then choose the lightest free-variable solution.
  const n=values.length,target=p.target??values.map(()=>1),a=Array.from({length:n},(_,r)=>Array.from({length:n+1},(_,c)=>c===n?(values[r]^target[r]):Number(toggles(p,c).includes(r))));
  const pivots:number[]=[];let row=0;
  for(let col=0;col<n&&row<n;col++){const hit=a.findIndex((v,i)=>i>=row&&v[col]===1);if(hit<0)continue;[a[row],a[hit]]=[a[hit],a[row]];
   for(let r=0;r<n;r++)if(r!==row&&a[r][col])for(let c=col;c<=n;c++)a[r][c]^=a[row][c];pivots.push(col);row++;
  }
  if(!a.some(r=>r.slice(0,n).every(v=>v===0)&&r[n]===1)){
   const free=Array.from({length:n},(_,i)=>i).filter(i=>!pivots.includes(i));
   for(let mask=0;mask<2**Math.min(free.length,16);mask++){const v=new Array(n).fill(0);free.forEach((c,i)=>v[c]=i<16?(mask>>i)&1:0);
    pivots.forEach((c,r)=>{v[c]=a[r][n];for(const f of free)v[c]^=a[r][f]*v[f];});
    const candidate=v.flatMap((bit,i)=>bit?[i]:[]);if(result===null||candidate.length<result.length)result=candidate;
   }
  }
 }else if(p.kind==='mirrors'){
  const n=values.length;if(n<=10){const candidate=new Array(n).fill(0);
   for(let state=0;state<3**n;state++){let code=state,cost=0;for(let i=0;i<n;i++){candidate[i]=code%3;code=Math.floor(code/3);cost+=(candidate[i]-values[i]+3)%3;}
    if(result!==null&&cost>=result.length)continue;if(traceBeam(p,candidate).hit){result=[];candidate.forEach((v,i)=>{for(let j=0;j<(v-values[i]+3)%3;j++)result!.push(i);});}
   }
  }
 }
 cache.set(k,result);return result?[...result]:null;
}
