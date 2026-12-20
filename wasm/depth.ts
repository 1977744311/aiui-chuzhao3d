// One allocation at scene creation. This memory does not overlap surface.ts.
import { allocate, reset, rasterRows } from './rows'
import { contour } from './outline'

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
    // At most ceil(width/2) disjoint spans per row, two i32 per span.
    allocate(w,h,queue===1024?1024:144)
    spans = new Int32Array((w+1)*h)
  }
  return spans.dataStart
}
export function spanCapacity(): i32 { return spans.length }
export function clear(): void {
  if (!z.length){reset(width,height);return}
  memory.fill(z.dataStart,0,z.byteLength)
}
export function raster(cx:f64,cy:f64,rx:f64,ry:f64,shear:f64,base:f64,gx:f64,gy:f64,bulge:f64,nearInv:f64,pad:f64,opaque:i32): i32 {
  if (z.length!==0 || width<=0) return -2
  return rasterRows(spans,width,height,cx,cy,rx,ry,shear,base,gx,gy,bulge,nearInv,pad,opaque)
}

export function mask(i:i32, sx:i32, sy:i32, cx:f64,cy:f64,rx:f64,ry:f64,shear:f64,base:f64,gx:f64,gy:f64,bulge:f64,nearInv:f64,pad:f64,opaque:i32):i32 {
  if (!z.length || i<0 || i>=record.length/9 || sx<=0 || sy<=0) return -2
  return contour(z,seeds,record,spans,i,width,height,sx,sy,cx,cy,rx,ry,shear,base,gx,gy,bulge,nearInv,pad,opaque)
}
