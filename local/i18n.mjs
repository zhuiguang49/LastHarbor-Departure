import { story } from './i18n-story.mjs'
import { ui } from './i18n-ui.mjs'
import { campaign, signs, systems } from './i18n-campaign.mjs'

export const dictionary = Object.freeze({...ui, ...campaign, ...signs, ...systems, ...story})
const bySource = new Map(Object.values(dictionary))
const han = /\p{Script=Han}/u
const localized = /[\p{Script=Han}：。]/u
const number = /^(\d+)\s*米$/
const prompt = /^按住 (E|Y|交互) · (.+)$/
const holds = new Set(['切断清除单位巡逻回路','恢复应急供电','开启维护门'])

// Only presentation text passes through here. Never feed these results into
// the director, objective tracker, interactions, checkpoints or event stream.
function format(text) {
  let m
  if ((m = text.match(/^中继 (.+)$/))) return 'Relay ' + m[1]
  if ((m = text.match(/^七号泊位废物 (\d+)$/))) return '07 Waste ' + m[1]
  if ((m = text.match(/^批次 (.+)$/))) return 'Batch ' + m[1]
  if ((m = text.match(/^货位 (.+)$/))) return 'Bay ' + m[1]
  if ((m = text.match(/^检修 (.+)$/))) return 'Service ' + m[1]
  if ((m = text.match(number))) return m[1] + ' m'
  if ((m = text.match(prompt))) {
    const action = english(m[2])
    // Native UI prefixes every prompt with Hold even on single-press actions.
    const hold = holds.has(m[2])
    return (hold ? 'Hold ' + english(m[1]) + ' · ' : '') + action
  }
  if ((m = text.match(/^E — (.+)$/))) return 'E — ' + english(m[1])
  if ((m = text.match(/^拾取(.+)$/))) return 'Pick up ' + english(m[1])
  if ((m = text.match(/^已取得(.+) · 1 主武器 \/ 2 手枪 \/ 3 刀( · 左键轻击)?$/))) return english(m[1]) + ' acquired · 1 rifle / 2 pistol / 3 knife' + (m[2] ? ' · LMB strike' : '')
  if ((m = text.match(/^前往五号仓库深处 · 领取(.+)$/))) return 'Warehouse 5 · Collect ' + m[1].split('、').map(english).join(', ') + ' in the back'
  if ((m = text.match(/^补给恢复中：([0-9]+)s$/))) return 'Resupply in ' + m[1] + 's'
  if ((m = text.match(/^(补给恢复中|弹药补给冷却) · ([0-9]+)秒$/))) return 'Resupply in ' + m[2] + 's'
  if ((m = text.match(/^弹药补给 · (.+)$/))) return 'Ammo · ' + english(m[1])
  if ((m = text.match(/^(.+) \/ 独立电池$/))) return english(m[1]) + ' / Battery'
  if ((m = text.match(/^P12 \+(\d+) · 已持步枪补满 · 一次领取$/))) return 'P12 +' + m[1] + ' · Rifle refill · Once'
  if ((m = text.match(/^(控制台锁定 · )?清除封锁区感染者：(\d+)\/5( · 前往安全门控制台)?$/))) {
    return (m[1] ? 'Console locked · ' : '') + 'Clear infected ' + m[2] + '/5' + (m[3] ? ' · Go to gate console' : '')
  }
  if ((m = text.match(/^控制台锁定 · 尚有 (\d+) 只感染者$/))) return 'Console locked · ' + m[1] + ' infected left'
  if ((m = text.match(/^权限覆盖：(\d+) 秒 · (\d+)%$/))) return 'Override · ' + m[1] + 's · ' + m[2] + '%'
  if ((m = text.match(/^仓库安全联锁初始化：剩余(\d+)s$/))) return 'Warehouse self-test · ' + m[1] + 's left'
  if ((m = text.match(/^燃油输送(中 ·)? (\d+)%$/))) return 'Fuel transfer · ' + m[2] + '%'
  if ((m = text.match(/^离港联锁未就绪：(.+)$/))) return 'Required · ' + m[1].split('、').map(english).join(', ')
  if ((m = text.match(/^(.+)：应急母线无稳定电力$/))) return english(m[1]) + ' · Emergency power unstable'
  if ((m = text.match(/^发现敌情 · (.+)$/))) return 'Enemy spotted · ' + english(m[1])
  if ((m = text.match(/^已根据设备自动选择画质（(.+)），运行不流畅时可降低画质。$/))) return 'Auto selected ' + english(m[1]) + '. Lower quality if the game stutters.'
  if ((m = text.match(/^(末港启动失败：|章节加载失败：)([\s\S]+)$/))) return english(m[1]) + m[2]
  if ((m = text.match(/^抵达 · (\d+ \/ \d+)$/))) return 'Arrival · ' + m[1]
  if ((m = text.match(/^继续(第.章) · Enter$/))) return 'Continue ' + english(m[1]) + ' · Enter'
  if ((m = text.match(/^(.+)报幕 · 手动翻页$/))) return english(m[1]) + ' · Manual pages'
  if ((m = text.match(/^跳过(.+)报幕 · Esc$/))) return 'Skip ' + english(m[1]) + ' · Esc'
  if ((m = text.match(/^(.+) · Enter$/))) return english(m[1]) + ' · Enter'
  if ((m = text.match(/^← \/ → 或 Space 翻页 · 最后一页按 Enter (.+) · Esc 跳过报幕$/))) {
    const action = m[1].startsWith('继续第') ? 'Continue ' + english(m[1].slice(2)) :
      m[1] === '开始行动' ? 'Begin' : english(m[1])
    return '← / → or Space to turn pages · Last page Enter — ' + action + ' · Esc to skip'
  }
  if ((m = text.match(/^← \/ → 或 Space 翻页 · Esc 跳至末页 · 最后一页按 Enter (.+)$/))) {
    return '← / → or Space to turn pages · Esc to last page · Enter — ' + english(m[1])
  }
  return text
}

