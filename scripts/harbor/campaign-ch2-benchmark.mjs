// CPU diagnostic only. The optional argument selects another checkout with
// its dependencies installed, so exactly this harness can measure both builds.
// HARBOR_STAGED=1 visits all three groups. Set HARBOR_GRID=8 to compare
// the former short-query cell width on the same build and input sequence.
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const root=process.argv[2]?pathToFileURL(resolve(process.argv[2])+'/'):new URL('../../',import.meta.url)
const moduleAt=file=>import(new URL('scripts/harbor/'+file,root))
const {nativeFixture,loadChapter2}=await moduleAt('campaign-ch2.check.mjs')
const {loadInfectedAsset}=await moduleAt('character-assets.mjs')
const {createChapter2InfectedDirector}=await moduleAt('campaign-ch2-director.mjs')
const {installChapter2SafeRooms}=await moduleAt('campaign-ch2-safe-rooms.mjs')
const indexed=!process.argv[2] && !process.env.HARBOR_NATIVE_SCAN
const staged=process.env.HARBOR_STAGED==='1'
const nearCellSize=Number(process.env.HARBOR_GRID??2)
assert.ok([2,8].includes(nearCellSize),'HARBOR_GRID must be 2 or 8')
assert.ok(indexed || !process.env.HARBOR_GRID,'HARBOR_GRID requires an indexed run')
const physicsAdapter=indexed?(await moduleAt('graphics-adapters.mjs')).spatialAdapter:null
const {g,T}=await nativeFixture({physicsAdapter}),{build,layout}=await loadChapter2(),world=build(g)
const listeners=new Map()
g.events={
  on(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn)},
  off(name,fn){listeners.get(name)?.delete(fn)},
  emit(name,e){for(const fn of listeners.get(name)||[])fn(e)}
}
const v=(...args)=>new T.Vector3(...args)
g.game={state:'playing',run:{time:0}};g.enemies={raycast:()=>null};g.input={pressed:()=>false};g.time={frame:0}
g.player={pos:v(),eye:v(),vel:v(),alive:true,enabled:true,onGround:true,speed:0,crouching:false,health:10000,
  damage(amount){this.health-=amount}}
const place=(x,y,z)=>{g.player.pos.set(x,y,z);g.player.eye.copy(g.player.pos).y+=1.68}
const safeRooms=installChapter2SafeRooms(g,{})
const asset=await loadInfectedAsset(T,{
  bytes:await fs.readFile(new URL('assets/harbor/infected/丧尸.glb',root)),
  decodeImage:async()=>({width:2048,height:2048,close(){}})
})
const bank={createVoice:()=>({play(){},stop(){},update(){},dispose(){},snapshot:()=>({})})}
const director=createChapter2InfectedDirector(g,{asset,bank,safeRooms,staged:true})
if(indexed){
  const {collisionIndex}=await moduleAt('performance-spatial.mjs')
  g.physics.spatial=collisionIndex(g.physics.boxes,new Set(),nearCellSize)
  g.physics.spatial.rebuild()
  assert.ok(g.physics.spatial.snapshot().valid,'Index did not build')
}
const originalRandom=Math.random,native=g.physics.nav.findPath
let seed=4207,queries=0
Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
g.physics.nav.findPath=(...args)=>{queries++;return native.apply(g.physics.nav,args)}
const dt=1/60
const tick=()=>{
  g.time.frame++;g.game.run.time+=dt
  // The live campaign observes the player's position before the AI tick.
  // Pre-staging releases already enabled the first cohort at construction.
  director.observePosition?.(g.player.pos)
  director.update(dt)
}
function sample(phase,count,fire=false) {
  const samples=[],cpu=[],queryCounts=[]
  for(let i=0;i<count;i++){
    queries=0
    const start=performance.now(),thread=process.threadCpuUsage?.()
    if(fire && i%30===0)g.events.emit('weapon:fire',{weapon:'pistol',origin:g.player.eye,dir:v(0,0,-1)})
    tick()
    if(thread){const used=process.threadCpuUsage(thread);cpu.push((used.user+used.system)/1000)}
    samples.push(performance.now()-start);queryCounts.push(queries)
  }
  const round=value=>Number(value.toFixed(3)),sum=a=>a.reduce((x,y)=>x+y,0)
  function distribution(a){
    a.sort((x,y)=>x-y)
    const percentile=q=>round(a[Math.ceil(a.length*q)-1])
    return {mean:round(sum(a)/a.length),p50:percentile(.5),p95:percentile(.95),p99:percentile(.99)}
  }
  const live=director.snapshot().members.filter(m=>m.ai.enabled)
  return {phase,count,elapsedMs:distribution(samples),threadMs:cpu.length?distribution(cpu):null,
    nativeQueries:sum(queryCounts),peakQueries:Math.max(...queryCounts),members:live.length,
    heard:live.filter(m=>m.ai.signals.shotsAccepted>0).length,
    pursuing:live.filter(m=>['ATTACK','CHASE','INVESTIGATE','ALERT'].includes(m.ai.state)).length,
    trackingPositions:live.filter(m=>m.ai.trackingPosition).length}
}
function exterior(x,z,section) {
  place(x,0,z)
  assert.ok(g.physics.nav.isWalkable(g.player.pos.x,g.player.pos.z))
  if(!director.observePosition && section>1)director.activateSection('ch2.s'+section)
  for(let i=0;i<30;i++)tick()
  const before=g.physics.spatial?.snapshot()
  const stats=sample(staged?'section-'+section:'outside',120,true)
  assert.equal(stats.members,12*section)
  if(!staged)return stats
  const after=g.physics.spatial?.snapshot(),metrics=director.getMetrics?.()
  const signature=createHash('sha256').update(JSON.stringify([director.capture(),g.player.health])).digest('hex')
  return {...stats,x,z,active:metrics?.active,sleeping:metrics?.sleeping,signature,
    ...(after?{queries:after.queries-before.queries,candidates:after.candidates-before.candidates}:{})}
}
try{
  const outside=exterior(-120.5,-275.5,1)
  const result={node:process.version,indexed,nearCellSize:indexed?nearCellSize:null,dt,seed:4207,warmup:30,boxes:g.physics.boxes.length}
  if(staged){
    result.sections=[outside,exterior(-117.5,-232.5,2),exterior(-92.5,-192.5,3)]
  }else{
    const zone=layout.CH2_SAFE_ZONES[0]
    place(zone.x,zone.position.y,zone.z);assert.ok(safeRooms.isSafe(g.player.pos))
    result.outside=outside
    result.inside=sample('inside',120)
    assert.equal(result.inside.members,12)
  }
  result.index=g.physics.spatial?.snapshot()
  console.log(JSON.stringify(result,null,2))
}finally{
  Math.random=originalRandom;g.physics.nav.findPath=native
  director.dispose();safeRooms.dispose();asset.dispose();world.dispose()
}
