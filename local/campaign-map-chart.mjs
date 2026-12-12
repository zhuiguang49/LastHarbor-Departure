import { CH1 } from './campaign-ch1-layout.mjs'
import { M1_WORLD } from './campaign-layout.mjs'
import { CH2_SAFE_ZONES } from './campaign-ch2-layout.mjs'
import { mapView, isDoor, isBarrier, distance, clamp } from './campaign-map-routing.mjs'

const minX=Math.min(...M1_WORLD.sectors.map(s=>s.bounds.minX))-1
const minZ=Math.min(...M1_WORLD.sectors.map(s=>s.bounds.minZ))-1
const width=Math.max(...M1_WORLD.sectors.map(s=>s.bounds.maxX))+1-minX
const height=Math.max(...M1_WORLD.sectors.map(s=>s.bounds.maxZ))+1-minZ
const ink='#0b1215',amber='#ffbc55',green='#69e1ab',white='#fffaf0'
const color={facility:'#b4cad6',supply:'#89ccff',shelter:green,objective:amber}
function atlas(doc,density){
  const canvas=doc.createElement('canvas')
  canvas.width=width*density;canvas.height=height*density
  const ctx=canvas.getContext('2d')
  ctx.setTransform(density,0,0,density,-minX*density,-minZ*density)
  return ctx
}
function chartPath(ctx,sector) {
  ctx.beginPath()
  for(const [x,z] of sector.footprint)ctx.lineTo(x,z)
  ctx.closePath()
}
function footprint(ctx,{min,max}){
  const w=Math.max(.28,max.x-min.x),h=Math.max(.28,max.z-min.z)
  ctx.fillRect(min.x,min.z,w,h)
  if(w*h>1.5)ctx.strokeRect(min.x,min.z,w,h)
}
function structure(ctx,box) {
  const x=box.min.x,z=box.min.z,w=Math.max(.25,box.max.x-x),h=Math.max(.25,box.max.z-z)
  const wood=box.surface==='wood',major=Math.min(w,h)>1.45,container=major&&Math.max(w,h)>4&&Math.min(w,h)<3.6
  ctx.fillStyle='#06151ca1';ctx.fillRect(x+.28,z+.36,w,h)
  ctx.fillStyle=wood?'#998872':container?'#567e85':major?'#507078':'#829b9e'
  ctx.fillRect(x,z,w,h)
  if(!major)return
  ctx.strokeStyle=wood?'#ccb694':'#98bdc1';ctx.lineWidth=.14;ctx.strokeRect(x,z,w,h)
  ctx.fillStyle='#d9efe94d';ctx.fillRect(x,z,w,.18)
  ctx.beginPath()
  if(wood){
    ctx.moveTo(x,z);ctx.lineTo(x+w,z+h);ctx.moveTo(x+w,z);ctx.lineTo(x,z+h)
  }else if(container){
    for(let k=.6;k<Math.max(w,h)-.25;k+=.68){
      if(w>h){ctx.moveTo(x+k,z+.28);ctx.lineTo(x+k,z+h-.28)}
      else {ctx.moveTo(x+.28,z+k);ctx.lineTo(x+w-.28,z+k)}
    }
  }else{
    ctx.rect(x+.34,z+.34,w-.68,h-.68)
    if(w>h){ctx.moveTo(x+.34,z+h/2);ctx.lineTo(x+w-.34,z+h/2)}
    else {ctx.moveTo(x+w/2,z+.34);ctx.lineTo(x+w/2,z+h-.34)}
  }
  ctx.strokeStyle='#203d47a8';ctx.lineWidth=.16;ctx.stroke()
}
function drawTerrain(ctx,boxes,count) {
  for(const sector of M1_WORLD.sectors.slice(0,count)) {
    const b=sector.bounds
    ctx.save();chartPath(ctx,sector)
    ctx.fillStyle='#274149';ctx.fill()
    ctx.lineWidth=.72;ctx.strokeStyle='#97b6b9';ctx.stroke()
    ctx.clip()
    ctx.lineWidth=.18;ctx.strokeStyle='#90bdc3';ctx.setLineDash([.9,.65]);ctx.strokeRect(b.minX+1,b.minZ+1,b.maxX-b.minX-2,b.maxZ-b.minZ-2)
    ctx.setLineDash([])
    if(sector.chapterId==='CH1'){
      const a=CH1.warehouse.bounds
      ctx.fillStyle='#425c62';ctx.fillRect(a.minX,a.minZ,a.maxX-a.minX,a.maxZ-a.minZ)
      ctx.fillStyle='#668389'
      for(let x=a.minX+1;x<a.maxX;x+=1.2)ctx.fillRect(x,a.minZ,.09,a.maxZ-a.minZ)
    }
    for(const box of boxes) {
      if(box.min.x>b.maxX||box.max.x<b.minX||box.min.z>b.maxZ||box.max.z<b.minZ||!isBarrier(box)||isDoor(box))continue
      structure(ctx,box)
    }
    if(sector.chapterId==='CH2'){
      ctx.strokeStyle='#addcd2';ctx.lineWidth=.22
      for(const {bounds:s} of CH2_SAFE_ZONES)ctx.strokeRect(s.minX,s.minZ,s.maxX-s.minX,s.maxZ-s.minZ)
    }
    ctx.restore()
  }
}

