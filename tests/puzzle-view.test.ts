import test from 'node:test';
import assert from 'node:assert/strict';
import { levels } from '../src/levels';
import { initialState } from '../src/logic';
import { puzzleMarkup } from '../src/puzzle-view';

test('A leaking outside inlet marks its entry edge without wetting an unrelated receiver',()=>{
 const l=levels[0],p=l.puzzles!.find(p=>p.id==='harbor-secret-pipes')!;
 const html=puzzleMarkup(p,l,initialState(l));
 const cells=[...html.matchAll(/<button data-puzzle-move="(\d+)" class="pipe-cell ([^"]*)"[^>]*>([\s\S]*?)<\/button>/g)];
 assert.equal(cells.length,9);
 assert.equal(cells.some(c=>c[2].includes('wet')),false,'An unconnected inlet must not tint any pipe with water.');
 assert.match(cells[3][3],/cx="6" cy="30" r="4" fill="#c97d56"/,'Show the leak at the entry pipe’s left edge.');
 assert.doesNotMatch(cells[2][3],/#c97d56/,'The outside source must not alias to the receiver cell.');
});
