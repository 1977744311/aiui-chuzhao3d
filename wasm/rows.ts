// Store the nearest opaque surface as a list of intervals per row. A cell at a
// run's first X stores the exclusive end in 16 low bits and owner+1 above it.
// Clearing a frame touches only the heads. All camera/depth tests use f64.
const END:i32=65535
// Nine doubles for the original conic. Slot 9 caches the last queried
// neighbor and its whole-surface result as two i32. Slot 10 holds the
// squared support radius along a row for the same pair.
const STRIDE:i32=11
let map=new Int32Array(0)
let rec=new Float64Array(0)
let count:i32=0
export function allocate(w:i32,h:i32,capacity:i32):Int32Array {
  // Packed spans are compacted in-place after all the row splices.
  const words=((w+1)>>1)*h*((w<=511&&h<=512)?1:2)
  const offset=capacity*STRIDE*8
  const arena=new ArrayBuffer(offset+(w*h+words)*4)
  rec=Float64Array.wrap(arena,0,capacity*STRIDE)
  map=Int32Array.wrap(arena,offset,w*h)
  reset(w,h)
  return Int32Array.wrap(arena,offset+w*h*4,words)
}

// Small viewports fit a span (x, y, length) into 10, 12, 10 bits.
// Use the original wide pair outside that range.
@inline function writeSpan(ptr:usize,packed:bool,row:i32,start:i32,len:i32):usize{
  if(packed){
    store<i32>(ptr,row|start|(len<<22))
    return ptr+4
  }
  store<i32>(ptr,row+start)
  store<i32>(ptr,len,4)
  return ptr+8
}
export function reset(w:i32,h:i32):void {
  count=0
  for(let i=0;i<h;i++)map[i*w]=w
}

// Given w(t) = bound + slope*t, find a prefix where it stays positive and
// above the competitor's radical. At the first possible crossover recompute.
@inline function above(limit:i32,bound:f64,slope:f64,dx:f64,disc:f64,q:f64,amp:f64):i32{
  bound-=1e-12
  if(bound<=0)return 0
  const weight=amp*amp
  const xq=weight*q
  const B=bound*slope+dx*xq
  let end=limit
  if(bound+slope*<f64>end<=0)end=i32(bound/(-slope))
  const C=bound*bound-weight*disc
  if(!(C>0))return 0
  if(B>=0)return end
  const A=slope*slope+xq
  // First non-negative root of A*t² + 2*B*t + C, using the
  // cancellation-free expression. A nearly double root is inconclusive.
  const D=B*B-A*C
  if(D< -1e-12*B*B)return end
  if(!(D>1e-12*B*B))return 0
  return i32(Math.min(<f64>end,C/(Math.sqrt(D)-B)))
}

