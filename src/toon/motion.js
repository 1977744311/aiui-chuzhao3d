// A joint supplies a similarity transform for each ellipsoid. No mesh, weight
// stream or skinned vertices are needed at runtime. Use uniform scale to preserve
// the fitted radii. The rest inverse includes the glTF-to-engine Z reflection.
import {createPose} from '../pose.js'
function frame(world,idx,v){
  const k=idx*16
  const m=new Float64Array(13)
  const x=Math.hypot(world[k],world[k+1],world[k+2])
  let a=world[k]/x,b=world[k+1]/x,c=world[k+2]/x
  const dot=a*world[k+4]+b*world[k+5]+c*world[k+6]
  let u=world[k+4]-dot*a,w=world[k+5]-dot*b,t=world[k+6]-dot*c
  const y=Math.hypot(u,w,t)
  if(!(x>0&&y>0))throw new Error('Singular joint transform')
  u/=y;w/=y;t/=y
  m[0]=a;m[1]=u;m[2]=b*t-c*w
  m[3]=b;m[4]=w;m[5]=c*u-a*t
  m[6]=-c;m[7]=-t;m[8]=b*u-a*w
  // The determinant measures relative scale without confusing a joint
  // rotating under a non-uniformly scaled parent with a zoom.
  // m is Z-reflected while the third column of world is still glTF.
  const z=Math.abs(m[2]*world[k+8]+m[5]*world[k+9]-m[8]*world[k+10])
  if(!(z>0))throw new Error('Singular joint transform')
  m[12]=Math.cbrt(x*y*z)
  m[9]=(world[k+12]-v.origin[0])*v.unitsPerMetre
  m[10]=(world[k+13]-v.origin[1])*v.unitsPerMetre
  m[11]=(v.origin[2]-world[k+14])*v.unitsPerMetre
  return m
}
function delta(rest,pose){
  const m=new Float64Array(13)
  const scale=pose[12]/rest[12]
  m[12]=1/(scale*scale)
  for(let i=0;i<3;i++){
    for(let j=0;j<3;j++){
      const a=3*i,b=3*j
      m[a+j]=scale*(pose[a]*rest[b]+pose[a+1]*rest[b+1]+pose[a+2]*rest[b+2])
    }
    m[9+i]=pose[9+i]-m[3*i]*rest[9]-m[3*i+1]*rest[10]-m[3*i+2]*rest[11]
  }
  return m
}
function rotate(m,p,t){
  const [x,y,z]=p
  return [m[0]*x+m[1]*y+m[2]*z+(t?m[9]:0),m[3]*x+m[4]*y+m[5]*z+(t?m[10]:0),m[6]*x+m[7]*y+m[8]*z+(t?m[11]:0)]
}
export function motion(data,assembly){
  const {nodes,clips,slots}=data
  if(!Array.isArray(data.origin)||data.origin.length!==3||!data.origin.every(Number.isFinite)||
      !(data.unitsPerMetre>0&&Number.isFinite(data.unitsPerMetre)))throw new Error('Invalid source transform')
  const animate=createPose(nodes,clips),base=animate()
  const used=new Set(slots.map(s=>s.node))
  const rest=nodes.map((_,i)=>used.has(i)?frame(base,i,data):null)
  const byName=new Map(slots.map(s=>[s.id,s.node]))
  const parts=assembly.snapshot().map(part=>{
    const node=byName.get(part.id)
    if(!Number.isInteger(node)||!rest[node])throw new Error('Missing joint binding for '+part.id)
    return {...part,handle:assembly.part(part.id),node}
  })
  if(parts.length!==slots.length)throw new Error('Joint binding count mismatch')
  let lastClip=null,lastTime=null,lastLoop=null,transforms
  let applied=null
  function sample(clip=-1,time=0,loop=true,apply=true){
    if(clip<0)time=0
    if(clip!==lastClip||time!==lastTime||loop!==lastLoop){
      const pose=animate(clip,time,loop)
      transforms=rest.map((r,i)=>r&&delta(r,frame(pose,i,data)))
      lastClip=clip;lastTime=time;lastLoop=loop
    }
    if(!apply||applied===transforms)return transforms
    for(const p of parts){
      const {center,axes}=p
      if(clip===-1){
        if(applied)p.handle.move(center).axes(axes)
      }else{
        const m=transforms[p.node]
        p.handle.move(rotate(m,center,true)).axes(axes.map(v=>rotate(m,v,false)))
      }
    }
    applied=transforms
    return transforms
  }
  return {parts,sample}
}
