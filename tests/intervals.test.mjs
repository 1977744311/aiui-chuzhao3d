import test from 'node:test'
import assert from 'node:assert/strict'
import {createDepth} from '../src/depth.js'
import {depthBytes} from '../src/wasm-bytes.js'
import {createScene,createModel} from '../chuzhao3d.js'
import {recorder} from './record.mjs'

test('disposal is explicit, idempotent and cannot interrupt a callback',()=>{
  for(const backend of ['js','wasm'])for(const visibility of ['painter','depth','contour']){
    const scene=createScene({backend,visibility})
    const toy=createModel()
    let saved
    toy.ellipsoid({radii:[12,13,14],surface:s=>{
      saved=s
      assert.throws(()=>scene.dispose(),/during a frame/)
    }})
    scene.draw(recorder(),{},[toy])
    assert.equal(scene.disposed,false)
    scene.dispose();scene.dispose()
    assert.equal(scene.disposed,true)
    assert.throws(()=>scene.draw(recorder(),{},[toy]),/disposed/)
    assert.throws(()=>scene.project({},[]),/disposed/)
    assert.throws(()=>saved.decal(0,0,()=>{}),/callback/)
  }
})

test('one initialization per Wasm instance and bounded memory across repeated frames',()=>{
  for(const [w,h,slots] of [[480,352,0],[96,118,144]]){
    const ex=new WebAssembly.Instance(new WebAssembly.Module(depthBytes)).exports
    assert.equal(ex.init(480,352,-1),0)
    assert.ok(ex.init(w,h,slots)>0)
    assert.equal(ex.init(w,h,slots),0)
    const buffer=ex.memory.buffer
    for(let i=0;i<100;i++){
      ex.clear()
      const p=[80,90,12,16,0,.02,0,0,.001,.1,2,1]
      assert.equal(slots?ex.mask(0,5,3,...p):ex.raster(...p),-1)
      assert.equal(ex.memory.buffer,buffer)
    }
    assert.ok(buffer.byteLength<=(slots?12:24)*65536)
  }
})

// Deliberately scalar oracle, including the outer fringe used by Canvas AA.
function oracle(w,h) {
  const z=new Float64Array(w*h)
  return ([cx,cy,rx,ry,shear,base,gx,gy,bulge,near,pad,opaque])=>{
    const half=Math.sqrt(rx*rx+shear*shear*ry*ry)
    const l=Math.max(0,Math.floor(cx-half-pad)),r=Math.min(w,Math.ceil(cx+half+pad))
    const sx=1/(rx*rx),sy=1/(ry*ry)
    const out=[]
    let hits=0,masked=0
    for(let y=Math.max(0,Math.floor(cy-ry-pad));y<Math.min(h,Math.ceil(cy+ry+pad));y++){
      const dy=y+.5-cy,rem=1-dy*dy*sy
      let start=-1
      for(let x=l;x<r;x++){
        const dx=x+.5-(cx+shear*dy),disc=rem-dx*dx*sx
        const inv=base+gy*dy+gx*(x+.5-cx)+bulge*Math.sqrt(Math.max(0,disc))
        if(inv<=near&&inv>=z[y*w+x]){
          if(disc>=0){hits++;if(opaque)z[y*w+x]=inv}
          if(start<0)start=x===l?0:x
        }else{
          masked++
          if(start>=0)out.push([start,y,x-start])
          start=-1
        }
      }
      if(start>=0)out.push([start,y,w-start])
    }
    return !hits?0:!masked?-1:out
  }
}
test('row bounds and tangents match every scalar run across ties, clipping and shear',()=>{
  let seed=0x123456
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  for(const [width,height] of [[1,1],[8,7],[63,46],[144,112]]){
    const pair=[false,true].map(w=>createDepth({width,height},w))
    for(let frame=0;frame<16;frame++){
      const reference=oracle(width,height)
      for(const p of pair)p.clear()
      let previous
      for(let i=0;i<48;i++){
        const params=i%11===10?previous:[
          width*(random()*1.7-.3),height*(random()*1.7-.3),.1+random()**2*width*.35,.1+random()**2*height*.38,
          (random()-.5)*7,.008+.02*random(),(random()-.5)*.0002,(random()-.5)*.0002,
          .012*random(),random()<.7?.1:.022,1.5+3*random(),Number(random()>.2)]
        if(i%9===0)for(let j=0;j<4;j++)params[j]=Math.ceil(params[j])+(j<2?.5:0)
        const expected=reference(params)
        for(const p of pair){
          const n=p.raster(...params)
          if(n<=0)assert.equal(n,expected)
          else{
            const spans=[]
            p.clip({beginPath(){},rect(x,y,w,h){for(let j=0;j<h;j++)spans.push([x,y+j,w])},clip(){}},n)
            assert.deepEqual(spans,expected)
          }
        }
        previous=params
      }
    }
  }
})

test('the small Wasm pool is bounded, reuses releases and never aliases live scenes',async()=>{
  const real=globalThis.WebAssembly
  let instances=0
  globalThis.WebAssembly={Module:real.Module,Instance:class {
    constructor(module){instances++;return new real.Instance(module)}
  }}
  try{
    const {createScene,clearSceneCache,createModel}=await import('../chuzhao3d.js?cache')
    const m=createModel()
    m.ellipsoid({center:[0,0,0],radii:[18,12,20]})
    const open=(visibility,options={})=>{
      const s=createScene({visibility,backend:'wasm',...options})
      assert.equal(s.draw(recorder(),{},[m]).drawn,1)
      return s
    }
    for(let i=0;i<8;i++)for(const v of ['depth','contour','painter']){
      const s=open(v)
      s.dispose();s.dispose()
    }
    assert.equal(instances,3)
    const x=open('depth'),y=open('depth')
    assert.equal(instances,5)
    x.dispose()
    clearSceneCache()
    assert.equal(y.draw(recorder(),{},[m]).drawn,1)
    y.dispose()
    open('depth',{reuse:false}).dispose()
    assert.equal(instances,7)
    open('depth').dispose()
    assert.equal(instances,7)
    open('depth',{width:1024}).dispose()
    open('depth',{width:1024}).dispose()
    assert.equal(instances,11)
    clearSceneCache()
    open('depth').dispose()
    assert.equal(instances,13)
    clearSceneCache()
  }finally{globalThis.WebAssembly=real}
})
