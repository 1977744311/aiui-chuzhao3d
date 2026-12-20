// One allocation at scene creation. This memory does not overlap surface.ts.
import { allocate, reset, rasterRows } from './rows'
import { contour } from './outline'

const BLOCK:i32=144
const OUTPUT:i32=4096
const STRIDE:i32=12
const commands=new Float64Array(BLOCK*STRIDE)
const results=new Int32Array(OUTPUT)
export function inputBase():usize{return commands.dataStart}
export function outputBase():usize{return results.dataStart}

let width: i32 = 0
let height: i32 = 0
let z = new Float64Array(0)
let spans = new Int32Array(0)
let seeds = new Int32Array(0)
let record = new Float64Array(0)

export function init(w: i32, h: i32, maxSurfaces: i32, queue: i32): usize {
  if (width!==0 || maxSurfaces<0 || maxSurfaces>1024) return 0
  if (queue!==0 && queue!==144 && queue!==1024) return 0
  if (w<=0 || h<=0 || w>16384 || h>16384 || w*h>16777216) return 0
  width=w; height=h
  if (maxSurfaces>0) {
    // Each blocked horizontal or vertical run has two boundary edges.
    // A traced loop needs one terminator and at least one left-edge seed.
    // This includes isolated cells, holes and checkerboards at odd sizes.
    const across=((w+1)>>1)*h, down=((h+1)>>1)*w
    const words=2*(across+down)+across
    // One allocation prevents the stub heap from doubling for the last view.
    // Each 16-byte cell holds inverse depth, owner, and trace flags. Pad the
    // grid with one guard cell on all sides for diagonal neighbor reads.
    const gridBytes=(w+2)*(h+2)*16, seedOffset=gridBytes+maxSurfaces*72
    const arena=new ArrayBuffer(seedOffset+(across+words)*4)
    z=Float64Array.wrap(arena,0,gridBytes>>3)
    record=Float64Array.wrap(arena,gridBytes,maxSurfaces*9)
    seeds=Int32Array.wrap(arena,seedOffset,across)
    spans=Int32Array.wrap(arena,seedOffset+across*4,words)
  } else {
    // At most ceil(width/2) disjoint spans per row.
    spans=allocate(w,h,queue===1024?1024:144)
  }
  return spans.dataStart
}
export function spanCapacity(): i32 { return spans.length }
export function clear(): void {
  if (!z.length){reset(width,height);return}
  memory.fill(z.dataStart,0,z.byteLength)
}
function scan(cx:f64,cy:f64,rx:f64,ry:f64,shear:f64,base:f64,gx:f64,gy:f64,bulge:f64,nearInv:f64,pad:f64,opaque:i32): i32 {
  if (z.length!==0 || width<=0) return -2
  return rasterRows(spans,width,height,cx,cy,rx,ry,shear,base,gx,gy,bulge,nearInv,pad,opaque)
}

export function mask(i:i32, sx:i32, sy:i32, cx:f64,cy:f64,rx:f64,ry:f64,shear:f64,base:f64,gx:f64,gy:f64,bulge:f64,nearInv:f64,pad:f64,opaque:i32):i32 {
  if (!z.length || i<0 || i>=record.length/9 || sx<=0 || sy<=0) return -2
  return contour(z,seeds,record,spans,i,width,height,sx,sy,cx,cy,rx,ry,shear,base,gx,gy,bulge,nearInv,pad,opaque)
}

// A single-part call keeps the full-width fringe for raw mask inspection.
export function raster(cx:f64,cy:f64,rx:f64,ry:f64,shear:f64,base:f64,gx:f64,gy:f64,bulge:f64,nearInv:f64,pad:f64,opaque:i32): i32 {
  const n=scan(cx,cy,rx,ry,shear,base,gx,gy,bulge,nearInv,pad,opaque)
  return n>0&&width<=511&&height<=512 ? compact(n,0,width) : n
}

// Pack (x, y, length, height-1) as 9/9/9/5 bits. A tall rectangle uses one
// additional word and consumes at least 32 rows. The destination can never
// overtake the reader, including alternating one-pixel spans.
function compact(n:i32,left:i32,right:i32):i32 {
  const head=spans.dataStart,end=head+(n<<2)
  let src=head,dst=head
  while(src<end) {
    const code=load<i32>(src)
    const x=code&1023,y=(code>>>10)&4095,len=code>>>22
    let height=1
    src+=4
    while(src<end&&load<i32>(src)==code+(height<<10)){height++;src+=4}
    const l=x===0?left:x,r=x+len===width?right:x+len
    store<i32>(dst,l|(y<<9)|((r-l)<<18)|(min(height-1,31)<<27))
    dst+=4
    if(height>=32){store<i32>(dst,height);dst+=4}
  }
  return i32((dst-head)>>2)
}

// One transfer covers the usual AIUI scene, including the depth clear.
// Each conic overwrites the first two doubles of its own command with the
// number of clip words and the output offset. If a mask exceeds the remaining
// space, leave it in the working buffer and return the next unprocessed slot.
export function submit(first:i32,n:i32):i32 {
  if(width<=0 || n<1 || n>BLOCK || first<0 || first>1024-n)return -2
  if(first===0)clear()
  let offset=0
  for(let i=0;i<n;i++){
    const p=commands.dataStart+i*(STRIDE*8)
    const pad=load<f64>(p,80)
    if(pad<0){store<f64>(p,0);continue}
    const x=load<f64>(p),y=load<f64>(p,8)
    const rx=load<f64>(p,16),ry=load<f64>(p,24),shear=load<f64>(p,32)
    const base=load<f64>(p,40),gx=load<f64>(p,48),gy=load<f64>(p,56)
    const bulge=load<f64>(p,64),near=load<f64>(p,72),opaque=i32(load<f64>(p,88))
    let count=z.length!=0
      ? mask(first+i,5,3,x,y,rx,ry,shear,base,gx,gy,bulge,near,pad,opaque)
      : scan(x,y,rx,ry,shear,base,gx,gy,bulge,near,pad,opaque)
    if(count< -1)return -2
    if(count>0&&!z.length&&width<=511&&height<=512){
      // A full-width strip causes an unnecessarily large Canvas clip on
      // Ink. Keep even the control points of the projected unit disc inside
      // the clip. A transformed unit square has x extent <= sqrt(2) * half.
      const radius=Math.sqrt(rx*rx+shear*shear*ry*ry)*1.42+pad+6
      count=compact(count,max(0,i32(Math.floor(x-radius))),min(width,i32(Math.ceil(x+radius))))
    }
    store<f64>(p,f64(count))
    if(count<=0)continue
    if(count>OUTPUT-offset){
      store<f64>(p,-1.0,8)
      return i+1
    }
    memory.copy(results.dataStart+(offset<<2),spans.dataStart,count<<2)
    store<f64>(p,f64(offset),8)
    offset+=count
  }
  return n
}
