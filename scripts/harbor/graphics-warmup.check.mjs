import { test } from 'node:test'
import assert from 'node:assert/strict'
import { textureWarmup, chunkWarmup } from './graphics-warmup.mjs'

const THREE = { RGBAFormat:1023, UnsignedByteType:1009 }
const texture = (size=64) => ({ isTexture:true, isCanvasTexture:true, version:1, source:{},
  format:THREE.RGBAFormat, type:THREE.UnsignedByteType, image:{width:size,height:size}, generateMipmaps:true })

function fixture() {
  const queue = new Map(), properties = new WeakSet(), uploads = []
  let id = 0
  const view = {
    requestIdleCallback(run) { queue.set(++id,run); return id },
    cancelIdleCallback(key) { queue.delete(key) },
    document:{documentElement:{classList:{contains:()=>!!view.loading}}},
    now:0, performance:{now:()=>view.now},
  }
  const renderer = {
    domElement:{ownerDocument:{defaultView:view}}, properties,
    getContext:()=>({isContextLost:()=>!!view.lost}),
    initTexture(map) { uploads.push(map); properties.add(map); properties.add(map.source) },
  }
  const game = { state:'title', menus:{root:{getAttribute:()=>view.card}} }
  const scene = { children:[] }
  function add(map) {
    const node = { isMesh:true, material:{map}, parent:scene, children:[] }
    scene.children.push(node)
    return node
  }
  function tick(ms=10) {
    const [key,run] = queue.entries().next().value
    queue.delete(key)
    run({timeRemaining:()=>ms})
  }
  function drain() {
    for (let i=0; queue.size && i<100; i++) tick()
    assert.equal(queue.size,0)
  }
  return { view, queue, game, renderer, uploads, add, tick, drain, g:{game,scene,renderer,THREE} }
}

test('only already decoded, visible, uninitialized maps are uploaded once in idle slices',()=>{
  const f = fixture(), warm = textureWarmup(f.g)
  const first = texture(), second = texture(), resident = texture()
  f.add(texture()).visible = false
  f.add(texture()).material.visible = false
  f.renderer.properties.add(resident)
  f.renderer.properties.add(resident.source)
  f.add(resident)
  f.add({ ...resident })
  for (const patch of [{version:0},{source:{dataReady:false}},{image:null},{isRenderTargetTexture:true},
    {isCanvasTexture:false},{type:1015},{mipmaps:[{}]},{onUpdate(){}}]) f.add(Object.assign(texture(),patch))
  f.add(texture(2048))
  f.add(first).material = [{map:first,normalMap:second},{map:first}]
  warm.chapter()
  assert.equal(f.uploads.length,0)
  f.tick(0)
  assert.equal(f.uploads.length,0)
  f.tick()
  assert.equal(f.uploads.length,1)
  assert.equal(f.uploads[0],first)
  f.drain()
  assert.equal(f.uploads.length,2)
  assert.equal(f.uploads[1],second)
})

test('chapter checkpoints may precede the briefing, but an immediate skip cancels the work',()=>{
  const f = fixture(), warm = textureWarmup(f.g)
  f.add(texture())
  f.add(texture())
  f.game.state = 'playing'
  warm.chapter()
  f.game.state = 'paused'
  f.view.card = 'chapter2'
  f.tick()
  assert.equal(f.uploads.length,1)
  f.game.state = 'playing'
  f.drain()
  assert.equal(f.uploads.length,1)
  f.game.state = 'intro'
  warm.chapter()
  f.drain()
  assert.equal(f.uploads.length,2)
})

test('title prefers nearby maps and a hidden or removed branch is never prepared',()=>{
  const f = fixture(), near = texture()
  f.g.level = { playerStart:{pos:{x:320}} }
  f.g.THREE = {...THREE, Sphere:class {
    copy(bounds) { this.x=bounds.x; return this }
    applyMatrix4(matrix) { this.x+=matrix.offset; return this }
    distanceToPoint(point) { return Math.abs(this.x-point.x) }
  }}
  Object.assign(f.add(texture()),{boundingSphere:{x:0},matrixWorld:{offset:0}})
  const pair = f.add(near)
  Object.assign(pair,{geometry:{boundingSphere:{x:20}},matrixWorld:{offset:300}})
  pair.material.normalMap = texture()
  f.add(texture()).parent = null
  textureWarmup(f.g).chapter()
  f.tick()
  pair.visible = false
  f.drain()
  assert.equal(f.uploads.length,1)
  assert.equal(f.uploads[0],near)
})

test('skip loading, hidden pages, ordinary pause, expired windows and context loss',()=>{
  for (const change of [f=>f.view.loading=true, f=>f.view.document.hidden=true, f=>f.game.state='paused',
    f=>f.view.lost=true, f=>f.view.now=2001]) {
    const f = fixture()
    f.add(texture())
    textureWarmup(f.g).chapter()
    change(f)
    f.drain()
    assert.equal(f.uploads.length,0)
  }
})

