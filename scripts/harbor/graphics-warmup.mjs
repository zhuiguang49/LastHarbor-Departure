import { CHUNK_RANGE } from './campaign-m1.mjs'

// Most of the harbor's procedural materials are already GPU render targets.
// Only prepare small, CPU-resident 2D maps such as labels and surface marks.
const slots = ['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','alphaMap']
const MiB = 1024 * 1024

function uploadBytes(texture, T, view) {
  if (!texture.isTexture || !texture.version || texture.isRenderTargetTexture ||
      texture.format !== T.RGBAFormat || texture.type !== T.UnsignedByteType ||
      texture.source?.dataReady === false || texture.mipmaps?.length || texture.onUpdate) return 0
  const image = texture.image
  if (!image || !(texture.isCanvasTexture || (texture.isDataTexture && image.data?.byteLength) ||
      (view.ImageBitmap && image instanceof view.ImageBitmap))) return 0
  const { width, height } = image
  if (!(width > 0 && height > 0 && width * height <= 512 * 512)) return 0
  // Twice the base size covers even long, narrow mip chains.
  return width * height * (texture.generateMipmaps ? 8 : 4)
}

// Walk across idle slices, including stretches with no eligible materials.
// Visit all directions in visible chunks without rendering another camera.
function* maps(node) {
  if (node.visible !== false && node.isMesh && node.material) {
    const materials = Array.isArray(node.material) ? node.material : [node.material]
    for (const material of materials) {
      if (!material || material.visible === false) continue
      for (const key of slots) if (material[key]) yield { node, texture:material[key] }
    }
  }
  yield null
  if (node.visible !== false) for (const child of node.children) yield* maps(child)
}

function inBreak(game) {
  if (game.state === 'title' || game.state === 'intro') return true
  // Later briefings use the native pause state, as do the map and settings.
  return game.state === 'paused' && /^chapter[2-5]$/.test(
    game.menus?.root?.getAttribute?.('data-harbor-narrative'))
}

export function textureWarmup(g, assets) {
  const { renderer, scene, THREE:T } = g
  const view = renderer?.domElement?.ownerDocument?.defaultView ?? globalThis.window
  // Three r180 tracks initialized maps and shared sources in this WeakMap.
  // Without idle scheduling or residency checks, leave uploads to normal draws.
  if (!T || !scene?.children || !renderer?.initTexture || !renderer.properties?.has ||
      !view?.requestIdleCallback || !view.cancelIdleCallback) return { chapter(){}, dispose(){} }
  const sphere = T.Sphere && new T.Sphere()
  let pending = null, disposed = false, available = 32 * MiB
  let characterMaps = 0
  // Three shared 2K maps per rig. Prepare only the next encounter's asset
  // during a break. All instances then reuse the same GPU texture sources.
  function nextCharacterMap() {
    if (!assets || !view.ImageBitmap || characterMaps >= 6) return
    const card = g.game.menus?.root?.getAttribute?.('data-harbor-narrative')
    const mesh = card === 'chapter2' || card === 'chapter3' ? assets.personnel :
      card === 'chapter4' || card === 'chapter5' ? null : assets.infected
    if (!mesh?.isSkinnedMesh) return
    for (const key of ['map','normalMap','roughnessMap']) {
      const map = mesh.material?.[key]
      if (!map?.isTexture || !map.version || map.isRenderTargetTexture || map.onUpdate ||
          map.type !== T.UnsignedByteType || map.format !== T.RGBAFormat ||
          !(map.image instanceof view.ImageBitmap) || map.source?.dataReady === false ||
          map.image.width !== 2048 || map.image.height !== 2048 ||
          renderer.properties.has(map) || renderer.properties.has(map.source)) continue
      return map
    }
  }
  function cancel() {
    if (pending != null) view.cancelIdleCallback(pending)
    pending = null
  }
  function chapter() {
    cancel()
    if (disposed || (!available && !nextCharacterMap())) return
    const candidates = maps(scene), started = view.performance.now()
    let bytes = Math.min(available,8 * MiB), count = 0
    function step(deadline) {
      pending = null
      const now = view.performance.now()
      if (disposed || now - started > 2000 || view.document.hidden ||
          view.document.documentElement.classList.contains('harbor-loading') ||
          !inBreak(g.game) || renderer.getContext().isContextLost()) return
      if (deadline.timeRemaining()>8) {
        const map=nextCharacterMap()
        if (map) {
          try { renderer.initTexture(map) } catch { return }
          characterMaps++
          pending = view.requestIdleCallback(step)
          return
        }
      }
      if (!bytes) return
      // The title camera tours the old terminal, far from the first spawn.
      const origin = g.game.state === 'title' ? g.level?.playerStart?.pos : g.player?.pos
      for (let i=0; i<256 && deadline.timeRemaining()>2 && view.performance.now()-now<1.5; i++) {
        const { value, done } = candidates.next()
        if (done) return
        if (!value) continue
        const { node, texture } = value
        if (renderer.properties.has(texture) || renderer.properties.has(texture.source)) continue
        const cost = uploadBytes(texture,T,view)
        if (!cost || cost > bytes) continue
        const bounds = node.boundingSphere ?? node.geometry?.boundingSphere
        if (origin && sphere && bounds &&
            sphere.copy(bounds).applyMatrix4(node.matrixWorld).distanceToPoint(origin) > CHUNK_RANGE) continue
        // An ancestor might have been hidden or removed between slices.
        let parent = node
        while (parent && parent.visible !== false && parent !== scene) parent = parent.parent
        if (parent !== scene) continue
        try { renderer.initTexture(texture) } catch { return }
        available -= cost
        bytes -= cost
        if (++count >= 16 || !bytes || view.performance.now()-now > 5) return
        break // at most one synchronous upload per idle callback
      }
      pending = view.requestIdleCallback(step)
    }
    pending = view.requestIdleCallback(step)
  }
  return { chapter, uploaded:()=>characterMaps, dispose(){ disposed = true; cancel() } }
}

