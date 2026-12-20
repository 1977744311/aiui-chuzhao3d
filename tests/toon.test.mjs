import test from 'node:test'
import assert from 'node:assert/strict'
import {createCanvas} from '@napi-rs/canvas'
import {createToonPlayer} from '../chuzhao3d.js'

const pixel=(context,x=64,y=64)=>Array.from(context.getImageData(x,y,1,1).data)
const context=()=>createCanvas(128,128).getContext('2d')
const layer={side:2,runs:1,data:Buffer.from([4,0,224,7]).toString('base64').replace(/=+$/,'')}
const camera={yaw:0,pitch:0,distance:400,zoom:1}
function asset(reverse=false){
  const parts=[
    {id:'back',center:[0,0,12],radii:[32,32,18],color:'#0000ff'},
    {id:'front',center:[0,0,-18],radii:[18,18,8],color:'#f01000'}
  ]
  const node=()=>({name:'anonymous',parent:-1,trs:[0,0,0,0,0,0,1,1,1,1]})
  return {format:'chuzhao3d/toon-1',name:'anonymous',
    model:{format:'chuzhao3d/1',groups:[{id:'root',parts:reverse?parts.reverse():parts}]},
    maps:[{center:[0,0,12],radius:[32,32,18],layers:Array(6).fill(layer)}],
    origin:[0,0,0],unitsPerMetre:1,nodes:[node(),node()],
    slots:[{id:'back',node:0,map:0},{id:'front',node:1}],
    clips:[{name:'slide',duration:1,tracks:[{node:1,path:'translation',mode:'LINEAR',times:[0,1],values:[0,0,0,44,0,0]}]},
      {name:'grow',duration:1,tracks:[{node:1,path:'scale',mode:'LINEAR',times:[0,1],values:[1,1,1,2,2,2]}]}]}
}
for(const backend of ['js','wasm']){
  test(backend+' front grain hides a mapped surface in both submission orders',()=>{
    for(const reverse of [true,false]){
      const ctx=context()
      const p=createToonPlayer(asset(reverse),{width:128,height:128,backend})
      const render=(settings={})=>{
        const stats=p.draw(ctx,{camera,clear:true,...settings})
        assert.equal(stats.backend,backend)
        assert.equal(stats.submitted,2)
        return pixel(ctx)
      }
      const first=render()
      assert.ok(first[0]>200&&first[1]<50)
      assert.ok(pixel(ctx,90)[1]>190)
      assert.ok(render({clip:'slide',time:1,loop:false})[1]>200)
      assert.ok(render({clip:0,time:1,loop:false,detail:'plain'})[2]>200)
      assert.deepEqual(render(),first)
      assert.ok(render({camera:{...camera,yaw:180}})[1]>200)
      render({clip:'grow',time:1,loop:false})
      assert.ok(pixel(ctx,90)[0]>180)
      assert.deepEqual(render(),first)
      p.dispose()
    }
  })
  test(backend+' reuses clear targets and leaves existing backgrounds intact by default',()=>{
    const p=createToonPlayer(asset(),{width:128,height:128,backend})
    const ctx=context(),bytes=p.workspaceBytes
    ctx.fillStyle='#fa9019';ctx.fillRect(0,0,128,128)
    p.draw(ctx,{camera,mono:true})
    assert.deepEqual(pixel(ctx,0,0),[250,144,25,255])
    assert.equal(pixel(ctx)[0],0)
    assert.equal(pixel(ctx)[2],0)
    for(let i=0;i<30;i++){
      p.draw(ctx,{camera:{...camera,yaw:i*24},clip:0,time:i/10,clear:true})
      assert.equal(pixel(ctx,0,0)[3],0)
      assert.equal(p.workspaceBytes,bytes)
    }
    assert.throws(()=>p.draw(ctx,{clip:5}),/Invalid animation/)
    assert.throws(()=>p.draw(ctx,{clip:'missing'}),/Unknown animation/)
    assert.throws(()=>p.draw(ctx,{detail:'unavailable'}),/Unknown surface/)
    p.dispose();p.dispose()
    assert.equal(p.workspaceBytes,0)
    assert.throws(()=>p.draw(ctx),/disposed/)
  })
}

test('colour storage, pose bindings and dimensions have explicit limits',()=>{
  const create=a=>createToonPlayer(a,{backend:'wasm'})
  const a=asset()
  a.maps[0].layers[0]={...layer,runs:5}
  assert.throws(()=>create(a),/colour runs/)
  const b=asset()
  b.maps[0].layers[0]={...layer,data:'AQDgBw'}
  assert.throws(()=>create(b),/run length/)
  const c=asset()
  c.slots[0].node=100
  assert.throws(()=>create(c),/joint binding/)
  assert.throws(()=>createToonPlayer(asset(),{width:4097,height:4097}),/dimensions/)
  assert.throws(()=>createToonPlayer(asset(),{visibility:'painter'}),/depth/)
})

test('rotating a round part about Y does not change its scale at oblique angles',()=>{
  for(const backend of ['wasm','js']){
    const t=asset()
    t.slots=t.slots.slice(1);t.maps=[]
    t.model.groups[0].parts=[{id:'front',center:[0,0,0],radii:[28,28,28],color:'#32b5e6'}]
    t.clips=[{name:'rotate',duration:1,tracks:[{node:1,path:'rotation',mode:'LINEAR',times:[0,1],
      values:[0,0,0,1,0,1,0,0]}]}]
    const p=createToonPlayer(t,{width:128,height:128,backend})
    const ctx=context()
    const counts=[]
    for(let j=0;j<=16;j++){
      p.draw(ctx,{camera,clip:0,time:j/16,loop:false,clear:true})
      const frame=ctx.getImageData(0,0,128,128).data
      counts.push(frame.filter((v,i)=>i%4===3&&v).length)
    }
    assert.ok(counts[0]>2000)
    assert.equal(new Set(counts).size,1,counts.join('/'))
    p.dispose()
  }
})
