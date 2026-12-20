// The same typed function is compiled by asc (Wasm) and esbuild (JS).
// It emits horizontal runs only where a previously painted surface actually
// hides part of a new ellipsoid. 1/z grows toward the camera.
export function scan(z: Float64Array, runs: Int32Array, width: i32, height: i32,
  cx: f64, cy: f64, rx: f64, ry: f64, shear: f64, base: f64, gradX: f64, gradY: f64,
  bulge: f64, nearInv: f64, pad: f64, opaque: i32): i32 {
  // Test a thin guard around the conic too. Canvas can blend a fractional
  // edge or the outline into a pixel whose center misses the exact ellipse.
  // Only exact interior hits may update z. Outside, use tangent depth solely
  // to decide if a previously painted surface should block the fringe.
  const half = Math.sqrt(rx*rx + shear*shear*ry*ry)
  const left = <i32>Math.max(0,Math.floor(cx-half-pad))
  const right = <i32>Math.min(width,Math.ceil(cx+half+pad))
  const first = <i32>Math.max(0,Math.floor(cy-ry-pad))
  const end = <i32>Math.min(height,Math.ceil(cy+ry+pad))
  let n: i32 = 0, visible: i32 = 0, masked: i32 = 0
  const qx = 1 / (rx*rx), qy = 1/(ry*ry)
  // For skipped pixels the tangent inverse depth must be in the
  // permitted range and the stored depth must be empty.
  const drift = Math.abs(gradX)*(half+pad+1)+Math.abs(gradY)*(ry+pad+1)
  const canSkip = base>drift && base+drift<nearInv
  for (let y=first; y<end; y++) {
    const dy = y+.5-cy
    const rem = 1 - dy*dy*qy
    const mid = cx+shear*dy
    const row = width*y
    let start: i32 = -1
    const h = base + gradY*dy
    // Append two scalars per row after z: min and exclusive max x
    // conservatively touched by earlier opaque surfaces. max=0 means empty.
    const slot = width*height+2*y
    const oldHi = <i32>z[slot+1]
    const oldLo = oldHi>0 ? <i32>z[slot] : width
    let a=right,b=left
    if (rem>=0) {
      const halfRow = rx*Math.sqrt(rem)
      a=<i32>Math.max(left,Math.floor(mid-halfRow))
      b=<i32>Math.min(right,Math.ceil(mid+halfRow))
      if (opaque!==0 && b>a) {
        if (a<oldLo) z[slot]=a
        if (b>oldHi) z[slot+1]=b
      }
    }
    let lo=left,hi=right
    if (canSkip) {
      lo=<i32>Math.max(left,Math.min(a,oldLo))
      hi=<i32>Math.min(right,Math.max(b,oldHi))
      if (lo>=hi) {lo=right;hi=right}
      if (lo>left) start=0
    }
    for (let x=lo; x<hi; x++) {
      const dx = x+.5-mid
      const disc = rem-dx*dx*qx
      const k = disc > 0 ? Math.sqrt(disc) : 0.0
      const inv = h + gradX*(x+.5-cx) + bulge*k
      const idx = row+x
      if (inv<=nearInv && inv>=z[idx]) {
        if (disc>=0) {
          if (opaque!==0) z[idx]=inv
          visible++
        }
        // Extend a run that touches the outer silhouette. Canvas already
        // antialiases that edge and its outline. Only clip at occlusions.
        if (start<0) start=(x===left ? 0 : x)
      } else {
        masked++
        if (start>=0) {
          runs[n++]=row+start
          runs[n++]=x-start
          start=-1
        }
      }
    }
    if (hi<right && start<0) start=hi
    if (start>=0) {
      runs[n++]=row+start
      runs[n++]=width-start
    }
  }
  if (visible===0) return 0
  return masked===0 ? -1 : n
}

// For the contour path only. Recover the boundary more accurately than the
// sample spacing by testing the two incident surfaces between adjacent rays.
function edge(rec:Float64Array,prev:i32,px:f64,py:f64,dx:f64,dy:f64,
  cx:f64,cy:f64,ub:f64,vb:f64,kb:f64,base:f64,gb:f64,hb:f64,bb:f64):f64 {
  if (prev<0) return .5
  const a=prev*9
  const ax=px-rec[a], ay=py-rec[a+1], bx=px-cx, by=py-cy
  const ga=rec[a+6],ha=rec[a+7]
  const d0=rec[a+5]+ax*ga+ay*ha-(base+bx*gb+by*hb)
  const dd=dx*(ga-gb)+dy*(ha-hb)
  const ua=rec[a+2],va=rec[a+3],ka=rec[a+4],ba=rec[a+8]
  let t=.5
  for(let j=0;j<3;j++) {
    const s=j===0?.25:j===1?.125:.0625
    const y=ay+dy*t, x=ax+dx*t-y*ka
    const qa=1-x*x*ua-y*y*va
    if(qa<=0) t-=s
    else {
      const v=by+dy*t,u=bx+dx*t-v*kb
      const qb=1-u*u*ub-v*v*vb
      if(d0+dd*t+ba*Math.sqrt(qa)>bb*Math.sqrt(Math.max(0,qb)))t+=s
      else t-=s
    }
  }
  return t
}

