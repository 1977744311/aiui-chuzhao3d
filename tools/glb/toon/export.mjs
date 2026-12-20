// Convert the chosen assembly into standard named ellipsoid meshes. Nodes
// are attached to the source joint hierarchy, with independent local TRS.
// No GLB, original triangles or private extensions are embedded as a shortcut.
import {Document} from '@gltf-transform/core'
import {createAssembly} from '../../../chuzhao3d.js'
import {createPose,multiply} from '../../../src/pose.js'
import {readMaps,tex} from '../../../src/toon/paint.js'
import {createCanvas,makeIO,encodePNG} from '../platform.mjs'
import {cross,dot,mul,length} from '../math.mjs'
import {linear} from '../input.mjs'

const pi=Math.PI
const colour=value=>[1,3,5].map(i=>linear(parseInt(value.slice(i,i+2),16)/255))
function inverse(world,index){
  const k=16*index
  const v=i=>[world[k+i],world[k+i+1],world[k+i+2]]
  const a=v(0),b=v(4),c=v(8),p=v(12)
  const d=dot(a,cross(b,c))
  if(!Number.isFinite(d)||Math.abs(d)<1e-18)throw new Error('Singular joint')
  const out=new Float64Array(16)
  for(const [i,q] of [cross(b,c),cross(c,a),cross(a,b)].entries()){
    for(let j=0;j<3;j++)out[i+4*j]=q[j]/d
    out[12+i]=-dot(p,q)/d
  }
  out[15]=1
  return out
}
function basis(p,source){
  const inv=1/source.unitsPerMetre
  const out=[]
  for(let i=0;i<3;i++){
    const a=mul(p.axes[i],i===2?-inv:inv)
    out.push(a[0],a[1],-a[2],0)
  }
  out.push(...p.center.map((v,k)=>source.origin[k]+v*(k===2?-inv:inv)),1)
  return out
}
function shell(slices,accessor){
  const rows=slices/2,positions=[],uv=[],indices=[]
  for(let i=0;i<=rows;i++)for(let j=0;j<=slices;j++){
    const u=j/slices,v=i/rows
    const az=(u-.5)*2*pi,el=(.5-v)*pi
    positions.push(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el))
    uv.push(u,v)
    if(i===rows||j===slices)continue
    const a=i*(slices+1)+j,b=a+1,c=a+slices+1,d=c+1
    if(i)indices.push(a,c,b)
    if(i+1<rows)indices.push(b,c,d)
  }
  return {uv,positions:accessor('VEC3',new Float32Array(positions)),indices:accessor('SCALAR',new Uint16Array(indices))}
}
function drawMarks(ctx,shape,marks,w,h){
  const [rx,ry,rz]=shape.axes.map(length)
  for(const m of marks){
    const a=m.at[0]*pi/180,b=m.at[1]*pi/180
    const dx=Math.hypot(rx*Math.cos(a),rz*Math.sin(a))*Math.cos(b)
    const dy=Math.hypot(ry*Math.cos(b),Math.sin(b)*Math.hypot(rx*Math.sin(a),rz*Math.cos(a)))
    const [x,y]=m.offset||[0,0],u=w*(.5+a/(2*pi)),v=h*(.5-b/pi)
    for(const wrap of [-1,0,1]){
      ctx.save();ctx.translate(u+wrap*w,v)
      ctx.scale(w/(2*pi*dx),h/(pi*dy))
      ctx.fillStyle=m.color
      if(m.text){
        ctx.font='bold '+m.radius+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle'
        ctx.fillText(m.text,x,y)
      }else{
        ctx.beginPath()
        const [start,end]=m.arc||[0,360]
        ctx.ellipse(x,y,m.radius,m.radiusY??m.radius,(m.tilt||0)*pi/180,start*pi/180,end*pi/180)
        if(m.arc){
          ctx.strokeStyle=m.color;ctx.lineWidth=m.width||1;ctx.lineCap='round';ctx.stroke()
        }else ctx.fill()
      }
      ctx.restore()
    }
  }
}
function tile(p,meta,map,width){
  const h=width/2
  const canvas=createCanvas(width,h),ctx=canvas.getContext('2d')
  ctx.fillStyle=p.color;ctx.fillRect(0,0,width,h)
  if(map){
    const image=ctx.getImageData(0,0,width,h),pixels=image.data
    const [a,b,c]=p.axes
    for(let i=0;i<h;i++){
      const beta=pi*(.5-(i+.5)/h),e=Math.sin(beta),r=Math.cos(beta)
      for(let j=0;j<width;j++){
        const alpha=2*pi*((j+.5)/width-.5)
        const f=Math.sin(alpha)*r,s=-Math.cos(alpha)*r
        const world=k=>p.center[k]+a[k]*f+b[k]*e+c[k]*s
        const color=tex(map,world(0),world(1),world(2))
        if(color===-1)continue
        const k=4*(i*width+j)
        pixels[k]=color&255;pixels[k+1]=color>>8&255;pixels[k+2]=color>>16&255
      }
    }
    ctx.putImageData(image,0,0)
  }
  if(meta.marks?.length)drawMarks(ctx,p,meta.marks,width,h)
  return canvas
}
function buildAtlas(source,objects,details,style,slots) {
  const maps=style==='plain'?new Map():readMaps(source)
  const entries=new Map()
  const jobs=[]
  for(const p of objects){
    const meta=details.get(p.id),map=maps.get(slots.get(p.id))
    if(!map&&!meta.marks?.length)continue
    const size=meta.marks?.length?512:Math.max(24,Math.min(384,Math.ceil(Math.max(...p.axes.map(length))/2)*16))
    jobs.push({p,meta,map,size})
  }
  if(!jobs.length)return {entries}
  jobs.sort((a,b)=>b.size-a.size)
  const edge=jobs.length<=3?1024:2048
  let height
  for(let k=1;k>=.0625;k*=.75){
    let left=0,top=0,band=0
    for(const j of jobs){
      const w=2*Math.max(6,Math.floor(k*j.size/2)),h=w/2
      if(left+w+4>edge){left=0;top+=band;band=0}
      Object.assign(j,{x:left+2,y:top+2,w,h})
      left+=w+4;band=Math.max(band,h+4)
    }
    height=top+band
    if(height<=2048)break
  }
  if(height>2048)throw new Error('Surface atlas exceeds budget')
  const canvas=createCanvas(edge,height),ctx=canvas.getContext('2d')
  for(const {p,meta,map,x,y,w,h} of jobs){
    const c=tile(p,meta,map,w)
    ctx.drawImage(c,x,y)
    // Leave a two-pixel gutter against bilinear sampling of adjacent tiles.
    ctx.drawImage(c,0,0,1,h,x-2,y,2,h);ctx.drawImage(c,w-1,0,1,h,x+w,y,2,h)
    ctx.drawImage(c,0,0,w,1,x,y-2,w,2);ctx.drawImage(c,0,h-1,w,1,x,y+h,w,2)
    c.width=c.height=1
    entries.set(p.id,{x:(x+.5)/edge,y:(y+.5)/height,w:(w-1)/edge,h:(h-1)/height})
  }
  return {canvas,entries}
}

