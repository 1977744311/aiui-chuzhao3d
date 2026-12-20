// This is a resource-lifetime test with a deterministic bitmap factory.
// Physical display and memory observations are collected separately on both RG generations.
import test from 'node:test'
import assert from 'node:assert/strict'
import {Path2D,createCanvas} from '@napi-rs/canvas'
globalThis.Path2D=Path2D
const {createScene,clearSceneCache}=await import('../examples/aiui/chuzhao3d.js')
const {createFlight}=await import('../examples/aiui/models/flight.js')
const view=()=>createCanvas(480,352).getContext('2d')
const mono=createFlight(true)
function draw(c,scene,n=0) {
  c.clearRect(0,0,480,352)
  const info=mono.draw(c,scene,{time:n/60,yaw:n-60,pitch:14,zoom:1.12,quality:'gloss'})
  assert.equal(info.backend,'wasm')
  assert.equal(info.submitted,57)
  assert.equal(info.quality,'gloss')
  assert.equal(info.fallback,null)
}
function resources() {
  const all=[],pending=[]
  let delayed=false
  globalThis.Canvas=class {
    constructor(w,h){
      const canvas=createCanvas(w,h)
      canvas.getContext('2d').flush=()=>{}
      return canvas
    }
  }
  globalThis.createImageBitmap=async canvas=>{
    const image=createCanvas(canvas.width,canvas.height)
    image.getContext('2d').drawImage(canvas,0,0)
    const counter={closed:0}
    image.close=()=>{counter.closed++}
    all.push(counter)
    if(delayed)await new Promise(done=>pending.push(done))
    return image
  }
  return {all,pending,delay(){delayed=true}}
}
function clean(){
  delete globalThis.Canvas
  delete globalThis.createImageBitmap
  clearSceneCache()
}
test('seven opaque materials are reused across modes and new camera angles',async()=>{
  const {all}=resources()
  const c=view()
  const scenes=['painter','contour','depth'].map(visibility=>createScene({backend:'wasm',visibility}))
  try{
    let hits=0
    const blit=c.drawImage.bind(c)
    c.drawImage=(...args)=>{hits++;return blit(...args)}
    for(let n=0;n<120;n++){
      draw(c,scenes[n%3],n*3)
      await Promise.resolve()
    }
    assert.equal(all.length,7)
    assert.ok(hits>1500)
    scenes[0].dispose();scenes[1].dispose()
    assert.ok(all.every(it=>!it.closed))
    draw(c,scenes[2])
    scenes[2].dispose()
    assert.ok(all.every(it=>it.closed===1))
  }finally{for(const s of scenes)s.dispose();clean()}
})
test('late bitmap results close once without replacing a later scene',async()=>{
  const r=resources()
  r.delay()
  const c=view()
  for(let i=0;i<12;i++){
    const s=createScene({visibility:'painter'})
    draw(c,s,i)
    s.dispose();s.dispose()
  }
  assert.equal(r.pending.length,12)
  for(const done of r.pending.reverse())done()
  await new Promise(done=>setImmediate(done))
  assert.ok(r.all.every(it=>it.closed===1))
  clean()
})
test('a vector-only request never starts a bitmap and tolerates an absent factory',()=>{
  const {all}=resources()
  const s=createScene({materialCache:false,visibility:'painter'})
  const c=view()
  draw(c,s)
  s.dispose()
  assert.equal(all.length,0)
  clean()
  const v=createScene({visibility:'contour'})
  draw(c,v)
  v.dispose()
  clean()
})
test('rejected snapshots leave a live vector renderer',async()=>{
  resources()
  let tries=0
  globalThis.createImageBitmap=async()=>{tries++;throw Error('unsupported')}
  const c=view(),s=createScene({visibility:'contour'})
  for(let i=0;i<20;i++){draw(c,s,i);await Promise.resolve()}
  assert.equal(tries,7)
  s.dispose()
  clean()
})
