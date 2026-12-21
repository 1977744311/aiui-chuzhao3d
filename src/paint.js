import { number } from './camera.js'

const TAU = 2*Math.PI
const prepared = new WeakSet()
function hex(s) {
  if (typeof s !== 'string' || !/^#[a-f0-9]{6}$/i.test(s)) throw new TypeError('Expected #rrggbb')
  return s
}
function mix(a,b,k) {
  let color = '#'
  for (let j=1; j<7; j+=2) {
    const x = parseInt(a.slice(j,j+2),16), y = parseInt(b.slice(j,j+2),16)
    color += Math.round(x + (y-x)*k).toString(16).padStart(2,'0')
  }
  return color
}

export function material(spec) {
  if (prepared.has(spec)) return spec
  const opts = typeof spec === 'string' ? { color: spec } : spec
  const c = hex(opts.color ?? '#53bfe6')
  const tones = opts.tones ?? [mix(c,'#ffffff',.67), c, mix(c,'#090c26',.64),mix(c,'#ffffff',.27)]
  if (!Array.isArray(tones) || tones.length !== 4) throw new TypeError('Expected four material tones')
  const tone = Object.freeze(tones.map(hex))
  const lineWidth = number(opts.lineWidth ?? 1.6,'lineWidth')
  const opacity = number(opts.opacity ?? 1,'opacity')
  if (lineWidth < 0 || opacity < 0 || opacity > 1) throw new RangeError('Invalid stroke or opacity')
  const small = Array.from({length:8}, (_,i) => i < 5
    ? mix(tone[2],tone[1],.25+.16*i) : mix(tone[1],tone[0],(i-4)*.18))
  const m = Object.freeze({ tone, small: Object.freeze(small), lineWidth, opacity,
    edge: hex(opts.edge ?? mix(c,'#ffffff',.44)),
    shine: opts.shine === false ? null : hex(opts.shine ?? '#ffffff') })
  prepared.add(m)
  return m
}

// Only cache unit gradients, scoped to a particular context and material.
// Both keys can be collected when a view is discarded or a palette changes.
const ramps = new WeakMap()
function ramp(ctx, tone) {
  let colors = ramps.get(ctx)
  if (!colors) ramps.set(ctx, colors = new WeakMap())
  let g = colors.get(tone)
  if (g) return g
  g = ctx.createRadialGradient(-.38,-.61,.02,-.16,-.22,1.31)
  g.addColorStop(0,tone[0]); g.addColorStop(.36,tone[1])
  g.addColorStop(.72,tone[2]); g.addColorStop(.86,tone[2]); g.addColorStop(1,tone[3])
  colors.set(tone,g)
  return g
}
export function identity(ctx) {
  ctx.setTransform(1,0,0,1,0,0)
  ctx.globalAlpha = 1
}

// These two paths are invariant under the projected unit transform. Some
// hosts expose only a subset of Path2D, so keep the direct Canvas path too.
let highlight,disc
function shineShape(ctx) {
  ctx.moveTo(-.84,-.39)
  ctx.quadraticCurveTo(-.67,-.83,-.18,-.91)
  ctx.quadraticCurveTo(-.62,-.72,-.72,-.41)
  ctx.quadraticCurveTo(-.82,-.24,-.84,-.39)
  ctx.moveTo(.29,.91)
  ctx.quadraticCurveTo(.74,.71,.92,.25)
  ctx.quadraticCurveTo(.83,.77,.29,.91)
}
if (typeof Path2D==='function') {
  try {
    const shape=new Path2D()
    if (typeof shape.quadraticCurveTo==='function') {
      shineShape(shape)
      highlight=shape
    } else {
      highlight=new Path2D('M-.84 -.39Q-.67 -.83 -.18 -.91Q-.62 -.72 -.72 -.41Q-.82 -.24 -.84 -.39M.29 .91Q.74 .71 .92 .25Q.83 .77 .29 .91')
    }
    if(typeof shape.arc==='function'){
      const circle=new Path2D()
      circle.arc(0,0,1,0,TAU)
      disc=circle
    }
  } catch { /* record paths directly */ }
}
function lacquer(ctx,m,b,o,preparedGloss) {
  if (preparedGloss) ctx.setTransform(b[o+4],b[o+5],b[o+6],b[o+7],b[o],b[o+1])
  else {
    const a = b[o+4], h = b[o+5], d = b[o+6]
    const vx = b[o+7]*1.05-.26, vy = b[o+8]*1.05-.82
    const inv = 1/(Math.sqrt(vx*vx+vy*vy) || 1)
    const c = (-.6*vx-.8*vy)*inv, s = (.8*vx-.6*vy)*inv
    ctx.setTransform(a*c,h*c+d*s,-a*s,d*c-h*s,b[o],b[o+1])
  }
  ctx.fillStyle = ramp(ctx,m.tone)
  if (disc) ctx.fill(disc)
  else {
    ctx.beginPath()
    ctx.arc(0,0,1,0,TAU)
    ctx.fill()
  }
  if (m.shine) {
    ctx.globalAlpha = m.opacity*(.46+.47*b[o+9])
    ctx.fillStyle = m.shine
    if(highlight)ctx.fill(highlight)
    else {
      ctx.beginPath()
      shineShape(ctx)
      ctx.fill()
    }
    ctx.globalAlpha = m.opacity
  }
  if (typeof ctx.resetTransform==='function') ctx.resetTransform()
  else ctx.setTransform(1,0,0,1,0,0)
}

function contour(ctx,x,y,a,b,rotation) {
  ctx.beginPath()
  // A circle has no unique major axis. Near the equal-radius limit an
  // arbitrarily small roundoff can rotate Canvas's antialiasing pattern.
  ctx.ellipse(x,y,a,b,Math.abs(a-b)<=1e-12*a ? 0 : rotation,0,TAU)
}
function stroke(ctx,m,width) {
  if (!width) return
  ctx.strokeStyle = m.edge
  ctx.lineWidth = width
  ctx.stroke()
}
export function flatPaint(ctx,m,x,y,major,minor,rotation,lit,width) {
  ctx.globalAlpha = m.opacity
  ctx.fillStyle = m.small[lit*7.99|0]
  contour(ctx,x,y,major,minor,rotation)
  ctx.fill()
  stroke(ctx,m,width)
  if (m.opacity !== 1) ctx.globalAlpha = 1
}
// Recompute the principal axes after the JS depth pass replaces the local
// projection with the perspective silhouette. Match wasm/prepare.ts.
export function prepareAxes(b,o) {
  const a = b[o+4], h = b[o+5], d = b[o+6]
  const xx = a*a, yy = h*h+d*d, xy = 2*a*h
  b[o+10] = Math.sqrt((xx+yy+Math.sqrt((xx-yy)*(xx-yy)+xy*xy))/2)
  b[o+11] = a*d/b[o+10]
  b[o+12] = Math.atan2(Math.abs(xy)<1e-12*(xx+yy) ? 0 : xy,xx-yy)/2
  b[o+15] = Math.min(1.6,Math.max(.7,b[o+2]*.9))
}
export function paint(ctx,m,b,o,flat,preparedGloss) {
  const x = b[o], y = b[o+1]
  const major = b[o+10], minor = b[o+11], rot = b[o+12]
  const width = m.lineWidth*.8*b[o+15]
  if (flat) return flatPaint(ctx,m,x,y,major,minor,rot,b[o+9],width)
  if (m.opacity!==1) ctx.globalAlpha = m.opacity
  lacquer(ctx,m,b,o,preparedGloss)
  if (width) {
    contour(ctx,x,y,major,minor,rot)
    stroke(ctx,m,width)
  }
  if (m.opacity !== 1) ctx.globalAlpha = 1
}

// Common opaque, lit branch. Unit-space Path2D data and ramps are immutable.
export function kit(ctx) {
  if(!disc||!highlight)return null
  let colors=ramps.get(ctx)
  if(!colors)ramps.set(ctx,colors=new WeakMap())
  return colors
}

// Each 32 px cell holds a unit sphere scaled to a 12 px radius. Columns
// index outline widths and rows index quantized specular intensity. Camera,
// part transforms, visible masks and surface markings stay dynamic.
const R = 12, U = 32, C = U/2
const K = 12, MIN = Math.round(K*.46), ROWS = Math.round(K*.93)-MIN+1
const COLS = 10
const basis = COLS === 1 ? 0 : Math.pow(.36/.045,1/(COLS-2))
const lineWidths = Array.from({length:COLS},(_,i) => i === 0 ? 0 : .045*Math.pow(basis,i-1))
const edgeLUT = Uint8Array.from({length:256},(_,i) => {
  const size = (i+.5)/256
  if (size < .042 || size > .38) return 0
  let best = 0
  for (let j=0; j<lineWidths.length; j++) if (Math.abs(size-lineWidths[j]) < Math.abs(size-lineWidths[best])) best = j
  return best
})

// 7 full sheets with outlines + 16 one-column lighting strips. At most
// 528,384 snapshot pixels, plus one staging canvas of each size. Keep the
// most expensive sheets longer and pace replacements to limit native churn.
const FULL = 7, SHEETS = FULL+16
let active = null
export function makeSwatches() {
  if (typeof createImageBitmap !== 'function' || typeof Canvas !== 'function') return null
  if (active) { active.users++; return active }
  const keys = new WeakMap(), table = new Map()
  const brushes = []
  let pending = false, frame = 0, live = true, wide = 0, retry = 0, fullRetry = 0
  let eligible = 0, hits = 0, built = 0, evicted = 0
  function begin() { frame++ }
  function stats() {
    return { entries:table.size, pending, eligible, hits, built, evicted }
  }
  function close(x) { try { x?.close?.() } catch {} }
  function drop(slot) {
    table.delete(slot.key)
    if (!slot.slim) wide--
    slot.stale = true
    close(slot.image)
    slot.image = null
  }
  function dispose() {
    if (!live || --active.users > 0) return
    live = false; active = null
    for (const slot of table.values()) drop(slot)
    brushes.length = 0
  }
  function reclaim() {
    if (frame < retry) return false
    let cold
    for (const item of table.values()) {
      if (!item.slim && frame < fullRetry) continue
      if (frame-item.seen < (item.slim ? 24 : 240)) continue
      if (!cold || item.seen < cold.seen) cold = item
    }
    if (!cold) {
      retry = frame+1
      return false
    }
    drop(cold)
    evicted++
    retry = frame+8
    if (!cold.slim) fullRetry = frame+80
    return true
  }
  // Tone, edge and highlight fully determine the sheet. Stroke width is
  // selected at draw time. A weak alias keeps repeated lookups inexpensive.
  function obtain(m) {
    eligible++
    let slot = keys.get(m)
    if (!slot || slot.stale) {
      // Remember the signature even for a miss. A palette too large for
      // the pool should not allocate new strings on every frame.
      const key = slot ? slot.key : (m.tone.join('') + m.edge + (m.shine || '')).toLowerCase()
      if (!slot) keys.set(m,{key,stale:true})
      slot = table.get(key)
      if (!slot) {
        if (pending || !live || (table.size >= SHEETS && !reclaim())) return null
        slot = { key, image:null, stale:false, seen:frame, slim:wide>=FULL }
        if (!slot.slim) wide++
        table.set(key,slot)
        prepare(m,slot)
      }
      keys.set(m,slot)
    }
    slot.seen = frame
    if (slot.image) hits++
    return slot
  }
  function prepare(m,slot) {
    const columns = slot.slim ? 1 : COLS, w = U*columns, h = U*(m.shine ? ROWS : 1)
    try {
      const canvas = brushes[columns] || (brushes[columns] = new Canvas(w,U*ROWS))
      const c = canvas.getContext('2d')
      c.resetTransform()
      c.globalAlpha = 1
      c.clearRect(0,0,w,U*ROWS)
      const tone = ramp(c,m.tone)
      c.strokeStyle = m.edge
      for (let j=0; j<h; j+=U) {
        for (let i=0; i<columns; i++) {
          c.setTransform(R,0,0,R,i*U+C,j+C)
          c.fillStyle = tone
          c.fill(disc)
          if (m.shine) {
            c.globalAlpha = (j/U+MIN)/K
            c.fillStyle = m.shine
            c.fill(highlight)
            c.globalAlpha = 1
          }
          if (i) { c.lineWidth = lineWidths[i]; c.stroke(disc) }
        }
      }
      c.flush()
      pending = true
      createImageBitmap(canvas).then(b => {
        if (live && !slot.stale && b) { slot.image = b; built++ }
        else close(b)
        pending = false
      },() => { pending = false })
    } catch { pending = false /* retain the vector fallback for this material */ }
  }
  return active = {users:1,begin,obtain,stats,dispose}
}

export function lit(ctx,colors,m,b,o,swatches) {
  const x = b[o], y = b[o+1]
  const u = b[o+10], v = b[o+11]
  const slot = swatches && u < 24 && v >= 3 && swatches.obtain(m)
  const image = slot && slot.image
  if (image) {
    // Elongated projections need the original vector stroke to keep its width.
    const level = !slot.slim && v >= .83*u ? edgeLUT[(m.lineWidth*.8*b[o+15]*512/(u+v))|0] || 0 : 0
    const k = m.shine ? Math.round((.46+.47*b[o+9])*K)-MIN : 0
    const a = b[o+4], c = b[o+5], z = b[o+6], d = b[o+7]
    ctx.setTransform(a/R,c/R,z/R,d/R,x-C/R*(a+z),y-C/R*(c+d))
    ctx.fillStyle = '#000'
    ctx.drawImage(image,level*U,k*U,U,U,0,0,U,U)
    if (level) { ctx.resetTransform(); return }
  } else {
    ctx.setTransform(b[o+4],b[o+5],b[o+6],b[o+7],x,y)
    ctx.fillStyle = colors.get(m.tone) || ramp(ctx,m.tone)
    ctx.fill(disc)
    if (m.shine) {
      ctx.globalAlpha = .46+.47*b[o+9]
      ctx.fillStyle = m.shine
      ctx.fill(highlight)
      ctx.globalAlpha = 1
    }
  }
  ctx.resetTransform()
  const w = m.lineWidth
  if (w) {
    const a = b[o+10], d = b[o+11]
    ctx.beginPath()
    ctx.ellipse(x,y,a,d,Math.abs(a-d)<=1e-12*a ? 0 : b[o+12],0,TAU)
    ctx.strokeStyle = m.edge
    ctx.lineWidth = w*.8*b[o+15]
    ctx.stroke()
  }
}
