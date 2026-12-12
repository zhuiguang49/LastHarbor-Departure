import { CH2_SAFE_ZONES, CH2_BOOTH, CH2_SECTIONS, CH2 } from './campaign-ch2-layout.mjs'

// A pair of rigid glazed panels slides behind the two side lights. Each
// side's occupied interval is the union of the fixed and moving panels.
export const CH2_SAFE_ROOM_DOOR = Object.freeze({floor:CH2_BOOTH.floor,top:CH2_BOOTH.top,
  width:CH2_BOOTH.width-2*CH2_BOOTH.post,depth:CH2_BOOTH.shutter,seconds:.8})
export function installChapter2SafeRooms(g,{equipment,onCheckpoint=()=>{},canInteract=()=>true}={}) {
  const T=g.THREE,d=CH2_SAFE_ROOM_DOOR,root=new T.Group(),handles=[],geometries=[]
  root.name='campaign-ch2-safe-rooms';g.scene.add(root)
  let disposed=false,lastEdgeFrame=null,inputFrame=null,edge=false,held=!!g.input.down?.('interact'),occupant=null,previous=null
  const steel=g.mats.get('steel_galv'),dark=g.mats.get('steel_dark'),glass=new T.MeshStandardMaterial({color:0x304d58,metalness:.38,roughness:.22}),
    enamel=new T.MeshStandardMaterial({color:0xc4d4cc,metalness:.15,roughness:.53}),
    green=new T.MeshStandardMaterial({color:0x127a61,emissive:0x052c20,roughness:.56})
  function mesh(size,material,position,parent=root) {
    const geometry=new T.BoxGeometry(...size),object=new T.Mesh(geometry,material)
    geometries.push(geometry);object.position.set(...position);object.castShadow=object.receiveShadow=true;parent.add(object);return object
  }
  function label(text,position,yaw,parent=root,width=1.8) {
    const material=g.mats.label(text,{color:'white',font:'sans',distress:.2}).material
    const geometry=new T.PlaneGeometry(width,.13),object=new T.Mesh(geometry,material)
    geometries.push(geometry);object.position.set(...position);object.rotation.y=yaw;parent.add(object)
  }
  const rooms=CH2_SAFE_ZONES.map(zone=>{
    const along=zone.yaw?'z':'x',cross=along==='z'?'x':'z',room={zone,along,cross,entered:false,consumed:false,forwardExited:false,doors:[]}
    const b=zone.bounds
    room.protectedVolume={min:new T.Vector3(b.minX,0,b.minZ),max:new T.Vector3(b.maxX,d.top,b.maxZ)}
    for(const entrance of zone.entrances){
      const center=new T.Vector3(...entrance.min).add(new T.Vector3(...entrance.max)).multiplyScalar(.5)
      const width=d.width/4, height=d.top-d.floor
      const frame=new T.Group()
      frame.name=entrance.id;frame.position.set(center.x,d.floor,center.z)
      if(along==='x')frame.rotation.y=Math.PI/2
      root.add(frame)
      const door={id:entrance.id,center,cross,frame,leaves:[],controls:[],progress:0,target:0,held:false}
      room.doors.push(door)
      for(const side of [-1,1]){
        const leaf=new T.Group()
        frame.add(leaf)
        // Dark smoked glazing, enamel rails, green waist stripe and recessed pulls.
        // One pane spans both faces, keeping the opening legible from inside.
        for(const fixed of [true,false]){
          const parent=fixed?frame:leaf,x=fixed?side*1.5*width:0,z=fixed?-.04:.04
          mesh([fixed?width:width+.0001,height,.06],enamel,[fixed?x:x-side*.00005,height/2,z],parent)
          mesh([width-.094,1.12,.069],glass,[x,1.50,z],parent)
          mesh([width,.105,.072],green,[x,.795,z],parent)
          mesh([width,.135,.074],dark,[x,.085,z],parent)
          if(!fixed)mesh([.038,.38,.08],dark,[-side*(width/2-.057),.986,z],parent)
        }
        const tag=entrance.id+(side<0?':a':':b')
        const box=g.physics.addBox(new T.Vector3(...entrance.min),new T.Vector3(...entrance.max),{surface:'metal',tag})
        handles.push(box)
        // Local X points along world -Z on the east-west booth.
        door.leaves.push({side:along==='x'?-side:side,localSide:side,leaf,box,tag})
      }
      mesh([d.width,.14,d.depth],green,[0,height-.07,0],frame)
      for(const side of [-1,1]){
        const p=center.clone();p[along]+=side*.105;p.y=2.43
        label('E · 岗亭门',p.toArray(),along==='z'?(side>0?0:Math.PI):(side>0?Math.PI/2:-Math.PI/2),root,.9)
        const control=center.clone();control[along]+=side*.115;control[cross]+=d.width/2-.07;control.y=1.02
        mesh(along==='z'?[.14,.18,.05]:[.05,.18,.14],dark,control.toArray())
        control[along]+=side*.015;door.controls.push(control)
      }
    }
    // Wall-mounted original-style ammo cartons, off the clear central aisle.
    const station=new T.Group();station.position.set(zone.x,0,zone.z);station.rotation.y=zone.yaw;root.add(station)
    const wall=-d.width/2
    mesh([.64,.045,.24],steel,[0,.94,wall+.12],station)
    mesh([.64,.36,.035],dark,[0,1.10,wall+.018],station)
    const pickup=new T.Group();station.add(pickup)
    for(const x of [-.16,.16]){
      mesh([.17,.105,.14],dark,[x,1.015,wall+.14],pickup)
      mesh([.175,.012,.145],steel,[x,1.074,wall+.14],pickup)
    }
    label('步枪 40/160 · P12 12/48',[0,1.32,wall+.05],0,station,1.65)
    station.updateMatrixWorld(true)
    const bounds=new T.Box3(new T.Vector3(-.32,.9175,wall),new T.Vector3(.32,1.28,wall+.24)).applyMatrix4(station.matrixWorld)
    handles.push(g.physics.addBox(bounds.min,bounds.max,{surface:'metal',tag:`${zone.id}.shelf`}))
    room.pickup=pickup;room.station=station.localToWorld(new T.Vector3(0,1.08,wall+.26))
    return room
  })
  function leafBounds(door,side,progress){
    const {center,cross}=door,along=cross==='x'?'z':'x'
    const min=center.clone(),max=center.clone()
    min.y=d.floor;max.y=d.top
    min[along]-=d.depth/2;max[along]+=d.depth/2
    min[cross]+=side<0?-d.width/2:progress*d.width/4
    max[cross]+=side<0?-progress*d.width/4:d.width/2
    return {min,max}
  }
  function savedDoorBounds(saved){
    const live=rooms.flatMap(room=>room.doors).find(d=>d.id===saved.id)
    return live.leaves.map(({tag,side})=>[tag,leafBounds(live,side,saved.progress)])
  }
  function syncDoor(door) {
    for(const {leaf,localSide,box,side} of door.leaves){
      leaf.position.x=localSide*d.width*(.5+door.progress)/4
      const bounds=leafBounds(door,side,door.progress)
      box.min.copy(bounds.min);box.max.copy(bounds.max)
      // The native grid dilates every box by .5 m then rounds outward to
      // half-metre cells. That seals this 1.31 m opening. The booth posts
      // already bound the coarse path. Physical capsule/LOS checks still
      // see both sliding panels even when omitted from this grid.
      box.noNav=door.progress>=.97
    }
    door.frame.updateMatrixWorld(true)
  }
  function sync() {for(const room of rooms){room.pickup.visible=!room.consumed;for(const door of room.doors)syncDoor(door)}g.physics.build()}
  function contains(point,{margin=0}={}) {
    if(!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z) ||
       point.y<-.025 || point.y>=d.top)return null
    for(const {zone} of rooms) {
      const b=zone.bounds
      if(point.x>=b.minX+margin&&point.x<=b.maxX-margin&&point.z>=b.minZ+margin&&point.z<=b.maxZ-margin)return zone.id
    }
    return null
  }
  // Enter when the centre clears the door's inner face. Stay protected
  // until the whole capsule clears the outer face, even if the player starts
  // to stand or steps down during the crossing. No door-close dependency.
  function stillInside(point,room) {
    return Math.abs(point[room.cross]-room.zone[room.cross])<=d.width/2 &&
      Math.abs(point[room.along]-room.zone[room.along])<=CH2_BOOTH.length/2+d.depth/2+.32 &&
      point.y>=-.025 && point.y<d.top
  }
  function isSafe(point) {
    if(!point)return false
    return (!!contains(point)&&point.y>=d.floor-.025) ||
      (!!occupant&&stillInside(point,rooms.find(room=>room.zone.id===occupant)))
  }
  const nearShelter=(point,margin=5)=>!!contains(point,{margin:-margin})
  const limits={
    'ch2.s1':[{room:rooms[0],door:rooms[0].doors[0],side:-1,bypass:CH2_SECTIONS[1].bounds.minZ}],
    'ch2.s2':[{room:rooms[0],door:rooms[0].doors[1],side:1},{room:rooms[1],door:rooms[1].doors[0],side:-1,bypass:CH2_SECTIONS[2].bounds.minZ}],
    'ch2.s3':[{room:rooms[1],door:rooms[1].doors[1],side:1},{room:rooms[2],door:rooms[2].doors[0],side:-1,bypass:CH2.links[1].x}],
  }
  const outward=(edge,point)=>(point[edge.room.along]-edge.door.center[edge.room.along])*edge.side
  // Shutters stop pursuit along their own aisle. In a lateral bypass, the
  // outgoing cohort can pursue all the way to the next section boundary.
  // Keeping the door planes as infinite walls left a free strip across the yard.
  function insideTerritory(edge,point,radius) {
    if(outward(edge,point)>=radius+d.depth/2-.00001)return true
    if(edge.bypass===undefined || point[edge.room.along]>edge.bypass)return false
    const lateral=Math.abs(point[edge.room.cross]-edge.room.zone[edge.room.cross])
    return lateral>=CH2_BOOTH.width/2+radius ||
      point[edge.room.along]>=edge.room.doors[1].center[edge.room.along]+d.depth/2+radius
  }
  function allowsSectionSegment(sectionId,from,to,radius=.32) {
    for(const edge of limits[sectionId]){
      if(!insideTerritory(edge,from,radius) || (to!==from && !insideTerritory(edge,to,radius)))return false
      if(edge.bypass!==undefined && to!==from && segmentHits(from,to,edge.room.protectedVolume,radius,1.8))return false
    }
    return true
  }
  function segmentHits(from,to,box,radius,height) {
    if(Math.min(from.y,to.y)+height<=box.min.y || Math.max(from.y,to.y)>=box.max.y)return false
    let first=0,last=1
    for(const axis of ['x','z']){
      const delta=to[axis]-from[axis],min=box.min[axis]-radius,max=box.max[axis]+radius
      if(Math.abs(delta)<1e-10){if(from[axis]<min||from[axis]>max)return false;continue}
      const a=(min-from[axis])/delta,b=(max-from[axis])/delta
      first=Math.max(first,Math.min(a,b));last=Math.min(last,Math.max(a,b));if(first>last)return false
    }
    return true
  }
  // syncDoor mutates the panel boxes in place. Keep those live references
  // and skip the slab test only for disjoint horizontal bounds.
  const enemyBoxes=rooms.flatMap(room=>[room.protectedVolume,...room.doors.flatMap(door=>door.leaves.map(leaf=>leaf.box))])
  function allowsEnemySegment(from,to,radius=.32,height=1.8) {
    const pad=radius+1e-7 // Leave rounded edge contacts to the original test.
    const minX=Math.min(from.x,to.x)-pad,maxX=Math.max(from.x,to.x)+pad
    const minZ=Math.min(from.z,to.z)-pad,maxZ=Math.max(from.z,to.z)+pad
    for(const box of enemyBoxes){
      if(maxX<box.min.x || minX>box.max.x || maxZ<box.min.z || minZ>box.max.z)continue
      if(segmentHits(from,to,box,radius,height))return false
    }
    return true
  }
  const canAttack=(from,to)=>!isSafe(to) && !contains(to) && allowsEnemySegment(from,to,0,1.8)
  const active=()=>!disposed&&g.game.state==='playing'&&g.player.alive&&g.player.enabled&&canInteract()
  function readEdge() {
    if(inputFrame!==g.time.frame){
      inputFrame=g.time.frame
      const down=!!g.input.down?.('interact'),pressed=!!g.input.pressed('interact')
      edge=pressed&&!held;held=down
    }
    if(!edge || lastEdgeFrame===g.time.frame)return false
    lastEdgeFrame=g.time.frame;return true
  }
  function nearby(position,range=1.9) {
    const p=g.player.pos,dx=position.x-p.x,dz=position.z-p.z,distance=Math.hypot(dx,dz),f=g.player.forward
    return distance<=range&&Math.abs(position.y-p.y)<=2&&
      (dx*f.x+dz*f.z)/Math.max(.001,distance*Math.hypot(f.x,f.z))>=.45&&g.physics.lineOfSight(g.player.eye,position)
  }
  function interact() {
    const pressed=readEdge()
    if(!active())return false
    const zoneId=contains(g.player.pos)
    const room=zoneId && rooms.find(room=>room.zone.id===zoneId&&!room.consumed&&isSafe(g.player.pos)&&nearby(room.station))
    if(room){
      g.hud.setPrompt('一次补满已持步枪 / 手枪 · 弹匣与备用')
      if(!pressed || !room.entered)return false
      const slots=equipment.capture().slots
      const pistol=slots.pistol?.owned&&equipment.refill('pistol')
      const rifle=slots.rifle?.owned&&equipment.refill('rifle')
      if(!pistol&&!rifle){g.hud.setPrompt('已持枪械弹药已满 / 尚未持枪 · 保留补给');return true}
      room.consumed=true;room.pickup.visible=false;g.hud.setPrompt(null)
      // Reward and physical disappearance precede the host's complete commit.
      onCheckpoint({kind:'ammo',id:room.zone.id});return true
    }
    for(const room of rooms)for(const door of room.doors){
      const control=door.controls[g.player.pos[room.along]>=door.center[room.along]?1:0]
      if(!nearby(control))continue
      g.hud.setPrompt(door.target?'关闭岗亭门':'开启岗亭门')
      if(!pressed)return false
      door.target=1-door.target;door.held=false;return true
    }
    return false
  }
  function supportedInside(room) {
    const p=g.player
    if(!p.onGround||Math.abs(p.pos.y-d.floor)>.025||contains(p.pos,{margin:.32})!==room.zone.id)return false
    const trial=p.pos.clone(),result=g.physics.moveCapsule(trial,new T.Vector3(),0,.32,p.crouching?1.15:1.8,true)
    return result.onGround&&!result.hitWall&&!result.hitCeil&&trial.distanceTo(p.pos)<1e-5
  }
  function update(dt) {
    if(!active()) {readEdge();return}
    if(!Number.isFinite(dt)||dt<0)return
    let navChanged=false
    for(const room of rooms)for(const door of room.doors){
      const next=door.progress+Math.sign(door.target-door.progress)*Math.min(Math.abs(door.target-door.progress),dt/d.seconds)
      door.held=false
      if(next<door.progress){
        // Hold both leaves while any part of the player occupies the threshold.
        const proposed=leafBounds(door,-1,0)
        proposed.max[door.cross]=door.center[door.cross]+d.width/2
        door.held=segmentHits(g.player.pos,g.player.pos,proposed,.34,(g.player.crouching?1.15:1.8)+.04)
      }
      if(!door.held&&next!==door.progress){
        const previous=door.progress
        door.progress=next;syncDoor(door)
        // Keep the native grid rebuild out of intermediate animation frames.
        if((previous<.97)!==(next<.97))navChanged=true
      }
    }
    if(navChanged)g.physics.build()
    const p=g.player.pos
    if(previous&&p.distanceTo(previous)<4&&occupant){
      const room=rooms.find(room=>room.zone.id===occupant)
      for(const [index,door] of room.doors.entries()){
        const side=index?1:-1,boundary=door.center[room.along]+side*(d.depth/2+.32)
        if((previous[room.along]-boundary)*side<=0&&(p[room.along]-boundary)*side>0&&
          Math.abs(p[room.cross]-door.center[room.cross])<=d.width/2-.32&&Math.abs(p.y-d.floor)<.25&&
          door.progress*d.width/2>=.63){
          occupant=null
          if(index===1&&!room.forwardExited){room.forwardExited=true;onCheckpoint({kind:'exit',id:room.zone.id})}
          break
        }
      }
    }
    const current=p.y>=d.floor-.025?contains(p):null
    if(current)occupant=current
    else if(occupant){
      const room=rooms.find(room=>room.zone.id===occupant)
      if(!stillInside(p,room))occupant=null
    }
    if(previous)previous.copy(p);else previous=p.clone()
    if(!current)return
    // Walking straight through is a visit too. No forced stop for a checkpoint.
    const room=rooms.find(r=>r.zone.id===current)
    if(!room.entered&&supportedInside(room)){
      room.entered=true;onCheckpoint({kind:'enter',id:room.zone.id})
    }
  }
  function capture() {
    return {schemaVersion:2,occupant,rooms:rooms.map(room=>({id:room.zone.id,entered:room.entered,consumed:room.consumed,forwardExited:room.forwardExited,
      doors:room.doors.map(({id,progress,target,held})=>({id,progress,target,held}))}))}
  }
  function validateCapture(data) {
    const invalid=()=>{throw Error('Invalid CH2 safe rooms capture')}
    if(!data||data.schemaVersion!==2||!(data.occupant===null||rooms.some(room=>room.zone.id===data.occupant))||!Array.isArray(data.rooms)||data.rooms.length!==rooms.length)invalid()
    const seen=new Set()
    for(const saved of data.rooms){
      const room=rooms.find(room=>room.zone.id===saved?.id)
      if(!room||seen.has(saved.id)||typeof saved.entered!=='boolean'||typeof saved.consumed!=='boolean'||typeof saved.forwardExited!=='boolean'||saved.consumed&&!saved.entered||!Array.isArray(saved.doors)||saved.doors.length!==2)invalid()
      seen.add(saved.id);const ids=new Set()
      for(const door of saved.doors){
        if(!room.doors.some(d=>d.id===door?.id)||ids.has(door.id)||!Number.isFinite(door.progress)||door.progress<0||door.progress>1||![0,1].includes(door.target)||typeof door.held!=='boolean'||door.held&&(door.target!==0||door.progress===0))invalid()
        ids.add(door.id)
      }
    }
    return {schemaVersion:2,occupant:data.occupant,rooms:data.rooms.map(room=>({id:room.id,entered:room.entered,consumed:room.consumed,forwardExited:room.forwardExited,
      doors:room.doors.map(({id,progress,target,held})=>({id,progress,target,held}))}))}
  }
  function restore(data) {
    const saved=validateCapture(data)
    if(disposed)throw Error('CH2 safe rooms disposed')
    for(const entry of saved.rooms){
      const room=rooms.find(room=>room.zone.id===entry.id);room.entered=entry.entered;room.consumed=entry.consumed;room.forwardExited=entry.forwardExited
      for(const door of entry.doors)Object.assign(room.doors.find(d=>d.id===door.id),door)
    }
    occupant=saved.occupant;previous=g.player.pos.clone()
    lastEdgeFrame=g.time.frame;inputFrame=null;held=!!g.input.down?.('interact');sync();return true
  }
  const reset=()=>restore({schemaVersion:2,occupant:null,rooms:rooms.map(room=>({id:room.zone.id,entered:false,consumed:false,forwardExited:false,doors:room.doors.map(door=>({id:door.id,progress:0,target:0,held:false}))}))})
  reset()
  return {interact,update,reset,capture,validateCapture,restore,contains,isSafe,nearShelter,allowsEnemySegment,canAttack,allowsSectionSegment,
    snapshot:()=>({...capture(),disposed,doorGeometry:{...d},rooms:rooms.map(room=>({...capture().rooms.find(r=>r.id===room.zone.id),station:room.station.toArray(),pickupVisible:room.pickup.visible,
      doors:room.doors.map(door=>({id:door.id,progress:door.progress,target:door.target,held:door.held,panels:door.leaves.map(({box,tag})=>({tag,min:box.min.toArray(),max:box.max.toArray()}))}))}))}),
    savedDoorBounds,
    dispose(){if(disposed)return;disposed=true;glass.dispose();green.dispose();enamel.dispose();root.removeFromParent();for(const box of handles)g.physics.removeBox(box);g.physics.build();for(const geometry of geometries)geometry.dispose()},
  }
}
