import { createCanvas } from '@napi-rs/canvas'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { createFlight } from '../examples/aiui/models/flight.js'
import { createScene } from '../examples/aiui/chuzhao3d.js'
import { poses } from '../tests/poses.js'

const planes = [createFlight(false),createFlight(true)]
const scenes = ['wasm','js'].map(backend => createScene({backend}))
const hashes = new Set()
const streams = scenes.map(()=>createHash('sha256'))
let changed = 0
for (const pose of poses) {
  const arrays = scenes.map((scene,i) => {
    const c = createCanvas(480,352)
    const ctx = c.getContext('2d')
    const result = planes[Number(pose.mono)].draw(ctx,scene,pose)
    assert.equal(result.backend,scene.backend)
    assert.equal(result.submitted,57)
    assert.ok(result.drawn>5)
    const rgba = ctx.getImageData(0,0,480,352).data
    streams[i].update(rgba)
    hashes.add(createHash('sha256').update(rgba).digest('hex'))
    return new Uint32Array(rgba.buffer,rgba.byteOffset,rgba.length/4)
  })
  let diff = 0, painted = 0
  for (let j=0; j<arrays[0].length; j++) {
    if (arrays[0][j] !== arrays[1][j]) diff++
    if (arrays[0][j]) painted++
  }
  assert.ok(painted > 1000)
  changed += diff
  console.log('yaw',pose.yaw,pose.quality,'nonempty',painted,'changed',diff)
}
console.log('RGBA SHA-256 (Wasm, JS)',streams.map(h=>h.digest('hex')))
assert.equal(changed,0)
assert.equal(hashes.size,poses.length)
