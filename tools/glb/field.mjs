// Solid voxelization of a connected triangle component, in a compact local
// frame. Open meshes retain surface samples where paired crossings are absent.
import {xyz,dot,add,mul,sub,length,cross,bounds,eigen,moments,fromBasis,clamp} from './math.mjs'
import {raster} from './raster.mjs'

// Squared Euclidean distance to the nearest empty cell, via the lower
// envelope of 1-D parabolas along each of the three axes.
function distances(mask,dims,step) {
  const dst=Float64Array.from(mask,x=>x?1e8:0)
  const n=Math.max(...dims)
  const v=new Int32Array(n),z=new Float64Array(n+1),f=new Float64Array(n)
  for(let axis=0;axis<3;axis++){
    const u=(axis+1)%3,w=(axis+2)%3,span=dims[axis],stride=step[axis]
    for(let j=0;j<dims[u];j++)for(let k=0;k<dims[w];k++){
      const base=j*step[u]+k*step[w]
      for(let i=0;i<span;i++)f[i]=dst[base+stride*i]
      let top=0
      v[0]=0;z[0]=-Infinity;z[1]=Infinity
      for(let q=1;q<span;q++){
        let cut
        for(;;){
          const r=v[top]
          cut=(f[q]-f[r]+q*q-r*r)/(2*(q-r))
          if(cut>z[top])break
          top--
        }
        v[++top]=q;z[top]=cut;z[top+1]=Infinity
      }
      top=0
      for(let q=0;q<span;q++){
        while(z[top+1]<q)top++
        dst[base+stride*q]=f[v[top]]+(q-v[top])**2
      }
    }
  }
  return dst
}
function basisFor(points){
  const basis=eigen(moments(points).cov).basis
  const extent=frame=>bounds(points.map(p=>frame.map(axis=>dot(axis,p))))
  const a=extent(xyz),b=extent(basis)
  const volume=box=>box.span.reduce((p,x)=>p*Math.max(1e-6,x),1)
  return volume(b)<volume(a)*.965 ? {...b,basis} : {...a,basis:xyz}
}
function cells(part,size,resolution) {
  const {basis,lo,span}=basisFor(part.points)
  const side=Math.max(...span)
  const unit=side/clamp(Math.round(side/size*resolution),20,resolution)
  const dims=span.map(v=>Math.ceil(v/unit)+6)
  const step=[1,dims[0],dims[0]*dims[1]],total=step[2]*dims[2]
  const at=p=>p.map((x,i)=>Math.round(x)*step[i]).reduce((s,x)=>s+x,0)
  const origin=lo.map((x,i)=>x-(dims[i]-1-span[i]/unit)*.5*unit)
  const grid=p=>basis.map((axis,j)=>(dot(axis,p)-origin[j])/unit)
  const points=new Map(part.points.map(p=>[p,grid(p)]))
  const color=new Uint32Array(total),votes=new Uint8Array(total)
  let bad=0,occupied=0
  for(let d=0;d<3;d++){
    const s=(d+1)%3,t=(d+2)%3,w=dims[s],h=dims[t],hits=new Array(w*h)
    const project=p=>{const v=points.get(p);return [v[s],v[t],v[d]]}
    for(const face of part.triangles){
      const [a,b,c]=face.map(project)
      raster(a,b,c,w,h,(x,y,u,v)=>{
        const z=a[2]+u*(b[2]-a[2])+v*(c[2]-a[2])
        const column=hits[x+y*w]??=[]
      column.push(z)
        const index=x*step[s]+y*step[t]+Math.round(z)*step[d]
        const rgb=part.sample(face,u,v)
        color[index]=0x1000000|(rgb[0]<<16)|(rgb[1]<<8)|rgb[2]
      })
    }
    for(let i=0;i<hits.length;i++){
      if(!hits[i])continue
      const list=hits[i].sort((a,b)=>a-b).filter((z,k,arr)=>!k||z-arr[k-1]>1e-5)
      occupied++
      if(list.length%2){bad++;continue}
      const base=(i%w)*step[s]+Math.floor(i/w)*step[t]
      for(let j=0;j<list.length;j+=2)for(let z=Math.ceil(list[j]);z<=list[j+1];z++)votes[base+z*step[d]]++
    }
  }
  if(!occupied){
    for(const [p,q] of points){
      const v=at(q)
      const rgb=part.sample([p,p,p],0,0)
      color[v]=0x1000000|(rgb[0]<<16)|(rgb[1]<<8)|rgb[2]
    }
  }
  const mask=Uint8Array.from(votes,(v,i)=>Number(v>=2||!!color[i]))
  const distance=distances(mask,dims,step)
  const indices=[],surface=[]
  for(let i=0;i<total;i++){
    if(color[i])surface.push(i)
    if(mask[i])indices.push(i)
  }
  const coords=new Int16Array(3*indices.length)
  for(let j=0;j<indices.length;j++){
    const i=indices[j]
    coords[3*j]=i%dims[0]
    coords[3*j+1]=Math.floor(i/dims[0])%dims[1]
    coords[3*j+2]=Math.floor(i/step[2])
  }
  const margin=Float32Array.from(indices,i=>Math.sqrt(distance[i])-.42)
  function occupiedAt(x,y,z) {
    const i=Math.round(x),j=Math.round(y),k=Math.round(z)
    return i>=0&&i<dims[0]&&j>=0&&j<dims[1]&&k>=0&&k<dims[2]&&!!mask[i+j*step[1]+k*step[2]]
  }
  return {unit,basis,coords,margin,openFraction:occupied?bad/occupied:1,occupiedAt,dims,step,color,surface,
    world:q=>fromBasis(basis,add(origin,mul(q,unit)))}
}
const dirs=Array.from({length:64},(_,i)=>{
  const z=(i+.5)/64, a=i*2.399963229728653,r=Math.sqrt(1-z*z)
  return [r*Math.cos(a),r*Math.sin(a),z]
})
function radius(field,c,d) {
  const {occupiedAt}=field
  let f=.5
  for(;f<=260;f+=.5){
    const dx=f*d[0],dy=f*d[1],dz=f*d[2]
    if(!occupiedAt(c[0]+dx,c[1]+dy,c[2]+dz)||!occupiedAt(c[0]-dx,c[1]-dy,c[2]-dz))break
  }
  return Math.max(.58,f-.2)
}
const square=v=>v*v
const energy=(a,b,c)=>a*a+b*b+c*c
function extend(field,c,basis,supports) {
  const limit=basis.map(d=>radius(field,c,d))
  const inv=limit.map(r=>1/(r*r))
  // A directional bound is linear in inverse-squared radii.
  // Share a shortfall over the axes that actually contribute to that ray.
  for(const {d,r} of supports){
    const x=square(dot(d,basis[0])),y=square(dot(d,basis[1])),z=square(dot(d,basis[2]))
    const slack=1/square(r+.18)-(x*inv[0]+y*inv[1]+z*inv[2])
    if(slack>0){
      const scale=slack/(square(x*inv[0])+square(y*inv[1])+square(z*inv[2]))
      inv[0]+=scale*x*square(inv[0]);inv[1]+=scale*y*square(inv[1]);inv[2]+=scale*z*square(inv[2])
    }
  }
  return inv.map(k=>1/Math.sqrt(k))
}
function axisFrame(d,aux) {
  const q=cross(d,aux)
  if(length(q)<.1)return null
  const n=mul(q,1/length(q))
  return [d,n,cross(d,n)]
}
function projected(basis,r) {
  return basis.map((d,i)=>mul(d,1/r[i]))
}
function normalized(q,x,y,z){
  return energy(x*q[0][0]+y*q[0][1]+z*q[0][2],
                x*q[1][0]+y*q[1][1]+z*q[1][2],
                x*q[2][0]+y*q[2][1]+z*q[2][2])
}
function tint(field,center,coeff) {
  const {color,dims,step,surface}=field
  const rgb=[0,0,0]
  let sum=0
  for(const i of surface){
    const x=i%dims[0]-center[0],y=Math.floor(i/dims[0])%dims[1]-center[1],z=Math.floor(i/step[2])-center[2]
    const q=normalized(coeff,x,y,z)
    const w=1/(.12+q*q*q)
    sum+=w
    for(let j=0;j<3;j++)rgb[j]+=w*((color[i]>>(16-8*j))&255)
  }
  return rgb.map(c=>c/sum)
}
export function fieldFit(part,size,resolution) {
  const field=cells(part,size,resolution)
  const {unit,margin,coords}=field
  const gap=new Float32Array(margin.length).fill(Infinity)
  let center,remaining,score
  function choose() {
    let peak=-1
    remaining=0
    for(let i=0;i<gap.length;i++){
      if(gap[i]<=.18)continue
      const s=margin[i]*Math.min(margin[i],gap[i])
      remaining++
      if(s>peak){
        center=[coords[i*3],coords[i*3+1],coords[i*3+2]]
        peak=s
      }
    }
    score=remaining?unit*unit*Math.sqrt(peak)*Math.cbrt(remaining):0
  }
  choose()
  function emit() {
    const c=center
    const supports=dirs.map(d=>({d,r:radius(field,c,d)})).sort((a,b)=>a.r-b.r)
    const choices=[xyz]
    for(const d of xyz){
      const axes=axisFrame(supports.at(-1).d,d)
      if(axes)choices.push(axes)
    }
    let best=null
    for(const basis of choices){
      const radii=extend(field,c,basis,supports)
      const volume=radii[0]*radii[1]*radii[2]
      if(!best||volume>best.volume)best={basis,radii,volume}
    }
    const {basis,radii}=best
    const coeff=projected(basis,radii),small=Math.min(...radii)
    for(let i=0;i<gap.length;i++){
      const q=normalized(coeff,coords[i*3]-c[0],coords[i*3+1]-c[1],coords[i*3+2]-c[2])
      gap[i]=Math.min(gap[i],(Math.sqrt(q)-1)*small)
    }
    const result={center:field.world(c),axes:basis.map((d,i)=>mul(fromBasis(field.basis,d),radii[i]*unit)),rgb:tint(field,c,coeff)}
    choose()
    return result
  }
  return {emit,cells:field.color.length,get score(){return score},get missing(){return remaining/margin.length},openFraction:field.openFraction}
}
