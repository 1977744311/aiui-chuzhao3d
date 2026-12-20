// Geometry-only checks. Camera occlusion is measured separately from contacts.
import { compile } from './project.mjs'

const suggestions={
  OFF_AXIS:'Compare actual and expected world centers at the reported time, then align the local pose or the two tracks.',
  PART_INTERSECTION:'Separate the centers or reduce a radius. Review the intended joint before changing its rule.',
  CONTACT_GAP:'Bring the centers closer or enlarge the bearing surface at the reported time.',
  CENTER_DISTANCE:'Compare the measured center distance to the allowed interval and adjust the local translation.',
  UNREVIEWED_OVERLAP:'Check the pair from six views. Declare allow or overlapGroup only for an intended union.',
  WASM_BUDGET:'Check maxGroups and maxParts, then merge compatible groups, reduce parts or measure the JS path.'
}
const delta=(a,b)=>a.map((x,i)=>x-b[i])
const pairKey=(a,b)=>a<b?a+'|'+b:b+'|'+a
function bounds(part) {
  const axes=part.axes
  const gram=(i,j)=>axes.reduce((s,a)=>s+a[i]*a[j],0)
  const q=[gram(0,0),gram(1,1),gram(2,2),gram(0,1),gram(0,2),gram(1,2)]
  const size=q.slice(0,3).map(Math.sqrt)
  if (!q.every(Number.isFinite)||size.some(r=>!(r>0)))throw new Error('Invalid world shape '+part.id)
  return {...part,q,lo:delta(part.center,size),hi:part.center.map((x,i)=>x+size[i])}
}

// Perram–Wertheim contact function of two positive definite ellipsoids.
// Scaling both about their own centers by sqrt(max f) yields tangency.
// This number is dimensionless, not a distance in scene units.
export function contactScale(a,b) {
  const [x,y,z]=delta(a.center,b.center)
  if(x===0&&y===0&&z===0)return 0
  const A=a.q||bounds(a).q,B=b.q||bounds(b).q
  function value(t) {
    const u=1-t
    const p=u*A[0]+t*B[0],q=u*A[1]+t*B[1],r=u*A[2]+t*B[2]
    const i=u*A[3]+t*B[3],j=u*A[4]+t*B[4],k=u*A[5]+t*B[5]
    const aa=q*r-k*k,bb=p*r-j*j,cc=p*q-i*i,ab=j*k-i*r,ac=i*k-j*q,bc=i*j-k*p
    const det=p*aa+i*ab+j*ac
    const num=x*(aa*x+ab*y+ac*z)+y*(ab*x+bb*y+bc*z)+z*(ac*x+bc*y+cc*z)
    if(!(det>0&&num>=0&&Number.isFinite(det+num)))throw new RangeError('Ill-conditioned pair '+a.id+' / '+b.id)
    return u*t*num/det
  }
  let lo=0,hi=1
  const k=(Math.sqrt(5)-1)/2
  let x1=1-k,x2=k,l=value(x1),r=value(x2)
  for(let i=0;i<46;i++){
    if(l<r){lo=x1;x1=x2;l=r;x2=lo+k*(hi-lo);r=value(x2)}
    else{hi=x2;x2=x1;r=l;x1=hi-k*(hi-lo);l=value(x1)}
  }
  return Math.sqrt(Math.max(l,r))
}

export function sampleTimes(asset,rate=24) {
  if(!Number.isInteger(rate)||rate<1||rate>240)throw new RangeError('Expected 1..240 samples per second')
  const times=new Set([0])
  for (const g of asset.groups)for (const track of g.tracks||[])for(const [t] of track.keys) times.add(t)
  const keys=Array.from(times).sort((a,b)=>a-b)
  // A uniform clock can skip a short excursion with identical endpoints.
  // Check the interior of each short key span, including asymmetric easing.
  for (const g of asset.groups)for (const track of g.tracks||[]){
    for(let i=1;i<track.keys.length;i++){
      const t=track.keys[i-1][0],gap=track.keys[i][0]-t
      if(gap*rate<3)for(const f of [.25,.5,.75])times.add(t+f*gap)
    }
  }
  const start=keys[0],duration=keys.at(-1)-start
  if(duration*rate>14400||keys.length>14400)throw new Error('Animation too long for this rate. Reduce --rate or pass explicit times.')
  for(let i=0;i<duration*rate;i++)times.add(start+i/rate)
  if(times.size>60000)throw new Error('Too many sample times. Pass explicit times.')
  return Array.from(times).sort((a,b)=>a-b)
}

