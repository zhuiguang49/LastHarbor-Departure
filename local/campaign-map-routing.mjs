import { M1_WORLD } from './campaign-layout.mjs'

// North is -Z, matching the native compass. Pan and zoom use CSS pixels;
// backing-store DPI never changes the world coordinates.
export function mapView(center,scale,width,height) {
  const x=width/2-center.x*scale,y=height/2-center.z*scale
  return {
    screen:p=>({x:x+p.x*scale,y:y+p.z*scale}),
    world:p=>({x:(p.x-x)/scale,z:(p.y-y)/scale}),
  }
}

export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
export const isBarrier=box=>!box.bulletOnly&&box.max.y>.42&&box.min.y<1.8
export const isDoor=box=>/^(ch2\.safe\.[abc]\.(south|north|east|west)(?::[ab])?|ch3-repair-door|campaign-ch1-maintenance-gate|campaign-ch4-asset:security-gate|campaign-ch5-warehouse-(south|east)|harbor-moving-gate)$/.test(box.tag)

// Rasterize the authored polygons into chapter numbers once. In particular,
// the missing corner of the L-shaped control corridor must not be traversable.
function sectorMask(grid) {
  const {minX,minZ,w,h,cell}=grid,mask=new Uint8Array(w*h)
  for(const {footprint,chapterId,bounds:b} of M1_WORLD.sectors) {
    const chapter=Number(chapterId.at(-1))
    for(let row=Math.max(0,Math.floor((b.minZ-minZ)/cell));row<h;row++){
      const z=minZ+(row+.5)*cell
      if(z>b.maxZ)break
      const cuts=[]
      for(let i=0;i<footprint.length;i++){
        const [x1,z1]=footprint[i],[x2,z2]=footprint[(i+1)%footprint.length]
        if((z1>z)!==(z2>z))cuts.push(x1+(x2-x1)*(z-z1)/(z2-z1))
      }
      cuts.sort((a,b)=>a-b)
      for(let i=0;i<cuts.length;i+=2){
        const col=x=>clamp(Math.ceil((x-minX)/cell-.5),0,w)
        mask.fill(chapter,row*w+col(cuts[i]),row*w+col(cuts[i+1]))
      }
    }
  }
  return mask
}

