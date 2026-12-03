import type * as THREE from 'three';
import type {Level,Puzzle} from './types';
import type {GameState} from './logic';
import {getObjective,isTileVisible,taskComplete} from './logic';
import {puzzleState,solvePuzzle} from './puzzles';
import {escapeHTML} from './puzzle-view';
import {planGuidance,type GuideStep,type GuideTarget} from './guidance';
import {createGuideView} from './guide-view';
import {createGuideUI} from './guide-ui';
import {createGuideInvitation} from './guide-session';
import './guidance.css';

export interface GuidePreferences {enabled:boolean;ghost:boolean;puzzleSteps:boolean;reminders:boolean;target?:{levelId:number;selection:GuideTarget};}
export function readGuidePreferences(raw:unknown):GuidePreferences {
 const v=raw&&typeof raw==='object'?raw as Partial<GuidePreferences>:{};
 const out:GuidePreferences={enabled:v.enabled===true,ghost:v.ghost!==false,puzzleSteps:v.puzzleSteps===true,reminders:v.reminders!==false};
 const t=v.target,s=t?.selection;
 if(t&&Number.isInteger(t.levelId)&&s&&(['main','discovery'].includes(s.kind)||s.kind==='task'&&typeof s.id==='string'))out.target={levelId:t.levelId,selection:s.kind==='task'?{kind:'task',id:s.id}:{kind:s.kind}};
 return out;
}
interface Frame {level:Level;state:GameState;started:boolean;paused:boolean;busy:boolean;stale:boolean;graphicsLost:boolean;reduced:boolean;folding:number;visited:ReadonlySet<string>;}
interface Host {
 scene:THREE.Scene;read():Frame;preferences():GuidePreferences;savePreferences(value:GuidePreferences):boolean;
 settings():void;journal():void;hint():void;
}

/** Resolve against the live chapter without exposing an undiscovered task label. */
export function resolveGuideTarget(level:Level,state:GameState,preferences:GuidePreferences):GuideTarget {
 const selected=preferences.target?.levelId===level.id?preferences.target.selection:{kind:'main' as const};
 if(selected.kind==='task'){
  const task=level.tasks.find(t=>t.id===selected.id);
  return task&&(!task.hiddenUntil||state.flags.includes(task.hiddenUntil))&&!taskComplete(task,state)?selected:{kind:'main'};
 }
 if(selected.kind==='discovery'){
  const flags=[...level.nodes.map(t=>t.hiddenUntil),...level.nodes.map(t=>t.interaction?.reveal),...level.islands.map(i=>i.hiddenUntil),...level.tasks.map(t=>t.hiddenUntil)];
  return flags.some(flag=>!!flag&&!state.flags.includes(flag))?selected:{kind:'main'};
 }
 return {kind:'main'};
}
const sameTarget=(a:GuideTarget,b:GuideTarget)=>a.kind===b.kind&&(a.kind!=='task'||b.kind==='task'&&a.id===b.id);

