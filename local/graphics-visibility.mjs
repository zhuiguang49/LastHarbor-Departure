// Campaign props use identity parents or a fixed chunk translation.
// Keep Three's batch sphere as the first test, then reject only
// if every instance misses THIS camera. Main, mirror and shadow views differ.
// Leave moved/rebuilt batches on the native path.
export function placeStaticBatch(T, batch, bounds, matrices, world = new T.Matrix4()) {
  const boxes = []
  batch.boundingBox = new T.Box3()
  for (let i=0;i<matrices.length;i++) {
    batch.setMatrixAt(i,matrices[i])
    const box = bounds.clone().applyMatrix4(matrices[i])
    batch.boundingBox.union(box)
    boxes.push(box.applyMatrix4(world).expandByScalar(.01)) // padding for float32 GPU transforms
  }
  batch.instanceMatrix.needsUpdate = true
  batch.boundingSphere = batch.boundingBox.getBoundingSphere(new T.Sphere())
  const version = batch.instanceMatrix.version
  batch.harborIntersects = function(frustum) {
    if (this.count!==boxes.length || this.instanceMatrix.version!==version || !this.matrixWorld.equals(world)) return true
    for (const box of boxes) if (frustum.intersectsBox(box)) return true
    return false
  }
}

// The environment builders already measure each merged mesh in local space.
// Keep the native sphere (including its centre for transparent sorting) and
// reject long, thin batches only when the entire world box misses this pass.
export function staticMeshBounds(mesh, local) {
  const { geometry, material } = mesh
  if (!local || local.isEmpty() || mesh.harborIntersects || !mesh.frustumCulled ||
      mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh ||
      geometry.morphAttributes.position || material.displacementMap ||
      material.isShaderMaterial || Array.isArray(material)) return
  const transform = mesh.matrixWorld.clone(), position = geometry.attributes.position
  const version = position.version
  const box = local.clone().applyMatrix4(transform).expandByScalar(.02)
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  mesh.harborIntersects = function(frustum) {
    return this.geometry !== geometry || geometry.attributes.position !== position ||
      position.version !== version || this.material !== material || !!material.displacementMap ||
      !this.matrixWorld.equals(transform) || frustum.intersectsBox(box)
  }
}

// Only the ground apron samples the planar texture. A wide flat mesh can
// enclose the camera in its bounding sphere even when looking straight up.
// Test both separating axes: the camera planes and the ground's world Y.
export function reflectionVisible(T, apron) {
  if (!T || !apron?.geometry) return
  const box = new T.Box3(), frustum = new T.Frustum(), matrix = new T.Matrix4(), corner = new T.Vector3()
  const geometry = apron.geometry
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  return camera => {
    if (!apron.visible || !apron.layers.test(camera.layers)) return false
    box.copy(geometry.boundingBox).applyMatrix4(apron.matrixWorld).expandByScalar(.01)
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    if (!frustum.setFromProjectionMatrix(matrix).intersectsBox(box)) return false
    matrix.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse)
    for (let i=0;i<8;i++) {
      corner.set(i&1?1:-1,i&2?1:-1,i&4?1:-1).applyMatrix4(matrix)
      if (!(corner.y > box.max.y)) return true
    }
    return false
  }
}

// Leave the light in the scene so that shader variants and light indices are
// stable. Allocate its first map normally, then skip idle refreshes. On the
// first lit frame refresh immediately even between scheduled sun updates.
export function flashlightShadow(light, shadowMap) {
  if (!light?.shadow || !shadowMap) return
  const shadow = light.shadow, original = shadow.autoUpdate
  return {
    prepare() {
      const on = light.intensity > 0
      if (on && !shadow.autoUpdate) shadowMap.needsUpdate = true
      shadow.autoUpdate = on || !shadow.map
    },
    dispose() { shadow.autoUpdate = original },
  }
}