export function english(text) {
  if (typeof text !== 'string' || !localized.test(text)) return text
  const exact = bySource.get(text)
  if (exact !== undefined) return exact
  const trimmed = text.trim()
  return trimmed === text ? format(text) : text.replace(trimmed, () => english(trimmed))
}

export function translate(key, language) {
  if (!Object.hasOwn(dictionary, key)) throw Error('Unknown translation key ' + key)
  return dictionary[key][language === 'en' ? 1 : 0]
}

const ignore = 'style,script,template,noscript,[data-harbor-ui],[data-harbor-map]'
const attrs = ['aria-label', 'aria-description', 'alt', 'title', 'placeholder']

// Legacy menu and card builders retain ownership of markup, event handlers,
// focus and node identity. Remember the source of each changed leaf so that
// switching languages never reverse-translates ambiguous English phrases.
function presentation(doc, initial, roots, reveals = new WeakMap()) {
  let language = initial
  const history = new WeakMap()
  const missing = new Set()
  function adapt(node, attr) {
    const current = attr ? node.getAttribute(attr) : node.data
    if (!current || (!localized.test(current) && !history.has(node))) return
    const fields = history.get(node) || new Map()
    const prior = fields.get(attr)
    const source = prior && current === prior.display ? prior.source : current
    if (!localized.test(source)) { fields.delete(attr); return }
    const owner = attr ? node : node.parentElement
    if (!owner || owner.closest(ignore)) return
    const isToggle = source === '关闭' && owner.closest('.toggle')
    // The native keycap already shows the button for single-press actions.
    const action = source.match(prompt)?.[2]
    const chinese = action && !holds.has(action) ? action : source
    const display = language === 'en' ? (isToggle ? 'Off' : english(source)) : chinese
    if (language === 'en' && han.test(display) && missing.size < 100) missing.add(source)
    fields.set(attr, {source, display})
    history.set(node, fields)
    if (current === display) return
    if (attr) node.setAttribute(attr, display)
    else node.data = display
  }
  function apply(node) {
    if (node.nodeType === 3) {
      const typed = reveals.get(node.parentElement)
      if (!typed || typed.display !== node.data) adapt(node)
    } else if (node.nodeType === 1 && !node.matches(ignore)) {
      for (const attr of attrs) if (node.hasAttribute(attr)) adapt(node, attr)
      for (const child of node.childNodes) apply(child)
    }
  }
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'childList') {
        for (const node of record.addedNodes) if (node.isConnected) apply(node)
      } else if (record.type === 'characterData') apply(record.target)
      else adapt(record.target, record.attributeName)
    }
  })
  const refresh = next => {
    language = next
    doc.documentElement.lang = language
    for (const root of roots) apply(root)
  }
  refresh(initial)
  for (const root of roots) observer.observe(root, {childList:true, subtree:true, characterData:true, attributeFilter:attrs})
  return {refresh, missing, dispose:()=>observer.disconnect()}
}

