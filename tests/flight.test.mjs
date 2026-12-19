import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFlight } from '../examples/aiui/models/flight.js'
import { createScene } from '../examples/aiui/chuzhao3d.js'
import { poses } from './poses.js'
import { recorder, close } from './record.mjs'

test('both backends emit equivalent canvas commands across the original example poses',() => {
  const views = ['wasm','js'].map(backend=>createScene({backend}))
  const planes = [createFlight(),createFlight(true)]
  for (const pose of poses) {
    const logs = views.map(scene => {
      const ctx = recorder()
      const stats = planes[Number(pose.mono)].draw(ctx,scene,pose)
      assert.equal(stats.submitted,57)
    assert.ok(stats.drawn>5 && stats.drawn<=57)
      assert.equal(stats.backend,scene.backend)
      assert.equal(stats.quality,pose.quality)
      assert.equal(stats.fallback,null)
      return ctx.log
    })
    close(logs[0],logs[1])
  }
})
test('a full orbit keeps every part and leaves the outside context alone',() => {
  const model = createFlight()
  const s = createScene()
  for (let yaw=-180; yaw<180; yaw+=10) {
    const c = recorder()
    const before = c.state()
    const stats = model.draw(c,s,{yaw, pitch:30*Math.cos(yaw), time:yaw/45, spread:Number(yaw%20 === 0)})
    assert.equal(stats.submitted,57)
    assert.ok(stats.drawn>5 && stats.drawn<=57)
    assert.deepEqual(c.state(),before)
    assert.equal(c.stack.length,0)
  }
})
