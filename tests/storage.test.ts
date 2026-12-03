import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVE_JOURNEY_KEY as ACTIVE, JOURNEY_PREFIX as PREFIX, LEGACY_SAVE_KEYS, createJourneyStore, type StorageBackend } from '../src/storage';

type Operation='get'|'set'|'remove'|'key';
type Event={operation:Operation;phase:'before'|'after';key:string;value?:string};
/** Synchronous hooks model a different tab interleaving individual Web Storage calls. */
class MemoryStorage implements StorageBackend {
 readonly data:Map<string,string>;
 private hooks:{matches:(event:Event)=>boolean;run:()=>void}[]=[];
 constructor(values:Record<string,string>={}){this.data=new Map(Object.entries(values));}
 get length(){return this.data.size;}
 once(matches:(event:Event)=>boolean,run:()=>void){this.hooks.push({matches,run});}
 private emit(event:Event){const index=this.hooks.findIndex(h=>h.matches(event));if(index<0)return;const [hook]=this.hooks.splice(index,1);hook.run();}
 getItem(key:string){this.emit({operation:'get',phase:'before',key});const value=this.data.get(key)??null;this.emit({operation:'get',phase:'after',key});return value;}
 setItem(key:string,value:string){this.emit({operation:'set',phase:'before',key,value});this.data.set(key,value);this.emit({operation:'set',phase:'after',key,value});}
 removeItem(key:string){this.emit({operation:'remove',phase:'before',key});this.data.delete(key);this.emit({operation:'remove',phase:'after',key});}
 key(index:number){this.emit({operation:'key',phase:'before',key:String(index)});const value=[...this.data.keys()][index]??null;this.emit({operation:'key',phase:'after',key:String(index)});return value;}
}
const at=(operation:Operation,phase:Event['phase'],key:string)=>(e:Event)=>e.operation===operation&&e.phase===phase&&e.key===key;

test('a fresh journey is empty, does not mutate unrelated storage and survives reload',()=>{
 const storage=new MemoryStorage({'unrelated-setting':'keep'}),first=createJourneyStore(storage);
 assert.equal(first.read(),null);assert.equal(first.isCurrent(),true);assert.equal(storage.getItem(ACTIVE),null);
 assert.equal(first.write('first checkpoint'),true);
 assert.equal(storage.getItem(PREFIX+'initial'),'first checkpoint');assert.equal(storage.getItem('foldlight-v4'),null);
 assert.equal(createJourneyStore(storage).read(),'first checkpoint');assert.equal(storage.getItem('unrelated-setting'),'keep');
});

test('legacy priority is deterministic and a new initial checkpoint supersedes later legacy writes',()=>{
 const storage=new MemoryStorage(Object.fromEntries(LEGACY_SAVE_KEYS.map(key=>[key,key+' checkpoint']))),journey=createJourneyStore(storage);
 assert.equal(journey.read(),'foldlight-v4 checkpoint');storage.removeItem('foldlight-v4');assert.equal(journey.read(),'foldlight-v3 checkpoint');
 assert.equal(journey.write('migrated progress'),true);storage.setItem('foldlight-v4','old browser writes later');
 assert.equal(createJourneyStore(storage).read(),'migrated progress');
});

test('any present marker permanently suppresses legacy fallback, including empty or missing-data markers',()=>{
 for(const marker of ['', 'reset-with-no-checkpoint', '{malformed marker}']){
  const storage=new MemoryStorage({[ACTIVE]:marker,'foldlight-v4':'completed legacy',[PREFIX+'initial']:'old initial'});
  assert.equal(createJourneyStore(storage).read(),null);
 }
});

