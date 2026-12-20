import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { exhibits } from '../examples/web/catalog.js'
import { createScene } from '../examples/aiui/chuzhao3d.js'
import { recorder, close } from './record.mjs'
import { canonical } from './straight.mjs'

for (const entry of exhibits) for (const visibility of ['depth','contour']) {
  test(entry.id + ' ' + visibility + ' · animated poses, exploded geometry, color and mono', () => {
    assert.ok(existsSync(new URL('../'+entry.source,import.meta.url)))
    const engines = ['wasm','js'].map(backend => createScene({width:360,height:278,backend,visibility}))
    for (const mono of [false,true]) {
      const model = entry.create(mono)
      const parts = model.models.reduce((sum,m)=>sum+m.count,0)
      assert.ok(model.models.length<=8 && parts<=144)
      for (const [yaw,pitch,time,spread] of [[entry.yaw,entry.pitch,0,0],[180,-20,1.67,1],[-82,37,3.2,0]]) {
        const frames = engines.map(engine=>{
          const ctx = recorder()
          const stats = model.draw(ctx,engine,{yaw,pitch,time,spread,quality:mono?'flat':'gloss'})
          assert.equal(stats.submitted,parts)
          assert.equal(stats.fallback,null)
          assert.equal(stats.backend,engine.backend)
          assert.equal(stats.visibility,visibility)
          assert.ok(stats.drawn>0)
          assert.equal(ctx.stack.length,0)
          return ctx.log
        })
        // The Wasm outline skips intermediate points on straight lattice
        // runs. Preserve every corner, reversal, path boundary and draw call.
        if (visibility === 'contour') {
          assert.ok(frames[0].length <= frames[1].length)
          close(canonical(frames[0]),canonical(frames[1]))
        } else close(frames[0],frames[1])
      }
    }
  })
}

test('an almost circular moon has a stable painter angle on both backends', () => {
  const planet = exhibits.find(m=>m.id==='planet').create()
  for (const backend of ['wasm','js']) {
    const ctx = recorder()
    const scene = createScene({backend,visibility:'painter'})
    planet.draw(ctx,scene,{yaw:105,pitch:52,time:0,zoom:1.12,quality:'flat'})
    const circles = ctx.log.filter(e=>e[0]==='ellipse' && Math.abs(e[3]-e[4])<=1e-12*e[3])
    assert.ok(circles.some(e=>e[3]>23 && e[3]<24))
    for (const circle of circles) assert.equal(circle[5],0)
  }
})
