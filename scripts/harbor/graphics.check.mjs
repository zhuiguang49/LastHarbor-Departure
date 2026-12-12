import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PRESETS, bootQuality, liveQuality, adaptiveQuality } from './graphics-presets.mjs'
import { frameHistory, gpuTimer, runtimeProbes, encounterStats } from './performance-metrics.mjs'
import { installGraphics, drawWorld, terminalCull, guardColdCapture, mouseLook } from './graphics.mjs'
import { selectLightSites } from './campaign-m1.mjs'

test('boot quality survives denied storage, preserves explicit benchmarks and uses the live preset definitions', () => {
  const denied = {getItem() { throw Error('storage unavailable') }}
  assert.equal(bootQuality({},PRESETS,denied).name,'medium')
  const saved = {getItem:()=>JSON.stringify({ quality:'high', reflections:false, renderScale:20 })}
  assert.equal(bootQuality({},PRESETS,saved).name,'high')
  const low = bootQuality({q:'low'},PRESETS,saved)
  assert.equal(low.name,'low')
  assert.equal(low.maskWidth * low.maskWidth * 2 * 4,3276800)
  assert.equal(low.scale,.7 * 1.25)
  assert.equal(low.planar,0)
  const high = liveQuality('high',{reflections:false,renderScale:0,rainScaling:.5},{ao:'0',bloom:'0'},2)
  assert.deepEqual([high.planar,high.scale,high.rain,high.msaa,high.ao,high.bloom],[0,.6,.5,2,false,false])
  assert.equal(PRESETS.high.planar,.5)
  assert.equal(bootQuality({q:'__proto__'},PRESETS,denied).name,'medium')
})

test('Auto rejects single frame spikes and changes at most one step per sustained window with a cooldown', () => {
  const auto = adaptiveQuality('high',60)
  for (let i=0;i<420;i++) auto.sample(i%60===0 ? 280 : 16.7,9,10)
  assert.equal(auto.current(),'high')
  for (let i=0;i<100;i++) auto.sample(35,22,30)
  assert.equal(auto.current(),'medium')
  for (let i=0;i<100;i++) auto.sample(35,20,27)
  assert.equal(auto.current(),'medium','no immediate second drop')
  auto.suspend()
  for (let i=0;i<180;i++) auto.sample(35,22,30)
  assert.equal(auto.current(),'low')
  for (let i=0;i<1500;i++) auto.sample(16.7,8,16)
  assert.equal(auto.current(),'low','poor GPU headroom blocks promotion')
  for (let i=0;i<850;i++) auto.sample(16.7,8,10)
  assert.equal(auto.current(),'medium')
  const untimed = adaptiveQuality('low',60)
  for (let i=0;i<3000;i++) untimed.sample(16.7,5)
  assert.equal(untimed.current(),'medium','avoid high MSAA and shadow allocations without GPU timing')
  const relaxed = adaptiveQuality('medium',30)
  for (let i=0;i<600;i++) relaxed.sample(33.3,28)
  assert.equal(relaxed.current(),'medium')
})

test('rolling timing percentiles, slow-tail FPS and asynchronous GPU samples stay bounded',()=>{
  const f = frameHistory(100)
  assert.equal(f.snapshot().gpuMs,null)
  for (let i=0;i<105;i++) f.record(i+1,5,3,i%10 ? null : 2)
  const r = f.snapshot()
  assert.deepEqual([r.frames,r.p50,r.p95,r.p99,r.onePercentLow,r.gpuSamples,r.gpuMs],[100,55,100,104,9.52,10,2])
  assert.deepEqual([r.maxMs,r.over50Ms],[105,55])
  assert.equal(r.trend.length,48)
  assert.equal(r.trend.at(-1),105)
  f.clear()
  assert.equal(f.snapshot().frames,0)
})

test('GPU timing is optional, asynchronous and discards disjoint samples',()=>{
  assert.equal(gpuTimer({getExtension:()=>null}).begin(),null)
  let ready = false, disjoint = false, deleted = 0, reads = 0
  const timer = gpuTimer({
    getExtension:()=>({TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2}), isContextLost:()=>false,
    QUERY_RESULT_AVAILABLE:3, QUERY_RESULT:4, createQuery:()=>({}), getQuery:()=>null,
    beginQuery(){}, endQuery(){}, deleteQuery(){deleted++}, getParameter:()=>disjoint,
    getQueryParameter(_q,p){ if (p===3) return ready; reads++; return 4200000 },
  })
  timer.begin(); timer.end()
  assert.equal(timer.begin(),null)
  assert.equal(reads,0)
  ready = true
  assert.equal(timer.begin(),4.2)
  assert.equal(deleted,1)
  for (let i=0;i<6;i++) { timer.begin(); timer.end() }
  disjoint = true
  assert.equal(timer.begin(),null)
  assert.equal(deleted,2)
  assert.equal(reads,1)
})