test('reset isolates a fresh journey and deletes only known game storage',()=>{
 const storage=new MemoryStorage({[ACTIVE]:'previous',[PREFIX+'previous']:'completed',[PREFIX+'older']:'orphan',...Object.fromEntries(LEGACY_SAVE_KEYS.map(k=>[k,'legacy'])),'unrelated-setting':'keep','foldlight-v5':'not managed','foldlight:journey-other':'not a journey key'});
 const oldTab=createJourneyStore(storage),resetting=createJourneyStore(storage,()=> 'next');
 assert.deepEqual(resetting.reset(),{status:'reset',cleanupComplete:true});assert.equal(resetting.read(),null);
 assert.equal(resetting.write('new beginning'),true);assert.equal(createJourneyStore(storage).read(),'new beginning');
 assert.equal(oldTab.isCurrent(),false);assert.equal(oldTab.read(),null);assert.equal(oldTab.write('stale completed game'),false);assert.deepEqual(oldTab.reset(),{status:'stale'});
 for(const key of [...LEGACY_SAVE_KEYS,PREFIX+'previous',PREFIX+'older'])assert.equal(storage.getItem(key),null);
 assert.equal(storage.getItem('unrelated-setting'),'keep');assert.equal(storage.getItem('foldlight-v5'),'not managed');assert.equal(storage.getItem('foldlight:journey-other'),'not a journey key');
 storage.setItem('foldlight-v4','unpatched 4.0.0 tab writes completed progress');
 assert.equal(createJourneyStore(storage).read(),'new beginning');
});

test('a reset between a save precheck and write cannot overwrite the successor journey',()=>{
 const storage=new MemoryStorage(),oldTab=createJourneyStore(storage),otherTab=createJourneyStore(storage,()=> 'successor');
 storage.once(at('set','before',PREFIX+'initial'),()=>{assert.equal(otherTab.reset().status,'reset');otherTab.write('successor checkpoint');});
 assert.equal(oldTab.write('stale checkpoint'),false);assert.equal(storage.getItem(PREFIX+'initial'),null);
 assert.equal(createJourneyStore(storage).read(),'successor checkpoint');
});

test('a reset immediately after an old save is also detected before reporting success',()=>{
 const storage=new MemoryStorage(),oldTab=createJourneyStore(storage),otherTab=createJourneyStore(storage,()=> 'after-write');
 storage.once(at('set','after',PREFIX+'initial'),()=>{otherTab.reset();otherTab.write('new checkpoint');});
 assert.equal(oldTab.write('old checkpoint'),false);assert.equal(oldTab.isCurrent(),false);assert.equal(createJourneyStore(storage).read(),'new checkpoint');
});

test('overlapping resets never sweep a later generation from the live store',()=>{
 const storage=new MemoryStorage({[PREFIX+'initial']:'old checkpoint','foldlight-v4':'legacy'}),first=createJourneyStore(storage,()=> 'first-reset');
 storage.once(at('remove','before','foldlight-v4'),()=>{
  const later=createJourneyStore(storage,()=> 'second-reset');assert.equal(later.reset().status,'reset');assert.equal(later.write('second reset has progressed'),true);
 });
 assert.deepEqual(first.reset(),{status:'stale'});assert.equal(storage.getItem(ACTIVE),'second-reset');
 assert.equal(storage.getItem(PREFIX+'second-reset'),'second reset has progressed');assert.equal(createJourneyStore(storage).read(),'second reset has progressed');
});

test('failed obsolete-key cleanup never permits a stale save to become current',()=>{
 const storage=new MemoryStorage(),oldTab=createJourneyStore(storage);
 storage.once(at('set','after',PREFIX+'initial'),()=>{
  storage.setItem(ACTIVE,'new');storage.setItem(PREFIX+'new','active checkpoint');
  storage.once(at('remove','before',PREFIX+'initial'),()=>{throw new Error('deletion denied');});
 });
 assert.equal(oldTab.write('obsolete checkpoint'),false);assert.equal(storage.getItem(PREFIX+'initial'),'obsolete checkpoint');
 assert.equal(createJourneyStore(storage).read(),'active checkpoint');
});

test('partial reset cleanup is reported while surviving legacy data remains unreadable',()=>{
 const storage=new MemoryStorage({'foldlight-v4':'completed legacy',[PREFIX+'initial']:'checkpoint'}),journey=createJourneyStore(storage,()=> 'clean-generation');
 storage.once(at('remove','before','foldlight-v4'),()=>{throw new Error('deletion denied');});
 assert.deepEqual(journey.reset(),{status:'reset',cleanupComplete:false});assert.equal(storage.getItem('foldlight-v4'),'completed legacy');
 assert.equal(createJourneyStore(storage).read(),null);assert.equal(storage.getItem(PREFIX+'initial'),null);
});

