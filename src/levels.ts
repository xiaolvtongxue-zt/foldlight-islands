import type { Level, Tile, Task, Puzzle, CodeRule, Island } from './types';
import { applyExplorationExpansion } from './secrets';

// Navigation is authored in 1.5-unit paving bays. Every island contains a
// five-row street network plus two northern spurs; island geometry is separate.
const spacing=1.5;
const rows=[['nnw','nn','nne'],['nw','n','ne'],['w','c','e'],['sw','s','se'],['ssw','ss','sse']];
const coastProfiles=[
  [3,-3,3,-3,3,-3],
  [-2,2,4,2,-2,-4],
  [3,1,-1,-3,-1,1,3],
  [-4,4,-4,4,-4,4,-4],
  [0,-3,-5,-3,0,3,5],
  [-4,3,-2,4,-3,2,-4,4],
  [3,-3,2,-2,3,-3,2,-2],
  [0,-4,-1,4,1,-3,2,5]
];
const id=(island:number,cell:string)=>`i${island}-${cell}`;
const task=(id:string,label:string,flags:string[],required=true):Task=>({id,label,flags,required});
type Spot=[number,string];
function make(index:number,title:string,subtitle:string,description:string,count:number,rises:number[],difficulty:string,biomes:NonNullable<Island['biome']>[],names:string[]):Level {
  const nodes:Tile[]=[],edges:[string,string][]=[],foldEdges:[string,string][]=[],islands:Island[]=[];
  const firstX=-(count*3-1)/2;let base=0;
  for(let i=0;i<count;i++){
    const x0=firstX+i*3,zc=coastProfiles[index][i],rise=rises[i]??0,variant=(i+index)%4;
    for(let r=0;r<5;r++)for(let c=0;c<3;c++)nodes.push({id:id(i,rows[r][c]),x:(x0+c)*spacing,z:(zc+r-2)*spacing,y:base+c*rise,label:`${names[i]} · ${r<2?'北街':r>2?'南岸':'横街'}`});
    // Outer avenues form two routes; cross streets and staggered central links
    // create loops, while missing cross segments make island interiors differ.
    for(let r=0;r<5;r++)for(let c=0;c<2;c++){
      if(index===1&&(r===1||r===3))continue; // Enclosed garden courts around a central avenue.
      if(index===3&&(r===1||r===3)&&c===(i+r)%2)continue; // Alternating sluice terraces.
      if(index===4&&(r===1||r===3)&&c===i%2)continue; // Observational courtyards.
      if(index===5&&(r===1||r===3)&&c===(i+r)%2)continue; // Branched dock fingers.
      if(index===0&&((variant===1&&r===1&&c===1)||(variant===2&&r===3&&c===0)))continue;
      edges.push([id(i,rows[r][c]),id(i,rows[r][c+1])]);
    }
    for(let r=0;r<4;r++)for(const c of [0,2]){
      if(index===2&&c!==(r+i)%2*2)continue; // Long ridge with alternating stair loops.
      if(index===6&&((c===0&&r===1)||(c===2&&r===2)))continue; // Archive aisles and cross corridors.
      if(index===7&&(r+i+c)%3===0)continue; // Final coast combines several loop proportions.
      edges.push([id(i,rows[r][c]),id(i,rows[r+1][c])]);
    }
    for(let r=0;r<4;r++)if(index!==0||(r+variant)%2===0||r===0)edges.push([id(i,rows[r][1]),id(i,rows[r+1][1])]);
    for(const [name,offset] of [['lookout',-3],['grove',-4]] as const)nodes.push({id:id(i,name),x:(x0+1)*spacing,z:(zc+offset)*spacing,y:base+rise,label:`${names[i]} · ${name==='lookout'?'北侧眺望台':'隐秘小径'}`});
    edges.push([id(i,'nn'),id(i,'lookout')],[id(i,'lookout'),id(i,'grove')]);
    if(i<count-1)foldEdges.push([id(i,'e'),id(i+1,'w')]);
    islands.push({x:(x0+1)*spacing,z:(zc-1)*spacing,w:4.25,d:10.65,y:base-.15,theme:i===count-1?'tower':biomes[i]==='garden'||biomes[i]==='observatory'?'garden':'village',biome:biomes[i],name:names[i]});
    base+=rise*2;
  }
  nodes.find(n=>n.id===id(0,'w'))!.kind='start';
  nodes.find(n=>n.id===id(count-1,'s'))!.kind='goal';
  return {id:index,title,subtitle,description,start:id(0,'w'),goal:id(count-1,'s'),nodes,edges,foldEdges,islands,hints:[],tasks:[],requiredFlags:[],gates:[],puzzles:[],difficulty};
}
function mark(l:Level,spot:Spot,extra:Partial<Tile>){const node=l.nodes.find(n=>n.id===id(...spot));if(!node)throw new Error(`Missing ${l.title} ${spot}`);Object.assign(node,extra);}
function gate(l:Level,bridge:number,requires:string[]=[],forbids:string[]=[]){l.gates!.push({edge:l.foldEdges[bridge],requires,forbids});}
const travelNotes:{title:string;text:string}[][]=[
  [
    {title:'码头的空椅子',text:'售票亭旁有一把补过三次的藤椅。摆渡人每天把它转向海面，说老伴以前总坐在这里，替迟到的旅客喊住最后一班船。'},
    {title:'信封上的盐',text:'墙缝里夹着一张没贴邮票的信封，收件地址只写着“父亲常去的那片海”。邮差没有退回它，只在封口画了一艘小船。'},
    {title:'午后的邮差',text:'广场的邮差午后会多走一条街，把面包送给独居的钟表匠。他记不清自己的生日，却记得每个收信人的脚步声。'},
    {title:'第一次值夜',text:'灯塔学徒在墙上刻下一道短线，记录第一次独自值夜。旁边后来多了很小的一行字：“今天没有船迷路。”'}
  ],
  [
    {title:'花盆里的船票',text:'入口的旧陶盆底下压着一张船票，日期是十五年前。园丁说那次他决定留下来，从一株小小的藤开始照顾这座庭院。'},
    {title:'风铃的来处',text:'风铃不是铸造的，而是用沉船里的餐铃修成。每年春天，孩子们替它系一根新绳，旧绳被仔细收进抽屉。'},
    {title:'守灯人的柠檬',text:'守灯人把最酸的柠檬留给自己，熟透的送给来访者。篮子里附着纸条：“远行的口袋要留一点地方，装路上遇见的好东西。”'},
    {title:'临海花台',text:'海风很大，花台上的植物都向陆地弯着腰。只有一株细小的白花长在石缝里，面朝着港口，像在数回来的人。'}
  ],
  [
    {title:'山脚的鞋匠',text:'鞋匠给每双登山鞋多缝一道线，不额外收钱。他年轻时送过山顶的邮件，知道脚底最后一针往往比天气预报可靠。'},
    {title:'海图背面',text:'一张旧海图的背面画满了鸟。绘图师每到一座岛就画一只，最后在空白处写下：“航路可以修正，它们总知道方向。”'},
    {title:'云层里的晾衣绳',text:'透镜台后拉着一条晾衣绳，上面只有两双袜子和一封打开的信。住在这里的人说，云替他洗衣服，风替他翻信纸。'},
    {title:'山顶的热汤',text:'灯塔门边留着一只带盖的汤罐。学徒每天多煮一份，给可能赶在天黑前上山的信使；没人来时，就连同月亮一起吃掉。'}
  ],
  [
    {title:'看潮人的小本子',text:'看潮人的记录里夹着孩子画的太阳。潮高、风向和船数写得整整齐齐，只有“女儿第一次来帮忙”一行被海水晕开了。'},
    {title:'齿轮旁的名字',text:'旧闸机底座刻着三代修闸人的名字。最年轻的那个刻得歪歪扭扭，旁边有人替他补了一朵花，却没有改正那几个字。'},
    {title:'校准台上的茶杯',text:'校准台的茶杯每隔一会儿就会轻轻响一下。修缮工说这不是故障，是水下的桨轮在告诉他：海还在这里，一切照常。'},
    {title:'涨潮之后',text:'水闸灯塔下的小木牌每次涨潮都会消失，退潮又露出来。上面写着修缮工给孩子的约定：“等海把路还回来，我们一起回家。”'}
  ],
  [
    {title:'没画完的星座',text:'观星人的草稿上有一组没有连完的星。他解释，朋友每年来这里加一条线，今年人还没到，所以天空也留着一处空白。'},
    {title:'镜庭里的猫',text:'镜庭曾住过一只总追光点的猫。它离开后，守园人仍把午后的光留在同一块石板上，偶尔会对着那里轻轻拍两下手。'},
    {title:'日晷下的棋局',text:'日晷下有半盘未下完的棋，两边的座椅都很旧。棋手约好日落时继续，后来一个去了远方，另一个一直替他留着那步棋。'},
    {title:'守夜人的窗',text:'星图灯塔的窗台上摆着三只小玻璃瓶，装的是不同季节收来的雨。守夜人说，星星太远，偶尔也得收藏一点落到手里的天空。'}
  ],
  [
    {title:'船员的名字',text:'起点邮站用旧船板做了公告栏，木纹里还认得出船员的名字。新邮差从不刷掉它们，只把最新的航期贴在名字旁边。'},
    {title:'中继站的午饭',text:'中继站修理工的饭盒里总有两份米饭。另一份是给路过的搬运工，他至今不知道对方叫什么，只知道那个人喜欢靠海坐。'},
    {title:'信号镜的划痕',text:'镜庭栏杆上有一道浅浅的划痕，是上一位信使量身高留下的。后来他长高了很多，却每次经过都蹲下来，和旧刻度比一比。'},
    {title:'远航灯下',text:'灯塔外墙贴着一张孩子画的地图，所有岛都画得挨在一起。守灯人没有纠正，说等长大以后，海会变宽，但记得的人不会变远。'}
  ],
  [
    {title:'借阅卡的最后一格',text:'接待岛最旧的借阅卡上，最后一格没有归还日期。管理员说那本书跟着主人去了很远的地方，哪天回来了，再填也不迟。'},
    {title:'版画的蓝色',text:'修复师在版画背面留下一小块原来的蓝。她不愿把旧颜色全部盖住，因为那是画家第一次看见这片海时调出来的颜色。'},
    {title:'索引里的错字',text:'索引回廊有一本书的名字拼错了四十年。每位管理员都知道，却没人舍得改：最早的馆员是个刚刚学会写字的老人。'},
    {title:'归还回声',text:'回声灯塔的登记本最后一页写着：“已归还：一份目录、几封旧信、一束灯光。”馆员留出下一行，准备记下新的来访者。'}
  ],
  [
    {title:'邮港的早晨',text:'归航邮港今天比往常热闹。面包师把开门时间提前，孩子们把空信封折成船。每个人都像在等什么，却又装作只是普通早晨。'},
    {title:'海图之外',text:'终航海图的边缘没有画尽。绘图师留下一大片空白，说这不是海的终点，而是留给后来的人，写下他们自己的出发。'},
    {title:'一封写给信使的信',text:'门牌台的石缝里藏着一封很短的信：“谢谢你替我们走那些远路。若有一天累了，也请告诉我们，你住在什么地方。”'},
    {title:'万象灯塔的留言',text:'终点的留言簿来自许多双不同的手。最后一页只有一句话：“灯已经亮了，剩下的路慢慢走。总有人认得你回来的脚步。”'}
  ]
];
function memory(l:Level,spots:Spot[]){spots.forEach((s,i)=>{const note=travelNotes[l.id][i];mark(l,s,{kind:'memory',label:note.title,lore:note.text});});}
function clue(l:Level,spot:Spot,clueId:string,title:string,text:string){mark(l,spot,{kind:'rune',label:title,clue:{id:clueId,title,text}});}
function side(l:Level,source:Spot,recipient:Spot,item:string,itemLabel:string,person:string,text:string){
  mark(l,source,{kind:item.includes('shell')?'shell':'parcel',collect:item,label:itemLabel,lore:`${itemLabel}也许正被某位居民惦记着。`});
  mark(l,recipient,{kind:'npc',label:person,interaction:{id:`give-${item}`,title:`交付${itemLabel}`,text,success:`${person}收下了${itemLabel}。这段支线委托已经完成。`,requires:[item],consumes:[item],grants:[`${item}-delivered`]}});
  l.tasks.push(task(`side-${item}`,`支线 · 把${itemLabel}带给${person}。`,[`${item}-delivered`],false));
}
function device(l:Level,spot:Spot,p:Puzzle){l.puzzles!.push(p);mark(l,spot,{kind:'beacon',label:p.title,puzzle:p.id});}
function circuit(puzzleId:string,title:string,size:number,seed:number[],reward:string):Puzzle {
  const toggles=Array.from({length:size*size},(_,i)=>[i,i%size>0?i-1:-1,i%size<size-1?i+1:-1,i>=size?i-size:-1,i<size*(size-1)?i+size:-1].filter(n=>n>=0));
  const initial=Array(size*size).fill(1);for(const click of seed)for(const n of toggles[click])initial[n]^=1;
  return {kind:'circuit',id:puzzleId,title,instructions:'点击灯片会翻转它与上下左右相邻灯片。让全部灯片同时亮起，修复这段供电。',reward,initial,size,toggles,target:Array(size*size).fill(1),hints:[
    '先观察一个开关会影响哪些灯。亮灯也会被再次按灭，次数的奇偶比按得快更重要。',
    '从顶行往下推：若上一行有熄灭的灯，按它正下方的开关；同一个开关按两次会抵消。',
    `若想对照一个可行方案，先重置面板，再各按一次这些位置：${seed.map(i=>`第${Math.floor(i/size)+1}行第${i%size+1}列`).join('、')}。`
  ]};
}
function mirrors(puzzleId:string,title:string,advanced:boolean,reward:string):Puzzle {
  type Layout={size:number;mirrors:number[];initial:number[];answer:number[];source:NonNullable<Puzzle['source']>;receiver:NonNullable<Puzzle['receiver']>;blocked:number[];directionHint:string};
  const layouts:Record<string,Layout>={
    'court-mirrors':{size:4,mirrors:[9,1,3,6,13],initial:[0,2,0,1,2],answer:[1,1,2,0,0],source:{row:2,col:-1,dir:0},receiver:{row:3,col:3},blocked:[0,14],directionHint:'先把入射光从左侧向上折到顶行，再沿顶行送向右侧接收器所在的列。'},
    'stars-mirrors':{size:5,mirrors:[16,6,9,24,22,13,4],initial:[0,0,0,0,0,1,2],answer:[1,1,2,1,2,0,0],source:{row:3,col:-1,dir:0},receiver:{row:0,col:2},blocked:[0,3,18],directionHint:'光要先升到第二行、走向最右边，再沿底部绕回接收器所在的中间列。顶行石墙会挡住看似更短的路。'},
    'voyage-mirrors':{size:5,mirrors:[3,18,19,9,6,21,12,20],initial:[0,0,0,0,0,0,1,2],answer:[1,2,1,2,1,2,0,0],source:{row:0,col:5,dir:2},receiver:{row:4,col:2},blocked:[2,23],directionHint:'这次光从右上方进入。先向下走，再在右侧折回上方，最后通过左侧的长竖线抵达底部接收器。'},
    'archive-mirrors':{size:5,mirrors:[18,19,24,21,11,0,7],initial:[0,0,0,0,0,1,2],answer:[1,2,1,2,2,0,0],source:{row:5,col:3,dir:3},receiver:{row:2,col:0},blocked:[13,3],directionHint:'光从下方进入后不能直接向上。先在右下角绕一圈，再转到左侧，向上走到与接收器相同的行。'},
    'final-mirrors':{size:6,mirrors:[13,31,34,10,11,29,27,0,18],initial:[0,0,0,0,0,0,0,1,2],answer:[2,2,1,1,2,1,2,0,0],source:{row:2,col:-1,dir:0},receiver:{row:0,col:3},blocked:[14,2,24],directionHint:'先往底边走，再从右侧回到上方。光还需要绕过右上角，回到第四列，最后向上进入接收器。不要让最初的光直撞中央石墙。'}
  };
  const spec=layouts[puzzleId];if(!spec)throw new Error(`Missing mirror layout ${puzzleId}`);
  const {size,mirrors:positions,initial,source,receiver,blocked}=spec;
  return {kind:'mirrors',id:puzzleId,title,instructions:'点击镜片，在透光、斜杠与反斜杠之间切换。让入射光真正经过棋盘，到达接收器。暗色墙格会挡住光。',reward,size,initial,mirrors:positions,source,receiver,blocked,hints:[
    '跟着当前可见的光走。镜片可以让光转弯，也可以处于透光状态；不是每一面镜子都需要参与。',
    spec.directionHint,
    `参考路径：${positions.flatMap((cell,i)=>spec.answer[i]?[`第${Math.floor(cell/size)+1}行第${cell%size+1}列用${spec.answer[i]===1?'／':'＼'}`]:[]).join('；')}。其余镜片设为透光。`
  ]};
}
function code(l:Level,spot:Spot,puzzleId:string,title:string,target:number[],reward:string,notes:Spot[]){
  const size=target.length;let codeRules:CodeRule[],texts:string[];
  let reasoning=size===3?'把第二位暂记作一个未知数，用两条差值关系表示另外两位，再代入总和。':'选一位作为未知数，沿三条差值关系写出其余各位；最后用总和确定这个未知数。';
  if(size===3){
    codeRules=[{kind:'sum',indices:[0,1,2],value:target.reduce((a,b)=>a+b,0)},{kind:'difference',indices:[0,1],value:target[0]-target[1]},{kind:'difference',indices:[2,0],value:target[2]-target[0]},{kind:'allDifferent',indices:[0,1,2]}];
    texts=[`门牌从左到右共有三位，每位只取 0、1、2、3、4。三位相加等于 ${target.reduce((a,b)=>a+b,0)}。`,`第一位比第二位多 ${target[0]-target[1]}。`,`第三位比第一位多 ${target[2]-target[0]}。`,'三位数字互不相同。旋钮的排列顺序就是笔记里的第一、第二、第三位。'];
  }else{
    const secondGreater=target[1]>target[0];
    codeRules=[{kind:'sum',indices:[0,1,2,3],value:target.reduce((a,b)=>a+b,0)},{kind:'difference',indices:secondGreater?[1,0]:[0,1],value:Math.abs(target[0]-target[1])},{kind:'difference',indices:[2,0],value:target[2]-target[0]},{kind:'difference',indices:[3,1],value:target[3]-target[1]}];
    texts=[`门牌从左到右共有四位，每位只取 0、1、2、3、4。四位数字的总和是 ${target.reduce((a,b)=>a+b,0)}。`,`${secondGreater?'第二位比第一位':'第一位比第二位'}多 ${Math.abs(target[0]-target[1])}。`,`第三位比第一位多 ${target[2]-target[0]}。`,`第四位比第二位多 ${target[3]-target[1]}。`];
  }
  if(puzzleId==='star-code'){
    codeRules=[{kind:'allDifferent',indices:[0,1,2]},...[0,1,2].map(i=>({kind:'not' as const,indices:[i],value:0})),...[0,1,2].map(i=>({kind:'not' as const,indices:[i],value:4})),{kind:'less',indices:[0,2]},{kind:'less',indices:[2,1]}];
    texts=['三个旋钮从左到右编号，每位可取0至4；三位数字互不相同。','所有位置都不使用数字0。','所有位置也不使用数字4。','第一位小于第三位，第三位又小于第二位。'];
    reasoning='把被排除的数字划掉，剩下三种数字必须各用一次。再按笔记中的大小关系决定它们的位置。';
  }else if(puzzleId==='voyage-code'){
    codeRules=[{kind:'equal',indices:[0,1]},{kind:'sum',indices:[0,2],value:6},{kind:'sum',indices:[0,1,2],value:8},{kind:'less',indices:[0,2]}];
    texts=['从左到右的三位旋钮都取0至4。第一位与第二位相同。','第一位与第三位的和为6。','全部三位相加等于8。','第三位比第一位大。相同数字在这个门牌里是允许的。'];
    reasoning='先比较两条总和：全部三位的和，减去第一与第三位的和，剩下的正是第二位。再利用相等关系。';
  }else if(puzzleId==='final-code'){
    codeRules=[{kind:'allDifferent',indices:[0,1,2,3]},...[0,1,2,3].map(i=>({kind:'not' as const,indices:[i],value:0})),{kind:'sum',indices:[0,3],value:5},{kind:'difference',indices:[1,0],value:2},{kind:'less',indices:[1,3]}];
    texts=['四位旋钮都取0至4，但这扇门不用0，其余四种数字各出现一次。','最左与最右两位相加等于5。','第二位比第一位多2。','第四位大于第二位。'];
    reasoning='先列出能满足第二位比第一位多2的数字对，再用两端总和确定第四位；比较第四位与第二位即可排除错误选择。';
  }
  const clueIds=notes.map((s,i)=>{const key=`${puzzleId}-note-${i+1}`;clue(l,s,key,`${title} · 笔记 ${i+1}`,texts[i]);return key;});
  device(l,spot,{kind:'code',id:puzzleId,title,instructions:`${size}枚旋钮使用0至4五种数字。把岛上找到的笔记放在一起推理，按从左到右的次序设置门牌。`,reward,initial:Array(size).fill(0),target,size,symbols:['0','1','2','3','4'],rules:texts,codeRules,clueIds,hints:[
    '附近岛屿藏着四份笔记。读过的内容会收入任务手册，把数量关系按从左到右的位置写下来。',
    reasoning,
    `进一步帮助：第${size===3?2:1}位是 ${target[size===3?1:0]}。把这个数字代回已读笔记，逐条检查条件，确定其余位置。`
  ]});
}

