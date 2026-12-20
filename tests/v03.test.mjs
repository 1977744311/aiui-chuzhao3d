// Pinned v0.3 records remain historical evidence after later SDK changes.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
const bytes=name=>readFileSync(new URL('../docs/data/v03/'+name,import.meta.url))
const json=name=>JSON.parse(bytes(name+'.json'))

test('v0.3 full-RGBA regressions cover every exhibit, mode and degree',()=>{
  for(const backend of ['wasm','js']){
    const {rows,step}=json('tag3-'+backend)
    assert.equal(step,1)
    assert.equal(rows.length,12)
    assert.equal(new Set(rows.map(r=>r.model+r.visibility)).size,12)
    for(const r of rows){
      assert.equal(r.frames,1116)
      assert.equal(r.changedPixels+r.changedFrames+r.peakChannelDelta,0)
      assert.match(r.baselineSHA256,/^[a-f0-9]{64}$/)
      assert.equal(r.candidateSHA256,r.baselineSHA256)
    }
  }
  const {rows}=json('rc-poses')
  assert.equal(rows.length,8)
  for(const r of rows){
    assert.equal(r.sha256.length,4)
    assert.equal(new Set(r.sha256).size,1)
    assert.equal(r.file,'pose-'+r.pose+'.png')
    assert.equal(createHash('sha256').update(bytes(r.file)).digest('hex'),r.sha256[0])
  }
})

test('v0.3 memory measurements compare the same positions in six complete rotations',()=>{
  for(const [file,delta] of [['fresh',23412],['pool',8112],['reuse',452],['rg2-reuse',112]]){
    const {rows}=json(file)
    assert.equal(rows.length,18)
    for(const [i,row] of rows.entries()){
      assert.equal(row.mode,['painter','contour','depth'][i%3])
      assert.equal(row.frames,36)
      assert.equal(row.cycle,1+Math.floor(i/3))
    }
    assert.equal(rows.at(-1).nativePssKiB-rows[2].nativePssKiB,delta)
  }
  const r=json('memory')
  assert.equal(r.cycles,180)
  assert.equal(r.depthMemoryBytes,1441792)
  assert.equal(r.contourMemoryBytes,655360)
  assert.equal(r.cycleDelta.external,0)
  assert.ok(r.samples.every(s=>s.rss<=r.peakSampledRss))
})
