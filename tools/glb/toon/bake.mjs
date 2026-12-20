// Bind ordinary fitted ellipsoids to the source rig. The six orthographic
// colour fields live in rest space. They carry no vertices, triangles,
// camera frames, per-view geometry or copies of the source GLB.
import {hierarchy,packed} from '../mesh/pack.mjs'
import {bounds,rounded,length} from '../math.mjs'
import {raster} from '../raster.mjs'

// Drop constant rest tracks and identical intermediate keys. Only translation,
// rotation and positive uniform relative scale preserve rigid part axes.
function simplifyClips(clips,nodes,warn){
  const output=[]
  for(const [sourceIndex,clip] of clips.entries()){
    const tracks=[]
    for(const t of clip.tracks){
      const {path,node,values:v,times,mode}=t
      const offset=path==='rotation'?3:path==='scale'?7:0
      const width=path==='rotation'?4:3
      const rest=nodes[node].trs.slice(offset,offset+width)
      const cubic=mode==='CUBICSPLINE'
      // Exporters often key constant unit scale with a few float ulps of noise.
      if(!cubic&&v.every((x,j)=>Math.abs(x-rest[j%width])<(path==='scale'?1e-5*Math.abs(rest[j%width]):1e-7)))continue
      if(path==='scale'){
        if(cubic||!rest.every(x=>x!==0)||v.some((x,i)=>{
          const ratio=x/rest[i%3]
          return !(ratio>0)||Math.abs(ratio-v[i-i%3]/rest[0])>1e-6
        })){
          warn('SCALE_FROZEN')
          continue
        }
      }
      if(!cubic&&times.length>2&&v.every((x,j)=>x===v[j%width])){
        tracks.push({...t,times:[times[0],times.at(-1)],values:[...v.slice(0,width),...v.slice(0,width)]})
      }else tracks.push(t)
    }
    if(tracks.length)output.push({...clip,sourceIndex,tracks})
    else warn('EMPTY_CLIP_SKIPPED')
  }
  return output
}
export function bindings(root){
  const warnings=new Set(),warn=msg=>warnings.add(msg)
  const {nodes,ids,clips}=hierarchy(root,warn)
  // Track numbers, never labels, identify motion. A weight-only clip
  // doesn't move ellipsoids. Do not show an empty animation in the viewer.
  if(warnings.delete('MORPH_IN_GLB_ONLY'))warnings.add('MORPH_BASE_MESH_ONLY')
  const binding=(node,p)=>{
    const joints=node.getSkin()?.listJoints().map(b=>ids.get(b))
    const w=p.getAttribute('WEIGHTS_0'),j=p.getAttribute('JOINTS_0')
    if(!joints||!w||!j)return ()=>ids.get(node)
    const a=[],b=[]
    return i=>{
      j.getElement(i,a);w.getElement(i,b)
      let best=0
      for(let k=1;k<4;k++)if(b[k]>b[best])best=k
      const id=joints[a[best]]
      if(id===undefined)throw new Error('Joint outside skin')
      return id
    }
  }
  return {binding,nodes,clips:simplifyClips(clips,nodes,warn),warnings}
}

// The component identifier comes from the same source as the fitted part.
// Vote in an ellipsoid-sized neighbourhood. Otherwise use its closest sample.
function bone(p,part){
  const [x,y,z]=p.center
  const nearest=new Map()
  const r=Math.min(...p.axes.map(length))**2*2
  const points=part.points,step=Math.max(1,Math.floor(points.length/16000))
  let id=-1,best=Infinity
  for(let i=0;i<points.length;i+=step){
    const a=points[i],dx=a[0]-x,dy=a[1]-y,dz=a[2]-z
    const d=dx*dx+dy*dy+dz*dz
    if(d<best){best=d;id=a[8]}
    if(d<r)nearest.set(a[8],(nearest.get(a[8])||0)+(r-d))
  }
  let score=0
  for(const [key,w] of nearest)if(w>score){id=key;score=w}
  return id
}
function project(triangles,center,radius,axis,sign,side) {
  const u=(axis+1)%3,v=(axis+2)%3
  const n=side*side
  const depth=new Float32Array(n).fill(-Infinity),rgba=new Uint16Array(n)
  const a=[0,0],b=[0,0],c=[0,0]
  const sx=.5*(side-1)/radius[u],sy=.5*(side-1)/radius[v],offset=(side-1)*.5
  const locate=(out,p)=>{
    out[0]=offset+(p[u]-center[u])*sx
    out[1]=offset+(p[v]-center[v])*sy
  }
  for(const {part,faces} of triangles)for(const tri of faces){
    const [p,q,r]=tri
    locate(a,p);locate(b,q);locate(c,r)
    raster(a,b,c,side,side,(x,y,s,t)=>{
      const index=y*side+x,d=sign*(p[axis]+(q[axis]-p[axis])*s+(r[axis]-p[axis])*t)
      if(d<depth[index])return
      const [red,green,blue]=part.sample(tri,s,t)
      depth[index]=d
      rgba[index]=((red>>3)<<11)|((green>>2)<<5)|(blue>>3)
    })
  }
  // Extend edge colours through a multi-source flood. A fitted silhouette
  // that protrudes slightly past the input should not acquire a black halo.
  const queue=new Uint32Array(n)
  let first=0,end=0
  for(let i=0;i<n;i++)if(depth[i]!==-Infinity)queue[end++]=i
  function visit(i,src){
    if(depth[i]!==-Infinity)return
    depth[i]=0;queue[end++]=i;rgba[i]=rgba[src]
  }
  while(first<end){
    const i=queue[first++]
    if(i%side)visit(i-1,i)
    if((i+1)%side)visit(i+1,i)
    if(i>=side)visit(i-side,i)
    if(i+side<n)visit(i+side,i)
  }
  if(!end)return {side,data:null}
  // A flat palette often fills a whole layer. Retain the raw representation
  // when runs would cost more, e.g. for a detailed photograph.
  const runs=new Uint16Array(n)
  let count=0
  for(let i=0;i<n;){
    if(count+2>=n)return {side,data:packed(new Uint8Array(rgba.buffer))}
    const color=rgba[i],start=i++
    while(i<n&&rgba[i]===color&&i-start<65535)i++
    runs[count++]=i-start
    runs[count++]=color
  }
  return {side,runs:count/2,data:packed(new Uint8Array(runs.buffer,0,2*count))}
}

