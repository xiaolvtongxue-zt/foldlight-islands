import type { Level, Tile, Puzzle, Interaction, Island } from './types';

type Spot=[number,string];
const tile=(l:Level,s:Spot)=>{const t=l.nodes.find(n=>n.id===`i${s[0]}-${s[1]}`);if(!t)throw new Error(`Secret anchor missing: ${l.title} ${s}`);return t;};
function investigate(l:Level,spot:Spot,label:string,action:Interaction){
  const t=tile(l,spot);if(t.interaction||t.collect||t.puzzle||t.clue||t.kind==='memory'||t.kind==='key')throw new Error(`Secret investigation would overwrite ${l.title} ${t.id}`);
  Object.assign(t,{kind:'rune',label,unlisted:true,interaction:action});
}
function gears(id:string,title:string,size:number,toggles:number[][],presses:number[],reward:string):Puzzle {
  const target=Array(toggles.length).fill(0);for(const button of presses)for(const ring of toggles[button])target[ring]=(target[ring]+1)%size;
  return {id,title,kind:'gears',size,initial:Array(target.length).fill(0),target,toggles,reward,instructions:`${target.length}组刻度环共享传动齿轮。每个控制钮会把它连接的环前进一格，转满${size}格回到起点。让所有标记同时对齐目标刻度。`,hints:[
    '先观察每个控制钮同时推动哪些环。一个环对齐后，仍可能被另一只控制钮带动。',
    '把每只控制钮需要转几次记下来，逐环相加并按刻度数取余；一整圈会回到原处。',
    `需要具体帮助时，先重置，再按面板编号依次操作：${presses.map(i=>i+1).join('、')}。`
  ]};
}
function balance(id:string,title:string,weights:number[],arms:[number,number],counts:[number,number],answer:number[],reward:string):Puzzle {
  return {id,title,kind:'balance',size:weights.length,weights,arms,balanceCounts:counts,initial:weights.map(()=>0),reward,instructions:`点击砝码，在架上、左盘和右盘之间切换。全部砝码都必须装载，左盘${counts[0]}枚、右盘${counts[1]}枚；左力臂${arms[0]}、右力臂${arms[1]}，两侧力矩要相等。`,hints:[
    '平衡取决于重量乘以力臂。左右重量不一定相同，还要检查每侧砝码数量。',
    arms[0]===arms[1]?'先算全部砝码总重量，平分后再找满足数量限制的组合。':'先用两侧力臂之比求出应分配的总重量，再从砝码里凑出满足数量的组合。',
    `一个可行分配是：左盘放${weights.filter((_,i)=>answer[i]===1).join('、')}；右盘放${weights.filter((_,i)=>answer[i]===2).join('、')}。`
  ]};
}
function pipes(id:string,title:string,size:number,masks:number[],initial:number[],source:NonNullable<Puzzle['source']>,receiver:NonNullable<Puzzle['receiver']>,reward:string):Puzzle {
  return {id,title,kind:'pipes',size,pipeMasks:masks,initial,source,receiver,blocked:masks.flatMap((m,i)=>m===0?[i]:[]),reward,instructions:'点击管件顺时针旋转。让入口的水流到达接收口，并让所有接入水路的开口严密相接；没有接入的备用管件可以不参与。',hints:[
    '先从入口追踪水会流到哪里。管口必须彼此相对，水路中的悬空开口会漏水。',
    '先让终点的单口接收管朝向邻接管，再从入口逐段接过去。弯管的两个开口会一起旋转。',
    `可行参考方向对应面板重置后各格顺时针次数：${masks.flatMap((m,i)=>m?[`第${Math.floor(i/size)+1}行第${i%size+1}列转${(4-initial[i])%4}次`]:[]).join('；')}。`
  ]};
}
function replacePuzzle(l:Level,id:string,replacement:Puzzle){const i=l.puzzles!.findIndex(p=>p.id===id);if(i<0)throw new Error(`Missing main puzzle ${id}`);l.puzzles![i]=replacement;const t=l.nodes.find(t=>t.puzzle===id)!;t.label=replacement.title;}