// Stream immutable vertex buffers a short distance ahead of the 85 m draw
// boundary. Never change chunk visibility, run an updater, or start another
// render loop. Already drawn attributes are recognized by Three's own cache.
export function chunkWarmup(g, chunks) {
  const { renderer, THREE:T } = g
  const view = renderer.domElement?.ownerDocument?.defaultView
  if (!chunks?.length || !renderer.harborInitAttribute || !view?.requestIdleCallback ||
      !view.cancelIdleCallback) return
  const done = new WeakSet(), seen = new WeakSet()
  const range = CHUNK_RANGE + 18
  let cursor, pending = null, x = Infinity, z = Infinity, stopped = false
  let bytes = 0, uploads = 0
  function distance({bounds:b},p) {
    const dx=Math.max(b.minX-p.x,0,p.x-b.maxX), dz=Math.max(b.minZ-p.z,0,p.z-b.maxZ)
    return dx*dx + dz*dz
  }
  function* buffers(queue) {
    for (const chunk of queue) {
      const stack = [chunk.root]
      while (stack.length) {
        if (distance(chunk,g.player.pos)>range*range || !chunk.root.parent) break
        const mesh = stack.pop()
        yield null
        if (mesh !== chunk.root && !mesh.visible) continue
        for (const child of mesh.children) stack.push(child)
        if (!mesh.isMesh || mesh.isSkinnedMesh) continue
        const geometry = mesh.geometry
        for (const attr of Object.values(geometry.attributes)) {
          if (seen.has(attr) || !attr.isBufferAttribute || attr.usage!==T.StaticDrawUsage ||
              !attr.array || attr.array.byteLength>512*1024) continue
          yield {mesh,geometry,attr,chunk}
        }
      }
      if (!stack.length) done.add(chunk)
    }
  }
  function step(deadline) {
    pending = null
    if (stopped || view.document.hidden || g.game.state!=='playing' ||
        renderer.getContext().isContextLost()) return
    const start = view.performance.now(), initialBytes = bytes, initialUploads = uploads
    try {
      for (let i=0; i<96 && deadline.timeRemaining()>4 && view.performance.now()-start<.75; i++) {
        const item = cursor.next()
        if (item.done) { cursor=null; return }
        if (!item.value) continue
        const { mesh, geometry, attr, chunk } = item.value
        if (mesh.geometry!==geometry || !chunk.root.parent || distance(chunk,g.player.pos)>range*range) continue
        seen.add(attr)
        const cost=attr.array.byteLength
        if (bytes+cost>48*MiB) continue
        if (renderer.harborInitAttribute(mesh,attr)) {
          bytes+=cost
          uploads++
          // Group tiny attributes. One larger buffer may finish the slice.
          if (bytes-initialBytes>=128*1024 || uploads-initialUploads>=8) return
        }
      }
    } catch { stopped=true } // First use still follows the normal renderer path.
  }
  function approach() {
    if (pending!=null || stopped) return
    const p=g.player.pos
    if (Math.abs(p.x-x)+Math.abs(p.z-z)>6) {
      x=p.x; z=p.z
      const queue=chunks.filter(c=>!done.has(c) && distance(c,p)<=range*range)
      queue.sort((a,b)=>distance(a,p)-distance(b,p))
      cursor=queue.length ? buffers(queue) : null
    }
    if (cursor) pending=view.requestIdleCallback(step)
  }
  return { approach, snapshot:()=>({uploads,bytes}), dispose(){
    stopped=true
    if (pending!=null) view.cancelIdleCallback(pending)
    cursor=null
  } }
}
