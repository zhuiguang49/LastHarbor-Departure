import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { parse } from '@babel/parser'

// Run the real build adapter on the native input factory. No browser, build
// output, alternate input implementation or OS-specific detection is needed.
const html = readFileSync(new URL('../../几猫国产3A大作_V1-fable5.2.html', import.meta.url), 'utf8')
const code = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'))
const body = parse(code).program.body[0].expression.callee.body.body
const input = body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'v_')
const bindings = body.find(node => node.declarations?.some(d => d.id.name === 'h_'))
const build = readFileSync(new URL('./build-night.mjs', import.meta.url), 'utf8')
const declarations = parse(build, { sourceType:'module' }).program.body
const fn = name => declarations.find(node => node.type === 'FunctionDeclaration' && node.id.name === name)
const edit = fn('visit').body.body.find(node => node.consequent?.expression?.arguments?.[1]?.value === 'mouseMotion')
const snippet = node => build.slice(node.start, node.end)
const edits = []
runInNewContext([fn('campaignEdit'),fn('campaignTextEdit'),edit].map(snippet).join('\n'),
  { code, node:input, edits, campaignEdits:new Set() })
assert.equal(edits.length, 1)
const factory = code.slice(bindings.start, bindings.end) + edits[0].value + ';v_'

function fixture(entry = 'campaign-m5-c') {
  let now = 100
  const listeners = {}
  const addEventListener = (name, handler) => { listeners[name] = handler }
  const canvas = { addEventListener }
  const document = { addEventListener, getElementById:()=>null }
  const create = runInNewContext(factory, { addEventListener, document, innerWidth:1280, innerHeight:720,
    performance:{now:()=>now} })
  const input = create({ renderer:{domElement:canvas}, params:{entry}, events:{emit(){}} })
  input.setGameplay(true)
  return { input,
    lock(on = true) { document.pointerLockElement = on ? canvas : null; listeners.pointerlockchange() },
    wait(ms) { now += ms },
    move(movementX, movementY, clientX = 640) { listeners.mousemove({movementX, movementY, clientX, clientY:360}) },
  }
}

test('locked gameplay preserves the same total motion for combined and split packets', () => {
  const f = fixture()
  f.lock()
  f.wait(100)
  f.input.sensitivity = 1.5
  f.input.invertY = true
  f.move(450, -510)
  const combined = {...f.input.look}
  assert.equal(combined.dx, 450 * .0021 * 1.5)
  assert.equal(combined.dy, 510 * .0021 * 1.5)
  f.input.endFrame()
  assert.deepEqual({...f.input.look}, {dx:0,dy:0})
  f.move(225, -255)
  f.move(225, -255)
  assert.deepEqual({...f.input.look}, combined)
})

test('lock transition rejects one large recenter, but never suppresses ordinary movement', () => {
  const f = fixture()
  f.lock()
  f.move(0, 0)
  f.move(-640, 210)
  assert.deepEqual({...f.input.look}, {dx:0,dy:0})
  f.move(450, 25)
  assert.equal(f.input.look.dx, 450 * .0021)
  f.input.endFrame()
  f.lock(false)
  f.move(20, 10)
  assert.deepEqual({...f.input.look}, {dx:0,dy:0})
  f.lock()
  f.move(400, 10)
  f.move(401, -10)
  assert.equal(f.input.look.dx, 400 * .0021 + 401 * .0021)
  assert.equal(f.input.look.dy, 0)
})

test('free cursor retains edge turning and gameplay gates, with finite camera deltas', () => {
  const f = fixture()
  f.input.mode = 'drag'
  f.move(450, 80, 0)
  f.input.update(1/60)
  assert.equal(f.input.look.dx, 450 * .0021 - 2.4 / 60)
  assert.equal(f.input.look.dy, 80 * .0021)
  f.input.endFrame()
  f.move(Infinity, 15)
  f.input.setGameplay(false)
  f.move(30, 5)
  assert.deepEqual({...f.input.look}, {dx:0,dy:0})
})

test('legacy entries retain the original threshold', () => {
  const f = fixture('legacy-sandbox')
  f.lock()
  f.wait(100)
  f.move(401, 15)
  assert.deepEqual({...f.input.look}, {dx:0,dy:0})
})