const harbor=make(0,'潮汐邮港','第一章 · 点亮出发的街巷','六片邮港街区被海风吹散。探索北侧小径，修复邮站供电，请邮差为第一束灯光标记航路。',6,[0,0,0,0,0,0],'入门 · 观察与尝试',['harbor','harbor','harbor','garden','harbor','harbor'],['旧码头','灯芯巷','配电邮站','邮差广场','渡船街','潮汐灯塔']);
mark(harbor,[1,'grove'],{kind:'key',label:'北巷灯芯'});
device(harbor,[2,'c'],circuit('harbor-circuit','邮站配电盘',3,[0,8],'harbor-grid'));
clue(harbor,[0,'lookout'],'harbor-wiring','电工留下的便笺','每个开关只改变自己和上下左右相邻灯片；开关按两次，灯会恢复原样。');
clue(harbor,[1,'nnw'],'harbor-cross','邮差的观察','配电盘的暗灯分成两组，分别靠近相对的两个角。角落的开关只会影响三盏灯。');
mark(harbor,[3,'n'],{kind:'npc',label:'航路邮差',interaction:{id:'harbor-dispatch',title:'请邮差标记航路',text:'邮差：带上北巷灯芯，把配电邮站修好，我就能标出通往灯塔的航路。',success:'邮差在海图上添上最后一段航路，灯塔方向的投影桥开放了。',requires:['key','harbor-grid'],grants:['dispatch']}});
gate(harbor,2,['harbor-grid']);gate(harbor,4,['dispatch']);harbor.requiredFlags=['harbor-grid','dispatch'];
harbor.tasks=[task('lamp','探索灯芯巷的北侧小径，寻找灯芯。',['key']),task('grid','修复配电邮站中央的灯阵。',['harbor-grid']),task('dispatch','拜访邮差广场的航路邮差。',['dispatch'])];
side(harbor,[0,'nw'],[2,'sw'],'letter','褪色的旧信','配电邮站的旅人','旅人：旧信落在出发码头的西北角。若你找到它，能替我带回来吗？');
side(harbor,[3,'grove'],[4,'se'],'blue-shell','蓝纹贝壳','渡船街的孩子','孩子：邮差广场北边的小路，有一枚能听见海风的蓝纹贝壳。');
harbor.hints=['海风把旧信吹向西北，旅人却还在码头等候。','有些连接只有在平面中看得见，灯芯却藏在深处。','邮站里修好的灯，也会照亮远方的桥。','出发并不总是向前，街角也有值得停留的故事。'];
memory(harbor,[[0,'grove'],[1,'se'],[3,'lookout'],[5,'grove']]);

