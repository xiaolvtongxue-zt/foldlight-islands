export interface GuidePresentation {
 enabled:boolean;playing:boolean;paused:boolean;chapter:string;title:string;detail:string;
 objective:string;stats:string;canReplay:boolean;moving:boolean;offer:boolean;
}
interface Actions {enable(value:boolean):void;settings():void;replay():void;journal():void;hint():void;dismiss():void;}

/** DOM presentation only. It never moves the player or changes a puzzle. */
export function createGuideUI(actions:Actions){
 const root=document.createElement('div');root.id='guide-ui';
 root.innerHTML=`<section id="guide-panel" class="hidden" aria-label="旅途引导">
 <div class="guide-heading"><span id="guide-chapter"></span><button id="guide-disable" aria-label="关闭旅途引导" title="关闭旅途引导">×</button></div>
 <div class="guide-step-copy" aria-live="polite" aria-atomic="true"><h2 id="guide-title"></h2><p id="guide-detail"></p></div>
 <p id="guide-objective"></p><small id="guide-stats"></small>
 <div class="guide-buttons"><button id="guide-replay">再看示范</button><button id="guide-manage">引导设置</button></div>
 <div class="guide-links"><button id="guide-journal">任务手册</button><button id="guide-hint">分层提示</button></div>
 </section>
 <aside id="guide-offer" class="hidden" aria-label="可选的引导邀请"><p>似乎在这里绕了一会儿。</p><span>需要一位信使示范下一步吗？</span><div><button id="guide-accept">开启引导</button><button id="guide-dismiss">本章先不用</button></div></aside>
 <div id="guide-pointer" class="hidden" aria-hidden="true">下一步<span>↓</span></div>`;
 document.body.append(root);
 const button=document.createElement('button');button.id='guide-settings';button.className='guide-header-button';button.textContent='引导';button.setAttribute('aria-label','打开旅途引导设置');button.onclick=actions.settings;document.querySelector('.top-actions')!.prepend(button);
 const choice=document.createElement('label');choice.className='intro-guide-choice';choice.innerHTML='<input type="checkbox" id="intro-guide-enabled"/><span>启用旅途引导<small>路线箭头与信使示范 · 随时关闭</small></span>';
 document.querySelector('#start')!.before(choice);
 const find=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
 find<HTMLInputElement>('intro-guide-enabled').onchange=e=>actions.enable((e.target as HTMLInputElement).checked);
 find('guide-disable').onclick=()=>actions.enable(false);find('guide-manage').onclick=actions.settings;
 find('guide-replay').onclick=actions.replay;find('guide-journal').onclick=actions.journal;find('guide-hint').onclick=actions.hint;
 find('guide-accept').onclick=()=>actions.enable(true);find('guide-dismiss').onclick=actions.dismiss;
 const write=(id:string,value:string)=>{const el=find(id);if(el.textContent!==value)el.textContent=value;};
 let highlighted:HTMLElement|null=null;
 function highlight(selector:string|null,options?:{reveal?:boolean}){
  const next=selector?document.querySelector<HTMLElement>(selector):null;
  if(highlighted!==next){highlighted?.classList.remove('guide-highlight');highlighted=next;highlighted?.classList.add('guide-highlight');}
  if(options?.reveal)highlighted?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  updatePointer();
 }
 function updatePointer(){
  const pointer=find('guide-pointer');
  if(!highlighted?.isConnected||highlighted.getClientRects().length===0){pointer.classList.add('hidden');return;}
  const r=highlighted.getBoundingClientRect();
  let left=0,top=0,right=innerWidth,bottom=innerHeight;
  const card=highlighted.closest<HTMLElement>('.modal-card');
  if(card){
   const clip=card.getBoundingClientRect();
   left=Math.max(left,clip.left+card.clientLeft);top=Math.max(top,clip.top+card.clientTop);
   right=Math.min(right,clip.left+card.clientLeft+card.clientWidth);bottom=Math.min(bottom,clip.top+card.clientTop+card.clientHeight);
  }
  const visibleLeft=Math.max(r.left,left),visibleTop=Math.max(r.top,top),visibleRight=Math.min(r.right,right),visibleBottom=Math.min(r.bottom,bottom);
  const visible=visibleRight>visibleLeft&&visibleBottom>visibleTop;
  pointer.classList.toggle('hidden',!visible);
  if(!visible)return;
  pointer.style.left=`${Math.max(38,Math.min(innerWidth-38,(visibleLeft+visibleRight)/2))}px`;
  pointer.style.top=`${Math.max(8,visibleTop-38)}px`;
 }
 return {
  render(p:GuidePresentation){
   const shown=p.enabled&&p.playing&&!p.paused;
   find('guide-panel').classList.toggle('hidden',!shown);document.body.classList.toggle('guide-active',shown);
   button.setAttribute('aria-pressed',String(p.enabled));find<HTMLInputElement>('intro-guide-enabled').checked=p.enabled;
   write('guide-chapter',p.chapter+' · 领航中');write('guide-title',p.title);write('guide-detail',p.detail);
   write('guide-objective',p.objective);write('guide-stats',p.stats);
   find<HTMLButtonElement>('guide-replay').disabled=!p.canReplay;write('guide-replay',p.moving?'再看示范':'定位操作');
   find('guide-offer').classList.toggle('hidden',!p.offer||!p.playing||p.paused||p.enabled);
  },highlight,updatePointer,
 };
}
