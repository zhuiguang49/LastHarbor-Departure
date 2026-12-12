import { mapText } from './campaign-objectives.mjs'

const styles=`
[data-harbor-map], [data-harbor-map] * {box-sizing:border-box}
[data-harbor-map][hidden], [data-harbor-map] [hidden],
[data-harbor-map-open] .menu, [data-harbor-map-open] [data-harbor-toolbar] {display:none!important}
.lh-mini {margin:0;position:absolute;top:16px;right:var(--gr);width:clamp(134px,22vh,194px);background:#0d1d23ee;border:1px solid #b5cbcb63;box-shadow:0 4px 20px #0005;pointer-events:none}
.lh-mini canvas {display:block;width:100%;aspect-ratio:1.2;height:auto;opacity:.98}
.lh-mini figcaption {font:600 11px/22px var(--f-mono);display:flex;justify-content:space-between;padding:0 7px;color:#f6f4ee;gap:8px;border-top:1px solid #b5cbcb44}
.lh-mini b {color:var(--signal);font-weight:600;flex-shrink:0}
.lh-mini span {white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lh-mini::before,.lh-mini::after {content:"";position:absolute;width:12px;height:3px;background:var(--signal);z-index:1}
.lh-mini::before {top:-1px;left:-1px}.lh-mini::after {right:-1px;bottom:-1px}
.lh-bearing {position:absolute;left:0;top:0;text-shadow:0 1px 4px #000;pointer-events:none}
.lh-bearing i {display:block;position:absolute;left:-6px;top:-6px;width:12px;height:12px;border:2px solid var(--signal);transform:rotate(45deg);box-shadow:0 0 3px #000;background:#15171670}
.lh-bearing i.edge {background:var(--signal);border:none;clip-path:polygon(50% 0,100% 100%,50% 72%,0 100%);transform:rotate(var(--angle))}
.lh-bearing span {position:absolute;width:92px;left:-46px;top:11px;text-align:center;font:600 12px/1 var(--f-mono)}
.lh-map {margin:0;padding:clamp(14px,3vw,52px);width:100%;height:100%;max-width:none;max-height:none;overflow:hidden;background:radial-gradient(ellipse at 48% 40%,#12222ae6,#0b0f12fa);color:var(--bone);border:none;font:15px/1.5 var(--f-label);user-select:none;outline:none}
.lh-map::backdrop {background:#0b0d0fc9}
.lh-map[open]{display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:16px}
.lh-map header,.lh-map footer,.lh-map nav {display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.lh-map header,.lh-map footer {justify-content:space-between}
.lh-map header strong {font:700 clamp(18px,2.2vw,32px)/1.2 var(--f-display);letter-spacing:.03em}
.lh-map header strong::before {content:"";display:inline-block;width:5px;height:.9em;background:var(--signal);margin-right:12px}
.lh-map button {border:1px solid #afc1c655;background:#202e34;color:var(--bone);padding:8px 14px;min-height:36px;font:600 14px/1.2 var(--f-label);cursor:pointer;outline-offset:3px}
.lh-map button:hover,.lh-map button:focus-visible {background:var(--signal);color:var(--ink);outline-color:var(--signal)}
.lh-map section {display:grid;grid-template-columns:minmax(0,1fr) clamp(225px,26vw,364px);border-block:1px solid #afc1c655}
.lh-map canvas {display:block;cursor:grab;width:100%;height:100%;min-width:0;min-height:0;touch-action:none;outline-offset:-3px}
.lh-map canvas:active {cursor:grabbing}
.lh-map canvas:focus {outline:1px solid #586f77;outline-offset:-1px}
.lh-map aside {background:linear-gradient(145deg,#192b30,#0d191e 65%);overflow:auto;padding:clamp(14px,2vw,30px);border-left:1px solid #afc1c655}
.lh-map h2,.lh-map h3,.lh-map p {margin:0}
.lh-map h2 {font:700 clamp(20px,2vw,28px)/1.24 var(--f-display);margin:6px 0 10px;color:var(--signal)}
.lh-map h3 {font:600 12px/1.45 var(--f-label);color:#aec1c6;text-transform:uppercase;letter-spacing:.13em}
.lh-map .lh-stat {margin:16px 0;color:#f3cf9d;border-left:2px solid var(--signal);padding:4px 10px;background:#ffbd570b;font:13px/1.5 var(--f-mono)}
.lh-map .lh-items {border-top:1px solid #a1b9be40;padding-top:18px;margin-top:20px}
.lh-map ul {list-style:none;padding:0;margin:8px 0 0;color:#d2d9d8;font-size:14px}
.lh-map li+li {margin-top:5px}
.lh-map footer {font:500 13px/1.3 var(--f-label);color:#adbdc1}
.lh-map footer span {color:#dbe4e7;margin-right:9px;white-space:nowrap;display:inline-block;padding-block:2px}
.lh-map b {font-weight:700;margin-right:5px}
.lh-map [data-kind=objective]{color:var(--signal)}
.lh-map [data-kind=shelter], .lh-map [data-kind=done]{color:#69e1ab}
.lh-map [data-kind=facility]{color:#b4cad6}
.lh-map [data-kind=supply]{color:#89ccff}
@media(max-width:900px),(max-height:620px) {
  .lh-map {padding:12px;font-size:14px}.lh-map[open]{gap:8px}.lh-map nav{gap:4px}.lh-map button{padding:6px 9px}
  .lh-map aside{padding:12px}.lh-map footer{font-size:12px}
}
@media(max-width:650px) {
  .lh-map section{grid-template-columns:1fr;grid-template-rows:minmax(0,2fr) minmax(0,1fr)}
  .lh-map header strong{font-size:16px}.lh-map footer p:last-child{display:none}.lh-mini{top:68px;width:120px}
}`

