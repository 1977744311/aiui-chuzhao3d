// Compare the actual colored/monochrome animation rather than part IDs.
// Every frame must use the requested backend and draw visible geometry.
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { createScene } from '../examples/aiui/chuzhao3d.js'
import { exhibits } from '../examples/web/catalog.js'

const width = 480, height = 352
for (const visibility of ['depth','contour']) {
  const renderers = ['wasm','js'].map(backend=>({
    scene:createScene({backend,visibility}), ctx:createCanvas(width,height).getContext('2d')
  }))
  let frames = 0
  for (const meta of exhibits) {
    const models = [meta.create(false),meta.create(true)]
    for (let j=0; j<36; j++) {
      const settings = {yaw:j*10-180,pitch:33*Math.cos(j*.7),time:j*.21,zoom:1.13,
        spread:(j%4)/3,quality:j%2?'gloss':'flat'}
      const model = models[Number(j%3===0)]
      const buffers = renderers.map(({scene,ctx})=>{
        ctx.clearRect(0,0,width,height)
        const result = model.draw(ctx,scene,settings)
        assert.equal(result.visibility,visibility)
        assert.equal(result.backend,scene.backend)
        assert.equal(result.fallback,null)
        assert.ok(result.drawn>0)
        const rgba = ctx.getImageData(0,0,width,height).data
        return Buffer.from(rgba.buffer,rgba.byteOffset,rgba.byteLength)
      })
      assert.ok(buffers[0].equals(buffers[1]),meta.id+' frame '+j+' '+visibility)
      frames++
    }
  }
  console.log(visibility,frames,'frames identical in Wasm and JS')
}
