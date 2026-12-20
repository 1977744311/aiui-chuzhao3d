import {toonBytes} from '../wasm-bytes.js'
import {makeView,viewport} from '../camera.js'
import {readMaps} from './paint.js'
let compiled

// One lazy instance per live player. Only pose matrices and a 16-double
// camera cross the JS/Wasm boundary on subsequent frames.
export function nativePaint(asset,bindings,options){
  const screen=viewport(options),{width,height}=screen
  if(!compiled)compiled=new WebAssembly.Module(toonBytes())
  const ex=new WebAssembly.Instance(compiled).exports
  const stride=ex.STRIDE.value
  if(stride!==120)throw new Error('Unexpected toon record layout')
  let offset=65536
  function reserve(bytes){
    const at=offset
    offset=(offset+bytes+7)&~7
    return at
  }
  const records=reserve(bindings.length*stride)
  const joints=new Map()
  for(const {node} of bindings)if(!joints.has(node))joints.set(node,reserve(13*8))
  const fields=readMaps(asset,true)
  for(const field of fields.values()){
    field.at=reserve(96)
    for(const layer of field.layers)if(layer)layer.at=reserve(layer.out.byteLength)
  }
  const palette=reserve(bindings.length*67*4)
  const count=width*height,depth=reserve(count*4),owners=reserve(count*4),rgba=reserve(count*4)
  const pages=Math.ceil(offset/65536)
  if(pages>1)ex.memory.grow(pages-1)
  const buffer=ex.memory.buffer
  const u=new Uint32Array(buffer),h=new Uint16Array(buffer),f=new Float64Array(buffer)
  for(const field of fields.values()){
    f.set(field.center,field.at/8);f.set(field.radius,field.at/8+3)
    for(const [i,layer] of field.layers.entries()){
      if(!layer)continue
      const at=field.at/4+12+i*2
      u[at]=layer.at;u[at+1]=layer.side
      h.set(layer.out,layer.at/2)
    }
  }
  const slots=new Map(asset.slots.map(s=>[s.id,s.map]))
  for(const [i,b] of bindings.entries()){
    const at=records+stride*i
    f.set(b.center,at/8)
    for(let k=0;k<3;k++)f.set(b.axes[k],at/8+3+3*k)
    u[at/4+24]=joints.get(b.node)
    u[at/4+25]=fields.get(slots.get(b.id))?.at||0
    const rgb=parseInt(b.color.slice(1),16)
    u[at/4+26]=(rgb>>16)|(rgb&0xff00)|((rgb&255)<<16)
  }
  ex.palette(records,bindings.length,palette)
  const targets=new WeakMap(),pixels=new Uint8ClampedArray(buffer,rgba,count*4)
  function draw(ctx,camera,transforms,detail,clear,mono){
    const v=makeView(camera,screen)
    f.set(v.C,0);f.set(v.f,3);f.set(v.r,6);f.set(v.u,9)
    f[12]=v.focal;f[13]=v.cx;f[14]=v.cy;f[15]=v.near
    for(const [node,ptr] of joints)f.set(transforms[node],ptr/8)
    let target
    if(clear){
      target=targets.get(ctx)
      if(!target){
        target=ctx.createImageData(width,height)
        targets.set(ctx,target)
      }
    }else{
      target=ctx.getImageData(0,0,width,height)
      pixels.set(target.data)
    }
    const flags=(clear?1:0)|(detail?2:0)|(mono?4:0)
    const drawn=ex.render(width,height,records,bindings.length,depth,owners,rgba,flags)
    target.data.set(pixels)
    ctx.putImageData(target,0,0)
    return drawn
  }
  return {draw,bytes:buffer.byteLength}
}
