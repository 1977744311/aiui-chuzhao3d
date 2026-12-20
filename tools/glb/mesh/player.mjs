import encoded from './wasm.mjs'
import {createPose,multiply} from './pose.mjs'
import {makeView,viewport} from '../../../src/camera.js'
let module
function decode(s,out){
  if(typeof s!=='string'||s.length!==Math.ceil(out.length*4/3))throw new Error('Invalid encoded length')
  let word=0,bits=0,cursor=0
  for(let i=0;i<s.length;i++){
    const c=s.charCodeAt(i)
    const digit=c>=97&&c<=122?c-71:c>=65&&c<=90?c-65:c>=48&&c<=57?c+4:c===43?62:c===47?63:-1
    if(digit<0)throw new Error('Invalid encoded data')
    word=(word<<6)|digit
    bits+=6
    if(bits>=8){bits-=8;out[cursor++]=word>>>bits}
  }
  return out
}
function range(value,limit,zero=1){
  if(!Number.isSafeInteger(value)||value<zero||value>limit)throw new RangeError('Mesh index or size outside budget')
  return value
}
function setup(asset,screen) {
  if(asset?.format!=='chuzhao3d/mesh-1')throw new TypeError('Expected chuzhao3d/mesh-1')
  const {nodes,clips,center,size}=asset
  if(!(size>0&&Number.isFinite(size)&&center?.length===3&&center.every(Number.isFinite)))throw new Error('Invalid bounds')
  const sample=createPose(nodes,clips)
  const {width,height}=screen
  range(width,4096);range(height,4096);range(width*height,4194304)
  let offset=65536
  const allocate=length=>{
    const start=offset
    offset+=Math.ceil(length/16)*16
    if(offset>96*1024*1024)throw new Error('Mesh workspace exceeds 96 MiB. Use fewer triangles or smaller textures.')
    return start
  }
  const image=allocate(4*width*height),depth=allocate(4*width*height)
  let maxPixels=0,maxVertices=0,maxJoints=0,triangles=0
  range(asset.maps.length,2048,0)
  range(asset.surfaces.length,2048)
  const textures=asset.maps.map(({width:w,height:h})=>{
    const count=range(w,2048)*range(h,2048)
    maxPixels=Math.max(maxPixels,count)
    return {offset:allocate(count*4),w,h}
  })
  const jobs=asset.surfaces.map(surface=>{
    const {count,nodes:indices,triangles:n,bind,map,wrap,cutoff}=surface
    range(count,400000);range(n,400000);range(indices.length,1024)
    range(map,textures.length-1,-1)
    range(cutoff,255,0)
    if(wrap.length!==2||!wrap.every(v=>[10497,33071,33648].includes(v)))throw new Error('Invalid wrap mode')
    if(!Array.isArray(bind)||bind.length!==indices.length*16||!bind.every(Number.isFinite))throw new Error('Invalid skin')
    for(const k of indices)range(k,nodes.length-1,0)
    maxVertices=Math.max(maxVertices,count)
    maxJoints=Math.max(maxJoints,indices.length)
    triangles+=n
    return {count,n,indices,bind,wrap,cutoff,texture:textures[map],v:allocate(count*40),i:allocate(n*12)}
  })
  const matrix=allocate(maxJoints*64)
  const scratch=allocate(Math.max(32*maxVertices,2*maxPixels))
  if(!module)module=new WebAssembly.Module(decode(encoded,new Uint8Array(Math.floor(encoded.length*3/4))))
  const ex=new WebAssembly.Instance(module).exports
  const pages=Math.ceil(offset/65536)
  if(pages>1)ex.memory.grow(pages-1)
  const buffer=ex.memory.buffer
  for(const [id,{offset:p,w,h}] of textures.entries()){
    const map=asset.maps[id]
    decode(map.data,new Uint8Array(buffer,scratch,w*h*2))
    ex.unpack(scratch,p,w*h,Number(!!map.alpha))
  }
  for(const [id,{count,n,v,i,indices}] of jobs.entries()){
    const data=asset.surfaces[id]
    decode(data.vertices,new Uint8Array(buffer,v,count*40))
    decode(data.indices,new Uint8Array(buffer,i,n*12))
    const colors=new Uint32Array(buffer,v,count*10)
    let simple=data.map>=0&&!data.cutoff&&!asset.maps[data.map].alpha
    const f=new Float32Array(buffer,v,count*10),h=new Uint16Array(buffer,v,count*20)
    for(let j=0;j<count;j++){
      if(colors[j*10+5]!==0xffffffff||f[j*10+3]<0||f[j*10+3]>1||f[j*10+4]<0||f[j*10+4]>1)simple=false
      for(let k=0;k<5;k++)if(!Number.isFinite(f[j*10+k]))throw new Error('Invalid vertex data')
      for(let k=0;k<4;k++)if(h[j*20+12+k]>=indices.length)throw new Error('Invalid joint index')
    }
    jobs[id].simple=simple
    jobs[id].cull=!!data.cull
    if(new Uint32Array(buffer,i,n*3).some(x=>x>=count))throw new Error('Invalid face index')
  }
  const bone=new Float64Array(16),packed=new Float32Array(buffer,matrix,maxJoints*16)
  const pixels=new Uint8ClampedArray(buffer,image,4*width*height)
  const cameraMatrix=new Float64Array(16)
  function render({clip=-1,time=0,loop=true,camera={},lighting=.75,smooth=true,mono=false}={}){
    if(typeof clip==='string'){
      clip=clips.findIndex(c=>c.name===clip)
      if(clip<0)throw new Error('Unknown animation')
    }
    if(!(Number.isFinite(lighting)&&lighting>=0&&lighting<=1))throw new RangeError('Expected lighting in [0,1]')
    const pose=sample(clip,time,loop)
    const v=makeView({distance:840,zoom:Math.min(width,height)*.84/210,...camera},screen)
    const scale=210/size
    const axes=[v.r,v.u,v.f]
    for(let j=0;j<3;j++){
      const a=axes[j]
      cameraMatrix[j]=a[0]*scale
      cameraMatrix[j+4]=a[1]*scale
      cameraMatrix[j+8]=-a[2]*scale
      cameraMatrix[j+12]=-(a[0]*v.C[0]+a[1]*v.C[1]+a[2]*v.C[2])-
        (a[0]*center[0]+a[1]*center[1]-a[2]*center[2])*scale
    }
    cameraMatrix[15]=1
    ex.clear(image,depth,width*height)
    let drawn=0
    for(const {count,n,indices,bind,v:pos,i,texture,wrap,cutoff,simple,cull} of jobs){
      for(let j=0;j<indices.length;j++){
        multiply(bone,0,pose,16*indices[j],bind,16*j)
        multiply(packed,16*j,cameraMatrix,0,bone,0)
      }
      ex.project(pos,scratch,count,matrix,v.focal,v.cx,v.cy,v.near,lighting)
      if(simple&&mono&&!smooth){
        drawn+=ex.monoRows(image,depth,width,height,scratch,i,n,texture.offset,texture.w,texture.h,Number(cull))
      }else drawn+=ex.raster(image,depth,width,height,scratch,i,n,texture?.offset||0,texture?.w||0,texture?.h||0,
        wrap[0],wrap[1],cutoff,Number(smooth),Number(mono))
    }
    return {backend:'wasm',triangles,drawn,clip,time,workspaceBytes:buffer.byteLength}
  }
  return {render,pixels,bytes:buffer.byteLength}
}

export function createMeshPlayer(asset,options={}){
  const screen=viewport(options)
  let state=setup(asset,screen),targets=new WeakMap()
  const clips=Object.freeze(asset.clips.map(({name,duration})=>Object.freeze({name,duration})))
  function render(frame){
    if(!state)throw new Error('Player disposed')
    return state.render(frame)
  }
  function draw(ctx,frame){
    const stats=render(frame)
    let target=targets.get(ctx)
    if(!target){
      if(typeof ctx?.createImageData!=='function'||typeof ctx?.putImageData!=='function')throw new Error('Canvas pixel access required')
      target=ctx.createImageData(screen.width,screen.height)
      targets.set(ctx,target)
    }
    target.data.set(state.pixels)
    ctx.putImageData(target,0,0)
    return stats
  }
  function dispose(){state=targets=null}
  return Object.freeze({clips,render,draw,dispose,get pixels(){return state?.pixels??null},get workspaceBytes(){return state?.bytes??0},get disposed(){return !state}})
}
