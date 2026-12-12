import { CH3, CH3_ROUTES } from './campaign-ch3-layout.mjs'

// A small CH3 route graph, not a second navmesh. Every edge and attachment
// is solved by the unchanged native nav and checked against its original goal.
export function createChapter3ClearanceNavigation(g,{canEnter=()=>true,radius=.32}={}) {
  const T=g.THREE,nav=g.physics.nav,nodes=[],edges=[],byPosition=new Map()
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
  function node(point) {
    const key=`${point.x},${point.z}`
    if(!byPosition.has(key)){byPosition.set(key,nodes.length);nodes.push(new T.Vector3(point.x,point.y,point.z));edges.push(new Set())}
    return byPosition.get(key)
  }
  function link(a,b){if(a!==b){edges[a].add(b);edges[b].add(a)}}
  for(const route of [CH3_ROUTES.main,CH3_ROUTES.west]){
    let previous=null
    for(const point of route){const index=node(point);if(previous!==null)link(previous,index);previous=index}
  }
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++)
    if(distance(nodes[i],nodes[j])<=14 && nav.isWalkable(nodes[i].x,nodes[i].z) && nav.isWalkable(nodes[j].x,nodes[j].z) && nav.clearLine(nodes[i],nodes[j]))link(i,j)
  const paths=new Map(),chords=new Map(),stats={queries:0,nativeQueries:0,graphPlans:0,failures:0}
  const legProbe=new T.Vector3()
  const contains=point=>point.x>=CH3.bounds.minX+radius&&point.x<=CH3.bounds.maxX-radius&&
    point.z>=CH3.bounds.minZ+radius&&point.z<=CH3.bounds.maxZ-radius
  let grid,solver,clearLine,isWalkable
  const key=(from,to)=>`${from.x},${from.y},${from.z}>${to.x},${to.y},${to.z}`
  function remember(cache,id,value) {
    if(!grid)return value
    if(cache.size>=256)cache.delete(cache.keys().next().value)
    cache.set(id,value)
    return value
  }
  function refresh() {
    // The native nav replaces its blocked array on each rebuild, including
    // lazy rebuilds after opening or closing a door.
    const raster=nav._grid?.()
    if(grid!==raster?.blocked || solver!==nav.findPath || clearLine!==nav.clearLine || isWalkable!==nav.isWalkable){
      paths.clear();chords.clear()
      grid=raster?.blocked;solver=nav.findPath;clearLine=nav.clearLine;isWalkable=nav.isWalkable
    }
    return raster
  }
  function legValid(from,to) {
    if(!contains(from)||!contains(to)||!canEnter(from,to))return false
    const raster=refresh(),id=key(from,to)
    if(chords.has(id))return chords.get(id)
    return remember(chords,id,clearChord(from,to,raster))
  }
  function clearChord(from,to,raster) {
    // Both native checks depend only on raster cell indices. Keep the 10 cm
    // samples of the actual chord, but only check each occupied cell once.
    const count=Math.ceil(distance(from,to)/.1)
    let previous
    for(let i=0;i<=count;i++){
      const alpha=count?i/count:0,x=from.x+(to.x-from.x)*alpha,z=from.z+(to.z-from.z)*alpha
      if(raster){
        const index=Math.floor((x-raster.minX)/raster.cell)+raster.w*Math.floor((z-raster.minZ)/raster.cell)
        if(index===previous)continue
        previous=index
      }
      legProbe.set(x,from.y+(to.y-from.y)*alpha,z)
      if(!nav.isWalkable(x,z)||!nav.clearLine(legProbe,to))return false
    }
    return true
  }
  function valid(from,to,path) {
    if(!path?.length || distance(path.at(-1),to)>.05 || !nav.isWalkable(from.x,from.z) || !nav.isWalkable(to.x,to.z))return false
    for(const point of path){if(!nav.isWalkable(point.x,point.z)||!legValid(from,point))return false;from=point}
    return true
  }
  function raw(from,to) {
    if(!contains(from)||!contains(to)||!nav.isWalkable(from.x,from.z)||!nav.isWalkable(to.x,to.z))return null
    // Only cache the native query. Door permission and corner repair are
    // live decisions even if the raster has not been rebuilt.
    const id=key(from,to)
    if(paths.has(id))return paths.get(id)
    stats.nativeQueries++
    const path=nav.findPath(from,to)
    const result=path?.length && distance(path.at(-1),to)<=.05?Array.from(path,p=>p.clone()):null
    return remember(paths,id,result)
  }
  function local(from,to) {
    const native=raw(from,to)
    if(!native)return null
    const result=[];let previous=from
    for(const point of native){
      if(legValid(previous,point))result.push(point)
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
    return valid(from,to,result)?result:null
  }
  function candidates(point,other,reverse) {
    const items=[]
    for(const [i,p] of nodes.entries()){
      const d=distance(point,p)
      if(d<=24)items.push({i,d,estimate:d+distance(p,other),from:reverse?p:point,to:reverse?point:p})
    }
    return items.sort((a,b)=>a.d-b.d)
  }
  // A visible anchor among the nearest four cannot be crowded out by a
  // closer successful detour. Use these anchors for a cheap first route.
  function visible(items) {
    return items.slice(0,4).filter(c=>{
      if(!nav.clearLine(c.from,c.to))return false
      c.path=local(c.from,c.to)
      return c.path
    })
  }
  function attachments(items,best) {
    // For a later anchor to qualify we still need the original four-success
    // cutoff, including earlier candidates too expensive to win themselves.
    let last=items.length-1
    while(last>=0 && items[last].estimate>best)last--
    const result=[]
    for(let i=0;i<=last;i++){
      const c=items[i]
      if(last<4 && c.estimate>best)continue
      if(c.path===undefined)c.path=local(c.from,c.to)
      if(c.path)result.push(c)
      if(result.length===4)break
    }
    return result
  }
  function length(start,path) {
    let n=0
    for(const p of path){n+=distance(start,p);start=p}
    return n
  }
  function search(from,to,starts,ends,best=Infinity) {
    if(!starts.length||!ends.length)return null
    const cost=new Map(),previous=new Map(),open=new Set()
    for(const start of starts){cost.set(start.i,length(from,start.path));open.add(start.i)}
    // All native endpoints here are walkable and exact. Straight-line
    // distances are lower bounds. Keep ties in original insertion order.
    const exits=new Map(ends.map(e=>[e.i,length(nodes[e.i],e.path)]))
    for(const [i,exit] of exits)if(cost.has(i))best=Math.min(best,cost.get(i)+exit+1e-8)
    const finished=new Set()
    while(open.size){
      let a=null
      for(const i of open)if(a===null||cost.get(i)<cost.get(a))a=i
      open.delete(a);finished.add(a)
      if(exits.has(a))best=Math.min(best,cost.get(a)+exits.get(a)+1e-8)
      for(const b of edges[a]){
        if(finished.has(b))continue
        const lower=cost.get(a)+distance(nodes[a],nodes[b])
        if(lower>(cost.get(b)??Infinity)+1e-8 || lower+distance(nodes[b],to)>best)continue
        const path=local(nodes[a],nodes[b]);if(!path)continue
        const next=cost.get(a)+length(nodes[a],path)
        if(next<(cost.get(b)??Infinity)){cost.set(b,next);previous.set(b,{a,path});open.add(b)}
      }
    }
    const end=ends.filter(e=>cost.has(e.i)).sort((a,b)=>cost.get(a.i)+exits.get(a.i)-cost.get(b.i)-exits.get(b.i))[0]
    if(!end)return null
    const legs=[],indices=[end.i];let i=end.i
    while(previous.has(i)){const leg=previous.get(i);legs.unshift(leg.path);i=leg.a;indices.unshift(i)}
    const start=starts.find(s=>s.i===i),path=[...start.path,...legs.flat(),...end.path]
    return {path,kind:'native-corridor-graph',intermediate:indices.map(i=>nodes[i].toArray())}
  }
  function findPath(from,to) {
    stats.queries++
    if(!contains(from)||!contains(to)||!canEnter(to,to)){stats.failures++;return null}
    refresh()
    if(distance(from,to)<=24){
      const direct=local(from,to)
      if(direct)return {path:direct.map(p=>p.clone()),kind:'native-local',intermediate:[]}
    }
    stats.graphPlans++
    const sources=candidates(from,to,false),targets=candidates(to,from,true)
    const starts=visible(sources),ends=visible(targets)
    let route=search(from,to,starts,ends)
    const best=route?length(from,route.path)+1e-8:Infinity
    const allStarts=attachments(sources,best),allEnds=attachments(targets,best)
    if(allStarts.some(c=>!starts.includes(c)) || allEnds.some(c=>!ends.includes(c))){
      route=search(from,to,allStarts,allEnds,best)
    }
    if(!route||!valid(from,to,route.path)){stats.failures++;return null}
    route.path=route.path.map(p=>p.clone())
    return route
  }
  return {findPath,contains,legValid,snapshot:()=>({...stats,nodes:nodes.length,policy:'native 9000; exact endpoints; live edge/leg validation'}),dispose(){paths.clear();chords.clear();grid=solver=clearLine=isWalkable=null}}
}