// Scale the survey grid independently of the terrain, keeping a fine one-pixel
// stroke and a stable world origin as the viewport moves.
function grid(ctx,view,w,h,scale,full){
  const corner=view.world({x:0,y:0}),unit=[5,10,20,50,100].find(v=>v*scale>(full?78:38))||200
  const step=unit*scale,ox=(-corner.x*scale)%step,oy=(-corner.z*scale)%step
  ctx.save()
  for(const major of full?[false,true]:[true]){
    const stride=major?step:step/5
    ctx.beginPath()
    for(let x=ox-step;x<w;x+=stride){const t=Math.round(x)+.5;ctx.moveTo(t,0);ctx.lineTo(t,h)}
    for(let y=oy-step;y<h;y+=stride){const t=Math.round(y)+.5;ctx.moveTo(0,t);ctx.lineTo(w,t)}
    ctx.strokeStyle=major?'#a5d7d921':'#a5d7d90a';ctx.lineWidth=1;ctx.stroke()
  }
  if(full){
    ctx.fillStyle='#bde3df55'
    for(let x=ox;x<w;x+=step)for(let y=oy;y<h;y+=step){
      const i=Math.round(x),j=Math.round(y)
      ctx.fillRect(i-2,j,5,1);ctx.fillRect(i,j-2,1,5)
    }
  }
  ctx.restore()
}