test('failure to publish a reset marker leaves previous progress and the session untouched',()=>{
 const storage=new MemoryStorage({[ACTIVE]:'before',[PREFIX+'before']:'valuable checkpoint'}),journey=createJourneyStore(storage,()=> 'after');
 storage.once(at('set','before',ACTIVE),()=>{throw new Error('quota exceeded');});
 assert.throws(()=>journey.reset(),/quota exceeded/);assert.equal(storage.getItem(ACTIVE),'before');assert.equal(journey.isCurrent(),true);assert.equal(journey.read(),'valuable checkpoint');
});

test('a verification read failure after publishing reset cannot adopt the new generation with old memory',()=>{
 const storage=new MemoryStorage({[ACTIVE]:'before',[PREFIX+'before']:'old completed game'}),journey=createJourneyStore(storage,()=> 'after');
 storage.once(at('set','after',ACTIVE),()=>{storage.once(at('get','before',ACTIVE),()=>{throw new Error('verification read unavailable');});});
 assert.throws(()=>journey.reset(),/verification read unavailable/);assert.equal(storage.getItem(ACTIVE),'after');
 assert.equal(journey.isCurrent(),false);assert.equal(journey.write('old memory must not return'),false);
 assert.equal(createJourneyStore(storage).read(),null);
});

test('failure to enumerate old keys aborts before changing the active journey',()=>{
 const storage=new MemoryStorage({[ACTIVE]:'before',[PREFIX+'before']:'valuable checkpoint'}),journey=createJourneyStore(storage,()=> 'after');
 storage.once(at('key','before','0'),()=>{throw new Error('enumeration unavailable');});
 assert.throws(()=>journey.reset(),/enumeration unavailable/);assert.equal(storage.getItem(ACTIVE),'before');assert.equal(journey.read(),'valuable checkpoint');
});

test('invalid or reused generation identifiers cannot erase the existing journey',()=>{
 for(const candidate of ['', 'initial', 'current', 'previous']){
  const storage=new MemoryStorage({[ACTIVE]:'current',[PREFIX+'current']:'keep',[PREFIX+'previous']:'old'}),journey=createJourneyStore(storage,()=>candidate);
  assert.throws(()=>journey.reset(),/fresh journey identifier/);assert.equal(storage.getItem(ACTIVE),'current');assert.equal(journey.read(),'keep');
 }
});

test('unavailable storage and failed writes are visible to the caller without silently replacing data',()=>{
 const denied=new MemoryStorage();denied.once(at('get','before',ACTIVE),()=>{throw new Error('storage disabled');});assert.throws(()=>createJourneyStore(denied),/storage disabled/);
 const storage=new MemoryStorage({[PREFIX+'initial']:'saved'}),journey=createJourneyStore(storage);
 storage.once(at('set','before',PREFIX+'initial'),()=>{throw new Error('quota exceeded');});assert.throws(()=>journey.write('unsaved'),/quota exceeded/);assert.equal(journey.read(),'saved');
});

for(const origin of ['generation','legacy'] as const)test(`a ${origin} read cannot return obsolete progress when reset occurs during the read`,()=>{
 const readKey=origin==='generation'?PREFIX+'initial':'foldlight-v4';
 const storage=new MemoryStorage({[readKey]:'obsolete completed game'}),reading=createJourneyStore(storage),resetting=createJourneyStore(storage,()=> 'new-read-generation');
 storage.once(at('get','after',readKey),()=>{resetting.reset();resetting.write('new journey');});
 assert.equal(reading.read(),null);assert.equal(reading.isCurrent(),false);assert.equal(createJourneyStore(storage).read(),'new journey');
});

test('same-generation ordinary tabs retain last-writer behavior; generation checks promise reset isolation',()=>{
 const storage=new MemoryStorage(),a=createJourneyStore(storage),b=createJourneyStore(storage);
 assert.equal(a.write('chapter two'),true);assert.equal(b.write('chapter one'),true);
 assert.equal(a.isCurrent(),true);assert.equal(b.isCurrent(),true);assert.equal(createJourneyStore(storage).read(),'chapter one');
});