interface Pocket { flag:string; nodes:Record<'entry'|'threshold'|'c'|'w'|'e'|'nw'|'n',Tile>; }
function pocket(l:Level,key:string,anchorIndex:number,name:string,biome:NonNullable<Island['biome']>):Pocket {
  const anchor=tile(l,[anchorIndex,'grove']),flag=`secret:${key}`;
  const positions=[['entry',0,-1],['threshold',0,-2],['c',0,-3],['w',-1,-3],['e',1,-3],['nw',-1,-4],['n',0,-4]] as const;
  const nodes={} as Pocket['nodes'];
  for(const [cell,x,z] of positions){const t:Tile={id:`secret-${key}-${cell}`,x:anchor.x+x*1.5,y:anchor.y,z:anchor.z+z*1.5,label:`${name} · ${cell==='entry'||cell==='threshold'?'旧栈道':'隐蔽石径'}`,hiddenUntil:flag};nodes[cell]=t;l.nodes.push(t);}
  const links:[string,string][]=[['entry','threshold'],['threshold','c'],['c','w'],['c','e'],['w','nw'],['nw','n'],['n','c']];
  l.edges.push([anchor.id,nodes.entry.id],...links.map(([a,b])=>[nodes[a as keyof typeof nodes].id,nodes[b as keyof typeof nodes].id] as [string,string]));
  l.islands.push({name,biome,theme:biome==='garden'||biome==='observatory'?'garden':'village',x:anchor.x,z:anchor.z-5.25,w:4.25,d:3.15,y:anchor.y-.15,hiddenUntil:flag});
  return {flag,nodes};
}
function secretPuzzle(l:Level,p:Pocket,puzzle:Puzzle){l.puzzles!.push(puzzle);Object.assign(p.nodes.w,{kind:'beacon',label:puzzle.title,puzzle:puzzle.id});}
function souvenir(l:Level,p:Pocket,key:string,label:string,lore:string,requires:string[]){
  Object.assign(p.nodes.e,{kind:'parcel',collect:key,label,lore});
  l.gates!.push({edge:[p.nodes.c.id,p.nodes.e.id],requires});
  l.tasks.push({id:`secret-task-${key}`,label:`隐秘探索 · ${label}：完成此处的装置并留下一份纪念。`,required:false,flags:[`found:${key}`,...requires],hiddenUntil:p.flag});
}
function story(p:Pocket,id:string,title:string,text:string){Object.assign(p.nodes.nw,{kind:'rune',label:title,clue:{id,title,text}});}
function resident(p:Pocket,id:string,name:string,text:string){Object.assign(p.nodes.n,{kind:'npc',label:name,interaction:{id,title:`与${name}交谈`,text,success:text,grants:[`spoken:${id}`]}});}

