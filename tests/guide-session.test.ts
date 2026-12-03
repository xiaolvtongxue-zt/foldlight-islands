import test from 'node:test';
import assert from 'node:assert/strict';
import { createGuideInvitation, type GuideInvitation } from '../src/guide-session';

const exploring=Object.freeze({active:true,enabled:false,reminders:true});

function earnInvitation(guide:GuideInvitation){
  for(let i=0;i<6;i++){
    guide.attempt();
    assert.equal(guide.update(15,exploring),i===5);
  }
}

test('an untouched game never invites a player who is simply thinking',()=>{
  const guide=createGuideInvitation();
  assert.equal(guide.update(3600,exploring),false);
  assert.equal(guide.snapshot().elapsed,0);
  assert.equal(guide.snapshot().attempts,0);
  assert.equal(guide.snapshot().needsInput,true);
});

test('invitation waits for the 90-second boundary and six real attempts',()=>{
  const guide=createGuideInvitation();
  for(let i=0;i<5;i++){guide.attempt();assert.equal(guide.update(15,exploring),false);}
  guide.attempt();
  assert.equal(guide.update(14.999,exploring),false);
  assert.equal(guide.update(.001,exploring),true);
  assert.equal(guide.snapshot().attempts,6);
  assert.ok(Math.abs(guide.snapshot().elapsed-90)<1e-8);
  assert.equal(exploring.enabled,false);
});

test('ninety seconds alone are insufficient until the sixth attempt',()=>{
  const guide=createGuideInvitation();
  for(let i=0;i<5;i++){guide.attempt();assert.equal(guide.update(18,exploring),false);}
  assert.equal(guide.snapshot().elapsed,90);
  guide.attempt();
  assert.equal(guide.update(0,exploring),true);
});

test('a burst of inputs followed by long inactivity contributes at most twenty seconds',()=>{
  const guide=createGuideInvitation();
  for(let i=0;i<6;i++)guide.attempt();
  assert.equal(guide.update(600,exploring),false);
  assert.equal(guide.snapshot().elapsed,20);
  assert.equal(guide.update(600,exploring),false);
  assert.equal(guide.snapshot().elapsed,20);
  guide.attempt();
  assert.equal(guide.update(10,exploring),false);
  assert.equal(guide.snapshot().elapsed,30);
});

test('a frame straddling the twenty-second window only contributes the eligible part',()=>{
  const guide=createGuideInvitation();
  guide.attempt();
  guide.update(19.5,exploring);
  guide.update(2,exploring);
  assert.equal(guide.snapshot().elapsed,20);
  assert.equal(guide.snapshot().idleSeconds,21.5);
  guide.attempt();
  guide.update(.5,exploring);
  assert.equal(guide.snapshot().elapsed,20.5);
});

test('inactive exploration (menus, background or lost focus) pauses and requires new input',()=>{
  const guide=createGuideInvitation();
  for(let i=0;i<4;i++){guide.attempt();guide.update(15,exploring);}
  assert.equal(guide.update(3600,{...exploring,active:false}),false);
  assert.equal(guide.snapshot().elapsed,60);
  assert.equal(guide.snapshot().needsInput,true);
  assert.equal(guide.update(3600,exploring),false);
  assert.equal(guide.snapshot().elapsed,60);
  guide.attempt();assert.equal(guide.update(15,exploring),false);
  guide.attempt();assert.equal(guide.update(15,exploring),true);
});

test('an already visible invitation hides behind a pause and cannot reappear without input',()=>{
  const guide=createGuideInvitation();
  earnInvitation(guide);
  assert.equal(guide.update(0,{...exploring,active:false}),false);
  assert.equal(guide.snapshot().visible,false);
  assert.equal(guide.update(100,exploring),false);
  guide.attempt();
  assert.equal(guide.update(0,exploring),true);
});

test('meaningful progress clears elapsed time, attempts and the current invitation',()=>{
  const guide=createGuideInvitation();
  earnInvitation(guide);
  guide.progress();
  assert.deepEqual(guide.snapshot(),{elapsed:0,attempts:0,idleSeconds:null,visible:false,dismissed:false,needsInput:true});
  assert.equal(guide.update(100,exploring),false);
  earnInvitation(guide);
});

test('dismissal stays silent for the chapter through progress and later attempts',()=>{
  const guide=createGuideInvitation();
  earnInvitation(guide);
  guide.dismiss();
  guide.progress();
  for(let i=0;i<20;i++){guide.attempt();assert.equal(guide.update(15,exploring),false);}
  assert.equal(guide.snapshot().dismissed,true);
  guide.resetChapter();
  assert.equal(guide.snapshot().dismissed,false);
  earnInvitation(guide);
});

test('entering a new chapter clears unfinished timing as well as a visible invitation',()=>{
  const guide=createGuideInvitation();
  guide.attempt();guide.update(15,exploring);
  guide.resetChapter();
  assert.equal(guide.snapshot().elapsed,0);
  assert.equal(guide.snapshot().attempts,0);
  assert.equal(guide.update(100,exploring),false);
  earnInvitation(guide);
  guide.resetChapter();
  assert.equal(guide.snapshot().visible,false);
});

for(const preference of [{enabled:true,reminders:true},{enabled:false,reminders:false}]){
  test(`enabled=${preference.enabled}, reminders=${preference.reminders} hides and resets without enabling anything`,()=>{
    const guide=createGuideInvitation();
    earnInvitation(guide);
    const context=Object.freeze({...exploring,...preference});
    assert.equal(guide.update(30,context),false);
    assert.equal(guide.snapshot().elapsed,0);
    assert.equal(guide.snapshot().attempts,0);
    assert.equal(guide.update(100,exploring),false);
    earnInvitation(guide);
    guide.dismiss();
    guide.update(30,context);
    assert.equal(guide.snapshot().dismissed,true);
  });
}

test('fractional frame deltas reach the threshold without a rounding delay',()=>{
  const guide=createGuideInvitation();
  for(let attempt=0;attempt<6;attempt++){
    guide.attempt();
    for(let frame=0;frame<150;frame++)guide.update(.1,exploring);
  }
  assert.equal(guide.snapshot().visible,true);
});

test('invalid time deltas do not create progress or damage subsequent counting',()=>{
  const guide=createGuideInvitation();
  guide.attempt();
  for(const dt of [-1,NaN,Infinity,-Infinity])assert.equal(guide.update(dt,exploring),false);
  assert.equal(guide.snapshot().elapsed,0);
  assert.equal(guide.snapshot().idleSeconds,0);
  guide.update(10,exploring);
  assert.equal(guide.snapshot().elapsed,10);
});

test('snapshots are frozen independent copies and expose no mutable controller state',()=>{
  const guide=createGuideInvitation();
  const before=guide.snapshot();
  assert.equal(Object.isFrozen(before),true);
  assert.throws(()=>Object.assign(before,{elapsed:90,visible:true}),TypeError);
  guide.attempt();guide.update(10,exploring);
  const after=guide.snapshot();
  assert.notEqual(before,after);
  assert.equal(before.elapsed,0);
  assert.equal(before.attempts,0);
  assert.equal(after.elapsed,10);
  assert.equal(after.attempts,1);
});
