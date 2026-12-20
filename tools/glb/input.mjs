import {skinAttributes} from './skin.mjs'
import { multiply } from '../../src/pose.js'
import { createCanvas,decodeImage,makeIO,fileData,registerDecoders } from './platform.mjs'
import { add,sub,mul,dot,length,cross,bounds,clamp } from './math.mjs'

export const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4
export const srgb=x=>Math.round(255*clamp(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055,0,1))
export const hex=rgb=>'#'+rgb.map(x=>clamp(Math.round(x),0,255).toString(16).padStart(2,'0')).join('')
function wrap(x,mode) {
  if(mode===33071)return clamp(x,0,1)
  if(mode===33648)return 1-Math.abs(1-(x-2*Math.floor(x/2)))
  return x-Math.floor(x)
}
const blend=(a,b,c,i,u,v)=>a[i]+(b[i]-a[i])*u+(c[i]-a[i])*v
async function sampler(material,prim,textures,warn){
  const factor=material?.getBaseColorFactor()||[1,1,1,1]
  const alpha=material?.getAlphaMode()||'OPAQUE'
  if(alpha!=='OPAQUE')warn('ALPHA_APPROXIMATED')
  const texture=material?.getBaseColorTexture(),info=material?.getBaseColorTextureInfo()
  const transform=info?.getExtension('KHR_texture_transform')
  const texcoord=transform?.getTexCoord()??info?.getTexCoord()??0
  const uv=prim.getAttribute('TEXCOORD_'+texcoord),color=prim.getAttribute('COLOR_0')
  const scale=transform?.getScale()||[1,1],offset=transform?.getOffset()||[0,0],angle=transform?.getRotation()||0
  const co=Math.cos(angle),sn=Math.sin(angle)
  const wrapS=info?.getWrapS(),wrapT=info?.getWrapT()
  if(texture&&!uv)warn('NO_UV')
  if(texture&&uv&&!textures.has(texture)){
    try{
      const [w,h]=texture.getSize()||[]
      if(!(w>0&&h>0&&w*h<=16777216))throw new Error('unsupported image size')
      const image=await decodeImage(texture.getImage(),texture.getMimeType())
      const k=Math.min(1,1024/Math.max(w,h)),width=Math.max(1,Math.round(k*w)),height=Math.max(1,Math.round(k*h))
      const ctx=createCanvas(width,height).getContext('2d')
      try {
        ctx.drawImage(image,0,0,width,height)
        textures.set(texture,{data:ctx.getImageData(0,0,width,height).data,width,height})
      } finally {
        image.close?.()
        ctx.canvas.width=1
        ctx.canvas.height=1
      }
    }catch{textures.set(texture,null);warn('TEXTURE_DECODE_SKIPPED')}
  }
  const tex=uv&&textures.get(texture)
  const base=factor.slice(0,3).map(srgb)
  function append(p,i){
    const [x,y]=uv?uv.getElement(i,[]):[0,0]
    const ch=color?color.getElement(i,[]):[1,1,1]
    p.push(offset[0]+co*x*scale[0]-sn*y*scale[1],offset[1]+sn*x*scale[0]+co*y*scale[1],...ch.slice(0,3))
    return p
  }
  function sample(tri,u,v) {
    if(!tex&&!color)return base
    const [a,b,c]=tri
    let pos=0
    if(tex){
      const x=Math.min(tex.width-1,Math.floor(wrap(blend(a,b,c,3,u,v),wrapS)*tex.width))
      const y=Math.min(tex.height-1,Math.floor(wrap(blend(a,b,c,4,u,v),wrapT)*tex.height))
      pos=4*(y*tex.width+x)
    }
    return [0,1,2].map(j=>srgb(factor[j]*(tex?linear(tex.data[pos+j]/255):1)*(color?blend(a,b,c,5+j,u,v):1)))
  }
  return {append,sample,opacity:alpha==='BLEND'?factor[3]:1,textured:!!tex,varying:!!tex||!!color}
}
function point(m,[x,y,z]){
  return [m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]]
}
// A skinned mesh is evaluated in the joint hierarchy, even when the mesh
// node has an unrelated transform. In a rest pose many exporters produce
// effectively identical matrices with float noise across UV seams.
function restPose(node,prim,warn,attributes){
  const skin=node.getSkin(),world=node.getWorldMatrix()
  if(!skin)return p=>point(world,p)
  const inv=skin.getInverseBindMatrices()
  const palette=skin.listJoints().map((joint,i)=>{
    const out=new Float64Array(16),m=joint.getWorldMatrix()
    if(!inv)return m
    multiply(out,0,m,0,inv.getElement(i,[]),0)
    return out
  })
  const {j:joints,w:weights}=attributes
  if(!joints||!weights||!palette.length)throw new Error('Missing skin attributes')
  if(prim.getAttribute('JOINTS_1'))warn('FOUR_WEIGHTS_IN_PLAYER')
  if(palette.every(m=>m.every((x,k)=>Math.abs(x-world[k])<=2e-5*Math.max(1,Math.abs(world[k])))))
    return p=>point(world,p)
  const j=[],w=[]
  return (p,i)=>{
    joints.getElement(i,j);weights.getElement(i,w)
    const out=[0,0,0]
    let sum=0
    for(let k=0;k<4;k++){
      if(!w[k])continue
      if(!palette[j[k]]||w[k]<0)throw new Error('Invalid skin influence')
      const v=point(palette[j[k]],p)
      for(let d=0;d<3;d++)out[d]+=v[d]*w[k]
      sum+=w[k]
    }
    if(!(sum>0))throw new Error('Unweighted skinned vertex')
    return mul(out,1/sum)
  }
}
function instanceTransform(inst,index,p) {
  if(!inst)return p
  const get=(key,other)=>inst.getAttribute(key)?.getElement(index,[])||other
  const s=get('SCALE',[1,1,1]),q=get('ROTATION',[0,0,0,1]),t=get('TRANSLATION',[0,0,0])
  const v=p.map((x,i)=>x*s[i]),r=cross(q,v)
  return add(t,add(v,mul(add(mul(r,q[3]),cross(q,r)),2)))
}
function indices(prim,total){
  const idx=prim.getIndices()?.getArray(),mode=prim.getMode()
  const n=idx?idx.length:total,at=i=>idx?idx[i]:i,tri=[]
  if(mode===4&&n%3!==0)throw new Error('Incomplete triangles')
  for(let i=2;i<n;i+=mode===4?3:1){
    const a=mode===6?0:i-2,b=i-1
    const ids=mode===5&&i%2?[at(b),at(a),at(i)]:[at(a),at(b),at(i)]
    if(ids.some(x=>!Number.isInteger(x)||x<0||x>=total))throw new Error('Triangle index outside position accessor')
    tri.push(ids)
  }
  return tri
}
function label(name) {
  const clean=(name||'mesh').replace(/[^\p{L}\p{N}_.-]+/gu,'_').replace(/^[.-]+/,'').slice(0,50)
  return clean||'mesh'
}
// Merge coincident positions across UV seams for connectivity, retaining the
// original individual texture coordinates for sampling.
export function components(primitive){
  const {points,faces}=primitive
  const parent=new Int32Array(points.length)
  const unique=new Map()
  points.forEach((v,i)=>{
    const key=Math.round(v[0]*1e6)+','+Math.round(v[1]*1e6)+','+Math.round(v[2]*1e6)
    if(!unique.has(key))unique.set(key,i)
    parent[i]=unique.get(key)
  })
  const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i}
  for(const [a,b,c] of faces) {
    const p=root(a)
    parent[root(b)]=p;parent[root(c)]=p
  }
  const objects=new Map()
  for(const face of faces){
    const key=root(face[0])
    const [a,b,c]=face.map(i=>points[i])
    const area=.5*length(cross(sub(b,a),sub(c,a)))
    if(area<1e-10)continue
    if(!objects.has(key))objects.set(key,{name:primitive.name+'.'+(objects.size+1),node:primitive.node,
      sample:primitive.sample,varying:primitive.varying,opacity:primitive.opacity,triangles:[],points:new Set(),area:0})
    const part=objects.get(key)
    part.triangles.push([a,b,c]);part.area+=area
    part.points.add(a).add(b).add(c)
  }
  return Array.from(objects.values(),p=>({...p,points:[...p.points]}))
}

