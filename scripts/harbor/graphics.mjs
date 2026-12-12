import { textureWarmup, chunkWarmup } from './graphics-warmup.mjs'
import { flashlightShadow, reflectionVisible } from './graphics-visibility.mjs'
import { CH3 } from './campaign-ch3-layout.mjs'
import { nearChunk } from './campaign-m1.mjs'
import { poseBounds } from './character-ray-bounds.mjs'
import { forEachCharacter } from './character-native-target.mjs'
import { collisionIndex } from './performance-spatial.mjs'
import { PRESETS, adaptiveQuality, liveQuality } from './graphics-presets.mjs'
import { frameHistory, gpuTimer, rendererInfo, runtimeProbes, encounterStats } from './performance-metrics.mjs'

function panel() {
  const root = document.createElement('aside')
  root.dataset.harborUi = ''
  root.id = 'harbor-diagnostics'
  root.style.cssText = 'position:fixed;left:1.2vw;top:11vh;z-index:78;max-width:45vw;padding:10px 13px;color:#d7e0dd;background:#071211ed;border-left:2px solid #daac65;font:12px/1.55 ui-monospace,monospace;pointer-events:none'
  // A tiny SVG polyline avoids another 3D context or an input-receiving canvas.
  root.innerHTML = '<strong style="color:#efc481;letter-spacing:.08em"></strong><svg width="100%" height="34" viewBox="0 0 240 34" preserveAspectRatio="none" style="display:block;margin:4px 0;background:#12201f"><path d="M0 24 H240 M0 14 H240" stroke="#40504a"/><polyline fill="none" stroke="#8ee4bc" stroke-width="1.6"/></svg><div style="white-space:pre-wrap;overflow-wrap:anywhere"></div>'
  const headline = root.querySelector('strong'), curve = root.querySelector('polyline'), body = root.lastElementChild
  root.hidden = true
  document.body.append(root)
  const number = value => Number.isFinite(value) ? value.toFixed(1) : '–'
  function draw(report, english) {
    const { frames:f, quality:q, render:r, world:w, encounter:e, load, lastTick:t } = report
    const label = (en,zh) => english ? en : zh
    const section = e.activeSections.join(' · ') || '–'
    const ai = ['nativeAI','clearance','sniper','battle','reinforcements'].reduce((sum,k)=>sum+(t[k]?.ms ?? 0),e.aiMs ?? 0)
    headline.textContent = `${number(f.fps)} FPS   /   ${number(f.frameMs)} ms   /   ${q.name.toUpperCase()} ×${q.scale.toFixed(2)}`
    curve.setAttribute('points',f.trend.map((v,i)=>`${(48 - f.trend.length + i) * 5},${Math.max(1,33 - v * .56)}`).join(' '))
    body.textContent = [
      `P95 ${number(f.p95)}   P99 ${number(f.p99)}   1% ${number(f.onePercentLow)} FPS`,
      `CPU ${number(f.cpuMs)}  GPU ${number(f.gpuMs)} ms  ${r.res?.join('×') ?? '–'}`,
      `${label('Draws','绘制')} ${r.calls}   △ ${r.tris}   ${label('Tex / Geo','纹理 / 几何')} ${r.tex} / ${r.geos}`,
      `${w.chapter ?? '–'}  ${w.sector ?? '–'}   ${label('Chunks','区块')} ${w.visibleChunks ?? '–'}/${w.totalChunks ?? '–'}`,
      `${label('Awake / idle','活跃 / 休眠')} ${e.active} / ${e.sleeping}   ${section}`,
      `AI ${number(ai)} ms   ${label('Nav','寻路')} ${e.navQueries ?? t.nativePaths?.calls ?? '–'} / ${number(e.navMs ?? t.nativePaths?.ms)} ms`,
      `${label('Rays','射线')} ${t.rays?.calls ?? '–'}  ${number(t.rays?.ms)} ms   ${label('Load','载入')} ${load.completed ?? 0}/${load.total ?? '–'}`,
      report.renderer ?? label('Renderer unavailable','渲染器信息不可用'),
      load.error || report.errors.at(-1) || '',
    ].filter(Boolean).join('\n')
  }
  return { root, draw }
}

// Three uses scene.updateMatrixWorld per render, including the reflection
// and viewmodel passes. All world mutations precede this call. Camera copies
// and the reflection camera still update inside the native renderer.
export function drawWorld(scene, draw, dt, actors) {
  const auto = scene.matrixWorldAutoUpdate
  if (!auto) return draw(dt)
  scene.updateMatrixWorld()
  scene.matrixWorldAutoUpdate = false
  try {
    actors?.prepare()
    return draw(dt)
  } finally {
    scene.matrixWorldAutoUpdate = auto
    actors?.restore()
  }
}

