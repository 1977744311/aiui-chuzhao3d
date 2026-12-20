// Open cloth, shells and long rods have little usable interior. Fit their
// surface instead. Split the largest patch in its own principal frame.
import {add,sub,mul,dot,cross,length,moments,bounds,eigen,fromBasis,clamp} from './math.mjs'
function patch(points,dense){
  const {basis,values}=eigen(moments(points).cov)
  const aligned=points.map(p=>basis.map(d=>dot(p,d)))
  const {span,center:c}=bounds(aligned),center=fromBasis(basis,c)
  const spanMax=Math.max(...span)
  const radii=span.map(v=>Math.max(.02,v*.5,spanMax*.008))
  const norms=aligned.map(p=>Math.hypot(...sub(p,c).map((v,i)=>v/radii[i]))).sort((a,b)=>a-b)
  const factor=clamp(norms[Math.floor(norms.length*.60)],.97,1.14)
  // Neighbouring tiles should overlap. An inscribed ellipse otherwise
  // leaves the four corners open, exposing the far side of a closed mesh.
  const axes=basis.map((d,i)=>mul(d,radii[i]*factor*(dense?(i===2?1.04:1.22):1)))
  const sum=[0,0,0]
  for(const p of points)for(let i=0;i<3;i++)sum[i]+=p[3+i]
  const rgb=sum.map(v=>v/points.length)
  const dim=span.indexOf(spanMax),pivot=c[dim]
  const a=[],b=[]
  for(let i=0;i<points.length;i++)(aligned[i][dim]<pivot?a:b).push(points[i])
  // More samples in a curved/volumetric patch than a nearly planar one.
  const priority=(a.length&&b.length)?Math.sqrt(points.length)*(spanMax+Math.sqrt(Math.max(values[2],0))*3):0
  return {split:[a,b],priority,shape:{center,axes,rgb}}
}

// Deterministic area-weighted samples avoid bias towards high-density UV seams.
export function patches(part,count,dense=false) {
  const points=[]
  const samples=Math.max(256,Math.min(dense?48000:12000,128*count+1024))
  const step=part.area/samples
  let at=step/2,area=0,i=0
  for(const tri of part.triangles){
    const [a,b,c]=tri,x=sub(b,a),y=sub(c,a)
    area+=.5*length(cross(x,y))
    while(at<=area&&i<samples){
      i++
      let u=(i*.7548776662466927)%1,v=(i*.5698402909980532)%1
      if(u+v>1){u=1-u;v=1-v}
      const p=add(add(a,mul(x,u)),mul(y,v))
      points.push([...p,...part.sample(tri,u,v)])
      at+=step
    }
  }
  const queue=[patch(points,dense)]
  while(queue.length<count){
    queue.sort((a,b)=>b.priority-a.priority)
    if(!queue[0].priority)break
    queue.push(...queue.shift().split.map(p=>patch(p,dense)))
  }
  return queue.map(e=>e.shape)
}