export function inspect(source,{times,rate=24,overlaps=true,capacity=144}={}) {
  const {assembly,asset,constraints,revision,overlapGroups}=compile(source)
  const groups=asset.groups.filter(g=>g.parts.length).length
  const parts=asset.groups.reduce((s,g)=>s+g.parts.length,0)
  if(capacity!==144&&capacity!==1024)throw new RangeError('Expected queue capacity of 144 or 1024')
  const budget={groups,parts,maxGroups:8,maxParts:capacity,fallback:groups>8?'groups':parts>capacity?'parts':null}
  times=times??sampleTimes(asset,rate)
  if(!Array.isArray(times)||!times.length||!times.every(Number.isFinite))throw new Error('Invalid sample times')
  const findings=new Map()
  function report(code,severity,ids,time,metric=0,details={}) {
    const key=code+'|'+(details.components??ids).join('|')
    const old=findings.get(key)
    const count=(old?.count||0)+1
    if(old&&old.metric>=metric){old.count=count;return}
    findings.set(key,{code,severity,ids,time,metric,count,suggestion:suggestions[code],...details})
  }
  if(budget.fallback)report('WASM_BUDGET','warning',[],null,0,budget)
  const approved=new Set(constraints.filter(c=>['allow','separate','contact'].includes(c.type)).map(c=>pairKey(c.a,c.b)))
  let checks=0, candidatePairs=0
  const tolerance=1e-6
  for (const time of times) {
    const objects=assembly.sample(time).snapshot().map(bounds)
    const named=new Map(objects.map(o=>[o.id,o]))
    for(const rule of constraints){
      if(rule.type==='allow')continue
      checks++
      const a=named.get(rule.a),b=named.get(rule.b),ids=[a.id,b.id]
      const d=delta(b.center,a.center)
      if(rule.type==='coaxial'){
        const k='xyz'.indexOf(rule.axis)
        const offset=Math.hypot(...d.filter((x,i)=>i!==k))
        if(offset>(rule.tolerance??tolerance))report('OFF_AXIS','error',ids,time,offset,{
          axis:rule.axis,actual:b.center,expected:a.center.map((x,i)=>i===k?b.center[i]:x),space:'world'})
      }else if(rule.type==='distance'){
        const distance=Math.hypot(...d)
        const gap=Math.max((rule.min??0)-distance,distance-(rule.max??Infinity))
        if(gap>tolerance)report('CENTER_DISTANCE','error',ids,time,gap,{distance,min:rule.min,max:rule.max})
      }else{
        const scale=contactScale(a,b)
        if(scale<1-tolerance)report('PART_INTERSECTION','error',ids,time,1-scale,{scale})
        else if(rule.type==='contact'&&scale>1+tolerance)report('CONTACT_GAP','error',ids,time,scale-1,{scale})
      }
    }
    if(!overlaps)continue
    objects.sort((a,b)=>a.lo[0]-b.lo[0])
    for (let i=0;i<objects.length;i++){
      const a=objects[i]
      for(let j=i+1;j<objects.length&&objects[j].lo[0]<=a.hi[0];j++){
        const b=objects[j]
        if(b.lo[1]>a.hi[1]||a.lo[1]>b.hi[1]||b.lo[2]>a.hi[2]||a.lo[2]>b.hi[2]||approved.has(pairKey(a.id,b.id)))continue
        const ga=overlapGroups.get(a.id),gb=overlapGroups.get(b.id)
        if(ga && ga===gb)continue
        candidatePairs++
        const scale=contactScale(a,b)
        if(scale<1-tolerance){
          const components=(ga||gb)?[ga?'group/'+ga:'part/'+a.id,gb?'group/'+gb:'part/'+b.id].sort():undefined
          report('UNREVIEWED_OVERLAP','warning',[a.id,b.id].sort(),time,1-scale,{scale,components})
        }
      }
    }
  }
  const issues=Array.from(findings.values())
  const errors=issues.filter(i=>i.severity==='error').length
  return {revision,budget,samples:times.length,from:times[0],to:times.at(-1),checks,candidatePairs,
    errors,warnings:issues.length-errors,ok:!errors,findings:issues}
}
