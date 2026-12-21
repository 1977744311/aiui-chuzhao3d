import assert from 'node:assert/strict'
import test from 'node:test'
import {createCanvas} from '@napi-rs/canvas'
import {createModel,createScene} from '../examples/aiui/chuzhao3d.js'
import {qualityBudget} from '../src/quality.js'
import {recorder,close} from './record.mjs'
import {exhibits} from '../examples/web/catalog.js'

function sequence(target) {
  const controller=qualityBudget(target)
  let now=0
  return function run(gap,cost,duration) {
    for(let end=now+duration;now<end;now+=gap)controller.finish(now,now+cost)
    return controller.levelAt(now)
  }
}

test('low callback rate alone does not reduce quality and goals are visibility-specific',()=>{
  const cheap=sequence(60), heavy=sequence(25)
  assert.equal(cheap(34,3,60000),0)
  assert.equal(heavy(35,29,60000),0)
  for(const [visibility,goal] of [['depth',25],['contour',40],['painter',60]]) {
    const scene=createScene({quality:'auto',visibility})
    const stats=exhibits[0].create().draw(recorder(),scene)
    assert.equal(stats.auto.targetFPS,goal)
    assert.equal(stats.auto.level,'full')
    assert.equal(stats.quality,'auto')
    assert.equal(stats.visibility,visibility)
    scene.dispose()
  }
  for(const targetFPS of [0,-1,NaN,Infinity,241,'25'])assert.throws(()=>createScene({targetFPS}),/FPS/)
  assert.throws(()=>createScene({quality:'hidden'}),/quality|gloss/)
})

test('a single hitch cannot force a downgrade, overload is sustained, recovery backs off after a bounce',()=>{
  const run=sequence(40)
  assert.equal(run(20,9,1100),0)
  assert.equal(run(230,230,230),0)
  assert.equal(run(20,9,1250),0)
  const hold=sequence(40)
  assert.equal(hold(50,32,1450),0)
  assert.equal(hold(50,32,100),1)
  assert.equal(hold(50,32,1550),2)
  assert.equal(hold(20,5,7000),2)
  assert.equal(hold(20,5,3100),1)
  assert.equal(hold(50,32,3000),2)
  assert.equal(hold(20,5,54000),2)
  assert.equal(hold(20,5,28000),0)
})

test('auto preserves faces, alpha, draw order and visibility, and reports the actual shading mix',()=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,'performance')
  let now=0
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}})
  try {
    for(const backend of ['js','wasm'])for(const visibility of ['painter','contour','depth']){
      const scene=createScene({backend,visibility,quality:'auto',targetFPS:40})
      const model=createModel()
      let marked=0
      for(const [x,r] of [[-160,6],[-112,16],[-40,34]])
        model.ellipsoid({center:[x,0,0],radii:[r,r,r]})
      model.ellipsoid({center:[40,0,0],radii:[6,6,6],material:{color:'#224455',opacity:.55}})
      model.ellipsoid({center:[110,0,0],radii:[6,6,6],surface:s=>{
        s.decal(0,0,c=>{marked++;c.fillRect(-1,-1,2,2)})
        now+=25
      }})
      let i=0
      const draw=(quality,at=i++*50)=>{
        now=at
        const ctx=recorder()
        const state=ctx.state()
        const stats=scene.draw(ctx,{},[model],quality)
        assert.equal(stats.drawn,5)
        assert.equal(stats.visibility,visibility)
        assert.equal(stats.backend,backend)
        assert.equal(stats.fallback,null)
        assert.deepEqual(state,ctx.state())
        return {stats,log:ctx.log}
      }
      const full=draw()
      assert.equal(full.stats.auto.level,'full')
      for(let j=1;j<=68;j++){
        const {stats,log}=draw()
        const index=j<=30?0:j<=60?1:2
        assert.deepEqual(stats.auto,{targetFPS:40,level:['full','balanced','economy'][index],simplified:index,drawMs:25})
        assert.equal(log.filter(c=>c[0]==='stroke').length,5)
        assert.equal(log.filter(c=>c[0]==='fillRect').length,1)
      }
      assert.equal(marked,69)
      const fixed=draw('gloss')
      assert.equal(fixed.stats.auto,undefined)
      close(fixed.log,full.log)
      assert.equal(draw().stats.auto.level,'full')
      assert.equal(draw('flat').stats.quality,'flat')
      for(let j=0;j<34;j++)draw()
      assert.equal(draw().stats.auto.level,'balanced')
      assert.equal(draw('auto',now+2000).stats.auto.level,'full')
      assert.equal(draw('auto',0).stats.auto.level,'full')
      scene.resetQuality()
      assert.equal(draw().stats.auto.level,'full')
      scene.dispose()
      assert.throws(()=>scene.resetQuality(),/disposed/)
    }
  } finally {Object.defineProperty(globalThis,'performance',before)}
})

