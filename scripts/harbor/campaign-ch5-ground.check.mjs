import { test } from 'node:test'
import assert from 'node:assert/strict'
import { berthGround } from './campaign-ch5-ground.mjs'
import { collisionIndex } from './performance-spatial.mjs'

class Vector3 {
  constructor(x,y,z){Object.assign(this,{x,y,z})}
  clone(){return new Vector3(this.x,this.y,this.z)}
  lerp(p,t){this.x+=(p.x-this.x)*t;this.z+=(p.z-this.z)*t;return this}
}
const v=(x,z)=>new Vector3(x,0,z)
const box=(x,z,right,far)=>({min:v(x,z),max:new Vector3(right,3,far)})
function fixture(...boxes){
  const bounds={minX:-6,minZ:-6,maxX:6,maxZ:6}
  // Force the fine-grid fallback while keeping a replaceable native grid.
  const grid={blocked:{}},nav={_grid:()=>grid,isWalkable:()=>false}
  const g={THREE:{Vector3},physics:{boxes,nav}}
  const ground=berthGround(g,bounds,.32,1.8),hound=berthGround(g,bounds,.65,1.4)
  return {ground,hound,physics:g.physics,reset(b){boxes.splice(0,boxes.length,b);grid.blocked={}}}
}

test('CH5 hound stops on the reachable side of a narrow gap even when the far side has free cells',()=>{
  const {ground,hound}=fixture(box(-.25,-6,.25,-.5),box(-.25,.5,.25,6))
  const from=v(-4,0),goal=v(5.5,0)
  assert.deepEqual(ground.findPath(from,goal),[goal])
  assert.equal(hound.isWalkable(goal.x,goal.z),false)
  assert.equal(hound.isWalkable(5,0),true)
  assert.equal(hound.findPath(from,v(5,0)),null)
  assert.deepEqual(hound.findPath(from,goal,ground),[v(-.75,0)])
})

test('CH5 equal detours retain the positive-axis tie break across successive searches',()=>{
  const {ground}=fixture(box(-1,-1,1,1))
  for(const [from,to,axis] of [[v(-4,0),v(4,0),'z'],[v(0,-4),v(0,4),'x']]){
    const path=ground.findPath(from,to)
    assert.ok(path.some(p=>p[axis]>1))
    assert.deepEqual(path.at(-1),to)
    for(const [i,p] of path.entries())assert.ok(ground.clearLine(i?path[i-1]:from,p))
  }
})

test('CH5 shutters change clearance at each body height and a rebuilt grid replaces the barrier',()=>{
  const door={...box(-.25,-6,.25,6),tag:'campaign-ch5-warehouse-east'}
  const {ground,hound,reset}=fixture(door),from=v(-4,0),to=v(4,0)
  for(const lift of [0,1.4,1.8,1.5,0]){
    door.min.y=lift
    assert.deepEqual(ground.findPath(from,to),lift>=1.8?[to]:null)
    assert.deepEqual(hound.findPath(from,to),lift>=1.4?[to]:null)
  }
  reset(box(-1,-1,1,1))
  for(const nav of [ground,hound])assert.ok(nav.findPath(from,to).length>1)
})

test('CH5 indexed short moves include the swept radius and retain per-body shutter clearance',()=>{
  const door={...box(3.04,-.1,3.2,.1),tag:'campaign-ch5-warehouse-east'}
  const glass={...box(1,-.1,1.4,.1),bulletOnly:true}
  const distant=Array.from({length:8},(_,i)=>box(-5,i-4,-4.5,i-3.5))
  const {physics,ground,hound}=fixture(door,glass,...distant)
  const index=collisionIndex(physics.boxes)
  // The segment midpoint is below x=2. Only the body's radius brings
  // the door beyond the first bucket's x=3 halo into this sweep.
  const a=v(1.1,0),b=v(2.85,0)
  const probe=nav=>[nav.isWalkable(a.x,a.z),nav.clearLine(a,v(1.3,0)),nav.clearLine(a,b),nav.isWalkable(b.x,b.z)]
  for(const lift of [0,1.5,2,0]){
    door.min.y=lift
    for(const [nav,height] of [[ground,1.8],[hound,1.4]]){
      physics.spatial=undefined
      const expected=probe(nav)
      assert.deepEqual(expected,[true,true,lift>=height,lift>=height])
      physics.spatial=index
      assert.deepEqual(probe(nav),expected)
    }
  }
  const {queries,candidates,allBoxes}=index.snapshot()
  assert.ok(queries>0&&candidates<allBoxes)
})