export function applyExplorationExpansion(levels:Level[]){
  // Preserve reward IDs so the existing quest chain remains authoritative.
  replacePuzzle(levels[5],'voyage-circuit',balance('voyage-circuit','中继起重平衡台',[1,2,3,4,5,7],[1,1],[3,3],[1,2,1,2,2,1],'relay-grid'));
  levels[5].tasks.find(t=>t.id==='grid')!.label='配平中继起重台，让装卸通路恢复。';
  replacePuzzle(levels[6],'archive-circuit',gears('archive-circuit','档案索引齿轮',5,[[0,1],[1,2],[0,2]],[0,0,1,2,2,2],'archive-grid'));
  levels[6].tasks.find(t=>t.id==='grid')!.label='校正档案索引齿轮，让书库通路对齐。';
  replacePuzzle(levels[7],'final-circuit',pipes('final-circuit','归航总输水台',3,[6,3,6,9,12,10,0,0,8],[1,2,1,3,2,1,0,0,2],{row:0,col:-1,dir:0},{row:2,col:2},'atlas-grid'));
  levels[7].tasks.find(t=>t.id==='grid')!.label='接通归航总输水台，恢复港口水路。';
  const renames:[number,string,string][]=[[5,'中继配电岛','吊装平衡岛'],[6,'旧档案配电室','索引齿轮室'],[7,'总配电岛','总输水岛']];
  for(const [chapter,before,after] of renames){const l=levels[chapter];for(const island of l.islands)if(island.name===before)island.name=after;for(const t of l.nodes){if(t.label)t.label=t.label.replaceAll(before,after);}}
  levels[5].description='八片海域串起邮站、水闸、吊装平衡台和中继镜。带回海图，配平装卸台，把光送过群岛，再推理最后一道门牌。';
  levels[6].description='八座档案岛保存着没有寄出的回声。校对目录，推理四位门牌，再校正索引齿轮，沿反射走廊找回被封存的灯光。';
  levels[7].description='八片群岛汇集了旅程中的知识。让输水管、海图、镜阵、潮位和门牌彼此回应，点亮连接所有归途的光。';
  tile(levels[5],[5,'lookout']).interaction!.text='带着中继透镜，确认吊装台已配平、信号光路已接通，再来安装。';
  tile(levels[5],[7,'se']).interaction!.text='学徒：吊装平衡岛北侧小径的海贝，会在夜里显出美丽的纹路。';
  const gearNote=tile(levels[6],[3,'nnw']).clue!;gearNote.title='索引齿轮批注';gearNote.text='每只旋钮推动两枚刻度环。转满一圈等于没有变化；记录旋钮次数，再把所有联动影响叠加到每一枚环上。';
  tile(levels[6],[3,'nnw']).label=gearNote.title;
  levels[5].hints[2]='吊装平衡、信号光路与中继透镜分别服务不同的装置。';

  const harbor=levels[0],h=pocket(harbor,'harbor',0,'潮痕旧测站','harbor');
  investigate(harbor,[0,'ss'],'被潮水浸湿的残图',{id:'harbor-fragment',title:'查看残图上的记号',text:'残图画着三道潮痕，角落写着：最浅的刻线旁有一处旧站。',success:'你记住了残图上的潮痕位置。',grants:['harbor-fragment']});
  investigate(harbor,[0,'sse'],'石墙上异常的潮痕',{id:'harbor-tidemark',title:'对照残图检查潮痕',text:'这几道刻线像是人为标记。也许港内还有一张残图能说明它们。',success:'你沿着潮痕摸到隐蔽的石扣。北侧旧栈道露出，通往一座废弃测站。',requires:['harbor-fragment'],reveal:h.flag});
  secretPuzzle(harbor,h,pipes('harbor-secret-pipes','旧测站回水管',3,[0,0,2,5,6,10,0,9,12],[0,0,1,1,2,3,0,2,1],{row:1,col:-1,dir:0},{row:0,col:2},'harbor-secret-flow'));
  souvenir(harbor,h,'tide-compass','潮汐铜罗盘','铜罗盘的指针已经不再指北，却准确地记着旧测站最后一次退潮的方向。',['harbor-secret-flow']);
  story(h,'harbor-secret-story','站长最后的测量','旧测站关闭那天，站长仍把潮位记完才锁门。他说潮水不会因为没有人看见，就停止来回。');
  resident(h,'harbor-retired-surveyor','退休测潮员','我以为再也没人会沿着那几道潮痕找到这里。能让旧水管重新流动，已经比一封回信更好了。');

  const court=levels[1],g=pocket(court,'garden',1,'雨后侧园','garden');
  const pots:Spot[]=[[0,'nnw'],[0,'sse'],[1,'ssw']];
  pots.forEach((s,i)=>investigate(court,s,`干涸的陶盆 ${i+1}`,{id:`garden-pot-${i}`,title:'给陶盆浇水',text:'盆沿有浅浅的引水槽，土里还有活着的根。',success:'水沿盆底的小槽流走，远处传来一次轻微的石轮声。',grants:[`garden-water-${i}`]}));
  investigate(court,[1,'ss'],'藤叶后的引水石',{id:'garden-side-gate',title:'检查引水石的回响',text:'三条细小水道汇入这块石头。附近的陶盆似乎都与它相连。',success:'三条水道汇合，藤叶后的石门向两边滑开。雨后侧园重新见到了光。',requires:['garden-water-0','garden-water-1','garden-water-2'],reveal:g.flag});
  Object.assign(g.nodes.w,{kind:'switch',label:'花粉风箱',interaction:{id:'garden-pollen',title:'轻推花粉风箱',text:'旧风箱对着花床，轻轻推动便能让花粉落到新芽上。',success:'花粉越过小小花床，封闭的花苞开始松动。',grants:['garden-pollinated']}});
  Object.assign(g.nodes.n,{kind:'npc',label:'侧园的育种人',interaction:{id:'garden-harvest',title:'请育种人查看新芽',text:'育种人：先让风箱把花粉带过来，我才能分出一份健康的种苗。',success:'育种人分出一株新苗，将它放进东方的陶罐。',requires:['garden-pollinated'],grants:['garden-seedbed']}});
  souvenir(court,g,'rain-seedling','雨铃花幼苗','小陶罐里带着侧园的泥土。幼苗会在雨声里张开叶子，育种人说它不需要知道海有多大。',['garden-seedbed']);
  story(g,'garden-secret-story','写在陶罐底部','侧园曾是两位园丁的实验地。一人负责新芽，一人负责记录。后来他们离开了，花仍沿着他们设计的水道长大。');

  const ridge=levels[2],r=pocket(ridge,'ridge',2,'影缝远眺台','observatory');
  investigate(ridge,[1,'nne'],'石栏上的空画框',{id:'ridge-empty-frame',title:'观察画框与山影',text:'石框里没有画。边缘刻着一只横向的眼睛，旁边写着：把远近放在同一张纸上。',success:'你记住了石框指向的那条影缝。',grants:['ridge-frame']});
  investigate(ridge,[2,'ssw'],'两面错开的山影',{id:'ridge-flat-shadow',title:'从平面观察影缝',text:'山影之间总差着一段。空画框上的记号似乎提过另一种观看方法。',success:'平面中的山影拼成一个完整箭头，隐藏在北侧的远眺台显出了轮廓。',requires:['ridge-frame'],allowedMode:'2d',reveal:r.flag});
  secretPuzzle(ridge,r,gears('ridge-secret-gears','远眺台六分仪',4,[[0,1],[1,2],[0,2]],[0,2,2],'ridge-sextant'));
  souvenir(ridge,r,'shadow-lens','影线观测片','观测片上只有一条细线，转到合适角度却能看见整座山的轮廓。',['ridge-sextant']);
  story(r,'ridge-secret-story','没有画的画家','画家在这里住过一个冬天，留下的画框全是空的。他说最想保留的山影每天都会改变，所以只留下观看它的位置。');
  resident(r,'ridge-watcher','山影记录员','你找到的不是一条新山路，而是一个从来没人站对过的角度。这里的六分仪还等着有人重新校准。');

  const sluice=levels[3],s=pocket(sluice,'sluice',0,'旧闸洞回声室','sluice');
  investigate(sluice,[1,'nne'],'低潮线上的旧闸孔',{id:'sluice-low-cave',title:'检查低潮露出的闸孔',text:'孔洞仍藏在水面下。附近的潮位阀也许能让旧石刻露出来。',success:'低潮露出一枚旧闸钥印。你认出了它与看潮港北侧暗门的对应，回声室入口打开了。',requires:['water-low'],reveal:s.flag});
  secretPuzzle(sluice,s,pipes('sluice-secret-pipes','回声室排水管',4,[0,0,0,2,3,6,3,12,10,9,12,0,12,0,0,0],[0,0,0,1,2,3,1,2,1,3,2,0,1,0,0,0],{row:3,col:-1,dir:0},{row:0,col:3},'sluice-secret-drained'));
  souvenir(sluice,s,'old-diving-bell','微型潜水钟','小铜钟曾挂在第一批修闸人的腰间。排尽水后，钟舌又能发出一声很轻的回响。',['sluice-secret-drained']);
  story(s,'sluice-secret-story','闸洞里的刻痕','墙上每一道刻痕都对应一次夜间抢修。最下面的字迹写着：路修好以后，不要忘了给回来的人也留一盏灯。');
  resident(s,'sluice-diver','老潜水员','这间回声室有独立的回程栈道，主闸涨水也不会把你困在这里。以前我们总得把退路先修好，才敢往水下走。');

  const stars=levels[4],o=pocket(stars,'stars',3,'隐星平衡台','observatory');
  const sights:Spot[]=[[2,'nnw'],[3,'nnw'],[4,'nnw']];
  sights.forEach((spot,i)=>investigate(stars,spot,['残缺的月刻','偏移的潮刻','朝向地面的日刻'][i],{id:`stars-sighting-${i}`,title:'观察天文标记的方向',text:'这枚标记没有指向天空，而是指向另一座花园的石阶。',success:'你记录了一条通向潮纹回廊的观测线。',grants:[`stars-sight-${i}`]}));
  investigate(stars,[3,'ss'],'三线相交的刻度石',{id:'stars-hidden-platform',title:'对照三处观测线',text:'刻度石上缺着三条方向。附近庭院的天文标记也许能补全它们。',success:'三条观测线在北侧相交，一座被树影遮住的平衡台显露出来。',requires:['stars-sight-0','stars-sight-1','stars-sight-2'],reveal:o.flag});
  secretPuzzle(stars,o,balance('stars-secret-balance','星象悬臂秤',[1,2,3,4],[1,1],[2,2],[1,2,2,1],'stars-secret-balanced'));
  souvenir(stars,o,'pocket-orrery','掌心星仪','四颗小星珠安静地悬在指针两侧。它不预测未来，只记录某个夜晚恰好相等的重量。',['stars-secret-balanced']);
  story(o,'stars-secret-story','天文学家的午睡','天文学家总在白天睡觉，却特地把这座秤留在树荫里。他说星星有自己的时间，人也该有。');
  resident(o,'stars-apprentice','守秤的学徒','师傅把星珠的重量写在底座上，却没有替我分好左右。他说，能自己找到平衡的人才会记得它。');

  const voyage=levels[5],d=pocket(voyage,'dock',4,'废船坞吊装台','harbor');
  const tools=tile(voyage,[4,'ssw']);Object.assign(tools,{kind:'parcel',label:'船坞修理扳手',collect:'dock-wrench',unlisted:true,lore:'扳手柄上刻着吊装台的旧编号。'});
  investigate(voyage,[4,'ss'],'停住的岸边起重机',{id:'dock-crane-repair',title:'修复起重机锁销',text:'锁销卡死了，附近也许还有能转动它的修理工具。',success:'扳手松开锁销，起重机提起北侧旧栈道，废船坞吊装台重新连回了岸。',requires:['dock-wrench'],consumes:['dock-wrench'],reveal:d.flag});
  secretPuzzle(voyage,d,gears('dock-secret-gears','吊装台传动轮',5,[[0,1],[1,2],[2,3],[0,3]],[0,0,1,2,3,3],'dock-secret-raised'));
  souvenir(voyage,d,'shipyard-badge','旧船坞徽章','徽章上没有船名，只刻着一把锤子和一盏小灯。船匠说，好船要能载人出发，也能带人回来。',['dock-secret-raised']);
  story(d,'dock-secret-story','未完工的小船','船坞角落留着一艘儿童木船，最后一块船板还没钉上。船匠把它当成约定：只要有人愿意再来，这里就不算彻底关门。');
  resident(d,'dock-carpenter','最后的船匠','外面的起重机修好以后，我才听见脚步声又回来了。把传动轮对准，旧船坞还愿意再工作一次。');

  const archive=levels[6],a=pocket(archive,'archive',2,'书架后的留声室','archive');
  investigate(archive,[1,'nne'],'按来访年份排列的索引',{id:'archive-year-index',title:'查看目录的年份索引',text:'几张目录卡背面写着同一段年份，边角还有半枚书架编号。',success:'你记下了年份索引里的半枚编号。',grants:['archive-year']});
  investigate(archive,[2,'sse'],'按作者姓名排列的索引',{id:'archive-name-index',title:'查看目录的姓名索引',text:'作者索引的卡片边缘压着另一半书架编号。',success:'你记下了姓名索引里的另一半编号。',grants:['archive-name']});
  investigate(archive,[2,'nnw'],'墙边没有标签的书架',{id:'archive-secret-shelf',title:'用两份目录定位书架',text:'书架没有题名，只留着需要拼合的年份和姓名标记。',success:'两份索引指向同一格。你轻推书架，露出一间保存声音的旧房间。',requires:['archive-year','archive-name'],reveal:a.flag});
  Object.assign(a.nodes.c,{kind:'rune',label:'入馆登记簿',interaction:{id:'archive-voice-arrival',title:'拨动入馆记录的铜签',text:'留声室的整理方式，或许写在最里面的旧规章上。',success:'第一枚铜签落入槽内，记录开始按来访顺序播放。',grants:['archive-voice-arrival']}});
  Object.assign(a.nodes.w,{kind:'rune',label:'借阅姓名册',interaction:{id:'archive-voice-name',title:'拨动借阅姓名的铜签',text:'借阅之前应当先完成入馆登记。',success:'第二枚铜签对齐，尘封的声音有了清楚的名字。',requires:['archive-voice-arrival'],grants:['archive-voice-name']}});
  Object.assign(a.nodes.n,{kind:'rune',label:'归还回执盒',interaction:{id:'archive-voice-return',title:'拨动归还回执的铜签',text:'归还记录需要接在来访与借阅姓名之后。',success:'三段记录接成完整的来访，留声匣从暗格中滑了出来。',requires:['archive-voice-name'],grants:['archive-voice-complete']}});
  souvenir(archive,a,'echo-cylinder','回声蜡筒','蜡筒里录着一个人第一次借书时小心报出自己姓名的声音。没有伟大的事件，却有人认真保存了它。',['archive-voice-complete']);
  story(a,'archive-secret-story','留声室旧规章','先记来访，再录借阅人的姓名，最后收好归还回执。馆员相信，一次完整的来访不该只剩一个书名。');

  const finale=levels[7],f=pocket(finale,'finale',5,'三向信号观海台','finale');
  const bearings:Spot[]=[[1,'nne'],[3,'nne'],[5,'nne']];
  bearings.forEach((spot,i)=>investigate(finale,spot,['指向归航港的信号镜','指向深潮站的信号镜','指向星海的信号镜'][i],{id:`final-bearing-${i}`,title:'校正方位信号',text:'镜边有一个尚未对准的方位刻痕。',success:'一道细光投向归航门牌台的北侧，留下一个稳定的方向。',grants:[`final-bearing-${i}`]}));
  investigate(finale,[5,'ss'],'三个方向汇合的罗盘石',{id:'final-secret-horizon',title:'连起三处方位信号',text:'罗盘石等待三座岛上的方位光，它们必须各自对准。',success:'三束方位光汇合，北侧海雾中露出一座观海台。它一直在等待最后一位信使。',requires:['final-bearing-0','final-bearing-1','final-bearing-2'],reveal:f.flag});
  secretPuzzle(finale,f,balance('final-secret-balance','归航潮汐天平',[1,2,3,4,5],[2,3],[3,2],[1,2,1,2,1],'final-secret-balanced'));
  souvenir(finale,f,'homeward-medallion','归航纪念章','纪念章正面是一盏灯，背面留着空白。守望者说，最后的名字应该由带它回家的人自己刻上。',['final-secret-balanced']);
  story(f,'final-secret-story','雾里的最后一张桌子','观海台上只有一张桌子和两把椅子。一把朝海，一把朝路。写下这段记录的人，把另一把留给了下一位发现这里的人。');
  resident(f,'final-keeper','观海台守望者','原来最后一片海雾，也会有人找到。这里没有必须赶完的差事；坐一会儿，看看自己走过的路吧。');
}
