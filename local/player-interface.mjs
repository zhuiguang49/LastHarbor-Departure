// Extend the native menus. Preserve their own pointer-lock and focus behavior,
// as well as their volume, FOV, mouse sensitivity and full-screen controls.
import { SAVE_KEY } from './campaign-save.mjs'

const css=`
  .menu [data-harbor-ui][hidden],.menu [data-f="qnote"],.menu .row:has(#l-q){display:none!important}
  .menu .row.harbor-choice{grid-template-columns:minmax(0,1fr) minmax(9em,41%);align-items:center;padding:11px 0}
  .menu .harbor-choice label{letter-spacing:.05em;line-height:1.35}
  .menu .harbor-choice select{appearance:auto;min-width:0;padding:8px 10px;color:var(--bone);background:#111a1d;
    border:1px solid #556063;font:500 14px var(--f-label);cursor:pointer;color-scheme:dark}
  .menu .harbor-choice select:focus-visible{outline:2px solid var(--signal)}
  .menu .harbor-choice .toggle{justify-self:end}
  .menu .harbor-choice input{width:100%}
  .menu [data-harbor-ui] .panel-note{color:var(--bone-dim);letter-spacing:0;font:14px/1.55 var(--f-label);margin:10px 0}
  .menu .harbor-entry-note{font:500 13px/1.45 var(--f-mono);margin-top:12px;color:var(--bone-dim)}
  .menu .harbor-entry-note:empty{display:none}
  .menu .harbor-continue{border-color:var(--signal);color:var(--signal)}
  .menu .m-title{padding-top:calc(5.5vh + var(--sat,0px) + 68px)}
  .menu .m-title-main{overflow:auto;max-height:100%;padding:4px}
  .menu [data-s="paused"]{overflow:auto;max-height:92vh}
  .menu [data-s="paused"] .m-actions{gap:7px}
  .menu [data-s="paused"] .btn:not(.primary){min-height:38px}
  .menu .m-actions [data-harbor-replay],.menu .m-actions [data-harbor-replay-chapter2],.menu .m-actions [data-harbor-replay-chapter3],.menu .m-actions [data-harbor-replay-chapter4]{font-size:13px}
  .hud{zoom:var(--harbor-hud,1)}
  .comms .comms-t,.harbor-opening-body .comms .comms-t{font-size:var(--harbor-subtitles,19px);line-height:1.5}
  .harbor-high-contrast .comms .comms-t,.harbor-high-contrast .hud .h-obj-t{background:#070d0f;color:#fff;box-decoration-break:clone}
  .harbor-tip{position:absolute;left:max(20px,4vw);bottom:22%;max-width:min(37ch,50vw);border-left:2px solid var(--signal);
    background:linear-gradient(90deg,#071014ed,#07101477);padding:9px 15px;font:500 15px/1.5 var(--f-label);color:var(--bone);
    pointer-events:none;z-index:8;text-shadow:0 1px 3px #000}
  @media(max-height:620px){.menu .m-actions{gap:6px;margin-top:10px}.menu .btn:not(.primary){min-height:34px;padding:4px 12px}
    .menu [data-s="paused"] .m-h{font-size:32px}.menu .harbor-entry-note{font-size:12px}}
`
const scales=(lo,hi,step)=>Array.from({length:1+Math.round((hi-lo)/step)},(_,i)=>{
  const value=lo+step*i
  return [value/100,value+'%',value+'%']
})

