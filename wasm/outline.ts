// Wasm specialization of the reference contour rasterizer in scan.ts.
// Keep the same order of floating-point operations and the same 3 decisions
// per edge as the JS path. Inlining constant steps avoids a loop per vertex.
@inline function bisect(t:f64,step:f64,ax:f64,ay:f64,bx:f64,by:f64,dx:f64,dy:f64,
  ua:f64,va:f64,ka:f64,ba:f64,ub:f64,vb:f64,kb:f64,bb:f64,d0:f64,dd:f64):f64{
  const y=ay+dy*t,x=ax+dx*t-y*ka,qa=1-x*x*ua-y*y*va
  if(qa<=0)return t-step
  const v=by+dy*t,u=bx+dx*t-v*kb,qb=1-u*u*ub-v*v*vb
  const blocked=d0+dd*t+ba*Math.sqrt(qa)>bb*Math.sqrt(Math.max(0,qb))
  return t+select<f64>(step,-step,blocked)
}

// For the contour path only. Recover the boundary more accurately than the
// sample spacing by testing the two incident surfaces between adjacent rays.
@inline function edge(rec:Float64Array,prev:i32,px:f64,py:f64,dx:f64,dy:f64,
  cx:f64,cy:f64,ub:f64,vb:f64,kb:f64,base:f64,gb:f64,hb:f64,bb:f64):f64 {
  if (prev<0) return .5
  const a=rec.dataStart+prev*72
  const ax=px-load<f64>(a,0), ay=py-load<f64>(a,8), bx=px-cx, by=py-cy
  const ga=load<f64>(a,48),ha=load<f64>(a,56)
  const d0=load<f64>(a,40)+ax*ga+ay*ha-(base+bx*gb+by*hb)
  const dd=dx*(ga-gb)+dy*(ha-hb)
  const ua=load<f64>(a,16),va=load<f64>(a,24),ka=load<f64>(a,32),ba=load<f64>(a,64)
  let t=.5
  t=bisect(t,.25,ax,ay,bx,by,dx,dy,ua,va,ka,ba,ub,vb,kb,bb,d0,dd)
  t=bisect(t,.125,ax,ay,bx,by,dx,dy,ua,va,ka,ba,ub,vb,kb,bb,d0,dd)
  t=bisect(t,.0625,ax,ay,bx,by,dx,dy,ua,va,ka,ba,ub,vb,kb,bb,d0,dd)
  return t
}

// Only the mask word is overwritten on a miss. The first two fields
// always describe the nearest opaque hit from any preceding part.
@inline function scanRow(fast:bool,ptr:usize,last:usize,tail:usize,x:f64,rem:f64,mid:f64,
  h:f64,cx:f64,qx:f64,gx:f64,bulge:f64,sx:i32,own:i32,opaque:i32,nearInv:f64):usize {
  let was=0,flags:usize=0
  do {
    const u=x-mid,disc=rem-u*u*qx
    const inv=h+gx*(x-cx)+bulge*Math.sqrt(Math.max(0,disc))
    const before=load<f64>(ptr)
    if((fast||inv<=nearInv) && inv>=before){
      if(disc>=0){
        if(fast||opaque!==0){store<f64>(ptr,inv);store<i32>(ptr,own,8)}
        flags|=1
      }
      was=0
    }else{
      flags|=usize(disc>=0)<<1
      if(!was){store<usize>(tail,ptr);tail+=4}
      was=fast?load<i32>(ptr,8):inv>nearInv||before===0?16:load<i32>(ptr,8)
    }
    store<i32>(ptr,was,12)
    ptr+=16;x+=sx
  }while(ptr<last)
  return tail|flags
}