// A colour field belongs to a connected primitive and a motion region.
// Regions smaller than a typical cluster of grains retain their base tint.
// Fold tiny neighbours into their parent field for continuous UV detail,
// while keeping independent joint transforms on the part itself.
export function bake(input,model,bones,{detail='auto',surfaceSize=320}={}){
  if(!['auto','all','none'].includes(detail))throw new Error('Use auto, all or none for surface detail')
  if(!Number.isInteger(surfaceSize)||surfaceSize<32||surfaceSize>512)throw new Error('Expected a surface edge between 32 and 512')
  const {nodes,clips,warnings}=bones
  const lookup=new Map(input.parts.map(p=>[p.name,p]))
  const slots=[],islands=new Map()
  for(const p of model.groups.flatMap(g=>g.parts)){
    const part=lookup.get(p.id.slice(0,p.id.lastIndexOf('.e')))
    const slot={id:p.id,node:bone(p,part)}
    slots.push(slot)
    if(part.opacity<1||!part.varying||detail==='none')continue
    if(!islands.has(part))islands.set(part,new Map())
    const groups=islands.get(part)
    if(!groups.has(slot.node))groups.set(slot.node,[])
    groups.get(slot.node).push(slot)
  }
  const targets=[]
  for(const [part,groups] of islands){
    const largest=Math.max(...Array.from(groups.values(),g=>g.length))
    const selected=new Map()
    for(const [node,group] of groups){
      if(detail==='auto'&&group.length<largest/3)continue
      const field={faces:[],slots:[],part}
      selected.set(node,field)
      targets.push(field)
    }
    const region=k=>selected.get(k)||selected.get(nodes[k]?.parent)
    for(const [k,group] of groups){
      const field=region(k)
      if(field)field.slots.push(...group)
    }
    for(const tri of part.triangles){
      const x=tri[0][8],y=tri[1][8],z=tri[2][8]
      region(y===z?y:x)?.faces.push(tri)
    }
  }
  const maps=[]
  targets.sort((a,b)=>b.slots.length-a.slots.length)
  let wanted=0
  for(const item of targets){
    if(!item.faces.length)continue
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
    for(const tri of item.faces)for(const p of tri)for(let k=0;k<3;k++){
      lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k])
    }
    const {center,span}=bounds([lo,hi])
    const radius=span.map(x=>Math.max(.001,x*.501))
    const scale=Math.min(1,Math.max(...span)/input.info.normalizedSize*2.25)
    const side=Math.max(16,Math.ceil(surfaceSize*scale))
    Object.assign(item,{center,radius,side})
    wanted+=6*side*side
  }
  // Distribute the finite atlas across all visible regions. Large sheets
  // cannot exhaust the entire budget before a small textured object is seen.
  let remaining=1500000
  const scale=Math.min(1,Math.sqrt(remaining/wanted))
  if(scale<1)warnings.add('SURFACE_BUDGET')
  for(const item of targets){
    if(!item.side)continue
    if(remaining<6*8*8)break
    const {center,radius}=item
    const side=Math.min(Math.floor(Math.sqrt(remaining/6)),Math.max(8,Math.floor(item.side*scale)))
    const layers=[]
    for(let j=0;j<6;j++)layers.push(project([item],center,radius,j>>1,j%2?-1:1,side))
    remaining-=6*side*side
    for(const slot of item.slots)slot.map=maps.length
    maps.push({center:center.map(rounded),radius:radius.map(rounded),layers})
  }
  if(clips.length)warnings.add('RIGID_PART_ANIMATION')
  if(input.info.warnings.includes('MORPH_BASE_MESH_ONLY'))warnings.add('MORPH_BASE_MESH_ONLY')
  return {format:'chuzhao3d/toon-1',name:model.name,model,nodes,clips,slots,maps,detail,
    unitsPerMetre:input.info.unitsPerMetre,origin:input.info.sourceCenter}
}
