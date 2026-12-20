import {skinAttributes} from '../skin.mjs'
// Build a compact data-only player asset alongside the normal GLB. The viewer
// has no dependency on a DOM, a GLB parser or WebGL.
import {indicesOf,resizeImage} from './reduce.mjs'
import {createPose,multiply} from '../../../src/pose.js'
import {srgb} from '../input.mjs'
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
export function packed(data){
  let s='',out=[]
  for(let i=0;i<data.length;i+=3){
    const a=data[i],b=data[i+1]||0,c=data[i+2]||0
    s+=chars[a>>2]+chars[((a&3)<<4)|(b>>4)]
    if(i+1<data.length)s+=chars[((b&15)<<2)|(c>>6)]
    if(i+2<data.length)s+=chars[c&63]
    if(s.length>=16384){out.push(s);s=''}
  }
  return out.join('')+s
}
function encodePixels(rgba,alpha){
  const data=new Uint16Array(rgba.length/4)
  for(let i=0;i<data.length;i++){
    const r=rgba[4*i],g=rgba[4*i+1],b=rgba[4*i+2],a=rgba[4*i+3]
    data[i]=alpha?(r>>4)<<12|(g>>4)<<8|(b>>4)<<4|(a>>4):(r>>3)<<11|(g>>2)<<5|(b>>3)
  }
  return packed(new Uint8Array(data.buffer))
}
export function tracks(root,ids,warn){
  return root.listAnimations().map((clip,i)=>{
    const tracks=[]
    let duration=0
    for(const c of clip.listChannels()){
      const s=c.getSampler(),path=c.getTargetPath(),node=ids.get(c.getTargetNode())
      if(node===undefined){warn('ANIMATION_TARGET_SKIPPED');continue}
      if(path==='weights'){warn('MORPH_IN_GLB_ONLY');continue}
      const input=s.getInput(),output=s.getOutput()
      const times=Array.from(input.getArray()),values=[]
      duration=Math.max(duration,times.at(-1))
      for(let j=0;j<output.getCount();j++)values.push(...output.getElement(j,[]))
      tracks.push({node,path,mode:s.getInterpolation(),times,values})
    }
    return {name:clip.getName()||'Clip '+(i+1),duration,tracks}
  })
}
function skinData(node,ids){
  const skin=node.getSkin()
  if(!skin)return {nodes:[ids.get(node)],bind:identity}
  const inv=skin.getInverseBindMatrices(),joints=skin.listJoints()
  if(!joints.length||joints.length>1024)throw new Error('Expected a skin with up to 1024 joints')
  const bind=[]
  for(let i=0;i<joints.length;i++)bind.push(...(inv?inv.getElement(i,[]):identity))
  return {nodes:joints.map(n=>ids.get(n)),bind}
}
function updateBounds(bounds,p,indices,weights,m){
  for(let j=0;j<3;j++){
    let x=0
    for(let k=0;k<4;k++){
      if(!weights[k])continue
      const at=16*indices[k]+j
      x+=(p[0]*m[at]+p[1]*m[at+4]+p[2]*m[at+8]+m[at+12])*weights[k]/255
    }
    bounds.lo[j]=Math.min(bounds.lo[j],x)
    bounds.hi[j]=Math.max(bounds.hi[j],x)
  }
}
function vertices(p,skin,info,tex,matrices,bounds,warn,attributes){
  const attr=name=>p.getAttribute(name)
  const pos=attr('POSITION'),normal=attr('NORMAL'),color=attr('COLOR_0')
  const j=attributes?.j??attr('JOINTS_0'),w=attributes?.w??attr('WEIGHTS_0'),skinned=skin&&j&&w
  if(skin&&!skinned)throw new Error('Missing JOINTS_0 / WEIGHTS_0')
  if(attr('JOINTS_1'))warn('FOUR_WEIGHTS_IN_PLAYER')
  const transform=info?.getExtension('KHR_texture_transform')
  const uv=attr('TEXCOORD_'+(transform?.getTexCoord()??info?.getTexCoord()??0))
  const scale=transform?.getScale()||[1,1],offset=transform?.getOffset()||[0,0],angle=transform?.getRotation()||0
  const co=Math.cos(angle),sn=Math.sin(angle)
  const factor=p.getMaterial()?.getBaseColorFactor()||[1,1,1,1]
  const alpha=p.getMaterial()?.getAlphaMode()||'OPAQUE'
  const len=pos.getCount(),data=new ArrayBuffer(len*40)
  const f=new Float32Array(data),u=new Uint8Array(data),h=new Uint16Array(data),b=new Int8Array(data)
  if(tex>=0&&!uv)warn('NO_UV')
  if(alpha==='BLEND')warn('BLEND_AS_MASK_IN_PLAYER')
  if(p.listTargets().length)warn('MORPH_IN_GLB_ONLY')
  for(let i=0;i<len;i++){
    const v=pos.getElement(i,[]),a=uv?.getElement(i,[])||[0,0]
    const n=normal?.getElement(i,[])||[0,0,0],c=color?.getElement(i,[])||[1,1,1]
    const joints=skinned?j.getElement(i,[]):[0,0,0,0]
    const weights=skinned?w.getElement(i,[]):[1,0,0,0]
    if(!v.every(Number.isFinite)||!a.every(Number.isFinite)||!weights.every(x=>Number.isFinite(x)&&x>=0))throw new Error('Invalid vertex')
    const sum=weights[0]+weights[1]+weights[2]+weights[3]
    if(!sum)throw new Error('Unweighted skinned vertex')
    const q=weights.map(t=>Math.round(255*t/sum))
    q[q.indexOf(Math.max(...q))]+=255-q[0]-q[1]-q[2]-q[3]
    const at=40*i
    f.set(v,10*i)
    f[10*i+3]=offset[0]+a[0]*scale[0]*co-a[1]*scale[1]*sn
    f[10*i+4]=offset[1]+a[0]*scale[0]*sn+a[1]*scale[1]*co
    for(let k=0;k<4;k++){
      if(!Number.isInteger(joints[k])||joints[k]<0||joints[k]>=matrices.length/16)throw new Error('Joint index outside skin')
      if(k<3){
        b[at+36+k]=Math.round(Math.max(-1,Math.min(1,n[k]))*127)
        u[at+20+k]=srgb(factor[k]*c[k])
      }
      h[20*i+12+k]=joints[k]
      u[at+32+k]=q[k]
    }
    u[at+23]=alpha==='OPAQUE'?255:Math.round((c[3]??1)*factor[3]*255)
    updateBounds(bounds,v,joints,q,matrices)
  }
  return packed(u)
}
export function hierarchy(root,warn){
  const ids=new Map(),nodes=[]
  const add=node=>{
    if(ids.has(node))return ids.get(node)
    const parent=node.getParentNode()?add(node.getParentNode()):-1
    const id=nodes.length
    nodes.push({name:node.getName(),parent,trs:[...node.getTranslation(),...node.getRotation(),...node.getScale()]})
    ids.set(node,id)
    return id
  }
  for(const n of root.listNodes())add(n)
  const clips=tracks(root,ids,warn)
  return {ids,nodes,clips}
}
export async function pack(opened,report,{playerTexture=512,recover=false}={}){
  const {root,scene,filename}=opened
  if(![128,256,512,1024,2048].includes(playerTexture))throw new Error('Unsupported player texture size')
  const warnings=new Set(report.warnings),warn=msg=>warnings.add(msg)
  const {ids,nodes,clips}=hierarchy(root,warn)
  const surfaces=[],maps=[],textures=new Map()
  const positiveScale=nodes.every(n=>n.trs.slice(7).every(x=>x>0))&&
    clips.every(c=>c.tracks.every(t=>t.path!=='scale'))
  const world=createPose(nodes,clips)()
  const bounds={lo:[Infinity,Infinity,Infinity],hi:[-Infinity,-Infinity,-Infinity]}
  const list=[]
  scene.traverse(node=>{if(node.getMesh())list.push(node)})
  let points=0,triangles=0,texturePixels=0
  for(const node of list){
    if(node.getExtension('EXT_mesh_gpu_instancing'))warn('INSTANCES_IN_GLB_ONLY')
    const rig=skinData(node,ids)
    const m=new Float64Array(rig.bind.length)
    for(const [i,k] of rig.nodes.entries())multiply(m,16*i,world,16*k,rig.bind,16*i)
    for(const p of node.getMesh().listPrimitives()){
      if(![4,5,6].includes(p.getMode())){warn('POINTS_OR_LINES_SKIPPED');continue}
      const pos=p.getAttribute('POSITION'),n=pos.getCount()
      const mat=p.getMaterial(),t=mat?.getBaseColorTexture(),info=mat?.getBaseColorTextureInfo()
      const mask=mat&&mat.getAlphaMode()!=='OPAQUE'
      const ix=indicesOf(p)
      points+=n;triangles+=ix.length/3
      if(points>400000||triangles>400000||surfaces.length>2048)throw new Error('Selected mesh is too large for the software player. Try fewer triangles.')
      let map=-1
      if(t){
        const key=root.listTextures().indexOf(t)+'-'+Number(mask)
        if(!textures.has(key)){
          try{
            const canvas=await resizeImage(t,playerTexture)
            try{
              const {width,height}=canvas
              texturePixels+=width*height
              if(texturePixels>4194304)throw new Error('limit')
              const rgba=canvas.getContext('2d').getImageData(0,0,width,height).data
              textures.set(key,maps.length)
              maps.push({width,height,alpha:!!mask,data:encodePixels(rgba,mask)})
            }finally{canvas.width=canvas.height=1}
          }catch{textures.set(key,-1);warn('TEXTURE_DECODE_SKIPPED')}
        }
        map=textures.get(key)
      }
      if(!p.getAttribute('TEXCOORD_'+(info?.getExtension('KHR_texture_transform')?.getTexCoord()??info?.getTexCoord()??0)))map=-1
      const attrs=recover?skinAttributes(node,p,ix):null
      if(attrs?.repaired)warn('SKIN_WEIGHTS_INFERRED')
      surfaces.push({name:node.getName(),...rig,count:n,triangles:ix.length/3,
        vertices:vertices(p,node.getSkin(),info,map,m,bounds,warn,attrs),indices:packed(new Uint8Array(ix.buffer)),
        map,cull:!mat?.getDoubleSided()&&positiveScale,
        wrap:[info?.getWrapS()||10497,info?.getWrapT()||10497],
        cutoff:mask?Math.round(255*(mat.getAlphaMode()==='MASK'?mat.getAlphaCutoff():.5)):0})
    }
  }
  if(!points)throw new Error('No triangles in the active scene')
  const center=bounds.lo.map((a,i)=>(a+bounds.hi[i])/2),size=Math.max(...bounds.lo.map((v,i)=>bounds.hi[i]-v))
  if(!(Number.isFinite(size)&&size>0))throw new Error('Invalid mesh bounds')
  const asset={format:'chuzhao3d/mesh-1',name:filename.replace(/\.glb$/i,''),nodes,clips,center,size,maps,surfaces}
  report.player={points,triangles,textureSizes:maps.map(m=>[m.width,m.height]),clips:clips.map(c=>({name:c.name,duration:c.duration,tracks:c.tracks.length}))}
  report.warnings=[...warnings]
  return asset
}
