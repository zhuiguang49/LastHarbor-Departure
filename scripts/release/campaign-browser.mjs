// Single-tab input simulation from the title screen. The route planner reads
// game state, but all interactions use DOM events. No chapter fixtures, state
// restores outside the Retry menu, or edits to the served game scripts.
// Fixed-step simulation with drawing suppressed until the closing fade.
// This does not measure frame rate, real-time difficulty, or video quality.
import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'

const software=process.env.SOFTWARE_GL==='1'
const locale=process.env.HARBOR_LANG||'en'
const dragOnly=process.env.HARBOR_DRAG_ONLY==='1'
assert.ok(['en','zh-CN'].includes(locale))
const browser=await chromium.launch({
  ...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{channel:'chrome'}),
  args:software?['--disable-gpu-watchdog','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]
})
const page=await browser.newPage({viewport:{width:800,height:500},locale})
page.setDefaultTimeout(240000)
const errors=[]
page.on('pageerror',error=>{errors.push(error.message);console.error(error.message)})
page.on('console',message=>{
  if(message.text().startsWith('trace')||message.type()==='error')console.log(message.text())
})
try {
  await page.addInitScript(dragOnly=>{
    const raf=window.requestAnimationFrame.bind(window)
    let paused=false,queue=[],stamp
    if(dragOnly)Object.defineProperty(Element.prototype,'requestPointerLock',{value:undefined,configurable:true})
    window.requestAnimationFrame=fn=>paused?queue.push(fn):raf(t=>paused?queue.push(fn):fn(t))
    window.freezeLoop=()=>{
      const render=window.__G.render,frame=render.frame
      render.frame=()=>{}
      window.restoreFrames=()=>{render.frame=frame}
      stamp=performance.now()
      performance.now=()=>stamp
      paused=true
    }
    window.loopReady=()=>queue.length>0
    window.step=()=>{
      stamp+=40
      const work=queue
      queue=[]
      for(const fn of work)fn(stamp)
    }
  },dragOnly)
  await page.goto(new URL('?q=low&dynres=0&seed=4207',process.env.LASTHARBOR_URL||'http://127.0.0.1:4181/').href)
  await page.waitForFunction(()=>window.__lastHarborMap&&!document.documentElement.classList.contains('harbor-loading'))
  const settings=await page.evaluate(()=>({
    language:document.documentElement.lang, pointerAPI:typeof Element.prototype.requestPointerLock,
    inputMode:window.__G.input.mode, mouseLook:window.__lastHarbor.settings.mouseLook
  }))
  console.log('Start',JSON.stringify({locale,software,dragOnly,settings}))
  assert.equal(settings.language,locale)
  await page.evaluate(()=>window.freezeLoop())
  // Cold uploads can delay the next frame beyond 200 ms. Wait until the
  // manual queue has a callback. Its requestAnimationFrame is now paused.
  await page.waitForFunction(()=>window.loopReady(),null,{polling:50})
  const result=await page.evaluate(async()=>{
    const g=window.__G,c=window.__lastHarborCampaign,p=g.player,M=window.__lastHarborMap,n=window.__lastHarborNarrative
    const router=(await import('../local/campaign-map-routing.mjs')).createMapRouter(g)
    const character=await import('../local/character-native-target.mjs')
    const down=new Set()
    const state=()=>c.navigationState().chapter,flag=()=>state().flags
    const key=(code,on)=>{
      if(down.has(code)===on)return
      on?down.add(code):down.delete(code)
      document.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,key:code,bubbles:true,cancelable:true}))
    }
    const release=()=>{for(const k of down)key(k,false)}
    const frames=(count=1)=>{for(let i=0;i<count;i++)step()}
    const tap=code=>{key(code,true);step();key(code,false);step()}
    const here=()=>[p.pos.x,p.pos.y,p.pos.z,p.health,g.game.run.time].map(v=>+v.toFixed(2))
    const log=(...args)=>{const s=[state().currentChapter,...here(),...args];console.log('trace',JSON.stringify(s))}
    const info=()=>({state:g.game.state,pos:here(),obj:M.snapshot().objective?.id,chapter:state().currentChapter,card:n.snapshot().active,dialogue:c.navigationState().dialogue})
    const tell=()=>{
      release()
      const m=n.snapshot()
      if(!m.active&&!c.navigationState().dialogue)return
      const cards=m.active?m:c.snapshot().dialogue
      log('read',cards.mode,cards.cardCount)
      for(let i=0;i<cards.cardCount-1;i++)tap('ArrowRight')
      tap('Enter')
      frames(3)
    }
    const start=()=>{document.querySelector('[data-act="deploy"]').click();frames(3);tell();frames(5);log('begin')}

    // Move through the same input listeners as a player, using the test harness to plan walks.
    const face=(x,z,pitch=0)=>{
      let dy=Math.round((p.pitch-pitch)/(.0021*g.input.sensitivity))
      while(Math.abs(dy)>0){
        const part=Math.min(300,Math.max(-300,dy))
        window.dispatchEvent(new MouseEvent('mousemove',{movementY:part,clientX:innerWidth/2,clientY:innerHeight/2,bubbles:true}))
        dy-=part
      }
      const yaw=Math.atan2(p.pos.x-x,p.pos.z-z),delta=p.yaw-yaw
      let dx=Math.round(Math.atan2(Math.sin(delta),Math.cos(delta))/(.0021*g.input.sensitivity))
      for(;Math.abs(dx)>0;){
        const part=Math.min(350,Math.max(-350,dx))
        window.dispatchEvent(new MouseEvent('mousemove',{movementX:part,clientX:innerWidth/2,clientY:innerHeight/2,bubbles:true}))
        dx-=part
      }
    }
    const d=(x,z)=>Math.hypot(p.pos.x-x,p.pos.z-z)
    const route=(x,z,r=1.5,exit=false,chapter=Number(state().currentChapter[2]))=>router.path(p.pos,{id:'to'+[x,z,r,exit].join('.'),target:{x,z,y:1.12},approach:{x,z},range:r,type:exit?'exit':'use'},chapter,Infinity)
    function check(){if(!p.alive||g.game.state!=='playing')throw Error('player '+g.game.state+' at '+here())}
    function stop(){release();frames(5)}
    function walk(x,z,tol=.27,sprint=true,observe=null){
      let nearest=Infinity,idle=0
      for(let i=0;i<950;i++){
        if(n.snapshot().active||c.navigationState().dialogue){release();return}
        check()
        const r=d(x,z)
        if(r<tol){key('KeyW',false);key('ShiftLeft',false);return}
        if(observe?.()){step();continue}
        if(r+.009<nearest){nearest=r;idle=0}
        else if(++idle>18){release();throw Error('stuck '+[x,z]+' '+here())}
        face(x,z);key('KeyW',true);key('ShiftLeft',sprint&&r>.81)
        step()
      }
      throw Error('walk timeout')
    }
    function go(x,z,r=1.32,exit=false,chapter,observe){
      const path=route(x,z,r,exit,chapter)
      if(!path.points.length)throw Error('no path to '+[x,z]+' '+path.status)
      const pts=path.points.slice(1)
      for(let i=0;i<pts.length;i++){
        const a=pts[i];walk(a.x,a.z,i===pts.length-1?.17:.28,true,observe)
        if(n.snapshot().active||c.navigationState().dialogue)break
      }
      stop();log('reached',x,z)
    }
    function use(x,z,t=.08){
      release()
      for(let i=0;i<4;i++){face(x,z);step()}
      key('KeyE',true)
      for(let i=0;i<Math.ceil(t/.04);i++){step();if(n.snapshot().active||c.navigationState().dialogue)break}
      key('KeyE',false);step()
      log('use',x,z,info().obj)
    }
    function visit(x,z,t=.08,r=1.32,observe){go(x,z,r,false,undefined,observe);use(x,z,t);frames(2)}

    // Observe active actors to decide which input to send next.
    let last=null,cache=[]
    const foes=()=>{
      const current=state().currentChapter
      if(current==='CH2'){
        const {active,sleeping,activeSections}=c.infectedMetrics()
        const key=activeSections.join(',')+':'+(active+sleeping)
        if(last!==key){
          last=key
          const alive=new Set(c.snapshot().infected.members.filter(m=>m.alive&&m.updateState!=='disabled').map(m=>m.id))
          cache=[]
          character.forEachCharacter(g,i=>{if(alive.has(i.root.name))cache.push({id:i.root.name,pos:i.root.position})})
          log('actors',cache.length,key)
        }
        return cache
      }
      if(current==='CH5'){
        const b=c.chapter5.battle
        return [...b.soldiers.members.map(m=>m.target.actor),...b.infected.map(m=>m.actor),...g.enemies.list].filter(a=>a?.alive&&a.active!==false)
      }
      const list=current==='CH3'?c.chapter3.clearance.members:current==='CH4'?[...c.chapter4.enemies.members,...(c.chapter4.reinforcements?.members||[])]:[]
      return list.map(m=>m.target?.actor??(m.live?(m.soldier?.target.actor??m.enemy):null)).filter(a=>a?.alive&&a.active!==false)
    }
    let attack=false
    function observe(){
      let best=state().currentChapter==='CH2'?6:state().currentChapter==='CH5'?9:16,focus=null
      for(const a of foes()){
        const at=['hound','gull'].includes(a.type)?(a.headPos||a.sensor||a.pos).clone().add(new g.THREE.Vector3(0,-1.17,0)):a.pos,r=d(at.x,at.z)
        if(r<best&&g.physics.lineOfSight(p.eye,new g.THREE.Vector3(at.x,at.y+1.15,at.z))){best=r;focus=at}
      }
      const {activeWeapon:id,slots}=window.__lastHarborEquipment.capture()
      if(id!=='knife'&&!g.weapon.ammo&&!g.weapon.reserve){
        const code=id==='rifle' && slots.pistol.owned && (slots.pistol.ammo || slots.pistol.reserve)?'Digit2':'Digit3'
        key('Enter',false);key('KeyR',false);key(code,true);key(code,false);attack=false
        return true
      }
      if(!focus||(id==='knife' && best>1.3)){key('Enter',false);key('KeyR',id!=='knife'&&g.weapon.ammo<10);attack=false;return false}
      key('KeyR',id!=='knife'&&g.weapon.ammo===0)
      key('KeyW',false);key('ShiftLeft',false)
      face(focus.x,focus.z,Math.atan2(focus.y+1.17-p.eye.y,best))
      key('Enter',attack && (id==='rifle' || !down.has('Enter')))
      attack=true
      return true
    }
    const facility=(id,guard)=>{
      const {approaches,targets}=c.chapter5.facilities,a=approaches[id],t=targets[id]
      go(a.x,a.z,.53,true,5,guard)
      use(t.x,t.z)
      tell()
      frames(4)
      log(id,info().obj)
    }
    const settle = () => new Promise(resolve => setTimeout(resolve, 150))
    function expectChapter(id) {
      const save=c.readSave()
      log('checkpoint',id,save.status,save.entry?.state.currentChapter)
      if(state().currentChapter!==id || save.status!=='ready' || save.entry?.state.currentChapter!==id)
        throw Error('Unexpected checkpoint '+JSON.stringify(info()))
    }
    async function attempt(id, run) {
      for(let i=0;i<6;i++) {
        if(i) {
          if(g.game.state!=='dead')throw Error('Unexpected retry state '+g.game.state)
          release()
          g.game.menus.root.querySelector('[data-act="retry"]').click()
          frames(6)
          tell()
          log('retry',i)
          expectChapter(id)
        }
        try {
          await run()
          if(p.alive)return
        }catch(error){
          if(g.game.state!=='dead')throw error
        }
        log('death',id);last=null;cache=[];attack=false
        await settle()
      }
      throw Error('Exhausted retries in '+id)
    }

    // CH1, power and maintenance access.
    start()
    await attempt('CH1',async()=>{
      visit(-7.4,-323)
      visit(-15,-301);tell()
      go(-23,-305)
      for(let i=0;i<100&&!flag().guardBetrayalSeen;i++)step()
      use(-23,-305,2.7)
      visit(-35,-319,2.72)
      for(let i=0;i<250&&!flag().power5Stable;i++)step()
      visit(23,-335.8);visit(25,-335.8);visit(27,-335.8)
      tap('Digit1');visit(-57.5,-285,2.74);frames(105)
      go(-61.3,-285,.5,true,2);tell();frames(4)
    })
    log('CH1 completed',c.readSave().status)
    expectChapter('CH2')
    await settle()

    // CH2, take the yard route without entering a shelter.
    await attempt('CH2',async()=>{
      go(-59,-190,.43,true,3,observe)
      tell()
    })
    expectChapter('CH3')
    const rooms=c.snapshot().safeRooms.rooms
    if(rooms.length!==3 || rooms.some(r=>r.entered||r.consumed||r.forwardExited)) throw Error('Unexpected shelter visit')
    log('bypassed all three shelters',rooms.map(r=>[r.entered,r.consumed,r.forwardExited]))
    await settle()
    await attempt('CH3',async()=>{
      // Only after the CH3 checkpoint, double back to booth C for supplies.
      walk(-61.75,-190.5,.18)
      stop()
      use(-63,-189.3)
      frames(25)
      // Both directions should admit a standing player through the sliding door.
      walk(-65,-190.5,.15)
      use(-65,-191.55)
      if(!c.snapshot().safeRooms.rooms[2].consumed)throw Error('Booth C refill failed')
      // Wait inside for normal health recovery before returning to the yard.
      for(let i=0;i<190&&p.health<100;i++)step()
      log('booth C rest')
      walk(-61.5,-190.5,.2)
      stop()
      tap('Digit1')
      go(-56,-176,.65,true,3,observe)
      go(-33.5,-142,.65,true,3,observe)
      walk(-35.8,-142,.18)
      stop()
      use(-36.77,-141.06)
      frames(5)
      visit(-45,-142)
      frames(5)
      use(-45,-142)
      for(let i=1;i<7;i++)tap('ArrowRight')
      tap('Enter')
      frames(8)
      visit(-57.5,-114.2,.08,1.5,observe)
      go(-61,-110,.6,true,4,observe)
      tell()
    })
    expectChapter('CH4')
    await settle()

    // CH4, defend until the gate opens.
    await attempt('CH4',async()=>{
      go(-76,-12,.7,true,4,observe)
      use(-76,-10.45)
      for(let i=1;i<4;i++)tap('ArrowRight')
      tap('Enter');frames(4)
      go(-73,-11.8,.5,true)
      use(-73,-10.45)
      log('control',flag().gateOverrideStarted)
      go(-64.7,-11.5,.4,true)
      for(let i=0;i<1700&&!flag().gateOverrideAccepted&&p.alive;i++){
        if(i%100===0)log('defense',+c.chapter4.elapsedSeconds().toFixed(2),g.weapon.ammo,g.weapon.reserve)
        if(i%50===0&&!c.chapter4.ammo.capture().cooldownRemaining&&g.weapon.reserve<80&&d(-73,-10.45)<2){use(-73,-10.45);tap('Digit1')}
        const aiming=observe()
        if(!aiming)face(-70,-29)
        const targetX= i%100<50 ? -76 : -64
        const targetZ= -11.85
        const a=Math.atan2(p.pos.x-targetX,p.pos.z-targetZ)-p.yaw
        const f=Math.cos(a),r=-Math.sin(a)
        key('KeyW',f>.45);key('KeyS',f<-.45);key('KeyD',r>.45);key('KeyA',r<-.45)
        step()
      }
      release()
      if(!p.alive)return
      for(let i=0;i<140&&p.alive&&!flag().gatePhysicallyOpen;i++){observe();step()}
      release()
      await settle()
      go(-70,-5,.6,true)
      go(-39,5,.5,true,5)
      tell()
      frames(6)
    })
    expectChapter('CH5')
    await settle()

    // CH5, restore power, wait for access, then transfer and repair.
    await attempt('CH5',async()=>{
      visit(-36.5,7,.08,1.6)
      visit(1.757173,8.20453)
      for(let i=0;i<200&&!n.snapshot().active;i++)step()
      tell()
      log('power',flag().warehouseInitializationStarted)
      if(!p.alive)return
      go(-44,5,.6,true)
      for(let i=0;i<1800&&!flag().warehousePhysicallyOpen&&p.alive;i++){
        if(i%180===0)log('wait',+c.chapter5.elapsedSeconds().toFixed(2),g.weapon.ammo,g.weapon.reserve)
        observe();step()
      }
      release()
      if(!p.alive)return
      frames(6)
      facility('control',observe)
      facility('fuel',observe)
      if(!c.chapter5.fuel.snapshot().fuelStarted)throw Error('Not pumping')
      go(-44,5,.6,true,5,observe)
      for(let i=0;i<2350&&!c.chapter5.fuel.snapshot().faultTriggered&&p.alive;i++){
        if(i%300===0)log('transfer',c.chapter5.fuel.snapshot().elapsed)
        observe();step()
      }
      release()
      if(!p.alive)return
      tell()
      facility('repair',observe)
      if(!c.chapter5.fuel.snapshot().repaired)throw Error('repair not recorded')
      go(-44,5,.6,true,5,observe)
      for(let i=0;i<900&&c.chapter5.fuel.snapshot().elapsed<120&&p.alive;i++){observe();step()}
      release();frames(6);log('pumped',c.chapter5.fuel.snapshot().elapsed)
      if(!p.alive)return
      go(28.75,20,.45,true,5,observe)
      use(29,20)
      log('boarding',flag().chapter5Boarded)
    })
    if(!flag().chapter5Boarded)throw Error('Boarding failed')
    await settle()
    // The final fade is applied by the departure camera immediately before
    // drawing. Restore the real renderer for the handoff to the victory UI.
    for(let i=0;i<650 && c.chapter5.ending.snapshot().elapsed<21.46;i++)step()
    window.restoreFrames()
    for(let i=0;i<6 && !flag().campaignCompleted;i++)step()
    const ending=c.chapter5.ending.snapshot()
    const result={...info(),status:state().status,boarded:flag().chapter5Boarded,
      completed:flag().campaignCompleted,victory:ending.victory,fade:ending.view.fade,
      seconds:ending.elapsed,contextLost:g.renderer.getContext().isContextLost()}
    log('final',result)
    return result
  })
  assert.equal(result.status,'completed')
  assert.ok(result.boarded&&result.completed&&result.victory)
  assert.equal(result.fade,1)
  assert.equal(result.contextLost,false)
  assert.deepEqual(errors,[])
  const out=new URL('../../artifacts/campaign/',import.meta.url)
  await mkdir(out,{recursive:true})
  assert.equal(result.state,'complete')
  await page.screenshot({path:fileURLToPath(new URL('victory-'+locale+'.png',out)),timeout:90000})
  console.log('Five chapters completed',JSON.stringify(result))
} finally {
  await browser.close()
}
