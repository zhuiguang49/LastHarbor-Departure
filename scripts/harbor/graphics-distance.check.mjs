import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { nativeFixture } from './campaign-ch2.check.mjs'
import { CH3 } from './campaign-ch3-layout.mjs'
import { createClearanceVisual, loadChapter3PersonnelResources } from './campaign-ch3-personnel-visual.mjs'
import { CHUNK_RANGE } from './campaign-m1.mjs'
import { installCharacterTarget } from './character-native-target.mjs'
import { characterView, drawWorld } from './graphics.mjs'

const { T } = await nativeFixture()

function frustum(camera) {
  camera.updateMatrixWorld(true)
  const projection = new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  return new T.Frustum().setFromProjectionMatrix(projection)
}

test('one borrowed distant body uses the live pose for each camera and restores all state on a failed draw',async()=>{
  const g = { THREE:T, scene:new T.Scene(), camera:new T.PerspectiveCamera(60,1,.1,100),
    enemies:{raycast:()=>null}, events:{on(){},off(){}} }
  const resources = await loadChapter3PersonnelResources(g,{
    bytes:await readFile(new URL('../../assets/harbor/soldier/soldier.glb',import.meta.url)),
    decodeImage:async()=>({width:2048,height:2048,close(){}}),
    loadTexture:async()=>new T.Texture({width:2048,height:2048}),
  })
  const visual = createClearanceVisual(g,resources)
  const registration = installCharacterTarget(g,visual.instance)
  const { mesh, root } = visual.instance
  const full = mesh.geometry, distant = mesh.userData.distantBody
  const original = mesh.boundingSphere = new T.Sphere(new T.Vector3(0,0,0),1)
  const actors = characterView(g)
  g.scene.add(root)
  function restored() {
    assert.equal(g.scene.matrixWorldAutoUpdate,true)
    assert.equal(mesh.geometry,full)
    assert.equal(mesh.boundingSphere,original)
    assert.equal(mesh.frustumCulled,false)
    assert.ok(mesh.harborIntersects == null)
  }
  try {
    assert.ok(distant.index.count > 0 && distant.index.count < full.index.count)
    for (const key of ['position','skinIndex','skinWeight'])
      assert.equal(distant.attributes[key],full.attributes[key])
    root.position.set(0,0,-40)
    root.rotation.y = .7
    root.scale.set(.9,1.25,1.1)
    visual.update(.1)
    // The main camera looks away. An independent side view and light still see the pose.
    g.camera.rotation.y = Math.PI
    const side = new T.PerspectiveCamera(60,1,.1,100)
    side.position.set(12,1,-40)
    side.lookAt(0,1,-40)
    const light = new T.OrthographicCamera(-3,3,3,-3,.1,100)
    light.position.set(0,10,-36)
    light.lookAt(0,1,-40)
    const failure = new Error('draw interrupted')
    assert.throws(()=>drawWorld(g.scene,()=>{
      assert.equal(mesh.geometry,distant)
      assert.equal(mesh.frustumCulled,true)
      assert.notEqual(mesh.boundingSphere,original)
      // The VM fixture uses stock Three. Exercise both stages of the release
      // intersectsObject adapter explicitly, in different orders on the same mesh.
      for (const [camera,visible] of [[g.camera,false],[side,true],[light,true],[g.camera,false]]) {
        const view = frustum(camera)
        assert.equal(view.intersectsObject(mesh),visible)
        assert.equal(mesh.harborIntersects(view),visible)
        assert.equal(mesh.geometry,distant)
      }
      throw failure
    },0,actors),error=>error===failure)
    restored()
    // Move the same skeleton through the exact LOD boundary. The borrowed
    // box must follow its new pose instead of retaining the previous frame.
    g.camera.rotation.y = 0
    for (const distance of [24,24.01,10]) {
      root.position.z = -distance
      drawWorld(g.scene,()=>{
        assert.equal(mesh.geometry,distance>24 ? distant : full)
        assert.equal(mesh.harborIntersects(frustum(g.camera)),true)
        assert.equal(mesh.harborIntersects(frustum(light)),false)
      },0,actors)
      restored()
    }
  } finally {
    registration.dispose()
    visual.dispose()
    resources.dispose()
  }
})

test('the second elevated actor follows the berth visibility boundary without reviving hidden actors',()=>{
  const g = { THREE:T, scene:new T.Scene(), camera:new T.PerspectiveCamera() }
  const worker = new T.Group(), tower = new T.Group(), apron = new T.Group(), crew = new T.Group()
  const roots = [worker,tower,apron,crew]
  g.scene.add(...roots)
  tower.visible = false
  const actors = characterView(g,{ worker:{root:worker}, sniper:{visual:{root:tower}},
    apronSniper:{visual:{root:apron}}, clearance:{members:[{visual:{root:crew}}]} })
  const visibility = ()=>roots.map(root=>root.visible)
  const edge = CH3.bounds.minX - CHUNK_RANGE
  g.camera.position.set(edge,1.6,CH3.apronPlatform.z)
  for (const visible of [true,false]) {
    apron.visible = visible
    const original = visibility()
    g.camera.position.x = edge
    assert.throws(()=>drawWorld(g.scene,()=>{
      assert.deepEqual(visibility(),[false,false,false,false])
      throw Error('lost context')
    },0,actors),/lost context/)
    assert.deepEqual(visibility(),original)
    g.camera.position.x = edge + .01
    drawWorld(g.scene,()=>assert.deepEqual(visibility(),original),0,actors)
    assert.deepEqual(visibility(),original)
  }
})
