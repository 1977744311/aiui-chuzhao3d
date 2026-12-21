import { bytes, extendedBytes } from './wasm-bytes.js'
import { RAD, vector, projectTo } from './camera.js'
import { world, ellipse } from './geometry.js'

// One module per JS realm, one memory per scene. Keep host compilation lazy.
let compiled, wideCompiled
export function createKernel(backend,wide=false) {
  if (backend === 'js') return null
  if (backend !== 'auto' && backend !== 'wasm') throw new RangeError('Expected auto, wasm or js')
  try {
    if (wide) {
      if (!wideCompiled) wideCompiled = new WebAssembly.Module(extendedBytes())
      return new Kernel(new WebAssembly.Instance(wideCompiled).exports)
    }
    if (!compiled) compiled = new WebAssembly.Module(bytes)
    return new Kernel(new WebAssembly.Instance(compiled).exports)
  } catch (error) {
    if (backend === 'wasm') throw error
    return null
  }
}

function angles(memory, pos, az, el) {
  const a = (az-90) * RAD, b = el * RAD
  memory[pos] = Math.cos(b)*Math.cos(a)
  memory[pos+1] = Math.sin(b)
  memory[pos+2] = Math.cos(b)*Math.sin(a)
}

class Kernel {
  constructor(ex) {
    this.ex = ex
    this.stamp={m:[0,0,0,0,0,0],alpha:1,s:1}
    this.data = new Float64Array(ex.memory.buffer)
    this.out = ex.outBase()
    this.chunk = ex.MAX.value
    this.commands = ex.COMMANDS.value
    this.groups = ex.GROUPS.value
    this.capacity = ex.CAPACITY.value
    this.groupLimit = (this.commands-this.groups)/18
    this.projected = ex.PROJECTED.value
    this.order = ex.ORDER.value
    this.bands = ex.BANDS.value
    this.paint = ex.PAINT.value
  }
  camera(v) {
    const b = this.data
    b.set(v.C,0); b.set(v.f,3); b.set(v.r,6); b.set(v.u,9)
    b[12] = v.focal; b[13] = v.cx; b[14] = v.cy; b[15] = v.near/2
    b.set(v.light,29)
  }
  compile(v, models, flat, depth) {
    this.camera(v)
    let slot = this.groups, dest = this.commands
    const b = this.data
    for(let j=0;j<models.length;j++){
      const model=models[j]
      if (!model.count) continue
      b.set(model.group,slot)
      b.set(model.commands,dest)
      const end = dest + model.count * 16
      for (let p=dest; p<end; p+=16) {
        b[p+12] = slot
        if (depth) {
          if (b[p+15] === -1) for (let j=3; j<12; j++) b[p+j] *= model.group[17]
          b[p+15] = 2 // Keep all transformed axes for ray tests.
        }
      }
      slot += 18
      dest = end
    }
    const count = (dest-this.commands)/16
    this.size = this.ex.compileFrame(count, flat ? 1 : 0, 0, v.width, v.height)
    if (this.size < 0) throw new Error('Frame exceeds Wasm memory')
    if (depth || !flat) this.ex.prepare(this.size, depth ? 1 : 0, flat ? 0 : 1, v.width, v.height)
    this.packed = !depth && flat && this.ex.packPaint(this.size) > 0
    return this
  }
  // The first 2,080 doubles are scratch. Slots in the sorted frame never overlap.
  shape(index) {
    const i = this.commands+index*16, b = this.data
    return { c:b.subarray(i,i+3), F:b.subarray(i+3,i+6), U:b.subarray(i+6,i+9), S:b.subarray(i+9,i+12) }
  }
  surface(index) {
    const start = this.commands+index*16
    this.data.copyWithin(16,start,start+12)
  }
  decal(az,el) {
    const b = this.data, o = this.out
    angles(b,32,az,el)
    this.ex.decal()
    const facing = b[o]
    if (facing <= .02 || b[o+3] > b[12]/(2*b[15])) return null
    const patch=this.stamp,m=patch.m
    m[0]=b[o+4];m[1]=b[o+5];m[2]=b[o+6];m[3]=b[o+7];m[4]=b[o+1];m[5]=b[o+2]
    patch.alpha=Math.min(1,(facing-.02)/.22)
    patch.s=b[o+3]
    return patch
  }
  // Cache local unit directions, never projected points. A continuously
  // changing latitude cannot grow the cache or retain user-owned geometry.
  ring(elevation, steps) {
    const key = steps + '|' + (Object.is(elevation,-0) ? '-0' : elevation)
    const rings = this.rings || (this.rings = new Map())
    const old = rings.get(key)
    if (old) return old
    const directions = new Float64Array((steps+1)*3)
    for (let k=0; k<=steps; k++) angles(directions,3*k,k*360/steps-180,elevation)
    if (rings.size === 8) rings.delete(rings.keys().next().value)
    rings.set(key,directions)
    return directions
  }
  samples(points,lift,visit,packed = false) {
    const b = this.data
    b[28] = lift
    // A cached ring always fits the kernel's input area in one call.
    const size = packed ? points.length/3 : points.length
    for (let start=0; start<size; start+=this.chunk) {
      const n = Math.min(this.chunk,size-start)
      if (packed) b.set(points,32)
      else for (let j=0; j<n; j++) {
        const p = points[start+j]
        angles(b,32+3*j,p[0],p[1])
      }
      this.ex.sample(n)
      for (let j=0; j<n; j++) {
        const o = this.out+5*j
        visit(b[o],b[o+1],b[o+3],b[o+4])
      }
    }
  }
  project(v, points) {
    this.camera(v)
    const b = this.data, out = []
    for (let start=0; start<points.length; start+=this.chunk) {
      const n = Math.min(this.chunk,points.length-start)
      for (let j=0; j<n; j++) b.set(vector(points[start+j],'point'),32+3*j)
      this.ex.projPts(n)
      for (let j=0; j<n; j++) {
        const o = this.out+5*j
        out.push(b[o+3] < v.near ? null : {x:b[o], y:b[o+1], s:b[o+2], zc:b[o+3]})
      }
    }
    return out
  }
}

export function projectJS(v,points) {
  return points.map(p => {
    const out = projectTo(v,...vector(p,'point'),{})
    return out.zc < v.near ? null : out
  })
}

export function compileJS(v, models, count, depth) {
  const data = new Float64Array(count*17)
  const shapes = [], depths = [], order = []
  let index = 0
  for (const model of models) {
    for (const part of model.items) {
      const i = index++, at = i*16
      const shape = world(model, part)
      const P = ellipse(v,shape,data,at)
      if (!P) continue
      if (depth || part.surface) shapes[i] = shape
      else {
        const pad = part.material.lineWidth*.64+2
        const radius = Math.max(data[at+4],data[at+6])+Math.abs(data[at+5])+pad
        if (P.x < -radius || P.x > v.width+radius || P.y < -radius || P.y > v.height+radius) continue
      }
      order.push(i)
      depths[i] = P.zc + part.bias
    }
  }
  order.sort((a,b) => depths[b]-depths[a] || a-b)
  data.set(order,count*16)
  return { data, order: count*16, projected: 0, shapes, size: order.length, packed: false }
}
