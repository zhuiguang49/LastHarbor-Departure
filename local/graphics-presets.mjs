// The same table drives native target creation at boot and the in-game menu.
// tex and maskWidth are construction-time choices. Dynamic changes do not
// rebuild procedural surfaces, their CPU samplers or their shared textures.
export const PRESETS = {
  low:    { name:'low',    scale:.70, dprCap:1,   pixelLimit:1_000_000, shadow:1024, shadowInterval:4, terminalRange:100, tex:512,  maskWidth:640,  msaa:0, volSteps:0,  ao:false, planar:0,   bloom:false, rain:.35 },
  medium: { name:'medium', scale:.85, dprCap:1.5, pixelLimit:2_100_000, shadow:2048, shadowInterval:2, terminalRange:160, tex:768,  maskWidth:1280, msaa:0, volSteps:10, ao:false, planar:.35, bloom:true,  rain:.70 },
  high:   { name:'high',   scale:1,   dprCap:2,   pixelLimit:4_200_000, shadow:4096, shadowInterval:2, terminalRange:900, tex:1024, maskWidth:2560, msaa:4, volSteps:24, ao:true,  planar:.5,  bloom:true,  rain:1 },
}

// This function is serialized into the hash-checked native application. Keep
// it self-contained, with no imports, navigator.userAgent tests or DOM reads.
export function bootQuality(params, presets, storage) {
  let saved
  try { saved = JSON.parse((storage ?? localStorage).getItem('lastharbor.settings.v1')) } catch {}
  const allowed = value => ['low','medium','high'].includes(value)
  const name = allowed(params.q) ? params.q : allowed(saved?.quality) ? saved.quality : 'medium'
  const factor = Number.isFinite(saved?.renderScale) ? Math.max(.6,Math.min(1.25,saved.renderScale)) : 1
  // Provision the full instance buffer once. The live preset changes only
  // the drawn instance count, preserving the underlying weather simulation.
  return { ...presets[name], scale:presets[name].scale * factor, managed:true, motionBlur:false,
    planar:saved?.reflections === false ? 0 : presets[name].planar, rain:1 }
}

export function liveQuality(name, settings, params = {}, maxSamples = 4) {
  const preset = PRESETS[name] ?? PRESETS.medium
  const factor = Number.isFinite(settings.renderScale) ? Math.max(.6,Math.min(1.25,settings.renderScale)) : 1
  const rain = Number.isFinite(settings.rainScaling) ? Math.max(.25,Math.min(1,settings.rainScaling)) : 1
  return { ...preset, managed:true, scale:preset.scale * factor, rain:preset.rain * rain,
    msaa:Math.min(preset.msaa, maxSamples), ao:preset.ao && params.ao !== '0',
    volSteps:params.vol === '0' ? 0 : preset.volSteps, motionBlur:params.mb === '1',
    bloom:preset.bloom && params.bloom !== '0', planar:settings.reflections === false ? 0 : preset.planar }
}

// At vsync even a fast GPU can show 16.67 ms. Only promote if CPU and, when
// available, GPU time also leave headroom. Ignore isolated upload spikes.
// A failed promotion increases the next hold period to avoid ping-pong.
export function adaptiveQuality(initial = 'medium', fps = 60) {
  const names = ['low','medium','high'], target = 1000 / (fps === 30 ? 30 : 60)
  let index = Math.max(0, names.indexOf(initial)), cooldown = 2500, promotionWait = 12000
  let elapsed = 0, count = 0, over = 0, headroom = 0, good = 0, bad = 0, lastPromotion = -Infinity, age = 0
  function clear() { elapsed = count = over = headroom = 0 }
  function suspend() { clear(); good = bad = 0; cooldown = Math.max(cooldown, 1000) }
  function sample(ms, cpuMs = ms, gpuMs = null) {
    if (!Number.isFinite(ms) || ms <= 0) return null
    age += ms
    if (cooldown > 0) { cooldown -= ms; return null }
    count++
    elapsed += Math.min(ms, 250)
    if (ms > target * 1.22) over++
    // A fast JS tick alone cannot establish headroom for 4x MSAA and
    // 4096px shadows. With no GPU timing, recover up to Medium only.
    const canPromote = index === 0 || Number.isFinite(gpuMs)
    if (canPromote && ms < target * 1.05 && cpuMs < target * .68 && (gpuMs == null || gpuMs < target * .73)) headroom++
    if (count < 10 || elapsed < 1500) return null
    bad = over / count >= .24 ? bad + 1 : 0
    good = headroom / count >= .92 ? good + 1 : 0
    clear()
    if (bad >= 2 && index > 0) {
      if (age - lastPromotion < 15000) promotionWait = Math.min(90000, promotionWait * 2)
      index--
      cooldown = 4500
    } else if (good * 1500 >= promotionWait && index < names.length - 1) {
      index++
      lastPromotion = age
      cooldown = 5000
    } else return null
    good = bad = 0
    return names[index]
  }
  return { sample, suspend, current:() => names[index] }
}
