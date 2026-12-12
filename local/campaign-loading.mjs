// A phase counts only when its actual dependencies resolve. Resource packs can
// decode in parallel, but nothing borrows them before the whole batch succeeds.
export async function loadPacks(loaders,progress=()=>{}) {
  const names=Object.keys(loaders)
  let completed=0
  const results=await Promise.allSettled(names.map(async name=>{
    const resource=await loaders[name]()
    progress(name,++completed,names.length)
    return resource
  }))
  const failure=results.findIndex(r=>r.status==='rejected')
  const dispose=()=>{for(const result of results)if(result.status==='fulfilled')result.value?.dispose?.()}
  if(failure>=0) {
    dispose()
    throw Error(names[failure]+' / '+results[failure].reason?.message,{cause:results[failure].reason})
  }
  return {...Object.fromEntries(names.map((name,i)=>[name,results[i].value])),dispose}
}

export function installLoading(preferences) {
  const text=(zh,en)=>preferences.getSettings().language==='en'?en:zh
  const root=document.getElementById('boot'),message=document.getElementById('boot-msg')
  const status={stage:'boot',completed:0,total:7,error:null}
  const report=patch=>{
    Object.assign(status,patch)
    window.__lastHarborGraphics?.loading({...status})
  }
  const progress=(name,count)=>{
    const names={
      modules:['载入港区','Harbor systems'],pickupTexture:['补给','Supplies'],asset:['角色','Characters'],
      bank:['环境音效','Sound bank'],chapter3Resources:['六号泊位','Berth 6'],chapter4Assets:['封锁区','Blockade'],
      ready:['准备就绪','Ready']
    }
    report({stage:name,completed:count})
    message.dataset.harborUi=''
    message.textContent=text(...names[name])+'   '+count+' / '+status.total
    document.getElementById('boot-fill').style.width=(count/status.total*100)+'%'
  }
  preferences.subscribe?.(keys=>{
    if(!keys.includes('language') || !document.documentElement.classList.contains('harbor-loading'))return
    if(status.stage==='error')fail(status.error)
    else if(status.stage!=='boot')progress(status.stage,status.completed)
  })
  function fail(error) {
    report({stage:'error',error:String(error)})
    window.__G?.game?.pause?.()
    document.documentElement.classList.add('harbor-loading')
    root.hidden=false
    root.style.cssText='display:flex;z-index:9999;pointer-events:auto'
    root.setAttribute('role','alert')
    message.dataset.harborUi=''
    message.style.cssText='white-space:normal;line-height:1.5;max-width:80vw;overflow-wrap:anywhere;letter-spacing:.03em'
    message.textContent=text('载入中断。请检查浏览器图形加速与网络，重新载入可返回已保存的章节起点。','Loading stopped. Check graphics acceleration and your connection. Reload to return to the last saved chapter.')+' '+error
    if(!document.getElementById('harbor-retry-load')) {
      const retry=document.createElement('button')
      retry.id='harbor-retry-load';retry.className='btn';retry.style.marginTop='20px'
      retry.onclick=()=>location.reload()
      root.append(retry);retry.focus()
    }
    document.getElementById('harbor-retry-load').textContent=text('重新载入','Reload')
  }
  window.addEventListener('unhandledrejection',event=>{
    if(document.documentElement.classList.contains('harbor-loading'))fail(event.reason)
  })
  window.addEventListener('error',event=>{
    if(document.documentElement.classList.contains('harbor-loading') && event.error)fail(event.error)
  })
  document.addEventListener('webglcontextlost',event=>{
    event.preventDefault()
    fail(text('WebGL 图形上下文已丢失。','WebGL context lost.'))
  },true)
  return {progress,report,fail}
}

// The repair model is unique to Berth 7. The validated capsule and all
// interactables exist at boot. Preload the visual at CH2 and warm battle
// programs during the later chapter cards, never on an active combat tick.
export function scheduleLaterChapters(g,campaign,repair,loading,frame=globalThis.requestAnimationFrame) {
  let warmed=false
  function preload() {
    return repair.preload().then(()=>loading.report({repair:'ready',error:null}))
  }
  function warm() {
    if(warmed)return
    campaign.chapter5.battle.warmup()
    warmed=true
    loading.report({warmup:'ready'})
  }
  g.events.on('campaign:objective',({type})=>{
    if(type==='chapter2-crossed')preload().catch(e=>loading.report({repair:'failed',error:String(e)}))
    if(type==='chapter4-exited' && !repair.loaded) {
      // Even an arbitrarily slow connection cannot reach a missing cabinet.
      // Hold the physical world at this seam. The player resumes manually.
      g.game.pause()
      const resume=g.game.menus.root.querySelector('[data-act="resume"]')
      resume.disabled=true
      const update=g.game.update
      g.game.update=()=>false
      preload().then(()=>{
        g.game.update=update
        resume.disabled=false
        resume.focus()
      },loading.fail)
    }
    if(type==='chapter4-crossed'||type==='chapter5-crossed'){
      if(!repair.loaded)preload().catch(loading.fail)
      // Run after the opening card is visible.
      frame(()=>frame(()=>{
        try {warm()}catch(error){loading.fail(error)}
      }))
    }
  })
  // A restored chapter bypasses its original crossing event.
  const chapter=campaign.readSave().entry?.state.currentChapter
  if(chapter && chapter!=='CH1')return preload().then(()=>{if(chapter==='CH4'||chapter==='CH5')warm()})
}
