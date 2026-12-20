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
  const compact = !approximate && width<=511 && height<=512
  const splitXY = width*sx<=16383 && height*sy<=8191
  let block, offset=0
  if (wasm) {
    if (!module) module = new WebAssembly.Module(depthBytes)
    const ex = new WebAssembly.Instance(module).exports
    const at = ex.init(width,height,approximate ? maxSurfaces : 0,maxSurfaces)
    if (!at) throw new RangeError('Cannot allocate depth buffer')
    const cap=ex.spanCapacity(), inputBase=ex.inputBase(), outputBase=ex.outputBase()
    const buffer=ex.memory.buffer
    const single=new Int32Array(buffer,at,cap)
    runs=single
    const inputs=new Float64Array(buffer,inputBase,144*12)
    const results=new Int32Array(buffer,outputBase,4096)
    // On Ink an exposed Wasm memory can be synchronized on every call.
    // Submit a whole run of parts in order and consume only its returned
    // prefix. Overflow leaves the final clip in the single-part buffer.
    // Only opacity class and stroke padding affect a mask. A surface can
    // repaint a later part, so remember the values that actually contributed
    // to the depth buffer. Positive means opaque, negative blended, zero hidden.
    const history=new Float64Array(maxSurfaces)
    function signature(m) {
      const pad=1.5+.64*m.lineWidth
      return m.opacity===1 ? pad : m.opacity===0 ? 0 : -pad
    }
    function changed(j,m) { return signature(m)!==history[j] }
    let start=0
    function batch(first,order,n,parts,f,near,keep=0){
      const b=f.data
      const count=Math.min(144,n-first)
      start=first
      for(let j=0,o=0;j<count;j++,o+=12){
        const slot=first+j, i=order?order[slot]:b[f.order+slot]
        const action=i<0 ? 0 : slot<keep ? history[slot] : signature(parts[i].material)
        history[slot]=action
        if(!action){inputs[o+10]=-1;continue}
        const a=f.projected+16*i,q=f.paint+7*i
        inputs[o]=b[a];inputs[o+1]=b[a+1]
        inputs[o+2]=b[q];inputs[o+3]=b[q+1];inputs[o+4]=b[q+2]
        inputs[o+5]=b[q+3];inputs[o+6]=b[q+4];inputs[o+7]=b[q+5];inputs[o+8]=b[q+6]
        inputs[o+9]=near;inputs[o+10]=Math.abs(action);inputs[o+11]=action>0?1:0
      }
      const done=ex.submit(first,count)
      if(done<=0 || done>count)throw new RangeError('Invalid mask block')
      return first+done
    }
    function select(j){
      const p=12*(j-start)
      const n=inputs[p]
      if(n>0){
        offset=inputs[p+1]
        if(offset<0){runs=single;offset=0}
        else runs=results
      }
      return n
    }
    block={batch,select,changed}
    const mask=ex.mask
    raster = approximate ? (cx,cy,rx,ry,shear,z,gx,gy,d,near,pad,opaque) =>
      mask(index++,sx,sy,cx,cy,rx,ry,shear,z,gx,gy,d,near,pad,opaque) : ex.raster
    clear = () => { offset=0;runs=single;index=0;ex.clear() }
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
    n+=offset
    const stride = width*sx*4+1
    ctx.beginPath()
    // Reverse the outer rectangle. The blocked contours wind clockwise
    // so the default nonzero fill rule leaves holes even on a limited Canvas.
    ctx.moveTo(0,0)
    ctx.lineTo(0,height*sy)
    ctx.lineTo(width*sx,height*sy)
    ctx.lineTo(width*sx,0)
    ctx.closePath()
    if(splitXY){
      for(let j=offset;j<n;){
        let a=runs[j++]
        ctx.moveTo((a&65535)*.25,(a>>>16)*.25)
        while((a=runs[j++])>=0)ctx.lineTo((a&65535)*.25,(a>>>16)*.25)
        ctx.closePath()
      }
      ctx.clip()
      return
    }
    for (let j=offset; j<n;) {
      const start = j
      while (j<n && runs[j]>=0) {
        const code = runs[j], y = code/stride|0, x = code-y*stride
        if (j === start) ctx.moveTo(x*.25,y*.25)
        else ctx.lineTo(x*.25,y*.25)
        j++
      }
      ctx.closePath()
      j++ // loop terminator
    }
    ctx.clip()
  }
  function clipPacked(ctx,n) {
    n+=offset
    ctx.beginPath()
    for(let j=offset;j<n;j++){
      const c=runs[j], h=c>>>27
      ctx.rect(c&511,(c>>>9)&511,(c>>>18)&511,h<31?h+1:runs[++j])
    }
    ctx.clip()
  }
  function clipSpans(ctx,n,b,at,m) {
    n+=offset
    let left=0,right=width
    if(compact && b) {
      // Same conservative outer bounds as compact() in wasm/depth.ts.
      const radius=b[at+4]*1.42+1.5+.64*m.lineWidth+6
      left=Math.max(0,Math.floor(b[at]-radius))
      right=Math.min(width,Math.ceil(b[at]+radius))
    }
    ctx.beginPath()
    for (let j=offset; j<n; ) {
      const start = runs[j++], len = runs[j++]
      const y = Math.floor(start/width)
      let rows = 1
      while (j<n && runs[j]===start+rows*width && runs[j+1]===len) { j+=2; rows++ }
      const x=start-y*width, l=x===0?left:x, r=x+len===width?right:x+len
      ctx.rect(l,y,r-l,rows)
    }
    ctx.clip()
  }
  return { clear, raster, block, clip: approximate ? clipOutline : wasm && compact ? clipPacked : clipSpans }
}