function marker(ctx,kind,x,y,size) {
  const c=color[kind]
  ctx.save();ctx.translate(x,y);ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.fillStyle=c
  ctx.beginPath()
  if(kind==='objective'){
    ctx.save()
    ctx.strokeStyle=amber;ctx.lineWidth=1.4;ctx.fillStyle='#ffbd5526'
    ctx.arc(0,0,size*1.8,0,Math.PI*2);ctx.fill();ctx.beginPath()
    for(let i=0;i<4;i++){
      ctx.beginPath();ctx.arc(0,0,size*1.7,.17,1.4);ctx.stroke();ctx.rotate(Math.PI/2)
    }
    ctx.restore();ctx.beginPath()
    ctx.moveTo(0,-size);ctx.lineTo(size,0);ctx.lineTo(0,size);ctx.lineTo(-size,0)
  }else if(kind==='shelter'){
    ctx.moveTo(-size,-1);ctx.lineTo(0,-size);ctx.lineTo(size,-1);ctx.lineTo(size,size);ctx.lineTo(-size,size)
  }else if(kind==='supply')ctx.rect(-size,-size,2*size,2*size)
  else ctx.arc(0,0,size*.72,0,2*Math.PI)
  ctx.closePath();ctx.stroke();ctx.fill()
  ctx.fillStyle=ink
  if(kind==='objective')ctx.fillRect(-2,-2,4,4)
  if(kind==='shelter')ctx.fillRect(-size*.3,0,size*.6,size)
  if(kind==='supply'){
    ctx.fillRect(-1,-size*.7,2,size*1.4)
    ctx.fillRect(-size*.7,-1,size*1.4,2)
  }
  ctx.restore()
}
function drawPlayer(ctx,p,forward,full) {
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(forward.x,-forward.z))
  const radius=full?58:32
  const cone=ctx.createRadialGradient(0,0,0,0,0,radius)
  cone.addColorStop(0,'#abf8ff92');cone.addColorStop(1,'#88e7ff00')
  ctx.fillStyle=cone
  ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,radius,-2.18,-.96);ctx.fill()
  ctx.beginPath();ctx.arc(0,0,full?14:10,0,Math.PI*2)
  ctx.fillStyle='#091c26aa';ctx.fill();ctx.strokeStyle='#b4f6facc';ctx.lineWidth=1;ctx.stroke()
  if(!full)ctx.scale(.8,.8)
  ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(7,7);ctx.lineTo(0,4);ctx.lineTo(-7,7);ctx.closePath()
  ctx.lineWidth=3;ctx.strokeStyle=ink;ctx.stroke();ctx.fillStyle=white;ctx.fill()
  ctx.restore()
}
function guide(ctx,w,h,scale,full){
  const length=[1,2,5,10,20,50,100].find(v=>v*scale>=(full?55:20))||100
  ctx.save()
  const x=full?20:9,y=h-(full?18:9),span=length*scale
  ctx.fillStyle='#09181eda';ctx.fillRect(x-4,y-18,span+9,26)
  ctx.fillStyle=white;ctx.font='bold 11px monospace';ctx.fillText(length+' m',x,y-4)
  ctx.strokeStyle='#c8e8e7';ctx.strokeRect(x+.5,y+.5,span,3)
  ctx.fillRect(x,y,span/4,3);ctx.fillRect(x+span/2,y,span/4,3)
  ctx.translate(full?37:15,full?43:22)
  ctx.fillStyle='#09181ec9';ctx.beginPath();ctx.arc(0,0,full?21:10,0,2*Math.PI);ctx.fill()
  if(full){
    ctx.strokeStyle='#91b8bc';ctx.stroke()
    ctx.fillStyle='#abcbce'
    for(let i=0;i<24;i++){ctx.fillRect(-.5,-20,1,i%6===0?5:2);ctx.rotate(Math.PI/12)}
  }
  ctx.fillStyle=white;ctx.textAlign='center';ctx.fillText('N',0,full?-25:-8)
  if(!full)ctx.scale(.6,.6)
  ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(6,9);ctx.lineTo(0,5);ctx.lineTo(-6,9);ctx.fill()
  ctx.fillStyle='#72b7bc';ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(0,5);ctx.lineTo(-6,9);ctx.fill()
  ctx.restore()
}
function drawCoordinates(ctx,view,w,h,scale) {
  const corner=view.world({x:0,y:0}),step=[5,10,20,50,100].find(v=>v*scale>78)||200
  ctx.save();ctx.font='11px monospace';ctx.fillStyle='#91a3a9'
  ctx.textAlign='center'
  for(let x=Math.ceil(corner.x/step)*step;x<corner.x+w/scale;x+=step){
    const col=view.screen({x,z:0}).x
    if(col<40||col>w-25)continue
    ctx.fillRect(col,0,1,4);ctx.fillText(x,col,17)
  }
  ctx.textAlign='right'
  for(let z=Math.ceil(corner.z/step)*step;z<corner.z+h/scale;z+=step){
    const row=view.screen({x:0,z}).y
    if(row<25||row>h-15)continue
    ctx.fillRect(w-5,row,5,1);ctx.fillText(z,w-9,row+4)
  }
  ctx.restore()
}
function label(ctx,w,h,placed,p,name,c) {
  const width=ctx.measureText(name).width+18,height=23
  for(const [x,y] of [[p.x+21,p.y-11],[p.x-21-width,p.y-11],[p.x-width/2,p.y+20],[p.x-width/2,p.y-43]]){
    if(x<6||y<6||x+width>w-6||y+height>h-6)continue
    if(placed.some(b=>x<b.right&&x+width>b.x&&y<b.bottom&&y+height>b.y))continue
    placed.push({x,y,right:x+width,bottom:y+height})
    ctx.fillStyle='rgba(7,14,17,.92)';ctx.fillRect(x,y,width,height)
    ctx.strokeStyle=c+'5c';ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,width-1,height-1)
    ctx.fillStyle=c;ctx.fillRect(x,y+4,2,height-8);ctx.fillText(name,x+9,y+16)
    break
  }
}