test('upload and scan budgets bound a chapter and the lifetime of its renderer',()=>{
  const f = fixture(), warm = textureWarmup(f.g)
  for (let i=0;i<300;i++) f.add(null)
  for (let i=0;i<20;i++) f.add(texture(512))
  warm.chapter()
  f.tick()
  assert.equal(f.uploads.length,0)
  f.drain()
  assert.equal(f.uploads.length,4)
  for (let i=0;i<5;i++) { warm.chapter(); f.drain() }
  assert.equal(f.uploads.length,16)
  const small = fixture()
  for (let i=0;i<30;i++) small.add(texture())
  textureWarmup(small.g).chapter()
  small.drain()
  assert.equal(small.uploads.length,16)
})

test('cancellation, missing features and upload failure leave gameplay alone',()=>{
  const f = fixture(), warm = textureWarmup(f.g)
  f.add(texture())
  warm.chapter()
  warm.chapter()
  assert.equal(f.queue.size,1)
  warm.dispose()
  warm.chapter()
  assert.equal(f.queue.size,0)
  f.renderer.initTexture = () => { throw Error('unavailable') }
  textureWarmup(f.g).chapter()
  f.tick()
  assert.equal(f.queue.size,0)
  textureWarmup({...f.g,THREE:null}).chapter()
  delete f.view.requestIdleCallback
  textureWarmup(f.g).chapter()
  assert.equal(f.queue.size,0)
})

test('title and chapter cards prepare shared rig maps once, one upload per idle slot',()=>{
  const f=fixture()
  f.view.ImageBitmap=class { width=2048; height=2048 }
  const bitmap=()=>({...texture(),isCanvasTexture:false,image:new f.view.ImageBitmap()})
  const rig=()=>({isSkinnedMesh:true,material:{map:bitmap(),normalMap:bitmap(),roughnessMap:bitmap()}})
  const infected=rig(),personnel=rig()
  const warm=textureWarmup(f.g,{infected,personnel})
  warm.chapter()
  f.tick(0)
  assert.equal(f.uploads.length,0)
  f.tick()
  assert.deepEqual(f.uploads,[infected.material.map])
  f.game.state='playing'
  f.drain()
  assert.equal(f.uploads.length,1)
  f.game.state='intro'
  warm.chapter()
  f.drain()
  assert.deepEqual(f.uploads,Object.values(infected.material))
  f.game.state='paused';f.view.card='chapter2'
  f.renderer.properties.add(personnel.material.normalMap.source)
  warm.chapter()
  f.drain()
  assert.deepEqual(f.uploads.slice(3),[personnel.material.map,personnel.material.roughnessMap])
  warm.chapter()
  f.drain()
  assert.equal(warm.uploaded(),5)
})

function streamFixture(){
  const f=fixture(),chunks=[],uploaded=[]
  f.g.player={pos:{x:0,z:0}}
  f.g.THREE={StaticDrawUsage:35044}
  f.game.state='playing'
  f.renderer.harborInitAttribute=(mesh,attr)=>{uploaded.push(attr);return true}
  const attribute=(size=1024)=>({isBufferAttribute:true,usage:35044,array:new Uint8Array(size)})
  function chunk(x,attributes){
    const mesh={children:[],visible:true,isMesh:true,geometry:{attributes,index:attribute()}}
    const root={children:[mesh],visible:false,parent:f.g.scene}
    chunks.push({root,bounds:{minX:x,maxX:x+1,minZ:0,maxZ:1}})
    return {mesh,root}
  }
  let stream
  return {...f,get stream(){return stream??=chunkWarmup(f.g,chunks)},chunk,uploaded,attribute}
}

test('walking toward the next chunk streams only static vertex attributes without revealing it',()=>{
  const f=streamFixture()
  const {g,chunk,attribute,uploaded,queue,tick}=f
  const a=attribute(131072),b=attribute(),c=attribute()
  chunk(121,{position:c})
  const {root}=chunk(98,{position:a,normal:b,uv:a,oversize:attribute(524289),dynamic:{...attribute(),usage:35048}})
  const {stream}=f
  stream.approach();stream.approach()
  assert.equal(queue.size,1)
  tick(0)
  assert.equal(uploaded.length,0)
  stream.approach();tick()
  assert.deepEqual(uploaded,[a])
  stream.approach();tick()
  assert.deepEqual(uploaded,[a,b])
  assert.equal(root.visible,false)
  assert.equal(queue.size,0)
  g.player.pos.x=25
  stream.approach();tick()
  assert.deepEqual(uploaded,[a,b,c])
  assert.deepEqual(stream.snapshot(),{uploads:3,bytes:133120})
})

test('do not touch buffers after a teleport, pause, context loss, removal or disposal',()=>{
  for(const change of [f=>f.g.player.pos.x=-500,f=>f.game.state='paused',
    f=>f.view.lost=true,f=>f.view.document.hidden=true,(_,root)=>root.parent=null,f=>f.stream.dispose()]){
    const f=streamFixture()
    const {root}=f.chunk(99,{position:f.attribute()})
    f.stream.approach()
    change(f,root)
    f.drain()
    assert.equal(f.uploaded.length,0)
  }
})
