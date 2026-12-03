// A reset changes the active generation before deleting old data. Each tab can
// only write its own generation, so a late write can never overwrite a new game.
export const ACTIVE_JOURNEY_KEY='foldlight:active-journey';
export const JOURNEY_PREFIX='foldlight:journey:';
export const LEGACY_SAVE_KEYS=['foldlight-v4','foldlight-v3','foldlight-v2','foldlight-v1'] as const;
export type StorageBackend=Pick<Storage,'getItem'|'setItem'|'removeItem'|'key'|'length'>;
export type ResetResult={status:'reset';cleanupComplete:boolean}|{status:'stale'};

export function createJourneyStore(storage:StorageBackend,newGeneration:()=>string=()=>crypto.randomUUID()){
 let generation=storage.getItem(ACTIVE_JOURNEY_KEY);
 const key=()=>JOURNEY_PREFIX+(generation??'initial');
 const isCurrent=()=>storage.getItem(ACTIVE_JOURNEY_KEY)===generation;
 return {
  isCurrent,
  read():string|null {
   if(!isCurrent())return null;
   let value=storage.getItem(key());
   // Presence of the reset marker is permanent: even an empty/corrupt marker
   // must not resurrect legacy data written by an old, unpatched browser tab.
   if(value===null&&generation===null){for(const legacy of LEGACY_SAVE_KEYS){value=storage.getItem(legacy);if(value!==null)break;}}
   return isCurrent()?value:null;
  },
  write(value:string):boolean {
   if(!isCurrent())return false;
   const ownKey=key();
   storage.setItem(ownKey,value);
   if(isCurrent())return true;
   // The marker may have changed between our check and write. Only remove our
   // obsolete key; the other generation's progress is in a different key.
   try{storage.removeItem(ownKey);}catch{/* Obsolete data is never loaded. */}
   return false;
  },
  reset():ResetResult {
   if(!isCurrent())return {status:'stale'};
   const oldKeys=new Set<string>(LEGACY_SAVE_KEYS);
   for(let i=0;i<storage.length;i++){const name=storage.key(i);if(name?.startsWith(JOURNEY_PREFIX))oldKeys.add(name);}
   const next=newGeneration();
   if(!next||next==='initial'||next===generation||oldKeys.has(JOURNEY_PREFIX+next))throw new Error('A fresh journey identifier is required.');
   // If this write fails, all previous progress remains untouched.
   storage.setItem(ACTIVE_JOURNEY_KEY,next);
   if(storage.getItem(ACTIVE_JOURNEY_KEY)!==next)return {status:'stale'};
   let cleanupComplete=true;
   // Snapshot before publishing the marker: a simultaneous later reset might
   // already have written its own progress and must not be swept up here.
   for(const name of oldKeys){try{storage.removeItem(name);}catch{cleanupComplete=false;}}
   if(storage.getItem(ACTIVE_JOURNEY_KEY)!==next)return {status:'stale'};
   // Adopt only after the reset is verified. If a read throws after publishing
   // the marker, this session stays obsolete and cannot save its old memory.
   generation=next;
   return {status:'reset',cleanupComplete};
  }
 };
}
