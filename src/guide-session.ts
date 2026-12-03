export interface GuideInvitationContext {
  active:boolean;
  enabled:boolean;
  reminders:boolean;
}

export interface GuideInvitationSnapshot {
  readonly elapsed:number;
  readonly attempts:number;
  readonly idleSeconds:number|null;
  readonly visible:boolean;
  readonly dismissed:boolean;
  readonly needsInput:boolean;
}

export interface GuideInvitation {
  attempt():void;
  progress():void;
  dismiss():void;
  resetChapter():void;
  /** Returns current invitation visibility, never changes the user's preference. */
  update(dt:number,context:GuideInvitationContext):boolean;
  snapshot():Readonly<GuideInvitationSnapshot>;
}

const REQUIRED_SECONDS=90;
const REQUIRED_ATTEMPTS=6;
const RECENT_INPUT_SECONDS=20;

/** Counts only active exploration after real input; owns no game or DOM state. */
export function createGuideInvitation():GuideInvitation {
  let elapsed=0,attempts=0,idleSeconds:number|null=null;
  let visible=false,dismissed=false,needsInput=true;

  function clearAttemptWindow(){
    elapsed=0;
    attempts=0;
    idleSeconds=null;
    visible=false;
    needsInput=true;
  }

  return {
    attempt(){
      if(dismissed)return;
      attempts++;
      idleSeconds=0;
      needsInput=false;
    },
    progress:clearAttemptWindow,
    dismiss(){
      dismissed=true;
      clearAttemptWindow();
    },
    resetChapter(){
      dismissed=false;
      clearAttemptWindow();
    },
    update(dt,context){
      if(context.enabled||!context.reminders){
        clearAttemptWindow();
        return false;
      }
      if(dismissed)return false;
      if(!context.active){
        // Returning from a menu/background must not spend an old input window.
        visible=false;
        needsInput=true;
        idleSeconds=null;
        return false;
      }
      if(needsInput||idleSeconds===null)return false;

      const seconds=Number.isFinite(dt)&&dt>0?dt:0;
      const recentRemaining=Math.max(0,RECENT_INPUT_SECONDS-idleSeconds);
      elapsed=Math.min(REQUIRED_SECONDS,elapsed+Math.min(seconds,recentRemaining));
      idleSeconds+=seconds;
      // Small frame deltas should reach the exact public 90-second boundary.
      visible=elapsed+1e-9>=REQUIRED_SECONDS&&attempts>=REQUIRED_ATTEMPTS;
      return visible;
    },
    snapshot(){
      return Object.freeze({elapsed,attempts,idleSeconds,visible,dismissed,needsInput});
    },
  };
}