const court=make(1,'风栖庭院','第二章 · 把光送进花园','风铃能打开庭院入口，玻璃镜片却仍把光引向错误的方向。沿六座花园寻找居民与灯芯，让光穿过回廊。',6,[0,0,.2,0,0,0],'进阶 · 光路与支路',['garden','garden','mirror','garden','garden','harbor'],['藤蔓入口','风铃庭','镜面温室','藏灯花径','守灯人庭院','临海花台']);
mark(court,[1,'grove'],{kind:'switch',label:'庭院风铃',interaction:{id:'ring-bell',title:'敲响黄铜风铃',text:'风铃连接着东侧的花园桥。',success:'风铃响起，通往镜面温室的桥苏醒了。',grants:['bell']}});
device(court,[2,'c'],mirrors('court-mirrors','温室折光台',false,'court-beam'));
mark(court,[3,'grove'],{kind:'key',label:'花径灯芯'});
mark(court,[4,'n'],{kind:'npc',label:'庭院守灯人',interaction:{id:'repair-lantern',title:'请守灯人装好提灯',text:'守灯人：风铃、温室的光路和灯芯都准备好，我就能装好提灯。',success:'守灯人合上提灯的玻璃罩，临海花台开放了。',requires:['key','bell','court-beam'],grants:['lantern-ready']}});
gate(court,1,['bell']);gate(court,2,['court-beam']);gate(court,4,['lantern-ready']);court.requiredFlags=['bell','court-beam','lantern-ready'];
court.tasks=[task('bell','寻找风铃庭北侧的风铃。',['bell']),task('beam','让温室折光台的光抵达接收器。',['court-beam']),task('lamp','探索藏灯花径，寻找灯芯。',['key']),task('keeper','拜访守灯人，准备远行的提灯。',['lantern-ready'])];
clue(court,[1,'lookout'],'court-light','园丁的玻璃图解','斜杠镜让向右的光转向上方；反斜杠镜让向右的光转向下方。透光状态不会改变方向。');
clue(court,[2,'sse'],'court-unused','折光台维护记录','这里有多余的镜片。正确的光路未必经过每一面镜子，沿光线逐段观察就好。');
side(court,[0,'grove'],[3,'sw'],'garden-shell','潮声贝壳','藏灯花径的园丁','园丁：入口庭院的林间尽头，有我遗落的潮声贝壳。');
side(court,[2,'nnw'],[5,'se'],'seeds','温室种袋','临海花台的育苗人','育苗人：温室西北角存着耐盐的种子，能替我捎来吗？');
court.hints=['温室里的光不会穿过石墙，但会沿镜片改变方向。','细小的种子装着一整座花园的将来。','风铃声的尽头，是另一段看不见的桥。','走到小径尽头，才能听见庭院最安静的一面。'];
memory(court,[[0,'nw'],[1,'se'],[4,'grove'],[5,'lookout']]);

