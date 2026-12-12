import { bootQuality, PRESETS } from './graphics-presets.mjs'

// Local edits on verified AST nodes. The release has its own frame-time
// governor, while developer entries keep their original quality policy.
export function graphicsAdapters(code, edits) {
  const matched = new Set()
  function patch(node, name, before, after) {
    if (matched.has(name) || code.slice(node.start,node.end) !== before) throw Error('Graphics boundary changed: ' + name)
    matched.add(name)
    edits.push({ name:'graphics.' + name, start:node.start, end:node.end, value:after })
  }
  function visit(node, scope) {
    if (scope === 'd3' && node.type === 'FunctionDeclaration') {
      const source = code.slice(node.start,node.end)
      patch(node, 'collisionCandidates',source,spatialAdapter(source))
    }
    // Three r180 has initTexture but no public equivalent for vertex buffers.
    // Register disposal with WebGLGeometries and use the renderer's existing
    // WebGLAttributes cache. Do not bind an index buffer (part of VAO state),
    // mark a skeleton as updated, draw a frame or compile an unrelated pass.
    if (node.type === 'AssignmentExpression' && node.left.property?.name === 'initRenderTarget') {
      const before = 'this.initRenderTarget=function(de){J.get(de).__webglFramebuffer===void 0&&oe.setupRenderTarget(de)}'
      patch(node,'staticAttribute',before,
        'this.harborInitAttribute=(mesh,attr)=>{if(R.get(attr))return false;I.get(mesh,mesh.geometry);R.update(attr,B.ARRAY_BUFFER);return true},'+before)
    }
    // Opt-in narrow tests run after Three's usual sphere check. Static
    // instances and animated poses provide their own conservative bounds.
    if (node.type === 'ClassMethod' && node.key?.name === 'intersectsObject') {
      const result = node.body.body.at(-1)
      if (result.type === 'ReturnStatement' && code.slice(result.start,result.end) === 'return this.intersectsSphere(f0)')
        patch(result,'viewBounds','return this.intersectsSphere(f0)',
          'return this.intersectsSphere(f0)&&(!e.harborIntersects||e.harborIntersects(this))')
    }
    if (scope === 'v' && node.type === 'IfStatement' && code.slice(node.test.start,node.test.end) === '!d.enabled||b<=0') {
      patch(node.test,'planarReceiver','!d.enabled||b<=0','!d.enabled||b<=0||d.harborVisible?.(y)===false')
    }
    // Avoid two fullscreen passes when neither depth effect is enabled.
    // Motion blur still needs the native scene attachment as its input.
    if (scope === 'P') {
      const composite = '(!ve.managed||ve.ao||ve.volSteps>0||ve.motionBlur)'
      if (node.type === 'CallExpression' && node.callee?.name === 'l') {
        const before = code.slice(node.start,node.end)
        if (before === 'l(S,y.depthHalf)') patch(node,'halfDepth',before,composite + '&&' + before)
        if (before === 'l(U,y.scene)') patch(node,'composite',before,composite + '&&' + before)
      }
      if (node.type === 'VariableDeclarator' && node.id?.name === 'xe' && node.init &&
          code.slice(node.init.start,node.init.end) === 'y.scene.texture') {
        patch(node.init,'gradeInput','y.scene.texture',composite + '?y.scene.texture:oe.texture')
      }
      // The native grade also reads the bloom pyramid for peripheral softness.
      // Don't sample an unallocated or previous-chapter blur when bloom is off.
      if (node.type === 'AssignmentExpression' && code.slice(node.start,node.end) === 'be.tScene.value=xe') {
        patch(node,'blurInput','be.tScene.value=xe',
          '(be.tScene.value=xe,be.tBlur.value=ve.bloom?y.down[1].texture:xe,be.tBloom.value=ve.bloom?y.up[0].texture:xe,be.tStreak.value=ve.bloom?y.streakB.texture:xe)')
      }
    }
    if (scope === 'QC' && node.type === 'ObjectProperty' && node.key?.name === 'quality') {
      const before = 'zy(i.q||(i.shot?"test":""))'
      const boot = '(' + bootQuality.toString() + ')(i,' + JSON.stringify(PRESETS) + ')'
      patch(node.value, 'initial', before, '(i.entry==="campaign-m5-c"&&!i.shot?' + boot + ':' + before + ')')
    }
    if (scope === 'Hg' && node.type === 'ObjectProperty' && node.key?.name === 'enabled') {
      const before = '!(e.shot||e.show||e.dynres==="0")'
      patch(node.value, 'governor', before, '!i.quality.managed&&' + before)
    }
    if (scope === 'Hg' && node.type === 'VariableDeclarator' && node.id?.name === 'X' &&
      code.slice(node.init?.start,node.init?.end).startsWith('Math.min(window.devicePixelRatio')) {
      patch(node.init, 'outputPixels', 'Math.min(window.devicePixelRatio||1,2)',
        'Math.min(window.devicePixelRatio||1,i.quality.dprCap||2,Math.sqrt((i.quality.pixelLimit||Infinity)/(ie*F)))')
    }
    if (scope === 'j' && node.type === 'BinaryExpression' && code.slice(node.start,node.end) === '(T&1)===0') {
      patch(node, 'shadowCadence', '(T&1)===0', 'T%(i.quality.shadowInterval||2)===0')
    }
    if (scope === 'r' && node.type === 'VariableDeclarator' && node.id?.name === 'g' && node.init &&
        code.slice(node.init.start,node.init.end) === 'performance.now()-v') {
      patch(node.init, 'bootTimings','performance.now()-v','((t.bootTimes??={})[h]=performance.now()-v)')
    }
  }
  function validate() {
    if (matched.size !== 13) throw Error('Missing graphics adapters: ' + [...matched].join(', '))
  }
  return { visit, validate }
}