test('no gradients gives the same explicit flat fallback, without timing or changing visibility',()=>{
  const ctx=recorder()
  ctx.createRadialGradient=undefined
  const scene=createScene({quality:'auto'})
  const stats=scene.draw(ctx,{},[])
  assert.equal(stats.quality,'flat')
  assert.equal(stats.auto,undefined)
  assert.equal(stats.visibility,'depth')
  scene.dispose()
})

test('two scenes have separate budgets and a failed frame cannot force the next tier',()=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,'performance')
  let now=0, fail=false
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}})
  const a=createScene({quality:'auto',targetFPS:40}), b=createScene({quality:'auto',targetFPS:25})
  const m=createModel()
  m.ellipsoid({radii:[8,8,8],surface:()=>{
    assert.throws(()=>a.resetQuality(),/during a frame/)
    now+=24
    if(fail)throw Error('surface failed')
  }})
  try {
    for(let i=0;i<50;i++){
      now=i*52
      a.draw(recorder(),{},[m])
      assert.equal(b.draw(recorder(),{},[]).auto.level,'full')
    }
    now=2600
    assert.equal(a.draw(recorder(),{},[m]).auto.level,'balanced')
    b.resetQuality()
    fail=true
    for(let i=51;i<88;i++){
      now=i*52
      assert.throws(()=>a.draw(recorder(),{},[m]),/surface failed/)
    }
    fail=false
    assert.equal(a.draw(recorder(),{},[m]).auto.level,'full')
    assert.equal(b.draw(recorder(),{},[]).auto.targetFPS,25)
  } finally {a.dispose();b.dispose();Object.defineProperty(globalThis,'performance',before)}
})

test('the perspective silhouette protects elongated parts in both backends',()=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,'performance')
  let now=0
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}})
  try {
    for(const visibility of ['depth','contour']) for(const backend of ['js','wasm']) {
      const scene=createScene({visibility,backend,quality:'auto',targetFPS:40})
      const model=createModel()
      // Local projection has radius 11. The actual outline is almost 60 px.
      model.ellipsoid({radii:[11,11,360],center:[53,0,0]})
      model.ellipsoid({radii:[8,8,8],center:[-110,0,0],surface:()=>{now+=25}})
      for(let i=0;i<65;i++) {
        now+=25
        const c=recorder()
        const stats=scene.draw(c,{},[model])
        assert.equal(stats.auto.simplified,0)
        if(i===64) {
          assert.equal(stats.auto.level,'economy')
          assert.ok(c.log.some(row=>row[0]==='ellipse'&&row[3]>59))
        }
      }
      scene.dispose()
    }
  } finally {Object.defineProperty(globalThis,'performance',before)}
})

test('every adaptive tier matches between JS and Wasm across the four exhibits',()=>{
  // Control timing only. All positions, clipping and pixels use the real SDK.
  const before=Object.getOwnPropertyDescriptor(globalThis,'performance')
  const models=exhibits.map(entry=>entry.create(true))
  const canvases=[0,1].map(()=>createCanvas(480,352).getContext('2d'))
  let now=0, calls=0
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now+(calls++?25:0)}})
  try {
    for(const visibility of ['painter','contour','depth']) {
      const scenes=['js','wasm'].map(backend=>createScene({visibility,backend,quality:'auto',targetFPS:40,materialCache:false}))
      const counts={full:0,balanced:0,economy:0}
      try {
        for(let i=0;i<73;i++){
          const level=i<=30?'full':i<=60?'balanced':'economy'
          const offset=i-(i<=30?0:i<=60?31:61)
          const model=models[offset%4]
          const options={yaw:[-43,72,160][Math.floor(offset/4)],pitch:14,time:offset/12,zoom:1.12}
          const frames=scenes.map((scene,j)=>{
            const c=canvases[j]
            c.clearRect(0,0,480,352)
            now=50*i
            calls=0
            if(offset>=12){scene.draw(c,{},[]);return null}
            const stats=model.draw(c,scene,options)
            assert.equal(stats.auto.level,level)
            assert.equal(stats.visibility,visibility)
            assert.equal(stats.backend,scene.backend)
            assert.equal(stats.fallback,null)
            assert.ok(stats.drawn>0)
            return {stats, pixels:Buffer.from(c.getImageData(0,0,480,352).data)}
          })
          if(offset>=12)continue
          const [js,wasm]=frames
          assert.equal(js.stats.drawn,wasm.stats.drawn)
          assert.equal(js.stats.auto.simplified,wasm.stats.auto.simplified)
          assert.ok(js.pixels.equals(wasm.pixels),visibility+' '+level+' pose '+offset)
          counts[level]+=js.stats.auto.simplified
        }
        assert.equal(counts.full,0)
        assert.ok(counts.balanced>0 && counts.economy>counts.balanced)
      } finally { for(const scene of scenes)scene.dispose() }
    }
  } finally {Object.defineProperty(globalThis,'performance',before)}
})