const clouds=make(2,'云尽灯塔','第三章 · 给山巅寄一封信','七座台地沿云海升起。找回海图、返回邮站盖印，再把散落在街巷里的门牌笔记拼在一起，打开高塔航路。',7,[0,.25,.25,0,.25,0,0],'挑战 · 折返与数字推理',['harbor','ridge','ridge','archive','ridge','observatory','ridge'],['山脚邮港','旧邮站','海图台地','门牌档案亭','云梯街','透镜平台','云尽灯塔']);
mark(clouds,[2,'grove'],{kind:'parcel',collect:'chart',label:'旧航路海图'});
mark(clouds,[1,'n'],{kind:'npc',label:'旧邮站邮差',interaction:{id:'stamp-chart',title:'交付海图盖印',text:'老邮差：海图留在第三座台地北边。取回来，我会为高塔航路盖印。',success:'邮差给海图盖了印，通往门牌档案亭的桥开放了。',requires:['chart'],consumes:['chart'],grants:['courier-seal']}});
code(clouds,[3,'c'],'cloud-code','山巅门牌锁',[2,1,3],'cloud-vault',[[0,'lookout'],[2,'nnw'],[3,'ssw'],[1,'sse']]);
mark(clouds,[4,'grove'],{kind:'key',label:'云梯灯芯'});
mark(clouds,[5,'nw'],{kind:'beacon',label:'高塔透镜',interaction:{id:'align-lens',title:'校准黄铜透镜',text:'黄铜透镜等待着灯芯、邮站的印记和已经打开的门牌航路。',success:'透镜转向云海，最后一座岛的桥亮起了。',requires:['key','courier-seal','cloud-vault'],grants:['lens-aligned']}});
gate(clouds,2,['courier-seal']);gate(clouds,3,['cloud-vault']);gate(clouds,5,['lens-aligned']);clouds.requiredFlags=['courier-seal','cloud-vault','lens-aligned'];
clouds.tasks=[task('chart','取回海图台地的海图，交给旧邮站。',['courier-seal']),task('lock','收集街巷笔记，推理山巅门牌锁。',['cloud-vault']),task('lamp','寻找云梯街深处的灯芯。',['key']),task('lens','前往透镜平台，校准高塔透镜。',['lens-aligned'])];
side(clouds,[0,'grove'],[4,'sw'],'ridge-shell','山脚贝壳','云梯街的远航人','远航人：若你在山脚眺望台找到贝壳，替我带来一些故乡的声音。');
side(clouds,[3,'grove'],[6,'se'],'parcel','登山补给','云尽灯塔的学徒','学徒：档案亭北边的小径上有一份登山补给，我在最后一座岛等它。');
clouds.hints=['旧海图要带回邮站，一段回头路也能打开未来。','笔记记录的是数字之间的关系，单看任何一张都不完整。','石阶保留高度，投影只会连接同高的桥头。','透镜旁的人看过最多次云海，却仍记得山脚的潮声。'];
memory(clouds,[[0,'ne'],[2,'se'],[5,'lookout'],[6,'grove']]);

