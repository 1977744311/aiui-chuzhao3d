import { RAD, number, vector, unit } from './camera.js'
import { material } from './paint.js'

// Each model keeps contiguous local coordinates. The 16 slots are the native
// command layout in wasm/surface.ts. No context or world-space data lives here.
const origin=[0,0,0], zero=[0,0], one=[1,1]
function transform(pose, out) {
  const { position = origin, yaw = 0, lean = 0, spin = 0, pivot = 0,
    scale = 1, stretch = one, shift = zero, breath = 1 } = pose
  const y = number(yaw,'yaw')*RAD, l = number(lean,'lean')*RAD, s = number(spin,'spin')*RAD
  vector(position,'position')
  // Validate first so an invalid partial update cannot corrupt the old pose.
  const ax=number(stretch[0],'stretch',0),ay=number(stretch[1],'stretch',0)
  const px=number(shift[0],'shift'),py=number(shift[1],'shift')
  number(pivot,'pivot')
  number(scale,'scale',0)
  number(breath,'breath',0)
  out[0]=ax;out[1]=ay
  out[2]=Math.cos(l);out[3]=Math.sin(l)
  out[4]=Math.cos(s);out[5]=Math.sin(s)
  out[6]=pivot;out[7]=px;out[8]=py;out[9]=scale
  out[10]=Math.cos(y);out[11]=Math.sin(y);out[12]=-out[11];out[13]=out[10]
  out[14]=position[0];out[15]=position[1];out[16]=position[2];out[17]=breath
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
    vector(radii, 'radii', true)
    const x=radii[0],y=radii[1],z=radii[2]
    const a = number(tilt,'tilt') * RAD, b = number(splay,'splay') * RAD
    const c = Math.cos(a), s = Math.sin(a), h = Math.cos(b), t = Math.sin(b)
    // Spin in XY, then open the axes around X. Keep the three axes orthogonal.
    const dst=this.model.buffer, i=this.at
    dst[i+3]=x*c;dst[i+4]=-x*s*h;dst[i+5]=-x*s*t
    dst[i+6]=y*s;dst[i+7]=y*c*h;dst[i+8]=y*c*t
    dst[i+9]=0;dst[i+10]=-z*t;dst[i+11]=z*h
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
    const x=(to[0]-from[0])/2, y=(to[1]-from[1])/2, z=(to[2]-from[2])/2
    const len=number(Math.hypot(x,y,z),'direction length',0)
    const ux=x/len,uy=y/len,uz=z/len
    const nearPole=Math.abs(uz)>=.95
    const ax=nearPole?0:uy,ay=nearPole?uz:-ux,az=nearPole?-uy:0
    const size=Math.hypot(ax,ay,az)
    const a=ax/size,b=ay/size,c=az/size
    const mx=number((from[0]+to[0])/2,'center')
    const my=number((from[1]+to[1])/2,'center')
    const mz=number((from[2]+to[2])/2,'center')
    const dst=this.model.buffer,i=this.at
    dst[i]=mx;dst[i+1]=my;dst[i+2]=mz
    dst[i+3]=a*radius;dst[i+4]=b*radius;dst[i+5]=c*radius
    dst[i+6]=x;dst[i+7]=y;dst[i+8]=z
    dst[i+9]=(b*uz-c*uy)*radius
    dst[i+10]=(c*ux-a*uz)*radius
    dst[i+11]=(a*uy-b*ux)*radius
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
    this.group = new Float64Array(18)
    this.pose = {}
    this.setPose(pose)
  }
  setPose(change) {
    const next = { ...this.pose, ...change }
    transform(next,this.group)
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
