// Orbit camera from 《出招吧！》. X right, Y up, +Z into the screen at yaw 0.
export const RAD = Math.PI / 180
export function number(x, label, min = -Infinity) {
  if (!Number.isFinite(x) || x <= min) throw new RangeError('Invalid ' + label)
  return x
}
export function vector(p, label, positive = false) {
  if (!p || p.length !== 3) throw new TypeError(label + ' requires three numbers')
  for (let i = 0; i < 3; i++) number(p[i], label, positive ? 0 : -Infinity)
  return p
}
export const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
export const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
export const unit = a => {
  const len = number(Math.hypot(...a), 'direction length', 0)
  return [a[0]/len, a[1]/len, a[2]/len]
}
const mix = (a, b, t) => a + (b-a)*t
function camera({ target = [0,0,0], yaw = 0, pitch = 0, roll = 0, distance = 560, zoom = 1 } = {}) {
  return { target: vector(target, 'target'), yaw: number(yaw,'yaw'), pitch: number(pitch,'pitch'),
    roll: number(roll,'roll'), distance: number(distance,'distance',0), zoom: number(zoom,'zoom',0) }
}

// Interpolate distance in log space and yaw over the shortest arc.
export function lerpCamera(from, to, t) {
  const a = camera(from), b = camera(to)
  t = Math.max(0, Math.min(1, number(t, 'camera interpolation')))
  let dy = b.yaw - a.yaw
  dy -= 360 * Math.round(dy / 360)
  return {
    target: [0,1,2].map(i => mix(a.target[i], b.target[i], t)),
    yaw: a.yaw + dy*t, pitch: mix(a.pitch,b.pitch,t), roll: mix(a.roll,b.roll,t),
    distance: a.distance * Math.pow(b.distance/a.distance,t), zoom: mix(a.zoom,b.zoom,t)
  }
}
export function viewport({ width = 480, height = 352, cx = width/2, cy = height/2,
  near = 24, light = [-0.5,0.78,-0.45] } = {}) {
  return { width: number(width,'width',0), height: number(height,'height',0),
    cx: number(cx,'cx'), cy: number(cy,'cy'), near: number(near,'near',0),
    light: unit(vector(light,'light')) }
}
export function makeView(cam, screen) {
  const { target, distance: d, yaw, pitch, roll, zoom } = camera(cam)
  const y = yaw * RAD, p = pitch * RAD
  const f = [Math.sin(y)*Math.cos(p), -Math.sin(p), Math.cos(y)*Math.cos(p)]
  const C = [target[0]-f[0]*d, target[1]-f[1]*d, target[2]-f[2]*d]
  // The analytic right axis is defined even when looking straight down.
  let r = [Math.cos(y), 0, -Math.sin(y)], u = cross(f, r)
  if (roll) {
    const c = Math.cos(roll * RAD), s = Math.sin(roll * RAD)
    const right = r.map((x,i) => x*c + u[i]*s)
    u = u.map((x,i) => x*c - r[i]*s)
    r = right
  }
  return { ...screen, C, f, r, u, focal: number(d * zoom, 'focal length', 0) }
}
export function projectTo(v, x, y, z, out) {
  const a = x-v.C[0], b = y-v.C[1], c = z-v.C[2]
  const zc = a*v.f[0]+b*v.f[1]+c*v.f[2]
  const s = v.focal / Math.max(v.near/2, zc)
  out.x = v.cx + (a*v.r[0]+b*v.r[1]+c*v.r[2])*s
  out.y = v.cy - (a*v.u[0]+b*v.u[1]+c*v.u[2])*s
  out.s = s
  out.zc = zc
  return out
}
