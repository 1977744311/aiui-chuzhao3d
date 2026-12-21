import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { bytes } from '../src/wasm-bytes.js'
import { createScene, createModel, material, lerpCamera, createSpring, sampleTrack, ease } from '../chuzhao3d.js'
import { recorder, close } from './record.mjs'

const create = (backend, extra) => createScene({backend,visibility:'painter',...extra})
const paths = ['wasm','js']
const draw = (backend, models, quality = 'flat', cam = {}) => {
  const ctx = recorder()
  const before = ctx.state()
  const stats = create(backend).draw(ctx,cam,models,quality)
  assert.deepEqual(ctx.state(),before)
  assert.equal(ctx.stack.length,0)
  return { stats, log: ctx.log }
}
function make(count) {
  const m = createModel()
  const paint = material('#048abc')
  for (let i=0; i<count; i++) m.ellipsoid({center:[(i%10)*12-60,Math.floor(i/10)*8-56,(i*317)%130],
    radii:[3,6,4],tilt:i*47,splay:i*7,material:paint})
  return m
}

test('projection and preparation kernel, no import table, one page of memory',() => {
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'3188ebe973dd444631ee7490f161f804acf1fe33156bdd011e09a7d048388a8e')
  const mod = new WebAssembly.Module(bytes)
  assert.deepEqual(WebAssembly.Module.imports(mod),[])
  const ex = new WebAssembly.Instance(mod).exports
  assert.equal(ex.memory.buffer.byteLength,65536)
  assert.equal(ex.CAPACITY.value,144)
  assert.ok(ex.PAINT.value+ex.CAPACITY.value*7<=ex.memory.buffer.byteLength/8)
  assert.equal(typeof ex.prepare, 'function')
})

test('automatic JS path when the host cannot create Wasm',async () => {
  const orig = globalThis.WebAssembly
  const lib = await import('../chuzhao3d.js?no-wasm')
  try {
    globalThis.WebAssembly = undefined
    const s = lib.createScene()
    assert.equal(s.draw(recorder(),{},[]).fallback,'unavailable')
    assert.equal(s.backend,'js')
    assert.throws(() => lib.createScene({backend:'wasm'}))
  } finally { globalThis.WebAssembly = orig }
})

test('camera center, perspective, near plane, custom viewport, roll and poles',() => {
  for (const path of paths) {
    const s = create(path,{width:320,height:228,near:10})
    const pts = s.project({distance:100},[[0,0,0],[10,5,-50],[0,0,-90],[0,0,-91],[0,0,-101]])
    assert.deepEqual(pts,[{x:160,y:114,s:1,zc:100},{x:180,y:104,s:2,zc:50},
      {x:160,y:114,s:10,zc:10},null,null])
    const [a] = s.project({roll:90},[[10,0,0]])
    close([a.x,a.y],[160,124])
    for (const pitch of [-90,90]) {
      const [p] = s.project({target:[19,27,-6],pitch,yaw:720},[[19,27,-6]])
      close([p.x,p.y],[160,114])
    }
  }
})

test('project() crosses two scratch page boundaries without losing a point',() => {
  const pts = Array.from({length:517},(_,i) => [i*.6,50-i*.2,i-200])
  const project = path => create(path).project({pitch:16,yaw:42},pts)
  assert.deepEqual(project('wasm'),project('js'))
})

test('shortest yaw arc, logarithmic distance and clamped keyframes',() => {
  const p = lerpCamera({yaw:350,distance:10},{yaw:10,distance:40},.5)
  assert.equal(p.yaw,360)
  assert.equal(p.distance,20)
  assert.equal(lerpCamera({}, {zoom:2},3).zoom,2)
  const track = [[0,1],[1,3,'lin'],[2,1,'lin']]
  close(sampleTrack(track,.5),2)
  close(sampleTrack(track,-.5,true),2)
  assert.equal(sampleTrack(track,9),1)
  assert.equal(ease('step',.999),0)
  assert.throws(() => sampleTrack([[0,0],[0,1]],0))
})

test('spring motion is bounded across stalls and can be reset or kicked',() => {
  const a = createSpring(), b = createSpring()
  assert.equal(a.step(1,10),b.step(1,.1))
  a.kick(22); assert.ok(a.velocity > b.velocity)
  for (let i=0;i<200;i++) a.step(10,1/60)
  close(a.value,10)
  a.reset()
  assert.equal(a.value,0)
  assert.equal(a.velocity,0)
})

test('equal-depth order, bias and near/screen rejection',() => {
  const seen = []
  const m = createModel()
  for (const [z,bias,id] of [[0,0,1],[0,0,2],[8,0,3],[-10,40,4],[-550,0,5]]) {
    m.ellipsoid({center:[0,0,z],bias,surface:() => seen.push(id)})
  }
  m.ellipsoid({center:[900,0,0]})
  for (const path of paths) {
    seen.length = 0
    const {stats} = draw(path,[m])
    assert.deepEqual(seen,[4,3,1,2])
    assert.equal(stats.culled,2)
  }
})

test('144 and 145 parts preserve all commands, including the unpacked flat tail',() => {
  for (const n of [1,70,89,90,143,144,145,300]) {
    const models = [make(n)]
    const {stats,log} = draw('auto',models)
    assert.equal(stats.backend,n>144?'js':'wasm')
    assert.equal(stats.fallback,n>144?'parts':null)
    assert.equal(stats.drawn,n)
    assert.equal(stats.packed,n<=89?n:0)
    close(log,draw('js',models).log)
  }
})