// A bind-pose box can clip animated limbs. Use the current bones, once after
// world transforms, and let Three test each camera (including reflections and
// shadow maps) separately. Restore the original sphere used for exact contacts.
export function characterView(g, chapter3) {
  if (!g.THREE) return
  const T = g.THREE, local = new T.Box3(), spheres = new WeakMap()
  const visible = [], hidden = []
  const berth = chapter3 ? [chapter3.worker.root,chapter3.sniper.visual.root,
    ...(chapter3.apronSniper?[chapter3.apronSniper.visual.root]:[]),
    ...chapter3.clearance.members.map(m=>m.visual.root)] : []
  function prepareMesh({mesh,skeleton,root},radii) {
    if (mesh.frustumCulled || mesh.bindMode !== T.AttachedBindMode) return
    let pose = spheres.get(mesh)
    if (!pose) {
      const box = new T.Box3()
      pose = { mesh, box, sphere:new T.Sphere(), previous:null, intersects:frustum=>frustum.intersectsBox(box) }
      spheres.set(mesh,pose)
    }
    poseBounds(pose.box,skeleton.bones,radii)
    local.copy(pose.box).applyMatrix4(mesh.bindMatrixInverse).getBoundingSphere(pose.sphere)
    mesh.harborIntersects = pose.intersects
    pose.previous = mesh.boundingSphere
    const proxy=mesh.userData?.distantBody
    if(proxy&&root.position.distanceToSquared(g.camera.position)>24*24){
      pose.full=mesh.geometry
      mesh.geometry=proxy
    }
    visible.push(pose)
    mesh.boundingSphere = pose.sphere
    mesh.frustumCulled = true
  }
  return {
    prepare() {
      // Never draw the crew floating in an unloaded berth. Use the whole
      // sector, not an individual actor range. The tower can see up to 80 m.
      if (berth.length && !nearChunk(g.camera.position,CH3.bounds)) {
        for (const root of berth) if (root.visible) { hidden.push(root); root.visible = false }
      }
      forEachCharacter(g,prepareMesh)
    },
    restore() {
      for (const pose of visible) {
        if (pose.full) {
          pose.mesh.geometry = pose.full
          pose.full = null
        }
        pose.mesh.harborIntersects = null
        pose.mesh.frustumCulled = false
        pose.mesh.boundingSphere = pose.previous
        pose.previous = null
      }
      for (const root of hidden) root.visible = true
      visible.length = hidden.length = 0
    },
  }
}

// The original terminal predates the campaign chunk system. Gate only its
// static merged batch, measured from the outer edge of its authored zones.
// Lights, pickups, effects, AI, physics and world updates remain live.
export function terminalCull(level) {
  const merged = level?.root?.getObjectByName('level-merged')
  if (!merged || !level.zones?.length) return () => false
  const minX = Math.min(...level.zones.map(zone => zone.min[0]))
  const minZ = Math.min(...level.zones.map(zone => zone.min[1]))
  const maxX = Math.max(...level.zones.map(zone => zone.max[0]))
  const maxZ = Math.max(...level.zones.map(zone => zone.max[1]))
  return (position,range) => {
    const dx = Math.max(minX - position.x,0,position.x - maxX)
    const dz = Math.max(minZ - position.z,0,position.z - maxZ)
    return merged.visible && dx*dx + dz*dz > range*range ? merged : false
  }
}

// With software GL a cold scene can block for many seconds. Headless
// Chromium accumulated gigabytes while pointer capture was pending over
// that first draw. The normal canvas click is a separate native input path.
// Never request a new lock asynchronously after the user gesture has expired.
export function guardColdCapture(g,software) {
  if (!software || !g.input?.requestLock || !g.renderer?.domElement?.requestPointerLock) return
  const input=g.input, original=input.requestLock
  let cold=false, deferred=false
  function request(...args) {
    if (g.game.state==='title' || g.game.state==='dead') cold=true
    if (cold && !input.touch && !input.locked && input.mode==='lock') {
      deferred=true
      return
    }
    deferred=false
    return original.apply(input,args)
  }
  input.requestLock=request
  return {
    enter(){cold=true},
    rendered(){
      if (!cold || !['playing','paused','intro'].includes(g.game.state)) return
      cold=false
      // The normal briefing close will request the lock in its own gesture.
      // An immediate skip has no such later gesture. The first canvas click
      // only captures the cursor and is consumed by the native input handler.
      if (deferred && g.game.state==='playing' && !input.locked && input.mode==='lock') {
        g.hud.message(input.describeMode(),4)
      }
      deferred=false
    },
    dispose(){if(input.requestLock===request)input.requestLock=original},
  }
}

