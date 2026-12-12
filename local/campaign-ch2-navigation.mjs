import { CH2_TRAVERSAL_ROUTES } from './campaign-ch2-layout.mjs'

export const CH2_NATIVE_PATH_BUDGET=8

// A small CH2 corridor graph, not a second navmesh. Every edge and attachment
// is solved by the unchanged native nav and checked against its original goal.
export function createChapter2Navigation(g,{safeRooms=null,allowsSegment=null}={}) {
  const T=g.THREE,nav=g.physics.nav,nodes=[],edges=[],byPosition=new Map()
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
  function node(point) {
    const key=`${point.x},${point.z}`
    if(!byPosition.has(key)){byPosition.set(key,nodes.length);nodes.push(new T.Vector3(point.x,point.y,point.z));edges.push(new Set())}
    return byPosition.get(key)
  }
  function link(a,b){if(a!==b){edges[a].add(b);edges[b].add(a)}}
  for(const route of Object.values(CH2_TRAVERSAL_ROUTES)){
    let previous=null
    for(const point of route){const index=node(point);if(previous!==null)link(previous,index);previous=index}
  }
  // Physical five/six connections, plus the immediate outdoor apron. These
  // are navigation anchors only; the final sensed/tracked target stays intact.
  for(const z of [-285.5,-190.5]){
    const chain=[-60,-56.5,-48,-40].map(x=>node({x,y:0,z}))
    for(let i=1;i<chain.length;i++)link(chain[i-1],chain[i])
  }
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++)
    if(distance(nodes[i],nodes[j])<=14 && nav.isWalkable(nodes[i].x,nodes[i].z) && nav.isWalkable(nodes[j].x,nodes[j].z) && nav.clearLine(nodes[i],nodes[j]))link(i,j)
  const cache=new Map(),traffic=new Map(),loads=new Uint16Array(nodes.length)
  const stats={queries:0,nativeQueries:0,graphPlans:0,failures:0,cacheHits:0,deferred:0}
  // Retain completed native subqueries across retries on this exact grid.
  // Budget exhaustion unwinds before any negative cache entry is written.
  const completed=new Map(),exhausted=Symbol('native navigation budget')
  let frameBudget=null,remaining=0,deferred=false,raster=null
  let grid=null,time=0,frameMs=0,frameQueries=0
  function release(id) {
    const old=traffic.get(id)
    if(!old)return
    for(const i of old.indices)loads[i]--
    traffic.delete(id)
  }
  function beginFrame(now,budget={native:CH2_NATIVE_PATH_BUDGET}){
    frameBudget=budget
    time=now;frameMs=frameQueries=0
    for(const [id,reservation] of traffic)if(time>=reservation.until)release(id)
  }
  function clearTraffic(){traffic.clear();loads.fill(0);completed.clear()}
  function recordMetrics(output){output.navQueries+=frameQueries;output.navMs+=frameMs}
  const legProbe=new T.Vector3()
  function legValid(from,to) {
    if(!nav.clearLine(from,to) || safeRooms&&!safeRooms.allowsEnemySegment(from,to) || allowsSegment&&!allowsSegment(from,to))return false
    // Native smoothing rasterizes a chord; it can miss a cell touched between
    // arbitrary spawn coordinates and cell centres. Check the actual chord too.
    const count=Math.ceil(distance(from,to)/.1)
    // Native clearLine rasterizes the two cell indices. Recheck only
    // when the moving start crosses a cell boundary, keeping 10 cm probes.
    const cell=(x,z)=>Math.floor((x-raster.minX)/raster.cell)+raster.w*Math.floor((z-raster.minZ)/raster.cell)
    let last=raster?cell(from.x,from.z):0
    for(let i=1;i<count;i++){
      const alpha=count?i/count:0,x=from.x+(to.x-from.x)*alpha,z=from.z+(to.z-from.z)*alpha
      if(!nav.isWalkable(x,z))return false
      if(raster){
        const index=cell(x,z)
        if(index===last)continue
        last=index
        legProbe.set(x,from.y+(to.y-from.y)*alpha,z)
        if(!nav.clearLine(legProbe,to))return false
      }
    }
    return true
  }
  function valid(from,to,path) {
    if(!path?.length || distance(path.at(-1),to)>.05 || !nav.isWalkable(from.x,from.z) || !nav.isWalkable(to.x,to.z))return false
    for(const point of path){if(!nav.isWalkable(point.x,point.z)||!legValid(from,point))return false;from=point}
    return true
  }
  function raw(from,to,skipDirect=false) {
    // A booth may obstruct the chord while a perfectly legal bypass exists.
    // Reject only illegal endpoints here. Validate each resolved leg below.
    if(!nav.isWalkable(from.x,from.z)||!nav.isWalkable(to.x,to.z) ||
       allowsSegment&&(!allowsSegment(from,from)||!allowsSegment(to,to)))return null
    // Skip A* for an exact unobstructed chord. Native grid and door checks
    // still apply before routing and before every physical step.
    if(!skipDirect && legValid(from,to))return [to.clone()]
    const key=from.x+','+from.y+','+from.z+'>'+to.x+','+to.y+','+to.z
    if(grid && completed.has(key))return completed.get(key)
    if(!remaining || frameBudget && !frameBudget.native)throw exhausted
    remaining--
    if(frameBudget)frameBudget.native--
    stats.nativeQueries++;frameQueries++
    const path=nav.findPath(from,to)
    const result=path?.length && distance(path.at(-1),to)<=.05?Array.from(path,p=>p.clone()):null
    if(grid){
      if(completed.size>=256)completed.delete(completed.keys().next().value)
      completed.set(key,result)
    }
    return result
  }
  function local(from,to) {
    if(nav.isWalkable(from.x,from.z) && nav.isWalkable(to.x,to.z) && legValid(from,to))return [to.clone()]
    const native=raw(from,to,true)
    if(!native)return null
    const result=[];let previous=from
    for(const point of native){
      if(nav.isWalkable(point.x,point.z) && legValid(previous,point))result.push(point)
      else {
        // Bounded corner repair: two real orthogonal local endpoints, each
        // queried through native nav. No custom grid search or snapped goals.
        let repair=null
        for(const elbow of [new T.Vector3(previous.x,point.y,point.z),new T.Vector3(point.x,point.y,previous.z)]){
          const first=raw(previous,elbow),second=raw(elbow,point)
          if(valid(previous,elbow,first)&&valid(elbow,point,second)){repair=[...first,...second];break}
        }
        if(!repair)return null
        result.push(...repair)
      }
      previous=point
    }
    return result
  }
  function edge(a,b) {
    const key=a*nodes.length+b
    // Native build() allocates a new blocked array for every collider rebuild.
    // Only reuse edges (including failed ones) for that exact grid generation.
    if(grid && cache.has(key)){stats.cacheHits++;return cache.get(key)}
    const path=local(nodes[a],nodes[b])
    if(grid)cache.set(key,path)
    return path
  }
  function attachments(point,reverse=false) {
    const candidates=nodes.map((p,i)=>({i,d:distance(point,p)})).filter(c=>c.d<=24).sort((a,b)=>a.d-b.d)
    const result=[]
    for(const {i} of candidates){const path=reverse?local(nodes[i],point):local(point,nodes[i]);if(path)result.push({i,path});if(result.length===4)break}
    return result
  }
  function findPath(from,to,id) {
    const start=performance.now()
    try{
      remaining=CH2_NATIVE_PATH_BUDGET;deferred=false
      const current=nav._grid?.()
      raster=current?.cell && current.w?current:null
      if(current?.blocked!==grid){cache.clear();completed.clear();grid=current?.blocked}
      if(id)release(id)
      return resolve(from,to,id)
    }catch(error){
      if(error!==exhausted)throw error
      deferred=true;stats.deferred++
      if(frameBudget)frameBudget.postponed=true
      return null
    }finally{frameMs+=performance.now()-start}
  }
  function resolve(from,to,id) {
    stats.queries++
    if(safeRooms?.contains(to)){stats.failures++;return null}
    if(distance(from,to)<=24){const direct=local(from,to);if(direct)return {path:direct,kind:'native-local',intermediate:[]}}
    stats.graphPlans++
    // Soft, temporary costs distribute simultaneous agents when comparable
    // lanes exist. A single legal corridor always remains traversable.
    const penalty=i=>Math.min(loads[i],4)*2.5
    const starts=attachments(from),ends=attachments(to,true),cost=new Map(),previous=new Map(),open=new Set()
    const length=(start,path)=>{let n=0;for(const p of path){n+=distance(start,p);start=p}return n}
    for(const start of starts){cost.set(start.i,length(from,start.path)+penalty(start.i));open.add(start.i)}
    if(!ends.length){stats.failures++;return null}
    const estimates=nodes.map(p=>distance(p,to))
    const exitCost=new Map(ends.map(end=>[end.i,length(nodes[end.i],end.path)]))
    let best=Infinity
    const finished=new Set()
    while(open.size){
      let a=null
      for(const i of open)if(a===null||cost.get(i)+estimates[i]<cost.get(a)+estimates[a])a=i
      if(cost.get(a)+estimates[a]>=best)break
      open.delete(a);finished.add(a)
      if(exitCost.has(a))best=Math.min(best,cost.get(a)+exitCost.get(a))
      for(const b of edges[a]){
        const lowerBound=cost.get(a)+distance(nodes[a],nodes[b])+penalty(b)
        if(finished.has(b) || lowerBound>=(cost.get(b)??Infinity) || lowerBound+estimates[b]>=best)continue
        const path=edge(a,b);if(!path)continue
        const next=cost.get(a)+length(nodes[a],path)+penalty(b)
        if(next<(cost.get(b)??Infinity)){cost.set(b,next);previous.set(b,{a,path});open.add(b)}
      }
    }
    const end=ends.filter(e=>cost.has(e.i)).sort((a,b)=>cost.get(a.i)+length(nodes[a.i],a.path)-cost.get(b.i)-length(nodes[b.i],b.path))[0]
    if(!end){stats.failures++;return null}
    const legs=[],indices=[end.i];let i=end.i
    while(previous.has(i)){const leg=previous.get(i);legs.unshift(leg.path);i=leg.a;indices.unshift(i)}
    const start=starts.find(s=>s.i===i),path=[...start.path,...legs.flat(),...end.path]
    if(!valid(from,to,path)){stats.failures++;return null}
    if(id){
      for(const i of indices)loads[i]++
      traffic.set(id,{indices,until:time+2})
    }
    return {path,kind:'native-corridor-graph',intermediate:indices.map(i=>nodes[i].toArray())}
  }
  return {findPath,get deferred(){return deferred},beginFrame,recordMetrics,release,clearTraffic,snapshot:()=>({...stats,reservations:traffic.size,nodes:nodes.length,policy:'native 9000; exact endpoints; live edge/leg validation'}),dispose(){cache.clear();clearTraffic();grid=null}}
}
