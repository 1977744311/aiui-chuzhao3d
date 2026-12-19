import { cross, dot } from './camera.js'
import { scan } from './scan.js'
import { depthBytes } from './wasm-bytes.js'

// Let E be the matrix of ellipsoid half axes in world space. A camera ray
// C + t*D hits the surface when |E^-1 (C + t*D - center)|^2 = 1.
// Completing the discriminant square yields BOTH the exact perspective
// silhouette and the front reciprocal depth, even for rotated, stretched parts.
export function footprint(v, e, b, o) {
  const {c,F,U,S} = e
  const a = cross(U,S), d = cross(S,F), g = cross(F,U)
  const det = dot(a,F)
  if (!Number.isFinite(det) || det === 0) return null
  function local(p,k) {
    return [dot(a,p)*k, dot(d,p)*k, dot(g,p)*k]
  }
  const delta = [c[0]-v.C[0], c[1]-v.C[1], c[2]-v.C[2]]
  const w = local(delta,1/det)
  const u = local(v.r,1/(det*v.focal)), h = local(v.u,-1/(det*v.focal))
  const z = b[o+3], ww = dot(w,w), k = ww-1
  if (k <= 0 || z <= Math.hypot(dot(v.f,F),dot(v.f,U),dot(v.f,S))) return null
  const wu = dot(w,u), wh = dot(w,h)
  const A = k*dot(u,u)-wu*wu, B = k*dot(u,h)-wu*wh, D = k*dot(h,h)-wh*wh
  const determinant = A*D-B*B
  if (!(determinant > 0 && A > 0 && D > 0)) return null
  const dx = (D*wu-B*wh)/(determinant*z), dy = (A*wh-B*wu)/(determinant*z)
  const peak = ww/(z*z)+(dx*wu+dy*wh)/z
  const cx = b[o]+dx, cy = b[o+1]+dy
  const xx = peak*D/determinant, xy = -peak*B/determinant, yy = peak*A/determinant
  if (!(xx>0 && yy>0) || !Number.isFinite(xx+yy+cx+cy)) return null
  const rx = Math.sqrt(xx), ry = Math.sqrt(yy)
  if (cx+rx<0 || cx-rx>v.width || cy+ry<0 || cy-ry>v.height) return null
  // Cholesky factor for the existing unit-disc paint calls.
  b[o]=cx; b[o+1]=cy; b[o+4]=rx; b[o+5]=xy/rx; b[o+6]=Math.sqrt(peak/D)
  return [cx,cy,Math.sqrt(peak/A),ry,-B/A,(ww/z+dx*wu+dy*wh)/k,wu/k,wh/k,Math.sqrt(peak)/k,1/v.near]
}

let module
export function createDepth(screen, wasm) {
  const width = Math.ceil(screen.width), height = Math.ceil(screen.height)
  if (width>16384 || height>16384 || width*height>16777216) throw new RangeError('Depth viewport too large')
  let runs, raster, clear
  if (wasm) {
    if (!module) module = new WebAssembly.Module(depthBytes)
    const ex = new WebAssembly.Instance(module).exports
    const at = ex.init(width,height)
    if (!at) throw new RangeError('Cannot allocate depth buffer')
    runs = new Int32Array(ex.memory.buffer,at,(width+1)*height)
    raster = ex.raster
    clear = ex.clear
  } else {
    const z = new Float64Array(width*height)
    runs = new Int32Array((width+1)*height)
    raster = (...p) => scan(z,runs,width,height,...p)
    clear = () => z.fill(0)
  }
  function clip(ctx,n) {
    ctx.beginPath()
    for (let j=0; j<n; ) {
      const start = runs[j++], len = runs[j++]
      const y = Math.floor(start/width)
      let rows = 1
      while (j<n && runs[j]===start+rows*width && runs[j+1]===len) { j+=2; rows++ }
      ctx.rect(start-y*width,y,len,rows)
    }
    ctx.clip()
  }
  return { clear, raster, clip }
}
