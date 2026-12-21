// This is a resource-lifetime test with a deterministic bitmap factory.
// Physical display and memory observations are collected separately on RG.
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
    const counter={closed:0,width:canvas.width,height:canvas.height}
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

test('separate material objects reuse the same sheet, including different line widths',async()=>{
  const {all}=resources()
  const {createModel}=await import('../examples/aiui/chuzhao3d.js')
  const s=createScene({visibility:'painter'}), c=view(), m=createModel()
  for(let j=0;j<40;j++)m.ellipsoid({radii:[7,7,7],center:[(j-20)*8,0,0],
    material:{color:j%2?'#77eeff':'#77EEFF',lineWidth:j%3}})
  try{
    for(let n=0;n<3;n++){s.draw(c,{},[m]);await Promise.resolve()}
    assert.equal(all.length,1)
    assert.deepEqual(s.getMaterialCacheStats(),{eligible:120,hits:80,entries:1,built:1,pending:false,evicted:0})
    s.dispose()
    assert.equal(s.getMaterialCacheStats(),null)
    assert.equal(all[0].closed,1)
  }finally{s.dispose();clean()}
})

test('cold material slots are reclaimed after a switch without evicting the active palette',async()=>{
  const {all}=resources()
  const {createModel,material}=await import('../examples/aiui/chuzhao3d.js')
  const s=createScene({visibility:'painter'}), c=view()
  const shapes=Array.from({length:25},(_,i)=>material({color:'#ff7755',edge:'#'+(0x124420+i).toString(16)}))
  const run=async(palette,n)=>{
    const m=createModel()
    for(const color of palette)m.ellipsoid({radii:[9,9,9],material:color})
    for(let i=0;i<n;i++){
      assert.equal(s.draw(c,{},[m]).backend,'wasm')
      await Promise.resolve()
      const live=all.filter(item=>!item.closed)
      assert.ok(live.length<=23)
      assert.ok(live.reduce((total,x)=>total+x.width*x.height,0)<=528384)
    }
  }
  try{
    await run(shapes.slice(0,23),26)
    await run(shapes,32)
    assert.equal(all.length,23)
    assert.equal(all.filter(x=>x.width===320 && x.height===192).length,7)
    assert.equal(all.filter(x=>x.width===32 && x.height===192).length,16)
    const old=s.getMaterialCacheStats()
    const next=[shapes[2],shapes[23],shapes[24]]
    await run(next,23)
    assert.equal(s.getMaterialCacheStats().evicted,0)
    await run(next,8)
    assert.equal(s.getMaterialCacheStats().evicted,1)
    await run(next,1)
    const fresh=s.getMaterialCacheStats()
    assert.equal(fresh.evicted,2)
    assert.equal(fresh.entries,23)
    assert.equal(fresh.built,25)
    assert.equal(old.evicted,0)
    assert.equal(all[2].closed,0)
    assert.equal(all[7].closed,1)
    await run([shapes[7],shapes[23]],10)
    assert.equal(s.getMaterialCacheStats().built,26)
    // One full sheet can be reclaimed after a much longer idle interval.
    await run(next,200)
    await run([shapes[8],shapes[23]],3)
    assert.equal(all[0].closed,1)
    assert.equal(all.at(-1).width,320)
    assert.equal(all[2].closed,0)
    s.dispose()
    assert.ok(all.every(it=>it.closed===1))
  } finally{s.dispose();clean()}
})

test('slim lighting strips keep vector outlines, with separate glossy and non-shiny colors',async()=>{
  const {all}=resources()
  const {createModel}=await import('../examples/aiui/chuzhao3d.js')
  const s=createScene({visibility:'painter'}), c=view(), m=createModel()
  const strokes=[], images=[]
  const stroke=c.stroke.bind(c), draw=c.drawImage.bind(c)
  c.stroke=(...args)=>{strokes.push(c.strokeStyle);stroke(...args)}
  c.drawImage=(image,...args)=>{images.push([image.width,...args.slice(0,4)]);draw(image,...args)}
  for(let i=0;i<9;i++)m.ellipsoid({radii:[8,8,8],center:[i*20-80,0,0],
    material:{color:i<7?'#12345'+i:'#bb1100',edge:'#ff4455',shine:i===8?false:'#ffffff'}})
  try{
    for(let i=0;i<10;i++){s.draw(c,{},[m]);await Promise.resolve()}
    strokes.length=images.length=0
    s.draw(c,{},[m])
    assert.equal(all.length,9)
    assert.deepEqual(strokes,['#ff4455','#ff4455'])
    assert.ok(images.slice(0,7).every(i=>i[0]===320&&i[1]>0))
    assert.deepEqual(images[7].slice(0,2),[32,0])
    assert.deepEqual(images[8],[32,0,0,32,32])
  }finally{s.dispose();clean()}
})

test('a synchronous snapshot error does not block subsequent materials',async()=>{
  const {all}=resources()
  const make=globalThis.createImageBitmap
  let first=true
  globalThis.createImageBitmap=c=>{
    if(first){first=false;throw Error('One snapshot failed')}
    return make(c)
  }
  const s=createScene({visibility:'painter'}), c=view()
  try{
    for(let n=0;n<15;n++){draw(c,s,n);await Promise.resolve()}
    assert.ok(all.length>=5)
    assert.equal(s.getMaterialCacheStats().pending,false)
    s.dispose()
    assert.ok(all.every(it=>it.closed===1))
  }finally{s.dispose();clean()}
})