// Keep native mouse handling intact. The existing unlocked path uses mouse
// deltas, edge turning, keyboard and normal canvas clicks. Never simulate a
// denied permission or override the browser's Pointer Lock API.
export function mouseLook(g, software, getSettings) {
  const input=g.input
  if (!input?.requestLock) return
  const request=input.requestLock, description=input.describeMode
  let free=false, preference
  function requestLock(...args) {
    if (free && !input.touch) return
    return request.apply(input,args)
  }
  function describeMode(...args) {
    if (!free || input.touch || input.mode!=='drag') return description?.apply(input,args)
    return getSettings().language==='en'
      ? 'Move the mouse to look. Hold at the edge to keep turning.'
      : '移动鼠标转动视角，停在画面边缘可持续转向。'
  }
  input.requestLock=requestLock
  input.describeMode=describeMode
  return {
    apply() {
      const next=getSettings().mouseLook || 'auto'
      if (preference===next) return
      const wasFree=free
      preference=next
      free=next==='free'||(next==='auto' && software)
      if (input.touch || (!free && !wasFree)) return
      if (free && input.locked) input.exitLock()
      // Changes are made in the title or pause menu. Resume owns the next
      // real user gesture. Do not steal focus when a setting changes.
      input.mode=free||!g.renderer?.domElement?.requestPointerLock?'drag':'lock'
    },
    dispose() {
      if (input.requestLock===requestLock) input.requestLock=request
      if (input.describeMode===describeMode) input.describeMode=description
    },
  }
}

