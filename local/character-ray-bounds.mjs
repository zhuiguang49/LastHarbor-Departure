// The two hash-verified GLBs have immutable skin weights, inverse binds and
// geometry per asset. A repaired index buffer does not change vertex influences.
const cached = new WeakMap()

export function influenceRadii(T, instance) {
  const { mesh, root, skeleton } = instance
  // Leave test ports, detached skeletons and arbitrary custom rigs on the
  // exact original path. The native characters never use morph targets.
  if (!root.userData?.calibration || !mesh?.isSkinnedMesh || mesh.bindMode !== T.AttachedBindMode) return null
  const geometry = mesh.geometry
  if (cached.has(geometry)) return cached.get(geometry)
  const { position, skinIndex, skinWeight } = geometry.attributes
  const inverse = skeleton.boneInverses.map(m => m.clone().multiply(mesh.bindMatrix))
  const radius = new Float64Array(inverse.length)
  const p = new T.Vector3()
  for (let i = 0; i < position.count; i++) {
    let sum = 0
    for (let j = 4 * i; j < 4 * i + 4; j++) {
      const w = skinWeight.array[j]
      if (!w) continue
      if (w < 0) return null
      sum += w
      const bone = skinIndex.array[j]
      const length = p.fromBufferAttribute(position, i).applyMatrix4(inverse[bone]).length()
      radius[bone] = Math.max(radius[bone], length)
    }
    if (Math.abs(sum - 1) > 1e-6) return null
  }
  cached.set(geometry, radius)
  return radius
}

// Each posed vertex is a convex combination of its bones' transformed points.
// For a matrix row r, |r dot p| <= |r| * radius, including nonuniform scaling.
// The union AABB therefore also encloses blended poses and procedural animation.
export function poseBounds(box, bones, radii) {
  box.makeEmpty()
  const { min, max } = box
  for (let i = 0; i < bones.length; i++) {
    const e = bones[i].matrixWorld.elements, r = radii[i]
    const x = r * Math.hypot(e[0], e[4], e[8])
    const y = r * Math.hypot(e[1], e[5], e[9])
    const z = r * Math.hypot(e[2], e[6], e[10])
    min.x = Math.min(min.x, e[12] - x); max.x = Math.max(max.x, e[12] + x)
    min.y = Math.min(min.y, e[13] - y); max.y = Math.max(max.y, e[13] + y)
    min.z = Math.min(min.z, e[14] - z); max.z = Math.max(max.z, e[14] + z)
  }
  // Pad for float weight sums at the world's actual coordinate magnitude.
  return box.expandByScalar(1e-6 * (1 + Math.max(min.length(), max.length())))
}
