// Berth 7 ground only. The shared half-metre nav grid inflates every box
// before rounding it out to whole cells. Keep its cheap routes where valid,
// then use actual body clearance at walls, corners and between props.
const STEP=.42, EPS=1e-6, SCALE=8

function distance2(x,z,box){
  const dx=Math.max(box.min.x-x,0,x-box.max.x),dz=Math.max(box.min.z-z,0,z-box.max.z)
  return dx*dx+dz*dz
}

// The closest pair between the centre segment and a box is either an
// intersection, an endpoint/face pair, or a corner projected onto the segment.
function touches(a,b,box,r2){
  if(distance2(a.x,a.z,box)<r2||distance2(b.x,b.z,box)<r2)return true
  const dx=b.x-a.x,dz=b.z-a.z,len=dx*dx+dz*dz
  if(!len)return false
  const x0=box.min.x-a.x,x1=box.max.x-a.x,z0=box.min.z-a.z,z1=box.max.z-a.z
  if(dx===0 ? x0<=0&&x1>=0 : dz===0 ? z0<=0&&z1>=0 :
    Math.max(Math.min(x0/dx,x1/dx),Math.min(z0/dz,z1/dz),0)<=Math.min(Math.max(x0/dx,x1/dx),Math.max(z0/dz,z1/dz),1))return true
  for(const x of [x0,x1])for(const z of [z0,z1]){
    const along=x*dx+z*dz,cross=x*dz-z*dx
    if(along>0&&along<len&&cross*cross<r2*len)return true
  }
  return false
}

