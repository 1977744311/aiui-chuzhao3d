import { RAD, number, vector, unit, cross } from './camera.js'
import { material } from './paint.js'

// Each model keeps contiguous local coordinates. The 16 slots are the native
// command layout in wasm/surface.ts. No context or world-space data lives here.
function transform(pose) {
  const { position = [0,0,0], yaw = 0, lean = 0, spin = 0, pivot = 0,
    scale = 1, stretch = [1,1], shift = [0,0], breath = 1 } = pose
  const y = number(yaw,'yaw')*RAD, l = number(lean,'lean')*RAD, s = number(spin,'spin')*RAD
  vector(position,'position')
  return Float64Array.of(
    number(stretch[0],'stretch',0), number(stretch[1],'stretch',0),
    Math.cos(l),Math.sin(l),Math.cos(s),Math.sin(s), number(pivot,'pivot'),
    number(shift[0],'shift'),number(shift[1],'shift'),number(scale,'scale',0),
    Math.cos(y),Math.sin(y),-Math.sin(y),Math.cos(y),...position,number(breath,'breath',0))
}

class Part {
  constructor(model, options) {
    this.model = model
    this.at = model.items.length * 16
    this.material = material(options.material ?? options.color ?? '#53bfe6')
    if (options.surface != null && typeof options.surface !== 'function') throw new TypeError('surface must be a function')
    this.surface = options.surface
    if (this.surface && options.breathe) throw new Error('Use shape() for animated parts with surface details')
    this.bias = number(options.bias ?? 0, 'bias')
    this.kind = this.surface ? 2 : options.breathe ? -1 : -2
  }
  move(center) {
    this.model.buffer.set(vector(center,'center'), this.at)
    return this
  }
  shape(radii, tilt = 0, splay = 0) {
    const [x,y,z] = vector(radii, 'radii', true)
    const a = number(tilt,'tilt') * RAD, b = number(splay,'splay') * RAD
    const c = Math.cos(a), s = Math.sin(a), h = Math.cos(b), t = Math.sin(b)
    // Spin in XY, then open the axes around X. Keep the three axes orthogonal.
    this.model.buffer.set([x*c,-x*s*h,-x*s*t, y*s,y*c*h,y*c*t, 0,-z*t,z*h], this.at+3)
    return this
  }
  axes(axes) {
    if (!Array.isArray(axes)||axes.length!==3) throw new TypeError('Expected three half axes')
    const basis=axes.map(axis=>unit(vector(axis,'half axis')))
    for (let i=0;i<3;i++) {
      const a=basis[i], b=basis[(i+1)%3]
      if (Math.abs(a[0]*b[0]+a[1]*b[1]+a[2]*b[2])>1e-5) throw new RangeError('Half axes must be perpendicular')
    }
    this.model.buffer.set([...axes[0],...axes[1],...axes[2]],this.at+3)
    return this
  }
  endpoints(from, to, radius) {
    vector(from,'from')
    vector(to,'to')
    number(radius, 'radius', 0)
    const u = [0,1,2].map(i => (to[i]-from[i])/2), up = unit(u)
    const a = unit(cross(up, Math.abs(up[2]) < .95 ? [0,0,1] : [1,0,0]))
    const b = cross(a,up)
    this.move([0,1,2].map(i => (from[i]+to[i])/2))
    this.model.buffer.set([...a.map(q => q*radius), ...u, ...b.map(q => q*radius)],this.at+3)
    return this
  }
  paint(value) {
    this.material = material(value)
    this.model.buffer[this.at+14] = this.material.lineWidth
    return this
  }
}

export class Model {
  constructor(pose = {}) {
    this.items = []
    this.buffer = new Float64Array(16*8)
    this.pose = {}
    this.setPose(pose)
  }
  setPose(change) {
    const next = { ...this.pose, ...change }
    this.group = transform(next)
    this.pose = next
    return this
  }
  get count() { return this.items.length }
  ellipsoid(options = {}) {
    const { center = [0,0,0], radii = [1,1,1], tilt, splay } = options
    if (options.axes!==undefined) {
      if (options.radii!==undefined||tilt!==undefined||splay!==undefined) throw new TypeError('Axes already specify size and orientation')
      return this.add(options,p=>p.move(center).axes(options.axes))
    }
    return this.add(options, p => p.move(center).shape(radii, tilt, splay))
  }
  segment(options) {
    return this.add(options, p => p.endpoints(options.from, options.to, options.radius))
  }
  add(options, place) {
    const p = new Part(this, options)
    if (p.at === this.buffer.length) {
      const next = new Float64Array(this.buffer.length * 2)
      next.set(this.buffer)
      this.buffer = next
    }
    place(p)
    this.buffer.set([0, p.bias, p.material.lineWidth, p.kind], p.at+12)
    this.items.push(p)
    this.commands = this.buffer.subarray(0, p.at+16)
    return p
  }
}
export const createModel = pose => new Model(pose)
