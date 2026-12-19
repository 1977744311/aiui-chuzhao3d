// JavaScript path. Keep the transform, projection and light calculations in
// the same order as wasm/surface.ts. Scratch objects never leave a call.
import { RAD as D2R, projectTo as projTo } from './camera.js'

function localToWorld(b, p, g, point, scale) {
  const xs = b[p]*scale*g[0], ys = b[p+1]*scale*g[1], z = b[p+2]*scale*g[0]
  const x1 = xs*g[2] + ys*g[3], y1 = ys*g[2] - xs*g[3] - (point ? g[6] : 0)
  const x = x1*g[4] + y1*g[5] + (point ? g[7] : 0)
  const y = y1*g[4] - x1*g[5] + (point ? g[6] : 0) + (point ? g[8] : 0)
  return [(point ? g[14] : 0) + (g[10]*x+g[12]*z)*g[9],
    (point ? g[15] : 0) + y*g[9], (point ? g[16] : 0) + (g[11]*x+g[13]*z)*g[9]]
}
export function world(model, part) {
  const b = model.commands, p = part.at, g = model.group
  const k = part.kind === -1 ? g[17] : 1
  return { c: localToWorld(b,p,g,true,1), F: localToWorld(b,p+3,g,false,k),
    U: localToWorld(b,p+6,g,false,k), S: localToWorld(b,p+9,g,false,k) }
}

const PJ = {}
function axLen(e) {
  if (e.lf === undefined) {
    const F = e.F, U = e.U, S = e.S;
    e.lf = Math.hypot(F[0], F[1], F[2]); e.lu = Math.hypot(U[0], U[1], U[2]); e.ls = Math.hypot(S[0], S[1], S[2]);
  }
  return e;
}
export function ellipse(v, e, out, at) {
  const P = projTo(v,...e.c,{}), s = P.s, r = v.r, u = v.u, {U,F,S,c} = e
  if (P.zc < v.near) return null
  // projVec(w) = [dot(w, r)·s, −dot(w, u)·s]
  const pu0 = (U[0] * r[0] + U[1] * r[1] + U[2] * r[2]) * s, pu1 = -(U[0] * u[0] + U[1] * u[1] + U[2] * u[2]) * s;
  const pf0 = (F[0] * r[0] + F[1] * r[1] + F[2] * r[2]) * s, pf1 = -(F[0] * u[0] + F[1] * u[1] + F[2] * u[2]) * s;
  const ps0 = (S[0] * r[0] + S[1] * r[1] + S[2] * r[2]) * s, ps1 = -(S[0] * u[0] + S[1] * u[1] + S[2] * u[2]) * s;
  const q11 = pu0 * pu0 + pf0 * pf0 + ps0 * ps0, q12 = pu0 * pu1 + pf0 * pf1 + ps0 * ps1, q22 = pu1 * pu1 + pf1 * pf1 + ps1 * ps1;
  const l11 = Math.sqrt(Math.max(1e-6, q11)), l21 = q12 / l11, l22 = Math.sqrt(Math.max(1e-6, q22 - l21 * l21));
  const L = [l11,l21,l22], C = v.C, LIGHT = v.light
  let hx, hy, lit
  axLen(e)
  // toCam = unit(C − c)，H = unit(LIGHT + toCam)
  let tx = C[0] - c[0], ty = C[1] - c[1], tz = C[2] - c[2];
  const lt = Math.hypot(tx, ty, tz) || 1; tx = tx / lt; ty = ty / lt; tz = tz / lt;
  let hx3 = LIGHT[0] + tx, hy3 = LIGHT[1] + ty, hz3 = LIGHT[2] + tz;
  const lh = Math.hypot(hx3, hy3, hz3) || 1; hx3 = hx3 / lh; hy3 = hy3 / lh; hz3 = hz3 / lh;
  const k0 = (hx3 * F[0] + hy3 * F[1] + hz3 * F[2]) / e.lf, k1 = (hx3 * U[0] + hy3 * U[1] + hz3 * U[2]) / e.lu, k2 = (hx3 * S[0] + hy3 * S[1] + hz3 * S[2]) / e.ls;
  const hs = projTo(v, c[0] + ((F[0] * k0 + U[0] * k1) + S[0] * k2), c[1] + ((F[1] * k0 + U[1] * k1) + S[1] * k2), c[2] + ((F[2] * k0 + U[2] * k1) + S[2] * k2), PJ);
  hx = (hs.x - P.x) / L[0]; hy = (hs.y - P.y - L[1] * hx) / L[2];
  const hl = Math.hypot(hx, hy); if (hl > 0.62) { hx *= 0.62 / hl; hy *= 0.62 / hl; }
  lit = Math.max(0, (LIGHT[0] * tx + LIGHT[1] * ty + LIGHT[2] * tz) * 0.5 + 0.5);
  const xx = l11*l11, yy = l21*l21 + l22*l22, xy = 2*l11*l21
  const major = Math.sqrt((xx+yy+Math.sqrt((xx-yy)*(xx-yy)+xy*xy))/2)
  out.set([P.x,P.y,s,P.zc,l11,l21,l22,hx,hy,lit,major,l11*l22/major,Math.atan2(xy,xx-yy)/2,
    P.x+l11*(hx*1.05), P.y+l21*(hx*1.05)+l22*(hy*1.05), Math.min(1.6,Math.max(.7,s*.9))], at)
  return P
}

