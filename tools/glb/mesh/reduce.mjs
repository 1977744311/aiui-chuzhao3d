// Preserve glTF data not representable by an assembly, including the original
// joint hierarchy, inverse bind matrices, skin weights, UVs and animation clips.
import {MeshoptSimplifier as simplify} from 'meshoptimizer/simplifier'
import {createCanvas,decodeImage,encodePNG,makeIO} from '../platform.mjs'

export function recommendMesh({root}){
  return !!(root.listSkins().length || root.listAnimations().length ||
    root.listMaterials().some(m=>m.getBaseColorTexture()) ||
    root.listMeshes().some(m=>m.listPrimitives().some(p=>p.listTargets().length || p.getAttribute('COLOR_0'))))
}

function count(p){
  const n=(p.getIndices()||p.getAttribute('POSITION'))?.getCount()||0
  return p.getMode()===4?Math.floor(n/3):[5,6].includes(p.getMode())?Math.max(n-2,0):0
}
export function indicesOf(p){
  const src=p.getIndices()?.getArray(),n=p.getAttribute('POSITION').getCount()
  const len=src?.length??n,mode=p.getMode(),get=i=>src?src[i]:i
  if(![4,5,6].includes(mode)||mode===4&&len%3!==0)throw new Error('Expected triangles, strip or fan')
  const out=new Uint32Array(count(p)*3)
  for(let i=2,j=0;i<len;i+=mode===4?3:1){
    const flip=mode===5 && (i&1)
    out[j++]=get(mode===6?0:flip?i-1:i-2)
    out[j++]=get(flip?i-2:i-1)
    out[j++]=get(i)
  }
  if(out.some(i=>i>=n))throw new Error('Invalid triangle index')
  return out
}
function attribute(a){
  if(a.getArray() instanceof Float32Array)return a.getArray()
  const data=new Float32Array(a.getCount()*a.getElementSize()),v=[]
  for(let i=0;i<a.getCount();i++)data.set(a.getElement(i,v),i*a.getElementSize())
  return data
}
function reducePrimitive(doc,p,goal){
  const pos=p.getAttribute('POSITION')
  if(!pos || pos.getElementSize()!==3)throw new Error('Expected VEC3 POSITION')
  const xyz=attribute(pos)
  if(!xyz.every(Number.isFinite))throw new Error('Invalid vertex')
  const indices=indicesOf(p)
  if(indices.length<=goal*3)return
  const terms=[['NORMAL',.055],['TEXCOORD_0',.3],['COLOR_0',.1]]
  const fields=terms.filter(([key])=>p.getAttribute(key)).map(([key,w])=>{
    const a=p.getAttribute(key)
    if(a.getCount()!==pos.getCount())throw new Error('Invalid attribute length')
    return {a:attribute(a),width:a.getElementSize(),w}
  })
  const weights=fields.flatMap(x=>Array(x.width).fill(x.w))
  const attrs=new Float32Array(pos.getCount()*weights.length)
  let cursor=0
  for(let i=0;i<pos.getCount();i++)for(const f of fields){
    for(let k=0;k<f.width;k++)attrs[cursor++]=f.a[i*f.width+k]
  }
  const flags=['RegularizeLight']
  const [keep,error]=weights.length?
    simplify.simplifyWithAttributes(indices,xyz,3,attrs,weights.length,weights,null,goal*3,1,flags):
    simplify.simplify(indices,xyz,3,goal*3,1,flags)
  if(!keep.length||keep.length>=indices.length)return
  const [remap,total]=simplify.compactMesh(keep)
  const buf=pos.getBuffer()||doc.getRoot().listBuffers()[0]
  for(const owner of [p,...p.listTargets()])for(const semantic of owner.listSemantics()){
    const a=owner.getAttribute(semantic),old=a.getArray(),width=a.getElementSize()
    if(a.getCount()!==pos.getCount())throw new Error('Invalid attribute length')
    const next=new old.constructor(total*width)
    for(let i=0;i<remap.length;i++){
      const dst=remap[i]
      if(dst>=total)continue
      for(let k=0;k<width;k++)next[dst*width+k]=old[i*width+k]
    }
    owner.setAttribute(semantic,doc.createAccessor(a.getName()).setType(a.getType()).setNormalized(a.getNormalized()).setArray(next).setBuffer(buf))
  }
  const out=total<=65535?new Uint16Array(keep):keep
  p.setIndices(doc.createAccessor().setType('SCALAR').setArray(out).setBuffer(buf)).setMode(4)
  return error
}
export async function resizeImage(texture,limit){
  const [w,h]=texture.getSize()||[]
  if(!w||!h||w*h>16777216)throw new Error('Texture size cannot be decoded within 16 megapixels')
  const k=Math.min(1,limit/Math.max(w,h))
  const width=Math.max(1,Math.round(w*k)),height=Math.max(1,Math.round(h*k))
  const image=await decodeImage(texture.getImage(),texture.getMimeType())
  const canvas=createCanvas(width,height),ctx=canvas.getContext('2d')
  try{
    ctx.imageSmoothingEnabled=true
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(image,0,0,width,height)
    return canvas
  }finally{image.close?.()}
}
export async function reduce(opened,{triangles=12000,texture=1024}={},progress=()=>{}){
  if(!Number.isInteger(triangles)||triangles<128||triangles>200000)throw new Error('Expected 128..200000 triangles')
  if(![128,256,512,1024,2048].includes(texture))throw new Error('Expected texture edge 128, 256, 512, 1024 or 2048')
  const {doc,root,filename,sha256,bytes}=opened
  const primitives=root.listMeshes().flatMap(m=>m.listPrimitives()).filter(p=>count(p)>0)
  const original=primitives.reduce((n,p)=>n+count(p),0)
  if(!original || original>2000000 || primitives.length>10000)throw new Error('Use a scene with 1..2000000 triangles and at most 10000 primitives')
  const warnings=new Set()
  for(const extension of root.listExtensionsUsed())if(['EXT_meshopt_compression','KHR_meshopt_compression','KHR_draco_mesh_compression'].includes(extension.extensionName))extension.dispose()
  progress('decimate')
  await simplify.ready
  const stats=[]
  for(const p of primitives){
    const before=count(p),goal=Math.max(4,Math.ceil(before*triangles/original))
    const error=before>goal?reducePrimitive(doc,p,goal):undefined
    stats.push({before,goal,after:count(p),error})
  }
  const output=stats.reduce((n,r)=>n+r.after,0)
  if(output>triangles)warnings.add('TRIANGLE_TARGET_EXCEEDED')
  for(const a of root.listAccessors())if(!a.listParents().some(p=>p!==root))a.dispose()
  progress('texture')
  const textures=[]
  let pixels=0
  for(const t of root.listTextures()){
    const size=t.getSize()
    if(!size||!['image/png','image/jpeg','image/webp'].includes(t.getMimeType())){
      warnings.add('TEXTURE_DECODE_SKIPPED')
      continue
    }
    if(Math.max(...size)>texture){
      const c=await resizeImage(t,texture)
      try{t.setImage(await encodePNG(c)).setMimeType('image/png')}
      finally{c.width=c.height=1}
    }
    const now=t.getSize()
    textures.push({before:size,after:now})
    pixels+=now[0]*now[1]
    if(pixels>32*1024*1024)throw new Error('Too many textures. Choose a smaller texture size.')
  }
  const glb=await makeIO().writeBinary(doc)
  const report={format:'chuzhao3d/mesh-1',source:{file:filename,bytes,sha256,triangles:original},
    triangles:output,triangleTarget:triangles,parts:primitives.length,textureLimit:texture,textures,primitives:stats,
    skins:root.listSkins().length,joints:root.listSkins().reduce((s,v)=>s+v.listJoints().length,0),
    animations:root.listAnimations().map(a=>({name:a.getName(),channels:a.listChannels().length})),
    glbBytes:glb.length,warnings:[...warnings]}
  return {glb,report}
}
