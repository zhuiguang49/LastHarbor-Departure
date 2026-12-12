// Map facts are read-only. Only the chapter director and interaction controllers
// decide when an objective completes. No HUD text or proximity awards progress.
import { M1_WORLD, containsM1Sector } from './campaign-layout.mjs'
import { CH1 } from './campaign-ch1-layout.mjs'
import { CH2_SECTIONS, CH2_SAFE_ZONES } from './campaign-ch2-layout.mjs'
import { CH3 } from './campaign-ch3-layout.mjs'
import { CH3_AMMO_SITES, CH3_EXIT_AMMO_SITE } from './campaign-ch3-ammo.mjs'
import { CH4 } from './campaign-ch4-layout.mjs'
import { CH5_AMMO_SITE, CH5_POWER_TARGET } from './campaign-ch5-runtime.mjs'
import { CH5_REUSABLE_AMMO_SITES } from './campaign-ch5-ammo.mjs'
import { CH5_FUEL_SECONDS } from './campaign-ch5-fuel.mjs'

export const mapText = (pair,language) => pair[language==='en'?1:0]
const names = {
  CH1:['五号泊位','Berth 5'], CH2:['黑箱堆场','Blackbox Yard'], CH3:['六号泊位','Berth 6'],
  CH4:['封锁线','Blockade'], CH5:['七号泊位','Berth 7'],
  'ch2.s1':['回声货道','Echo Lane'], 'ch2.s2':['倾覆迷宫','Tumbled Stacks'], 'ch2.s3':['盲区尽头','Blind Corner'],
  'ch2.safe.a':['维修值班室','Maintenance'], 'ch2.safe.b':['货运调度站','Dispatch'], 'ch2.safe.c':['六号入口隔离室','Berth 6 Airlock'],
}
const inside = (p,b) => p.x>=b.minX&&p.x<=b.maxX&&p.z>=b.minZ&&p.z<=b.maxZ
export function mapRegion(p,chapter,language) {
  const area=M1_WORLD.sectors.find(s=>containsM1Sector(s.id,p))?.chapterId||chapter
  const zone=area==='CH2'&&[...CH2_SAFE_ZONES,...CH2_SECTIONS].find(z=>inside(p,z.bounds))
  return {area,id:zone?.id||area,name:mapText(names[zone?.id||area],language)}
}
const point = (x,z,y=1) => ({x,y,z})
const pos = a => Array.isArray(a)?point(a[0],a[2],a[1]):a
function crossing(id,side) {
  const b=M1_WORLD.links.find(link=>link.id===id).bounds
  // Place the destination across the seam, so walking to it really crosses.
  return point(b.minX+side*1.1,(b.minZ+b.maxZ)/2,0)
}
const firstGear = [
  ['rifle','rifleOwned',['领取步枪','Collect the rifle'],CH1.pickups.rifle],
  ['knife','knifeOwned',['领取匕首','Collect the knife'],CH1.pickups.knife],
  ['supplies','suppliesAcquired',['领取手电与补给','Collect the flashlight and supplies'],CH1.supplies],
]

export function readMapFacts(g,campaign) {
  const base=campaign.navigationState(), {currentChapter:id}=base.chapter
  const {chapter3:c3,chapter4:c4,chapter5:c5}=campaign
  if(id==='CH3')return {...base,rescue:c3.rescue.capture(),ammo:c3.ammo.capture(),
    lockedGroups:new Set(c3.clearance.members.filter(m=>m.target.actor.alive).map(m=>m.definition.group))}
  if(id==='CH4')return {...base,cleared:c4.clearance.snapshot().count,elapsed:c4.elapsedSeconds?.(),cooldown:c4.ammo.capture().cooldownRemaining}
  if(id==='CH5')return {...base,fuel:c5.fuel.capture(),facilities:c5.facilities.targets,approaches:c5.facilities.approaches,
    gate:c5.facilities.capture().gate,ammo:c5.ammo.capture(),stations:c5.reusableAmmo.capture().stations,
    power:globalThis.__lastHarborSystems?.state.power,elapsed:c5.elapsedSeconds?.(),extraction:g.level.extraction.pos}
  return base
}

