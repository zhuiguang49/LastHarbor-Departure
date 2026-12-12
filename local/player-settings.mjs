export const SETTINGS_KEY='lastharbor.settings.v1'
const choices={mouseLook:['auto','capture','free'],language:['zh-CN','en'],quality:['auto','low','medium','high'],fps:[60,30],
  navigation:['standard','assisted','immersive']}
const ranges={renderScale:[.6,1.25],rainScaling:[.25,1],hudScale:[.8,1.3],subtitleSize:[15,28],zoom:[.5,2]}
export function normalizeSettings(value,language='zh-CN',reduced=false) {
  const settings={
    language:/^zh\b/i.test(language)?'zh-CN':'en',quality:'auto',mouseLook:'auto',fps:60,renderScale:1,reflections:true,shadows:true,rainScaling:1,
    diagnostics:false,navigation:'standard',minimap:true,zoom:1,tips:true,hudScale:1,subtitleSize:19,
    contrast:false,shake:!reduced,bob:!reduced,reducedFlashes:reduced
  }
  for(const key of Object.keys(settings)) {
    const v=value?.[key]
    if(choices[key]?.includes(v) || typeof v==='boolean' && typeof settings[key]==='boolean')settings[key]=v
    if(ranges[key] && Number.isFinite(v))settings[key]=Math.max(ranges[key][0],Math.min(ranges[key][1],v))
  }
  return settings
}
export function playerPreferences(language,reduced,storage=()=>localStorage) {
  let raw
  try {raw=JSON.parse(storage().getItem(SETTINGS_KEY))} catch {}
  const settings=normalizeSettings(raw,language,reduced)
  const listeners=new Set()
  function setSettings(patch) {
    const next=normalizeSettings({...settings,...patch},language,reduced)
    const changed=Object.keys(next).filter(key=>next[key]!==settings[key])
    if(!changed.length)return
    Object.assign(settings,next)
    let persistent=true
    try {storage().setItem(SETTINGS_KEY,JSON.stringify(settings))} catch {persistent=false}
    for(const callback of listeners)callback(changed,persistent)
  }
  return {getSettings:()=>settings,setSettings,subscribe(callback){listeners.add(callback);return ()=>listeners.delete(callback)}}
}
