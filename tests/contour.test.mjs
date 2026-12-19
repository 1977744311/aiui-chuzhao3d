import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDepth } from '../src/depth.js'
import { createModel, createScene } from '../chuzhao3d.js'
import { recorder, close } from './record.mjs'

test('contour blocks a back detail, including when the sorting bias is wrong', () => {
  for (const backend of ['wasm','js']) {
    const scene = createScene({ backend,visibility:'contour' })
    const head = createModel()
    let details = 0
    head.ellipsoid({ radii:[44,42,40] })
    head.ellipsoid({ center:[0,0,-42],radii:[11,10,6],bias:-120,surface:()=>{details++} })
    assert.equal(scene.draw(recorder(),{yaw:180},[head]).drawn,1)
    assert.equal(details,0)
    assert.equal(scene.draw(recorder(),{yaw:0},[head]).visibility,'contour')
    assert.equal(details,1)
  }
})

test('contour uses closed nonzero paths for separate occluders and clears between frames', () => {
  const paths = [true,false].map(wasm=>{
    const depth = createDepth({width:141,height:99},wasm,true)
    const part = (x,z,r,opaque=1) => depth.raster(x,46,r,r,0,z,0,0,.001,.1,1.5,opaque)
    depth.clear()
    assert.equal(part(50,.03,12),-1)
    assert.equal(part(90,.03,12),-1)
    const n = part(70,.02,40)
    assert.ok(n>0)
    const c = recorder()
    depth.clip(c,n)
    assert.equal(c.log.filter(a=>a[0]==='closePath').length,3)
    assert.deepEqual(c.log.at(-1),['clip'])
    depth.clear()
    assert.equal(part(50,.03,12,0),-1)
    assert.equal(part(70,.02,40),-1)
    assert.equal(part(60,.01,5),0)
    depth.clear()
    assert.equal(part(0,.03,.1),-1)
    assert.equal(part(0,.14,.1),0)
    return c.log
  })
  close(paths[0],paths[1])
})

test('the contour fallback accommodates more surfaces than a Wasm frame', () => {
  const model = createModel()
  for (let i=0; i<160; i++) {
    model.ellipsoid({center:[(i%16-8)*10,(Math.floor(i/16)-5)*10,0],radii:[8,9,6]})
  }
  for (const backend of ['wasm','js']) {
    const scene = createScene({backend,visibility:'contour',width:241,height:201})
    const stats = scene.draw(recorder(),{roll:8},[model])
    assert.equal(stats.backend,'js')
    assert.equal(stats.fallback,backend==='wasm'?'parts':null)
    assert.equal(stats.submitted,160)
    assert.equal(stats.drawn,160)
  }
  assert.throws(()=>createDepth({width:65535,height:4},false,true),/too large/)
  assert.equal(createScene().visibility,'depth')
})