// Reuse one ground plan and a lower-resolution exploration mask. The visible
// canvas clips both to the viewport before drawing live doors and vector marks.
export function createMapChart(doc,boxes) {
  const terrain=atlas(doc,6),fog=atlas(doc,2)
  let last=null,count=0,doors=[],size=0
  function reset() {
    last=null;count=0
    fog.globalCompositeOperation='source-over';fog.clearRect(minX,minZ,width,height)
    fog.fillStyle='rgba(6,14,18,.34)';fog.fillRect(minX,minZ,width,height)
    fog.beginPath();fog.strokeStyle='rgba(6,14,18,.1)';fog.lineWidth=.4
    for(let x=minX-height;x<minX+width;x+=3){fog.moveTo(x,minZ);fog.lineTo(x+height,minZ+height)}
    fog.stroke()
    fog.globalCompositeOperation='destination-out'
  }
  reset()
  function reveal(player,area) {
    if(count!==area||size!==boxes.length){
      count=area;size=boxes.length;terrain.clearRect(minX,minZ,width,height);drawTerrain(terrain,boxes,count)
      const sectors=M1_WORLD.sectors.slice(0,count)
      doors=boxes.filter(box=>isDoor(box)&&sectors.some(({bounds:b})=>
        box.min.x<=b.maxX&&box.max.x>=b.minX&&box.min.z<=b.maxZ&&box.max.z>=b.minZ))
    }
    if(!last||distance(last,player)>2){
      last={x:player.x,z:player.z}
      const fade=fog.createRadialGradient(player.x,player.z,11,player.x,player.z,18)
      fade.addColorStop(0,'#000');fade.addColorStop(1,'#0000')
      fog.fillStyle=fade;fog.fillRect(player.x-18,player.z-18,36,36)
    }
  }
  function draw(canvas,{center,scale,player,forward,objective,landmarks,full=false}){
    const {clientWidth:w,clientHeight:h}=canvas
    if(!w||!h)return
    const dpi=clamp(doc.defaultView.devicePixelRatio||1,1,full?2:1.5)
    if(canvas.width!==Math.round(w*dpi))canvas.width=Math.round(w*dpi)
    if(canvas.height!==Math.round(h*dpi))canvas.height=Math.round(h*dpi)
    const ctx=canvas.getContext('2d'),view=mapView(center,scale,w,h)
    ctx.setTransform(dpi,0,0,dpi,0,0)
    ctx.fillStyle='#0b1a21';ctx.fillRect(0,0,w,h)
    ctx.save()
    ctx.translate(w/2-center.x*scale,h/2-center.z*scale);ctx.scale(scale,scale)
    if(full&&scale>6)drawTerrain(ctx,boxes,count)
    else ctx.drawImage(terrain.canvas,minX,minZ,width,height)
    ctx.imageSmoothingEnabled=true;ctx.lineWidth=.35
    for(const box of doors)if(isBarrier(box)){
      ctx.fillStyle=ctx.strokeStyle=box.tag.startsWith('ch2.safe.')?green:'#fb866b'
      footprint(ctx,box)
    }
    ctx.drawImage(fog.canvas,minX,minZ,width,height)
    ctx.restore()
    grid(ctx,view,w,h,scale,full)
    const p=view.screen(player),placed=[{x:p.x-16,y:p.y-16,right:p.x+16,bottom:p.y+16}]
    const visible=landmarks.filter(item=>!objective?.target||distance(item.position,objective.target)>1.3)
    ctx.font='600 12px system-ui,sans-serif'
    if(objective?.target){
      const q=view.screen(objective.target)
      const pad=full?24:9
      const dx=q.x-w/2,dy=q.y-h/2,k=Math.max(Math.abs(dx)/(w/2-pad),Math.abs(dy)/(h/2-pad))
      if(k>1){
        ctx.save();ctx.translate(w/2+dx/k,h/2+dy/k);ctx.rotate(Math.atan2(dx,-dy))
        ctx.fillStyle=amber;ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.beginPath()
        ctx.moveTo(0,-6);ctx.lineTo(6,3);ctx.lineTo(0,1);ctx.lineTo(-6,3);ctx.closePath()
        ctx.stroke();ctx.fill();ctx.restore()
      }else marker(ctx,'objective',q.x,q.y,full?9:7)
      if(full)label(ctx,w,h,placed,k>1?{x:w/2+dx/k,y:h/2+dy/k}:q,objective.title,amber)
    }
    for(const item of visible){
      const q=view.screen(item.position)
      if(q.x<0||q.x>w||q.y<0||q.y>h)continue
      marker(ctx,item.kind,q.x,q.y,full?6:5)
      if(full)label(ctx,w,h,placed,q,item.title+(item.cooldown?' · '+item.cooldown+' s':''),color[item.kind])
    }
    drawPlayer(ctx,p,forward,full)
    if(full)drawCoordinates(ctx,view,w,h,scale)
    guide(ctx,w,h,scale,full)
  }
  return {draw,reveal,reset,dispose(){terrain.canvas.width=fog.canvas.width=0}}
}
