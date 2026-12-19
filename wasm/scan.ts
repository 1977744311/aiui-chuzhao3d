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
  for (let y=first; y<end; y++) {
    const dy = y+.5-cy
    const rem = 1 - dy*dy*qy
    const mid = cx+shear*dy
    const row = width*y
    let start: i32 = -1
    const h = base + gradY*dy
    for (let x=left; x<right; x++) {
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
    if (start>=0) {
      runs[n++]=row+start
      runs[n++]=width-start
    }
  }
  if (visible===0) return 0
  return masked===0 ? -1 : n
}
