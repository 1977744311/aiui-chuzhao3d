// Portable GLB output. Geometry is standard indexed triangles. No private
// extensions are required to view, edit or import the result.
import {Document} from '@gltf-transform/core'
import {createAssembly} from '../../chuzhao3d.js'
import {eigen,mul} from './math.mjs'
import {linear} from './input.mjs'
import {makeIO} from './platform.mjs'

function unitSphere(doc,buffer,slices) {
  const points=[0,1,0],indices=[],rings=slices/2
  const index=(i,j)=>i===0?0:i===rings?1+slices*(rings-1):1+(i-1)*slices+j%slices
  for(let i=1;i<rings;i++){
    const phi=Math.PI*i/rings
    for(let j=0;j<slices;j++){
      const theta=2*Math.PI*j/slices
      points.push(Math.sin(phi)*Math.cos(theta),Math.cos(phi),Math.sin(phi)*Math.sin(theta))
    }
  }
  points.push(0,-1,0)
  for(let i=0;i<rings;i++)for(let j=0;j<slices;j++){
    const a=index(i,j),b=index(i,j+1),c=index(i+1,j),d=index(i+1,j+1)
    if(i>0)indices.push(a,b,c)
    if(i+1<rings)indices.push(b,d,c)
  }
  const accessor=(type,data)=>doc.createAccessor().setType(type).setArray(data).setBuffer(buffer)
  return {vertices:accessor('VEC3',new Float32Array(points)),indices:accessor('SCALAR',new Uint16Array(indices)),triangles:indices.length/3}
}
function transform({center,axes},scale,offset) {
  // Factor the symmetric shape matrix, including any shear from group
  // stretch. The new orthogonal axes make the node TRS-decomposable.
  const q=[0,1,2].map(i=>[0,1,2].map(j=>axes.reduce((n,a)=>n+a[i]*a[j],0)))
  const {basis,values}=eigen(q)
  if(!values.every(x=>Number.isFinite(x)&&x>0))throw new Error('Degenerate export geometry')
  const out=[]
  for(let i=0;i<3;i++){
    const v=mul(basis[i],Math.sqrt(values[i])*scale*(i===2?-1:1))
    out.push(v[0],v[1],-v[2],0)
  }
  out.push(offset[0]+center[0]*scale,offset[1]+center[1]*scale,offset[2]-center[2]*scale,1)
  return out
}

export async function exportGLB(asset,{time=0,slices=32,unitsPerMetre=1000,sourceCenter=[0,0,0]}={}) {
  if(!Number.isInteger(slices)||slices<8||slices>128||slices%2)throw new Error('Use an even slice count 8..128')
  if(!(Number.isFinite(unitsPerMetre)&&unitsPerMetre>0)||sourceCenter.length!==3||!sourceCenter.every(Number.isFinite))throw new Error('Invalid output transform')
  const doc=new Document(),buf=doc.createBuffer(),sphere=unitSphere(doc,buf,slices)
  const groups=new Map(),meshes=new Map(),scene=doc.createScene(asset.name||'Chuzhao3D')
  doc.getRoot().setDefaultScene(scene)
  const snapshot=createAssembly(asset).sample(time).snapshot()
  if(!snapshot.length)throw new Error('Nothing to export')
  for(const part of snapshot){
    if(!groups.has(part.group)){
      const g=doc.createNode(part.group)
      scene.addChild(g)
      groups.set(part.group,g)
    }
    const key=part.color+'-'+part.opacity
    if(!meshes.has(key)){
      const rgb=[1,3,5].map(i=>linear(parseInt(part.color.slice(i,i+2),16)/255))
      const mat=doc.createMaterial(part.color).setMetallicFactor(0).setRoughnessFactor(.68).setBaseColorFactor([...rgb,part.opacity])
      if(part.opacity<1)mat.setAlphaMode('BLEND')
      const prim=doc.createPrimitive().setAttribute('POSITION',sphere.vertices).setAttribute('NORMAL',sphere.vertices)
        .setIndices(sphere.indices).setMaterial(mat)
      meshes.set(key,doc.createMesh('ellipsoid-'+meshes.size).addPrimitive(prim))
    }
    const node=doc.createNode(part.id).setMatrix(transform(part,1/unitsPerMetre,sourceCenter)).setMesh(meshes.get(key))
    groups.get(part.group).addChild(node)
  }
  const bytes=await makeIO().writeBinary(doc)
  const info={bytes:bytes.length,time,unitsPerMetre,sourceCenter,groups:groups.size,parts:snapshot.length,
    triangles:sphere.triangles*snapshot.length,materials:meshes.size,omittedMarks:snapshot.filter(o=>o.hasMarks).map(o=>o.id),
    animatedGroups:asset.groups.filter(g=>g.tracks?.length).map(g=>g.id)}
  return {bytes,info}
}
