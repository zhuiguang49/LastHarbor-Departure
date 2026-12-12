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

// A row's L1 length bounds its Euclidean length. Only skip Math.hypot when
// even this slightly rounded-up interval lies strictly inside the current
// box. Every row that can determine a face still uses the original norm.
function mayExtend(a, b, c, radius, center, min, max) {
  const upper = (Math.abs(a) + Math.abs(b) + Math.abs(c)) * (1 + 8 * Number.EPSILON) * radius
  return !(center - upper > min && center + upper < max)
}

// Each posed vertex is a convex combination of its bones' transformed points.
// For a matrix row r, |r dot p| <= |r| * radius, including nonuniform scaling.
// The union AABB therefore also encloses blended poses and procedural animation.
export function poseBounds(box, bones, radii) {
  box.makeEmpty()
  const { min, max } = box
  for (let i = 0; i < bones.length; i++) {
    const e = bones[i].matrixWorld.elements, r = radii[i]
    if (mayExtend(e[0], e[4], e[8], r, e[12], min.x, max.x)) {
      const x = r * Math.hypot(e[0], e[4], e[8])
      min.x = Math.min(min.x, e[12] - x); max.x = Math.max(max.x, e[12] + x)
    }
    if (mayExtend(e[1], e[5], e[9], r, e[13], min.y, max.y)) {
      const y = r * Math.hypot(e[1], e[5], e[9])
      min.y = Math.min(min.y, e[13] - y); max.y = Math.max(max.y, e[13] + y)
    }
    if (mayExtend(e[2], e[6], e[10], r, e[14], min.z, max.z)) {
      const z = r * Math.hypot(e[2], e[6], e[10])
      min.z = Math.min(min.z, e[14] - z); max.z = Math.max(max.z, e[14] + z)
    }
  }
  // Pad for float weight sums at the world's actual coordinate magnitude.
  return box.expandByScalar(1e-6 * (1 + Math.max(min.length(), max.length())))
}

// Grounding a fallen character requires the lowest skinned vertex, but not
// its X or Z. Compose the height row once per bone, then compute just that
// component over the repaired mesh. These native rigs use packed attributes.
export function skinFloor(instance, indices, inverseRoot) {
  const {mesh,skeleton}=instance
  const {position,skinWeight,skinIndex}=mesh.geometry.attributes
  const p=position.array,w=skinWeight.array,b=skinIndex.array
  const local=inverseRoot.clone().multiply(mesh.matrixWorld).multiply(mesh.bindMatrixInverse)
  const offset=local.elements[13]
  local.elements[13]=0 // Apply this translation once, after skinning.
  const transform=local.clone(),rows=new Float64Array(skeleton.bones.length*4)
  for(let i=0;i<skeleton.bones.length;i++){
    const m=transform.copy(local).multiply(skeleton.bones[i].matrixWorld)
      .multiply(skeleton.boneInverses[i]).multiply(mesh.bindMatrix).elements
    for(let j=0;j<4;j++)rows[4*i+j]=m[4*j+1]
  }
  let lowest=Infinity
  for(let k=0;k<indices.length;k++){
    const i=indices[k],x=p[i*3],y=p[i*3+1],z=p[i*3+2]
    let height=0
    for(let j=i*4;j<i*4+4;j++){
      if(!w[j])continue
      const a=b[j]*4
      height+=w[j]*(rows[a]*x+rows[a+1]*y+rows[a+2]*z+rows[a+3])
    }
    lowest=Math.min(lowest,height)
  }
  return lowest+offset
}