let boot
export function installBootI18n(language) {
  boot?.dispose()
  // The inline language switch can already have translated the tab caption.
  // Re-establish the source text before the reversible DOM adapter takes over.
  if (document.title===translate('boot.title','en'))document.title=translate('boot.title','zh-CN')
  boot = presentation(document, language, [document.querySelector('title'), document.querySelector('#boot')].filter(Boolean))
  return boot
}

// A label's geometry, orientation and material identity are stable. Only its
// texture changes. Both textures are cached and owned by the native factory.
function registerSigns(mats, readLanguage) {
  const labels = new Map(), original = mats.label
  function sync(material, entry) {
    if (readLanguage() === 'en') {
      entry.en ??= original.call(mats,entry.text,entry.options).material.map
      material.map = entry.en
    } else material.map = entry.zh
  }
  function register(source, options, result) {
    if (result?.material?.map && !labels.has(result.material) && han.test(source)) {
      const text = english(source)
      if (text !== source) {
        const entry = {text, options, zh:result.material.map}
        labels.set(result.material, entry)
        sync(result.material, entry)
      }
    }
    return result
  }
  // Stop native pre-install collection before creating English textures.
  const pending = original.harborPending || []
  original.harborPending = null
  for (const row of pending) register(...row)
  function label(source, options) {
    return register(source, options, original.call(this, source, options))
  }
  mats.label = label
  return {
    refresh() { for (const [material, entry] of labels) sync(material, entry) },
    get count() { return labels.size },
    dispose() {
      if (mats.label === label) mats.label = original
      for (const [material, entry] of labels) material.map = entry.zh
      labels.clear()
    },
  }
}

// The same canvas is reused on a language switch. Each prop owns its own
// texture and can release the redraw hook independently via texture.dispose().
const painters = new WeakMap()
export function bindLocalizedTexture(g, texture, paint) {
  const register = painters.get(g)
  if (register) register(texture, paint)
  else paint(key => translate(key, 'zh-CN'))
}

