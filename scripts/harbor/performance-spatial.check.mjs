import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { parse } from '@babel/parser'
import { collisionIndex } from './performance-spatial.mjs'
import { spatialAdapter } from './graphics-adapters.mjs'

const box=(x,z,width=0,depth=width)=>({min:{x,z},max:{x:x+width,z:z+depth}})

test('short queries keep a one-metre halo on both sides of zero and discard distant cargo',()=>{
  const left=box(-1,-1),origin=box(0,0),right=box(3,3),far=box(6,6)
  const boxes=[left,origin,right,far],index=collisionIndex(boxes)
  assert.deepEqual(index.near(0,0,1),[left,origin])
  assert.deepEqual(index.near(-.1,-.1,1),[left,origin])
  assert.deepEqual(index.near(2,2,1),[right])
  assert.deepEqual(index.ray(.05,.05,-1,-1,1.05),[left,origin])
  assert.deepEqual(index.near(0,0,8),boxes)
  assert.equal(index.near(0,0,33),boxes)
  assert.deepEqual(collisionIndex(boxes,new Set(),8).near(0,0,1),boxes)
})

test('oversized and moving colliders stay in source order in old, new and empty cells',()=>{
  const first=box(-6,-6),surface=box(-110,-110,220),second=box(6,6),boat=box(30,14)
  const last=box(-6,-6),boxes=[first,surface,second,boat,last]
  const index=collisionIndex(boxes,new Set([boat]))
  assert.deepEqual(index.near(-6,-6,.32),[first,surface,boat,last])
  assert.ok(index.snapshot().valid)
  assert.deepEqual(index.near(6,6,.32),[surface,second,boat])
  assert.deepEqual(index.near(77,77,.32),[surface,boat])
  // The surface fits the coarser grid. Only the moving box is always included.
  assert.deepEqual(index.near(350,350,8),[boat])
})

test('excessive cell counts fall back to complete scans until a smaller rebuild',()=>{
  const boxes=Array.from({length:20},(_,i)=>box(i*128,0,120))
  const index=collisionIndex(boxes)
  assert.equal(index.near(0,0,.32),boxes)
  assert.equal(index.snapshot().valid,false)
  assert.equal(index.ray(0,0,1,0,10),boxes)
  boxes.length=2
  index.invalidate()
  assert.deepEqual(index.near(0,0,.32),[boxes[0]])
  assert.ok(index.snapshot().valid)
})

// Compare the actual native solver to its adapter, in one VM so vectors
// and result prototypes have the same identity.
function fixture() {
  const html = fs.readFileSync(new URL('../../几猫国产3A大作_V1-fable5.2.html',import.meta.url),'utf8')
  const code = html.slice(html.indexOf('<script>') + 8,html.lastIndexOf('</script>'))
  const body = parse(code).program.body[0].expression.callee.body.body
  const end = body.find(n => n.declarations?.some(d => d.id.name === 'gM')).start
  const native = body.find(n => n.id?.name === 'd3')
  const adapter = spatialAdapter(code.slice(native.start,native.end))
  const { W,reference,adapted } = vm.runInNewContext(
    `(()=>{${code.slice(body[0].start,end)};return {W,reference:d3({}),adapted:(${adapter})({})}})()`,
    { console,performance,AbortController },{timeout:15000})
  const add = (low,high,flags) => [reference,adapted].map(api=>api.addBox(low,high,flags))
  const compareRay = (origin,direction,range) => {
    const ray = api => api.raycast(origin,direction,range)
    assert.deepEqual(ray(adapted),ray(reference))
  }
  const compareMove = (origin,velocity,radius) => {
    const run = api => {
      const pos = origin.clone(), vel = velocity.clone()
      return { result:api.moveCapsule(pos,vel,.05,radius),pos,vel }
    }
    assert.deepEqual(run(adapted),run(reference))
  }
  return { W,reference,adapted,add,compareRay,compareMove }
}
test('native collision index preserves ordered capsule, floor, LOS and ray results across cells and door transitions',t => {
  const { W,reference,adapted,add,compareRay,compareMove } = fixture()
  let seed = 49
  const random = () => ((seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296)
  const boat = add([30,0,11],[32,2,22],{surface:'rubber'})
  const gate = add([-8,0,-10],[-7.9,3,-5],{surface:'metal'})
  // Exact ties choose the last inserted box. A large overlap can move a
  // capsule across a whole cell and into the next wall in the very same pass.
  add([-31,0,-31],[-1,3,-1],{surface:'concrete'})
  add([-.8,0,-26],[0,3,-10],{surface:'metal'})
  add([-.8,0,-26],[0,3,-10],{surface:'rubber'})
  adapted.spatial = collisionIndex(adapted.boxes,new Set([boat[1]]))
  compareMove(new W(-12,0,-16),new W(),.32)
  compareRay(new W(3,1,-16),new W(-1,0,0),5)
  for (const bottom of [0,1.55,2.1]) {
    for (const box of gate) box.min.y = bottom
    reference.build(); adapted.build()
    compareRay(new W(-7,1,-8),new W(-1,0,0),4)
    compareMove(new W(-7.55,0,-8),new W(-5,-1,0),.32)
  }
  assert.equal(adapted.spatial.snapshot().builds,1,'y-only motion reuses the index')
  for (const box of boat) { box.min.x = 82; box.max.x = 86 }
  compareRay(new W(79,1,12),new W(1,0,0),8)
  for (let i=0; i<700; i++) {
    const x=random()*180-155,z=random()*320-315
    add([x,0,z],[x+random()*7,.1+random()*4,z+random()*5],
      {tag:'box'+i,playerOnly:i%7===0,bulletOnly:i%11===0})
  }
  for (let i=0; i<1200; i++) {
    const p = new W(random()*180-155,random()*3,random()*320-315)
    const dir = new W(random()-.5,random()-.5,random()-.5).normalize()
    const range = [1,3,10,16,28,60,100,500][i % 8]
    compareRay(p,dir,range)
    const to = p.clone().addScaledVector(dir,range)
    assert.equal(adapted.lineOfSight(p,to),reference.lineOfSight(p,to))
    assert.equal(adapted.groundHeight(p.x,p.z),reference.groundHeight(p.x,p.z))
    compareMove(p,dir.multiplyScalar(10),i%2 ? .32 : .65)
  }
  const counts = adapted.spatial.snapshot()
  assert.ok(counts.valid && counts.candidates < counts.allBoxes * .4)
  t.diagnostic(JSON.stringify(counts))
  reference.removeBox(gate[0]); adapted.removeBox(gate[1])
  const replacements = add([-7,0,-10],[-6.9,3,-5])
  compareRay(new W(-6,1,-8),new W(-1,0,0),4)
  for (const box of replacements) { box.min.x = 55; box.max.x = 59 }
  reference.build(); adapted.build()
  compareRay(new W(52,1,-8),new W(1,0,0),4)
})
