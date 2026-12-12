// Read back the same frozen CH2 view with and without the optional visibility
// tests. Synchronous readback is for correctness only. Never time these frames.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { installCrossings } from './chapters-fixture.mjs'

const software=process.env.SOFTWARE_GL==='1'
const browser=await chromium.launch({
  ...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{channel:'chrome'}),
  args:software?['--disable-gpu-watchdog','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]
})
const errors=[]
try {
  const page=await browser.newPage({viewport:{width:512,height:288},locale:'zh-CN'})
  page.setDefaultTimeout(software?360000:90000)
  page.on('pageerror',error=>errors.push(error.message))
  await installCrossings(page)
  await page.goto(new URL('?q=low&dynres=0&seed=4207&dt=0.016666666666666666',
    process.env.LASTHARBOR_URL||'http://127.0.0.1:4181/').href)
  await page.waitForFunction(()=>window.__lastHarborMap && !document.documentElement.classList.contains('harbor-loading'))
  await page.evaluate(async()=>{
    await window.prepareCrossing(2)
    const g=window.__G
    g.player.reset({pos:new g.THREE.Vector3(-120.5,0,-275.5),yaw:Math.PI})
    g.player.enabled=true
    if(!window.__lastHarborNarrative.skip())throw Error('Missing CH2 card')
  })
  await page.waitForFunction(()=>window.__G.game.state==='playing' &&
    window.__lastHarborGraphics.snapshot().transitions.at(-1)?.chapter==='CH2')
  const report=await page.evaluate(async high=>{
    const g=window.__G,r=g.renderer,gl=r.getContext(),planar=g.ground.planar
    await new Promise(requestAnimationFrame)
    r.setAnimationLoop(null)
    const F=g.THREE.Frustum.prototype,original=F.intersectsObject,receiver=planar.harborVisible
    const samples=[]
    function sphereOnly(obj) {
      const test=obj.harborIntersects
      if(!test)return original.call(this,obj)
      obj.harborIntersects=null
      try{return original.call(this,obj)}finally{obj.harborIntersects=test}
    }
    function draw(enabled) {
      F.intersectsObject=enabled?original:sphereOnly
      planar.harborVisible=enabled?receiver:null
      r.shadowMap.needsUpdate=true
      g.render.frame(0)
      const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,pixels=new Uint8Array(w*h*4)
      gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
      if(gl.isContextLost() || !pixels.some((v,i)=>i%4!==3&&v>20))throw Error('Lost context or black frame')
      const {calls,tris}=g.render.stats()
      return {pixels,stats:{calls,tris,reflection:planar.active}}
    }
    try {
      const views=high?[['high',-120,0],['high',30,65]]:[
        ['low',180,0],['low',-120,0],['low',30,0],['medium',180,0],
        ['medium',-120,0],['medium',30,65],['medium',-120,-12]]
      for(const [quality,yaw,pitch] of views) {
        if(g.quality.name!==quality){
          const select=document.querySelector('#harbor-quality')
          select.value=quality
          select.dispatchEvent(new Event('change'))
        }
        if(g.quality.name!==quality)throw Error('Quality did not change')
        g.camera.position.set(-120.5,1.68,-275.5)
        g.camera.rotation.set(pitch*Math.PI/180,yaw*Math.PI/180,0,'YXZ')
        g.camera.updateMatrixWorld(true)
        draw(false) // warm targets and the shadow map used by the next reflection
        const a=draw(false),b=draw(true)
        let differences=0
        for(let i=0;i<a.pixels.length;i++)if(a.pixels[i]!==b.pixels[i])differences++
        samples.push({quality,yaw,pitch,before:a.stats,after:b.stats,differences})
      }
    } finally {
      F.intersectsObject=original
      planar.harborVisible=receiver
    }
    return {samples,collision:window.__lastHarborGraphics.snapshot().collision}
  },process.env.HARBOR_HIGH==='1')
  console.log(JSON.stringify(report))
  assert.deepEqual(errors,[])
  assert.ok(report.collision.valid)
  for(const {quality,pitch,before,after,differences} of report.samples){
    assert.equal(differences,0)
    assert.ok(after.calls<=before.calls && after.tris<=before.tris)
    assert.equal(after.reflection,quality!=='low' && pitch<65)
  }
  assert.ok(report.samples.some(({before,after})=>after.tris<before.tris))
} finally {
  await browser.close()
}