const sluice=make(3,'潮汐水闸','第四章 · 在潮水之间通行','古老水闸让七座岛屿轮流露出通路。返回同一座阀门改变潮位，取回齿轮，再修复泵站的联动灯阵。',7,[0,0,.25,.25,0,.2,0],'困难 · 可逆环境与联动',['harbor','sluice','sluice','sluice','ridge','observatory','harbor'],['看潮港','潮位阀岛','旧闸机','联动泵站','灯芯台地','校准台','水闸灯塔']);
mark(sluice,[1,'c'],{kind:'valve',label:'潮位阀门',interaction:{id:'tide-valve',title:'切换水闸高低水位',text:'低水位露出北侧石阶，高水位托起东侧浮桥。取物后需要回到这里。',toggle:'water-low'}});
mark(sluice,[1,'grove'],{kind:'parcel',collect:'gear',label:'水下齿轮'});sluice.gates!.push({edge:[id(1,'nn'),id(1,'lookout')],requires:['water-low']});
mark(sluice,[2,'lookout'],{kind:'switch',label:'水闸齿轮座',interaction:{id:'repair-sluice',title:'装回水闸齿轮',text:'齿轮藏在阀岛北侧水下石阶，取回后装在这个底座上。',success:'齿轮咬合，泵站通路已经开启。',requires:['gear'],consumes:['gear'],grants:['sluice-open']}});
device(sluice,[3,'c'],circuit('sluice-circuit','泵站联动灯阵',4,[0,3,5,10,12],'pump-ready'));
mark(sluice,[4,'grove'],{kind:'key',label:'潮汐灯芯'});
mark(sluice,[5,'n'],{kind:'beacon',label:'潮流校准器',interaction:{id:'tide-calibration',title:'校准潮流刻度',text:'泵站与灯芯准备好之后，潮流刻度才能重新归零。',success:'校准器归零，水闸灯塔前的浮桥回到了航路。',requires:['pump-ready','key'],grants:['tide-aligned']}});
gate(sluice,1,['found:gear'],['water-low']);gate(sluice,2,['sluice-open']);gate(sluice,3,['pump-ready']);gate(sluice,5,['tide-aligned']);sluice.requiredFlags=['sluice-open','pump-ready','tide-aligned'];
sluice.tasks=[task('gear','调查阀岛的水下支路，取回齿轮。',['found:gear']),task('sluice','让浮桥恢复通行，把齿轮装回旧闸机。',['sluice-open']),task('pump','修复联动泵站的灯阵。',['pump-ready']),task('lamp','带着灯芯前往校准台。',['tide-aligned'])];
clue(sluice,[0,'lookout'],'sluice-tides','看潮人的水位记录','退潮让北侧石阶露出水面；涨潮才会托起通往东岸的浮桥。阀门两种状态各有用途。');
clue(sluice,[2,'sse'],'sluice-grid','泵站电工手记','联动灯片只关心按动次数的奇偶。若上面一行还有暗灯，可试着用它正下方的开关修正。');
side(sluice,[0,'grove'],[4,'sw'],'tide-shell','潮汐贝壳','灯芯台地的看潮人','看潮人：出发港北侧草径里有一枚贝壳，替我带回来换一段旧潮汐的故事。');
side(sluice,[3,'grove'],[6,'se'],'toolkit','防潮工具包','水闸灯塔的修缮工','修缮工：泵站北侧小径存着防潮工具包，我需要它维修灯塔。');
sluice.hints=['阀门没有永久正确的位置，取物与渡桥需要不同的潮位。','齿轮离开底座多年，潮水仍记得它的声音。','同一只开关再按一次，会把刚才的变化撤回。','灯光从泵站传来，海水开始按原来的节奏呼吸。'];
memory(sluice,[[0,'ne'],[2,'grove'],[5,'grove'],[6,'lookout']]);

