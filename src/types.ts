export type Mode = '3d' | '2d';
export interface Interaction {
  id:string; title:string; text:string; success?:string; requires?:string[]; grants?:string[];
  consumes?:string[]; toggle?:string; rune?:string; reveal?:string; allowedMode?:Mode|'either';
}
export interface CodeRule { kind:'sum'|'difference'|'less'|'equal'|'not'|'allDifferent'; indices:number[]; value?:number; }
export interface Puzzle {
  kind:'circuit'|'mirrors'|'code'|'gears'|'balance'|'pipes'; id:string; title:string; instructions:string; reward:string;
  initial:number[]; size:number; target?:number[]; toggles?:number[][]; mirrors?:number[];
  source?:{row:number;col:number;dir:0|1|2|3}; receiver?:{row:number;col:number}; blocked?:number[];
  weights?:number[]; arms?:[number,number]; balanceCounts?:[number,number]; pipeMasks?:number[];
  symbols?:string[]; rules?:string[]; codeRules?:CodeRule[]; hints:string[]; clueIds?:string[];
}
export interface Tile {
  id:string; x:number; y:number; z:number; label?:string; lore?:string; hiddenUntil?:string; unlisted?:boolean;
  kind?:'start'|'goal'|'key'|'memory'|'switch'|'npc'|'parcel'|'shell'|'valve'|'rune'|'beacon';
  collect?:string; interaction?:Interaction; puzzle?:string; clue?:{id:string;title:string;text:string};
}
export interface Island { hiddenUntil?:string; name?:string; biome?:'harbor'|'garden'|'ridge'|'sluice'|'observatory'|'archive'|'finale'|'mirror'; x:number; z:number; w:number; d:number; y:number; theme:'village'|'garden'|'tower'; }
export interface Task { hiddenUntil?:string; id:string; label:string; required:boolean; flags:string[]; }
export interface Gate { edge:[string,string]; requires?:string[]; forbids?:string[]; }
export interface Level {
  id:number; title:string; subtitle:string; description:string; start:string; goal:string;
  nodes:Tile[]; edges:[string,string][]; foldEdges:[string,string][]; islands:Island[]; hints:string[];
  tasks:Task[]; requiredFlags:string[]; gates?:Gate[]; runeOrder?:string[]; difficulty:string; puzzles?:Puzzle[];
}
