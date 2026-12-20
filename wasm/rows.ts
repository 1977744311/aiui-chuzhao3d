// Store the nearest opaque surface as a list of intervals per row. A cell at a
// run's first X stores the exclusive end in 16 low bits and owner+1 above it.
// Clearing a frame touches only the heads. All camera/depth tests use f64.
const END:i32=65535
const STRIDE:i32=13
let map=new Int32Array(0)
let rec=new Float64Array(0)
let count:i32=0
export function allocate(w:i32,h:i32,capacity:i32):void {
  map=new Int32Array(w*h)
  rec=new Float64Array(capacity*STRIDE)
  reset(w,h)
}
export function reset(w:i32,h:i32):void {
  count=0
  for(let i=0;i<h;i++)map[i*w]=w
}

// Along a row, inverse depth is linear plus a positive half ellipse. Bound
// the difference on a block, touching individual rays only on uncertain cells.
export function rasterRows(runs:Int32Array,width:i32,height:i32,
  cx:f64,cy:f64,rx:f64,ry:f64,shear:f64,base:f64,gx:f64,gy:f64,bulge:f64,
  nearInv:f64,pad:f64,opaque:i32):i32 {
  if(count*STRIDE>=rec.length || !(rx>0 && ry>0 && pad>=0 && bulge>=0))return -2
  const half=Math.sqrt(rx*rx+shear*shear*ry*ry)
  const left=<i32>Math.max(0,Math.floor(cx-half-pad))
  const right=<i32>Math.min(width,Math.ceil(cx+half+pad))
  const first=<i32>Math.max(0,Math.floor(cy-ry-pad))
  const end=<i32>Math.min(height,Math.ceil(cy+ry+pad))
  if(left>=right||first>=end)return 0
  const drift=Math.abs(gx)*(half+pad+1)+Math.abs(gy)*(ry+pad+1)
  const safe=base>drift+1e-12 && base+drift+bulge<nearInv-1e-12
  const qx=1/(rx*rx),qy=1/(ry*ry)
  const k=count*STRIDE,tag=(++count)<<16
  rec[k]=cx;rec[k+1]=cy;rec[k+2]=qx;rec[k+3]=qy;rec[k+4]=shear
  rec[k+5]=base;rec[k+6]=gx;rec[k+7]=gy;rec[k+8]=bulge
  rec[k+9]=base-drift;rec[k+10]=base+drift+bulge;rec[k+11]=0
  let n=0,visible=0,masked=0
  for(let y=first;y<end;y++){
    const row=width*y,dy=<f64>y+.5-cy,rem=1-dy*dy*qy
    const mid=cx+shear*dy,h=base+gy*dy
    let a=right,b=left
    if(rem>=0){
      const halfRow=rx*Math.sqrt(rem)
      a=<i32>Math.max(left,Math.ceil(mid-halfRow-.5))
      b=<i32>Math.min(right,Math.floor(mid+halfRow-.5)+1)
      // Correct roundoff on the inclusive silhouette using the scalar formula.
      if(a>left && a<=right){
        const x=<f64>a-.5-mid
        if(rem-x*x*qx>=0)a--
      }
      if(b<right && b>=left){
        const x=<f64>b+.5-mid
        if(rem-x*x*qx>=0)b++
      }
      if(a<b){
        const l=<f64>a+.5-mid,r=<f64>b-.5-mid
        if(rem-l*l*qx<0)a++
        if(rem-r*r*qx<0)b--
      }
    }
    if(safe&&map[row]===width){
      if(b>a){
        visible=1
        if(opaque!==0){
          if(a>0)map[row]=a
          map[row+a]=tag|b
          if(b<width)map[row+b]=width
        }
      }
      runs[n++]=row;runs[n++]=width
      continue
    }
    const begin=n
    let start:i32=-1
    let link=map[row]
    while((link&END)<=left)link=map[row+(link&END)]
    let x=left
    while(x<right){
      const prev=link>>>16,limit=min(right,link&END)
      const p=(prev-1)*STRIDE
      let clear=safe&&(prev===0||base-drift>rec[p+10]+1e-12)
      const hidden=safe&&prev!==0&&base+drift+bulge<rec[p+9]-1e-12
      // Bound the difference between this tangent and the previous conic
      // over the entire old ellipse. Cache the result for the rest of its rows.
      if(safe&&!clear&&!hidden){
        if(rec[p+11]!==tag){
          const u=gx-rec[p+6],v=gy-rec[p+7]+u*rec[p+4]
          const floor=base+gx*(rec[p]-cx)+gy*(rec[p+1]-cy)-rec[p+5]-1e-12
          const oldBulge=rec[p+8]
          rec[p+11]=tag
          rec[p+12]=floor>0&&floor*floor>u*u/rec[p+2]+v*v/rec[p+3]+oldBulge*oldBulge ? 1 : 0
        }
        clear=rec[p+12]>0
      }
      let m0=0.0,q0=0.0,r0=0.0,h0=0.0,g0=0.0,b0=0.0,c0=0.0
      if(!clear&&!hidden&&prev!==0){
        c0=rec[p]
        const v=<f64>y+.5-rec[p+1]
        m0=c0+rec[p+4]*v;q0=rec[p+2];r0=1-v*v*rec[p+3]
        h0=rec[p+5]+rec[p+7]*v;g0=rec[p+6];b0=rec[p+8]
      }
      if(clear||hidden){
        if(clear){if(start<0)start=x===left?0:x}
        else{
          masked=1
          if(start>=0){runs[n++]=row+start;runs[n++]=x-start;start=-1}
        }
        x=limit
      }
      // Within the silhouette the radial term is concave along the row.
      // Bound the nearer surface from below by a chord and the farther
      // one from above by a tangent. Stop before the first uncertain ray.
      // Outside the silhouette the radial term is zero: never extrapolate
      // a tangent across that kink when it supplies the upper bound.
      while(x<limit){
        const u=<f64>x+.5,dx=u-mid,px=u-m0
        const d1=rem-dx*dx*qx,d2=r0-px*px*q0
        const c1=bulge*Math.sqrt(Math.max(0,d1))
        const c2=b0*Math.sqrt(Math.max(0,d2))
        const cur=h+gx*(u-cx)+c1,old=h0+g0*(u-c0)+c2
        const decision=cur<=nearInv && cur>=old ? 1 : -1
        let stop=x+1
        if(safe&&stop<limit){
          let last=limit-1
          let gap=cur-old, slope=gx-g0
          if(decision===1){
            if(c1>0){
              last=min(last,b-1)
              if(last>x){
                const r=<f64>last+.5-mid
                slope+=(bulge*Math.sqrt(Math.max(0,rem-r*r*qx))-c1)/<f64>(last-x)
              }
            }
            if(c2>0)slope+=c2*q0*px/d2
            else last=x
          }else{
            gap=-gap
            const r=<f64>last+.5-m0
            slope=-slope+(b0*Math.sqrt(Math.max(0,r0-r*r*q0))-c2)/<f64>(last-x)
            if(c1>0){
              last=min(last,b-1)
              slope+=c1*qx*dx/d1
            }else if(x<a && a<b)last=min(last,a-1)
            else if(x>=a && x<b)last=x
          }
          if(last>x&&gap>1e-12){
            gap-=1e-12
            if(gap+slope*<f64>(last-x)>0)stop=last+1
            else stop=min(last+1,x+1+<i32>(gap/(-slope)))
          }
        }
        if(decision===1){
          if(start<0)start=x===left?0:x
        }else{
          masked=1
          if(start>=0){runs[n++]=row+start;runs[n++]=x-start;start=-1}
        }
        x=stop
      }
      if(x<right)link=map[row+x]
    }
    if(start>=0){runs[n++]=row+start;runs[n++]=width-start}
    if(b<=a)continue
    let cursor=0
    for(let j=begin;j<n;j+=2){
      const firstX=runs[j]-row
      const lo=max(firstX,a),hi=min(firstX+runs[j+1],b)
      if(lo>=hi)continue
      visible=1
      if(opaque===0)break
      let t=map[row+cursor]
      while((t&END)<=lo){cursor=t&END;t=map[row+cursor]}
      if(cursor<lo)map[row+cursor]=(t&~END)|lo
      while((t&END)<hi)t=map[row+(t&END)]
      if((t&END)>hi)map[row+hi]=t
      map[row+lo]=tag|hi
      cursor=lo
    }
  }
  return visible===0?0:masked===0?-1:n
}
