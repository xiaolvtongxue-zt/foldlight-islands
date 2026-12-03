import test from 'node:test';
import assert from 'node:assert/strict';
import type { Level,Puzzle } from '../src/types';
import {initialState,interact,enter,neighbors,route,isTileVisible,isEdgeOpen,getObjective} from '../src/logic';
import {tracePipes,rotatedPipeMask,isPuzzleSolved,solvePuzzle,applyPuzzleMove,resetPuzzle} from '../src/puzzles';
const base:Level={id:99,title:'fixture',subtitle:'',description:'',start:'a',goal:'end',nodes:[{id:'a',x:0,y:0,z:0},{id:'secret',x:1.5,y:0,z:0,hiddenUntil:'found-secret'},{id:'end',x:3,y:0,z:0}],edges:[['a','secret'],['secret','end']],foldEdges:[],islands:[],hints:[],tasks:[],requiredFlags:[],difficulty:''};
test('secret discovery needs the authored mode, hides both edge endpoints and stays permanent',()=>{
 const l:Level={...base,nodes:base.nodes.map(t=>({...t})),tasks:[{id:'secret-task',label:'SPOILER',required:true,flags:['relic'],hiddenUntil:'found-secret'}]};
 l.nodes[0].interaction={id:'observe',title:'look',text:'look',allowedMode:'2d',reveal:'found-secret'};l.nodes[0].unlisted=true;
 let s=initialState(l);assert.equal(isTileVisible(l,s,'a'),true);assert.equal(isTileVisible(l,s,'secret'),false);assert.equal(route(l,s,'secret'),null);assert.deepEqual(neighbors(l,s),[]);assert.equal(interact(l,s).changed,false);assert.ok(!getObjective(l,s).includes('SPOILER'));
 s=interact(l,{...s,mode:'2d'}).state;assert.ok(s.flags.includes('found-secret'));assert.equal(isEdgeOpen(l,s,'a','secret'),true);assert.deepEqual(route(l,s,'secret'),['secret']);s=enter(l,s,'secret');assert.deepEqual(route(l,s,'a'),['a']);
 l.nodes[1].interaction={id:'consume',title:'consume',text:'',requires:['found-secret'],consumes:['found-secret'],grants:['gift']};s=interact(l,{...s,mode:'3d'}).state;assert.ok(s.flags.includes('found-secret'));assert.ok(s.flags.includes('gift'));
 l.nodes[1].interaction={id:'toggle',title:'toggle',text:'',toggle:'found-secret'};assert.ok(interact(l,s).state.flags.includes('found-secret'));
 assert.equal(isTileVisible(l,s,'missing'),false);assert.equal(isEdgeOpen(l,s,'a','missing'),false);
});
test('a clue can accompany a discovery without swallowing its action',()=>{
 const l:Level={...base,nodes:base.nodes.map(t=>({...t}))};l.nodes[0].clue={id:'note',title:'note',text:'A faint outline.'};l.nodes[0].interaction={id:'observe',title:'look',text:'',reveal:'found-secret',allowedMode:'either'};
 const first=interact(l,initialState(l));assert.ok(first.state.clues?.includes('note'));assert.ok(first.state.flags.includes('found-secret'));assert.equal(interact(l,first.state).changed,false);
});
test('pipes require a sealed wet component, including after receiver has been reached',()=>{
 const p:Puzzle={kind:'pipes',id:'pipe',title:'',instructions:'',reward:'wet',initial:Array(9).fill(0),size:3,pipeMasks:[0,0,0,5,5,4,0,0,0],source:{row:1,col:-1,dir:0},receiver:{row:1,col:2},hints:[]};
 assert.equal(rotatedPipeMask(3,1),6);assert.equal(tracePipes(p,p.initial).hit,true);
 const leaking={...p,pipeMasks:[0,0,0,5,7,4,0,0,0]};const trace=tracePipes(leaking,p.initial);assert.equal(trace.reachedReceiver,true);assert.equal(trace.hit,false);assert.equal(trace.leaks.length,1);
 assert.equal(tracePipes({...leaking,pipeMasks:[0,0,0,5,7,4,0,8,0]},p.initial).hit,true,'A fully sealed side branch is valid');
 assert.equal(tracePipes({...p,pipeMasks:[1,0,0,5,5,4,0,0,0]},p.initial).hit,true,'Dry spare pipes do not leak');
 assert.equal(tracePipes({...p,blocked:[4]},p.initial).hit,false);
 const scrambled={...p,initial:[0,0,0,1,1,1,0,0,0]},moves=solvePuzzle(scrambled);assert.ok(moves?.length);const l={...base,puzzles:[scrambled],nodes:[{id:'a',x:0,y:0,z:0,puzzle:scrambled.id}]};let s=initialState(l);for(const index of moves)s=applyPuzzleMove(l,s,scrambled.id,index);assert.ok(s.flags.includes('wet'));assert.equal(resetPuzzle(l,s,'pipe'),s);
});
test('cargo balance accepts equivalent solutions, rejects unloaded and checks arm lengths',()=>{
 const p:Puzzle={kind:'balance',id:'cargo',title:'',instructions:'',reward:'loaded',size:3,weights:[1,2,3],initial:[0,0,0],hints:[]};
 assert.equal(isPuzzleSolved(p,[0,0,0]),false);assert.equal(isPuzzleSolved(p,[1,1,2]),true);assert.equal(isPuzzleSolved(p,[2,2,1]),true);assert.equal(isPuzzleSolved(p,[1,2,1]),false);
 assert.equal(isPuzzleSolved({...p,arms:[2,1]},[2,1,2]),true);assert.equal(isPuzzleSolved({...p,arms:[2,1],balanceCounts:[2,1]},[2,1,2]),false);
});
test('gear buttons move coupled rings rather than replacing the submitted answer',()=>{
 const p:Puzzle={kind:'gears',id:'rings',title:'',instructions:'',reward:'aligned',size:4,initial:[0,0,0],target:[2,2,0],toggles:[[0,1],[1,2],[0,2]],hints:[]};
 const l={...base,puzzles:[p],nodes:[{id:'a',x:0,y:0,z:0,puzzle:p.id}]},start=initialState(l),one=applyPuzzleMove(l,start,p.id,0);assert.deepEqual(one.puzzles?.[p.id],[1,1,0]);assert.ok(!one.flags.includes(p.reward));
 assert.deepEqual(solvePuzzle(p),[0,0]);assert.ok(applyPuzzleMove(l,one,p.id,0).flags.includes(p.reward));assert.deepEqual(resetPuzzle(l,one,p.id).puzzles?.[p.id],p.initial);
});