// Along a row, inverse depth is linear plus a positive half ellipse. Bound
// the difference on a block, touching individual rays only on uncertain cells.
export function rasterRows(runs:Int32Array,width:i32,height:i32,
  cx:f64,cy:f64,rx:f64,ry:f64,shear:f64,base:f64,gx:f64,gy:f64,bulge:f64,
  nearInv:f64,pad:f64,opaque:i32):i32 {
  if(count*STRIDE>=rec.length || !(rx>0 && ry>0 && pad>=0 && bulge>=0))return -2
  // Each output span covers at least one pixel, separated by a hole.
  const dst=runs.dataStart,w=width<<2,tab=map.dataStart
  const half=Math.sqrt(rx*rx+shear*shear*ry*ry)
  const left=max(0,i32(Math.floor(cx-half-pad)))
  const right=min(width,i32(Math.ceil(cx+half+pad)))
  const first=max(0,i32(Math.floor(cy-ry-pad)))
  const end=min(height,i32(Math.ceil(cy+ry+pad)))
  if(left>=right||first>=end)return 0
  const drift=Math.abs(gx)*(half+pad+1)+Math.abs(gy)*(ry+pad+1)
  const safe=base>drift+1e-12 && base+drift+bulge<nearInv-1e-12
  const qx=1/(rx*rx),qy=1/(ry*ry)
  const meta=rec.dataStart,k=meta+((count*STRIDE)<<3),tag=(++count)<<16
  store<f64>(k,cx,0);store<f64>(k,cy,8);store<f64>(k,qx,16);store<f64>(k,qy,24);store<f64>(k,shear,32)
  store<f64>(k,base,40);store<f64>(k,gx,48);store<f64>(k,gy,56);store<f64>(k,bulge,64)
  store<i32>(k,0,72)
  const packed=width<=511&&height<=512,step=packed?4:8,stride=packed?1024:width
  let n=dst,visible=0,masked=0
  for(let y=first;y<end;y++){
    const m=tab+y*w,row=stride*y,dy=<f64>y+.5-cy,rem=1-dy*dy*qy
    const mid=cx+shear*dy,h=base+gy*dy
    let a=right,b=left
    if(rem>=0){
      const halfRow=rx*Math.sqrt(rem)
      const xl=mid-halfRow-.5,xr=mid+halfRow-.5
      a=max(left,i32(Math.ceil(xl)))
      b=min(right,i32(Math.floor(xr))+1)
      // Only sub-pixel ties need a repeat test using the original
      // discriminant. Always refine large projections with cancellation.
      if(halfRow>1e7||Math.abs(xl-nearest<f64>(xl))<1e-6||Math.abs(xr-nearest<f64>(xr))<1e-6){
        if(a>left&&a<=right){const x=<f64>a-.5-mid;if(rem-x*x*qx>=0)a--}
        if(b<right&&b>=left){const x=<f64>b+.5-mid;if(rem-x*x*qx>=0)b++}
        if(a<b){
          const l=<f64>a+.5-mid,r=<f64>b-.5-mid
          if(rem-l*l*qx<0)a++
          if(rem-r*r*qx<0)b--
        }
      }
    }
    if(safe&&load<i32>(m)===width){
      if(b>a){
        visible=1
        if(opaque!==0){
          if(a>0)store<i32>(m,a)
          store<i32>(m+(a<<2),tag|b)
          if(b<width)store<i32>(m+(b<<2),width)
        }
      }
      n=writeSpan(n,packed,row,0,width)
      continue
    }
    const begin=n
    let start:i32=-1
    let link=load<i32>(m)
    let lastCursor=0
    while((link&END)<=left){lastCursor=link&END;link=load<i32>(m+(lastCursor<<2))}
    let x=left
    while(x<right){
      const prev=link>>>16,limit=min(right,link&END)
      const p=meta+(((prev-1)*STRIDE)<<3)
      if(safe){
        let free=prev===0
        // Maximize the old front depth minus our tangent plane on
        // the complete ellipsoid. A negative maximum certifies all rows.
        if(!free){
          if(load<i32>(p,72)!==tag){
            const u=gx-load<f64>(p,48),v=gy-load<f64>(p,56)+u*load<f64>(p,32)
            const floor=base+gx*(load<f64>(p,0)-cx)+gy*(load<f64>(p,8)-cy)-load<f64>(p,40)-1e-12
            const oldBulge=load<f64>(p,64)
            store<f64>(p,u*u/load<f64>(p,16)+oldBulge*oldBulge,80)
            store<i32>(p,tag,72)
            store<i32>(p,i32(floor>0&&floor*floor>u*u/load<f64>(p,16)+v*v/load<f64>(p,24)+oldBulge*oldBulge),76)
          }
          free=load<i32>(p,76)!==0
        }
        if(free){
          if(start<0)start=x===left?0:x
          x=limit
          if(x<right)link=load<i32>(m+(x<<2))
          continue
        }
      }
      let m0=0.0,q0=0.0,r0=0.0,h0=0.0,g0=0.0,b0=0.0,c0=0.0
      if(prev!==0){
        c0=load<f64>(p,0)
        const v=<f64>y+.5-load<f64>(p,8)
        m0=c0+load<f64>(p,32)*v;q0=load<f64>(p,16);r0=1-v*v*load<f64>(p,24)
        h0=load<f64>(p,40)+load<f64>(p,56)*v;g0=load<f64>(p,48);b0=load<f64>(p,64)
      }
      // Retry the same bound on the smaller cross-section at this y.
      if(safe&&prev!==0){
        const gap=h+gx*(m0-cx)-h0-g0*(m0-c0)-1e-12
        if(gap>0 && gap*gap>r0*load<f64>(p,80)) {
          if(start<0)start=x===left?0:x
          x=limit
        }
      }
      while(x<limit){
        const u=<f64>x+.5,dx=u-mid,px=u-m0
        const d1=rem-dx*dx*qx,d2=r0-px*px*q0
        const c1=bulge*Math.sqrt(Math.max(0,d1))
        const c2=b0*Math.sqrt(Math.max(0,d2))
        const cur=h+gx*(u-cx)+c1,old=h0+g0*(u-c0)+c2
        const decision=cur<=nearInv && cur>=old ? 1 : -1
        let stop=x+1
        // A chord under the winning concave arc gives a lower bound.
        // When our ray is outside the silhouette only its tangent plane
        // supplies a bound. Never extend a positive chord beyond its arc.
        if(safe&&stop<limit) {
          let end=limit-1
          if(end-x>25)end=(x+end)>>1
          if(decision===1){
            let slope=gx-g0
            if(c1>0){
              end=min(end,b-1)
              if(end>x){
                const r=<f64>end+.5-mid
                slope+=(bulge*Math.sqrt(Math.max(0,rem-r*r*qx))-c1)/<f64>(end-x)
              }
            }
            if(end>x)stop+=above(end-x,cur-(h0+g0*(u-c0)),slope,px,d2,q0,b0)
          }else{
            const r=<f64>end+.5-m0
            const slope=g0-gx+(b0*Math.sqrt(Math.max(0,r0-r*r*q0))-c2)/<f64>(end-x)
            stop+=above(end-x,old-(h+gx*(u-cx)),slope,dx,d1,qx,bulge)
          }
        }
        if(decision===1){
          if(start<0)start=x===left?0:x
        }else{
          masked=1
          if(start>=0){n=writeSpan(n,packed,row,start,x-start);start=-1}
        }
        x=stop
      }
      if(x<right)link=load<i32>(m+(x<<2))
    }
    if(start>=0){n=writeSpan(n,packed,row,start,width-start)}
    if(b<=a)continue
    // Splice only visible interior hits. No preceding run can touch
    // this part, so reuse the cursor from the first traversal.
    let cursor=lastCursor
    for(let j=begin;j<n;j+=step){
      const code=load<i32>(j),firstX=packed?(code&1023):code-row
      const lo=max(firstX,a),hi=min(firstX+(packed?code>>>22:load<i32>(j,4)),b)
      if(lo>=hi)continue
      visible=1
      if(opaque===0)break
      let t=load<i32>(m+(cursor<<2))
      while((t&END)<=lo){cursor=t&END;t=load<i32>(m+(cursor<<2))}
      if(cursor<lo)store<i32>(m+(cursor<<2),(t&~END)|lo)
      while((t&END)<hi)t=load<i32>(m+((t&END)<<2))
      if((t&END)>hi)store<i32>(m+(hi<<2),t)
      store<i32>(m+(lo<<2),tag|hi)
      cursor=lo
    }
  }
  return visible===0?0:masked===0?-1:i32((n-dst)>>2)
}