export function installI18n(g, initial = 'zh-CN') {
  boot?.refresh('zh-CN')
  boot?.dispose()
  boot = null
  const doc = g.game.menus.root.ownerDocument, view = doc.defaultView
  if (view.__lastHarborI18n) return view.__lastHarborI18n
  let language = initial === 'en' ? 'en' : 'zh-CN'
  const reveals = new WeakMap()
  const surfaces = new Map()
  painters.set(g, (texture, paint) => {
    function redraw() {
      paint(key => translate(key, language))
      texture.needsUpdate = true
    }
    function detach() {
      surfaces.delete(redraw)
      texture.removeEventListener('dispose', detach)
    }
    redraw()
    surfaces.set(redraw, detach)
    texture.addEventListener('dispose', detach)
  })
  const labels = registerSigns(g.mats, () => language)
  const style = doc.createElement('style')
  style.textContent = `
    html:lang(en) .menu .m-word { font-size:clamp(38px,7vw,120px)!important; letter-spacing:0!important; text-transform:uppercase; line-height:.95!important; }
    html:lang(en) .m-subtitle { font-size:.37em; letter-spacing:.25em; line-height:1.5; margin-top:.2em; }
    html:lang(en) .m-title-main { max-height:100%; overflow:auto; }
    html:lang(en) .m-title-main .m-premise { max-width:43ch; font-size:clamp(15px,1.28vw,19px); line-height:1.45; }
    html:lang(en) .m-legend > div { gap:12px; letter-spacing:.045em; }
    html:lang(en) .m-eyebrow > span:nth-child(2) { display:none; }
    @media(min-width:1180px) and (min-height:600px){
      html:lang(en) .m-legend { display:grid; grid-template-columns:repeat(3,max-content); gap:12px 22px; text-align:left; }
      html:lang(en) .m-legend > div:not(.lg-touch) { display:contents; }
      html:lang(en) .m-legend > .lg-touch { grid-column:1/-1; max-width:35vw; flex-wrap:wrap; }
      html:lang(en) .m-legend span { font:500 12px/1.4 var(--f-label); letter-spacing:.05em; }
    }
    html:lang(en) .m-actions .btn { padding-inline:16px; line-height:1.2; letter-spacing:.09em; }
    html:lang(en) .m-h, html:lang(en) .m-rating b { font-size:clamp(24px,6vw,37px)!important; white-space:normal; letter-spacing:.02em; line-height:1.1!important; }
    html:lang(en) .m-rating b { font-size:24px!important; text-transform:none; }
    html:lang(en) .h-obj-t, html:lang(en) .h-msg, html:lang(en) .h-plabel { text-transform:none; letter-spacing:.015em; line-height:1.35; }
    html:lang(en) .h-msg { font:500 15px/1.4 var(--f-label); width:max-content; max-width:min(600px,74vw); }
    html:lang(en) .h-plabel { white-space:normal; max-width:min(60vw,480px); }
    html:lang(en) .harbor-opening-body .comms-t { text-transform:none; letter-spacing:normal; overflow-wrap:anywhere; }
    html:lang(en) .harbor-opening-body .btn { letter-spacing:.05em; line-height:1.3; }
    html:lang(en) .panel .tab { letter-spacing:.04em; padding-inline:9px; }

  `
  doc.head.append(style)
  const dom = presentation(doc, language, [doc.querySelector('title'),doc.body].filter(Boolean), reveals)
  function reveal(element, text, count) {
    const line = language === 'en' ? english(text) : text
    if (language === 'en' && han.test(line) && dom.missing.size < 100) dom.missing.add(text)
    const display = line.slice(0, Math.ceil(count * line.length / Math.max(1, text.length)))
    reveals.set(element, {text, count, display})
    return display
  }
  function setLanguage(next) {
    if (next !== 'zh-CN' && next !== 'en') throw Error('Unsupported locale ' + next)
    language = next
    for (const element of doc.querySelectorAll('.h-obj-t, .comms-t')) {
      const last = reveals.get(element)
      if (last && element.textContent === last.display && !element.closest('.harbor-opening-dialog')) {
        element.textContent = reveal(element, last.text, last.count)
      }
    }
    dom.refresh(language)
    labels.refresh()
    for (const redraw of surfaces.keys()) redraw()
  }
  const api = {
    get language(){ return language },
    t:source=>language === 'en' ? english(source) : source,
    translate:key=>translate(key,language),
    setLanguage, reveal,
    snapshot:()=>({language, missing:[...dom.missing], signs:labels.count, surfaces:surfaces.size}),
    dispose() {
      setLanguage('zh-CN')
      for (const detach of surfaces.values()) detach()
      painters.delete(g)
      dom.dispose()
      labels.dispose()
      style.remove()
      if (view.__lastHarborI18n === api) delete view.__lastHarborI18n
    },
  }
  view.__lastHarborI18n = api
  return api
}