export function contour(z:Float64Array, owners:Int32Array, mask:Int32Array, rec:Float64Array, runs:Int32Array,
  index:i32,width:i32,height:i32,sx:i32,sy:i32,
  cx:f64,cy:f64,rx:f64,ry:f64,shear:f64,base:f64,gx:f64,gy:f64,bulge:f64,nearInv:f64,pad:f64,opaque:i32): i32 {
  // Keep one conic per surface so an edge can query the previous owner
  // without storing a full-resolution image. Only opaque samples update z.
  const qx=1/(rx*rx),qy=1/(ry*ry),p=index*9
  rec[p]=cx;rec[p+1]=cy;rec[p+2]=qx;rec[p+3]=qy;rec[p+4]=shear
  rec[p+5]=base;rec[p+6]=gx;rec[p+7]=gy;rec[p+8]=bulge
  const half=Math.sqrt(rx*rx+shear*shear*ry*ry)
  const left=<i32>Math.max(0,Math.floor((cx-half-pad)/sx))
  const right=<i32>Math.min(width,Math.ceil((cx+half+pad)/sx))
  const first=<i32>Math.max(0,Math.floor((cy-ry-pad)/sy))
  const end=<i32>Math.min(height,Math.ceil((cy+ry+pad)/sy))
  if (left>=right || first>=end) return 0
  const stride=width+2
  // Save only potential left-edge starts in the unused tail of the mask.
  // At most ceil(width/2) starts per row. No rescan over the bounding box.
  const seeds=(height+2)*stride
  let seedsEnd=seeds
  let blocked=0,visible=0,total=0
  for (let row=first;row<end;row++) {
    const dy=(<f64>row+.5)*sy-cy,rem=1-dy*dy*qy
    const mid=cx+shear*dy,h=base+gy*dy
    const off=(row+1)*stride+1
    mask[off+left-1]=0;mask[off+right]=0
    for (let col=left;col<right;col++) {
      const x=(<f64>col+.5)*sx
      const u=x-mid,disc=rem-u*u*qx
      const inv=h+gx*(x-cx)+(disc>0?bulge*Math.sqrt(disc):0)
      const i=row*width+col
      if(disc>=0)total++
      if(inv<=nearInv && inv>=z[i]) {
        if(disc>=0) {
          if(opaque!==0){z[i]=inv;owners[i]=index}
          visible++
        }
        mask[off+col]=0
      } else {
        // 0 is open, 16 denotes near-plane clipping, higher codes hold
        // the previous owner in the high bits. Low bits mark traced edges.
        mask[off+col]=inv>nearInv||z[i]===0 ? 16 : ((owners[i]+2)<<4)
        if (!mask[off+col-1]) mask[seedsEnd++]=off+col
        blocked++
      }
    }
  }
  // A part smaller than a cell can fall between sample centers. Test
  // its center but do not let it seal the entire cell for later draws.
  if(!total) {
    const x=<i32>Math.floor(cx/sx),y=<i32>Math.floor(cy/sy)
    if(x<0||y<0||x>=width||y>=height||base+bulge>nearInv||base+bulge<z[y*width+x])return 0
    return -1
  }
  if(!visible)return 0
  if(!blocked)return -1
  for(let x=left; x<=right+1; x++) {
    mask[first*stride+x]=0
    mask[(end+1)*stride+x]=0
  }
  // Trace directed edges of the covered cells. Every closed loop has at
  // least one left edge. The four low bits remember the visited edges.
  let n=0
  // Encode quarter-pixel coordinates in one nonnegative i32.
  // Store quarter-pixel coordinates in the low/high halves when the sign
  // bit can be reserved for the loop terminator. Use a tight stride otherwise.
  const pitch=width*sx<=16383&&height*sy<=8191?65536:width*sx*4+1
  for(let posIndex=seeds;posIndex<seedsEnd;posIndex++) {
    const start=mask[posIndex]
    if (mask[start]&4) continue
    const row=<i32>Math.floor((<f64>start)/stride)-1
    const col=start-(row+1)*stride-1
    let pos=start, x=col, y=row, dir=2
    do {
      const dx=dir===0?1:dir===2?-1:0, dy=dir===1?1:dir===3?-1:0
      const tx=-dy,ty=dx, step=tx+ty*stride
      const ax=(<f64>x+.5)*sx,ay=(<f64>y+.5)*sy
      const inner=x+dx>=left&&x+dx<right&&y+dy>=first&&y+dy<end
      const t=inner ? edge(rec,(mask[pos]>>4)-2,ax,ay,dx*sx,dy*sy,cx,cy,qx,qy,shear,base,gx,gy,bulge):.5
      const xx=<i32>Math.round(4*(ax+t*dx*sx)), yy=<i32>Math.round(4*(ay+t*dy*sy))
      if(n>=runs.length-1)return -2
      runs[n++]=yy*pitch+xx
      mask[pos]=mask[pos]|(1<<dir)
      if(!mask[pos+step]) dir=(dir+1)&3
      else {
        x+=tx;y+=ty;pos+=step
        if(mask[pos+dx+dy*stride]) {
          x+=dx;y+=dy;pos+=dx+dy*stride
          dir=(dir+3)&3
        }
      }
    }while(pos!==start||dir!==2)
    runs[n++]=-1
  }
  return n
}
