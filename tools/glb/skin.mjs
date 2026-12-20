// Recover isolated corrupt influences using ONLY direct neighbours of the
// indexed triangles. Never smooth across a disconnected component, propagate
// a repair through another repair, or overwrite the source accessors.
export function skinAttributes(node,prim,faces){
  if(!node.getSkin())return {}
  const j=prim.getAttribute('JOINTS_0'),w=prim.getAttribute('WEIGHTS_0')
  const pos=prim.getAttribute('POSITION'),count=pos.getCount()
  if(!j||!w||j.getElementSize()!==4||w.getElementSize()!==4||j.getCount()!==count||w.getCount()!==count)
    throw new Error('Missing or inconsistent skin attributes')
  const limit=node.getSkin().listJoints().length
  const bad=new Map(),a=[],b=[]
  for(let i=0;i<count;i++){
    j.getElement(i,a);w.getElement(i,b)
    if(a.some(k=>!Number.isInteger(k)||k<0||k>=limit))throw new Error('Joint outside skin')
    if(b.some(x=>!Number.isFinite(x)||x<0)||!(b[0]+b[1]+b[2]+b[3]>0)){
      if(bad.size>=4096)throw new Error('Too many invalid skin weights to infer from neighbours')
      bad.set(i,new Set())
    }
  }
  if(!bad.size)return {j,w,repaired:0}
  const add=(k,u,v)=>{
    const neighbours=bad.get(k)
    if(!neighbours)return
    if(!bad.has(u))neighbours.add(u)
    if(!bad.has(v))neighbours.add(v)
  }
  const visit=(x,y,z)=>{add(x,y,z);add(y,z,x);add(z,x,y)}
  if(ArrayBuffer.isView(faces)){
    for(let i=0;i<faces.length;i+=3)visit(faces[i],faces[i+1],faces[i+2])
  }else for(const [x,y,z] of faces)visit(x,y,z)
  const fixed=new Map()
  for(const [i,neighbours] of bad){
    if(!neighbours.size)throw new Error('No adjacent valid skin weights for a damaged vertex')
    const votes=new Map(),center=pos.getElement(i,[])
    for(const k of neighbours){
      const p=pos.getElement(k,[]),d=Math.max(1e-12,Math.hypot(p[0]-center[0],p[1]-center[1],p[2]-center[2]))
      j.getElement(k,a);w.getElement(k,b)
      const sum=b[0]+b[1]+b[2]+b[3]
      for(let h=0;h<4;h++)if(b[h])votes.set(a[h],(votes.get(a[h])||0)+b[h]/(sum*d))
    }
    const sorted=[...votes].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,4)
    const sum=sorted.reduce((s,p)=>s+p[1],0)
    if(!(sum>0))throw new Error('Cannot recover skin weights')
    const patch={j:[0,0,0,0],w:[0,0,0,0]}
    for(const [m,[id,v]] of sorted.entries()){patch.j[m]=id;patch.w[m]=v/sum}
    fixed.set(i,patch)
  }
  function overlay(source,field){
    return {getElement(index,out){
      const patch=fixed.get(index)
      if(!patch)return source.getElement(index,out)
      for(let k=0;k<4;k++)out[k]=patch[field][k]
      return out
    }}
  }
  return {j:overlay(j,'j'),w:overlay(w,'w'),repaired:fixed.size}
}
