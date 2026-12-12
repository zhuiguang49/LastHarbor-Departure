// A fixed-size history avoids a growing log and per-frame sorting. Only the
// diagnostics panel (at most twice a second) and an explicit export read it.
const round = value => Math.round(value * 100) / 100
export function frameHistory(capacity = 600) {
  const intervals = new Float64Array(capacity), cpu = new Float64Array(capacity)
  const render = new Float64Array(capacity), gpu = new Float64Array(capacity)
  let count = 0, cursor = 0
  function record(ms, cpuMs, renderMs, gpuMs) {
    if (!(ms > 0 && Number.isFinite(ms))) return
    intervals[cursor] = ms
    cpu[cursor] = cpuMs
    render[cursor] = renderMs
    gpu[cursor] = gpuMs ?? NaN
    count = Math.min(capacity, count + 1)
    cursor = (cursor + 1) % capacity
  }
  function snapshot() {
    if (!count) return { frames:0, fps:null, frameMs:null, p50:null, p95:null, p99:null, maxMs:null, over50Ms:0, onePercentLow:null,
      cpuMs:null, renderCpuMs:null, gpuMs:null, gpuSamples:0, trend:[] }
    const sorted = intervals.slice(0,count).sort()
    const mean = data => data.reduce((sum,value) => sum + value, 0) / data.length
    const pct = value => round(sorted[Math.ceil(count * value) - 1])
    const measured = gpu.slice(0,count).filter(Number.isFinite)
    const trend = []
    for (let i = Math.min(48,count); i > 0; i--) trend.push(round(intervals[(cursor + capacity - i) % capacity]))
    return { frames:count, fps:round(1000 / mean(sorted)), frameMs:round(mean(sorted)),
      p50:pct(.50), p95:pct(.95), p99:pct(.99),
      maxMs:pct(1), over50Ms:sorted.reduce((sum,v)=>sum+(v>50),0),
      onePercentLow:round(1000 / mean(sorted.subarray(-Math.ceil(count * .01)))),
      cpuMs:round(mean(cpu.subarray(0,count))), renderCpuMs:round(mean(render.subarray(0,count))),
      gpuMs:measured.length ? round(mean(measured)) : null, gpuSamples:measured.length, trend }
  }
  return { record, snapshot, clear() { count = cursor = 0 } }
}

export function rendererInfo(gl) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || null
  } catch { return null }
}

// Never synchronously wait for the GPU. The extension is optional and can
// become unavailable after context loss or for privacy-restricted contexts.
export function gpuTimer(gl) {
  let ext, open = null, tick = 0
  try { ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') } catch {}
  const pending = []
  function end() {
    if (!open) return
    gl.endQuery(ext.TIME_ELAPSED_EXT)
    pending.push(open)
    open = null
  }
  function clear() {
    end()
    while (pending.length) gl.deleteQuery(pending.pop())
  }
  function begin() {
    if (!ext || gl.isContextLost()) return null
    let result = null
    if (pending.length && gl.getParameter(ext.GPU_DISJOINT_EXT)) clear()
    if (pending.length && gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)) {
      const ready = pending.shift()
      result = gl.getQueryParameter(ready,gl.QUERY_RESULT) / 1e6
      gl.deleteQuery(ready)
    }
    if (tick++ % 8 === 0 && pending.length < 3 && !gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)) {
      open = gl.createQuery()
      if (open) gl.beginQuery(ext.TIME_ELAPSED_EXT,open)
    }
    return result
  }
  return { begin, end, clear, supported:!!ext }
}

// Wrappers exist only while diagnostics are enabled. Preserve existing
// receivers, arguments, return values, exceptions and later module overrides.
export function runtimeProbes(g, campaign) {
  const cleanups = [], counters = {}
  function instrument(owner, key, group) {
    const original = owner?.[key]
    if (typeof original !== 'function') return
    const counter = counters[group] ??= { calls:0, ms:0 }
    function measured(...args) {
      const start = performance.now()
      try { return original.apply(this,args) }
      finally { counter.ms += performance.now() - start; counter.calls++ }
    }
    owner[key] = measured
    cleanups.push(() => { if (owner[key] === measured) owner[key] = original })
  }
  instrument(g.physics, 'raycast', 'rays')
  instrument(g.physics?.nav, 'findPath', 'nativePaths')
  instrument(g.enemies, 'update', 'nativeAI')
  instrument(campaign?.chapter3?.sniper, 'update', 'sniper')
  instrument(campaign?.chapter3?.apronSniper, 'update', 'sniper')
  instrument(campaign?.chapter3?.clearance, 'update', 'clearance')
  instrument(campaign?.chapter4?.reinforcements, 'update', 'reinforcements')
  instrument(campaign?.chapter5?.battle, 'update', 'battle')
  const rows = Object.entries(counters)
  const result = Object.fromEntries(rows.map(([name]) => [name,{}]))
  function read() {
    for (const [name,value] of rows) {
      result[name].calls = value.calls
      result[name].ms = round(value.ms)
      value.calls = value.ms = 0
    }
    return result
  }
  return { read, dispose() { for (const cleanup of cleanups) cleanup() } }
}

export function encounterStats(g, campaign, chapter) {
  const live = actor => !!actor?.alive && actor.active !== false
  const native = g.enemies?.list?.filter(live).length ?? 0
  const ch3 = campaign?.chapter3, ch4 = campaign?.chapter4, ch5 = campaign?.chapter5
  const tracking = chapter === 'CH4' ? ch4?.enemies?.getMetrics?.() :
    chapter === 'CH2' ? campaign?.infectedMetrics?.() : null
  let active = native + (tracking?.active ?? 0)
  if (chapter === 'CH3') {
    active += ch3?.clearance?.members?.filter(m => live(m.target.actor)).length ?? 0
    if (live(ch3?.sniper?.target?.actor)) active++
    if (live(ch3?.apronSniper?.target?.actor)) active++
  }
  if (chapter === 'CH4') {
    active += ch4?.reinforcements?.members?.filter(m => m.type === 'soldier' && m.live && live(m.soldier.target.actor)).length ?? 0
  }
  if (chapter === 'CH5' && ch5?.battle?.combat) {
    // This registry also includes the player and the native flying/ground units.
    active = ch5.battle.combat.actors().filter(m => m.kind !== 'player').length
  }
  return { ...tracking, active, sleeping:tracking?.sleeping ?? 0, activeSections:tracking?.activeSections ?? [] }
}
