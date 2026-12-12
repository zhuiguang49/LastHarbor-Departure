const MAX_CELLS = 65_536, MAX_ENTRIES = 2_097_152

// Broad phase only. Feed the existing native solver a conservative subset
// in *the original insertion order*. The padding lets short rays query one
// bucket without allocating, merging, sorting or marking visited colliders.
export function collisionIndex(boxes, moving = new Set(), nearCellSize = 2) {
  // Capsules and floor samples only need a 1 m halo. Keep longer queries
  // on their existing grids. The benchmark can replay the previous 8 m grid.
  const levels = [[nearCellSize,1],[16,8],[32,16],[64,32]].map(([size,pad]) => ({ size,pad,buckets:new Map(),always:[] }))
  const key = (x,z) => x * 65536 + z
  let dirty = true, valid = false, builds = 0, queries = 0, candidates = 0, total = 0
  let extents = new Float64Array(0)
  function invalidate(boundsOnly = false) {
    // A shutter changes y, so rebuilding its nav occupancy need not rebuild
    // four spatial grids. Validate x/z on build, never on a hot query.
    if (dirty || !boundsOnly || extents.length !== boxes.length * 4) { dirty = true; return }
    let i = 0
    for (const box of boxes) {
      if (!moving.has(box) && (box.min.x !== extents[i] || box.max.x !== extents[i+1] ||
          box.min.z !== extents[i+2] || box.max.z !== extents[i+3])) {
        dirty = true
        break
      }
      i += 4
    }
  }
  function clear() {
    for (const {buckets,always} of levels) {
      buckets.clear()
      always.length = 0
    }
  }
  function rebuild() {
    clear()
    dirty = false
    valid = false
    builds++
    if (extents.length !== boxes.length * 4) extents = new Float64Array(boxes.length * 4)
    // Bound the index even for pathological maps. On overflow release all
    // partial lists and leave queries on the original complete ordered scan.
    let i = 0, cells = 0, entries = 0
    for (const box of boxes) {
      extents[i++] = box.min.x
      extents[i++] = box.max.x
      extents[i++] = box.min.z
      extents[i++] = box.max.z
      const dynamic = moving.has(box)
      for (const {size,pad,buckets,always} of levels) {
        const x0 = Math.floor((box.min.x - pad) / size), x1 = Math.floor((box.max.x + pad) / size)
        const z0 = Math.floor((box.min.z - pad) / size), z1 = Math.floor((box.max.z + pad) / size)
        if (!(x0 >= -32768 && x1 < 32768 && z0 >= -32768 && z1 < 32768 &&
              x0 <= x1 && z0 <= z1)) return clear()
        const count = (x1-x0+1)*(z1-z0+1)
        // Huge surfaces needn't create thousands of empty cells. Include
        // them like moving boxes, in order, on just the affected level.
        const shared = dynamic || count > 4096
        entries += shared ? buckets.size + 1 : count
        if (entries > MAX_ENTRIES) return clear()
        if (shared) {
          for (const list of buckets.values()) list.push(box)
          always.push(box)
          continue
        }
        for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
          const id = key(x,z)
          let list = buckets.get(id)
          if (!list) {
            entries += always.length
            if (++cells > MAX_CELLS || entries > MAX_ENTRIES) return clear()
            list = always.slice()
            buckets.set(id,list)
          }
          list.push(box)
        }
      }
    }
    valid = true
  }
  function near(x,z,radius) {
    if (dirty) rebuild()
    let found = boxes
    if (valid && radius >= 0 && radius <= 32) {
      const {size,buckets,always} = levels[radius <= 1 ? 0 : radius <= 8 ? 1 : radius <= 16 ? 2 : 3]
      const ix = Math.floor(x / size), iz = Math.floor(z / size)
      if (Math.abs(ix) < 32768 && Math.abs(iz) < 32768) found = buckets.get(key(ix,iz)) ?? always
    }
    total += boxes.length
    candidates += found.length
    queries++
    return found
  }
  function ray(x,z,dx,dz,range) {
    // Account for floating-point error at exact cell boundaries. The native
    // ground-plane test has already clipped range before this call.
    if (range < 0) return boxes
    const hx = dx * range * .5, hz = dz * range * .5
    return near(x+hx,z+hz,Math.max(Math.abs(hx),Math.abs(hz)) + 1e-7)
  }
  return { near, ray, invalidate, rebuild,
    snapshot:() => ({ builds,queries,candidates,allBoxes:total,valid }) }
}