export function installGraphics(g, { getSettings, setSettings }) {
  const actors = characterView(g,window.__lastHarborCampaign?.chapter3)
  const ui = panel(), frames = frameHistory(), cull = terminalCull(g.level)
  const planar = g.ground?.planar
  if (planar) planar.harborVisible = reflectionVisible(g.THREE,g.ground.apron)
  let beam
  const moving = new Set(g.backdrop?.colliders?.filter(box => box.surface === 'rubber'))
  const spatial = collisionIndex(g.physics.boxes,moving)
  // Attach once the campaign geometry is complete. Before then d3 uses its
  // existing full-order scan, so construction queries never rebuild the grid.
  function indexWorld() {
    if (g.physics.spatial || !window.__lastHarborCampaign) return
    for(const box of g.physics.boxes)if(/^ch2\.safe\..+:[ab]$/.test(box.tag))moving.add(box)
    beam = flashlightShadow(g.scene.getObjectByName?.('campaign-flashlight-beam'),g.renderer.shadowMap)
    spatial.rebuild()
    g.physics.spatial = spatial
  }
  const gl = g.renderer.getContext(), renderer = rendererInfo(gl), params = g.params || {}
  const original = g.render.frame, draw = original.bind(g.render)
  const capacity = [g.ground?.rain, g.ground?.root?.getObjectByName('rainSplash')]
    .map(mesh => mesh?.geometry).filter(geometry => Number.isFinite(geometry?.instanceCount))
    .map(geometry => ({ geometry, count:geometry.instanceCount }))
  const mask = g.ground?.maskTexture?.image
  const boot = { tex:g.quality.tex, wetMask:mask ? [mask.width, mask.height] : null,
    wetMaskBytes:mask?.data?.byteLength ?? null, modulesMs:{ ...g.bootTimes } }
  const load = { stage:'boot' }, transitions = [], changes = [], errors = []
  const push = (array,item) => { array.push(item); if (array.length > 32) array.shift() }
  let timer, probes, probedCampaign, controller, settingKey, preference, active, enabled = false
  let lastTick = {}, peakCpuTick = null, nextPanel = 0, lastStart = null, lastDraw = -Infinity, lastGpu = null
  let pendingChapter, pendingQuality = null, disposed = false
  const startQuality = getSettings().quality
  let override = Object.hasOwn(PRESETS,params.q) ? params.q : null
  const software = /SwiftShader|llvmpipe|Software Rasterizer|Microsoft Basic Render/i.test(renderer || '')
  const assets = window.__lastHarborCampaign?.renderAssets
  const textures = software ? null : textureWarmup(g,assets)
  const chunks = software ? null : chunkWarmup(g,assets?.chunks)
  function opening({mode}) {
    if (mode === 'intro' || /^chapter[2-5]$/.test(mode)) textures?.chapter()
  }
  const capture = guardColdCapture(g,software)
  const look = mouseLook(g,software,getSettings)
  const resize = () => { lastDraw = -Infinity }
  const suspend = () => { lastStart = null; controller?.suspend(); resize() }
  function loading({ stage, completed, total, error, repair, warmup } = {}) {
    if (repair != null) load.repair = repair
    if (warmup != null) load.warmup = warmup
    if (stage != null) load.stage = String(stage)
    if (completed != null) load.completed = completed
    if (total != null) load.total = total
    if (error) { load.error = String(error).slice(0,300); push(errors,load.error) }
    if (!error && (stage === 'ready' || total > 0 && completed >= total)) {
      indexWorld()
      if (load.readyMs == null) {
        load.readyMs = performance.now()
        textures?.chapter()
      }
      delete load.error
    }
  }
  function chapter({ chapter:id }) {
    capture?.enter()
    textures?.chapter()
    pendingChapter = { chapter:id, checkpointMs:performance.now() }
    suspend()
  }
  function change(name, reason) {
    const settings = getSettings()
    const quality = liveQuality(name,settings,params,g.renderer.capabilities.maxSamples)
    // Never claim that a live preset change regenerated immutable textures.
    quality.tex = boot.tex
    quality.maskWidth = boot.wetMask?.[0] ?? quality.maskWidth
    g.render.setQuality(quality)
    if (g.render.sun.castShadow !== (settings.shadows !== false)) {
      g.render.sun.castShadow = settings.shadows !== false
      const shadow = g.render.sun.shadow
      if (!g.render.sun.castShadow && shadow.map) { shadow.map.dispose(); shadow.map = null }
      g.renderer.shadowMap.needsUpdate = true
    }
    g.ground?.setReflections?.(quality.planar > 0)
    for (const {geometry,count} of capacity) geometry.instanceCount = Math.round(count * quality.rain)
    active = quality
    push(changes,{ atMs:performance.now(), name, reason, scale:quality.scale })
    frames.clear()
    lastStart = lastGpu = null
    resize()
  }
  function apply() {
    if (disposed) return
    const settings = getSettings()
    look?.apply()
    if (settings.quality !== startQuality) override = null
    const mode = override || (Object.hasOwn(PRESETS,settings.quality) ? settings.quality : 'auto')
    const fps = settings.fps === 30 ? 30 : 60
    const key = [mode, fps, settings.renderScale, settings.reflections, settings.shadows, settings.rainScaling].join('/')
    if (settingKey !== key) {
      const automatic = mode === 'auto'
      const name = automatic ? (preference === 'auto' ? active.name : software ? 'low' : 'medium') : mode
      pendingQuality = null
      controller = automatic && params.dynres !== '0' ? adaptiveQuality(name,fps) : null
      change(name,settingKey ? 'settings' : 'initial')
      preference = mode
      settingKey = key
    }
    if (enabled !== !!settings.diagnostics) {
      enabled = !!settings.diagnostics
      ui.root.hidden = !enabled
      if (enabled) { timer = gpuTimer(gl); peakCpuTick = null }
      else {
        probes?.dispose()
        timer?.clear()
        timer = probes = probedCampaign = null
        lastTick = {}
        lastGpu = null
      }
    }
    nextPanel = 0
  }
  function snapshot() {
    const campaign = window.__lastHarborCampaign, world = campaign?.viewStats?.() ?? {}
    const canvas = g.renderer.domElement
    return { version:1, renderer, software, inputMode:g.input?.mode, mouseLook:getSettings().mouseLook, state:g.game.state, world,
      encounter:encounterStats(g,campaign,world.chapter), frames:frames.snapshot(),
      lastTick:structuredClone(lastTick), peakCpuTick:structuredClone(peakCpuTick), collision:spatial.snapshot(), gpuTimer:timer?.supported ?? null, graphicsMode:preference,
      adaptive:!!controller, targetFps:getSettings().fps === 30 ? 30 : 60,
      quality:{...active, shadows:g.render.sun.castShadow, reflections:!!g.ground?.planar?.active},
      render:{ ...g.render.stats(), output:[canvas.width,canvas.height], css:[canvas.clientWidth,canvas.clientHeight],
        dpr:window.devicePixelRatio, effectiveDpr:g.renderer.getPixelRatio() },
      materials:g.mats?.stats?.(), boot, load:{...load,streaming:chunks?.snapshot(),characterMaps:textures?.uploaded?.()}, transitions:transitions.slice(),
      changes:changes.slice(), errors:errors.concat((window.__errors || []).slice(-5).map(value=>String(value).slice(0,300))) }
  }
  function frame(dt) {
    if (disposed) return draw(dt)
    indexWorld()
    const now = performance.now(), start = g.time.real * 1000
    const playing = g.game.state === 'playing' && !document.hidden
    // Menus and the map are DOM overlays. Retain the existing input/HUD tick
    // while redrawing the frozen background only on demand or at 4 Hz.
    if (g.game.state === 'paused' && now - lastDraw < 250) return
    // setQuality resizes the WebGL drawing buffer. Do it immediately before
    // drawing, never between the completed frame and browser presentation.
    if (pendingQuality && playing) {
      change(pendingQuality,'frame-time')
      pendingQuality = null
    }
    lastDraw = now
    if (enabled && probedCampaign !== window.__lastHarborCampaign) {
      probes?.dispose()
      probedCampaign = window.__lastHarborCampaign
      probes = runtimeProbes(g,probedCampaign)
    }
    const gpu = timer?.begin()
    if (gpu != null) lastGpu = gpu
    const distant = cull(g.camera?.position,active.terminalRange)
    beam?.prepare()
    if (distant) distant.visible = false
    try { drawWorld(g.scene,draw,dt,actors) } finally {
      if (distant) distant.visible = true
      timer?.end()
    }
    capture?.rendered()
    const end = performance.now()
    if (pendingChapter) {
      push(transitions,{...pendingChapter, checkpointToRenderMs:end - pendingChapter.checkpointMs, frameCpuMs:end - start})
      pendingChapter = null
    }
    if (probes) lastTick = probes.read()
    if (playing && lastStart != null) {
      const ms = start - lastStart
      frames.record(ms, end - start, end - now, gpu)
      // The counters are reused on each read. Preserve the slowest active
      // CPU submission (including driver waits) for a later paused export.
      if (probes && end - start > (peakCpuTick?.cpuMs ?? 0)) {
        const {calls,tris} = g.render.stats()
        peakCpuTick = { cpuMs:end-start, renderCpuMs:end-now, atMs:start, quality:active.name,
          chapter:probedCampaign?.viewStats?.().chapter, calls, tris, tick:structuredClone(lastTick) }
      }
      const next = controller?.sample(ms,end - start,lastGpu)
      if (next) pendingQuality = next
    }
    // Limit background work to frames with spare CPU time. Large maps are
    // prepared during cards only, never by this active-play scheduler.
    if (playing && lastStart != null && start-lastStart < 24 && end-start < 12) chunks?.approach()
    lastStart = playing ? start : null
    if (enabled && end >= nextPanel) {
      nextPanel = end + 500
      ui.draw(snapshot(),getSettings().language === 'en')
    }
  }
  function keydown(event) {
    if (event.code !== 'F3' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault()
    setSettings({ diagnostics:!enabled })
    apply()
  }
  function exportReport() {
    const json = JSON.stringify(snapshot(),null,2)
    const url = URL.createObjectURL(new Blob([json],{type:'application/json'}))
    const link = document.createElement('a')
    link.href = url
    link.download = 'last-harbor-performance.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url),1000)
    return json
  }
  apply()
  g.render.frame = frame
  window.addEventListener('keydown',keydown,true)
  window.addEventListener('resize',resize)
  document.addEventListener('visibilitychange',suspend)
  g.events.on('game:state',suspend)
  g.events.on('campaign:save',chapter)
  g.events.on('narrative:open',opening)
  return { apply, loading, snapshot, exportReport, resetSamples:() => { frames.clear(); lastStart = peakCpuTick = null },
    dispose() {
      if (disposed) return
      disposed = true
      window.removeEventListener('keydown',keydown,true)
      window.removeEventListener('resize',resize)
      document.removeEventListener('visibilitychange',suspend)
      g.events.off('game:state',suspend)
      g.events.off('campaign:save',chapter)
      g.events.off('narrative:open',opening)
      textures?.dispose()
      chunks?.dispose()
      timer?.clear()
      look?.dispose()
      capture?.dispose()
      beam?.dispose()
      if (planar) delete planar.harborVisible
      probes?.dispose()
      if (g.physics.spatial === spatial) delete g.physics.spatial
      ui.root.remove()
      if (g.render.frame === frame) g.render.frame = original
    } }
}
