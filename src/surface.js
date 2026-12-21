import { number } from './camera.js'
import { decal, sample } from './geometry.js'

function angle(az, el) {
  number(az,'azimuth')
  if (Math.abs(number(el,'elevation')) >= 90) throw new RangeError('Elevation must be between -90 and 90 degrees')
}

// Azimuth zero faces the default camera (-Z). Positive azimuth turns right.
// Back-facing spans are broken, never connected through the back of the model.
export function detail(ctx, v, frame, i, paint) {
  const wasm = !frame.shapes
  if (wasm) frame.surface(i)
  let shape = wasm ? null : frame.shapes[i]
  let live = true
  function check() {
    if (!live) throw new Error('Surface tools are only valid inside their callback')
  }
  function stamp(az,el,draw) {
    check()
    angle(az,el)
    if (typeof draw !== 'function') throw new TypeError('Expected a decal painter')
    const patch = wasm ? frame.decal(az,el) : decal(v,shape,az,el)
    if (!patch) return false
    ctx.save()
    try {
      const m=patch.m
      ctx.setTransform(m[0],m[1],m[2],m[3],m[4],m[5])
      ctx.globalAlpha = patch.alpha
      ctx.beginPath()
      draw(ctx,patch.s)
    } finally { ctx.restore() }
    return true
  }
  function stroke(points,style) { return path(points,style,false) }
  function path(points, { color = '#ffffff', width = 1.5, lift = 1.01 } = {}, packed) {
    check()
    number(width,'width',0); number(lift,'lift',0)
    if (!packed) for (const p of points) angle(p[0],p[1])
    let started = false, drawn = false
    ctx.beginPath()
    function visit(x,y,z,facing) {
      if (facing < .05 || z < v.near) { started = false; return }
      if (!started) { ctx.moveTo(x,y); started = true }
      else { ctx.lineTo(x,y); drawn = true }
    }
    if (wasm) frame.samples(points,lift,visit,packed)
    else {
      for (const [az,el] of points) {
        const q = sample(v,shape,az,el,lift)
        visit(q.x,q.y,q.zc,q.facing)
      }
    }
    if (drawn) {
      const s = frame.data[frame.projected+16*i+2]
      ctx.strokeStyle = color
      ctx.lineCap = ctx.lineJoin = 'round'
      ctx.lineWidth = width*Math.min(1.7,Math.max(.6,s*.9))
      ctx.stroke()
    }
    return drawn
  }
  function band(el, style = {}) {
    check()
    const n = style.steps ?? 36
    if (!Number.isInteger(n) || n < 6 || n > 1024) throw new RangeError('Band steps must be 6..1024')
    // The closing direction counts as a point as well.
    if (wasm && n < frame.chunk) {
      angle(0,el)
      return path(frame.ring(el,n),style,true)
    }
    const points = Array.from({ length:n+1 },(_,k) => [k*360/n-180, el])
    return stroke(points,style)
  }
  ctx.save()
  try { paint({ decal: stamp, stroke, band }) }
  finally {
    live = false
    ctx.restore()
    // Even an accidentally saved callback must not retain its canvas or Wasm frame.
    ctx = frame = shape = v = null
  }
}