const stars=make(4,'星图花园','第五章 · 读懂星光的笔记','七座观星庭院把光、星图和门牌联系在一起。先让折光仪接收到光，再读懂古碑与散落笔记，寻找末岛灯芯。',7,[0,.25,0,.25,0,0,0],'专家 · 光路与符号推理',['garden','observatory','observatory','garden','observatory','archive','observatory'],['观星入口','初光镜庭','月影园','潮纹回廊','日晷台','星历档案','星图灯塔']);
device(stars,[1,'c'],mirrors('stars-mirrors','星光折射仪',true,'star-beam'));
stars.runeOrder=['moon','wave','sun'];
for(const [i,rune,label] of [[2,'moon','月'],[3,'wave','潮'],[4,'sun','日']] as const)mark(stars,[i,'lookout'],{kind:'rune',label:`${label}之碑`,interaction:{id:`rune-${rune}`,title:`触碰「${label}」符文`,text:'三座石碑等待被读懂的次序；前庭的碑文记录着它们之间的关系。',rune,grants:['stars-aligned']}});
clue(stars,[1,'nnw'],'stars-poem','前庭碑文','月亮唤起潮汐，潮水迎来太阳。最先是夜的守望者，最后是天明。');
code(stars,[5,'c'],'star-code','星历门牌锁',[1,3,2],'star-code-open',[[0,'grove'],[2,'ssw'],[4,'nne'],[3,'sse']]);
mark(stars,[6,'grove'],{kind:'key',label:'星图灯芯'});
gate(stars,1,['star-beam']);gate(stars,4,['stars-aligned']);gate(stars,5,['star-code-open']);stars.requiredFlags=['star-beam','stars-aligned','star-code-open'];
stars.tasks=[task('beam','校正初光镜庭的光路。',['star-beam']),task('stars','阅读碑文，让三座星图石碑回应。',['stars-aligned']),task('lock','整理星历笔记，打开档案中的门牌锁。',['star-code-open']),task('lamp','寻找星图灯塔背后的灯芯。',['key'])];
side(stars,[0,'nw'],[3,'s'],'lens','备用镜片','潮纹回廊的观星人','观星人：入口西北角的备用镜片能修好我的望远镜。');
side(stars,[2,'grove'],[6,'se'],'star-letter','观星家书','星图灯塔的守夜人','守夜人：月影园北边的小径藏着一封寄往这里的家书。');
stars.hints=['石碑写下顺序，却没有把所有事都写在同一张纸上。','透光也是镜片的一种选择，先沿着已经出现的光走。','星历笔记中的每个差值，都是另一位数字的约束。','星光之下的道路，属于愿意回头寻找线索的人。'];
memory(stars,[[0,'lookout'],[1,'grove'],[4,'grove'],[6,'lookout']]);

