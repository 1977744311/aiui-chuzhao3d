// Compare the same 480 × 352 app region in two different system screenshots.
// Use one fixed offset per device for all eight poses, without rescaling,
// gamma correction, per-pose alignment or an ignored difference threshold.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createCanvas, loadImage } from '@napi-rs/canvas'

const root = new URL('../docs/data/',import.meta.url)
const read = file => readFileSync(new URL(file,root))
const width = 480, height = 352
const devices = [{id:'rg1',top:180},{id:'rg2',top:0}]
const reports = devices.map(d=>JSON.parse(read(d.id+'-poses.json')))
assert.equal(reports[0].sdkSha256,reports[1].sdkSha256)
assert.equal(reports[0].visibility,reports[1].visibility)

const rows = []
for (let index=0; index<8; index++) {
  assert.deepEqual(reports[0].rows[index].pose,reports[1].rows[index].pose)
  const images = await Promise.all(devices.map(async ({top},i)=>{
    const report = reports[i]
    const sample = report.rows[index]
    const bytes = read(sample.png)
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sample.sha256[0])
    const image = await loadImage(bytes)
    assert.equal(image.width,width)
    assert.equal(image.height,report.height)
    assert.ok(top+height<=image.height)
    const ctx = createCanvas(width,image.height).getContext('2d')
    ctx.drawImage(image,0,0)
    return ctx.getImageData(0,top,width,height).data
  }))
  const [a,b] = images
  let changed = 0, greaterThanOne = 0, maxChannelDelta = 0
  for (let p=0; p<a.length; p+=4) {
    let delta = 0
    for (let ch=0; ch<4; ch++) delta = Math.max(delta,Math.abs(a[p+ch]-b[p+ch]))
    if (delta!==0) changed++
    if (delta>1) greaterThanOne++
    maxChannelDelta = Math.max(maxChannelDelta,delta)
  }
  rows.push({pose:index+1,changed,greaterThanOne,maxChannelDelta})
}
const total = rows.length*width*height
const changed = rows.reduce((n,r)=>n+r.changed,0)
const maxChannelDelta = Math.max(...rows.map(r=>r.maxChannelDelta))
console.log(JSON.stringify({width,height,devices,total,changed,maxChannelDelta,rows},null,2))