// d3 owns the collision equations. Substitute only the source of the loops.
// A wall push can put the capsule in another cell part-way through a pass.
// In that case resume the complete ordered scan immediately after this box.
export function spatialAdapter(source) {
  const replacements = [
    ['return e.push(z),t=!0,z','return e.push(z),o.spatial?.invalidate(),t=!0,z'],
    ['e.splice(M,1),t=!0','e.splice(M,1),o.spatial?.invalidate(),t=!0'],
    ['build(){a()}','build(){o.spatial?.invalidate(true);a()}'],
    ['for(let F=0;F<e.length;F++){let X=e[F];if(X.playerOnly)',
      'for(let F=0,boxes=o.spatial?.ray(q,T,D,G,w)??e;F<boxes.length;F++){let X=boxes[F];if(X.playerOnly)'],
    ['for(let S=0;S<e.length;S++){let z=e[S];z.bulletOnly',
      'for(let S=0,boxes=o.spatial?.near(_,M,0)??e;S<boxes.length;S++){let z=boxes[S];z.bulletOnly'],
    ['for(let X=0;X<e.length;X++){let ne=e[X];if(ne.bulletOnly',
      'for(let X=0,boxes=o.spatial?.near(_.x,_.z,w)??e;X<boxes.length;X++){let ne=boxes[X];if(ne.bulletOnly'],
    ['F=!0,H.hitWall=!0}}if(!F)break',
      'F=!0,H.hitWall=!0;if(boxes!==e&&o.spatial.near(_.x,_.z,w)!==boxes){X=e.indexOf(ne);boxes=e}}}if(!F)break'],
    ['for(let K=0;K<e.length;K++){let ie=e[K];ie.bulletOnly',
      'for(let K=0,boxes=o.spatial?.near(_.x,_.z,C)??e;K<boxes.length;K++){let ie=boxes[K];ie.bulletOnly'],
  ]
  for (const [before,after] of replacements) {
    if (source.split(before).length !== 2) throw Error('Spatial adapter boundary changed: ' + before)
    source = source.replace(before,() => after)
  }
  return source
}
