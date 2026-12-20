// Recognize closed lathed shapes from their geometry. Fit aligned ellipsoids
// to a sampled meridian instead of making a flat cylinder look like pebbles.
import { add,sub,mul,dot,xyz,bounds,moments,eigen,length,cross } from './math.mjs'

function profileAt(points,basis,k) {
  const axis=basis[k],right=basis[(k+1)%3],up=basis[(k+2)%3]
  const proj=points.map(p=>[dot(p,axis),dot(p,right),dot(p,up)])
  const {center,span}=bounds(proj)
  if(Math.min(...span)<1e-4)return
  const [x,y,z]=span.map(q=>q/2)
  const layers=new Map()
  for(const p of proj){
    const d=sub(p,center)
    const t=Math.round(1000*d[0]/x)
    if(!layers.has(t))layers.set(t,[])
    layers.get(t).push(Math.hypot(d[1]/y,d[2]/z))
  }
  if(layers.size<2||layers.size>128)return
  const rings=[]
  for(const [k,r] of layers){
    if (r.length<8 && Math.max(...r)>.05)return
    const lo=Math.min(...r),hi=Math.max(...r)
    if(hi-lo>.038||hi>1.07)return
    rings.push({t:k/1000,r:(lo+hi)/2})
  }
  rings.sort((a,b)=>a.t-b.t)
  if(rings[0].t>-.99||rings.at(-1).t<.99)return
  const origin=add(add(mul(axis,center[0]),mul(right,center[1])),mul(up,center[2]))
  return {origin,axis,x,right,y,up,z,rings}
}
export function lathe(part) {
  if(part.points.length<16||part.points.length>24000)return
  const unique=new Map()
  for(const p of part.points)unique.set(p.slice(0,3).map(x=>x.toFixed(5)).join(','),p)
  const all=[...unique.values()]
  for(const basis of [xyz,eigen(moments(all).cov).basis])for(let k=0;k<3;k++){
    const profile=profileAt(all,basis,k)
    if(!profile)continue
    // The signed volume rules out open surfaces and hollow shells that have
    // coincident axial positions but significantly different inner radii.
    const {x,y,z,origin,rings}=profile
    let actual=0,expected=0
    for(const [a,b,c] of part.triangles)actual+=dot(sub(a,origin),cross(sub(b,origin),sub(c,origin)))/6
    for(let i=1;i<rings.length;i++){
      const a=rings[i-1],b=rings[i]
      expected+=x*(b.t-a.t)*Math.PI*y*z*(a.r*a.r+a.r*b.r+b.r*b.r)/3
    }
    if(expected<=0||Math.abs(Math.abs(actual)/expected-1)>.072)continue
    return profile
  }
}

export function sweep(profile,count,rgb) {
  const {origin,axis,x,right,y,up,z,rings}=profile
  const mid=Array.from({length:96},(_,i)=>(i+.5)/48-1)
  const desired=mid.map(t=>{
    const i=rings.findIndex(a=>a.t>=t),a=rings[i-1],b=rings[i]
    return a.r+(b.r-a.r)*(t-a.t)/(b.t-a.t)
  })
  const coverage=mid.map(()=>0),choices=[]
  for(let j=1;j<64;j++){
    const t=j/32-1
    for(const ratio of [.25,.45,.7,1]){
      const r=(1-Math.abs(t))*ratio+.009
      const arc=mid.map(u=>Math.sqrt(Math.max(0,1-((u-t)/r)**2)))
      let w=1.01
      for(let i=0;i<arc.length;i++)if(arc[i]>.001)w=Math.min(w,(desired[i]+.01)/arc[i])
      choices.push({t,r,w,shape:arc.map(v=>v*w)})
    }
  }
  const shapes=[]
  for(let n=0;n<count;n++){
    let best,gain=1e-5
    for(const c of choices){
      let score=0
      for(let j=0;j<mid.length;j++)score+=Math.max(0,Math.min(desired[j],c.shape[j])-coverage[j])
      if(score>gain){best=c;gain=score}
    }
    if(!best)break
    const {t,r,w,shape}=best
    shapes.push({center:add(origin,mul(axis,x*t)),axes:[mul(axis,r*x),mul(right,w*y),mul(up,w*z)],rgb})
    for(let j=0;j<coverage.length;j++)coverage[j]=Math.max(coverage[j],shape[j])
  }
  return shapes
}
