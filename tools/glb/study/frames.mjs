// The same pose and camera drive the independent triangle and ellipsoid
// renderers. Do not fit the camera separately; doing so would hide drift.
import {createHash} from 'node:crypto'
import {createToonPlayer} from '../../../chuzhao3d.js'
import {createMeshPlayer} from '../../../chuzhao-mesh.js'
import {createCanvas} from '../platform.mjs'
import {diff} from '../compare.mjs'
import {holdout} from '../convert.mjs'

const edge=192,options={width:edge,height:edge}
const angles=[[17,15],[116,-7]],times=[.125,.5,.875]
const lens=(yaw,pitch,scale=1)=>({yaw,pitch,distance:840/scale,zoom:scale*edge/(210*1.85)})
const ratio=(x,y)=>y?+(x/y).toFixed(5):null
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
function crop(pixels,margin=1){
  const last=edge-1
  for(let j=0;j<edge;j++)for(let i=0;i<margin;i++){
    if(pixels[4*(i*edge+j)+3]||pixels[4*((last-i)*edge+j)+3]||
       pixels[4*(j*edge+i)+3]||pixels[4*(j*edge+last-i)+3])return true
  }
  return false
}
// Allow for root motion outside the rest box. Only the source determines
// framing. Use a single scale for the whole clip, including its rename run.
function framing(ref,c){
  for(const scale of [1,.75,.5,.25]){
    let ok=true
    for(const [yaw,pitch] of angles)for(const t of times){
      ref.render({clip:c.sourceIndex,time:c.duration*t,camera:lens(yaw,pitch,scale),loop:false,lighting:0})
      if(crop(ref.pixels,4)||!ref.pixels.some((v,i)=>i%4===3&&v!==0)){ok=false;break}
    }
    if(ok)return scale
  }
  return .125
}
export function frames(toon,original,scales){
  const q=createToonPlayer(toon,options)
  const ref=original?createMeshPlayer(original,options):null
  const canvas=createCanvas(edge,edge),ctx=canvas.getContext('2d')
  const sums=[],moves=[]
  const draw=(clip,time,camera)=>{
    ctx.clearRect(0,0,edge,edge)
    q.draw(ctx,{camera,clip,time,loop:false,detail:'grain'})
    const out=ctx.getImageData(0,0,edge,edge).data
    sums.push(digest(out))
    return out
  }
  try{
    for(const [,yaw,pitch] of holdout)draw(-1,0,lens(yaw,pitch))
    for(const [index,c] of toon.clips.entries()){
      const scale=ref?framing(ref,c):scales[index]
      let match=0,union=0,empty=0,cropped=0,worst=1,sourceChanges=false,outputChanges=false
      for(const [yaw,pitch] of angles){
        const source=new Set(),result=new Set()
        for(const t of times){
          const camera=lens(yaw,pitch,scale),time=c.duration*t,after=draw(index,time,camera)
          if(!ref)continue
          ref.render({clip:c.sourceIndex,time,camera,loop:false,lighting:0})
          const before=ref.pixels,r=diff(before,after,edge,edge)
          if(!r.match&&!r.missed)empty++
          if(crop(before)||crop(after))cropped++
          match+=r.match;union+=r.match+r.missed+r.excess
          worst=Math.min(worst,r.iou)
          source.add(digest(before))
          result.add(sums.at(-1))
        }
        sourceChanges||=source.size>1
        outputChanges||=result.size>1
      }
      if(ref)moves.push({index,scale,sourceIndex:c.sourceIndex,sourceChanges,outputChanges,match,union,empty,cropped,worst,iou:ratio(match,union)})
    }
    const total=key=>moves.reduce((a,b)=>a+b[key],0)
    const motion=moves.length?{frames:moves.length*angles.length*times.length,sourceChanges:total('sourceChanges'),
      outputChanges:total('outputChanges'),empty:total('empty'),cropped:total('cropped'),
      iou:ratio(total('match'),total('union')),worst:Math.min(...moves.map(m=>m.worst)),clips:moves}:null
    return {sums,motion}
  }finally{
    q.dispose();ref?.dispose();canvas.width=canvas.height=1
  }
}
export function shapeHash(t){
  // Omit metadata, retain all geometry, relative joint data and baked pixels.
  return digest(JSON.stringify({
    groups:t.model.groups.map(g=>g.parts.map(({id,...rest})=>rest)),
    slots:t.slots.map(({id,...rest})=>rest),
    nodes:t.nodes.map(({name,...rest})=>rest),
    clips:t.clips.map(({name,...rest})=>rest),maps:t.maps,origin:t.origin,units:t.unitsPerMetre
  }))
}