const marks={player:'▲',objective:'◆',facility:'●',shelter:'⌂',supply:'✚',fog:'▧',done:'✓',next:'○'}
export function createMapUI(g) {
  const doc=g.hud.root.ownerDocument
  const style=doc.createElement('style');style.textContent=styles;doc.head.append(style)
  function element(name,css,parent) {
    const el=doc.createElement(name)
    if(css)el.className=css
    parent.append(el)
    return el
  }
  const hud=element('div','',g.hud.root)
  hud.dataset.harborMap='';hud.hidden=true
  const mini=element('figure','lh-mini',hud)
  const preview=element('canvas','',mini)
  const caption=element('figcaption','',mini)
  const region=element('span','',caption),key=element('b','',caption)
  const bearing=element('div','lh-bearing',hud),arrow=element('i','',bearing),range=element('span','',bearing)
  const panel=element('dialog','lh-map',doc.body);panel.dataset.harborMap=''
  const header=element('header','',panel),heading=element('strong','',header)
  const nav=element('nav','',header)
  function button(){const el=element('button','',nav);el.type='button';return el}
  const minus=button(),plus=button(),reset=button(),exit=button()
  const section=element('section','',panel),canvas=element('canvas','',section)
  canvas.tabIndex=0
  const aside=element('aside','',section),footer=element('footer','',panel)
  aside.tabIndex=0
  const legend=element('p','',footer),help=element('p','',footer)
  function entry(parent,tag,kind,title){
    const row=element(tag,'',parent),mark=element('b','',row)
    mark.dataset.kind=kind;mark.textContent=marks[kind];mark.setAttribute('aria-hidden','true')
    row.append(title)
  }
  let locale
  function localize(language) {
    if(language===locale)return
    locale=language
    const t=(zh,en)=>mapText([zh,en],language)
    panel.setAttribute('aria-label',t('战术地图','Tactical map'))
    panel.lang=language
    preview.setAttribute('aria-label',t('小地图','Minimap'))
    canvas.setAttribute('aria-label',t('港区地图 · 方向键平移','Harbor map · Pan with arrow keys'))
    nav.setAttribute('aria-label',t('地图控制','Map controls'))
    key.textContent=t('M 地图','M MAP')
    minus.textContent='−';plus.textContent='+'
    minus.setAttribute('aria-label',t('缩小','Zoom out'));plus.setAttribute('aria-label',t('放大','Zoom in'))
    reset.textContent=t('定位 · 空格','Recenter · Space');exit.textContent=t('关闭 · M','Close · M')
    help.textContent=t('拖动平移 · 滚轮缩放 · Esc 返回','Drag to pan · Scroll to zoom · Esc to return')
    legend.replaceChildren()
    for(const [kind,zh,en] of [['player','当前位置','You'],['objective','目标','Objective'],['facility','设施','Facility'],['supply','补给','Supply'],['shelter','避难','Shelter'],['fog','未探索','Unexplored']])entry(legend,'span',kind,t(zh,en))
  }
  function log({language,chapter,location,objective,landmarks,completed,straight}) {
    const t=(zh,en)=>mapText([zh,en],language)
    localize(language)
    heading.textContent=chapter+'   /   '+location.name
    aside.replaceChildren()
    function list(title,items){
      if(!items.length)return
      const div=element('div','lh-items',aside)
      element('h3','',div).textContent=title
      const ul=element('ul','',div)
      for(const item of items)entry(ul,'li',item.kind,item.title)
    }
    if(objective){
      element('h3','',aside).textContent=t('当前任务','Current objective')
      element('h2','',aside).textContent=objective.title
      element('p','',aside).textContent=objective.detail
      if(objective.target){
        element('p','lh-stat',aside).textContent=t('直线距离 ','Direct distance ')+Math.round(straight)+' m'
      }
      if(objective.subtasks)list(t('所需装备','Required gear'),objective.subtasks.map(item=>({...item,kind:item.done?'done':'next'})))
    }
    list(t('附近可选地点','Nearby · Optional'),landmarks.filter(m=>m.kind!=='facility').map(item=>({...item,
      title:item.title+' · '+Math.round(item.distance)+' m'+(item.cooldown?' · '+item.cooldown+' s':'')})))
    list(t('本章已完成','Completed this chapter'),completed.map(item=>({...item,kind:'done'})).reverse())
    aside.scrollTop=0
  }
  return {hud,mini,preview,region,bearing,arrow,range,panel,canvas,aside,minus,plus,reset,exit,log,localize,
    dispose(){panel.remove();hud.remove();style.remove()}}
}