// Rows are conditional on the live runtime. Future rows stay private; a map
// log contains completed entries and the next actionable step only.
export function objectiveLog(facts,player,language='zh-CN') {
  const {chapter:{currentChapter:chapter,flags:f},rescue={},fuel={},facilities={},approaches={}}=facts
  const rows=[], text=pair=>mapText(pair,language)
  function row(key,done,type,title,detail,target=null,approach=null,range=1.65) {
    rows.push({id:chapter.toLowerCase()+'.'+key,done:!!done,type,title:text(title),detail:text(detail),
      target:pos(target),approach:pos(approach||target),range,reachability:target?'unchecked':'not-applicable'})
  }
  const intro=f['chapter'+chapter.at(-1)+'IntroRead']
  const countdown=Number.isFinite(facts.elapsed)?' · '+Math.max(0,Math.ceil(60-facts.elapsed))+' s':''
  if(chapter!=='CH1'&&!intro) {
    row('intro',false,'dialogue',['阅读行动简报','Read the briefing'],['翻页后确认继续。','Advance through the briefing and confirm.'])
  } else if(chapter==='CH1') {
    row('booth',f.pistolOwned,'pickup',['搜索安保亭','Search the guard booth'],['靠近安保亭的装备，按 E 拾取。','Approach the equipment and press E to pick it up.'],CH1.pickups.pistol.position)
    row('request',f.guardRequested,'use',['请求护送','Request an escort'],['在中央作业区使用求援面板。','Use the call panel in the central yard.'],CH1.request)
    row('scan',f.guardBetrayalSeen,'wait',['等待身份核验','Wait for the ID check'],['听完守卫的回应，留意附近的掩体。','Listen for the reply. Keep cover in sight.'])
    row('isolate',f.robotAmbushResolved,'combat',['解除巡逻威胁','Stop the patrol'],['在隔离开关处长按 E，或击退巡逻单位。','Hold E at the isolation switch or defeat the patrol.'],CH1.isolation)
    if(facts.power==='UNSTABLE')row('stabilize',false,'wait',['等待供电稳定','Wait for stable power'],['备用电源正在启动。','The generator is starting.'])
    row('power',f.power5Stable,'use',['恢复应急供电','Restore emergency power'],['在五号泊位电源开关处长按 E。','Hold E at the Berth 5 power switch.'],CH1.power)
    const gear=firstGear.filter(([,flag])=>!f[flag])
    for(const [key,flag,title,site] of firstGear)
      row(key,f[flag],'pickup',title,['仓库深处 · 按 E 拾取。','At the back of the warehouse. Press E to collect.'],site.position)
    if(facts.gateOpening)row('lift',false,'wait',['等待维护门升起','Wait for the gate'],['让开门口。','Stand clear of the shutter.'])
    row('maintenance',f.corridorAccessOpen,'use',['打开维护门','Open the service gate'],['在门旁控制面板长按 E。','Hold E at the gate panel.'],CH1.gate)
    row('leave',f.chapter2Entered,'exit',['穿过维护门','Cross the service gate'],['向西进入黑箱堆场。','Head west into the yard.'],crossing('five-to-yard',-1),null,.45)
    if(f.power5Stable&&gear.length) {
      const next=rows.find(r=>!r.done)
      if(next)next.subtasks=firstGear.map(([,flag,title])=>({title:text(title),done:!!f[flag]}))
    }
  } else if(chapter==='CH2') {
    row('berth6',f.berth6Reached,'exit',['前往六号泊位','Reach Berth 6'],['穿过货道，沿东侧出口离开。绿色岗亭可避险和补给，途中可绕行。','Cross the yard and take the east exit. Green booths offer optional shelter and supplies.'],crossing('yard-to-six',1),null,.45)
  } else if(chapter==='CH3') {
    const room=CH3.safeHouse,insideRoom=inside(player,room.bounds),doorOpen=rescue.door==='open'
    const door=point(room.bounds.maxX+(insideRoom?-.14:.14),room.position.z+.94,1.12)
    row('perimeter',rescue.unlocked||f.survivorRescued,'combat',['到达维修室','Reach the repair room'],['利用货柜掩护，解除门口两名封锁者的威胁。','Use the cargo for cover. Deal with both guards by the door.'],room.entrance[0],null,.7)
    // Checking on Xu requires an open shutter even if the player closed it
    // from inside. The later conversation can take place behind a closed door.
    const needDoor=!f.survivorRescued||(insideRoom?f.accessCredentialObtained:!f.accessCredentialObtained)
    if(!doorOpen&&needDoor) {
      const key=insideRoom?(f.survivorRescued?'leave-room':'inside-shutter'):'shutter'
      row(key,false,'use',['打开维修室门','Open the repair room'],['朝门边开关按 E。','Face the switch beside the door and press E.'],door,point(door.x+(insideRoom?-.95:.95),room.position.z),.55)
    }
    const worker=point(room.survivor.x,room.survivor.z,room.survivor.y+1.15)
    row('rescue',f.survivorRescued,'use',['确认许工安全','Check on Xu'],['进入维修室，面对许工按 E。','Enter the room, face Xu and press E.'],worker)
    row('testimony',f.testimonyHeard&&f.accessCredentialObtained,'dialogue',['听取证词','Hear Xu’s testimony'],['再次按 E 交谈，听完证词取得通行凭据。','Press E again and finish the conversation to get clearance.'],worker)
    row('corridor',f.chapter3Completed,'exit',['前往第七区控制廊道','Enter the Sector 7 corridor'],['携带凭据穿过西侧连接口。','Take your credentials through the west passage.'],crossing('six-to-control',-1),null,.45)
  } else if(chapter==='CH4') {
    const progress=' · '+(facts.cleared||0)+'/5'
    row('clear',f.blockadeInfectedCleared,'combat',['清理封锁区'+progress,'Clear the blockade'+progress],['沿廊道搜索，清除感染者才能解锁控制台。','Sweep the corridor. Clear the infected to unlock the console.'])
    row('console',f.gateOverrideStarted,'dialogue',['启动权限覆盖','Start the override'],['在控制台按 E 阅读 P-07，最后一页按 Enter。','Press E at the console to read P-07. Press Enter on the final page.'],CH4.console.target,CH4.console.approach,.65)
    row('defend',f.gateOverrideAccepted,'defend',['守住控制台'+countdown,'Hold the console'+countdown],['撑到权限覆盖完成。','Survive until the override completes.'])
    row('lift',f.gatePhysicallyOpen,'wait',['等待安全门开启','Wait for the gate'],['等待闸门升起。','Wait for the shutter to clear.'])
    row('gate',f.chapter4Completed,'exit',['通过安全门','Pass through the gate'],['进入第七区连接通路。','Follow the passage beyond the gate.'],CH4.sevenApproach.route[0],null,.65)
    row('berth7',f.chapter5Entered,'exit',['前往七号泊位','Reach Berth 7'],['沿廊道向东离开。','Follow the corridor east.'],crossing('control-to-seven',1),null,.45)
  } else if(chapter==='CH5') {
    if(facts.power==='UNSTABLE')row('stabilize',false,'wait',['等待供电稳定','Wait for stable power'],['中央电网正在启动。','The grid is coming online.'])
    row('power',f.power7Stable,'use',['恢复中央供电','Restore central power'],['在中央电源处按 E。','Press E at the central power switch.'],CH5_POWER_TARGET)
    row('confirm',f.warehouseInitializationStarted,'dialogue',['确认供电报告','Review the power report'],['阅读后确认继续。','Read and confirm the report.'])
    row('defend',f.warehouseUnlocked,'defend',['等待仓库解锁'+countdown,'Warehouse unlock'+countdown],['坚持到仓库解锁。','Hold out until the warehouse unlocks.'])
    row('lift',f.warehousePhysicallyOpen,'wait',['等待仓库门升起','Wait for the warehouse doors'],['留意门口。','Watch the entrances.'])
    row('authorize',fuel.controlAuthorized,'use',['取得工作艇授权','Authorize the workboat'],['进入仓库，按 E 使用控制机关。','Use the control panel inside the warehouse.'],facilities.control,approaches.control,.65)
    row('valve',fuel.fuelStarted,'use',['开启燃油阀','Open the fuel valve'],['前往码头，在阀门处按 E。','Press E at the valve on the quay.'],facilities.fuel,approaches.fuel,.65)
    const full=fuel.elapsed>=CH5_FUEL_SECONDS, pct=' · '+Math.floor((fuel.elapsed||0)/CH5_FUEL_SECONDS*100+1e-9)+'%'
    if(fuel.faultTriggered)row('repair',fuel.repaired,'use',['恢复旁路供电','Restore bypass power'],['在入口附近的维修柜按 E，恢复输送。','Press E at the repair cabinet by the entrance.'],facilities.repair,approaches.repair,.65)
    row('pump',full,'defend',['燃油输送中'+pct,'Pumping fuel'+pct],['坚守至燃油加满。','Hold out until the tank is full.'])
    row('access',facts.gate==='OPEN','wait',['等待登船口开放','Wait for the boarding gate'],['等待通道开放。','Wait for the access gate to clear.'])
    const at=facts.extraction
    row('board',f.chapter5Boarded,'exit',['登船离港','Board the workboat'],['走进登船口，按 E 离港。','Step inside the boarding gate and press E.'],at,point(28.75,20),.45)
    row('departure',f.campaignCompleted,'wait',['工作艇正在离港','Leaving the harbor'],['等待离港。','Stay aboard.'])
  }
  return {current:rows.find(r=>!r.done)||null,completed:rows.filter(r=>r.done)}
}

