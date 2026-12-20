import test from 'node:test'
import assert from 'node:assert/strict'
import {extendedBytes} from '../src/wasm-bytes.js'
import {createScene,createModel} from '../chuzhao3d.js'
import {recorder} from './record.mjs'

test('extended queue is separate from the small cache, with room for 1024 full paint records',()=>{
  const ex=new WebAssembly.Instance(new WebAssembly.Module(extendedBytes())).exports
  assert.equal(ex.CAPACITY.value,1024)
  assert.equal(ex.memory.buffer.byteLength,7*65536)
  assert.ok(ex.PAINT.value+12*1024<=ex.memory.buffer.byteLength/8)
  assert.throws(()=>createScene({capacity:1025}),/capacity/)
  assert.throws(()=>createScene({capacity:512}),/capacity/)
  const model=createModel()
  for(let i=0;i<1024;i++)model.ellipsoid({center:[i%32*7-110,Math.floor(i/32)*7-110,i%5],radii:[4,4,4]})
  for(const visibility of ['painter','depth','contour']){
    const scene=createScene({capacity:1024,visibility})
    const small=createScene({visibility})
    for(const quality of ['gloss','flat']){
      const result=scene.draw(recorder(),{},[model],quality)
      assert.equal(result.submitted,1024)
      assert.equal(result.backend,'wasm')
      assert.equal(result.fallback,null)
      assert.ok(result.drawn>=1000)
    }
    scene.dispose()
    assert.equal(small.draw(recorder(),{},[model]).fallback,'parts')
    small.dispose()
  }
  model.ellipsoid({radii:[3,3,3]})
  const scene=createScene({capacity:1024,visibility:'painter'})
  const result=scene.draw(recorder(),{},[model])
  assert.equal(result.submitted,1025)
  assert.equal(result.fallback,'parts')
  scene.dispose()
})