// The native A* has a 9,000-node limit and may return a snapped endpoint.
// Cache a reverse breadth-first field over its actual occupancy instead.
// This shares the engine's .5 m cells without ever mutating enemy navigation.
// Use cardinal edges first, and only allow diagonals with both sides open.
export function createMapRouter(g) {
  const {nav,boxes}=g.physics,grid=nav._grid(),{w,h,minX,minZ,cell}=grid,n=w*h
  const at=i=>({x:minX+(i%w+.5)*cell,z:minZ+(Math.floor(i/w)+.5)*cell})
  const col=x=>Math.floor((x-minX)/cell),row=z=>Math.floor((z-minZ)/cell)
  const index=p=>row(p.z)*w+col(p.x)
  const sector=sectorMask(grid),blocked=new Uint8Array(n),parent=new Int32Array(n),queue=new Int32Array(n)
  // The physical perimeter is authoritative, but a gap in a future art pass
  // must never be mistaken for a campaign transition.
  const seams=M1_WORLD.links.map(link=>link.bounds)
  function linked(a,b){
    const low=Math.min(sector[a],sector[b])
    if(Math.abs(sector[a]-sector[b])!==1)return false
    const mouth=seams[low-1],p=at(a),q=at(b)
    return Math.min(p.x,q.x)<=mouth.minX&&Math.max(p.x,q.x)>=mouth.maxX&&
      Math.min(p.z,q.z)>=mouth.minZ+.32&&Math.max(p.z,q.z)<=mouth.maxZ-.32
  }
  const offsets=[1,-1,w,-w,w+1,w-1,1-w,-w-1],sides=[1,-1,1,-1]
  let tail=0,head=0,lastKey='',lastGrid=null,lastStart=-1,route=null
  let doors=boxes.filter(isDoor),count=boxes.length,attachment=null
  const stats={fields:0,expanded:0,queries:0,ms:0}
  function clearView(from,target) {
    if(!g.physics.lineOfSight)return true
    const V=g.THREE.Vector3
    return g.physics.lineOfSight(new V(from.x,1.55,from.z),new V(target.x,target.y||1,target.z))
  }
  function nearby(p,r,visit) {
    const x0=Math.max(0,col(p.x-r)),x1=Math.min(w-1,col(p.x+r))
    const z0=Math.max(0,row(p.z-r)),z1=Math.min(h-1,row(p.z+r))
    for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
      const i=z*w+x
      if(blocked[i])continue
      const point=at(i),d=distance(point,p)
      if(d<=r)visit(i,point,d)
    }
  }
  function rebuild(base,objective,maxSector) {
    stats.fields++;head=tail=0;lastStart=-1;route=null;attachment=null;parent.fill(-1)
    for(let i=0;i<n;i++)blocked[i]=base[i]||!sector[i]||sector[i]>maxSector
    // Native navigation omits noNav props and uses shorter clearance than
    // a standing player. Include those solids, including partially open doors.
    for(const box of boxes)if(isBarrier(box)&&(box.noNav||box.min.y>1.5||box.max.y<.47||isDoor(box))){
      const a=Math.max(0,col(box.min.x-.32)),b=Math.min(w-1,col(box.max.x+.32))
      if(a>b)continue
      const end=Math.min(h-1,row(box.max.z+.32))
      for(let z=Math.max(0,row(box.min.z-.32));z<=end;z++)blocked.fill(1,z*w+a,z*w+b+1)
    }
    const {type,approach,target,range}=objective
    // A nearby walkable cell behind a wall cannot be an interaction goal.
    const seeds=[]
    nearby(approach,range,(i,p,d)=>{
      if(type!=='exit'&&(distance(p,target)>1.8||!clearView(p,target)))return
      seeds.push({i,d})
    })
    for(const {i} of seeds.sort((a,b)=>a.d-b.d)){queue[tail++]=i;parent[i]=i}
  }
  // Player positions near walls can be valid but inside a cell inflated
  // for a larger NPC. Require a short, swept player-clear connector to a
  // reachable centre. Never snap through a closed door to join the route.
  function connect(a,b) {
    const dx=b.x-a.x,dz=b.z-a.z
    for(const box of boxes){
      if(!isBarrier(box))continue
      const minx=box.min.x-.319,maxx=box.max.x+.319,minz=box.min.z-.319,maxz=box.max.z+.319
      if(Math.max(a.x,b.x)<minx||Math.min(a.x,b.x)>maxx||Math.max(a.z,b.z)<minz||Math.min(a.z,b.z)>maxz)continue
      let lo=0,hi=1
      if(dx){const x1=(minx-a.x)/dx,x2=(maxx-a.x)/dx;lo=Math.max(lo,Math.min(x1,x2));hi=Math.min(hi,Math.max(x1,x2))}
      if(dz){const z1=(minz-a.z)/dz,z2=(maxz-a.z)/dz;lo=Math.max(lo,Math.min(z1,z2));hi=Math.min(hi,Math.max(z1,z2))}
      if(lo<=hi)return false
    }
    return true
  }
  function startCell(p) {
    if(attachment?.x===p.x&&attachment.z===p.z)return attachment.start
    const start=index(p)
    if(blocked[start]===0)return start
    const choices=[]
    nearby(p,1.55,(i,q,d)=>choices.push({i,q,d}))
    const nearest=choices.sort((a,b)=>a.d-b.d).find(({q})=>connect(p,q))
    attachment={x:p.x,z:p.z,start:nearest?.i??-1}
    return attachment.start
  }
  function trace(start) {
    const path=[at(start)]
    let i=start,last=0
    while(parent[i]!==i){
      const delta=parent[i]-i
      if(last&&delta!==last)path.push(at(i))
      last=delta;i=parent[i]
    }
    if(i!==start)path.push(at(i))
    return path
  }
  function query(p,objective,maxSector,budget=8192) {
    if(!objective?.target)return {status:'status',points:[]}
    if(Math.abs(p.y)>.46)return {status:'elevated',points:[]}
    const native=nav._grid()
    if(count!==boxes.length){doors=boxes.filter(isDoor);count=boxes.length;lastGrid=null}
    // The engine replaces blocked on build(). Door height can cross 1.80 m
    // between native builds, so listen to the live standing clearance as well.
    const key=[objective.id,objective.approach.x,objective.approach.z,maxSector,...doors.map(isBarrier)].join('/')
    if(lastKey!==key||native.blocked!==lastGrid){
      lastKey=key;lastGrid=native.blocked
      rebuild(lastGrid,objective,maxSector)
    }
    const start=startCell(p)
    if(start<0)return {status:'unavailable',points:[]}
    const limit=Math.min(n,head+budget),before=head
    while(head<tail&&head<limit&&parent[start]===-1){
      const i=queue[head++]
      for(let j=0;j<8;j++){
        const d=offsets[j],next=i+d
        if(blocked[next]!==0||parent[next]!==-1)continue
        if(sector[next]!==sector[i]&&!linked(i,next))continue
        if(j>=4&&(blocked[i+sides[j-4]]||blocked[i+d-sides[j-4]]))continue
        queue[tail++]=next;parent[next]=i
      }
    }
    stats.expanded+=head-before
    if(parent[start]===-1)return {status:head===tail?'unavailable':'searching',points:[]}
    if(start!==lastStart){lastStart=start;route=trace(start)}
    return {status:'route',points:[{x:p.x,z:p.z},...route]}
  }
  return {
    path(...args){
      const now=performance.now(),result=query(...args)
      stats.queries++;stats.ms+=performance.now()-now
      return result
    },
    stats:()=>({...stats}),
  }
}