export function contour(z:Float64Array, starts:Int32Array, rec:Float64Array, runs:Int32Array,
  index:i32,width:i32,height:i32,sx:i32,sy:i32,
  cx:f64,cy:f64,rx:f64,ry:f64,shear:f64,base:f64,gx:f64,gy:f64,bulge:f64,nearInv:f64,pad:f64,opaque:i32): i32 {
  // Keep one conic per surface so an edge can query the previous owner
  // without storing a full-resolution image. Only opaque samples update z.
  const qx=1/(rx*rx),qy=1/(ry*ry),p=index*9
  const at=rec.dataStart+(p<<3)
  store<f64>(at,cx);store<f64>(at,cy,8);store<f64>(at,qx,16);store<f64>(at,qy,24);store<f64>(at,shear,32)
  store<f64>(at,base,40);store<f64>(at,gx,48);store<f64>(at,gy,56);store<f64>(at,bulge,64)
  const half=Math.sqrt(rx*rx+shear*shear*ry*ry)
  const left=<i32>Math.max(0,Math.floor((cx-half-pad)/sx))
  const right=<i32>Math.min(width,Math.ceil((cx+half+pad)/sx))
  const first=<i32>Math.max(0,Math.floor((cy-ry-pad)/sy))
  const end=<i32>Math.min(height,Math.ceil((cy+ry+pad)/sy))
  if (left>=right || first>=end) return 0
  const stride=(width+2)<<4, startRow=z.dataStart+stride+16
  const seeds=starts.dataStart
  let seedsEnd=seeds
  let visible=0,total=0
  const own=(index+2)<<4
  const x0=(<f64>left+.5)*sx
  const maxZ=base+Math.abs(gx)*(half+pad+sx)+Math.abs(gy)*(ry+pad+sy)+bulge
  const fast=opaque!==0 && maxZ<nearInv-1e-12 && 2*base>maxZ+1e-12
  let startCell=startRow+first*stride+(left<<4)
  let lastCell=startCell+((right-left)<<4)
  for (let row=first;row<end;row++) {
    const dy=(<f64>row+.5)*sy-cy,rem=1-dy*dy*qy
    const mid=cx+shear*dy,h=base+gy*dy
    store<i32>(startCell-4,0);store<i32>(lastCell,0,12)
    // Each row reports the tail pointer plus two bits in its alignment gap.
    // bit 0 marks a visible hit, bit 1 a blocked interior hit.
    const result=fast ? scanRow(true,startCell,lastCell,seedsEnd,x0,rem,mid,h,cx,qx,gx,bulge,sx,own,opaque,nearInv)
                      : scanRow(false,startCell,lastCell,seedsEnd,x0,rem,mid,h,cx,qx,gx,bulge,sx,own,opaque,nearInv)
    seedsEnd=result & ~3
    visible|=i32(result&1)
    total|=i32(result&2)
    startCell+=stride;lastCell+=stride
  }
  // A part smaller than a cell can fall between sample centers. Test
  // its center but do not let it seal the entire cell for later draws.
  if(!visible&&!total) {
    const x=<i32>Math.floor(cx/sx),y=<i32>Math.floor(cy/sy)
    if(x<0||y<0||x>=width||y>=height||base+bulge>nearInv||base+bulge<load<f64>(startRow+y*stride+(x<<4)))return 0
    return -1
  }
  if(!visible)return 0
  if(seeds===seedsEnd)return -1
  const upper=startRow+(first-1)*stride,lower=startRow+end*stride
  for(let x=left;x<right;x++){
    store<i32>(upper+(x<<4),0,12)
    store<i32>(lower+(x<<4),0,12)
  }
  // Trace directed edges of the covered cells. Every closed loop has at
  // least one left edge. The four low bits remember the visited edges.
  let n=0
  // Encode quarter-pixel coordinates in one nonnegative i32.
  // Store quarter-pixel coordinates in the low/high halves when the sign
  // bit can be reserved for the loop terminator. Use a tight stride otherwise.
  const pitch=width*sx<=16383&&height*sy<=8191?65536:width*sx*4+1
  const output=runs.dataStart
  for(let posIndex=seeds;posIndex<seedsEnd;posIndex+=4) {
    const start=load<usize>(posIndex)
    if (load<i32>(start,12)&4) continue
    const row=i32(start-startRow)/stride
    const col=(i32(start-startRow)-row*stride)>>4
    let pos=start,x=col,y=row,dir=2,prev=-1,prevDir=-1
    const begin=n; let dx=-1,dy=0
    // dir 0,1,2,3 visits right, bottom, left and top, respectively.
    // The zero border protects both the forward and diagonal reads.
    do{
      const tx=-dy,ty=dx,step=(tx<<4)+ty*stride
      const ax=(<f64>x+.5)*sx,ay=(<f64>y+.5)*sy
      const inner=(<u32>(x+dx-left)< <u32>(right-left)) & (<u32>(y+dy-first)< <u32>(end-first))
      const code=load<i32>(pos,12)
      const t=inner?edge(rec,(code>>4)-2,ax,ay,dx*sx,dy*sy,cx,cy,qx,qy,shear,base,gx,gy,bulge):.5
      const xx=i32(4*(ax+t*dx*sx)+.5), yy=i32(4*(ay+t*dy*sy)+.5)
      if(n>=runs.length-1)return -2
      const next=yy*pitch+xx
      const d=next-prev
      if(n>begin+1 && d==prevDir && (abs(d)==4*sx||abs(d)==4*sy*pitch))n--
      prevDir=d;prev=next
      store<i32>(output+(n++<<2),next)
      store<i32>(pos,code|(1<<dir),12)
      if(!load<i32>(pos+step,12)){dir=(dir+1)&3;dx=tx;dy=ty}
      else {
        x+=tx;y+=ty;pos+=step
        const ahead=pos+(dx<<4)+dy*stride
        if(load<i32>(ahead,12)){
          x+=dx;y+=dy;pos=ahead
          dir=(dir+3)&3;dx=-tx;dy=-ty
        }
      }
    }while(pos!==start||dir!==2)
    runs[n++]=-1
  }
  return n
}