const SP = new Float64Array(7);
function surfAt(v, e, az, el, lift) {
  axLen(e);
  const A = az * D2R, B = el * D2R, cf = Math.cos(B) * Math.cos(A), cu = Math.sin(B), cs = Math.cos(B) * Math.sin(A);
  const c = e.c, F = e.F, U = e.U, S = e.S;
  const px = c[0] + ((F[0] * cf + U[0] * cu) + S[0] * cs) * lift;
  const py = c[1] + ((F[1] * cf + U[1] * cu) + S[1] * cs) * lift;
  const pz = c[2] + ((F[2] * cf + U[2] * cu) + S[2] * cs) * lift;
  const kf = cf / (e.lf * e.lf), ku = cu / (e.lu * e.lu), ks = cs / (e.ls * e.ls);
  let nx = (F[0] * kf + U[0] * ku) + S[0] * ks, ny = (F[1] * kf + U[1] * ku) + S[1] * ks, nz = (F[2] * kf + U[2] * ku) + S[2] * ks;
  const ln = Math.hypot(nx, ny, nz) || 1;
  nx = nx / ln; ny = ny / ln; nz = nz / ln;
  const C = v.C, tx = C[0] - px, ty = C[1] - py, tz = C[2] - pz, lt = Math.hypot(tx, ty, tz) || 1;
  SP[0] = px; SP[1] = py; SP[2] = pz; SP[3] = nx; SP[4] = ny; SP[5] = nz;
  SP[6] = nx * (tx / lt) + ny * (ty / lt) + nz * (tz / lt);
}
export function sample(v,e,az,el,lift) {
  surfAt(v,e,az-90,el,lift)
  return { ...projTo(v,SP[0],SP[1],SP[2],PJ), facing: SP[6] }
}

export function decal(v,e,az,el) {
  surfAt(v, e, az-90, el, 1.0);
  const fc = SP[6];
  if (fc <= 0.02) return null;
  const nx = SP[3], ny = SP[4], nz = SP[5], U = e.U, lU = e.lu || 1;
  // Uh = unit(U)；t2 = unit(Uh − n·dot(n, Uh))；t1 = cross(n, t2)
  const hx = U[0] / lU, hy = U[1] / lU, hz = U[2] / lU, dn = nx * hx + ny * hy + nz * hz;
  let ax = hx - nx * dn, ay = hy - ny * dn, az2 = hz - nz * dn;
  const la = Math.hypot(ax, ay, az2) || 1; ax = ax / la; ay = ay / la; az2 = az2 / la;
  const t1x = ny * az2 - nz * ay, t1y = nz * ax - nx * az2, t1z = nx * ay - ny * ax;
  const bx = ax * -1, by = ay * -1, bz = az2 * -1;
  const P = projTo(v, SP[0], SP[1], SP[2], PJ), s = P.s, r = v.r, u = v.u, m = [];
  m[0] = (t1x * r[0] + t1y * r[1] + t1z * r[2]) * s; m[1] = -(t1x * u[0] + t1y * u[1] + t1z * u[2]) * s;
  m[2] = (bx * r[0] + by * r[1] + bz * r[2]) * s; m[3] = -(bx * u[0] + by * u[1] + bz * u[2]) * s;
  m[4] = P.x; m[5] = P.y;
  return P.zc < v.near ? null : { m, alpha: Math.min(1,(fc-.02)/.22), s }
}
