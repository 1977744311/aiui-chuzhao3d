// node --expose-gc benchmarks/memory.mjs [frames-per-mode] [cycles]
// This is a desktop retention check, not an Android memory measurement.
import { createCanvas,Path2D } from '@napi-rs/canvas'
import assert from 'node:assert/strict'
import { setImmediate as yieldTurn } from 'node:timers/promises'
import { depthBytes } from '../src/wasm-bytes.js'
const frames=Number(process.argv[2]||300),cycles=Number(process.argv[3]||120)
assert.ok(globalThis.gc,'Run with node --expose-gc')
assert.ok([frames,cycles].every(n=>Number.isSafeInteger(n)&&n>0))
globalThis.Path2D=Path2D
const {createScene,clearSceneCache}=await import('../examples/aiui/chuzhao3d.js')
const {createFlight}=await import('../examples/aiui/models/flight.js')
const sceneSize={width:480,height:352},model=createFlight(true)
const modes=['painter','contour','depth']
const canvas=createCanvas(480,352),ctx=canvas.getContext('2d')
const sample=()=>{const {rss,heapUsed,external,arrayBuffers}=process.memoryUsage();return {rss,heapUsed,external,arrayBuffers}}
const alloc=(w,h,n)=>{
  const e=new WebAssembly.Instance(new WebAssembly.Module(depthBytes)).exports
  assert.ok(e.init(w,h,n))
  return e.memory.buffer.byteLength
}
const record={node:process.version,arch:process.arch,platform:process.platform,framesPerMode:frames,cycles,
  dimensions:[480,352],depthMemoryBytes:alloc(480,352,0),contourMemoryBytes:alloc(96,118,144),samples:[]}
async function collect(label){
  for(let i=0;i<3;i++){await yieldTurn();globalThis.gc()}
  const stats={label,...sample()}
  console.error(label,'heap',stats.heapUsed,'external',stats.external,'rss',stats.rss)
  record.samples.push(stats)
}
let peak=0
async function tick(){
  await yieldTurn()
  const rss=process.memoryUsage.rss()
  peak=Math.max(rss,peak)
  if(rss>384*1024*1024)throw new Error('RSS exceeded the desktop test limit of 384 MiB')
}
function draw(scene,i){
  ctx.clearRect(0,0,480,352)
  const result=model.draw(ctx,scene,{yaw:i%360,pitch:14,zoom:1.12,time:i/60,quality:'gloss'})
  assert.equal(result.fallback,null)
  assert.ok(result.drawn>0)
}
for(const visibility of modes){
  const scene=createScene({...sceneSize,visibility})
  try{
    for(let i=0;i<24;i++)draw(scene,i)
    await collect(visibility+' warm')
    for(let i=0;i<frames;i++){
      draw(scene,i)
      if(i%8===7)await tick()
    }
    await collect(visibility+' steady')
  }finally{scene.dispose()}
  await collect(visibility+' released')
}
// Deliberately keep every disposed facade alive. Its native arrays and
// internally allocated Wasm instances must no longer be reachable through it.
const facades=[]
await collect('cycles start')
const first=record.samples.at(-1)
for(let i=0;i<cycles;i++) {
  const scene=createScene({...sceneSize,visibility:modes[i%3],backend:i%2?'wasm':'js'})
  draw(scene,i)
  scene.dispose();facades.push(scene)
  if(i%8===7)await tick()
  if((i+1)%30===0)await collect('cycles '+(i+1))
}
await collect('cycles end')
assert.ok(facades.every(s=>s.disposed))
const last=record.samples.at(-1)
record.cycleDelta={heapUsed:last.heapUsed-first.heapUsed,external:last.external-first.external,arrayBuffers:last.arrayBuffers-first.arrayBuffers}
facades.length=0
clearSceneCache()
await collect('facades dropped')
record.peakSampledRss=Math.max(peak,...record.samples.map(s=>s.rss))
console.log(JSON.stringify(record,null,2))
assert.ok(record.cycleDelta.external<4*1024*1024 && record.cycleDelta.arrayBuffers<4*1024*1024,'Released scene buffers still retained')
