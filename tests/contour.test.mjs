import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDepth } from '../src/depth.js'
import { createModel, createScene } from '../chuzhao3d.js'
import { recorder, close } from './record.mjs'
import { depthBytes } from '../src/wasm-bytes.js'
import { canonical, unpack } from './straight.mjs'
import { contour } from '../src/scan.js'

test('480 by 352 contour workspaces stay bounded in both queue sizes', () => {
  const module = new WebAssembly.Module(depthBytes)
  for(const [capacity,pages] of [[144,6],[1024,7]]) {
    const ex = new WebAssembly.Instance(module).exports
    const start = ex.init(96,118,capacity,capacity)
    assert.ok(start>0)
    assert.equal(ex.spanCapacity(),28320)
    assert.ok(start+4*ex.spanCapacity()<=ex.memory.buffer.byteLength)
    assert.ok(ex.memory.buffer.byteLength<=pages*65536)
  }
})

test('packed grid preserves the entire scalar contour, including clipped and transparent layers', () => {
  let seed = 0xab349d23
  const random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  for (const [w,h,capacity] of [[1,1,144],[1,29,144],[17,1,144],[19,12,1024],[96,118,144]]) {
    const ex = new WebAssembly.Instance(new WebAssembly.Module(depthBytes)).exports
    const start = ex.init(w,h,capacity,capacity)
    assert.ok(start)
    const buffer = ex.memory.buffer
    const actual = new Int32Array(buffer,start,ex.spanCapacity())
    const expected = new Int32Array(w*h*5)
    const z = new Float64Array(w*h), owners = new Int32Array(w*h)
    const cells = new Int32Array((w+2)*(h+2)+Math.ceil(w/2)*h)
    const records = new Float64Array(capacity*9)
    for(let frame=0;frame<4;frame++) {
      ex.clear()
      z.fill(0)
      let previous
      for(let i=0;i<capacity;i++) {
        const args = i%9===8 ? previous : [
          (random()*1.5-.25)*w*5, (random()*1.5-.25)*h*3,
          .05+random()**2*w*2, .05+random()**2*h, (random()-.5)*5,
          .004+random()*.02,(random()-.5)*.00016,(random()-.5)*.00016,
          .01*random(),i%5===0?.014:.1,1.5+random()*2,Number(i%7!==0)
        ]
        const n = contour(z,owners,cells,records,expected,i,w,h,5,3,...args)
        const size=ex.mask(i,5,3,...args)
        if(n<=0)assert.equal(size,n)
        else{
          assert.ok(size>0 && size<=n)
          assert.deepEqual(canonical(unpack(actual,size)),canonical(unpack(expected,n)))
        }
        previous=args
      }
      assert.equal(ex.mask(capacity,5,3,...previous),-2)
      assert.equal(ex.memory.buffer,buffer)
    }
  }
})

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