export async function exportToon(data,{style='grain',slices}={}){
  if(!['plain','grain'].includes(style))throw new Error('Unknown style')
  const source=data
  const {nodes,clips,slots,model}=source
  if(!slots.length||slots.length>1024||!(source.unitsPerMetre>0))throw new Error('Invalid part count or scale')
  const rig=createAssembly(model)
  const objects=rig.snapshot()
  const details=new Map(model.groups.flatMap(g=>g.parts).map(p=>[p.id,p]))
  const owner=new Map(slots.map(s=>[s.id,s.node]))
  const sample=createPose(nodes,clips),root=sample()
  if(objects.length!==slots.length)throw new Error('Inconsistent slot count')
  const doc=new Document(),buffer=doc.createBuffer(),scene=doc.createScene(model.name||'Ellipsoids')
  doc.getRoot().setDefaultScene(scene)
  const accessor=(type,a)=>doc.createAccessor().setType(type).setArray(a).setBuffer(buffer)
  const frames=[]
  for(const [i,node] of nodes.entries()){
    const q=node.trs
    const item=doc.createNode(node.name||'joint-'+i).setTranslation(q.slice(0,3)).setRotation(q.slice(3,7)).setScale(q.slice(7,10))
    frames.push(item)
    if(node.parent<0)scene.addChild(item)
    else frames[node.parent].addChild(item)
  }
  const atlas=buildAtlas(source,objects,details,style,new Map(slots.map(s=>[s.id,s.map])))
  let texture
  if(atlas.canvas){
    try{
      texture=doc.createTexture('Ellipsoid surfaces').setImage(await encodePNG(atlas.canvas)).setMimeType('image/png')
    }finally{atlas.canvas.width=atlas.canvas.height=1}
  }
  const spheres=new Map(),meshes=new Map()
  let triangles=0,animated=0
  if(slices!==undefined&&(!Number.isInteger(slices)||slices%2||slices<8||slices>64))throw new Error('Expected even slice count 8..64')
  for(const p of objects){
    const id=owner.get(p.id)
    if(!frames[id])throw new Error('Missing joint for '+p.id)
    const area=atlas.entries.get(p.id),key=area?p.id:p.color+'-'+p.opacity
    const resolution=slices??(p.hasMarks?48:objects.length>250?16:28)
    if(!spheres.has(resolution))spheres.set(resolution,shell(resolution,accessor))
    const sphere=spheres.get(resolution)
    triangles+=sphere.indices.getCount()/3
    if(!meshes.has(key)){
      const mat=doc.createMaterial(key).setMetallicFactor(0).setRoughnessFactor(.57)
      mat.setBaseColorFactor([...(area?[1,1,1]:colour(p.color)),p.opacity])
      if(p.opacity<1)mat.setAlphaMode('BLEND')
      const prim=doc.createPrimitive().setAttribute('POSITION',sphere.positions).setAttribute('NORMAL',sphere.positions)
        .setIndices(sphere.indices).setMaterial(mat)
      if(area){
        mat.setBaseColorTexture(texture)
        const uv=Float32Array.from(sphere.uv,(v,i)=>i%2?area.y+v*area.h:area.x+v*area.w)
        prim.setAttribute('TEXCOORD_0',accessor('VEC2',uv))
      }
      meshes.set(key,doc.createMesh('rounded-'+meshes.size).addPrimitive(prim))
    }
    const local=new Array(16)
    multiply(local,0,inverse(root,id),0,basis(p,source),0)
    frames[id].addChild(doc.createNode(p.id).setMesh(meshes.get(key)).setMatrix(local))
  }
  for(const clip of clips){
    const channels=clip.tracks
    if(!channels.length)continue
    const anim=doc.createAnimation(clip.name)
    for(const track of channels){
      const input=accessor('SCALAR',new Float32Array(track.times))
      const output=accessor(track.path==='rotation'?'VEC4':'VEC3',new Float32Array(track.values))
      const sampler=doc.createAnimationSampler().setInterpolation(track.mode).setInput(input).setOutput(output)
      anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setSampler(sampler).setTargetNode(frames[track.node]).setTargetPath(track.path))
    }
    animated++
  }
  const bytes=await makeIO().writeBinary(doc)
  return {bytes,info:{style,parts:objects.length,triangles,painted:atlas.entries.size,
    animations:animated,bytes:bytes.byteLength}}
}