export function berthGround(g,bounds,radius,height){
  const {nav,boxes}=g.physics,T=g.THREE,r2=(radius-EPS)**2
  const {minX,maxX,minZ,maxZ}=bounds
  const inside=(x,z)=>x>=minX+radius-EPS&&x<=maxX-radius+EPS&&z>=minZ+radius-EPS&&z<=maxZ-radius+EPS
  const solid=b=>!b.bulletOnly&&b.max.y>STEP&&b.min.y<height
  let version,obstacles=[],doors=[],mask=null
  const members=new Set()
  function sync(){
    // Native builds replace the grid (including on reset). The rising
    // shutters also cross each body's height between native rebuilds.
    const next=nav._grid().blocked
    if(next===version&&doors.every(d=>solid(d.box)===d.closed))return
    version=next;mask=null;obstacles=[];doors=[];members.clear()
    for(const b of boxes){
      if(b.max.x<minX||b.min.x>maxX||b.max.z<minZ||b.min.z>maxZ)continue
      if(b.tag?.startsWith('campaign-ch5-warehouse-'))doors.push({box:b,closed:solid(b)})
      if(solid(b)){obstacles.push(b);members.add(b)}
    }
  }
  function nearby(x,z,reach){
    // The two finest shared grids cover short steps and local waypoints.
    // They also contain scenery outside this body's height and berth.
    const local=reach<=8&&g.physics.spatial?.near(x,z,reach)
    return local&&local.length<obstacles.length?local:obstacles
  }
  function free(x,z){
    if(!inside(x,z))return false
    for(const b of nearby(x,z,radius)){
      if(x>b.min.x-radius&&x<b.max.x+radius&&z>b.min.z-radius&&z<b.max.z+radius&&
        members.has(b)&&distance2(x,z,b)<r2)return false
    }
    return true
  }
  function clear(a,b){
    if(!inside(a.x,a.z)||!inside(b.x,b.z))return false
    const left=Math.min(a.x,b.x)-radius,right=Math.max(a.x,b.x)+radius
    const near=Math.min(a.z,b.z)-radius,far=Math.max(a.z,b.z)+radius
    // Query the whole swept body, including the radius at both ends.
    const reach=Math.max(right-left,far-near)*.5+1e-7
    for(const box of nearby((left+right)*.5,(near+far)*.5,reach)){
      if(box.max.x<left||box.min.x>right||box.min.z>far||box.max.z<near)continue
      if(members.has(box)&&touches(a,b,box,r2))return false
    }
    return true
  }
  const width=Math.floor((maxX-minX)*SCALE)+1,depth=Math.floor((maxZ-minZ)*SCALE)+1
  const wx=i=>minX+(i%width)/SCALE,wz=i=>minZ+Math.floor(i/width)/SCALE
  const point=i=>new T.Vector3(wx(i),0,wz(i))
  let queue,parent
  function raster(){
    if(mask)return
    mask=new Uint8Array(width*depth)
    queue??=new Int32Array(mask.length);parent??=new Int32Array(mask.length)
    // The inset rectangle is constant across a row. Fill its borders once
    // instead of testing every cell on every shutter transition.
    const inset=Math.ceil((radius-EPS)*SCALE)
    const lastX=Math.floor((maxX-minX-radius+EPS)*SCALE)
    const lastZ=Math.floor((maxZ-minZ-radius+EPS)*SCALE)
    mask.fill(1,0,inset*width)
    for(let z=inset;z<=lastZ;z++){
      mask.fill(1,z*width,z*width+inset)
      mask.fill(1,z*width+lastX+1,(z+1)*width)
    }
    mask.fill(1,(lastZ+1)*width)
    for(const b of obstacles){
      const x0=Math.max(0,Math.floor((b.min.x-radius-minX)*SCALE)),x1=Math.min(width-1,Math.ceil((b.max.x+radius-minX)*SCALE))
      const z0=Math.max(0,Math.floor((b.min.z-radius-minZ)*SCALE)),z1=Math.min(depth-1,Math.ceil((b.max.z+radius-minZ)*SCALE))
      for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
        if(distance2(minX+x/SCALE,minZ+z/SCALE,b)<r2)mask[z*width+x]=1
      }
    }
  }
  // Attach the exact start and finish by swept connectors, never across
  // a wall. A wider hound can approach a player's tight corner from outside.
  function anchor(p){
    const x=Math.round((p.x-minX)*SCALE),z=Math.round((p.z-minZ)*SCALE)
    let best=-1,limit=.38**2
    const n=3
    for(let j=Math.max(0,z-n);j<=Math.min(depth-1,z+n);j++)for(let k=Math.max(0,x-n);k<=Math.min(width-1,x+n);k++){
      const i=j*width+k
      if(mask[i])continue
      const d=(wx(i)-p.x)**2+(wz(i)-p.z)**2
      if(d>=limit)continue
      if(!clear(point(i),p))continue
      best=i;limit=d
    }
    return best
  }
  function detour(from,to,approach){
    raster()
    const start=anchor(from)
    let end=approach?-1:anchor(to)
    if(start<0||(!approach&&end<0))return null
    // Copy 0 (unvisited) / 1 (blocked) and record predecessors in place.
    // Both body radii leave a solid outer ring, so no predecessor is 0 or 1.
    parent.set(mask);parent[start]=start;queue[0]=start
    let head=0,count=1
    function reachable(target){
      // Resume the same flood for successive approach candidates. Preserve
      // the original tie order and stop once this anchor is reachable.
      while(head<count&&parent[target]===0){
        const i=queue[head++]
        let k=i+1
        if(parent[k]===0){parent[k]=i;queue[count++]=k}
        k=i-1
        if(parent[k]===0){parent[k]=i;queue[count++]=k}
        k=i+width
        if(parent[k]===0){parent[k]=i;queue[count++]=k}
        k=i-width
        if(parent[k]===0){parent[k]=i;queue[count++]=k}
      }
      return parent[target]>1
    }
    if(approach){
      // Pick a reachable edge of the gap, not simply the closest cell on
      // either side of a wall. Follow the smaller body's path back from
      // the destination if the gap turns or is deeper than a single step.
      const lead=approach.findPath(from,to)
      if(!lead)return null
      let next=to
      for(let j=lead.length-2;j>=-1&&end<0;j--){
        const a=lead[j]??from,steps=Math.ceil(Math.hypot(next.x-a.x,next.z-a.z)*SCALE)
        for(let i=0;i<=steps;i++){
          const q=next.clone().lerp(a,steps?i/steps:1)
          if(!free(q.x,q.z))continue
          const cell=anchor(q)
          if(cell>=0&&reachable(cell)){end=cell;break}
        }
        next=a
      }
    }
    if(end<0||!reachable(end))return null
    const chain=approach?[]:[to.clone()]
    for(let i=end;;i=parent[i]){chain.push(point(i));if(i===start)break}
    const path=[]
    let prev=from
    for(let i=chain.length-1;i>=0;){
      if(!clear(prev,chain[i]))return null
      // Exponential probes avoid long scans on a large, winding detour.
      let lo=i,hi=-1
      for(let step=1;lo>0;step*=2){
        const trial=Math.max(0,i-step)
        if(!clear(prev,chain[trial])){hi=trial;break}
        lo=trial
      }
      while(lo-hi>1){
        const mid=(lo+hi)>>1
        if(clear(prev,chain[mid]))lo=mid
        else hi=mid
      }
      prev=chain[lo];path.push(prev);i=lo-1
    }
    return path
  }
  function findPath(from,to,smaller){
    sync()
    if(!free(from.x,from.z))return null
    if(!free(to.x,to.z)){
      if(!smaller?.isWalkable(to.x,to.z))return null
      // Most wall contacts only require a small offset towards the hound.
      const n=Math.ceil(Math.hypot(from.x-to.x,from.z-to.z)*SCALE)
      for(let step=1;step<=Math.min(n,SCALE);step++){
        const q=to.clone().lerp(from,step/n)
        if(free(q.x,q.z)&&smaller.clearLine(q,to)&&clear(from,q))return [q]
      }
      return detour(from,to,smaller)
    }
    if(clear(from,to))return [to.clone()]
    if(nav.isWalkable(from.x,from.z)&&nav.isWalkable(to.x,to.z)){
      const path=nav.findPath(from,to)
      if(path?.length&&Math.hypot(path.at(-1).x-to.x,path.at(-1).z-to.z)<.001&&
        path.every((p,i)=>clear(i?path[i-1]:from,p)))return Array.from(path,p=>p.clone())
    }
    return detour(from,to)
  }
  return {isWalkable(x,z){sync();return free(x,z)},clearLine(a,b){sync();return clear(a,b)},findPath}
}