test('transform groups do not leak between frames or scenes',() => {
  const models = Array.from({length:9},(_,i) => make(2).setPose({yaw:i*15,position:[0,i,0]}))
  const s = create('auto')
  assert.equal(s.draw(recorder(),{},models.slice(0,8)).backend,'wasm')
  assert.equal(s.draw(recorder(),{},models).fallback,'groups')
  const stats = s.draw(recorder(),{},[models[8],models[8]])
  assert.equal(stats.backend,'wasm')
  assert.equal(stats.drawn,4)
  assert.equal(s.draw(recorder(),{},[]).drawn,0)
  close(draw('wasm',models.slice(1)).log,draw('js',models.slice(1)).log)
})

test('animated local axes, spring scale, arbitrary segment, mutable material',() => {
  const m = make(10)
  const p = m.ellipsoid({breathe:true})
  p.move([30,10,-5]).shape([15,4,12],42,-10).paint({color:'#88ccee',opacity:.53,lineWidth:0})
  const link = m.segment({from:[2,3,4],to:[2,3,55],radius:3})
  link.endpoints([-4,2,22],[5,90,-9],7)
  m.setPose({position:[3,2,4],scale:1.33,yaw:31,stretch:[1.1,.77],lean:16,spin:33,pivot:3,shift:[7,-6],breath:1.19})
  for (const q of ['gloss','flat']) {
    const cam = {roll:31,pitch:-23,yaw:150,distance:440}
    close(draw('wasm',[m],q,cam).log,draw('js',[m],q,cam).log)
  }
})

test('front decal, back-face rejection, seam splitting and long curves',() => {
  const m = createModel()
  let kept, marks = 0
  const points = Array.from({length:549},(_,i) => [i-274,15*Math.sin(i/35)])
  m.ellipsoid({radii:[50,35,20],surface:s => {
    kept = s
    assert.equal(s.decal(0,0,(ctx,k) => {
      close(k,560/540); marks++; ctx.fillRect(-1,-1,2,2)
    }),true)
    assert.equal(s.decal(180,0,()=>assert.fail()),false)
    s.band(12,{steps:313})
    s.stroke(points,{width:1.7})
    assert.equal(s.stroke([[170,0],[160,0]]),false)
  }})
  const left = draw('wasm',[m]), right = draw('js',[m])
  close(left.log,right.log)
  assert.equal(marks,2)
  assert.throws(() => kept.band(0),/only valid/)
})

test('a failed callback restores context, a nested projection is safe',() => {
  for (const backend of paths) {
    const s = create(backend), ctx = recorder(), m = createModel()
    const before = ctx.state()
    m.ellipsoid({surface:surface => {
      assert.throws(() => s.draw(ctx,{},[]),/recursively/)
      assert.equal(s.project({yaw:90},[[0,0,0]])[0].x,240)
      surface.decal(0,0,()=>{ throw new Error('intentional') })
    }})
    assert.throws(() => s.draw(ctx,{},[m]),/intentional/)
    assert.deepEqual(ctx.state(),before)
    assert.equal(s.draw(ctx,{},[make(2)]).drawn,2)
  }
})

test('invalid inputs fail before submitting a corrupt part or frame',() => {
  const m = createModel()
  assert.throws(() => m.ellipsoid({radii:[0,1,2]}))
  assert.throws(() => m.ellipsoid({surface:true}))
  assert.throws(() => m.segment({from:[0,0,0],to:[0,0,0],radius:2}))
  assert.throws(() => m.setPose({scale:NaN}))
  assert.equal(m.count,0)
  assert.throws(() => createScene({light:[0,0,0]}))
  assert.throws(() => createScene({backend:'gpu'}))
  assert.throws(() => createScene().draw(recorder(),{zoom:0},[]))
  assert.throws(() => createScene().draw(recorder(),{},[{}]))
  assert.throws(() => material('red'))
  assert.throws(() => material({opacity:2}))
})

test('cached rings track changing poses, latitudes, style and chunk boundaries',()=>{
  const inst=create('wasm'), direct=create('js')
  const m=createModel()
  let el,n,weight
  m.ellipsoid({radii:[67,52,38],surface:s=>{
    s.band(el,{steps:n,width:weight,lift:1+.001*weight})
    s.stroke([[-18,el],[0,el-1],[18,el]],{color:'#ff931b'})
  }})
  for (const steps of [6,88,255,256,313,1024,36,88]) {
    n=steps
    for(const latitude of [0,-0,0,12,8,55,72,89.9,-76,-66,12,-35,12]) {
      el=latitude
      weight=2+Math.cos(el)
      m.setPose({lean:el,position:[5*weight,0,3]})
      const ctx=recorder(),ref=recorder(),cam={yaw:2*n+el,pitch:-9}
      inst.draw(ctx,cam,[m])
      direct.draw(ref,cam,[m])
      close(ctx.log,ref.log)
    }
  }
  for(const engine of [inst,direct]){
    for (const [bad,steps] of [[90,8],[NaN,36],[-91,8],[0,5],[0,1025],[0,6.5]]){
      el=bad;n=steps
      assert.throws(()=>engine.draw(recorder(),{},[m]))
    }
    engine.dispose()
  }
})
