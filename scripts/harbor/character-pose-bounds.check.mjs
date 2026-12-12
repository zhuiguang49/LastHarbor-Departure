import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nativeFixture } from './campaign-ch2.check.mjs'
import { poseBounds } from './character-ray-bounds.mjs'

const { T } = await nativeFixture()

// Reference the full row scan, including padding. A looser box could pass
// vertex containment tests while admitting extra camera or contact work.
function fullScan(bones, radii) {
  const box = new T.Box3()
  for (const [i, bone] of bones.entries()) {
    const e = bone.matrixWorld.elements
    for (let axis = 0; axis < 3; axis++) {
      const d = radii[i] * Math.hypot(e[axis], e[4 + axis], e[8 + axis])
      const center = e[12 + axis]
      box.min.setComponent(axis, Math.min(box.min.getComponent(axis), center - d))
      box.max.setComponent(axis, Math.max(box.max.getComponent(axis), center + d))
    }
  }
  return box.expandByScalar(1e-6 * (1 + Math.max(box.min.length(), box.max.length())))
}

test('moving, sheared and mirrored bones produce exactly the full scan on every frame', () => {
  const bones = Array.from({ length: 66 }, () => new T.Bone())
  const radii = Float64Array.from(bones, (_, i) => (i % 11) / 10)
  const box = new T.Box3()
  for (let frame = 0; frame < 80; frame++) {
    for (const [i, bone] of bones.entries()) {
      const phase = i + frame * .27
      const a = Math.sin(phase), b = Math.cos(phase)
      bone.matrixWorld.set(
        a, .4, b, -120 + frame + a,
        0, b * 2, a, b,
        -b, a, .7, -310 + i * .01,
        0, 0, 0, 1)
    }
    assert.deepEqual(poseBounds(box, bones, radii), fullScan(bones, radii))
  }
})

test('interior rows skip norms and a single near-boundary movement still updates the box', t => {
  const bones = Array.from({ length: 65 }, () => new T.Bone())
  const radii = new Float64Array(bones.length).fill(.5)
  radii[0] = 1
  const box = new T.Box3()
  const norm = t.mock.method(Math, 'hypot')
  poseBounds(box, bones, radii)
  assert.equal(norm.mock.callCount(), 3)
  norm.mock.restore()
  for (const offset of [Number.EPSILON, 0, -Number.EPSILON]) {
    bones.at(-1).matrixWorld.makeTranslation(0, .5 + offset, 0)
    assert.deepEqual(poseBounds(box, bones, radii), fullScan(bones, radii))
  }
})
