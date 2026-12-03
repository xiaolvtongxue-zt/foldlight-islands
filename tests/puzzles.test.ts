import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { levels } from '../src/levels';
import { initialState,interact,type GameState } from '../src/logic';
import { puzzleState,applyPuzzleMove,resetPuzzle,isPuzzleSolved,traceBeam,solvePuzzle,matchesCodeRules,tracePipes,rotatedPipeMask,measureBalance } from '../src/puzzles';
import type { Puzzle,Level } from '../src/types';
const reports:{level:number;puzzleId:string;kind:Puzzle['kind'];clickIndices:number[];final:number[];reachableConfigurations?:number;winningConfigurations?:number;uniqueCode?:boolean}[]=[];
function at(l:Level,p:Puzzle):GameState{const tile=l.nodes.find(t=>t.puzzle===p.id)!;return {...initialState(l),node:tile.id,flags:tile.hiddenUntil?[tile.hiddenUntil]:[]};}
function pipeOracle(p:Puzzle,v:number[]):boolean {
 const n=p.size,ports=p.pipeMasks!.map((m,i)=>Array.from({length:4},(_,d)=>!!(m&(1<<((d-v[i]+4)%4))))),source=p.source!,receiver=p.receiver!,dr=[0,1,0,-1],dc=[1,0,-1,0];
 const inside=(r:number,c:number)=>r>=0&&r<n&&c>=0&&c<n,first=(source.row+dr[source.dir])*n+source.col+dc[source.dir];
 if(!ports[first]?.[(source.dir+2)%4]||p.blocked?.includes(first))return false;
 const q=[first],wet=new Set(q);let leaking=false;
 for(let i=0;i<q.length;i++){const cell=q[i],r=Math.floor(cell/n),c=cell%n;for(let d=0;d<4;d++)if(ports[cell][d]){const nr=r+dr[d],nc=c+dc[d],next=nr*n+nc;
  if(nr===source.row&&nc===source.col)continue;
  if(!inside(nr,nc)||p.blocked?.includes(next)||!ports[next][(d+2)%4]){leaking=true;continue;}
  if(!wet.has(next)){wet.add(next);q.push(next);}
 }}return !leaking&&wet.has(receiver.row*n+receiver.col);
}
for(const level of levels)for(const p of level.puzzles??[]){
 test(`${level.title} / ${p.title}: real solution, failure, reset, persistence and lock`,()=>{
  assert.ok(level.nodes.some(t=>t.puzzle===p.id));assert.ok(!isPuzzleSolved(p,p.initial),'Puzzle must not begin solved');
  assert.ok(!level.nodes.some(t=>t.interaction?.grants?.includes(p.reward)),'Ordinary interaction cannot bypass puzzle');
  const solution=solvePuzzle(p);assert.ok(solution&&solution.length>=2,'Puzzle needs a meaningful sequence');
  if(p.kind==='circuit'&&level.id>=3)assert.ok(solution.length>=(level.id>=5?6:4),'Later coupled circuits need a longer minimal solution');
  if(p.kind==='mirrors'&&level.id>=4)assert.ok(solution.length>=5,'Later mirror routes must not have a short bypass');
  const start=at(level,p);assert.equal(applyPuzzleMove(level,{...start,mode:'2d'},p.id,0).puzzles?.[p.id],undefined);
  const other={...start,node:level.nodes.find(t=>t.puzzle!==p.id)!.id};assert.equal(applyPuzzleMove(level,other,p.id,0),other);
  assert.equal(applyPuzzleMove(level,start,p.id,-1),start);assert.equal(applyPuzzleMove(level,start,p.id,p.initial.length),start);
  let partial=applyPuzzleMove(level,start,p.id,solution[0]);assert.ok(!partial.flags.includes(p.reward));
  const reload=JSON.parse(JSON.stringify(partial)) as GameState;assert.deepEqual(puzzleState(p,reload),puzzleState(p,partial));
  assert.deepEqual(puzzleState(p,resetPuzzle(level,reload,p.id)),p.initial);
  assert.deepEqual(puzzleState(p,{...start,puzzles:{[p.id]:[999]}}),p.initial);
  const legacy={...start};delete legacy.puzzles;delete legacy.clues;assert.deepEqual(puzzleState(p,legacy),p.initial);
  let current=JSON.parse(JSON.stringify(partial)) as GameState;
  for(const index of solution.slice(1))current=applyPuzzleMove(level,current,p.id,index);
  assert.ok(isPuzzleSolved(p,puzzleState(p,current)));assert.ok(current.flags.includes(p.reward));
  assert.equal(resetPuzzle(level,current,p.id),current);assert.equal(applyPuzzleMove(level,current,p.id,0),current);
  const view=puzzleState(p,current);view[0]=999;assert.notEqual(puzzleState(p,current)[0],999);
  reports.push({level:level.id,puzzleId:p.id,kind:p.kind,clickIndices:solution,final:puzzleState(p,current)});
 });
 if(p.kind==='circuit')test(`${p.title}: full reachable lamp space and shortest verified solution`,()=>{
  const n=p.initial.length;assert.ok(n<=16);assert.equal(p.size*p.size,n);assert.equal(p.toggles?.length,n);
  const masks=p.toggles!.map(t=>{assert.ok(t.length>1,'Switch should affect coupled lamps');assert.equal(new Set(t).size,t.length);let m=0;for(const i of t){assert.ok(Number.isInteger(i)&&i>=0&&i<n);m|=1<<i;}return m;});
  const encode=(v:number[])=>v.reduce((m,x,i)=>m|(x<<i),0),start=encode(p.initial),target=encode(p.target??new Array(n).fill(1));
  const queue=[start],dist=new Map([[start,0]]);for(let i=0;i<queue.length;i++)for(const mask of masks){const v=queue[i]^mask;if(!dist.has(v)){dist.set(v,dist.get(queue[i])!+1);queue.push(v);}}
  assert.ok(dist.has(target));assert.equal(solvePuzzle(p)!.length,dist.get(target));reports.find(r=>r.puzzleId===p.id)!.reachableConfigurations=dist.size;
  // XOR edges are symmetric: every reachable mistake has a route back to initial and to target.
  for(const v of queue)for(const mask of masks)assert.ok(dist.has(v^mask));
 });
 if(p.kind==='mirrors')test(`${p.title}: enumerate all orientations and compare shortest clicks`,()=>{
  assert.equal(new Set(p.mirrors).size,p.initial.length);assert.ok(p.mirrors!.every(i=>i>=0&&i<p.size*p.size));
  const n=p.initial.length;assert.ok(n<=9);let solutions=0,min=Infinity;
  for(let i=0;i<3**n;i++){let code=i,cost=0;const values=[];for(let j=0;j<n;j++){const v=code%3;code=Math.floor(code/3);values.push(v);cost+=(v-p.initial[j]+3)%3;}
   const trace=traceBeam(p,values);assert.ok(trace.path.length<=p.size*p.size*4+3);if(trace.hit){solutions++;min=Math.min(min,cost);assert.deepEqual(trace.path.at(-1),p.receiver);}
  }
  assert.ok(solutions>0);assert.equal(solvePuzzle(p)!.length,min);const report=reports.find(r=>r.puzzleId===p.id)!;report.reachableConfigurations=3**n;report.winningConfigurations=solutions;
 });
 if(p.kind==='gears')test(`${p.title}: coupled modular rotations and exhaustive reachable states`,()=>{
  const n=p.initial.length;assert.ok(p.size**n<=100000);assert.equal(p.toggles?.length,n);assert.ok(p.toggles!.some(t=>t.length>1));
  const encode=(v:number[])=>v.join(','),queue=[[...p.initial]],dist=new Map([[encode(p.initial),0]]);
  for(let i=0;i<queue.length;i++)for(const change of p.toggles!){const v=[...queue[i]];for(const j of change){assert.ok(j>=0&&j<n);v[j]=(v[j]+1)%p.size;}const k=encode(v);if(!dist.has(k)){dist.set(k,dist.get(encode(queue[i]))!+1);queue.push(v);}}
  assert.ok(dist.has(encode(p.target!)));assert.equal(solvePuzzle(p)!.length,dist.get(encode(p.target!)));
  for(const v of queue)for(const change of p.toggles!){const after=[...v];for(let k=0;k<p.size;k++)for(const j of change)after[j]=(after[j]+1)%p.size;assert.deepEqual(after,v,'Repeating a clutch for a full revolution must undo it');}
  reports.find(r=>r.puzzleId===p.id)!.reachableConfigurations=queue.length;
 });
 if(p.kind==='balance')test(`${p.title}: all cargo assignments use torque, capacity and full loading`,()=>{
  const n=p.weights!.length;assert.ok(3**n<=100000);let wins=0,best=Infinity;
  for(let code=0;code<3**n;code++){let digits=code;const v=Array.from({length:n},()=>{const r=digits%3;digits=Math.floor(digits/3);return r;});
   let left=0,right=0,lc=0,rc=0;p.weights!.forEach((w,i)=>{if(v[i]===1){left+=w;lc++;}if(v[i]===2){right+=w;rc++;}});
   const expected=lc+rc===n&&Math.abs(left*(p.arms?.[0]??1)-right*(p.arms?.[1]??1))<1e-9&&(!p.balanceCounts||lc===p.balanceCounts[0]&&rc===p.balanceCounts[1]);
   assert.equal(isPuzzleSolved(p,v),expected);if(expected){wins++;best=Math.min(best,v.reduce((sum,x,i)=>sum+(x-p.initial[i]+3)%3,0));}
  }
  assert.ok(wins>0);assert.equal(solvePuzzle(p)!.length,best);const report=reports.find(r=>r.puzzleId===p.id)!;report.reachableConfigurations=3**n;report.winningConfigurations=wins;
 });
 if(p.kind==='pipes')test(`${p.title}: every physical pipe orientation and zero-leak shortest route`,()=>{
  const n=p.initial.length,options=p.pipeMasks!.map((m,i)=>{const unique=new Map<number,{v:number;cost:number}>();for(let c=0;c<4;c++){const v=(p.initial[i]+c)%4,mask=rotatedPipeMask(m,v);if(!unique.has(mask))unique.set(mask,{v,cost:c});}return [...unique.values()];});
  const combinations=options.reduce((a,v)=>a*v.length,1);assert.ok(combinations<=1048576,`Pipe proof budget needs review: ${combinations}`);
  let wins=0,best=Infinity;const values=[...p.initial];
  const enumerate=(i:number,cost:number)=>{if(i===n){const trace=tracePipes(p,values),expected=pipeOracle(p,values);assert.equal(trace.hit,expected);if(expected){wins++;best=Math.min(best,cost);assert.equal(trace.leaks.length,0);assert.ok(trace.reachedReceiver);}return;}for(const option of options[i]){values[i]=option.v;enumerate(i+1,cost+option.cost);}};
  enumerate(0,0);assert.ok(wins>0);assert.equal(solvePuzzle(p)!.length,best);const report=reports.find(r=>r.puzzleId===p.id)!;report.reachableConfigurations=combinations;report.winningConfigurations=wins;
 });
 if(p.kind==='code')test(`${p.title}: written cipher constraints have exactly one solution`,()=>{
  assert.ok((p.codeRules?.length??0)>=3);assert.ok((p.clueIds?.length??0)>=4);assert.equal(p.initial.length,p.size);
  assert.equal(new Set(p.clueIds).size,p.clueIds!.length);for(const id of p.clueIds!)assert.ok(level.nodes.some(t=>t.clue?.id===id));
  const base=p.symbols!.length;assert.ok(base>=2&&base<=10);const solutions:number[][]=[];
  for(let i=0;i<base**p.size;i++){let value=i;const digits=[];for(let j=0;j<p.size;j++){digits.push(value%base);value=Math.floor(value/base);}if(matchesCodeRules(p,digits))solutions.push(digits);}
  assert.deepEqual(solutions,[p.target]);const report=reports.find(r=>r.puzzleId===p.id)!;report.reachableConfigurations=base**p.size;report.uniqueCode=true;
 });
}
test('known mirror geometry: all turns, blocker and a closed ray loop',()=>{
 const p:Puzzle={kind:'mirrors',id:'beam-fixture',title:'fixture',instructions:'',reward:'beam',size:4,initial:[0,0,0,0,0],mirrors:[9,1,3,6,13],source:{row:2,col:-1,dir:0},receiver:{row:3,col:3},hints:[]};
 const trace=traceBeam(p,[1,1,2,0,0]);assert.ok(trace.hit);assert.deepEqual(trace.path,[{row:2,col:-1},{row:2,col:0},{row:2,col:1},{row:1,col:1},{row:0,col:1},{row:0,col:2},{row:0,col:3},{row:1,col:3},{row:2,col:3},{row:3,col:3}]);
 assert.equal(traceBeam({...p,blocked:[2]},[1,1,2,0,0]).reason,'blocked');assert.equal(traceBeam(p,p.initial).hit,false);
 const loop:Puzzle={...p,size:3,source:{row:0,col:0,dir:0},receiver:{row:2,col:2},initial:[2,1,2,1],mirrors:[1,4,3,0]};assert.equal(traceBeam(loop,loop.initial).reason,'loop');
});
test('clue notes persist once and cannot be collected through 2D interaction',()=>{
 const source=levels.find(l=>l.nodes.some(t=>t.clue));assert.ok(source);const tile=source.nodes.find(t=>t.clue)!;
 const start={...initialState(source),node:tile.id};assert.equal(interact(source,{...start,mode:'2d'}).changed,false);
 const next=interact(source,start);assert.ok(next.changed);assert.ok(next.state.clues?.includes(tile.clue!.id));assert.equal(interact(source,next.state).changed,false);
 const loaded=JSON.parse(JSON.stringify(next.state)) as GameState;assert.deepEqual(loaded.clues,next.state.clues);
});
test('later devices use distinct mirror layouts and varied reasoning contracts',()=>{
 const all=levels.flatMap(l=>l.puzzles??[]),mirrors=all.filter(p=>p.kind==='mirrors'),codes=all.filter(p=>p.kind==='code');
 const layouts=mirrors.map(p=>JSON.stringify([p.size,p.mirrors,p.source,p.receiver,p.blocked]));assert.equal(new Set(layouts).size,mirrors.length);
 const ruleFamilies=codes.map(p=>[...new Set(p.codeRules?.map(r=>r.kind))].sort().join(','));assert.ok(new Set(ruleFamilies).size>=3,'Cipher progression needs more than reskinned sum-and-difference equations');
});
test('export actual puzzle button sequences',()=>{assert.ok(reports.length>=8);mkdirSync('artifacts',{recursive:true});writeFileSync('artifacts/v4-puzzle-solutions.json',JSON.stringify({schema:1,puzzles:reports},null,2));});
