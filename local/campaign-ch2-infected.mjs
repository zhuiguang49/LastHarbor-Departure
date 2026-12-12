import { INFECTED_CLIPS } from './character-clips.mjs'
import { CH2_SECTIONS } from './campaign-ch2-layout.mjs'

// Candidate combat values, awaiting user playtesting. No refill.
export const CH2_INFECTED_TUNING = Object.freeze({
  crouchRadius:6, stepRadius:20, sprintRadius:31, gunRadius:54, sightRadius:10, fovDegrees:100,
  wanderRadius:3, walkSpeed:1.1, investigateSpeed:1.8, chaseSpeed:3.6, sprintSpeed:6.4, sprintDistance:5, turnSpeed:4.5,
  alertSeconds:.7, awarenessSeconds:3, groupMemory:3.5,
  repathSeconds:.75, goalChange:1.25, arrival:.25, investigateSeconds:7, searchSeconds:5,
  attackDistance:1.5, lungeDistance:2.8, contactStart:0, contactEnd:.9,
  damage:15, contactRange:1.65, lungeSpeed:2.4, recoverySeconds:.25,
  radius:.32, height:1.8,
})

// Native events are evidence of sound, not live target locks. Use a single
// occlusion ray inside the outer radius; even steel transmits loud impulses.
export function infectedHearingRadius(kind,{crouching=false,sprint=false,occluded=false}={}) {
  const p=CH2_INFECTED_TUNING
  const radius=kind==='gun'?p.gunRadius:kind==='land'?p.stepRadius:crouching?p.crouchRadius:sprint?p.sprintRadius:p.stepRadius
  return radius*(occluded?(kind==='gun'?.72:.33):1)
}

// Reacquire a previously detected player across a change in elevation.
// A short jump near the observer can cross its entire forward cone. These
// tests still require real line of sight and never reveal a hidden position.
export function elevatedPursuit(from,to) {
  return Math.max(from.y,to.y)>.36
}
export const elevatedMemory=8