const voyage=make(5,'远航灯塔','第六章 · 接通远方的信号','八片海域串起邮站、水闸、配电阵和中继镜。把旧海图带回来，让光和电依次穿过群岛，再推理最后一道门牌。',8,[0,.25,.25,0,.25,0,0,0],'大师 · 三种机关接力',['harbor','ridge','sluice','sluice','mirror','harbor','archive','finale'],['远航邮站','海图小岛','潮汐中继站','中继配电岛','信号镜庭','透镜装配台','航标档案','远航灯塔']);
mark(voyage,[1,'grove'],{kind:'parcel',collect:'chart',label:'远航海图'});
mark(voyage,[0,'lookout'],{kind:'npc',label:'远航邮差',interaction:{id:'voyage-chart',title:'将远航海图交回邮站',text:'第二座岛深处的海图需要带回盖印，才能进入中继站。',success:'海图已经盖印，中继站的通路开放了。',requires:['chart'],consumes:['chart'],grants:['courier-seal']}});
mark(voyage,[2,'c'],{kind:'valve',label:'中继站潮位阀',interaction:{id:'voyage-valve',title:'切换中继站水位',text:'降水露出透镜所在的支路，升水托起通往配电岛的桥。',toggle:'water-low'}});
mark(voyage,[2,'grove'],{kind:'parcel',collect:'relay-lens',label:'中继透镜'});voyage.gates!.push({edge:[id(2,'nn'),id(2,'lookout')],requires:['water-low']});
device(voyage,[3,'c'],circuit('voyage-circuit','中继配电阵',4,[0,1,4,5,8,9,11],'relay-grid'));
device(voyage,[4,'c'],mirrors('voyage-mirrors','远航信号镜',true,'relay-beam'));
mark(voyage,[5,'lookout'],{kind:'beacon',label:'中继灯座',interaction:{id:'relay-beacon',title:'安装透镜，点亮中继灯',text:'带着中继透镜，确认供电和信号光路都已接通，再来安装。',success:'中继灯稳定地亮起，航标档案的桥已经开放。',requires:['relay-lens','relay-grid','relay-beam'],consumes:['relay-lens'],grants:['relay-lit']}});
code(voyage,[6,'c'],'voyage-code','远航门牌锁',[2,2,4],'voyage-lock',[[0,'nnw'],[3,'ssw'],[5,'grove'],[1,'sse']]);
mark(voyage,[7,'grove'],{kind:'key',label:'远航灯芯'});
mark(voyage,[7,'nw'],{kind:'beacon',label:'远航校准器',interaction:{id:'home-beacon',title:'校准远航灯塔',text:'中继信号和灯芯都准备好后，最后一束光才能指向归途。',success:'远航灯塔已校准，带灯芯走向圆环吧。',requires:['relay-lit','key'],grants:['home-lit']}});
gate(voyage,1,['courier-seal']);gate(voyage,2,['found:relay-lens'],['water-low']);gate(voyage,3,['relay-grid']);gate(voyage,4,['relay-beam']);gate(voyage,5,['relay-lit']);gate(voyage,6,['voyage-lock']);voyage.requiredFlags=['courier-seal','relay-grid','relay-beam','relay-lit','voyage-lock','home-lit'];
voyage.tasks=[task('chart','取回海图小岛的海图，交回起点邮站。',['courier-seal']),task('lens','调查中继站的水下支路，取出透镜。',['found:relay-lens']),task('grid','恢复中继配电岛的供电。',['relay-grid']),task('beam','让信号镜把光送到接收器。',['relay-beam']),task('relay','把透镜安装在中继灯座上。',['relay-lit']),task('code','结合沿途笔记，打开远航门牌锁。',['voyage-lock']),task('home','找到末岛灯芯，校准远航灯塔。',['home-lit'])];
side(voyage,[1,'sw'],[5,'sw'],'letter','船员家书','装配台的船员','船员：海图小岛南侧有一封家书，能替我带来吗？');
side(voyage,[3,'grove'],[7,'se'],'relay-shell','荧纹海贝','远航灯塔的学徒','学徒：配电岛北侧小径的海贝，会在夜里显出美丽的纹路。');
voyage.hints=['把海图带回起点之后，向前的路才会更远。','水位帮助你取回透镜，也会暂时阻挡东侧的浮桥。','供电、光路与透镜分别属于不同的中继装置。','远航门牌的笔记沿着来路分散，手册会替你记住读过的字。'];
memory(voyage,[[0,'ne'],[2,'se'],[4,'grove'],[7,'lookout']]);

const archive=make(6,'回声档案馆','第七章 · 在旧记录里寻找明天','八座档案岛保存着没有寄出的回声。校对目录，推理四位门牌，再沿旧电路和反射走廊，找回被封存的灯光。',8,[0,0,.25,0,.25,0,.25,0],'大师 · 四位推理与空间追踪',['harbor','archive','archive','garden','archive','ridge','mirror','archive'],['回声接待岛','遗页街','目录门厅','纸页庭院','旧档案配电室','索引回廊','反射阅览室','回声灯塔']);
mark(archive,[1,'grove'],{kind:'parcel',collect:'folio',label:'失落的目录页'});
mark(archive,[0,'lookout'],{kind:'npc',label:'档案馆管理员',interaction:{id:'archive-catalog',title:'交还失落目录页',text:'遗页街北侧的小路有缺失的目录。请带回来，门厅才会开放。',success:'目录补全，门厅通路已经开启。',requires:['folio'],consumes:['folio'],grants:['catalog-ready']}});
code(archive,[2,'c'],'archive-code','四位目录门牌',[3,1,4,2],'archive-door',[[0,'nnw'],[1,'ssw'],[2,'nw'],[2,'grove']]);
device(archive,[4,'c'],circuit('archive-circuit','档案室联动电路',4,[0,2,5,7,8,13],'archive-grid'));
device(archive,[6,'c'],mirrors('archive-mirrors','回声反射走廊',true,'archive-beam'));
mark(archive,[7,'grove'],{kind:'key',label:'封存的回声灯芯'});
mark(archive,[7,'nw'],{kind:'npc',label:'回声灯塔馆员',interaction:{id:'archive-register',title:'登记找回的灯芯',text:'馆员：让阅览室光路接通，再把找回的灯芯带来登记。',success:'馆员在最后一页记下你的名字，灯芯可以回到圆环了。',requires:['archive-beam','key'],grants:['ledger-seal']}});
gate(archive,1,['catalog-ready']);gate(archive,2,['archive-door']);gate(archive,4,['archive-grid']);gate(archive,6,['archive-beam']);archive.requiredFlags=['catalog-ready','archive-door','archive-grid','archive-beam','ledger-seal'];
archive.tasks=[task('catalog','找回遗页街的目录页，交给接待岛管理员。',['catalog-ready']),task('code','整理四份档案笔记，推理目录门牌。',['archive-door']),task('grid','让旧档案配电室恢复供电。',['archive-grid']),task('mirror','把反射阅览室的光送回接收器。',['archive-beam']),task('register','找回封存灯芯，并向末岛馆员登记。',['ledger-seal'])];
clue(archive,[3,'nnw'],'archive-circuit-note','旧电路批注','观察一行的暗灯，可以决定下一行哪些开关需要被按下。不要急着同时改动多处。');
clue(archive,[5,'nnw'],'archive-reflection-note','反射走廊图注','光从左边进入，最后要回到顶边。向下走到尽头之后，也许还要向左折返。');
side(archive,[0,'grove'],[3,'sw'],'print','褪色版画','纸页庭院的修复师','修复师：接待岛北侧存着一张褪色版画，我想把它的颜色留住。');
side(archive,[3,'grove'],[6,'se'],'archive-lens','阅读镜片','反射阅览室的读者','读者：纸页庭院北边有备用镜片，我的放大镜正缺一块。');
archive.hints=['目录缺失的地方，有人一直在等待一个归还的人。','四位门牌不需要猜测，把差值写成同一个未知数即可。','一条光路也像阅读，从起点开始，一段一段地继续。','回声不是重复过去，而是让旧记录终于抵达收信人。'];
memory(archive,[[0,'ne'],[3,'lookout'],[5,'grove'],[7,'lookout']]);

