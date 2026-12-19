import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { exhibits } from '../examples/web/catalog.js'
import { createScene } from '../examples/aiui/chuzhao3d.js'
import { recorder, close } from './record.mjs'

for (const entry of exhibits) {
  test(entry.id + ' · animated poses, exploded geometry, color and mono', () => {
    assert.ok(existsSync(new URL('../'+entry.source,import.meta.url)))
    const engines = ['wasm','js'].map(backend => createScene({width:360,height:278,backend}))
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
          assert.equal(stats.visibility,'depth')
          assert.ok(stats.drawn>0)
          assert.equal(ctx.stack.length,0)
          return ctx.log
        })
        close(frames[0],frames[1])
      }
    }
  })
}
