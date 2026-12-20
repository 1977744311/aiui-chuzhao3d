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
    if(b>a)visit(y*w+a,y*w+b,coeff,a,dy)
  }
}
// Silhouette coverage alone cannot tell if the surface seen through a
// gap is the back of an object. Compare the first hit along each ray.
function scan(p,view,w,visit){
  rays(p,view,w,(lo,hi,c,x,dy)=>{
    const [cx,,rx,ry,k,base,gx,gy,bulge]=c
    const rem=1-dy*dy/(ry*ry)
    const center=cx+k*dy
    for(let i=lo;i<hi;i++,x++){
      const dx=(x+.5-center)/rx
      const q=base+gx*(x+.5-cx)+gy*dy+bulge*Math.sqrt(Math.max(0,rem-dx*dx))
      visit(i,q)
    }
  })
}
// Candidate selection must not depend on a particular Canvas backend's
// antialiasing, clipping edge or colour interpolation. Use the same first
// surface for scoring, material assignment and the depth diagnostic.
export function firstHit(parts,view,w){
  const depth=new Float64Array(w*w),owner=new Int32Array(w*w).fill(-1)
  let id=0
  const hit=(i,q)=>{
    if(q>depth[i]&&q*view.near<=1){depth[i]=q;owner[i]=id}
  }
  for(const part of parts){scan(part,view,w,hit);id++}
  return {depth,owner}
}
export function surfaceError(depth,reference,size){
  let count=0,behind=0,ahead=0
  for(let i=0;i<depth.length;i++)if(depth[i]&&reference[i]){
    count++
    const delta=(1/depth[i]-1/reference[i])/size
    if(delta>.04)behind++
    if(delta<-.04)ahead++
  }
  return {behind:count?rounded(behind/count):0,ahead:count?rounded(ahead/count):0}
}
function adjust(p,frames,w,by) {
  for(const f of frames)if(f.near)scan(p,f.view,w,(i,q)=>{
    f.counts[i]+=by
    if(q>f.min[i]&&q<f.max[i])f.near[i]+=by
  })
  else rays(p,f.view,w,(lo,hi)=>{
    const {counts}=f
    for(let i=lo;i<hi;i++)counts[i]+=by
  })
}
function score(p,frames,w) {
  let value=0
  for(const f of frames)if(f.near)scan(p,f.view,w,(i,q)=>{
    if(!f.counts[i])value+=f.target[i]
    if(q>f.max[i])value-=2
    else if(!f.near[i]&&q>f.min[i])value+=3
  })
  else rays(p,f.view,w,(lo,hi)=>{
    const {counts,target}=f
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

export function refine(asset,photos,w,exact,size) {
  const out=structuredClone(asset)
  const parts=partsOf(out)
  const start=parts.map(clone)
  const screen=viewport({width:w,height:w})
  const frames=photos.map(p=>{
    const target=new Int8Array(w*w)
    for(let i=0;i<w*w;i++)target[i]=p.rgba[4*i+3]?8:-10
    const frame={view:makeView(p.camera,screen),counts:new Int16Array(w*w),target}
    if(size){
      frame.near=new Int16Array(w*w)
      frame.min=new Float64Array(w*w).fill(Infinity)
      frame.max=new Float64Array(w*w).fill(Infinity)
      for(let i=0;i<w*w;i++)if(p.depth[i]){
        const z=1/p.depth[i]
        frame.min[i]=1/(z+.035*size)
        frame.max[i]=1/(z-.035*size)
      }
    }
    return frame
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
export function recolor(asset,photos,w,exact,analytic=false) {
  const out=structuredClone(asset)
  const parts=partsOf(out)
  const bins=parts.map(()=>new Uint32Array(3*256))
  const counts=new Uint32Array(parts.length)
  if(analytic){
    const screen=viewport({width:w,height:w})
    for(const {camera,rgba} of photos){
      const {owner}=firstHit(parts,makeView(camera,screen),w)
      for(let i=0;i<owner.length;i++){
        const id=owner[i]
        if(id<0||!rgba[4*i+3])continue
        counts[id]++
        for(let k=0;k<3;k++)bins[id][k*256+rgba[4*i+k]]++
      }
    }
  }else{
    const ids=structuredClone(asset),colors=new Map()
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
  }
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
