export const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]]
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
export const mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k]
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
export const length=v=>Math.sqrt(dot(v,v))
export const unit=v=>mul(v,1/length(v))
export const xyz=[[1,0,0],[0,1,0],[0,0,1]]
export const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
export const rounded=v=>Math.round(v*1e7)/1e7
export const fromBasis=(basis,v)=>add(add(mul(basis[0],v[0]),mul(basis[1],v[1])),mul(basis[2],v[2]))
export function bounds(points){
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
  for(const p of points)for(let i=0;i<3;i++){
    if(p[i]<lo[i])lo[i]=p[i]
    if(p[i]>hi[i])hi[i]=p[i]
  }
  return {lo,hi,center:mul(add(lo,hi),.5),span:sub(hi,lo)}
}
export function moments(points){
  const center=mul(points.reduce(add,[0,0,0]),1/points.length)
  const cov=xyz.map(()=>[0,0,0])
  for(const p of points){
    const d=sub(p,center)
    for(let i=0;i<3;i++)for(let j=0;j<3;j++)cov[i][j]+=d[i]*d[j]/points.length
  }
  return {center,cov}
}

// Jacobi rotations on a symmetric 3x3 covariance or quadratic form.
export function eigen(mat){
  const a=mat.map(row=>row.slice()), vectors=xyz.map(row=>row.slice())
  for(let s=0;s<32;s++) {
    let i=0,j=1
    if(Math.abs(a[0][2])>Math.abs(a[i][j]))j=2
    if(Math.abs(a[1][2])>Math.abs(a[i][j])){i=1;j=2}
    if(Math.abs(a[i][j])<1e-15*(1+Math.abs(a[i][i])+Math.abs(a[j][j])))break
    const t=.5*Math.atan2(2*a[i][j],a[j][j]-a[i][i])
    const c=Math.cos(t),sn=Math.sin(t)
    for(const m of [a,vectors]){
      for(let k=0;k<3;k++){
        const v=m[i][k],w=m[j][k]
        m[i][k]=c*v-sn*w;m[j][k]=sn*v+c*w
      }
    }
    for(let k=0;k<3;k++){
      const v=a[k][i],w=a[k][j]
      a[k][i]=c*v-sn*w;a[k][j]=sn*v+c*w
    }
    a[i][j]=a[j][i]=0
  }
  const order=[0,1,2].sort((i,j)=>a[j][j]-a[i][i])
  const basis=order.map(i=>vectors[i])
  if(dot(cross(basis[0],basis[1]),basis[2])<0)basis[2]=mul(basis[2],-1)
  return {basis,values:order.map(i=>a[i][i])}
}

// Small, column-scaled least squares problem. Bail out on weak pivots.
function solve(matrix,rhs) {
  const a=matrix.map((r,i)=>[...r,rhs[i]]),n=a.length
  for(let k=0;k<n;k++){
    let p=k
    for(let i=k+1;i<n;i++)if(Math.abs(a[i][k])>Math.abs(a[p][k]))p=i
    if(Math.abs(a[p][k])<1e-9)return null
    const t=a[k];a[k]=a[p];a[p]=t
    const f=a[k][k]
    for(let j=k;j<=n;j++)a[k][j]/=f
    for(let i=0;i<n;i++)if(i!==k){
      const d=a[i][k]
      for(let j=k;j<=n;j++)a[i][j]-=d*a[k][j]
    }
  }
  return a.map(row=>row[n])
}

// Recognize a closed ellipsoid independently of vertex order, generator or
// private metadata. Flat caps and open partial shells must not pass as a ball.
export function fitEllipsoid(points,triangles) {
  if(points.length<12||triangles.length<20)return null
  const {center,span}=bounds(points)
  if(Math.min(...span)<1e-6)return null
  const normalize=p=>sub(p,center).map((v,i)=>v*2/span[i])
  const q=Array.from({length:9},()=>new Float64Array(9)),r=new Float64Array(9)
  for(const p of points){
    const [x,y,z]=normalize(p),row=[x*x,y*y,z*z,2*x*y,2*x*z,2*y*z,x,y,z]
    for(let i=0;i<9;i++){
      r[i]+=row[i]
      for(let j=0;j<9;j++)q[i][j]+=row[i]*row[j]
    }
  }
  const v=solve(q,r)
  if(!v)return null
  const [a,b,c,d,e,f,g,h,i]=v,Q=[[a,d,e],[d,b,f],[e,f,c]]
  const offset=solve(Q,[-g/2,-h/2,-i/2])
  if(!offset)return null
  const scale=1+dot(offset,Q.map(t=>dot(t,offset)))
  const C=add(center,offset.map((x,j)=>x*span[j]/2))
  const {basis,values}=eigen(Q.map((row,j)=>row.map((x,k)=>4*x/(span[j]*span[k]*scale))))
  if(!values.every(x=>x>0&&Number.isFinite(x)))return null
  const axes=basis.map((axis,j)=>mul(axis,1/Math.sqrt(values[j])))
  const loss=p=>{
    const delta=sub(p,C)
    return Math.abs(Math.sqrt(basis.reduce((s,w,j)=>s+dot(w,delta)**2*values[j],0))-1)
  }
  const side=Array(6).fill(0)
  for(const p of points){
    if(loss(p)>0.002)return null
    for(let j=0;j<3;j++){
      const k=dot(sub(p,C),basis[j])*Math.sqrt(values[j])
      side[2*j+(k>0?1:0)]=Math.max(side[2*j+(k>0?1:0)],Math.abs(k))
    }
  }
  if(side.some(x=>x<.92))return null
  for(const [a,b,c] of triangles)if(loss(mul(add(add(a,b),c),1/3))>.06)return null
  return {center:C,axes}
}