export function createGuidanceRuntime(host:Host){
 const view=createGuideView();host.scene.add(view.group);
 const invitation=createGuideInvitation();let step:GuideStep|undefined,lastState:GameState|undefined,observedState:GameState|undefined,lastPreferences:GuidePreferences|undefined;
 let currentLevel=-1,puzzlePeek='',offer=false,normalizingTarget=false;const seenProgress=new Set<string>();
 const target=(f:Frame):GuideTarget=>resolveGuideTarget(f.level,f.state,host.preferences());
 function change(patch:Partial<GuidePreferences>){if(host.read().stale)return;const next={...host.preferences(),...patch};if(!host.savePreferences(next))return;puzzlePeek='';refresh(true);}
 const ui=createGuideUI({enable:enabled=>change({enabled}),settings:host.settings,journal:host.journal,hint:host.hint,
  replay:()=>{const f=host.read();if(f.stale||f.paused||f.busy)return;if(step?.kind==='move'){view.replay();if(!host.preferences().ghost)change({ghost:true});}else{const id=step?.kind==='fold'?'fold':'interact';document.getElementById(id)?.focus({preventScroll:true});}},
  dismiss:()=>{invitation.dismiss();offer=false;refresh();}});
 function resetChapter(){lastState=undefined;observedState=undefined;lastPreferences=undefined;step=undefined;puzzlePeek='';seenProgress.clear();invitation.resetChapter();offer=false;view.setRoute([],'reset');view.setTarget(null,'move');view.setVisible(false);ui.highlight(null);}
 function trackProgress(f:Frame){
  const tokens=[...f.visited].map(v=>'place:'+v).concat(f.state.flags.map(v=>'flag:'+v),f.state.collected.map(v=>'item:'+v),f.state.memories.map(v=>'memory:'+v),(f.state.clues??[]).map(v=>'clue:'+v),['rune:'+f.state.runeProgress],f.state.key?['key']:[]);
  let changed=false;for(const token of tokens)if(!seenProgress.has(token)){seenProgress.add(token);changed=true;}
  if(changed){invitation.progress();offer=false;}
 }
 function refresh(force=false){
  let f=host.read(),prefs=host.preferences();
  if(currentLevel!==f.level.id){resetChapter();currentLevel=f.level.id;}
  const selected=target(f),saved=prefs.target;
  // The intro previews a fresh island before restoring its checkpoint; do not
  // erase a valid saved target merely because that preview has no discoveries.
  if(f.started&&!f.stale&&!normalizingTarget&&saved?.levelId===f.level.id&&!sameTarget(saved.selection,selected)){
   normalizingTarget=true;
   try{host.savePreferences({...prefs,target:{levelId:f.level.id,selection:selected}});}
   finally{normalizingTarget=false;}
   f=host.read();prefs=host.preferences();
  }
  const resolved=target(f),select=document.getElementById('guide-target') as HTMLSelectElement|null;
  if(select)select.value=resolved.kind==='task'?'task:'+resolved.id:resolved.kind;
  if(observedState!==f.state){trackProgress(f);observedState=f.state;}
  const usable=prefs.enabled&&f.started&&!f.stale&&!f.graphicsLost&&!f.state.won&&!document.hidden;
  if(!usable){step=undefined;lastState=undefined;view.setVisible(false);ui.highlight(null);}
  else if(!f.paused&&!f.busy&&(force||lastState!==f.state||lastPreferences!==prefs)){
   step=planGuidance(f.level,f.state,target(f));lastState=f.state;lastPreferences=prefs;
   const here=f.level.nodes.find(n=>n.id===f.state.node)!;
   const ids=step.kind==='move'?step.path.slice(0,7):[];
   const points=ids.length?[here,...ids.map(id=>f.level.nodes.find(n=>n.id===id)!)]:[];
   view.setRoute(points,JSON.stringify([f.level.id,f.state.node,f.state.mode,ids]));
   const end=points.at(-1)??here;
   view.setTarget(step.kind==='complete'||step.kind==='unavailable'?null:end,step.kind==='move'||step.kind==='fold'||step.kind==='interact'||step.kind==='puzzle'?step.kind:'move');
  }
  view.setVisible(usable&&!f.paused&&!f.busy&&!!step&&step.kind!=='complete'&&step.kind!=='unavailable');
  if(!f.paused){ui.highlight(!usable||f.busy?null:step?.kind==='fold'?'#fold':step?.kind==='interact'||step?.kind==='puzzle'?'#interact':null);}
  else if(!document.querySelector('#puzzle-close')&&!document.querySelector('#clue-close'))ui.highlight(null);
  const task=resolved.kind==='task'?f.level.tasks.find(t=>t.id===resolved.id):undefined;
  const objective=resolved.kind==='discovery'?'寻找图外区域 · 先调查公开海岸的线索':task?.label??getObjective(f.level,f.state);
  let title=step?.title??'下一步，慢慢来',detail=step?.detail??'勾选开启后，领航员会根据你的当前位置示范。';
  if(step?.kind==='puzzle'){title='打开这里的机关';detail='点击亮框中的互动按钮，观察机关和已读笔记。需要时可在面板里逐步显示下一次操作。';}
  ui.render({enabled:prefs.enabled,playing:f.started&&!f.stale&&!f.state.won&&!f.graphicsLost&&!document.hidden,paused:f.paused,chapter:f.level.title,title,detail,objective,stats:`探索 ${f.visited.size} 处 · 航记 ${f.state.memories.length} · ${f.state.mode==='3d'?'立体空间':'平面视角'}`,canReplay:usable&&!f.busy&&!!step&&['move','fold','interact','puzzle'].includes(step.kind),moving:step?.kind==='move',offer});
 }
 function tick(dt:number){
  const f=host.read(),p=host.preferences();
  offer=invitation.update(dt,{active:f.started&&!f.paused&&!f.stale&&!f.graphicsLost&&!f.state.won&&!document.hidden&&document.hasFocus(),enabled:p.enabled,reminders:p.reminders});
  refresh();view.update(dt,{reduced:f.reduced,paused:f.paused||f.busy||document.hidden,folding:f.folding,showGhost:p.ghost});ui.updatePointer();
 }
 function suspend(){invitation.update(0,{active:false,enabled:host.preferences().enabled,reminders:host.preferences().reminders});offer=false;view.setVisible(false);ui.highlight(null);refresh();}
 function settingsMarkup(){
  const f=host.read(),p=host.preferences(),t=target(f),current=t.kind==='task'?'task:'+t.id:t.kind;
  const row=(id:string,checked:boolean,title:string,detail:string)=>`<label class="guide-setting"><input type="checkbox" id="${id}" ${checked?'checked':''}/><span>${title}<small>${detail}</small></span></label>`;
  const tasks=f.level.tasks.filter(t=>(!t.hiddenUntil||f.state.flags.includes(t.hiddenUntil))&&!taskComplete(t,f.state));
  return `<div class="eyebrow">把下一步，留给你亲自尝试</div><h2 id="modal-title">旅途引导</h2><p>开启后显示当前可走路线与操作位置。示范信使会带路，你仍然自由决定怎么走。</p>`+
   row('guide-enabled',p.enabled,'启用旅途引导','路线箭头、目标标记和当前操作提示。')+
   row('guide-ghost',p.ghost,'显示半透明信使示范','沿合法路线演示行走；减少动态时停在目标处。')+
   row('guide-puzzle-steps',p.puzzleSteps,'机关持续逐步指引','会揭示具体解法；关闭后仍可每次主动查看一步。')+
   row('guide-reminders',p.reminders,'停滞时提醒我可以开启','反复探索约 90 秒没有新发现时轻声询问；菜单、后台和静静思考不计时。')+
   `<label class="guide-target-label" for="guide-target">本章想去哪里<select id="guide-target"><option value="main" ${current==='main'?'selected':''}>跟随主线任务</option><option value="discovery" ${current==='discovery'?'selected':''}>主动寻找隐藏区域（揭示入口方向）</option>${tasks.map(t=>`<option value="task:${escapeHTML(t.id)}" ${current==='task:'+t.id?'selected':''}>${t.required?'主线':'支线'} · ${escapeHTML(t.label)}</option>`).join('')}</select></label><p>引导随当前机关与通路变化重新规划。随时关闭可继续自由探索。设置仅保存在本机旅程中。</p><button class="primary" id="guide-settings-close">返回旅程 <span>→</span></button>`;
 }
 function bindSettings(close:()=>void){
  const bind=(id:string,key:'enabled'|'ghost'|'puzzleSteps'|'reminders')=>(document.getElementById(id) as HTMLInputElement).onchange=e=>change({[key]:(e.target as HTMLInputElement).checked});
  bind('guide-enabled','enabled');bind('guide-ghost','ghost');bind('guide-puzzle-steps','puzzleSteps');bind('guide-reminders','reminders');
  (document.getElementById('guide-target') as HTMLSelectElement).onchange=e=>{const value=(e.target as HTMLSelectElement).value;const selection:GuideTarget=value==='main'||value==='discovery'?{kind:value}:{kind:'task',id:value.slice(5)};change({target:{levelId:host.read().level.id,selection}});};
  document.getElementById('guide-settings-close')!.onclick=close;
 }
 function decoratePuzzle(p:Puzzle){
  const f=host.read();document.getElementById('guide-puzzle-callout')?.remove();ui.highlight(null);if(f.stale)return;
  const area=document.createElement('section');area.id='guide-puzzle-callout';area.className='guide-puzzle-callout';area.setAttribute('aria-label','机关操作引导');
  document.querySelector('#modal-content .puzzle-actions')!.before(area);
  if(!host.preferences().enabled){area.innerHTML='<p>想看操作位置与行走示范？</p><button id="puzzle-guide-enable">开启旅途引导</button>';document.getElementById('puzzle-guide-enable')!.onclick=()=>{change({enabled:true});decoratePuzzle(p);};return;}
  if(f.state.flags.includes(p.reward)){area.innerHTML='<strong>机关已经响应</strong><p>点击“继续前行”，新的路线会接着指给你。</p>';ui.highlight('#puzzle-close',{reveal:true});return;}
  const values=puzzleState(p,f.state),key=JSON.stringify([f.level.id,p.id,values]),moves=solvePuzzle(p,values);
  const shown=host.preferences().puzzleSteps||puzzlePeek===key;
  if(!shown){area.innerHTML=`<strong>先观察，再试一步</strong><p>${escapeHTML(p.hints[0]??p.instructions)}</p><button id="guide-puzzle-reveal">指给我看下一步</button>`;document.getElementById('guide-puzzle-reveal')!.onclick=()=>{puzzlePeek=key;decoratePuzzle(p);};return;}
  if(!moves?.length){area.innerHTML='<p>当前没有可示范的按钮。可复原机关再试，原有通关记录不会受影响。</p>';ui.highlight('#puzzle-reset');return;}
  const index=moves[0],unit={circuit:'格灯片',mirrors:'面镜片',code:'枚旋钮',gears:'组齿轮',balance:'个砝码',pipes:'段管道'}[p.kind];
  area.innerHTML=`<strong>点击第 ${index+1} ${unit}一次</strong><p>青绿边框标出这一步。操作后会根据新局面重新指引，不会替你完成机关。</p>`;
  ui.highlight(`[data-puzzle-move="${index}"]`,{reveal:true});
 }
 return {refresh,tick,suspend,resetChapter,settingsMarkup,bindSettings,decoratePuzzle,attempt:()=>invitation.attempt(),
  restart:()=>{invitation.progress();seenProgress.clear();lastState=undefined;observedState=undefined;step=undefined;puzzlePeek='';offer=false;view.setRoute([],'restart');view.setTarget(null,'move');view.setVisible(false);ui.highlight(null);},
  clueOpened:()=>{if(host.preferences().enabled&&!host.read().stale)ui.highlight('#clue-close');},
  snapshot:()=>{const ghost=view.group.getObjectByName('guide-ghost')!,body=view.group.getObjectByName('guide-ghost-body')!;return {enabled:host.preferences().enabled,preferences:structuredClone(host.preferences()),target:structuredClone(target(host.read())),step:step?structuredClone(step):null,invitation:invitation.snapshot(),worldVisible:view.group.visible,ghost:{visible:view.group.visible&&ghost.visible,displayPosition:ghost.position.toArray(),bodyRotation:[body.rotation.x,body.rotation.y,body.rotation.z],bodyOffset:body.position.toArray()},highlight:document.querySelector('.guide-highlight')?.getAttribute('data-puzzle-move')??document.querySelector('.guide-highlight')?.id??null};}};
}
