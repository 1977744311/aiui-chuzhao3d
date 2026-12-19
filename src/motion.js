import { number } from './camera.js'

// —— 缓动 ——
function bez(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = t => ((ax * t + bx) * t + cx) * t;
  const sy = t => ((ay * t + by) * t + cy) * t;
  const dx = t => (3 * ax * t + 2 * bx) * t + cx;
  return x => {
    if (x <= 0) return 0; if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) { const e = sx(t) - x, d = dx(t); if (Math.abs(e) < 1e-5 || !d) break; t -= e / d; }
    t = Math.min(1, Math.max(0, t));
    return sy(t);
  };
}
const EASE_BEZ = {
  lin: [0, 0, 1, 1], io: [0.45, 0, 0.55, 1], out: [0.15, 0.7, 0.3, 1], in: [0.6, 0, 0.9, 0.4],
  snap: [0.05, 0.9, 0.2, 1], back: [0.3, 1.6, 0.5, 1], soft: [0.3, 0.1, 0.3, 1], whip: [0.7, 0, 0.1, 1],
};
const EASE_FN = Object.create(null);
for (const k in EASE_BEZ) EASE_FN[k] = bez(...EASE_BEZ[k]);
export function ease(name, x) {
  if (name === 'step') return x < 1 ? 0 : 1;
  const f = EASE_FN[name] || EASE_FN.io;
  return f(x);
}

// A single pose channel. The same semi-implicit integration as the game's
// puppet, at most 1/120 s per step and 100 ms catch-up after a stall.
export function createSpring(initial = 0, { stiffness = 240, damping = 22 } = {}) {
  let p = number(initial,'initial'), v = 0
  number(stiffness,'stiffness',0); number(damping,'damping',0)
  const maxStep = Math.min(1/120,1/Math.sqrt(stiffness),1/damping)
  if (maxStep < 1e-4) throw new RangeError('Spring step too small')
  return {
    get value() { return p },
    get velocity() { return v },
    kick(impulse) { v += number(impulse,'impulse') },
    reset(value = initial) { p = number(value,'value'); v = 0 },
    step(target, seconds) {
      number(target,'target')
      const dt = Math.max(0, Math.min(.1,number(seconds,'seconds')))
      const n = Math.max(1, Math.ceil(dt/maxStep)), h = dt/n
      for (let i=0; i<n; i++) {
        v += (stiffness*(target-p)-damping*v)*h
        p += v*h
      }
      return p
    }
  }
}

// Keys are [seconds, value, easing to this key]. A loop wraps at the last key.
export function sampleTrack(keys, seconds, loop = false) {
  if (!Array.isArray(keys) || !keys.length) throw new TypeError('Missing track keys')
  number(seconds,'seconds')
  let last = -Infinity
  for (const key of keys) {
    last = number(key[0],'ascending key time',last)
    number(key[1],'key value')
  }
  const start = keys[0][0], duration = last-start
  if (loop && duration > 0) seconds = start + (((seconds-start)%duration)+duration)%duration
  if (seconds <= start) return keys[0][1]
  for (let j=1; j<keys.length; j++) {
    const a = keys[j-1], b = keys[j]
    if (seconds <= b[0]) return a[1]+(b[1]-a[1])*ease(b[2] || 'io',(seconds-a[0])/(b[0]-a[0]))
  }
  return keys[keys.length-1][1]
}