export async function openGLB(file){
  const {bytes,name:filename,sha256}=await fileData(file)
  const header=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  if(bytes.length<20||header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2||header.getUint32(8,true)!==bytes.length)throw new Error('Expected a complete GLB 2.0 file')
  const io=makeIO()
  const binary=await io.binaryToJSON(bytes),j=binary.json
  // Check declared work before asking a compressed decoder to allocate buffers.
  let expanded=0
  for(const accessor of j.accessors||[]){
    const width=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16})[accessor.type]
    if(!Number.isSafeInteger(accessor.count)||accessor.count<=0||!Number.isInteger(width))
      throw new Error('Invalid accessor size')
    expanded+=accessor.count*width*4
    if(expanded>256*1024*1024)throw new Error('Decoded accessors exceed 256 MiB. Split the model into smaller files.')
  }
  if((j.buffers||[]).some(o=>o.uri)||(j.images||[]).some(o=>o.uri&&!o.uri.startsWith('data:')))
    throw new Error('Only embedded resources are supported')
  const used=new Set(j.extensionsUsed||[])
  await registerDecoders(io,used)
  const doc=await io.readJSON(binary),root=doc.getRoot(),scene=root.getDefaultScene()||root.listScenes()[0]
  if(!scene)throw new Error('GLB has no scene')
  return {doc,root,scene,filename,sha256,used,bytes:bytes.length}
}
export async function readGLB(file,{size=210,nodes:include,binding}={},opened){
  if(!Number.isFinite(size)||size<1||size>1e5)throw new Error('Expected --size from 1 to 100000')
  const {root,scene,filename,sha256,used,bytes}=opened||await openGLB(file)
  const warnings=new Set(),warn=msg=>warnings.add(msg)
  if(root.listAnimations().length)warn('STATIC_POSE_ONLY')
  if(root.listScenes().length>1)warn('DEFAULT_SCENE_ONLY')
  for(const name of used)if(name.startsWith('KHR_materials_'))warn('MATERIAL_APPROXIMATION:'+name)
  const nodes=[]
  scene.traverse(node=>{if(node.getMesh())nodes.push(node)})
  const sourceNodes=nodes.map((n,i)=>({index:i,name:n.getName()||n.getMesh().getName()||'mesh'}))
  if(include?.length)for(const name of include)if(!sourceNodes.some(n=>n.name===name))throw new Error('Unknown mesh node '+name)
  const primitives=[],textures=new Map(),parents=new Map()
  let vertices=0,triangles=0,repairedSkinVertices=0
  for(const [num,node] of nodes.entries()){
    if(include?.length&&!include.includes(sourceNodes[num].name))continue
    const parent=node.getParentNode()
    if(parent&&!parents.has(parent))parents.set(parent,'g'+(parents.size+1)+'-'+label(parent.getName()))
    if(node.getSkin())warn('SKIN_BASE_MESH_ONLY')
    const mesh=node.getMesh()
    const inst=node.getExtension('EXT_mesh_gpu_instancing')
    const repeat=inst?inst.listAttributes()[0]?.getCount()||1:1
    for(const [k,prim] of mesh.listPrimitives().entries()){
      if(![4,5,6].includes(prim.getMode())){warn('POINTS_OR_LINES_SKIPPED');continue}
      if(prim.listTargets().length)warn('MORPH_BASE_MESH_ONLY')
      const pos=prim.getAttribute('POSITION')
      if(!pos||pos.getElementSize()!==3)throw new Error('Missing VEC3 POSITION')
      const count=pos.getCount()
      vertices+=count*repeat
      if(vertices>1500000||repeat>10000)throw new Error('Split the asset or simplify it before conversion')
      const entries=prim.getIndices()?.getCount()??count
      triangles+=(prim.getMode()===4?entries/3:Math.max(0,entries-2))*repeat
      if(triangles>2000000)throw new Error('Split the input above two million triangles')
      const faces=indices(prim,count)
      const attributes=skinAttributes(node,prim,faces)
      if(attributes.repaired){
        repairedSkinVertices+=attributes.repaired
        warn('SKIN_WEIGHTS_INFERRED')
      }
      const joint=binding?.(node,prim,attributes),place=restPose(node,prim,warn,attributes)
      const material=await sampler(prim.getMaterial(),prim,textures,warn)
      for(let n=0;n<repeat;n++){
        const points=Array.from({length:count},(_,i)=>{
          const p=place(instanceTransform(inst,n,pos.getElement(i,[])),i)
          p[2]*=-1
          material.append(p,i)
          if(joint)p.push(joint(i))
          if(!p.every(Number.isFinite))throw new Error('Non-finite vertex values')
          return p
        })
        const name='n'+(num+1)+'-'+label(node.getName()||mesh.getName())+(repeat===1?'':'-i'+n)
        primitives.push({name:name+'.p'+(k+1),node:parent&&!parent.getMesh()?parents.get(parent):name,points,faces,...material})
      }
    }
  }
  if(!triangles)throw new Error('No triangles in the selected scene')
  const {span,center}=bounds(primitives.flatMap(p=>p.points))
  const factor=size/Math.max(...span)
  if(!Number.isFinite(factor)||factor<=0)throw new Error('Degenerate scene')
  for(const primitive of primitives)for(const p of primitive.points)for(let j=0;j<3;j++)p[j]=(p[j]-center[j])*factor
  const parts=primitives.flatMap(components).sort((a,b)=>b.area-a.area)
  if(parts.length>20000)throw new Error('Over 20,000 disconnected components. Merge or select fewer nodes.')
  if(!parts.length)throw new Error('No nondegenerate triangles')
  return {parts,info:{file:filename,sha256,bytes,sourceNodes,selectedNodes:include,
    nodes:nodes.length,triangles,vertices,repairedSkinVertices,components:parts.length,texturedPrimitives:primitives.filter(p=>p.textured).length,
    sourceCenter:[center[0],center[1],-center[2]],unitsPerMetre:factor,normalizedSize:size,warnings:[...warnings]}}
}
