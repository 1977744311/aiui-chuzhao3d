// Compare full RGBA frames, without storing image files, against a trusted local checkout.
import { createCanvas } from '@napi-rs/canvas'
import { createHash } from 'node:crypto'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const [baseline,increment='10',backend='wasm'] = process.argv.slice(2)
const width=480,height=352,step=Number(increment)
assert.ok(baseline && [1,5,10,30].includes(step) && ['wasm','js'].includes(backend),
  'node benchmarks/regression.mjs <trusted-reference-root> [1|5|10|30] [wasm|js]')
const candidate=fileURLToPath(new URL('..',import.meta.url))
assert.notEqual(resolve(baseline),resolve(candidate))
async function reader(root) {
  const from = path=>import(pathToFileURL(resolve(root,path)))
  const {createScene}=await from('examples/aiui/chuzhao3d.js')
  const {exhibits}=await from('examples/web/catalog.js')
  const ctx=createCanvas(width,height).getContext('2d')
  return (visibility,model)=>{
    const scene=createScene({width,height,visibility,backend})
    const factory=exhibits.find(e=>e.id===model)
    const modes=[factory.create(false),factory.create(true)]
    return pose=>{
      ctx.clearRect(0,0,width,height)
      const s=modes[Number(pose.mono)].draw(ctx,scene,pose)
      assert.equal(s.backend,backend)
      assert.equal(s.fallback,null)
      const a=ctx.getImageData(0,0,width,height).data
      return Buffer.from(a.buffer,a.byteOffset,a.byteLength)
    }
  }
}
const ref=await reader(baseline),next=await reader(candidate)
const rows=[]
for (const visibility of ['painter','contour','depth']) for (const model of ['plane','fox','rover','planet']) {
  const before=ref(visibility,model), after=next(visibility,model)
  const a=createHash('sha256'), b=createHash('sha256')
  const record={visibility,model,frames:0,changedFrames:0,changedPixels:0,peakChannelDelta:0}
  function inspect(pose) {
    const left=before(pose), right=after(pose)
    a.update(left);b.update(right)
    record.frames++
    if(left.equals(right))return
    record.changedFrames++
    if(!record.first)record.first=pose
    for(let j=0;j<left.length;j+=4){
      let delta=0
      for(let c=0;c<4;c++)delta=Math.max(delta,Math.abs(left[j+c]-right[j+c]))
      if(delta) record.changedPixels++
      record.peakChannelDelta=Math.max(record.peakChannelDelta,delta)
    }
  }
  for(const pitch of [-26,14,52])for(let yaw=0;yaw<360;yaw+=step){
    inspect({yaw,pitch,zoom:1.12,time:0,quality:'gloss',mono:false})
    if(yaw%30===0)await new Promise(r=>setImmediate(r))
  }
  for(let i=0;i<36;i++) inspect({yaw:i*10-180,pitch:33*Math.cos(i*.7),time:i*.21,zoom:1.13,
    spread:(i%4)/3,quality:i%2?'gloss':'flat',mono:i%3===0})
  record.baselineSHA256=a.digest('hex')
  record.candidateSHA256=b.digest('hex')
  console.error(visibility,model,record.frames,record.changedFrames,record.changedPixels,record.peakChannelDelta)
  rows.push(record)
}
console.log(JSON.stringify({width,height,step,backend,rows},null,2))
if(rows.some(row=>row.changedPixels))process.exitCode=1
