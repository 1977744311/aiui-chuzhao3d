import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createScene, createModel, material } from '../chuzhao3d.js'
import { depthBytes } from '../src/wasm-bytes.js'
import { createDepth } from '../src/depth.js'
import { recorder, close } from './record.mjs'

// Directly exercise both implementations of the visibility scan, including a
// span crossing the near plane and reuse of the scratch buffer on each frame.
test('inverse depth wins independently of submission order', () => {
  for (const wasm of [false,true]) {
    const z = createDepth({width:120,height:100},wasm)
    const front = [60,50,32,32,0,.02,0,0,.002,.1,2,1]
    const back = [60,50,13,13,0,.01,0,0,.001,.1,2,1]
    z.clear()
    assert.equal(z.raster(...front),-1)
    assert.equal(z.raster(...back),0)
    z.clear()
    assert.equal(z.raster(...back),-1)
    assert.equal(z.raster(...front),-1)
    z.clear()
    assert.equal(z.raster(...front.slice(0,-1),0),-1)
    assert.equal(z.raster(...back),-1)
    z.clear()
    const masked = z.raster(60,50,30,30,0,.02,.0003,0,.001,.021,2,1)
    assert.ok(masked>0)
    const ctx = recorder()
    z.clip(ctx,masked)
    assert.ok(ctx.log.some(a=>a[0]==='rect'))
  }
})

test('a hidden back ornament cannot draw through the head even with a strong bias', () => {
  const m = createModel()
  let decals = 0
  m.ellipsoid({ center:[0,0,0], radii:[46,45,42],color:'#ffff00' })
  m.ellipsoid({ center:[0,0,-45],radii:[14,12,8],bias:-120,surface:() => { decals++ } })
  for (const backend of ['wasm','js']) {
    const depth = createScene({backend})
    const fast = createScene({backend,visibility:'painter'})
    decals = 0
    assert.equal(depth.draw(recorder(),{yaw:180},[m]).drawn,1)
    assert.equal(decals,0)
    depth.draw(recorder(),{yaw:0},[m])
    assert.equal(decals,1)
    fast.draw(recorder(),{yaw:180},[m])
    assert.equal(decals,2)
  }
})

test('the top badge disappears when viewed below the wing', () => {
  const m = createModel()
  let visible = 0
  m.ellipsoid({radii:[83,9,34]})
  m.ellipsoid({center:[0,9,0],radii:[11,2,10],bias:-40,surface:() => { visible++ }})
  for (const backend of ['js','wasm']) {
    const s = createScene({backend})
    visible = 0
    s.draw(recorder(),{pitch:-40},[m])
    assert.equal(visible,0)
    s.draw(recorder(),{pitch:40},[m])
    assert.equal(visible,1)
  }
})

test('depth masks work with tilted, stretched and partially translucent geometry', () => {
  const g = createModel({yaw:21,spin:18,stretch:[1.25,.85],breath:1.27})
  g.ellipsoid({radii:[72,40,46],tilt:12,splay:15,breathe:true})
  g.ellipsoid({center:[30,-10,0],radii:[50,20,60],material:material({opacity:.6})})
  g.ellipsoid({radii:[10,90,10],material:{opacity:0}})
  const logs = ['wasm','js'].map(backend=>{
    const c = recorder(), s = createScene({backend})
    const stats = s.draw(c,{pitch:-12,roll:21},[g],'gloss')
    assert.equal(stats.drawn,2)
    assert.ok(c.log.some(row=>row[0]==='clip'))
    return c.log
  })
  close(logs[0],logs[1])
})

test('the Wasm depth module needs no imports and rejects invalid surfaces', () => {
  const m = new WebAssembly.Module(depthBytes)
  assert.deepEqual(WebAssembly.Module.imports(m),[])
  const e = new WebAssembly.Instance(m).exports
  assert.equal(e.init(-1,10),0)
  assert.equal(e.init(8192,8192),0)
  assert.throws(()=>createScene({visibility:'unknown'}))
})

test('if the second WebAssembly module is unavailable, the whole frame uses JS',async () => {
  const original = globalThis.WebAssembly
  const lib = await import('../chuzhao3d.js?depth-disabled')
  try {
    globalThis.WebAssembly = { Module:class {
      constructor(bytes) {
        if (bytes.length===depthBytes.length) throw new Error('Blocked depth kernel')
        return new original.Module(bytes)
      }
    }, Instance: original.Instance }
    const scene=lib.createScene()
    const m=lib.createModel()
    m.ellipsoid({radii:[12,9,10]})
    const stats=scene.draw(recorder(),{},[m])
    assert.equal(stats.backend,'js')
    assert.equal(stats.fallback,'unavailable')
    assert.equal(stats.drawn,1)
    assert.throws(()=>lib.createScene({backend:'wasm'}).draw(recorder(),{},[m]),/Blocked/)
  } finally { globalThis.WebAssembly=original }
})

test('offscreen surfaces cannot leave missing indices when a transparent lens is sorted last',()=>{
  for(const capacity of [144,1024])for(const visibility of ['depth','contour'])for(const backend of ['wasm','js']){
    const scene=createScene({width:112,height:96,capacity,visibility,backend})
    const figure=createModel()
    figure.ellipsoid({center:[0,0,0],radii:[25,23,22]})
    figure.ellipsoid({center:[800,0,50],radii:[28,20,22]})
    figure.ellipsoid({center:[0,0,-25],radii:[16,14,1],material:{color:'#77bbee',opacity:.11}})
    for(const yaw of [0,10,-10,61]){
      const stats=scene.draw(recorder(),{yaw},[figure])
      assert.equal(stats.submitted,3)
      assert.equal(stats.drawn,2)
      assert.equal(stats.culled,1)
    }
    scene.dispose()
  }
})
