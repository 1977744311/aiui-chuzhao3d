// One allocation at scene creation. This memory does not overlap surface.ts.
import { allocate, reset, rasterRows } from './rows'
import { contour } from './scan'

let width: i32 = 0
let height: i32 = 0
let z = new Float64Array(0)
let spans = new Int32Array(0)
let cells = new Int32Array(0)
let owners = new Int32Array(0)
let record = new Float64Array(0)

export function init(w: i32, h: i32, maxSurfaces: i32, queue: i32): usize {
  if (width!==0 || maxSurfaces<0 || maxSurfaces>1024) return 0
  if (queue!==0 && queue!==144 && queue!==1024) return 0
  if (w<=0 || h<=0 || w>16384 || h>16384 || w*h>16777216) return 0
  width=w; height=h
  z = new Float64Array(maxSurfaces>0?w*h:0)
  if (maxSurfaces>0) {
    // Each blocked cell contributes at most four vertices and one terminator.
    spans = new Int32Array(w*h*5)
    cells = new Int32Array((w+2)*(h+2)+((w+1)>>1)*h)
    owners = new Int32Array(w*h)
    record = new Float64Array(maxSurfaces*9)
  } else {
    // At most ceil(width/2) disjoint spans per row, two i32 per span.
    allocate(w,h,queue===1024?1024:144)
    spans = new Int32Array((w+1)*h)
  }
  return spans.dataStart
}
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
  return contour(z,owners,cells,record,spans,i,width,height,sx,sy,cx,cy,rx,ry,shear,base,gx,gy,bulge,nearInv,pad,opaque)
}