export function installPlayerInterface(g,campaign,prefs,i18n,graphics) {
  const {getSettings,setSettings}=prefs
  const menu=g.game.menus.root,pane=menu.querySelector('[data-pane="settings"]')
  const style=document.createElement('style')
  style.textContent=css;document.head.append(style)
  const tr=(zh,en)=>getSettings().language==='en'?en:zh
  const bindings=[]
  function node(parent,tag,cls='',labels) {
    const el=document.createElement(tag)
    el.setAttribute('data-harbor-ui','')
    if(cls)el.className=cls
    if(labels)bindings.push(()=>{el.textContent=tr(...labels)})
    parent.append(el)
    return el
  }
  const first=node(pane,'div'),extra=node(pane,'div')
  pane.prepend(first)
  const oldQuality=menu.querySelector('#l-q').closest('.row')
  oldQuality.hidden=true
  function setting(parent,key,zh,en,values) {
    const row=node(parent,'div','row harbor-choice')
    const label=node(row,'label','',[zh,en])
    const control=node(row,values?'select':'button',values?'':'toggle')
    control.id='harbor-'+key;label.htmlFor=control.id
    label.id=control.id+'-label'
    control.setAttribute('aria-labelledby',label.id)
    if (values) {
      for (const [value,cn,eng] of values)node(control,'option','',[cn,eng]).value=String(value)
      control.onchange=()=>setSettings({[key]:values.find(v=>String(v[0])===control.value)[0]})
      bindings.push(()=>{control.value=String(getSettings()[key])})
    } else {
      node(control,'i')
      const name=node(control,'span')
      control.onclick=()=>setSettings({[key]:!getSettings()[key]})
      bindings.push(()=>{
        const on=getSettings()[key]
        control.setAttribute('aria-pressed',String(on))
        name.textContent=on?tr('开启','On'):tr('关闭','Off')
      })
    }
  }
  setting(first,'language','界面与字幕','Language',[['zh-CN','简体中文','Chinese (Simplified)'],['en','English','English']])
  setting(first,'quality','画面质量','Graphics',[['auto','自动','Auto'],['low','低','Low'],['medium','中','Medium'],['high','高','High']])
  setting(first,'fps','自动画质目标','Auto target',[[60,'60 FPS','60 FPS'],[30,'30 FPS','30 FPS']])
  node(first,'p','panel-note',['切换画质后，纹理和湿地遮罩分辨率在下次载入时更新。','Texture and wet ground mask resolution change on the next load.'])
  const storageNote=node(first,'p','panel-note',['设置仅在本次游戏中有效。','Settings are available for this session only.'])
  storageNote.hidden=true
  node(extra,'h3','',['导航与提示','Navigation'])
  setting(extra,'navigation','导航辅助','Guidance',[['standard','标准','Standard'],['assisted','辅助','Assisted'],['immersive','沉浸','Immersive']])
  setting(extra,'minimap','小地图','Minimap')
  setting(extra,'zoom','小地图缩放','Minimap zoom',scales(50,200,25))
  setting(extra,'tips','场景提示','Contextual tips')
  node(extra,'h3','',['显示与舒适度','Display & comfort'])
  setting(extra,'hudScale','界面比例','HUD size',scales(80,130,10))
  setting(extra,'subtitleSize','字幕大小','Subtitle size',[15,17,19,21,24,28].map(n=>[n,n+' px',n+' px']))
  setting(extra,'contrast','高对比度字幕','High contrast text')
  setting(extra,'mouseLook','鼠标视角','Mouse look',[['auto','自动','Auto'],['capture','捕获鼠标','Capture'],['free','自由光标','Free cursor']])
  setting(extra,'bob','行走晃动','Head bob')
  setting(extra,'shake','镜头震动','Camera shake')
  setting(extra,'reducedFlashes','减少故障闪烁','Reduce flashing')
  node(extra,'h3','',['高级画面设置','Advanced graphics'])
  setting(extra,'renderScale','预设渲染比例乘数','Render scale multiplier',scales(60,125,5))
  setting(extra,'reflections','允许水面反射','Allow reflections')
  setting(extra,'shadows','允许动态阴影','Allow shadows')
  setting(extra,'rainScaling','降雨密度','Rain density',scales(25,100,25))
  setting(extra,'diagnostics','性能诊断 · F3','Diagnostics · F3')
  const download=node(extra,'button','btn small',['导出本地诊断记录','Export local report'])
  download.onclick=()=>graphics.exportReport()
  const controls=menu.querySelector('[data-pane="controls"] .keys')
  for(const [cn,en,key] of [['战术地图','Tactical map','M'],['切换小地图','Toggle minimap','N'],['缩放小地图','Minimap zoom','[ / ]'],
    ['地图居中','Recenter map','Space'],['性能诊断','Diagnostics','F3']]) {
    const line=node(controls,'div')
    node(line,'dt','',[cn,en]);node(node(line,'dd'),'kbd').textContent=key
  }
  const title=menu.querySelector('[data-s="title"] .m-actions')
  // Settings already has Controls and About tabs. Story replay remains
  // available from Pause once a chapter is complete.
  for(const button of title.querySelectorAll('button')) {
    if(!['deploy','settings'].includes(button.dataset.act))button.remove()
  }
  const cover=title.closest('.m-title')
  cover.querySelector('.m-legend')?.remove()
  const premise=cover.querySelector('.m-premise')
  premise.dataset.harborUi=''
  bindings.push(()=>{premise.textContent=tr('七号泊位还有最后一艘船。天亮前，离开紫金港。','One boat remains at Berth 7. Leave Zijin Harbor before dawn.')})
  const resume=node(title,'button','btn harbor-continue',['继续上次行动','Continue'])
  resume.id='harbor-continue';title.prepend(resume)
  const note=node(title.parentElement,'p','harbor-entry-note')
  note.setAttribute('role','status')
  let save=campaign.readSave()
  function summary() {
    resume.hidden=save.status!=='ready'
    if(!resume.hidden) {
      const chapter=save.entry.state.currentChapter.slice(-1)
      note.textContent=tr(`第 ${chapter} 章起点`,`Chapter ${chapter} entry`)+'  /  '+new Date(save.savedAt).toLocaleString(getSettings().language)
    } else {
      note.textContent=save.status==='empty'?'':
        save.status==='unavailable'?tr('浏览器存储不可用。刷新后进度将丢失。','Storage unavailable. Reloading will lose progress.'):
        tr('无法读取本地存档。可以开始新游戏。','Save unavailable. You can start a new game.')
    }
  }
  window.addEventListener('storage',event=>{
    if ((event.key===SAVE_KEY || event.key===null) && g.game.state==='title') {save=campaign.readSave();summary()}
  })
  resume.onclick=async()=>{
    const result=campaign.continueGame()
    if(result===true)return
    if(!result){save=campaign.readSave();summary();return}
    resume.disabled=true
    note.textContent=tr('正在载入章节…','Loading chapter…')
    try {
      if(!await result){save=campaign.readSave();summary()}
    } catch(error) {
      note.textContent=tr('章节载入失败，请重试。','Chapter load failed. Please try again.')+' '+error.message
    } finally { resume.disabled=false }
  }
  // Capture before native pointer lock, audio and equipment reset.
  function newGameAllowed() {
    const current=campaign.readSave()
    return ['empty','unavailable'].includes(current.status) ||
      window.confirm(tr('开始新游戏将覆盖已保存的章节进度。确定继续？','Starting a new game will replace the saved chapter. Continue?'))
  }
  menu.addEventListener('click',event=>{
    if (event.target.closest('[data-act="deploy"],[data-act="restart"],[data-act="redeploy"]') && !newGameAllowed()) {
      event.preventDefault();event.stopImmediatePropagation()
    }
  },true)
  window.addEventListener('keydown',event=>{
    if(g.game.state==='title' && !g.game.menus.panelOpen && !window.__lastHarborNarrative.snapshot().active &&
       ['Enter','NumpadEnter'].includes(event.code) && event.target.tagName!=='BUTTON') {
      event.preventDefault();event.stopImmediatePropagation()
      if(!event.repeat)menu.querySelector('[data-act="deploy"]').click()
    }
  },true)
  // Free look is already explained in the pause menu. Keep one short
  // introduction, without repeating it on every resume or chapter handoff.
  let explainedLook=false
  const message=g.hud.message
  g.hud.message=function(value,seconds){
    if(value&&g.input.mode==='drag'&&value===g.input.describeMode?.()){
      if(explainedLook||!getSettings().tips||g.game.flow.manualDialogue)return
      explainedLook=true
      seconds=3
    }
    return message.call(this,value,seconds)
  }
  const tip=node(g.hud.root,'aside','harbor-tip')
  tip.hidden=true;tip.setAttribute('role','status')
  // Native interaction prompts and radio already own the tutorial. Only
  // surface a storage failure here, even when optional tips are disabled.
  let remaining=0
  g.events.on('campaign:save',({status})=>{
    remaining=status==='ready'?0:6
  })
  g.events.on('game:state',({state})=>{
    if(state!=='playing')tip.hidden=true
    if(state==='title'){save=campaign.readSave();summary()}
  })
  const hudUpdate=g.hud.update.bind(g.hud)
  g.hud.update=dt=>{
    hudUpdate(dt)
    if(g.game.state!=='playing'||!g.player.enabled||!g.player.alive||g.game.flow.manualDialogue) {
      tip.hidden=true;return
    }
    tip.hidden=remaining<=0
    if(remaining>0)remaining-=dt
  }
  function apply(keys=[],persistent=true) {
    const s=getSettings()
    g.harborTips=s.tips;g.harborBob=s.bob;g.harborShake=s.shake
    const root=document.documentElement
    root.style.setProperty('--harbor-hud',s.hudScale)
    root.style.setProperty('--harbor-subtitles',s.subtitleSize+'px')
    root.classList.toggle('harbor-high-contrast',s.contrast)
    if(keys.includes('language') && i18n.language!==s.language)i18n.setLanguage(s.language)
    if(keys.some(k=>['quality','fps','renderScale','reflections','shadows','rainScaling','diagnostics','mouseLook'].includes(k)))graphics.apply()
    for(const update of bindings)update()
    tip.textContent=tr('无法保存章节进度，请检查浏览器存储。','Could not save. Check browser storage.')
    storageNote.hidden=persistent
    summary()
  }
  prefs.subscribe(apply)
  window.addEventListener('storage',()=>{if(g.game.state==='title'){save=campaign.readSave();summary()}})
  window.addEventListener('blur',()=>{
    if(g.game.state==='playing' && !g.game.flow.manualDialogue && g.player.enabled)g.game.pause()
  })
  apply()
}