test('probes restore owners and views do not require the campaign checkpoint snapshot',()=>{
  const g = { physics:{radius:3,raycast(x){return x+this.radius}},enemies:{list:[{alive:true}]} }
  const campaign = { infectedMetrics:()=>({active:5,sleeping:2,activeSections:['ch2.s1']}) }
  const original = g.physics.raycast
  const probes = runtimeProbes(g,campaign)
  assert.equal(g.physics.raycast(4),7)
  assert.equal(probes.read().rays.calls,1)
  probes.dispose()
  assert.equal(g.physics.raycast,original)
  const report = encounterStats(g,campaign,'CH2')
  assert.deepEqual([report.active,report.sleeping,report.activeSections],[6,2,['ch2.s1']])
  const scene = { matrixWorldAutoUpdate:true, count:0, updateMatrixWorld(){this.count++} }
  assert.throws(()=>drawWorld(scene,()=>{assert.equal(scene.matrixWorldAutoUpdate,false);throw Error('renderer lost')},0),/renderer lost/)
  assert.equal(scene.matrixWorldAutoUpdate,true)
  assert.equal(scene.count,1)
})

test('terminal range only selects the static batch beyond the native zone edges',()=>{
  const merged = {visible:true}
  const cull = terminalCull({root:{getObjectByName:name=>name==='level-merged' && merged},
    zones:[{min:[-40,-30],max:[40,30]}]})
  assert.equal(cull({x:-40,z:-130},100),false)
  assert.equal(cull({x:-40,z:-132},100),merged)
  assert.equal(cull({x:-40,z:-132},160),false)
  merged.visible = false
  assert.equal(cull({x:-80,z:-230},100),false)
})

test('bounded nearest-light selection agrees with the former stable sort, including equal distances and changing power',()=>{
  const sites = [9,46,19,11,48,47,5,5,0,40,14].map((x,i)=>({position:{x,z:0},intensity:i%2}))
  const slots = Array(4), distances = new Float64Array(4)
  for (const x of [-12,-7,0,6,40,95,120]) for (const requirePower of [true,false]) {
    const expected = sites.filter(s=>Math.abs(s.position.x-x)<48&&(!requirePower||s.intensity>0))
      .sort((a,b)=>Math.abs(a.position.x-x)-Math.abs(b.position.x-x)).slice(0,4)
    selectLightSites(sites,{x,z:0},requirePower,slots,distances)
    assert.deepEqual(slots.filter(Boolean),expected)
    for (const site of sites) site.intensity = 1-site.intensity
  }
})

