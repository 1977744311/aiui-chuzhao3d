import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { poses, modes } from './poses.js'
import { summarize } from '../benchmarks/profile.mjs'

const root = fileURLToPath(new URL('..',import.meta.url))
const dir = join(root,'docs/data')
const json = file => JSON.parse(readFileSync(join(dir,file),'utf8'))
const digest = data => createHash('sha256').update(data).digest('hex')
const devices = ['rg1','rg2']

for (const device of devices) {
  test(device+' · whole-screen samples match their hashes and camera settings', () => {
    const report = json(device+'-poses.json')
    assert.equal(report.visibility,'contour')
    assert.equal(report.version,'v0.2.0')
    assert.deepEqual(report.modes,modes)
    assert.deepEqual(report.rows.map(r=>r.pose),poses)
    function check(png,sha256) {
      assert.match(png,/^rg[12]\/(?:pose-\d|flight-\d|reopen)\.png$/)
      assert.ok(png.startsWith(device+'/'))
      const bytes = readFileSync(join(dir,png))
      assert.equal(digest(bytes),sha256)
      assert.equal(bytes.readUInt32BE(16),report.width)
      assert.equal(bytes.readUInt32BE(20),report.height)
    }
    for (const row of report.rows) {
      assert.equal(row.sha256.length,4)
      assert.equal(new Set(row.sha256).size,1)
      assert.deepEqual(row.changedPixels,[0,0,0,0])
      check(row.png,row.sha256[0])
    }
    assert.equal(new Set(report.rows.map(r=>r.sha256[0])).size,8)
    for (const row of report.interaction) check(row.png,row.sha256)
    assert.equal(report.navigation.returned,true)
    assert.equal(report.navigation.launcher,false)
    assert.equal(report.navigation.reopened,true)
    assert.equal(report.navigation.dropped,1)
    assert.equal(report.navigation.from,'1 -43')
    assert.equal(report.navigation.to,'0 -43')
    assert.equal(report.interaction.at(-1).png,device+'/reopen.png')
    assert.equal(report.interaction.at(-1).exploded,false)
    assert.equal(report.interaction.at(-1).targetYaw,-43)
    if (device==='rg2') assert.equal(report.navigation.run,'standalone-flight')
    assert.deepEqual(report.interaction.slice(0,5).map(r=>[r.exploded,r.targetYaw]),
      [[false,-43],[true,-43],[true,-8],[false,-8],[false,-43]])
  })

  test(device+' · diagnostic and presentation measurements are separate', () => {
    const rows = json(device+'-diagnostic.json')
    const summary = summarize(rows)
    assert.equal(summary.length,6)
    assert.deepEqual(summary.map(r=>r.visibility),['depth','contour','painter','depth','contour','painter'])
    assert.ok(summary.every(r=>r.draw>0 && (r.visibility==='painter' ? r.scan===0 : r.scan>0)))
    assert.throws(()=>summarize(rows.slice(1)))
    const stages = json(device+'-contour.json')
    assert.deepEqual(stages.map(r=>r.visibility),Array.from('ABBABAAB',letter=>letter==='A'?'depth':'contour'))
    assert.deepEqual(stages.map(r=>r.stage),[0,1,2,3,4,5,6,7])
    for (const row of stages) {
      for (const [key,scale] of [['appGapsUs',1e6],['displayGapsNs',1e9]]) {
        assert.ok(row[key].every(v=>Number.isSafeInteger(v)&&v>0))
        const seconds = row[key].reduce((a,b)=>a+b,0)/scale
        assert.ok(seconds>=5 && seconds<=6)
      }
    }
  })
}

test('the four-page project keeps profiling code out of the orbit and pose tests', () => {
  const tmp = mkdtempSync(join(tmpdir(),'chuzhao3d-check-'))
  try {
    const path = join(tmp,'suite')
    const build = () => execFileSync(process.execPath,[join(root,'benchmarks/suite.mjs'),path],{stdio:'pipe'})
    build()
    assert.throws(build)
    const read = file=>readFileSync(join(path,file))
    const manifest = JSON.parse(read('app.json'))
    assert.deepEqual(manifest.permissions,[])
    assert.equal(manifest.pages.length,4)
    for (const page of manifest.pages) {
      const ink = read(page+'.ink').toString('utf8')
      const diagnostic = page==='pages/profile/index'
      assert.equal(ink.includes('../../diag.js'),diagnostic)
      assert.equal(ink.includes('../../chuzhao3d.js'),!diagnostic)
    }
    assert.ok(existsSync(join(path,'models/diag.js')))
    assert.ok(read('chuzhao3d.js').equals(readFileSync(join(root,'chuzhao3d.js'))))
    for (const device of devices) {
      const report = json(device+'-poses.json')
      if (digest(read('chuzhao3d.js'))===report.sdkSha256) {
        assert.equal(digest(read('diag.js')),report.diagnosticSha256)
      }
    }
  } finally { rmSync(tmp,{recursive:true,force:true}) }
})


test('cross-device report counts every differing pixel in the fixed viewport', () => {
  const report = json('device-pixels.json')
  assert.deepEqual(report.devices,[{id:'rg1',top:180},{id:'rg2',top:0}])
  assert.equal(report.total,poses.length*480*352)
  assert.equal(report.rows.length,poses.length)
  assert.equal(report.changed,report.rows.reduce((n,r)=>n+r.changed,0))
  assert.equal(report.maxChannelDelta,Math.max(...report.rows.map(r=>r.maxChannelDelta)))
  assert.ok(report.rows.every(row=>row.changed>=row.greaterThanOne))
})
