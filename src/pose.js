// Column-major glTF node transforms. Times are in seconds. The pose buffer
// is reset on each seek, including when switching between sparse clips.
const stride=16
export function multiply(out,k,a,i,b,j){
  for(let col=0;col<16;col+=4){
    const x=b[j+col],y=b[j+col+1],z=b[j+col+2],w=b[j+col+3]
    for(let row=0;row<4;row++)out[k+col+row]=a[i+row]*x+a[i+row+4]*y+a[i+row+8]*z+a[i+row+12]*w
  }
}
function matrix(q,o,a,i) {
  const x=q[o+3],y=q[o+4],z=q[o+5],w=q[o+6],sx=q[o+7],sy=q[o+8],sz=q[o+9]
  a[i]=(1-2*(y*y+z*z))*sx
  a[i+1]=2*(x*y+z*w)*sx
  a[i+2]=2*(x*z-y*w)*sx
  a[i+3]=0
  a[i+4]=2*(x*y-z*w)*sy
  a[i+5]=(1-2*(x*x+z*z))*sy
  a[i+6]=2*(y*z+x*w)*sy
  a[i+7]=0
  a[i+8]=2*(x*z+y*w)*sz
  a[i+9]=2*(y*z-x*w)*sz
  a[i+10]=(1-2*(x*x+y*y))*sz
  a[i+11]=0
  a[i+12]=q[o];a[i+13]=q[o+1];a[i+14]=q[o+2];a[i+15]=1
}

function sample(q,track,time) {
  const {path,times:t,values:v,mode,node}=track
  const rot=path==='rotation',n=rot?4:3
  const at=node*10+(rot?3:path==='scale'?7:0)
  const cubic=mode==='CUBICSPLINE',width=n*(cubic?3:1)
  let lo=0,hi=t.length-1
  while(lo<hi){
    const m=(lo+hi+1)>>1
    if(t[m]<=time)lo=m
    else hi=m-1
  }
  const end=Math.min(lo+1,t.length-1),dt=t[end]-t[lo]
  let s=dt>0&&mode!=='STEP'?Math.max(0,Math.min(1,(time-t[lo])/dt)):0
  const a=lo*width+(cubic?n:0),b=end*width+(cubic?n:0)
  let x=1-s,y=s
  if(rot&&!cubic&&s>0){
    let cosine=0
    for(let k=0;k<4;k++)cosine+=v[a+k]*v[b+k]
    if(Math.abs(cosine)<.9995){
      const angle=Math.acos(Math.abs(cosine)),den=Math.sin(angle)
      x=Math.sin((1-s)*angle)/den
      y=Math.sin(s*angle)/den
    }
    if(cosine<0)y=-y
  }
  for(let k=0;k<n;k++){
    q[at+k]=cubic?
      (1-s)*(1-s)*((1+2*s)*v[a+k]+s*dt*v[a+n+k])+
      s*s*((3-2*s)*v[b+k]+(s-1)*dt*v[b-n+k]):
      x*v[a+k]+y*v[b+k]
  }
  if(rot){
    const l=Math.hypot(q[at],q[at+1],q[at+2],q[at+3])
    if(!l)throw new Error('Invalid rotation')
    for(let i=0;i<4;i++)q[at+i]/=l
  }
}

export function createPose(nodes,clips){
  const count=nodes.length
  if(!count||count>8192)throw new Error('Invalid node count')
  const nodeIndex=i=>Number.isInteger(i)&&i>=0&&i<count
  const valid=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite)
  const rest=new Float64Array(10*count)
  for(const [i,n] of nodes.entries()){
    if(!(n.parent===-1||nodeIndex(n.parent)&&n.parent<i)||!valid(n.trs,10))throw new Error('Invalid hierarchy')
    rest.set(n.trs,10*i)
  }
  for(const clip of clips){
    if(!(clip.duration>=0&&Number.isFinite(clip.duration)))throw new Error('Invalid clip duration')
    for(const {path,times,values,mode,node} of clip.tracks){
      const n=path==='rotation'?4:3
      if(!nodeIndex(node)||!['rotation','translation','scale'].includes(path)||
        !['LINEAR','STEP','CUBICSPLINE'].includes(mode)||!times?.length||
        !valid(times,times.length)||!times.every((v,i)=>!i||v>times[i-1])||
        !valid(values,n*times.length*(mode==='CUBICSPLINE'?3:1)))throw new Error('Invalid animation track')
    }
  }
  const q=rest.slice(),local=new Float64Array(stride),world=new Float64Array(stride*count)
  return (index=-1,time=0,loop=true)=>{
    if(!Number.isFinite(time)||!(index===-1||Number.isInteger(index)&&clips[index]))throw new Error('Invalid animation seek')
    q.set(rest)
    if(index!==-1){
      const clip=clips[index],d=clip.duration
      const t=loop&&d>0?((time%d)+d)%d:Math.max(0,Math.min(time,d))
      for(const track of clip.tracks)sample(q,track,t)
    }
    for(let i=0;i<count;i++){
      const parent=nodes[i].parent
      if(parent<0)matrix(q,10*i,world,stride*i)
      else{
        matrix(q,10*i,local,0)
        multiply(world,stride*i,world,parent*stride,local,0)
      }
    }
    return world
  }
}
