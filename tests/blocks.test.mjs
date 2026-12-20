import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDepth } from '../src/depth.js'
import { depthBytes } from '../src/wasm-bytes.js'
import { createScene, createModel } from '../chuzhao3d.js'
import { canonical } from './straight.mjs'
import { recorder, close } from './record.mjs'

test('the 480 × 352 batch and single-mask buffers share a bounded depth arena', () => {
  const mod = new WebAssembly.Module(depthBytes)
  for(const capacity of [144,1024]){
    const ex = new WebAssembly.Instance(mod).exports
    const start = ex.init(480,352,0,capacity)
    assert.ok(start)
    const bytes = ex.memory.buffer.byteLength
    assert.equal(ex.spanCapacity(),240*352)
    assert.ok(start+4*ex.spanCapacity()<=bytes)
    assert.ok(bytes<=(capacity===144?17:18)*65536)
    assert.equal(ex.submit(0,145),-2)
    assert.equal(ex.submit(1024,1),-2)
    assert.equal(ex.submit(-1,1),-2)
    assert.equal(ex.submit(0,0),-2)
  }
})

// In this test the scalar JS scanner receives the same conics as the native
// block. Compare all rect heights and the full directed path after joining straight grid edges.
function compare(width,height,outline,layers,capacity=144) {
  const scalar=createDepth({width,height},false,outline,capacity)
  const native=createDepth({width,height},true,outline,capacity)
  const n=layers.length
  const data=new Float64Array(n*24)
  const frame={data,projected:0,paint:n*16,order:n*23}
  const parts=layers.map(([x,y,rx,ry,shear,z,gx,gy,b,opacity=1,lineWidth=1.6],i)=>{
    data[frame.order+i]=x==null ? -1 : i
    data[i*16]=x
    data[i*16+1]=y
    data[i*16+4]=Math.sqrt(rx*rx+shear*shear*ry*ry)
    data.set([rx,ry,shear,z,gx,gy,b],frame.paint+7*i)
    return {material:{opacity,lineWidth}}
  })
  let batches=0, masks=0, longest=0
  for(const order of [null,Array.from({length:n},(_,i)=>data[frame.order+i])]){
    scalar.clear()
    let end=0
    for(let j=0;j<n;j++){
      if(j===end){
        end=native.block.batch(j,order,n,parts,frame,.1)
        batches++
        assert.ok(end>j&&end<=Math.min(n,j+144))
      }
      const m=parts[j].material
      const actual=native.block.select(j)
      if(data[frame.order+j]<0||!m.opacity){assert.equal(actual,0); continue}
      const expected=scalar.raster(...layers[j].slice(0,9),.1,1.5+.64*m.lineWidth,Number(m.opacity===1))
      if(expected<=0){assert.equal(actual,expected);continue}
      assert.ok(actual>0)
      const a=recorder(), b=recorder()
      scalar.clip(a,expected,data,16*j,m)
      native.clip(b,actual,data,16*j,m)
      if(outline) {
        assert.ok(b.log.length<=a.log.length)
        close(canonical(a.log),canonical(b.log))
      } else close(a.log,b.log)
      masks++
      longest=Math.max(longest,actual)
    }
  }
  return {batches,masks,longest}
}

test('compact and wide clips match across layout thresholds and tall merged runs',()=>{
  for(const [w,h] of [[1,512],[511,512],[512,511],[470,513],[1053,94],[73,4097]]){
    const layers=[
      [w*.5,h*.49,w*.16,h*.47,0,.05,0,0,0],
      [w*.5,h*.51,w*.41,h*.48,0,.04,0,0,.001],
      [w*.7,h*.46,w*.44,h*.19,.3,.035,-.00002,.00006,.005,.4,4],
      [null],[w*.1,h*.3,12,32,1,.07,0,0,.01,0]
    ]
    const result=compare(w,h,false,layers)
    if(w>1)assert.ok(result.masks>=2)
  }
})

test('an oversized mask remains readable, then the next block resumes in the same frame',()=>{
  for(const outline of [false,true]){
    const h=outline?1080:2500
    // A long vertical run compresses to just two points. Tilt multiple
    // independent occluders so even the compact path exceeds 4096 words.
    const result=outline ? compare(1230,h,true,[
      ...Array.from({length:26},(_,i)=>[220+i*30,540,10,470,.25,.05,0,0,0]),
      [610,540,650,550,0,.03,0,0,0],
      [220,540,3,9,0,.01,0,0,0],
      [380,540,30,98,.1,.04,0,0,.001]
    ]) : compare(47,h,outline,[
      [23,h/2,8,h/2-5,0,.05,0,0,0],
      [23,h/2,20,h/2-1,0,.03,0,0,0],
      [23,h/2,4,18,0,.01,0,0,0],
      [23,h/2,20,98,.1,.04,0,0,.001]
    ])
    assert.ok(result.longest>4096)
    assert.ok(result.batches>=4)
  }
})

test('an extended frame preserves masks, sentinels and blends across the 144-part boundary',()=>{
  const layers=Array.from({length:1024},(_,i)=>i%31===0 ? [null] :
    [15+(i%13),30+(i%9),7,6,.7,.025+i*.00001,0,.00003,.001,i%13===0?0:i%7===0?.3:1])
  for(const outline of [false,true]){
    const r=compare(56,60,outline,layers,1024)
    assert.ok(r.batches>=16)
    assert.ok(r.masks>500)
  }
})

test('surface edits to later materials affect future masks without replaying a callback',()=>{
  for (const visibility of ['depth','contour']) for (const opacity of [0,.4,1]){
    const result=['js','wasm'].map(backend=>{
      const scene=createScene({backend,visibility})
      const figure=createModel()
      const ctx=recorder()
      let callbacks=0
      const first=figure.ellipsoid({center:[-47,0,0],radii:[20,20,20],bias:200,surface(){
        callbacks++
        first.paint({opacity:0})
        cover.paint({opacity,lineWidth:7})
      }})
      const cover=figure.ellipsoid({center:[24,0,-50],radii:[26,26,18],bias:120})
      figure.ellipsoid({center:[26,0,5],radii:[9,9,9]})
      figure.ellipsoid({center:[-47,0,20],radii:[4,4,4]})
      const stats=scene.draw(ctx,{},[figure])
      assert.equal(callbacks,1)
      assert.equal(stats.drawn,opacity===.4?3:2)
      scene.dispose()
      return ctx.log
    })
    close(...result)
  }
})

test('a narrow tall viewport retains exact directed contour segments',()=>{
  const shapes=[[23,4200,8,4195,0,.05,0,0,0],[23,4200,20,4199,0,.03,0,0,0]]
  assert.ok(compare(47,8400,true,shapes).masks>0)
})