export function optionalLandmarks(facts,language) {
  const {chapter:{currentChapter:chapter,flags:f}}=facts
  const result=[],text=pair=>mapText(pair,language)
  function mark(id,kind,p,title,cooldown=0) {
    result.push({id,kind,position:pos(p),title:text(title),cooldown:Math.ceil(cooldown)})
  }
  const crate=['弹药补给','Ammo supply']
  if(chapter==='CH1'||chapter==='CH2') {
    if(f.corridorAccessOpen&&!facts.exitConsumed)mark('ch1.exit','supply',CH1.exitSupplies.position,['出口补给','Gate supplies'])
    if(chapter==='CH1'){
      mark('ch1.panel','facility',CH1.request,['求援面板','Call panel'])
      mark('ch1.generator','facility',CH1.power,['应急电源','Generator'])
      mark('ch1.warehouse','facility',CH1.warehouse.entrance,['仓库','Warehouse'])
      mark('ch1.gate','facility',CH1.gate,['维护门','Service gate'])
    }else for(const zone of CH2_SAFE_ZONES) {
      const spent=facts.safeRooms?.find(room=>room.id===zone.id)?.consumed
      mark(zone.id,'shelter',zone.position,[names[zone.id][0]+(spent?'':' · 补给'),names[zone.id][1]+(spent?'':' · Supplies')])
    }
  }else if(chapter==='CH3') {
    mark('ch3.room','facility',CH3.safeHouse.position,['维修室','Repair room'])
    for(const site of [...CH3_AMMO_SITES,CH3_EXIT_AMMO_SITE])if(!facts.ammo?.consumed.includes(site.id))
      mark(site.id,'supply',site.position,site.group&&facts.lockedGroups?.has(site.group)?['弹药 · 需清理区域','Ammo · Clear the area']:crate)
  }else if(chapter==='CH4'&&!f.chapter4Completed) {
    mark('ch4.console','facility',CH4.console.position,['安全门控制台','Gate console'])
    mark('ch4.ammo','supply',CH4.ammo.position,crate,facts.cooldown)
  }else if(chapter==='CH5'){
    mark('ch5.generator','facility',CH5_POWER_TARGET,['中央电源','Central power'])
    if(!facts.ammo?.consumed.includes(CH5_AMMO_SITE.id))mark(CH5_AMMO_SITE.id,'supply',CH5_AMMO_SITE.position,['入口补给','Entrance supplies'])
    for(const site of CH5_REUSABLE_AMMO_SITES)mark(site.id,'supply',site.position,crate,facts.stations?.find(s=>s.id===site.id)?.cooldownRemaining)
    if(f.warehousePhysicallyOpen)mark('ch5.control','facility',facts.facilities.control,['控制机关','Control panel'])
    if(facts.fuel?.controlAuthorized)mark('ch5.valve','facility',facts.facilities.fuel,['燃油阀','Fuel valve'])
    if(facts.fuel?.faultTriggered)mark('ch5.repair','facility',facts.facilities.repair,['维修柜','Repair cabinet'])
  }
  return result
}