test('live preset changes, pause recycling, settings events and disposal use the native renderer',()=>{
  const listeners = new Map()
  const on = (key,f)=>listeners.set(key,f), off = key=>listeners.delete(key)
  const node = {dataset:{},style:{},querySelector:()=>({setAttribute(){}}),lastElementChild:{},remove(){}}
  const previous = {window:globalThis.window,document:globalThis.document}
  globalThis.window = {addEventListener:on,removeEventListener:off,devicePixelRatio:1,
    __lastHarborCampaign:{viewStats:()=>({chapter:'CH2'}),infectedMetrics:()=>({active:6,sleeping:3})}}
  globalThis.document = {hidden:false,addEventListener:on,removeEventListener:off,createElement:()=>node,body:{append(){}}}
  try {
    let draws = 0, sets = 0, presented = false
    const rain = {geometry:{instanceCount:9000}}, splash = {geometry:{instanceCount:900}}
    const g = {
      time:{real:performance.now()/1000}, quality:bootQuality({},PRESETS,{getItem:()=>null}),
      render:{sun:{castShadow:true,shadow:{}},frame(){draws++;presented=true},setQuality(q){g.quality=q;sets++;presented=false},stats:()=>({})},
      renderer:{capabilities:{maxSamples:4},shadowMap:{},getContext:()=>({getExtension:()=>null,getParameter:()=>null}),domElement:{},getPixelRatio:()=>1},
      game:{state:'playing'},events:{on,off},physics:{boxes:[]},scene:{},
      ground:{rain,root:{getObjectByName:()=>splash},maskTexture:{image:{width:1280,height:2560}}}
    }
    const settings = {quality:'medium',fps:60,language:'en'}
    const original = g.render.frame
    const controller = installGraphics(g,{getSettings:()=>settings,setSettings:patch=>Object.assign(settings,patch)})
    controller.loading({stage:'ready',completed:7,total:7})
    assert.ok(g.physics.spatial)
    settings.quality = 'low';settings.shadows = false
    controller.apply()
    controller.apply()
    assert.equal(sets,2)
    assert.equal(g.render.sun.castShadow,false)
    assert.equal(g.quality.maskWidth,1280)
    assert.equal(rain.geometry.instanceCount,3150)
    assert.equal(splash.geometry.instanceCount,315)
    listeners.get('campaign:save')({chapter:'CH2'})
    listeners.get('keydown')({code:'F3',preventDefault(){}})
    assert.equal(settings.diagnostics,true)
    g.render.frame(.016)
    const report = controller.snapshot()
    assert.equal(report.transitions.length,1)
    assert.equal(report.encounter.active,6)
    g.time.real=(performance.now()-80)/1000
    g.render.frame(.016)
    const peak=controller.snapshot().peakCpuTick
    assert.ok(peak.cpuMs>=80)
    assert.equal(peak.chapter,'CH2')
    peak.tick.test=true
    g.game.state = 'paused'
    listeners.get('game:state')()
    g.render.frame(.016)
    g.render.frame(.016)
    assert.equal(draws,3)
    assert.equal(controller.snapshot().peakCpuTick.tick.test,undefined)
    controller.resetSamples()
    assert.equal(controller.snapshot().peakCpuTick,null)
    g.game.state='playing'
    settings.quality='auto';settings.diagnostics=false
    controller.apply()
    assert.equal(g.quality.name,'medium')
    for(let i=0;i<200;i++){
      g.time.real+=.04
      g.render.frame(.04)
      assert.equal(presented,true,'a resize must never clear the just-drawn frame')
    }
    assert.equal(g.quality.name,'low','sustained slow frames trigger a downgrade')
    controller.dispose()
    assert.equal(g.render.frame,original)
    assert.equal(g.physics.spatial,undefined)
    assert.equal(listeners.size,0)
  } finally {
    for (const [key,value] of Object.entries(previous)) {
      if (value===undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  }
})

test('software capture waits for the first submitted scene and preserves later gestures',()=>{
  const calls=[], prompts=[]
  const original=function(){assert.equal(this,input);calls.push('lock')}
  const input={mode:'lock',locked:false,touch:false,requestLock:original,describeMode:()=>'Click to look'}
  const g={input,game:{state:'title'},hud:{message:text=>prompts.push(text)}}
  assert.equal(guardColdCapture(g,false),undefined)
  assert.equal(input.requestLock,original)
  assert.equal(guardColdCapture(g,true),undefined,'let native drag fallback handle unavailable capture')
  g.renderer={domElement:{requestPointerLock(){}}}
  const guard=guardColdCapture(g,true)
  input.requestLock()
  guard.enter()
  g.game.state='intro'
  guard.rendered()
  assert.deepEqual(prompts,[])
  g.game.state='playing'
  input.requestLock()
  assert.equal(calls.length,1)
  guard.enter()
  g.game.state='paused'
  input.requestLock()
  g.game.state='playing'
  assert.equal(calls.length,1)
  guard.rendered()
  guard.rendered()
  assert.deepEqual(prompts,['Click to look'])
  input.requestLock()
  assert.equal(calls.length,2)
  guard.enter()
  g.game.state='paused'
  guard.rendered()
  input.requestLock()
  assert.equal(calls.length,3)
  guard.dispose()
  assert.equal(input.requestLock,original)
})

test('automatic mouse look uses the native free cursor only on software GL and respects opt-in capture',()=>{
  const settings={language:'en',mouseLook:'auto'}
  let requested=0
  const requestLock=function(){requested++;assert.equal(this,input)}
  const describeMode=()=> 'native'
  const input={mode:'lock',requestLock,describeMode}
  const g={input,renderer:{domElement:{requestPointerLock(){}}}}
  const hw=mouseLook(g,false,()=>settings)
  hw.apply()
  assert.equal(input.mode,'lock')
  input.requestLock()
  assert.equal(requested,1)
  hw.dispose()
  const sw=mouseLook(g,true,()=>settings)
  sw.apply()
  assert.equal(input.mode,'drag')
  input.requestLock()
  assert.equal(requested,1)
  assert.match(input.describeMode(),/mouse/)
  settings.language='zh-CN'
  assert.match(input.describeMode(),/鼠标/)
  settings.mouseLook='capture';sw.apply()
  assert.equal(input.mode,'lock')
  assert.equal(requested,1,'a preference change is not a capture gesture')
  input.requestLock()
  assert.equal(requested,2)
  assert.equal(input.describeMode(),'native')
  settings.mouseLook='free';sw.apply()
  input.requestLock()
  assert.equal(requested,2)
  sw.dispose()
  assert.equal(input.requestLock,requestLock)
  assert.equal(input.describeMode,describeMode)
})

test('touch and browsers without pointer lock keep native input handling',()=>{
  const input={mode:'touch',touch:true,requestLock(){},describeMode:()=> 'touch input'}
  const settings={mouseLook:'auto'}
  const sw=mouseLook({input},true,()=>settings)
  sw.apply()
  assert.equal(input.mode,'touch')
  assert.equal(input.describeMode(),'touch input')
  input.touch=false;input.mode='drag'
  settings.mouseLook='capture';sw.apply()
  assert.equal(input.mode,'drag')
  sw.dispose()
})
