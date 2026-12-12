import { M1_WORLD } from './campaign-layout.mjs'
import { mapRegion, objectiveLog, optionalLandmarks, readMapFacts } from './campaign-objectives.mjs'
import { distance, clamp, mapView } from './campaign-map-routing.mjs'
import { createMapChart } from './campaign-map-chart.mjs'
import { createMapUI } from './campaign-map-ui.mjs'

const instances=new WeakMap()
const number=id=>Number(id.at(-1))
const miniZoom=value=>clamp(value||1,.5,2)
function text(el,value){if(el.textContent!==value)el.textContent=value}
function hide(el,hidden){if(el.hidden!==hidden)el.hidden=hidden}
export function mapPermitted(g) {
  return g.game.state==='playing'&&g.player.alive&&g.player.enabled!==false&&
    !g.game.flow.manualDialogue&&!g.game.menus.panelOpen&&!g.game.menus.root.hasAttribute('data-harbor-narrative')
}

export function installCampaignMap(g,campaign,{getSettings,setSettings}) {
  if(instances.has(g))return instances.get(g)
  const ui=createMapUI(g),doc=ui.panel.ownerDocument,win=doc.defaultView
  const chart=createMapChart(doc,g.physics.boxes)
  const seen=new Set(),projected=new g.THREE.Vector3()
  const abort=new AbortController(),listen=(node,type,fn,options={})=>node.addEventListener(type,fn,{...options,signal:abort.signal})
  let opened=false,disposed=false,relock=false,view=null,pan=null,center={x:0,z:0},scale=5
  let nextData=0,nextMini=0,nextMarker=0
  let lastX=null,lastY=null
  function read(){
    const player=g.player.pos,settings=getSettings(),language=settings.language
    const facts=readMapFacts(g,campaign),chapter=facts.chapter.currentChapter
    const location=mapRegion(player,chapter,language)
    const {current:objective,completed}=objectiveLog(facts,player,language)
    const straight=objective?.target?distance(player,objective.target):0
    const landmarks=[]
    for(const item of optionalLandmarks(facts,language)){
      const d=distance(item.position,player)
      if(d<=(item.kind==='shelter'?16:12))seen.add(item.id)
      if(seen.has(item.id))landmarks.push({...item,distance:d})
    }
    landmarks.sort((a,b)=>a.distance-b.distance)
    const areas=Math.max(number(chapter),number(location.area))
    chart.reveal(player,areas)
    view={language,chapter,location,objective,completed,straight,landmarks}
    ui.localize(language)
    text(ui.region,location.name)
  }
  function drawFull(){
    if(!opened)return
    chart.draw(ui.canvas,{...view,center,scale,player:g.player.pos,forward:g.player.forward,full:true})
  }
  function fit() {
    const b=M1_WORLD.sectors.find(s=>s.chapterId===view.location.area).bounds
    const {clientWidth:w,clientHeight:h}=ui.canvas
    center={x:(b.minX+b.maxX)/2,z:(b.minZ+b.maxZ)/2}
    scale=clamp(Math.min(w/(b.maxX-b.minX+14),h/(b.maxZ-b.minZ+14)),.75,22)
    drawFull()
  }
  function zoom(factor,pos) {
    const {clientWidth:w,clientHeight:h}=ui.canvas
    if(pos){
      const anchor=mapView(center,scale,w,h).world(pos)
      scale=clamp(scale*factor,.75,32)
      center={x:anchor.x-(pos.x-w/2)/scale,z:anchor.z-(pos.y-h/2)/scale}
    }else scale=clamp(scale*factor,.75,32)
    drawFull()
  }
  function recenter(){center={x:g.player.pos.x,z:g.player.pos.z};drawFull()}
  function pointMarker(settings){
    const target=view.objective?.target,player=g.player.pos
    const hidden=!target||settings.navigation==='immersive'||g.player.ads>.5||distance(player,target)<1.7
    hide(ui.bearing,hidden)
    if(hidden)return
    const aim=target
    hide(ui.range,settings.navigation!=='assisted')
    g.camera.updateMatrixWorld()
    projected.set(aim.x,aim.y||1.25,aim.z).project(g.camera)
    let x=projected.x,y=-projected.y
    const behind=projected.z>1||!Number.isFinite(x+y)
    if(behind){
      const dx=aim.x-player.x,dz=aim.z-player.z,f=g.player.forward
      x=(f.x*dz-f.z*dx)/Math.max(.01,Math.hypot(dx,dz));y=.7
    }
    const edge=behind||Math.abs(x)>.84||Math.abs(y)>.62
    if(edge){
      const k=Math.max(.001,Math.abs(x)/.84,Math.abs(y)/.62)
      x/=k;y/=k
      if(x>.52&&y<-.4)y=-.32
      ui.arrow.style.setProperty('--angle',Math.atan2(x,-y)+'rad')
    }
    ui.arrow.classList.toggle('edge',edge)
    const left=Math.round(5000+x*5000),top=Math.round(5000+y*5000)
    if(left!==lastX){ui.bearing.style.left=left/100+'%';lastX=left}
    if(top!==lastY){ui.bearing.style.top=top/100+'%';lastY=top}
    text(ui.range,Math.round(view.straight)+' m')
  }
  function update(){
    if(disposed||opened||!mapPermitted(g)){hide(ui.hud,true);return}
    const now=performance.now(),settings=getSettings()
    hide(ui.hud,false)
    if(!view||now>=nextData||view.language!==settings.language){
      read();nextData=now+240
    }
    hide(ui.mini,!settings.minimap||settings.navigation==='immersive')
    if(!ui.mini.hidden&&now>=nextMini){
      const scale=ui.preview.clientWidth/42*miniZoom(settings.zoom)
      chart.draw(ui.preview,{...view,player:g.player.pos,forward:g.player.forward,center:g.player.pos,scale})
      nextMini=now+100
    }
    if(now>=nextMarker){pointMarker(settings);nextMarker=now+32}
  }

  // The native pause owns simulation, audio and lock release. The modal owns
  // keyboard focus, so an Escape or movement key cannot leak into gameplay.
  function flush(){
    g.input.setGameplay(true);g.input.setGameplay(false);g.input.endFrame?.()
    Object.assign(g.input.move,{x:0,y:0});Object.assign(g.input.look,{dx:0,dy:0})
    for(const key of ['fire','ads','sprint','crouch'])g.input[key]=false
  }
  function open(){
    if(opened||disposed||!mapPermitted(g))return false
    opened=true;hide(ui.hud,true);doc.documentElement.setAttribute('data-harbor-map-open','')
    g.game.pause();flush()
    try{
      read();ui.log(view)
      ui.panel.showModal();ui.canvas.focus({preventScroll:true});fit()
    }catch(error){
      // Leave the normal pause menu accessible if a browser fails to create
      // the dialog or its 2D canvas during graphics context loss.
      dismiss()
      throw error
    }
    return true
  }
  function dismiss(){
    pan=null;opened=false;doc.documentElement.removeAttribute('data-harbor-map-open')
    if(ui.panel.open)ui.panel.close()
    nextData=nextMini=nextMarker=0
  }
  function close(){
    if(!opened)return false
    dismiss()
    if(g.game.state==='paused'&&g.player.alive&&!g.game.flow.manualDialogue){
      flush();relock=g.input.mode==='lock'&&g.input.locked&&!g.input.touch
      g.game.resume()
    }
    return true
  }
  function onState({state,prev}){
    if(state!=='playing'||prev!=='paused')relock=false
    if(opened&&state!=='paused')dismiss()
    if(state!=='playing')hide(ui.hud,true)
    if(state==='intro'||state==='title'||state==='playing'&&prev!=='paused'){
      seen.clear();chart.reset();view=null
    }
    nextData=nextMini=nextMarker=0
  }
  function onLock({locked}){
    if(locked&&opened)g.input.exitLock()
    else if(!locked&&relock){
      relock=false
      if(mapPermitted(g))g.input.requestLock()
    }
  }
  function onKey(event){
    const key=event.code
    if(event.ctrlKey||event.metaKey||event.altKey||event.isComposing)return
    if(!opened) {
      if(!['KeyM','KeyN','BracketLeft','BracketRight'].includes(key)||event.repeat||!mapPermitted(g))return
      event.preventDefault();event.stopImmediatePropagation()
      if(key==='KeyM')open()
      else if(key==='KeyN')setSettings({minimap:!getSettings().minimap})
      else setSettings({zoom:miniZoom(miniZoom(getSettings().zoom)+(key==='BracketLeft'?-.25:.25))})
      return
    }
    if(key==='Tab'||event.target?.tagName==='BUTTON'&&['Enter','NumpadEnter','Space'].includes(key))return
    event.preventDefault();event.stopImmediatePropagation()
    if(key==='KeyM'||key==='Escape'){if(!event.repeat)close()}
    else if(key==='Space')recenter()
    else if(key==='Equal'||key==='NumpadAdd')zoom(1.25)
    else if(key==='Minus'||key==='NumpadSubtract')zoom(.8)
    else if(key.startsWith('Arrow')){
      center.x+=42/scale*((key==='ArrowRight')-(key==='ArrowLeft'))
      center.z+=42/scale*((key==='ArrowDown')-(key==='ArrowUp'))
      drawFull()
    }
  }
  listen(win,'keydown',onKey,{capture:true})
  listen(ui.panel,'cancel',event=>{event.preventDefault();close()})
  listen(ui.exit,'click',close);listen(ui.reset,'click',recenter)
  listen(ui.minus,'click',()=>zoom(.8));listen(ui.plus,'click',()=>zoom(1.25))
  listen(ui.canvas,'wheel',event=>{
    event.preventDefault()
    const b=ui.canvas.getBoundingClientRect()
    zoom(event.deltaY<0?1.2:1/1.2,{x:event.clientX-b.left,y:event.clientY-b.top})
  },{passive:false})
  listen(ui.canvas,'pointerdown',event=>{
    if(event.button!==0)return
    ui.canvas.setPointerCapture(event.pointerId)
    pan={id:event.pointerId,x:event.clientX,z:event.clientY,origin:{...center}}
  })
  listen(ui.canvas,'pointermove',event=>{
    if(!pan||event.pointerId!==pan.id)return
    center={x:pan.origin.x-(event.clientX-pan.x)/scale,z:pan.origin.z-(event.clientY-pan.z)/scale}
    drawFull()
  })
  listen(ui.canvas,'lostpointercapture',()=>{pan=null})
  listen(win,'resize',drawFull)
  // A native modal sits above every z-index, including the recovery screen.
  listen(doc,'webglcontextlost',()=>{if(opened)dismiss()},{capture:true})
  g.events.on('game:state',onState);g.events.on('input:lock',onLock)
  const nativeUpdate=g.hud.update
  function hudUpdate(...args){const value=nativeUpdate.apply(this,args);update();return value}
  g.hud.update=hudUpdate
  const api={open,close,isOpen:()=>opened,
    snapshot:()=>structuredClone({open:opened,chapter:view?.chapter,area:view?.location.id,objective:view?.objective,
      discovered:[...seen],straight:view?.straight,center,scale}),
    dispose(){
      if(disposed)return
      disposed=true
      if(opened)dismiss()
      if(g.hud.update===hudUpdate)g.hud.update=nativeUpdate
      abort.abort();chart.dispose();ui.dispose();g.events.off('game:state',onState);g.events.off('input:lock',onLock)
      instances.delete(g)
    },
  }
  instances.set(g,api)
  return api
}
