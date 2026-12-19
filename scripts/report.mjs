// Export only test conditions, step counts and digests. Host paths, raw logs,
// account state, agent IDs and device identifiers are not part of the report.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { poses, modes } from '../tests/poses.js'

const [demoDir,poseDir] = process.argv.slice(2)
assert.ok(demoDir && poseDir,'Usage: node scripts/report.mjs <flight report> <poses report>')
const read = (...p) => readFileSync(join(...p))
const sha = data => createHash('sha256').update(data).digest('hex')
function load(dir,id,n) {
  const run = JSON.parse(read(dir,'last-run.json'))
  assert.equal(run.ok,true)
  assert.equal(run.net.fetchCalls,0)
  assert.deepEqual(run.net.passed,[])
  const step = run.scenarios.find(s=>s.id===id)
  assert.equal(step.ok,true)
  assert.equal(step.steps.length,n)
  assert.ok(step.steps.every(s=>s.ok))
  const lock = run.runtimeLocks.find(entry=>entry.id===run.runtime)
  assert.match(lock.wasmSha256,/^[a-f0-9]{64}$/)
  return { build:lock.engineBuild, engineSha256:lock.wasmSha256,
    start:run.startedAt, end:run.finishedAt, steps:step.steps.length,
    sourceSha256:run.source.sha256, fetchCalls:run.net.fetchCalls }
}

const flight = load(demoDir,'flight',20)
const fixed = load(poseDir,'poses',127)
assert.equal(flight.engineSha256,fixed.engineSha256)
const log = read(poseDir,'poses','engine.log').toString()
const markers = Array.from(log.matchAll(/CZ3D_POSE (\d+ (?:js|wasm) (?:direct|buffered) \d+)/g),m=>m[1])
assert.equal(markers.length,poses.length*modes.length)
const rows = poses.map((pose,i) => {
  const sha256 = modes.map((mode,j) => {
    const n = i*modes.length+j
    assert.equal(markers[n],[n,mode.backend,mode.buffered?'buffered':'direct',57].join(' '))
    const png = read(poseDir,'poses','pose-'+n+'.png')
    assert.equal(png.readUInt32BE(0),0x89504e47)
    assert.ok(png.length>1000)
    return sha(png)
  })
  return {pose,sha256,identical:new Set(sha256).size===1}
})
console.log(JSON.stringify({flight,fixed,modes,rows},null,2))
if (!rows.every(row=>row.identical) || new Set(rows.map(row=>row.sha256[0])).size !== poses.length) {
  process.exitCode = 1
}
