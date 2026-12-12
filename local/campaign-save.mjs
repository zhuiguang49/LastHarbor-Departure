import { createCampaignState, applyCampaignEvent } from './campaign-state.mjs'
import { M1_WORLD, validCrossingHeight } from './campaign-layout.mjs'

export const SAVE_KEY = 'lastharbor.chapter'
const VERSION = 1
const invalid = () => { throw Error('Invalid chapter entry') }

// Replay the legal prefix instead of trusting arbitrary persisted flags, status
// or UI copy. Only the actual seam is resumable. In particular, CH2 may have
// crossed just before the maintenance door finished rising.
export function normalizeEntry(entry) {
  const {state, runtime} = entry || {}
  const index = M1_WORLD.sectors.findIndex(s=>s.chapterId===state?.currentChapter)
  const [x,y,z] = runtime?.player?.position || []
  const validHeight=validCrossingHeight(y)
  if (index<0 || state.status!=='active' || !state.flags || ![x,y,z].every(Number.isFinite) || !validHeight) invalid()
  if (index===0) {
    const spawn=M1_WORLD.spawn
    if (Math.hypot(x-spawn.x,y-spawn.y,z-spawn.z)>.01) invalid()
  } else {
    const b=M1_WORLD.links[index-1].bounds
    if (Math.abs(x-b.minX)>4 || z<b.minZ-4 || z>b.maxZ+4 ||
        (index%2===1 ? x>=b.minX : x<b.minX)) invalid()
  }
  const f=state.flags
  let canonical=createCampaignState()
  const emit=(type,data)=>{canonical=applyCampaignEvent(canonical,{type,...data})}
  const intro=id=>emit(`chapter${id}-intro-read`,{skipped:f[`chapter${id}IntroSkipped`]})
  if (index>=1) {
    for (const type of ['pistol-acquired','guard-requested','guard-scanning','guard-warning','guard-hostile']) emit(type)
    emit('ambush-resolved',{method:state.ambushResolution})
    emit('power-stable')
    for (const id of ['rifle','knife']) emit('equipment-acquired',{id})
    emit('supplies-acquired',{ammo:true,flashlight:true})
    if (f.corridorAccessOpen) emit('maintenance-open')
    emit('chapter2-crossed')
  }
  if (index>=2) {
    emit('blackbox-entered')
    intro(2)
    if (f.exitAmmoHintHandled) emit('exit-ammo-hint-handled')
    if (f.echoLaneEntered) emit('echo-lane-entered')
    if (f.safeRoomHintShown) emit('safe-room-hint-shown')
    for (const id of ['A','B','C']) if (f[`safe${id}Visited`]) emit(`safe-${id.toLowerCase()}-entered`)
    emit('berth6-entered')
    emit('chapter3-crossed')
  }
  if (index>=3) {
    intro(3)
    emit('sniper-threat-resolved',{method:state.sniperResolution})
    for (const type of ['worker-rescued','worker-testimony-completed','chapter3-exited','chapter4-crossed']) emit(type)
  }
  if (index===4) {
    intro(4)
    for (const type of ['ch4-infected-cleared','p07-read','gate-override-started','gate-override-accepted','chapter4-exited','chapter5-crossed']) emit(type)
  }
  if (state.currentChapter!==canonical.currentChapter || state.ambushResolution!==canonical.ambushResolution ||
    state.sniperResolution!==canonical.sniperResolution || Object.keys(f).length!==Object.keys(canonical.flags).length ||
    Object.keys(canonical.flags).some(key=>f[key]!==canonical.flags[key])) invalid()
  return {state:canonical,runtime}
}

// Accidental-corruption check only. The live world validates all physical
// captures again before the native reset can touch the current run.
function checksum(str) {
  let hash=2166136261
  for (let i=0;i<str.length;i++) hash=Math.imul(hash^str.charCodeAt(i),16777619)
  return (hash>>>0).toString(16)
}
export function createSaveStore(validateWorld, storage=()=>globalThis.localStorage, now=Date.now) {
  const verify=entry=>{
    const clean=normalizeEntry(entry)
    validateWorld(clean)
    return clean
  }
  function read() {
    let raw
    try {raw=storage().getItem(SAVE_KEY)} catch {return {status:'unavailable'}}
    if (raw==null) return {status:'empty'}
    try {
      if (raw.length>4_000_000) invalid()
      const {version,savedAt,entry,hash}=JSON.parse(raw)
      if (version!==VERSION) return {status:'incompatible'}
      if (!Number.isSafeInteger(savedAt) || savedAt<=0 || !Number.isFinite(+new Date(savedAt)) ||
        checksum(JSON.stringify([version,savedAt,entry]))!==hash) invalid()
      return {status:'ready',savedAt,entry:verify(entry)}
    } catch {return {status:'corrupt'}}
  }
  function write(source) {
    try {
      const entry=verify(JSON.parse(JSON.stringify(source))),savedAt=now(),version=VERSION
      const data=JSON.stringify({version,savedAt,entry,hash:checksum(JSON.stringify([version,savedAt,entry]))})
      if (data.length>4_000_000) invalid()
      // A single atomic setItem preserves the last valid entry on quota errors.
      storage().setItem(SAVE_KEY,data)
      return {status:'ready',savedAt,entry}
    } catch {return {status:'failed'}}
  }
  return {read,write}
}
