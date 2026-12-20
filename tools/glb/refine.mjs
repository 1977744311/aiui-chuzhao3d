// Coordinate descent on the silhouettes of the original mesh, not the
// bounding boxes. Coverage counts keep a part covered by another part from
// being charged twice. This runs only on the desktop.
import { makeView,viewport,projectTo } from '../../src/camera.js'
import { footprint } from '../../src/depth.js'
import { createAssembly,createScene } from '../../chuzhao3d.js'
import { createCanvas } from './platform.mjs'
import { hex } from './input.mjs'
import { add,mul,length,rounded,clamp } from './math.mjs'

const partsOf=asset=>asset.groups.flatMap(g=>g.parts)
const clone=p=>({center:p.center.slice(),axes:p.axes.map(v=>v.slice())})
function rays(p,view,w,visit) {
  const [F,U,S]=p.axes,c=p.center
  const loc=projectTo(view,...c,{})
  const data=[loc.x,loc.y,0,loc.zc]
  const coeff=footprint(view,{c,F,U,S},data,0)
  if(!coeff)return
  const [cx,cy,rx,ry,k]=coeff
  const lo=Math.max(0,Math.ceil(cy-ry-.5)),hi=Math.min(w-1,Math.floor(cy+ry-.5))
  for(let y=lo;y<=hi;y++){
    const dy=y+.5-cy
    const r=rx*Math.sqrt(Math.max(0,1-dy*dy/(ry*ry)))
    const a=Math.max(0,Math.ceil(cx+dy*k-r-.5))
    const b=Math.min(w,Math.floor(cx+dy*k+r-.5)+1)
    if(b>a)visit(y*w+a,y*w+b)
  }
}
function adjust(p,frames,w,by) {
  for(const {view,counts} of frames)rays(p,view,w,(lo,hi)=>{
    for(let i=lo;i<hi;i++)counts[i]+=by
  })
}
function score(p,frames,w) {
  let value=0
  for(const {view,counts,target} of frames)rays(p,view,w,(lo,hi)=>{
    for(let i=lo;i<hi;i++)if(!counts[i])value+=target[i]
  })
  return value
}
function variants(p,original,step) {
  const options=[p]
  const axes=p.axes
  for(let i=0;i<3;i++)for(const sign of [-1,1]){
    const r=clone(p)
    const d=length(axes[i]),a=length(original.axes[i])
    r.axes[i]=mul(axes[i],clamp(d+step*sign*a,.6*a,1.5*a)/d)
    options.push(r)
    const s=clone(p)
    s.center=add(s.center,mul(original.axes[i],.55*sign*step))
    options.push(s)
  }
  return options
}

export function refine(asset,photos,w,exact) {
  const out=structuredClone(asset)
  const parts=partsOf(out)
  const start=parts.map(clone)
  const screen=viewport({width:w,height:w})
  const frames=photos.map(p=>{
    const target=new Int8Array(w*w)
    for(let i=0;i<w*w;i++)target[i]=p.rgba[4*i+3]?8:-10
    return {view:makeView(p.camera,screen),counts:new Int16Array(w*w),target}
  })
  for(const part of parts)adjust(part,frames,w,1)
  for(const step of [.28,.20,.14,.09,.05])for(const [i,p] of parts.entries()){
    if(exact.has(p.id))continue
    adjust(p,frames,w,-1)
    let best=-Infinity,bestPart
    for(const q of variants(p,start[i],step)) {
      const val=score(q,frames,w)
      if(val>best){best=val;bestPart=q}
    }
    p.axes=bestPart.axes.map(axis=>axis.map(rounded));p.center=bestPart.center.map(rounded)
    adjust(p,frames,w,1)
  }
  return out
}

// An ID render assigns visible texture samples to the parts that represent
// them. Use per-channel medians to resist seams and bright isolated texels.
export function recolor(asset,photos,w,exact) {
  const out=structuredClone(asset),ids=structuredClone(asset)
  const parts=partsOf(out)
  const bins=parts.map(()=>new Uint32Array(3*256))
  const counts=new Uint32Array(parts.length)
  const colors=new Map()
  for(const [i,p] of partsOf(ids).entries()){
    const rgb=[(i+1)&255,(i*137+37)%255,(i*59+121)%255]
    colors.set(rgb[0]*65536+rgb[1]*256+rgb[2],i)
    const color=hex(rgb)
    p.material={lineWidth:0,shine:false,tones:[color,color,color,color]}
  }
  const canvas=createCanvas(w,w),ctx=canvas.getContext('2d')
  const assembly=createAssembly(ids),scene=createScene({width:w,height:w,backend:'wasm',visibility:'depth',capacity:parts.length>144?1024:144})
  for(const {camera,rgba} of photos){
    ctx.clearRect(0,0,w,w)
    scene.draw(ctx,camera,assembly.models,'flat')
    const pixels=ctx.getImageData(0,0,w,w).data
    for(let i=0;i<pixels.length;i+=4) {
      if(!rgba[i+3]||pixels[i+3]!==255)continue
      const id=colors.get(pixels[i]*65536+pixels[i+1]*256+pixels[i+2])
      if(id===undefined)continue
      counts[id]++
      for(let k=0;k<3;k++)bins[id][k*256+rgba[i+k]]++
    }
  }
  scene.dispose()
  canvas.width=canvas.height=1
  for(const [i,p] of parts.entries()){
    if(counts[i]<5||exact.has(p.id))continue
    const rgb=[0,1,2].map(k=>{
      let sum=0
      for(let j=0;j<256;j++){
        sum+=bins[i][k*256+j]
        if(sum>=counts[i]*.5)return j
      }
      return 255
    })
    p.material.color=hex(rgb)
  }
  return out
}