export function createChapter2Infected(g, {
  spawn,instance,animation,target,voice,moveCapsule=(...args)=>g.physics.moveCapsule(...args),
  approachGoal=point=>point,retreatGoal=point=>point,allowed=()=>true,canSense=()=>true,
  requestPlan=()=>true,listenToPlayer=true,patrol=true,navigation=null,opponent=()=>g.player,
  onClue=()=>{},section=CH2_SECTIONS.find(s=>s.id===spawn.sectionId)
}) {
  const T=g.THREE, p=CH2_INFECTED_TUNING, actor=target.actor, root=instance.root
  if(!section)throw Error(`Unknown CH2 infected section: ${spawn.sectionId}`)
  const nav=navigation?.ground??g.physics.nav
  const home=new T.Vector3(spawn.position.x,spawn.position.y,spawn.position.z)
  const velocity=new T.Vector3(),delta=new T.Vector3(),before=new T.Vector3()
  const eye=new T.Vector3(),source=new T.Vector3(),forward=new T.Vector3()
  const playerSample=g.player.pos.clone(),steps=[],shots=[],events=[]
  let disposed=false,enabled=true,sleeping=false,clock=0,state='WANDER',stateTime=0,hp=actor.hp
  let lastSeen=null,lastHeard=null,visible=false,attack=null,cooldown=0
  let awareUntil=0
  const mode=spawn.mode??'ordinary',tracker=mode==='omniscient-tracker'
  // A tracker loses its private link for the rest of this encounter after
  // shelter entry. It can still investigate new noises and pursue actual sight.
  let trackingPosition=null,firstAttackStarted=false,tracking=tracker,protectedTarget=false
  const phase=Array.from(spawn.id).reduce((hash,c)=>(hash*31+c.charCodeAt(0)*23)%97,0)/97
  const reaction=p.alertSeconds+(phase-.5)*.1
  let nextSearch=0,searchIndex=0,retreatIndex=0,voiceRefresh=0
  let chaseSpeed=p.chaseSpeed
  let goal=null,path=[],pathIndex=0,nextPlan=0,plannedGoal=null,wanderWait=.75,blockedTime=0
  let lastRole=null,voiceKind=null,nextIdle=0
  const navStats={attempts:0,failures:0,lastFailure:null,lastGoal:null,lastEndpoint:null}
  const followingClue=()=>!!navigation?.ground&&state==='INVESTIGATE'&&pathIndex<path.length&&blockedTime<.25&&!!goal&&!reached(goal)
  const motion={distance:0,lastDistance:0,speed:0,hitWall:false,moving:false}
  const signals={stepsAccepted:0,stepsRejected:0,shotsAccepted:0,shotsRejected:0}
  const live=()=>enabled && !disposed && g.game.state==='playing' && g.player.alive && g.player.enabled && actor.alive
  const horizontal=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
  const record=(type,data={})=>{events.push({type,time:clock,...data});if(events.length>64)events.shift()}
  let stairs=null
  const stairLeg=index=>stairs && (index<stairs.groundStart || index>=stairs.groundEnd)
  const clearPath=()=>{stairs=null;path=[];pathIndex=0;plannedGoal=null;blockedTime=0}
  const inSection=v=>v.x>=section.bounds.minX && v.x<=section.bounds.maxX && v.z>=section.bounds.minZ && v.z<=section.bounds.maxZ
  const role=name=>{
    if(lastRole===name)return
    const clip=INFECTED_CLIPS[name]
    animation.playClip(clip.index,{loop:clip.loop,fade:clip.fade,restart:false});lastRole=name
  }
  function sound(kind,loop=false) {
    if(tracker && !firstAttackStarted)return
    source.copy(actor.pos).y+=1.1
    voice.update(source,{occluded:!g.physics.lineOfSight(g.player.eye,source)})
    voice.play(kind,source,{loop});voiceKind=kind
  }
  function silence() {voice.stop();voiceKind=null}
  function enter(next,reason) {
    if(state===next)return
    record('state',{from:state,to:next,reason});state=next;stateTime=0;lastRole=null
    if(next==='ALERT'){goal=null;clearPath();role('Alert');sound('alert')}
    else if(next==='SEARCH'){goal=null;clearPath();nextSearch=clock+.12+phase*.24;searchIndex=0;silence();nextIdle=clock+2}
    else if(next==='CHASE')sound('chase',true)
    else if(next!=='ATTACK'){silence();nextIdle=clock+2}
  }
  function cancel(reason) {
    target.cancelAttack()
    if(attack){record('attack-cancelled',{reason});attack=null;cooldown=p.recoverySeconds;enter('SEARCH',reason)}
    silence();steps.length=shots.length=0;playerSample.copy(g.player.pos)
    motion.lastDistance=motion.speed=0;motion.moving=false
  }
  const onState=({state:next})=>{if(next!=='playing')cancel(`game:${next}`);else playerSample.copy(g.player.pos)}
  const onPlayerDeath=()=>cancel('player:dead')
  function queueStep(event,kind) {
    const player=g.player
    if(!live() || !canSense() || !event?.pos || !player.onGround ||
      !['x','y','z'].every(key=>Number.isFinite(event.pos[key])) ||
      (kind==='land' ? !(event.speed>4) : !(player.speed>.5) || !player.vel || Math.hypot(player.vel.x,player.vel.z)<=.5)){
      signals.stepsRejected++;return
    }
    // The emitter reuses player.pos. Preserve the position and gait at emission.
    const gait={crouching:!!player.crouching,sprint:!!event.sprint}
    if(actor.pos.distanceTo(event.pos)>infectedHearingRadius(kind,gait)){signals.stepsRejected++;return}
    if(steps.length<4)steps.push({pos:new T.Vector3().copy(event.pos),kind,...gait})
  }
  const onStep=event=>queueStep(event,'step')
  const onLand=event=>queueStep(event,'land')
  const onFire=event=>{
    const pos=event?.origin,dir=event?.dir
    if(!live() || !canSense() || !pos || !dir || !['x','y','z'].every(k=>Number.isFinite(pos[k])&&Number.isFinite(dir[k])) ||
      (event.weapon && !['rifle','pistol'].includes(event.weapon)) || horizontal(pos,g.player.pos)>1.5 ||
      pos.y<g.player.pos.y || pos.y>g.player.pos.y+2.2 || actor.pos.distanceTo(pos)>p.gunRadius){
      signals.shotsRejected++;return
    }
    if(shots.length<4)shots.push({pos:new T.Vector3(pos.x,pos.y,pos.z),ground:g.player.pos.clone()})
  }
  if(listenToPlayer){
    g.events.on('player:step',onStep);g.events.on('player:land',onLand);g.events.on('weapon:fire',onFire)
  }
  g.events.on('game:state',onState);g.events.on('player:dead',onPlayerDeath)

  function hear(dt) {
    if(!steps.length&&!shots.length){playerSample.copy(g.player.pos);return}
    eye.copy(actor.pos).y+=1.1
    const actual=horizontal(g.player.pos,playerSample)
    for(const step of steps) {
      const valid=g.player.onGround && horizontal(step.pos,g.player.pos)<.1 && (step.kind==='land' ||
        actual>.5*dt && actual<=6.4*dt+.05 && horizontal(step.pos,playerSample)>.001)
      source.copy(step.pos).y+=.2
      const occluded=!g.physics.lineOfSight(eye,source)
      if(valid && actor.pos.distanceTo(step.pos)<=infectedHearingRadius(step.kind,{...step,occluded})){
        lastHeard={kind:step.kind,position:step.pos,time:clock};signals.stepsAccepted++
        record('heard',{kind:step.kind,occluded,position:step.pos.toArray()})
      }else signals.stepsRejected++
    }
    for(const shot of shots) {
      const occluded=!g.physics.lineOfSight(eye,shot.pos)
      if(actor.pos.distanceTo(shot.pos)<=infectedHearingRadius('gun',{occluded})){
        lastHeard={kind:'gun',position:shot.ground,source:shot.pos,time:clock};signals.shotsAccepted++
        record('heard',{kind:'gun',occluded,position:shot.pos.toArray()})
      }else signals.shotsRejected++
    }
    steps.length=shots.length=0;playerSample.copy(g.player.pos)
  }
  function see() {
    const victim=opponent()
    if(!victim || victim.alive===false || victim.enabled===false){visible=false;return}
    delta.copy(victim.pos).sub(actor.pos)
    const distance=delta.length();delta.y=0
    const high=elevatedPursuit(actor.pos,victim.pos)
    const following=high && (tracking || clock<awareUntil || lastSeen && clock-lastSeen.time<elevatedMemory)
    if(distance>p.sightRadius+(following?4:0)){visible=false;return}
    eye.copy(actor.pos).y+=1.5
    forward.set(-Math.sin(root.rotation.y),0,-Math.cos(root.rotation.y))
    const near=following && delta.lengthSq()<3.5*3.5
    const facing=near || delta.lengthSq()<1e-8 || delta.normalize().dot(forward)>=Math.cos(p.fovDegrees*Math.PI/360)
    visible=facing && (g.physics.lineOfSight(eye,victim.eye) ||
      high && g.physics.lineOfSight(eye,source.copy(victim.pos).setY(victim.pos.y+(victim.crouching ? .62 : 1))))
    if(visible)lastSeen={position:victim.pos.clone(),time:clock}
  }
  const memory=()=>!lastSeen?lastHeard:!lastHeard?lastSeen:lastSeen.time>lastHeard.time?lastSeen:lastHeard
  function failPath(reason) {
    navStats.failures++;navStats.lastFailure=reason;clearPath()
    record('path-failed',{reason,goal:goal?.toArray()??null})
  }
  // On an isolated raised obstacle the last observation can be inside a
  // blocked ground cell. Approach the visible rim without moving the actual
  // observation or accepting the native planner's arbitrary replacement.
  function approachRim(point){
    const bearing=Math.atan2(actor.pos.z-point.z,actor.pos.x-point.x)
    const rim=point.clone(),head=point.clone();head.y+=1.25
    for(const offset of [0,1,-1,2,-2,3,-3,4])for(const radius of [1,1.6,2.3,3.2,4.6]){
      const angle=bearing+offset*Math.PI/4
      rim.set(point.x+radius*Math.cos(angle),0,point.z+radius*Math.sin(angle))
      if(!inSection(rim)||!allowed(rim)||!nav.isWalkable(rim.x,rim.z))continue
      if(g.physics.lineOfSight(source.copy(rim).setY(1.5),head))return rim
    }
    return null
  }
  function plan() {
    navStats.attempts++;navStats.lastGoal=goal.toArray();navStats.lastEndpoint=null
    nextPlan=clock+p.repathSeconds+phase*.18
    // Native findPath silently replaces blocked endpoints up to 12 cells away.
    // Reject those before querying, and verify the returned endpoint and every leg.
    const elevated=navigation?.stairs?.(actor.pos,goal)
    const rim=elevated===undefined && goal.y>.36 && !nav.isWalkable(goal.x,goal.z) ? approachRim(goal) : null
    const end=rim??goal
    if(elevated===undefined && (!nav.isWalkable(actor.pos.x,actor.pos.z)||!nav.isWalkable(end.x,end.z))){failPath('unwalkable-endpoint');return}
    const route=elevated===undefined?navigation?.findPath(actor.pos,end,spawn.id):elevated
    if(navigation?.deferred){nextPlan=clock;navStats.lastFailure=null;return}
    plannedGoal=goal.clone();path=[];pathIndex=0
    stairs=elevated??null
    const result=navigation?route?.path:nav.findPath(actor.pos,end)
    navStats.strategy=route?.kind??'native-local';navStats.intermediate=route?.intermediate??[]
    if(!result?.length){failPath('no-path-with-native-9000-budget');return}
    navStats.lastEndpoint=result.at(-1).toArray()
    if(!stairs && horizontal(result.at(-1),end)>.05){failPath('replaced-endpoint');return}
    let from=actor.pos
    for(const [i,point] of result.entries()) {
      if(stairLeg(i)){from=point;continue}
      if(!nav.isWalkable(point.x,point.z)||!nav.clearLine(from,point)){failPath('blocked-path-leg');return}
      // A pursuer can be outside its home circle when search ends. Its real
      // return path must remain usable; only patrols starting at home are local.
      if(state==='WANDER' && horizontal(actor.pos,home)<=p.wanderRadius && (!inSection(point)||horizontal(point,home)>p.wanderRadius+1)){failPath('wander-outside-home');return}
      from=point
    }
    path=result.map(point=>point.clone());blockedTime=0;navStats.lastFailure=null
    record('path',{goal:goal.toArray(),points:path.map(point=>point.toArray())})
  }
  function reached(point){
    return horizontal(actor.pos,point)<=p.arrival && Math.abs(actor.pos.y-point.y)<=.65
  }
  function move(dt,speed) {
    if(!goal || reached(goal))return
    if(clock>=nextPlan && (!path.length || pathIndex>=path.length || !plannedGoal || horizontal(plannedGoal,goal)>=p.goalChange || Math.abs(plannedGoal.y-goal.y)>.65)){
      if(requestPlan(horizontal(actor.pos,goal)))plan()
    }
    if(pathIndex>=path.length){
      if(goal.y>.36&&path.length&&horizontal(actor.pos,goal)>.08){
        const yaw=Math.atan2(actor.pos.x-goal.x,actor.pos.z-goal.z)
        const turn=Math.atan2(Math.sin(yaw-root.rotation.y),Math.cos(yaw-root.rotation.y))
        root.rotation.y+=Math.max(-p.turnSpeed*dt,Math.min(p.turnSpeed*dt,turn))
      }
      return
    }
    let remaining=dt
    while(remaining>1e-6 && pathIndex<path.length) {
      const waypoint=path[pathIndex]
      // A stair route has already checked the entire ground segment. Sampling
      // a shrinking part of it can round onto a different, blocked bridge cell.
      // Keep live endpoint checks and capsule collisions on every step.
      const onStairs=stairLeg(pathIndex)
      if(!onStairs && (!nav.isWalkable(waypoint.x,waypoint.z)||(!stairs && !nav.clearLine(actor.pos,waypoint)))){failPath('path-leg-invalidated');break}
      delta.copy(waypoint).sub(actor.pos);delta.y=0
      const distance=delta.length()
      if(distance<.04){pathIndex++;continue}
      const stepSpeed=onStairs?Math.min(speed,p.chaseSpeed):speed
      const slice=Math.min(.05,remaining,distance/stepSpeed),yaw=Math.atan2(-delta.x,-delta.z)
      const turn=Math.atan2(Math.sin(yaw-root.rotation.y),Math.cos(yaw-root.rotation.y))
      root.rotation.y+=Math.max(-p.turnSpeed*slice,Math.min(p.turnSpeed*slice,turn))
      before.copy(actor.pos);velocity.copy(delta).multiplyScalar(stepSpeed/distance);velocity.y=-9.81*slice
      const result=moveCapsule(actor.pos,velocity,slice,p.radius,p.height,true)
      const travelled=horizontal(before,actor.pos)
      motion.lastDistance+=travelled;motion.hitWall ||= !!result?.hitWall
      remaining-=slice
      if(travelled<.001){blockedTime+=slice;break}
      blockedTime=0
    }
    if(blockedTime>=.25)failPath('capsule-stalled')
  }
  function wander(dt) {
    if(goal && horizontal(actor.pos,goal)<=p.arrival){goal=null;clearPath();wanderWait=1.5+Math.random()*2}
    if(!goal && (wanderWait-=dt)<=0) {
      if(horizontal(actor.pos,home)>p.wanderRadius && allowed(home)){goal=home.clone();clearPath()}
      else for(let i=0;i<6;i++) {
        const angle=Math.random()*Math.PI*2,radius=1+Math.random()*(p.wanderRadius-1)
        const candidate=home.clone().add(new T.Vector3(Math.cos(angle)*radius,0,Math.sin(angle)*radius))
        if(inSection(candidate)&&allowed(candidate)&&nav.isWalkable(candidate.x,candidate.z)){goal=candidate;clearPath();break}
      }
      wanderWait=1
    }
    move(dt,p.walkSpeed)
    // Failed wander goals expire rather than retrying the same unreachable point forever.
    if(goal && !path.length && navStats.lastFailure && clock<nextPlan){goal=null;wanderWait=1}
  }
  function startAttack() {
    const victim=opponent()
    if(!victim || victim.alive===false || victim.enabled===false)return false
    const distance=horizontal(actor.pos,victim.pos)
    eye.copy(actor.pos).y+=1.1;source.copy(victim.pos).y+=.9
    if((!tracking && !visible) || cooldown>0 || distance>p.lungeDistance || Math.abs(actor.pos.y-victim.pos.y)>.65 || !g.physics.lineOfSight(eye,source))return false
    const name=distance<=p.attackDistance?'Attack':'Lunge Attack',clip=INFECTED_CLIPS[name]
    const spec={clip:clip.index,duration:clip.duration,contactStart:p.contactStart,contactEnd:p.contactEnd,
      damage:p.damage,range:p.contactRange,lungeSpeed:name==='Lunge Attack'?p.lungeSpeed:0}
    if(!target.beginAttack(spec))return false
    firstAttackStarted=true
    // Immediate contact can synchronously cancel via player:dead/game:state.
    if(!live())return true
    attack={...spec,elapsed:0,role:name};clearPath();enter('ATTACK',name);sound('attack')
    record('attack',{role:name,position:actor.pos.toArray()});return true
  }
  function search(dt) {
    // Probe a few walkable, distinct nearby lanes. After a failed investigation
    // search locally rather than navigating towards an unreachable point again.
    if(stateTime>=p.searchSeconds+phase*.6){
      lastSeen=lastHeard=null;goal=null;clearPath();wanderWait=.75;enter('WANDER','search-expired')
      return
    }
    if(goal && (horizontal(actor.pos,goal)<=p.arrival || clock>=nextSearch)){
      goal=null;clearPath();nextSearch=clock+.15
    }
    if(!goal && clock>=nextSearch){
      const origin=memory()?.position,center=origin && horizontal(actor.pos,origin)<3?origin:actor.pos
      for(let i=0;i<8;i++){
        const angle=phase*Math.PI*2+searchIndex++*1.25,radius=1.6+phase*1.5
        const point=center.clone().add(new T.Vector3(Math.cos(angle)*radius,0,Math.sin(angle)*radius))
        if(horizontal(point,actor.pos)<.75 || !allowed(point) || !nav.isWalkable(point.x,point.z) || !nav.clearLine(actor.pos,point))continue
        goal=point;break
      }
      nextSearch=clock+(goal?1.7+phase*.75:.6)
    }
    move(dt,p.walkSpeed)
  }
  function disengage() {
    if(protectedTarget || !actor.alive)return
    protectedTarget=true;tracking=false
    cancel('safe-room');clearPath();goal=trackingPosition=lastSeen=lastHeard=null
    visible=false;awareUntil=0;nextPlan=clock;retreatIndex=0
    // A dormant actor can have a private lock, but no pursuit to retreat
    // from. Revoke its lock now so activation after an exit needs evidence.
    if(enabled)enter('RETURN','safe-room')
  }
  function returning(dt) {
    if(!goal && clock>=nextPlan){
      goal=retreatGoal(home.clone(),retreatIndex++)
      if(!goal){nextPlan=clock+.45;return}
    }
    if(goal && horizontal(actor.pos,goal)<=p.arrival){
      goal=null;clearPath()
      if(!allowed(actor.pos)){nextPlan=clock;return}
      wanderWait=1+phase;enter('WANDER','returned')
      return
    }
    const attempts=navStats.attempts
    move(dt,p.walkSpeed)
    if(!path.length && navStats.lastFailure && (attempts!==navStats.attempts || clock>=nextPlan)){
      goal=null;nextPlan=clock+.2+phase*.2
    }
  }
  function update(dt,{animationDt=dt}={}) {
    if(disposed || !enabled || !Number.isFinite(dt) || dt<=0)return
    if(g.game.state!=='playing' || !g.player.alive || !g.player.enabled){cancel('not-playing');return}
    clock+=dt;stateTime+=dt;cooldown=Math.max(0,cooldown-dt)
    motion.lastDistance=motion.speed=0;motion.hitWall=motion.moving=false
    if(!actor.alive || actor.hp<=0) {
      if(state!=='DEAD'){cancel('dead');clearPath();goal=null;lastSeen=lastHeard=trackingPosition=null;visible=false;enter('DEAD','hp')}
      hp=actor.hp;target.update(dt,{animationDt});return
    }
    // Nonlethal damage is accounted for by the bridge, without taking control
    // of the attack clock, pose, or the evidence used for pursuit.
    hp=actor.hp
    const sensed=canSense()
    if(!sensed){
      disengage();steps.length=shots.length=0;playerSample.copy(g.player.pos)
    }else{
      protectedTarget=false
      if(lastHeard?.kind==='alert' && !followingClue() && clock-lastHeard.time>(elevatedPursuit(actor.pos,lastHeard.position)?elevatedMemory:p.groupMemory))lastHeard=null
      hear(dt);see()
      if(visible)onClue({kind:'seen',position:lastSeen.position,time:clock})
      else if(lastHeard?.time===clock && lastHeard.kind!=='alert')onClue({kind:lastHeard.kind,position:lastHeard.position,time:clock})
    }
    const victim=sensed?opponent():null
    if(tracking && victim)trackingPosition=victim.pos.clone()
    const known=tracking&&trackingPosition?{position:trackingPosition}:memory(),wasAware=clock<=awareUntil
    if(visible || lastHeard?.time===clock)awareUntil=clock+p.awarenessSeconds
    if(tracking && !['CHASE','ATTACK'].includes(state))enter('CHASE','omniscient-tracking')
    if(state==='ATTACK') {
      if(attack.elapsed>=attack.duration){attack=null;cooldown=p.recoverySeconds;enter(tracking||visible?'CHASE':'INVESTIGATE','attack-recovery')}
    }else if(state==='ALERT') {
      if(stateTime>=reaction)enter(visible?'CHASE':'INVESTIGATE','alert-finished')
    }else if(tracking || visible) {
      if(state!=='CHASE')enter(wasAware?'CHASE':'ALERT',wasAware?'sight-reacquired':'sight')
    }else if(state==='CHASE')enter('INVESTIGATE','lost-sight')
    else if(lastHeard?.time===clock && ['WANDER','SEARCH','RETURN'].includes(state))enter(wasAware?'INVESTIGATE':'ALERT',wasAware?'sound-reacquired':'sound')

    if(state==='CHASE') {
      goal=known?approachGoal(known.position.clone()):null
      chaseSpeed=victim&&horizontal(actor.pos,victim.pos)>p.sprintDistance?p.sprintSpeed:p.chaseSpeed
      if(!startAttack() && goal && victim){
        const distance=horizontal(actor.pos,victim.pos)
        // Under a walkway the same XZ can be an entire storey away.
        const vertical=Math.abs(actor.pos.y-victim.pos.y)>.65
        // Occlusion only changes the stopping distance. If even the larger
        // stop radius permits a full step, the two speeds are identical.
        if(vertical || (distance-p.attackDistance)/dt>=chaseSpeed)move(dt,chaseSpeed)
        else {
          const stopDistance=tracking&&!g.physics.lineOfSight(eye,source)?0:p.attackDistance
          if(distance>stopDistance)move(dt,Math.min(chaseSpeed,(distance-stopDistance)/dt))
        }
      }
      if(!live())return
    }else if(state==='INVESTIGATE') {
      goal=known?.position.clone()??null
      const following=known && elevatedPursuit(actor.pos,known.position) && clock-known.time<elevatedMemory
      if(!goal || reached(goal) || stateTime>=p.investigateSeconds && !following && !followingClue())enter('SEARCH','last-location-reached-or-expired')
      else {
        const hurry=stairs && pathIndex<stairs.groundEnd && actor.pos.y<.36
        move(dt,following?(hurry?p.sprintSpeed:p.chaseSpeed):p.investigateSpeed)
      }
    }else if(state==='SEARCH')search(dt)
    else if(state==='RETURN')returning(dt)
    else if(state==='WANDER' && patrol)wander(dt)

    if(attack){attack.elapsed+=dt;before.copy(actor.pos)}
    target.update(dt,{animationDt}) // Sole attack + Mixer advancement, including the death clip.
    if(attack)motion.lastDistance+=horizontal(before,actor.pos)
    motion.distance+=motion.lastDistance;motion.speed=motion.lastDistance/dt;motion.moving=motion.speed>.1
    if(!['ALERT','ATTACK'].includes(state))role(motion.moving?(state==='CHASE'?'Run':'Walk'):(state==='SEARCH'?'Search':'Idle'))
    if(state==='CHASE' && !voiceKind)sound('chase',true)
    if(voiceKind && clock>=voiceRefresh){
      source.copy(actor.pos).y+=1.1
      voice.update(source,{occluded:!g.physics.lineOfSight(g.player.eye,source)})
      voiceRefresh=clock+.08+phase*.05
    }
    if(!voiceKind && clock>=nextIdle && ['WANDER','SEARCH','INVESTIGATE'].includes(state)){sound('idle');nextIdle=clock+12;voiceKind=null}
  }
  function clearTarget() {
    cancel('target-changed');clearPath();goal=null;lastSeen=lastHeard=null;visible=false;awareUntil=0;trackingPosition=null
    tracking=false;protectedTarget=false
    if(state!=='DEAD')enter('WANDER','target-changed')
  }
  function reset({position} = {}) {
    if(disposed)return
    if(position)home.copy(position)
    cancel('reset');clock=stateTime=0;state=actor.alive&&actor.hp>0?'WANDER':'DEAD';hp=actor.hp
    lastSeen=lastHeard=null;visible=false;attack=null;cooldown=awareUntil=0
    trackingPosition=null;firstAttackStarted=false;tracking=tracker;protectedTarget=false
    nextSearch=searchIndex=retreatIndex=voiceRefresh=0
    chaseSpeed=p.chaseSpeed
    goal=null;clearPath();nextPlan=0;wanderWait=.75;lastRole=null;nextIdle=2;sleeping=false
    events.length=0;Object.assign(navStats,{attempts:0,failures:0,lastFailure:null,lastGoal:null,lastEndpoint:null})
    Object.assign(motion,{distance:0,lastDistance:0,speed:0,hitWall:false,moving:false})
    for(const key of Object.keys(signals))signals[key]=0
  }
  const copyMemory=m=>m?{...m,position:m.position.toArray(),...(m.source?{source:m.source.toArray()}:{})}:null
  function capture() {
    return {mode,state:actor.alive?state:'DEAD',time:clock,stateTime,observedHp:hp,firstAttackStarted,
      lastSeen:copyMemory(lastSeen),lastHeard:copyMemory(lastHeard),awarenessRemaining:Math.max(0,awareUntil-clock),
      goal:goal?.toArray()??null,trackingPosition:trackingPosition?.toArray()??null,
      cooldown,tracking,protectedTarget,chaseSpeed,wanderWait:Math.max(0,wanderWait),nextIdleRemaining:Math.max(0,nextIdle-clock),
      attackRemaining:attack?Math.max(0,attack.duration-attack.elapsed):0}
  }
  function validateCapture(data) {
    const invalid=()=>{throw Error(`Invalid CH2 AI capture: ${spawn.id}`)}
    if(!data || data.mode!==mode || !['WANDER','ALERT','CHASE','INVESTIGATE','SEARCH','ATTACK','RETURN','DEAD'].includes(data.state) || typeof data.firstAttackStarted!=='boolean')invalid()
    for(const key of ['time','stateTime','observedHp','awarenessRemaining','cooldown','chaseSpeed','wanderWait','nextIdleRemaining','attackRemaining'])
      if(!Number.isFinite(data[key])||data[key]<0||data[key]>1e9)invalid()
    if(data.stateTime>data.time+.000001 || data.observedHp>200 || data.awarenessRemaining>p.awarenessSeconds+.000001 || data.cooldown>3 || ![p.chaseSpeed,p.sprintSpeed].includes(data.chaseSpeed) || data.attackRemaining>2)invalid()
    const point=value=>value===null || Array.isArray(value)&&value.length===3&&value.every(n=>Number.isFinite(n)&&Math.abs(n)<=10000)
    for(const key of ['goal','trackingPosition'])if(!point(data[key]))invalid()
    if(typeof data.tracking!=='boolean'||typeof data.protectedTarget!=='boolean'||data.tracking&&!tracker||!data.tracking&&data.trackingPosition!==null)invalid()
    if(data.protectedTarget && (data.tracking||data.lastSeen||data.lastHeard||!['RETURN','WANDER','DEAD'].includes(data.state)))invalid()
    for(const key of ['lastSeen','lastHeard']){
      const m=data[key]
      if(m!==null && (!m || !point(m.position) || m.position===null || !Number.isFinite(m.time)||m.time<0||m.time>data.time+.000001 ||
        key==='lastHeard'&&!['step','gun','alert','land'].includes(m.kind) || m.source!==undefined&&(!point(m.source)||m.source===null)))invalid()
    }
    return JSON.parse(JSON.stringify(data))
  }
  function restore(data) {
    const saved=validateCapture(data)
    cancel('restore');clearPath()
    clock=saved.time;state=saved.state;stateTime=saved.stateTime;hp=saved.observedHp
    firstAttackStarted=saved.firstAttackStarted
    const restoreMemory=m=>m?{...m,position:new T.Vector3().fromArray(m.position),...(m.source?{source:new T.Vector3().fromArray(m.source)}:{})}:null
    lastSeen=restoreMemory(saved.lastSeen);lastHeard=restoreMemory(saved.lastHeard)
    trackingPosition=saved.trackingPosition?new T.Vector3().fromArray(saved.trackingPosition):null
    goal=saved.goal?new T.Vector3().fromArray(saved.goal):null
    awareUntil=clock+saved.awarenessRemaining;cooldown=saved.cooldown
    tracking=saved.tracking;protectedTarget=saved.protectedTarget
    if(state==='ATTACK'){state=tracking?'CHASE':'INVESTIGATE';stateTime=0;cooldown=Math.max(cooldown,saved.attackRemaining+p.recoverySeconds)}
    nextSearch=clock+(goal?1.7:0);searchIndex=retreatIndex=0;voiceRefresh=clock;chaseSpeed=saved.chaseSpeed
    wanderWait=saved.wanderWait;nextIdle=clock+saved.nextIdleRemaining;nextPlan=clock
    visible=false;attack=null;lastRole=null;sleeping=false
    steps.length=shots.length=0;playerSample.copy(g.player.pos)
    events.length=0
  }
  reset()
  return {update,reset,clearTarget,disengage,capture,validateCapture,restore,
    setEnabled(value){enabled=!!value;cancel('chapter-switch');sleeping=false},
    canSleep:()=>!tracking && actor.alive && actor.hp===hp && state==='WANDER' && !lastSeen && !lastHeard && !steps.length && !shots.length,
    setSleeping(value){if(value&&!sleeping)silence();sleeping=!!value},
    sleep(dt){if(enabled && dt>0){clock+=dt;stateTime+=dt;cooldown=Math.max(0,cooldown-dt);playerSample.copy(g.player.pos)}},
    followingClue,scheduling:()=>({state,visible,pendingDamage:actor.hp!==hp}),
    receiveClue(clue) {
      if(!live() || tracking || !canSense() || !clue?.position)return false
      if(clue.local && (visible || memory() && clock-memory().time<1))return false
      protectedTarget=false
      lastHeard={kind:'alert',originKind:clue.kind,position:clue.position.clone(),time:clock}
      if(['WANDER','SEARCH','RETURN'].includes(state))enter('ALERT','local-credible-clue')
      return true
    },
    snapshot:()=>({id:spawn.id,actorId:actor.id,sectionId:spawn.sectionId,state,stateTime,time:clock,hp:actor.hp,alive:actor.alive,disposed,
      mode,tracking,protectedTarget,enabled,sleeping,trackingPosition:trackingPosition?.toArray()??null,firstAttackStarted,silent:tracker&&!firstAttackStarted,
      pursuit:state==='CHASE'?{phase:chaseSpeed===p.sprintSpeed?'far':'near',nominalSpeed:chaseSpeed,locked:tracking||visible}:null,
      position:actor.pos.toArray(),visible,awarenessRemaining:Math.max(0,awareUntil-clock),lastSeen:copyMemory(lastSeen),lastHeard:copyMemory(lastHeard),
      goal:goal?.toArray()??null,localTarget:path[pathIndex]?.toArray()??null,path:path.map(point=>point.toArray()),pathIndex,
      navigation:{...navStats,nextPlan},motion:{...motion},signals:{...signals},attack:attack?{...attack}:null,cooldown,
      events:events.map(event=>({...event}))}),
    dispose(){if(disposed)return;cancel('dispose');clearPath();disposed=true
      if(listenToPlayer){g.events.off('player:step',onStep);g.events.off('player:land',onLand);g.events.off('weapon:fire',onFire)}
      g.events.off('game:state',onState);g.events.off('player:dead',onPlayerDeath)},
  }
}
