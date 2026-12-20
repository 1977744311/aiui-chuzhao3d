import { cross, dot } from './camera.js'
import { scan, contour } from './scan.js'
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
export function createDepth(screen, wasm, approximate = false, maxSurfaces = 144) {
  const w = Math.ceil(screen.width), h = Math.ceil(screen.height)
  if (w>16384 || h>16384 || w*h>16777216) throw new RangeError('Depth viewport too large')
  const sx = approximate ? 5 : 1, sy = approximate ? 3 : 1
  const width = Math.ceil(w/sx), height = Math.ceil(h/sy)
  const count = width*height
  const length = approximate ? count*5 : (width+1)*height
  let runs, raster, clear, index = 0
  if (wasm) {
    if (!module) module = new WebAssembly.Module(depthBytes)
    const ex = new WebAssembly.Instance(module).exports
    const at = ex.init(width,height,approximate ? maxSurfaces : 0,maxSurfaces)
    if (!at) throw new RangeError('Cannot allocate depth buffer')
    runs = new Int32Array(ex.memory.buffer,at,ex.spanCapacity())
    raster = approximate ? (...p) => ex.mask(index++,sx,sy,...p) : ex.raster
    clear = () => { index=0; ex.clear() }
  } else {
    const z = new Float64Array(count+(approximate?0:2*height))
    runs = new Int32Array(length)
    if (approximate) {
      const owners = new Int32Array(count), cells = new Int32Array((width+2)*(height+2)+Math.ceil(width/2)*height)
      let record = new Float64Array(maxSurfaces*9)
      raster = (...p) => {
        if (index*9 === record.length) {
          const next = new Float64Array(record.length*2)
          next.set(record)
          record = next
        }
        return contour(z,owners,cells,record,runs,index++,width,height,sx,sy,...p)
      }
    } else raster = (...p) => scan(z,runs,width,height,...p)
    clear = () => { index=0; z.fill(0) }
  }
  function clipOutline(ctx,n) {
    const stride = width*sx*4+1
    ctx.beginPath()
    // Reverse the outer rectangle. The blocked contours wind clockwise
    // so the default nonzero fill rule leaves holes even on a limited Canvas.
    ctx.moveTo(0,0)
    ctx.lineTo(0,height*sy)
    ctx.lineTo(width*sx,height*sy)
    ctx.lineTo(width*sx,0)
    ctx.closePath()
    for (let j=0; j<n;) {
      const start = j
      while (j<n && runs[j]>=0) {
        const code = runs[j], y = Math.floor(code/stride), x = code-y*stride
        if (j === start) ctx.moveTo(x*.25,y*.25)
        else ctx.lineTo(x*.25,y*.25)
        j++
      }
      ctx.closePath()
      j++ // loop terminator
    }
    ctx.clip()
  }
  function clipSpans(ctx,n) {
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
  return { clear, raster, clip: approximate ? clipOutline : clipSpans }
}