const finale=make(7,'万象归航','终章 · 为每一种归途留灯','八片群岛汇集了旅程中的全部知识。让电路、海图、镜阵、潮位和四位门牌彼此回应，点亮连接所有归途的光。',8,[0,.25,0,.25,0,.25,0,.25],'终极 · 多系统推理',['harbor','sluice','archive','mirror','sluice','observatory','finale','finale'],['归航邮港','总配电岛','终航海图库','万象镜庭','深潮阀站','归航门牌台','星海中继岛','万象灯塔']);
device(finale,[1,'c'],circuit('final-circuit','归航总配电盘',4,[2,4,5,7,8,9,10],'atlas-grid'));
mark(finale,[2,'grove'],{kind:'parcel',collect:'final-chart',label:'终航海图'});
mark(finale,[0,'lookout'],{kind:'npc',label:'归航邮差',interaction:{id:'final-chart',title:'盖印终航海图',text:'终航海图库北边保存着最后的海图。取回它，我会标出万象镜庭的航路。',success:'海图盖印，镜庭方向的航路已经开放。',requires:['final-chart'],consumes:['final-chart'],grants:['final-seal']}});
device(finale,[3,'c'],mirrors('final-mirrors','万象折光镜阵',true,'atlas-beam'));
mark(finale,[4,'c'],{kind:'valve',label:'深潮阀门',interaction:{id:'final-valve',title:'切换深潮阀站水位',text:'北侧透镜在水下，东侧浮桥依靠潮水托起。',toggle:'water-low'}});
mark(finale,[4,'grove'],{kind:'parcel',collect:'final-lens',label:'星海透镜'});finale.gates!.push({edge:[id(4,'nn'),id(4,'lookout')],requires:['water-low']});
code(finale,[5,'c'],'final-code','万象归航门牌',[1,3,2,4],'atlas-lock',[[0,'ssw'],[2,'nnw'],[4,'nne'],[5,'ssw']]);
mark(finale,[6,'grove'],{kind:'key',label:'归航灯芯'});
mark(finale,[6,'nw'],{kind:'beacon',label:'星海中继灯',interaction:{id:'final-relay',title:'安装星海透镜',text:'找齐灯芯与星海透镜，并打开归航门牌后，在这里接通中继光。',success:'星海中继灯亮起，万象灯塔已向你开放。',requires:['final-lens','atlas-lock','key'],consumes:['final-lens'],grants:['final-relay']}});
mark(finale,[7,'nw'],{kind:'beacon',label:'万象灯塔校准台',interaction:{id:'final-alignment',title:'校准万象灯塔',text:'这座灯塔等待星海中继的光，也等待你一路带回来的灯芯。',success:'所有航路在此相接。带着灯芯走向圆环，完成这段归途。',requires:['final-relay','key'],grants:['atlas-lit']}});
gate(finale,1,['atlas-grid']);gate(finale,2,['final-seal']);gate(finale,3,['atlas-beam']);gate(finale,4,['found:final-lens'],['water-low']);gate(finale,5,['atlas-lock']);gate(finale,6,['final-relay']);finale.requiredFlags=['atlas-grid','final-seal','atlas-beam','atlas-lock','final-relay','atlas-lit'];
finale.tasks=[task('grid','修复总配电岛的灯阵。',['atlas-grid']),task('chart','从海图库取回终航海图，交回归航邮港。',['final-seal']),task('mirrors','校正万象镜庭的折射光路。',['atlas-beam']),task('lens','探索深潮阀站，取出星海透镜。',['found:final-lens']),task('code','用沿途四份笔记推理归航门牌。',['atlas-lock']),task('relay','找到灯芯，并为星海中继灯安装透镜。',['final-relay']),task('final','前往末岛，校准万象灯塔。',['atlas-lit'])];
side(finale,[0,'grove'],[3,'sw'],'home-shell','归航海贝','万象镜庭的老船长','老船长：起点北侧有一枚海贝，能替我把这段海的声音留住吗？');
side(finale,[3,'grove'],[7,'se'],'last-letter','最后的家书','万象灯塔的守望者','守望者：镜庭北边留下了一封家书，我在终点等它，也等每个平安归来的人。');
finale.hints=['所有学过的事情都在这里相遇，但不必同时解决。','先让手边的装置回应，再去寻找它打开的下一段路。','没有被忘记的小路，最后都会成为回家的方向。','世界有平面，也有深处；归途有灯光，也有等待你的人。'];
memory(finale,[[0,'ne'],[2,'lookout'],[5,'lookout'],[7,'grove']]);

export const levels:Level[]=[harbor,court,clouds,sluice,stars,voyage,archive,finale];
applyExplorationExpansion(levels);
