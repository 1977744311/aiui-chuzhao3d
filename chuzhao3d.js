// AIUI Chuzhao3D · MIT · Copyright (c) 2026 Steven
// https://github.com/1977744311/aiui-chuzhao3d · See LICENSE and THIRD_PARTY_NOTICES.txt
// Generated from src/index.js and wasm/*.ts by npm run build.

// src/camera.js
var RAD = Math.PI / 180;
function number(x, label, min = -Infinity) {
  if (!Number.isFinite(x) || x <= min) throw new RangeError("Invalid " + label);
  return x;
}
function vector(p, label, positive = false) {
  if (!p || p.length !== 3) throw new TypeError(label + " requires three numbers");
  for (let i = 0; i < 3; i++) number(p[i], label, positive ? 0 : -Infinity);
  return p;
}
var dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
var cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
var unit = (a) => {
  const len = number(Math.hypot(...a), "direction length", 0);
  return [a[0] / len, a[1] / len, a[2] / len];
};
var mix = (a, b, t) => a + (b - a) * t;
function camera({ target = [0, 0, 0], yaw = 0, pitch = 0, roll = 0, distance = 560, zoom = 1 } = {}) {
  return {
    target: vector(target, "target"),
    yaw: number(yaw, "yaw"),
    pitch: number(pitch, "pitch"),
    roll: number(roll, "roll"),
    distance: number(distance, "distance", 0),
    zoom: number(zoom, "zoom", 0)
  };
}
function lerpCamera(from, to, t) {
  const a = camera(from), b = camera(to);
  t = Math.max(0, Math.min(1, number(t, "camera interpolation")));
  let dy = b.yaw - a.yaw;
  dy -= 360 * Math.round(dy / 360);
  return {
    target: [0, 1, 2].map((i) => mix(a.target[i], b.target[i], t)),
    yaw: a.yaw + dy * t,
    pitch: mix(a.pitch, b.pitch, t),
    roll: mix(a.roll, b.roll, t),
    distance: a.distance * Math.pow(b.distance / a.distance, t),
    zoom: mix(a.zoom, b.zoom, t)
  };
}
function viewport({
  width = 480,
  height = 352,
  cx = width / 2,
  cy = height / 2,
  near = 24,
  light = [-0.5, 0.78, -0.45]
} = {}) {
  return {
    width: number(width, "width", 0),
    height: number(height, "height", 0),
    cx: number(cx, "cx"),
    cy: number(cy, "cy"),
    near: number(near, "near", 0),
    light: unit(vector(light, "light"))
  };
}
function makeView(cam, screen) {
  const { target, distance: d, yaw, pitch, roll, zoom } = camera(cam);
  const y = yaw * RAD, p = pitch * RAD;
  const f = [Math.sin(y) * Math.cos(p), -Math.sin(p), Math.cos(y) * Math.cos(p)];
  const C = [target[0] - f[0] * d, target[1] - f[1] * d, target[2] - f[2] * d];
  let r = [Math.cos(y), 0, -Math.sin(y)], u = cross(f, r);
  if (roll) {
    const c = Math.cos(roll * RAD), s = Math.sin(roll * RAD);
    const right = r.map((x, i) => x * c + u[i] * s);
    u = u.map((x, i) => x * c - r[i] * s);
    r = right;
  }
  return { ...screen, C, f, r, u, focal: number(d * zoom, "focal length", 0) };
}
function projectTo(v, x, y, z, out) {
  const a = x - v.C[0], b = y - v.C[1], c = z - v.C[2];
  const zc = a * v.f[0] + b * v.f[1] + c * v.f[2];
  const s = v.focal / Math.max(v.near / 2, zc);
  out.x = v.cx + (a * v.r[0] + b * v.r[1] + c * v.r[2]) * s;
  out.y = v.cy - (a * v.u[0] + b * v.u[1] + c * v.u[2]) * s;
  out.s = s;
  out.zc = zc;
  return out;
}

// src/scan.js
function scan(z, runs, width, height, cx, cy, rx, ry, shear, base, gradX, gradY, bulge, nearInv, pad, opaque) {
  const half = Math.sqrt(rx * rx + shear * shear * ry * ry);
  const left = Math.max(0, Math.floor(cx - half - pad));
  const right = Math.min(width, Math.ceil(cx + half + pad));
  const first = Math.max(0, Math.floor(cy - ry - pad));
  const end = Math.min(height, Math.ceil(cy + ry + pad));
  let n = 0, visible = 0, masked = 0;
  const qx = 1 / (rx * rx), qy = 1 / (ry * ry);
  const drift = Math.abs(gradX) * (half + pad + 1) + Math.abs(gradY) * (ry + pad + 1);
  const canSkip = base > drift && base + drift < nearInv;
  for (let y = first; y < end; y++) {
    const dy = y + 0.5 - cy;
    const rem = 1 - dy * dy * qy;
    const mid = cx + shear * dy;
    const row = width * y;
    let start = -1;
    const h = base + gradY * dy;
    const slot = width * height + 2 * y;
    const oldHi = z[slot + 1];
    const oldLo = oldHi > 0 ? z[slot] : width;
    let a = right, b = left;
    if (rem >= 0) {
      const halfRow = rx * Math.sqrt(rem);
      a = Math.max(left, Math.floor(mid - halfRow));
      b = Math.min(right, Math.ceil(mid + halfRow));
      if (opaque !== 0 && b > a) {
        if (a < oldLo) z[slot] = a;
        if (b > oldHi) z[slot + 1] = b;
      }
    }
    let lo = left, hi = right;
    if (canSkip) {
      lo = Math.max(left, Math.min(a, oldLo));
      hi = Math.min(right, Math.max(b, oldHi));
      if (lo >= hi) {
        lo = right;
        hi = right;
      }
      if (lo > left) start = 0;
    }
    for (let x = lo; x < hi; x++) {
      const dx = x + 0.5 - mid;
      const disc2 = rem - dx * dx * qx;
      const k = disc2 > 0 ? Math.sqrt(disc2) : 0;
      const inv = h + gradX * (x + 0.5 - cx) + bulge * k;
      const idx = row + x;
      if (inv <= nearInv && inv >= z[idx]) {
        if (disc2 >= 0) {
          if (opaque !== 0) z[idx] = inv;
          visible++;
        }
        if (start < 0) start = x === left ? 0 : x;
      } else {
        masked++;
        if (start >= 0) {
          runs[n++] = row + start;
          runs[n++] = x - start;
          start = -1;
        }
      }
    }
    if (hi < right && start < 0) start = hi;
    if (start >= 0) {
      runs[n++] = row + start;
      runs[n++] = width - start;
    }
  }
  if (visible === 0) return 0;
  return masked === 0 ? -1 : n;
}
function edge(rec, prev, px, py, dx, dy, cx, cy, ub, vb, kb, base, gb, hb, bb) {
  if (prev < 0) return 0.5;
  const a = prev * 9;
  const ax = px - rec[a], ay = py - rec[a + 1], bx = px - cx, by = py - cy;
  const ga = rec[a + 6], ha = rec[a + 7];
  const d0 = rec[a + 5] + ax * ga + ay * ha - (base + bx * gb + by * hb);
  const dd = dx * (ga - gb) + dy * (ha - hb);
  const ua = rec[a + 2], va = rec[a + 3], ka = rec[a + 4], ba = rec[a + 8];
  let t = 0.5;
  for (let j = 0; j < 3; j++) {
    const s = j === 0 ? 0.25 : j === 1 ? 0.125 : 0.0625;
    const y = ay + dy * t, x = ax + dx * t - y * ka;
    const qa = 1 - x * x * ua - y * y * va;
    if (qa <= 0) t -= s;
    else {
      const v = by + dy * t, u = bx + dx * t - v * kb;
      const qb = 1 - u * u * ub - v * v * vb;
      if (d0 + dd * t + ba * Math.sqrt(qa) > bb * Math.sqrt(Math.max(0, qb))) t += s;
      else t -= s;
    }
  }
  return t;
}
function contour(z, owners, mask, rec, runs, index, width, height, sx, sy, cx, cy, rx, ry, shear, base, gx, gy, bulge, nearInv, pad, opaque) {
  const qx = 1 / (rx * rx), qy = 1 / (ry * ry), p = index * 9;
  rec[p] = cx;
  rec[p + 1] = cy;
  rec[p + 2] = qx;
  rec[p + 3] = qy;
  rec[p + 4] = shear;
  rec[p + 5] = base;
  rec[p + 6] = gx;
  rec[p + 7] = gy;
  rec[p + 8] = bulge;
  const half = Math.sqrt(rx * rx + shear * shear * ry * ry);
  const left = Math.max(0, Math.floor((cx - half - pad) / sx));
  const right = Math.min(width, Math.ceil((cx + half + pad) / sx));
  const first = Math.max(0, Math.floor((cy - ry - pad) / sy));
  const end = Math.min(height, Math.ceil((cy + ry + pad) / sy));
  if (left >= right || first >= end) return 0;
  const stride = width + 2;
  const seeds = (height + 2) * stride;
  let seedsEnd = seeds;
  let blocked = 0, visible = 0, total = 0;
  for (let row = first; row < end; row++) {
    const dy = (row + 0.5) * sy - cy, rem = 1 - dy * dy * qy;
    const mid = cx + shear * dy, h = base + gy * dy;
    const off = (row + 1) * stride + 1;
    mask[off + left - 1] = 0;
    mask[off + right] = 0;
    for (let col = left; col < right; col++) {
      const x = (col + 0.5) * sx;
      const u = x - mid, disc2 = rem - u * u * qx;
      const inv = h + gx * (x - cx) + (disc2 > 0 ? bulge * Math.sqrt(disc2) : 0);
      const i = row * width + col;
      if (disc2 >= 0) total++;
      if (inv <= nearInv && inv >= z[i]) {
        if (disc2 >= 0) {
          if (opaque !== 0) {
            z[i] = inv;
            owners[i] = index;
          }
          visible++;
        }
        mask[off + col] = 0;
      } else {
        mask[off + col] = inv > nearInv || z[i] === 0 ? 16 : owners[i] + 2 << 4;
        if (!mask[off + col - 1]) mask[seedsEnd++] = off + col;
        blocked++;
      }
    }
  }
  if (!total) {
    const x = Math.floor(cx / sx), y = Math.floor(cy / sy);
    if (x < 0 || y < 0 || x >= width || y >= height || base + bulge > nearInv || base + bulge < z[y * width + x]) return 0;
    return -1;
  }
  if (!visible) return 0;
  if (!blocked) return -1;
  for (let x = left; x <= right + 1; x++) {
    mask[first * stride + x] = 0;
    mask[(end + 1) * stride + x] = 0;
  }
  let n = 0;
  const pitch = width * sx * 4 + 1;
  for (let posIndex = seeds; posIndex < seedsEnd; posIndex++) {
    const start = mask[posIndex];
    if (mask[start] & 4) continue;
    const row = Math.floor(start / stride) - 1;
    const col = start - (row + 1) * stride - 1;
    let pos = start, x = col, y = row, dir = 2;
    do {
      const dx = dir === 0 ? 1 : dir === 2 ? -1 : 0, dy = dir === 1 ? 1 : dir === 3 ? -1 : 0;
      const tx = -dy, ty = dx, step = tx + ty * stride;
      const ax = (x + 0.5) * sx, ay = (y + 0.5) * sy;
      const inner = x + dx >= left && x + dx < right && y + dy >= first && y + dy < end;
      const t = inner ? edge(rec, (mask[pos] >> 4) - 2, ax, ay, dx * sx, dy * sy, cx, cy, qx, qy, shear, base, gx, gy, bulge) : 0.5;
      const xx = Math.round(4 * (ax + t * dx * sx)), yy = Math.round(4 * (ay + t * dy * sy));
      if (n >= runs.length - 1) return -2;
      runs[n++] = yy * pitch + xx;
      mask[pos] = mask[pos] | 1 << dir;
      if (!mask[pos + step]) dir = dir + 1 & 3;
      else {
        x += tx;
        y += ty;
        pos += step;
        if (mask[pos + dx + dy * stride]) {
          x += dx;
          y += dy;
          pos += dx + dy * stride;
          dir = dir + 3 & 3;
        }
      }
    } while (pos !== start || dir !== 2);
    runs[n++] = -1;
  }
  return n;
}

// src/wasm-bytes.js
function unpack(s, length) {
  const out = new Uint8Array(length);
  let word = 0, bits = 0, at = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const v = c >= 97 ? c - 71 : c >= 65 ? c - 65 : c >= 48 ? c + 4 : c === 43 ? 62 : 63;
    word = word << 6 | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[at++] = word >>> bits;
    }
  }
  return out;
}
var bytes = unpack("AGFzbQEAAAABQAtgAABgAn9/AGABfwBgAnx8AXxgAXwBfGADf3x/AGABfwF/YAABf2AFf39/fHwBf2AFf39/fHwAYAR/f3x8AX8DDw4AAwQBBQICAQYHAAgJCgUDAQABBjEIfwBBgAILfwBBoBALfwBBsBELfwBBkAELfwBBsCMLfwBBwDYLfwBBsDULfwBB0DcLB6sBEgNNQVgDAAdvdXRCYXNlAAkGc2FtcGxlAAUHcHJvalB0cwAGA2VsbAAABXBhcnRzAAcGR1JPVVBTAwEIQ09NTUFORFMDAghDQVBBQ0lUWQMDCVBST0pFQ1RFRAMEBU9SREVSAwUMY29tcGlsZUZyYW1lAAsFZGVjYWwACgVCQU5EUwMGBVBBSU5UAwcJcGFja1BhaW50AAgHcHJlcGFyZQAMBm1lbW9yeQIACtpLDrkJARt8QZgBKwMAIQlBoAErAwAhA0GoASsDACEEQbABKwMAIQpBuAErAwAhBUHAASsDACELQcgBKwMAIQxB0AErAwAhDUHYASsDACEOQcgAKwMAIQBB0AArAwAhBkHYACsDACEHQeAAKwMAQYABKwMAIg9BACsDAKEiCEEYKwMAokGIASsDACIBQQgrAwChIhBBICsDAKKgQZABKwMAIgJBECsDAKEiEUEoKwMAoqAiEkH4ACsDAKWjIRNBgDJB6AArAwAgCEEwKwMAIhSiIBBBOCsDACIVoqAgEUHAACsDACIWoqAgE6KgOQMAQYgyQfAAKwMAIAhByAArAwCiIBBB0AArAwCioCARQdgAKwMAoqAgE6KhOQMAQZAyIBM5AwBBmDIgEjkDAEGAMisDACEQQYgyKwMAIRFBoDIgCiAUoiAFIBWioCALIBaioEGQMisDACIIoiISIBKiIAkgFKIgAyAVoqAgBCAWoqAgCKIiEyAToqAgDCAUoiANIBWioCAOIBaioCAIoiIUIBSioESN7bWg98awPqWfIhU5AwBBqDIgEiAKIACiIAUgBqKgIAsgB6KgmiAIoiISoiATIAkgAKIgAyAGoqAgBCAHoqCaIAiiIhOioCAUIAwgAKIgDSAGoqAgDiAHoqCaIAiiIgCioCAVoyIUOQMAQbAyIBIgEqIgEyAToqAgACAAoqAgFCAUoqFEje21oPfGsD6lnyISOQMAQQArAwAgD6EiBiAGokEIKwMAIAGhIgcgB6KgQRArAwAgAqEiCCAIoqCfIgBEAAAAAAAAAABhBEBEAAAAAAAA8D8hAAtB6AErAwAiEyAGIACjIhagIhcgF6JB8AErAwAiBiAHIACjIhigIgcgB6KgQfgBKwMAIhkgCCAAoyIaoCIIIAiioJ8iAEQAAAAAAAAAAGEEQEQAAAAAAADwPyEAC0HgACsDACAPIAkgFyAAoyIPIAmiIAcgAKMiByADoqAgCCAAoyIAIASioCAJIAmiIAMgA6KgIAQgBKKgn6MiCKIgCiAPIAqiIAcgBaKgIAAgC6KgIAogCqIgBSAFoqAgCyALoqCfoyIJoqAgDCAPIAyiIAcgDaKgIAAgDqKgIAwgDKIgDSANoqAgDiAOoqCfoyIAoqCgQQArAwChIgdBGCsDAKIgASADIAiiIAUgCaKgIA0gAKKgoEEIKwMAoSIBQSArAwCioCACIAQgCKIgCyAJoqAgDiAAoqCgQRArAwChIgBBKCsDAKKgIgJB+AArAwCloyEDQdAyQegAKwMAIAdBMCsDAKIgAUE4KwMAoqAgAEHAACsDAKKgIAOioDkDAEHYMkHwACsDACAHQcgAKwMAoiABQdAAKwMAoqAgAEHYACsDAKKgIAOioTkDAEHgMiADOQMAQegyIAI5AwBB2DIrAwAgEaEgFEHQMisDACAQoSAVoyIBoqEgEqMhAEG4MiABIAGiIAAgAKKgnyICRNejcD0K1+M/ZAR8IABE16NwPQrX4z8gAqMiAqIhACABIAKiBSABCzkDAEHAMiAAOQMAQcgyIBMgFqIgBiAYoqAgGSAaoqBEAAAAAAAA4D+iRAAAAAAAAOA/oEQAAAAAAAAAAKU5AwALsgMCBH8CfiAAIABiIAEgAWJyBEAgASAAoA8LIAC9IgZCIIinIQUgAb0iB0IgiKchBCAHpyIDIARBgIDA/wNrckUEQCAAEAIPCyAEQR52QQJxIAVBH3ZyIQIgBUH/////B3EiBSAGp3JFBEACQAJAAkACQCACDgQAAAECAwsgAA8LRBgtRFT7IQlADwtEGC1EVPshCcAPCwsCQCAEQf////8HcSIEIANyRQ0AIARBgIDA/wdGBEAgBUGAgMD/B0YEfETSITN/fNkCQEQYLURU+yHpPyACQQJxGyIAmiAAIAJBAXEbBUQYLURU+yEJQEQAAAAAAAAAACACQQJxGyIAmiAAIAJBAXEbCw8LIAVBgIDA/wdGIARBgICAIGogBUlyDQAgBUGAgIAgaiAESUEAIAJBAnEbBHxEAAAAAAAAAAAFIAAgAaOZEAILIQACQAJAAkACQAJAIAIOBAABAgMECyAADwsgAJoPC0QYLURU+yEJQCAARAdcFDMmpqG8oKEPCyAARAdcFDMmpqG8oEQYLURU+yEJwKAPCwALRBgtRFT7Ifm/RBgtRFT7Ifk/IAJBAXEbC7AEAgN8An8gACEBIAC9QiCIp0H/////B3EiBEGAgMCgBE8EQCAAIABiBEAgAA8LRBgtRFT7Ifk/IAGmDwsgBEGAgPD+A0kEQCAEQYCAgPIDSQRAIAAPC0F/IQUFIACZIQAgBEGAgMz/A0kEfCAEQYCAmP8DSQR8IAAgAKBEAAAAAAAA8L+gIABEAAAAAAAAAECgowVBASEFIABEAAAAAAAA8L+gIABEAAAAAAAA8D+gowsFIARBgICOgARJBHxBAiEFIABEAAAAAAAA+L+gIABEAAAAAAAA+D+iRAAAAAAAAPA/oKMFQQMhBUQAAAAAAADwvyAAowsLIQALIAAgAKIiAyADoiECIAAgAyACIAIgAiACIAJEEdoi4zqtkD+iROsNdiRLe6k/oKJEUT3QoGYNsT+gokRuIEzFzUW3P6CiRP+DAJIkScI/oKJEDVVVVVVV1T+goiACIAIgAiACIAJEL2xqLES0or+iRJr93lIt3q2/oKJEbZp0r/Kws7+gokRxFiP+xnG8v6CiRMTrmJmZmcm/oKKgoiECIAVBAEgEQCAAIAKhDwsCfAJAAkACQAJAAkAgBQ4EAQIDBAALAAtET7thBWes3T8gAkTiZS8ifyt6vKAgAKGhDAMLRBgtRFT7Iek/IAJEB1wUMyamgbygIAChoQwCC0Sb9oHSC3PvPyACRL3L8HqIB3C8oCAAoaEMAQtEGC1EVPsh+T8gAkQHXBQzJqaRvKAgAKGhCyABpgvNAgEGfCAAQQN0QYAyQdAA/AoAACABRQRADwsgAEEEakEDdCsDACIFIAWiIgYgAEEFakEDdCsDACICIAKiIABBBmpBA3QrAwAiAyADoqAiB6EhBCAAQQpqQQN0IAYgB6AgBCAEoiAFIAWgIAKiIgYgBqKgn6BEAAAAAAAA4D+inyIHOQMAIABBC2pBA3QgBSADoiAHozkDACAAQQxqQQN0IAYgBBABRAAAAAAAAOA/ojkDACAAQQhqQQN0KwMARM3MzMzMzPA/oiEEIABBDWpBA3QgAEEDdCsDACAFIABBB2pBA3QrAwBEzczMzMzM8D+iIgWioDkDACAAQQ5qQQN0IABBAWpBA3QrAwAgAiAFoqAgAyAEoqA5AwAgAEEPakEDdCAAQQJqQQN0KwMARM3MzMzMzOw/okRmZmZmZmbmP6VEmpmZmZmZ+T+kOQMAC6IBAQR/QX8gAGsgACAAQQBIG0GwNWpBA3QgATkDACACIQMDQCADIAVKBEAgAUF/IAMgBWpBAXUiBEHANmpBA3QrAwD8AiIGayAGIAZBAEgbQbA1akEDdCsDAGQEQCAEIQMFIARBAWohBQsMAQsLIAIgBUoEQCAFQcE2akEDdCAFQcA2akEDdCACIAVrQQN0/AoAAAsgBUHANmpBA3QgALc5AwAL6gUCH3wCf0EAKwMAIQxBCCsDACENQRArAwAhDkGAASsDACEPQYgBKwMAIRBBkAErAwAhEUHgASsDACECQZgBKwMAIgMgA6JBoAErAwAiBCAEoqBBqAErAwAiBSAFoqCfIgEgAaIhEkGwASsDACIGIAaiQbgBKwMAIgcgB6KgQcABKwMAIgggCKKgnyIBIAGiIRNByAErAwAiCSAJokHQASsDACIKIAqioEHYASsDACILIAuioJ8iASABoiEUA0AgACAgSgRAIA8gAyAgQQNsIiFBIGpBA3QrAwAiAaIgBiAhQSFqQQN0KwMAIhWioCAJICFBImpBA3QrAwAiFqKgIAKioCEXIBAgBCABoiAHIBWioCAKIBaioCACoqAhGCARIAUgAaIgCCAVoqAgCyAWoqAgAqKgIRkgAyABIBKjIgGiIAYgFSAToyIVoqAgCSAWIBSjIhaioCIaIBogGqIgBCABoiAHIBWioCAKIBaioCIaIBqioCAFIAGiIAggFaKgIAsgFqKgIhUgFaKgnyIBRAAAAAAAAAAAYQRARAAAAAAAAPA/IQELIAGjIRsgGiABoyEaIBUgAaMhHCAMIBehIh0gHaIgDSAYoSIVIBWioCAOIBmhIhYgFqKgnyIBRAAAAAAAAAAAYQRARAAAAAAAAPA/IQELQeAAKwMAIBdBACsDAKEiF0EYKwMAoiAYQQgrAwChIh5BICsDAKKgIBlBECsDAKEiGUEoKwMAoqAiH0H4ACsDAKWjIRggIEEFbEGgBmoiIUEDdEHoACsDACAXQTArAwCiIB5BOCsDAKKgIBlBwAArAwCioCAYoqA5AwAgIUEBakEDdEHwACsDACAXQcgAKwMAoiAeQdAAKwMAoqAgGUHYACsDAKKgIBiioTkDACAhQQJqQQN0IBg5AwAgIUEDakEDdCAfOQMAICFBBGpBA3QgGyAdIAGjoiAaIBUgAaOioCAcIBYgAaOioDkDACAgQQFqISAMAQsLC4ACAgJ/BXwDQCAAIAFKBEBB4AArAwAgAUEDbCICQSBqQQN0KwMAQQArAwChIgRBGCsDAKIgAkEhakEDdCsDAEEIKwMAoSIFQSArAwCioCACQSJqQQN0KwMAQRArAwChIgZBKCsDAKKgIgdB+AArAwCloyEDIAFBBWxBoAZqIgJBA3RB6AArAwAgBEEwKwMAoiAFQTgrAwCioCAGQcAAKwMAoqAgA6KgOQMAIAJBAWpBA3RB8AArAwAgBEHIACsDAKIgBUHQACsDAKKgIAZB2AArAwCioCADoqE5AwAgAkECakEDdCADOQMAIAJBA2pBA3QgBzkDACABQQFqIQEMAQsLC7YHAgl8A38DQCAAIAtKBEAgC0EMbEEyaiEMIAEgC0oEfEGIAysDAAVEAAAAAAAA8D8LIQQgDEECakEDdCsDAEGAAisDACICoiEFIAxBA3QrAwAgAqIiA0GQAisDACIGoiAMQQFqQQN0KwMAQYgCKwMAoiIHQZgCKwMAIgiioCICQaACKwMAIgmiIAcgBqIgAyAIoqFBsAIrAwAiBqEiB0GoAisDACIIoqAhAyAHIAmiIAIgCKKhIAagQcACKwMAoCECQdgCKwMAIANBuAIrAwCgIgOiQegCKwMAIAWioEHIAisDACIGoiEHQYABQfACKwMAQdACKwMAIAOiQeACKwMAIAWioCAGoqA5AwBBiAFB+AIrAwAgAiAGoqA5AwBBkAFBgAMrAwAgB6A5AwBB2AIrAwAgDEEDaiINQQN0KwMAIASiQYACKwMAoiICQZACKwMAIgOiIA1BAWpBA3QrAwAgBKJBiAIrAwCiIgVBmAIrAwAiBqKgIgdBoAIrAwAiCKIgBSADoiACIAaioSICQagCKwMAIgOioCIFokHoAisDACANQQJqQQN0KwMAIASiQYACKwMAoiIGoqBByAIrAwAiCaIhCkGYAUHQAisDACAFokHgAisDACAGoqAgCaI5AwBBoAEgAiAIoiAHIAOioSAJojkDAEGoASAKOQMAQdgCKwMAIAxBBmoiDUEDdCsDACAEokGAAisDAKIiAkGQAisDACIDoiANQQFqQQN0KwMAIASiQYgCKwMAoiIFQZgCKwMAIgaioCIHQaACKwMAIgiiIAUgA6IgAiAGoqEiAkGoAisDACIDoqAiBaJB6AIrAwAgDUECakEDdCsDACAEokGAAisDAKIiBqKgQcgCKwMAIgmiIQpBsAFB0AIrAwAgBaJB4AIrAwAgBqKgIAmiOQMAQbgBIAIgCKIgByADoqEgCaI5AwBBwAEgCjkDAEHYAisDACAMQQlqIgxBA3QrAwAgBKJBgAIrAwCiIgJBkAIrAwAiA6IgDEEBakEDdCsDACAEokGIAisDAKIiBUGYAisDACIGoqAiB0GgAisDACIIoiAFIAOiIAIgBqKhIgNBqAIrAwAiBaKgIgaiQegCKwMAIAxBAmpBA3QrAwAgBKJBgAIrAwCiIgKioEHIAisDACIEoiEJQcgBQdACKwMAIAaiQeACKwMAIAKioCAEojkDAEHQASADIAiiIAcgBaKhIASiOQMAQdgBIAk5AwAQACALQQR0Qa4GakEBEAMgC0EBaiELDAELCwuFBAEFfyAAQQBIIABBkAFKcgRAQQAPC0F/IQNB0DchAQNAIAAgAkoEQCACQcA2akEDdCsDAPwCIgVBBHRBsBFqIQQCQCAFQQBIBH9BAQUgBEEMakEDdCsDAEQAAAAAAAAAAGULBH9BAQUgBEEPakEDdCsDAEQAAAAAAAAAAGYLBEAgAkGwNWpBA3REAAAAAAAAAAA5AwBBfyEDDAELIAFBDGpBgMAASgRAQQAPCyACIAMgA0EASBsiA0GwNWpBA3QgAiADa0EBarc5AwAgAUEDdCAFQQR0QbAjaiIFQQN0KwMAOQMAIAFBAWpBA3QgBUEBakEDdCsDADkDACABQQJqQQN0IAVBCmpBA3QrAwA5AwAgAUEDakEDdCAFQQtqQQN0KwMAOQMAIAFBBGpBA3QgBUEMakEDdCsDADkDACABQQVqQQN0IAVBBGpBA3QrAwA5AwAgAUEGakEDdCAFQQVqQQN0KwMAOQMAIAFBB2pBA3QgBUEGakEDdCsDADkDACABQQhqQQN0IAVBDWpBA3QrAwA5AwAgAUEJakEDdCAFQQ5qQQN0KwMAOQMAIAFBCmpBA3QgBUEJakEDdCsDADkDACABQQtqQQN0IARBDmpBA3QrAwBEmpmZmZmZ6T+iIAVBD2pBA3QrAwCiOQMAIAFBDGohAQsgAkEBaiECDAELCyABQdA3awsFAEGgBgvTBwESfEEAKwMAQQgrAwAhBkEQKwMAIQdBgAErAwBBmAErAwAiCEGAAisDACIJokGwASsDACIKQYgCKwMAIguioEHIASsDACIMQZACKwMAIg2ioKAhDkGIASsDAEGgASsDACIPIAmiQbgBKwMAIgEgC6KgQdABKwMAIgAgDaKgoCEQQZABKwMAQagBKwMAIgIgCaJBwAErAwAiAyALoqBB2AErAwAiBCANoqCgIREgCCAJIAggCKIgDyAPoqAgAiACoqCfIgggCKKjIgiiIAogCyAKIAqiIAEgAaKgIAMgA6KgnyIJIAmioyILoqAgDCANIAwgDKIgACAAoqAgBCAEoqCfIgwgDKKjIgyioCINIA0gDaIgDyAIoiABIAuioCAAIAyioCINIA2ioCACIAiiIAMgC6KgIAQgDKKgIgIgAqKgnyIARAAAAAAAAAAAYQRARAAAAAAAAPA/IQALIACjIQQgDSAAoyEIIAIgAKMhAiAOoSIFIAWiIAYgEKEiBiAGoqAgByARoSIHIAeioJ8iAEQAAAAAAAAAAGEEQEQAAAAAAADwPyEAC0GAMiAEIAUgAKOiIAggBiAAo6KgIAIgByAAo6KgIgA5AwAgAER7FK5H4XqUP2UEQA8LIApEAAAAAAAA8D8gCSAJRAAAAAAAAAAAYRsiAKMiBSAEIAQgBaIgCCABIACjIgGioCACIAMgAKMiAKKgIgOioSIFIAWiIAEgCCADoqEiASABoqAgACACIAOioSIDIAOioJ8iAEQAAAAAAAAAAGEEQEQAAAAAAADwPyEAC0HgACsDACAOQQArAwChIgZBGCsDAKIgEEEIKwMAoSIHQSArAwCioCARQRArAwChIglBKCsDAKKgIgpB+AArAwCloyELQYgyQegAKwMAIAZBMCsDAKIgB0E4KwMAoqAgCUHAACsDAKKgIAuioDkDAEGQMkHwACsDACAGQcgAKwMAoiAHQdAAKwMAoqAgCUHYACsDAKKgIAuioTkDAEGYMiALOQMAQaAyIAo5AwBByAArAwAhBkHQACsDACEHQdgAKwMAIQlBoDIgCCADIACjIgOiIAIgASAAoyIBoqEiCkEwKwMAIguiIAIgBSAAoyIAoiAEIAOioSICQTgrAwAiBaKgIAQgAaIgCCAAoqEiBEHAACsDACIIoqBBmDIrAwAiDKI5AwBBqDIgCiAGoiACIAeioCAEIAmioJogDKI5AwBBsDIgAJoiACALoiABmiIBIAWioCADmiICIAiioCAMojkDAEG4MiAAIAaiIAEgB6KgIAIgCaKgmiAMojkDAAuMDAIGfwt8IABBAEggAEGQAUpyBEBBfw8LQfgAKwMARAAAAAAAAABAoiEMA0AgACAGSgRAIAZBBHRBsBFqIglBDGpBA3QrAwD8AiEHIAlBD2pBA3QrAwAhCwJAIAdBAEgEQCAFIgdBAWohBSAGIAlBDWpBA3QrAwAgBxAEDAELIAcEQCALRAAAAAAAAPC/YQR8IAdBEWpBA3QrAwAFRAAAAAAAAPA/CyEOIAlBA3QiCCsDACAHQQN0KwMAIg+iIg0gB0ECakEDdCsDACIQoiAJQQFqQQN0KwMAIAdBAWpBA3QrAwCiIhEgB0EDakEDdCsDACISoqAiEyAHQQRqQQN0KwMAIhSiIBEgEKIgDSASoqEgB0EGakEDdCsDACIQoSIRIAdBBWpBA3QrAwAiEqKgIQ0gESAUoiATIBKioSAQoCAHQQhqQQN0KwMAoCEQIAdBC2pBA3QrAwAgDSAHQQdqQQN0KwMAoCINoiAHQQ1qQQN0KwMAIAlBAmpBA3QrAwAgD6IiD6KgIAdBCWpBA3QrAwAiEaIhEkGAASAHQQ5qQQN0KwMAIAdBCmpBA3QrAwAgDaIgB0EMakEDdCsDACAPoqAgEaKgOQMAQYgBIAdBD2pBA3QrAwAgECARoqA5AwBBkAEgB0EQakEDdCsDACASoDkDACAHQQtqQQN0KwMAIAlBA2oiCkEDdCsDACAOoiAHQQN0KwMAIg2iIg8gB0ECakEDdCsDACIQoiAKQQFqQQN0KwMAIA6iIAdBAWpBA3QrAwCiIhEgB0EDakEDdCsDACISoqAiEyAHQQRqQQN0KwMAIhSiIBEgEKIgDyASoqEiDyAHQQVqQQN0KwMAIhCioCIRoiAHQQ1qQQN0KwMAIApBAmpBA3QrAwAgDqIgDaIiDaKgIAdBCWpBA3QrAwAiEqIhFUGYASAHQQpqQQN0KwMAIBGiIAdBDGpBA3QrAwAgDaKgIBKiOQMAQaABIA8gFKIgEyAQoqEgEqI5AwBBqAEgFTkDACAHQQtqQQN0KwMAIAlBBmoiCkEDdCsDACAOoiAHQQN0KwMAIg2iIg8gB0ECakEDdCsDACIQoiAKQQFqQQN0KwMAIA6iIAdBAWpBA3QrAwCiIhEgB0EDakEDdCsDACISoqAiEyAHQQRqQQN0KwMAIhSiIBEgEKIgDyASoqEiDyAHQQVqQQN0KwMAIhCioCIRoiAHQQ1qQQN0KwMAIApBAmpBA3QrAwAgDqIgDaIiDaKgIAdBCWpBA3QrAwAiEqIhFUGwASAHQQpqQQN0KwMAIBGiIAdBDGpBA3QrAwAgDaKgIBKiOQMAQbgBIA8gFKIgEyAQoqEgEqI5AwBBwAEgFTkDACAHQQtqQQN0KwMAIAlBCWoiCkEDdCsDACAOoiAHQQN0KwMAIg2iIg8gB0ECakEDdCsDACIQoiAKQQFqQQN0KwMAIA6iIAdBAWpBA3QrAwCiIhEgB0EDakEDdCsDACISoqAiEyAHQQRqQQN0KwMAIhSiIBEgEKIgDyASoqEiDyAHQQVqQQN0KwMAIhCioCIRoiAHQQ1qQQN0KwMAIApBAmpBA3QrAwAgDqIgDaIiDaKgIAdBCWpBA3QrAwAiDqIhEkHIASAHQQpqQQN0KwMAIBGiIAdBDGpBA3QrAwAgDaKgIA6iOQMAQdABIA8gFKIgEyAQoqEgDqI5AwBB2AEgEjkDACALRAAAAAAAAABAYQRAIAhBgAFB4AD8CgAACwVBgAEgCUEDdEHgAPwKAAALEAAgDEGYMisDACINZA0AIAZBBHRBsCNqIAtEAAAAAAAAAABlBH9BoDIrAwBBsDIrAwClQagyKwMAmaAgCUEOakEDdCsDAES4HoXrUbj6P0R7FK5H4XrkPyACG6JEAAAAAAAAAECgoCIOmiEPQX8gBmsgBkGAMisDACIQIAMgDqBkIA8gEGRyQYgyKwMAIhAgD2NyIBAgBCAOoGRyGwUgBgsiB0EATkEAIAtEAAAAAAAAAABlQQAgARsbEAMgBSIIQQFqIQUgByANIAlBDWpBA3QrAwCgIAgQBAsgBkEBaiEGDAELCyAFC+4EAgd/B3wgAEGQAUoEQA8LA0AgACAGSgRAAkAgBkHANmpBA3QrAwD8AiIHQQBIIAdBkAFOcg0AIAdBBHRBsCNqIQUgAQR/IAcgBSADIAQQDQVBAQtFBEAgBkHANmpBA3REAAAAAAAA8L85AwAMAQsgBUEEakEDdCIKKwMAIgwgDKIiDyAFQQVqQQN0IgsrAwAiDSANoiAFQQZqQQN0IgcrAwAiDiAOoqAiEKEhESAFQQpqQQN0IA8gEKAiDyARIBGiIAwgDKAgDaIiECAQoqCfoEQAAAAAAADgP6KfIhI5AwAgBUELakEDdCAMIA6iIBKjOQMAIAVBDGpBA3REAAAAAAAAAAAgECAQmSAPRBHqLYGZl3E9omMbIBEQAUQAAAAAAADgP6I5AwAgBUEPakEDdCAFQQJqQQN0KwMARM3MzMzMzOw/okRmZmZmZmbmP6VEmpmZmZmZ+T+kOQMAIAJFDQBEAAAAAAAA8D9EAAAAAAAA8D8gBUEHakEDdCIIKwMARM3MzMzMzPA/okSkcD0K16PQv6AiDyAPoiAFQQhqQQN0IgkrAwBEzczMzMzM8D+iRD0K16NwPeq/oCIQIBCioJ8iEaMgEUQAAAAAAAAAAGEbIREgCSAMOQMAIAVBDWpBA3QgDTkDACAFQQ5qQQN0IA45AwAgCiAMIA9EMzMzMzMz47+iIBBEmpmZmZmZ6T+ioSARoiISojkDACALIA0gEqIgDiAPRJqZmZmZmek/oiAQRDMzMzMzM+M/oqEgEaIiD6KgOQMAIAcgDJogD6I5AwAgCCAOIBKiIA0gD6KhOQMACyAGQQFqIQYMAQsLC70KAh98AX8gAEEEdEGwEWoiI0EDakEDdCsDACEWICNBB2pBA3QrAwAiEyAjQQtqQQN0KwMAIg+iICNBCGpBA3QrAwAiEiAjQQpqQQN0KwMAIg6ioSEGIA4gI0EFakEDdCsDACINoiAPICNBBGpBA3QrAwAiEaKhIRUgBiAWoiASICNBCWpBA3QrAwAiB6IgI0EGakEDdCsDACIQIA+ioSIFIBGioCAQIA6iIBMgB6KhIiIgDaKgIhREAAAAAAAAAABhIBQgFKFEAAAAAAAAAABicgRAQQAPC0QAAAAAAADwPyAUQeAAKwMAoqMiIZohICAGQTArAwAiH6IgBUE4KwMAIh6ioCAiQcAAKwMAIh2ioCAhoiEcIAZByAArAwAiG6IgBUHQACsDACIaoqAgIkHYACsDACIZoqAgIKIhGCABQQNqQQN0KwMAIRdBGCsDACIJIBaiQSArAwAiCCARoqBBKCsDACIEIA2ioCEMIAkgEKIgCCAToqAgBCASoqAhCyAJIAeiIAggDqKgIAQgD6KgIQogBiAjQQN0KwMAQQArAwChIgmiIAUgI0EBakEDdCsDAEEIKwMAoSIGoqAgIiAjQQJqQQN0KwMAQRArAwChIgWioEQAAAAAAADwPyAUoyIEoiIIIAiiIBUgCaIgDyAWoiAHIA2ioSIUIAaioCAHIBGiIA4gFqKhIg8gBaKgIASiIgcgB6KgIBEgEqIgDSAToqEiDiAJoiANIBCiIBYgEqKhIg0gBqKgIBYgE6IgESAQoqEiCSAFoqAgBKIiBiAGoqAiE0QAAAAAAADwv6AiEkQAAAAAAAAAAGUEf0EBBSAXIAwgDKIgCyALoqAgCiAKoqCfZQsEQEEADwsgEiAcIByiIBUgH6IgFCAeoqAgDyAdoqAgIaIiBSAFoqAgDiAfoiANIB6ioCAJIB2ioCAhoiIEIASioKIgCCAcoiAHIAWioCAGIASioCIRIBGioSEQIBIgHCAYoiAFIBUgG6IgFCAaoqAgDyAZoqAgIKIiBaKgIAQgDiAboiANIBqioCAJIBmioCAgoiIEoqCiIBEgCCAYoiAHIAWioCAGIASioCIPoqEhDiAQRAAAAAAAAAAAZCAQIBIgGCAYoiAFIAWioCAEIASioKIgDyAPoqEiDaIgDiAOoqEiDEQAAAAAAAAAAGRxIA1EAAAAAAAAAABkcUUEQEEADwsgEyAXIBeioyANIBGiIA4gD6KhIAwgF6IiBKMiCyARoiAQIA+iIA4gEaKhIASjIgogD6KgIBejoCEJIAFBA3QrAwAgC6AhCCABQQFqQQN0KwMAIAqgIQcgCSAQoiAMoyIGRAAAAAAAAAAAZCAJIA2iIAyjIgVEAAAAAAAAAABkcQR/IAUgBqAgCKAgB6AiBCAEoUQAAAAAAAAAAGIFQQELBEBBAA8LIAggBZ8iBKBEAAAAAAAAAABjIAIgCCAEoWNyIAcgBp8iAqBEAAAAAAAAAABjciAHIAKhIANkcgRAQQAPCyABQQN0IAg5AwAgAUEBakEDdCAHOQMAIAFBBGpBA3QgBDkDACABQQVqQQN0IAmaIA6iIAyjIASjOQMAIAFBBmpBA3QgCSANo585AwAgAEEHbEHQN2oiAEEDdCAJIBCjnzkDACAAQQFqQQN0IAI5AwAgAEECakEDdCAOmiAQozkDACAAQQNqQQN0IBMgF6MgCyARoqAgCiAPoqAgEqM5AwAgAEEEakEDdCARIBKjOQMAIABBBWpBA3QgDyASozkDACAAQQZqQQN0IAmfIBKjOQMAQQEL", 10014);
var depthBytes = unpack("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", 8359);

// src/depth.js
function footprint(v, e, b, o) {
  const { c, F, U, S } = e;
  const a = cross(U, S), d = cross(S, F), g = cross(F, U);
  const det = dot(a, F);
  if (!Number.isFinite(det) || det === 0) return null;
  function local(p, k2) {
    return [dot(a, p) * k2, dot(d, p) * k2, dot(g, p) * k2];
  }
  const delta = [c[0] - v.C[0], c[1] - v.C[1], c[2] - v.C[2]];
  const w = local(delta, 1 / det);
  const u = local(v.r, 1 / (det * v.focal)), h = local(v.u, -1 / (det * v.focal));
  const z = b[o + 3], ww = dot(w, w), k = ww - 1;
  if (k <= 0 || z <= Math.hypot(dot(v.f, F), dot(v.f, U), dot(v.f, S))) return null;
  const wu = dot(w, u), wh = dot(w, h);
  const A = k * dot(u, u) - wu * wu, B = k * dot(u, h) - wu * wh, D = k * dot(h, h) - wh * wh;
  const determinant = A * D - B * B;
  if (!(determinant > 0 && A > 0 && D > 0)) return null;
  const dx = (D * wu - B * wh) / (determinant * z), dy = (A * wh - B * wu) / (determinant * z);
  const peak = ww / (z * z) + (dx * wu + dy * wh) / z;
  const cx = b[o] + dx, cy = b[o + 1] + dy;
  const xx = peak * D / determinant, xy = -peak * B / determinant, yy = peak * A / determinant;
  if (!(xx > 0 && yy > 0) || !Number.isFinite(xx + yy + cx + cy)) return null;
  const rx = Math.sqrt(xx), ry = Math.sqrt(yy);
  if (cx + rx < 0 || cx - rx > v.width || cy + ry < 0 || cy - ry > v.height) return null;
  b[o] = cx;
  b[o + 1] = cy;
  b[o + 4] = rx;
  b[o + 5] = xy / rx;
  b[o + 6] = Math.sqrt(peak / D);
  return [cx, cy, Math.sqrt(peak / A), ry, -B / A, (ww / z + dx * wu + dy * wh) / k, wu / k, wh / k, Math.sqrt(peak) / k, 1 / v.near];
}
var module;
function createDepth(screen, wasm, approximate = false, maxSurfaces = 144) {
  const w = Math.ceil(screen.width), h = Math.ceil(screen.height);
  if (w > 16384 || h > 16384 || w * h > 16777216) throw new RangeError("Depth viewport too large");
  const sx = approximate ? 5 : 1, sy = approximate ? 3 : 1;
  const width = Math.ceil(w / sx), height = Math.ceil(h / sy);
  const count = width * height;
  const length = approximate ? count * 5 : (width + 1) * height;
  let runs, raster, clear, index = 0;
  if (wasm) {
    if (!module) module = new WebAssembly.Module(depthBytes);
    const ex = new WebAssembly.Instance(module).exports;
    const at = ex.init(width, height, approximate ? maxSurfaces : 0);
    if (!at) throw new RangeError("Cannot allocate depth buffer");
    runs = new Int32Array(ex.memory.buffer, at, length);
    raster = approximate ? (...p) => ex.mask(index++, sx, sy, ...p) : ex.raster;
    clear = () => {
      index = 0;
      ex.clear();
    };
  } else {
    const z = new Float64Array(count + (approximate ? 0 : 2 * height));
    runs = new Int32Array(length);
    if (approximate) {
      const owners = new Int32Array(count), cells = new Int32Array((width + 2) * (height + 2) + Math.ceil(width / 2) * height);
      let record2 = new Float64Array(maxSurfaces * 9);
      raster = (...p) => {
        if (index * 9 === record2.length) {
          const next = new Float64Array(record2.length * 2);
          next.set(record2);
          record2 = next;
        }
        return contour(z, owners, cells, record2, runs, index++, width, height, sx, sy, ...p);
      };
    } else raster = (...p) => scan(z, runs, width, height, ...p);
    clear = () => {
      index = 0;
      z.fill(0);
    };
  }
  function clipOutline(ctx, n) {
    const stride = width * sx * 4 + 1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, height * sy);
    ctx.lineTo(width * sx, height * sy);
    ctx.lineTo(width * sx, 0);
    ctx.closePath();
    for (let j = 0; j < n; ) {
      const start = j;
      while (j < n && runs[j] >= 0) {
        const code = runs[j], y = Math.floor(code / stride), x = code - y * stride;
        if (j === start) ctx.moveTo(x * 0.25, y * 0.25);
        else ctx.lineTo(x * 0.25, y * 0.25);
        j++;
      }
      ctx.closePath();
      j++;
    }
    ctx.clip();
  }
  function clipSpans(ctx, n) {
    ctx.beginPath();
    for (let j = 0; j < n; ) {
      const start = runs[j++], len = runs[j++];
      const y = Math.floor(start / width);
      let rows = 1;
      while (j < n && runs[j] === start + rows * width && runs[j + 1] === len) {
        j += 2;
        rows++;
      }
      ctx.rect(start - y * width, y, len, rows);
    }
    ctx.clip();
  }
  return { clear, raster, clip: approximate ? clipOutline : clipSpans };
}

// src/paint.js
var TAU = 2 * Math.PI;
var prepared = /* @__PURE__ */ new WeakSet();
function hex(s) {
  if (typeof s !== "string" || !/^#[a-f0-9]{6}$/i.test(s)) throw new TypeError("Expected #rrggbb");
  return s;
}
function mix2(a, b, k) {
  let color = "#";
  for (let j = 1; j < 7; j += 2) {
    const x = parseInt(a.slice(j, j + 2), 16), y = parseInt(b.slice(j, j + 2), 16);
    color += Math.round(x + (y - x) * k).toString(16).padStart(2, "0");
  }
  return color;
}
function material(spec) {
  if (prepared.has(spec)) return spec;
  const opts = typeof spec === "string" ? { color: spec } : spec;
  const c = hex(opts.color ?? "#53bfe6");
  const tones = opts.tones ?? [mix2(c, "#ffffff", 0.67), c, mix2(c, "#090c26", 0.64), mix2(c, "#ffffff", 0.27)];
  if (!Array.isArray(tones) || tones.length !== 4) throw new TypeError("Expected four material tones");
  const tone = Object.freeze(tones.map(hex));
  const lineWidth = number(opts.lineWidth ?? 1.6, "lineWidth");
  const opacity = number(opts.opacity ?? 1, "opacity");
  if (lineWidth < 0 || opacity < 0 || opacity > 1) throw new RangeError("Invalid stroke or opacity");
  const small = Array.from({ length: 8 }, (_, i) => i < 5 ? mix2(tone[2], tone[1], 0.25 + 0.16 * i) : mix2(tone[1], tone[0], (i - 4) * 0.18));
  const m = Object.freeze({
    tone,
    small: Object.freeze(small),
    lineWidth,
    opacity,
    edge: hex(opts.edge ?? mix2(c, "#ffffff", 0.44)),
    shine: opts.shine === false ? null : hex(opts.shine ?? "#ffffff")
  });
  prepared.add(m);
  return m;
}
var ramps = /* @__PURE__ */ new WeakMap();
function ramp(ctx, tone) {
  let colors = ramps.get(ctx);
  if (!colors) ramps.set(ctx, colors = /* @__PURE__ */ new WeakMap());
  let g = colors.get(tone);
  if (g) return g;
  g = ctx.createRadialGradient(-0.38, -0.61, 0.02, -0.16, -0.22, 1.31);
  g.addColorStop(0, tone[0]);
  g.addColorStop(0.36, tone[1]);
  g.addColorStop(0.72, tone[2]);
  g.addColorStop(0.86, tone[2]);
  g.addColorStop(1, tone[3]);
  colors.set(tone, g);
  return g;
}
function identity(ctx) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
}
var highlight;
var disc;
function shineShape(ctx) {
  ctx.moveTo(-0.84, -0.39);
  ctx.quadraticCurveTo(-0.67, -0.83, -0.18, -0.91);
  ctx.quadraticCurveTo(-0.62, -0.72, -0.72, -0.41);
  ctx.quadraticCurveTo(-0.82, -0.24, -0.84, -0.39);
  ctx.moveTo(0.29, 0.91);
  ctx.quadraticCurveTo(0.74, 0.71, 0.92, 0.25);
  ctx.quadraticCurveTo(0.83, 0.77, 0.29, 0.91);
}
if (typeof Path2D === "function") {
  try {
    const shape = new Path2D();
    if (typeof shape.quadraticCurveTo === "function") {
      shineShape(shape);
      highlight = shape;
    } else {
      highlight = new Path2D("M-.84 -.39Q-.67 -.83 -.18 -.91Q-.62 -.72 -.72 -.41Q-.82 -.24 -.84 -.39M.29 .91Q.74 .71 .92 .25Q.83 .77 .29 .91");
    }
    if (typeof shape.arc === "function") {
      const circle = new Path2D();
      circle.arc(0, 0, 1, 0, TAU);
      disc = circle;
    }
  } catch {
  }
}
function lacquer(ctx, m, b, o, preparedGloss) {
  if (preparedGloss) ctx.setTransform(b[o + 4], b[o + 5], b[o + 6], b[o + 7], b[o], b[o + 1]);
  else {
    const a = b[o + 4], h = b[o + 5], d = b[o + 6];
    const vx = b[o + 7] * 1.05 - 0.26, vy = b[o + 8] * 1.05 - 0.82;
    const inv = 1 / (Math.sqrt(vx * vx + vy * vy) || 1);
    const c = (-0.6 * vx - 0.8 * vy) * inv, s = (0.8 * vx - 0.6 * vy) * inv;
    ctx.setTransform(a * c, h * c + d * s, -a * s, d * c - h * s, b[o], b[o + 1]);
  }
  ctx.fillStyle = ramp(ctx, m.tone);
  if (disc) ctx.fill(disc);
  else {
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
  }
  if (m.shine) {
    ctx.globalAlpha = m.opacity * (0.46 + 0.47 * b[o + 9]);
    ctx.fillStyle = m.shine;
    if (highlight) ctx.fill(highlight);
    else {
      ctx.beginPath();
      shineShape(ctx);
      ctx.fill();
    }
    ctx.globalAlpha = m.opacity;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
function contour2(ctx, x, y, a, b, rotation) {
  ctx.beginPath();
  ctx.ellipse(x, y, a, b, Math.abs(a - b) <= 1e-12 * a ? 0 : rotation, 0, TAU);
}
function stroke(ctx, m, width) {
  if (!width) return;
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = width;
  ctx.stroke();
}
function flatPaint(ctx, m, x, y, major, minor, rotation, lit, width) {
  ctx.globalAlpha = m.opacity;
  ctx.fillStyle = m.small[lit * 7.99 | 0];
  contour2(ctx, x, y, major, minor, rotation);
  ctx.fill();
  stroke(ctx, m, width);
  if (m.opacity !== 1) ctx.globalAlpha = 1;
}
function paint(ctx, m, b, o, flat, packedAxes, preparedGloss) {
  const x = b[o], y = b[o + 1];
  let major, minor, rot, k;
  if (packedAxes) {
    major = b[o + 10];
    minor = b[o + 11];
    rot = b[o + 12];
    k = b[o + 15];
  } else {
    const a = b[o + 4], h = b[o + 5], d = b[o + 6];
    const xx = a * a, yy = h * h + d * d, xy = 2 * a * h;
    major = Math.sqrt((xx + yy + Math.sqrt((xx - yy) * (xx - yy) + xy * xy)) / 2);
    minor = a * d / major;
    rot = Math.atan2(Math.abs(xy) < 1e-12 * (xx + yy) ? 0 : xy, xx - yy) / 2;
    k = Math.min(1.6, Math.max(0.7, b[o + 2] * 0.9));
  }
  const width = m.lineWidth * 0.8 * k;
  if (flat) return flatPaint(ctx, m, x, y, major, minor, rot, b[o + 9], width);
  if (m.opacity !== 1) ctx.globalAlpha = m.opacity;
  lacquer(ctx, m, b, o, preparedGloss);
  if (width) {
    contour2(ctx, x, y, major, minor, rot);
    stroke(ctx, m, width);
  }
  if (m.opacity !== 1) ctx.globalAlpha = 1;
}

// src/model.js
function transform(pose) {
  const {
    position = [0, 0, 0],
    yaw = 0,
    lean = 0,
    spin = 0,
    pivot = 0,
    scale = 1,
    stretch = [1, 1],
    shift = [0, 0],
    breath = 1
  } = pose;
  const y = number(yaw, "yaw") * RAD, l = number(lean, "lean") * RAD, s = number(spin, "spin") * RAD;
  vector(position, "position");
  return Float64Array.of(
    number(stretch[0], "stretch", 0),
    number(stretch[1], "stretch", 0),
    Math.cos(l),
    Math.sin(l),
    Math.cos(s),
    Math.sin(s),
    number(pivot, "pivot"),
    number(shift[0], "shift"),
    number(shift[1], "shift"),
    number(scale, "scale", 0),
    Math.cos(y),
    Math.sin(y),
    -Math.sin(y),
    Math.cos(y),
    ...position,
    number(breath, "breath", 0)
  );
}
var Part = class {
  constructor(model, options) {
    this.model = model;
    this.at = model.items.length * 16;
    this.material = material(options.material ?? options.color ?? "#53bfe6");
    if (options.surface != null && typeof options.surface !== "function") throw new TypeError("surface must be a function");
    this.surface = options.surface;
    if (this.surface && options.breathe) throw new Error("Use shape() for animated parts with surface details");
    this.bias = number(options.bias ?? 0, "bias");
    this.kind = this.surface ? 2 : options.breathe ? -1 : -2;
  }
  move(center) {
    this.model.buffer.set(vector(center, "center"), this.at);
    return this;
  }
  shape(radii, tilt = 0, splay = 0) {
    const [x, y, z] = vector(radii, "radii", true);
    const a = number(tilt, "tilt") * RAD, b = number(splay, "splay") * RAD;
    const c = Math.cos(a), s = Math.sin(a), h = Math.cos(b), t = Math.sin(b);
    this.model.buffer.set([x * c, -x * s * h, -x * s * t, y * s, y * c * h, y * c * t, 0, -z * t, z * h], this.at + 3);
    return this;
  }
  axes(axes) {
    if (!Array.isArray(axes) || axes.length !== 3) throw new TypeError("Expected three half axes");
    const basis = axes.map((axis) => unit(vector(axis, "half axis")));
    for (let i = 0; i < 3; i++) {
      const a = basis[i], b = basis[(i + 1) % 3];
      if (Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) > 1e-5) throw new RangeError("Half axes must be perpendicular");
    }
    this.model.buffer.set([...axes[0], ...axes[1], ...axes[2]], this.at + 3);
    return this;
  }
  endpoints(from, to, radius) {
    vector(from, "from");
    vector(to, "to");
    number(radius, "radius", 0);
    const u = [0, 1, 2].map((i) => (to[i] - from[i]) / 2), up = unit(u);
    const a = unit(cross(up, Math.abs(up[2]) < 0.95 ? [0, 0, 1] : [1, 0, 0]));
    const b = cross(a, up);
    this.move([0, 1, 2].map((i) => (from[i] + to[i]) / 2));
    this.model.buffer.set([...a.map((q) => q * radius), ...u, ...b.map((q) => q * radius)], this.at + 3);
    return this;
  }
  paint(value) {
    this.material = material(value);
    this.model.buffer[this.at + 14] = this.material.lineWidth;
    return this;
  }
};
var Model = class {
  constructor(pose = {}) {
    this.items = [];
    this.buffer = new Float64Array(16 * 8);
    this.pose = {};
    this.setPose(pose);
  }
  setPose(change) {
    const next = { ...this.pose, ...change };
    this.group = transform(next);
    this.pose = next;
    return this;
  }
  get count() {
    return this.items.length;
  }
  ellipsoid(options = {}) {
    const { center = [0, 0, 0], radii = [1, 1, 1], tilt, splay } = options;
    if (options.axes !== void 0) {
      if (options.radii !== void 0 || tilt !== void 0 || splay !== void 0) throw new TypeError("Axes already specify size and orientation");
      return this.add(options, (p) => p.move(center).axes(options.axes));
    }
    return this.add(options, (p) => p.move(center).shape(radii, tilt, splay));
  }
  segment(options) {
    return this.add(options, (p) => p.endpoints(options.from, options.to, options.radius));
  }
  add(options, place) {
    const p = new Part(this, options);
    if (p.at === this.buffer.length) {
      const next = new Float64Array(this.buffer.length * 2);
      next.set(this.buffer);
      this.buffer = next;
    }
    place(p);
    this.buffer.set([0, p.bias, p.material.lineWidth, p.kind], p.at + 12);
    this.items.push(p);
    this.commands = this.buffer.subarray(0, p.at + 16);
    return p;
  }
};
var createModel = (pose) => new Model(pose);

// src/geometry.js
function localToWorld(b, p, g, point, scale) {
  const xs = b[p] * scale * g[0], ys = b[p + 1] * scale * g[1], z = b[p + 2] * scale * g[0];
  const x1 = xs * g[2] + ys * g[3], y1 = ys * g[2] - xs * g[3] - (point ? g[6] : 0);
  const x = x1 * g[4] + y1 * g[5] + (point ? g[7] : 0);
  const y = y1 * g[4] - x1 * g[5] + (point ? g[6] : 0) + (point ? g[8] : 0);
  return [
    (point ? g[14] : 0) + (g[10] * x + g[12] * z) * g[9],
    (point ? g[15] : 0) + y * g[9],
    (point ? g[16] : 0) + (g[11] * x + g[13] * z) * g[9]
  ];
}
function world(model, part) {
  const b = model.commands, p = part.at, g = model.group;
  const k = part.kind === -1 ? g[17] : 1;
  return {
    c: localToWorld(b, p, g, true, 1),
    F: localToWorld(b, p + 3, g, false, k),
    U: localToWorld(b, p + 6, g, false, k),
    S: localToWorld(b, p + 9, g, false, k)
  };
}
var PJ = {};
function axLen(e) {
  if (e.lf === void 0) {
    const F = e.F, U = e.U, S = e.S;
    e.lf = Math.hypot(F[0], F[1], F[2]);
    e.lu = Math.hypot(U[0], U[1], U[2]);
    e.ls = Math.hypot(S[0], S[1], S[2]);
  }
  return e;
}
function ellipse(v, e, out, at) {
  const P = projectTo(v, ...e.c, {}), s = P.s, r = v.r, u = v.u, { U, F, S, c } = e;
  if (P.zc < v.near) return null;
  const pu0 = (U[0] * r[0] + U[1] * r[1] + U[2] * r[2]) * s, pu1 = -(U[0] * u[0] + U[1] * u[1] + U[2] * u[2]) * s;
  const pf0 = (F[0] * r[0] + F[1] * r[1] + F[2] * r[2]) * s, pf1 = -(F[0] * u[0] + F[1] * u[1] + F[2] * u[2]) * s;
  const ps0 = (S[0] * r[0] + S[1] * r[1] + S[2] * r[2]) * s, ps1 = -(S[0] * u[0] + S[1] * u[1] + S[2] * u[2]) * s;
  const q11 = pu0 * pu0 + pf0 * pf0 + ps0 * ps0, q12 = pu0 * pu1 + pf0 * pf1 + ps0 * ps1, q22 = pu1 * pu1 + pf1 * pf1 + ps1 * ps1;
  const l11 = Math.sqrt(Math.max(1e-6, q11)), l21 = q12 / l11, l22 = Math.sqrt(Math.max(1e-6, q22 - l21 * l21));
  const L = [l11, l21, l22], C = v.C, LIGHT = v.light;
  let hx, hy, lit;
  axLen(e);
  let tx = C[0] - c[0], ty = C[1] - c[1], tz = C[2] - c[2];
  const lt = Math.hypot(tx, ty, tz) || 1;
  tx = tx / lt;
  ty = ty / lt;
  tz = tz / lt;
  let hx3 = LIGHT[0] + tx, hy3 = LIGHT[1] + ty, hz3 = LIGHT[2] + tz;
  const lh = Math.hypot(hx3, hy3, hz3) || 1;
  hx3 = hx3 / lh;
  hy3 = hy3 / lh;
  hz3 = hz3 / lh;
  const k0 = (hx3 * F[0] + hy3 * F[1] + hz3 * F[2]) / e.lf, k1 = (hx3 * U[0] + hy3 * U[1] + hz3 * U[2]) / e.lu, k2 = (hx3 * S[0] + hy3 * S[1] + hz3 * S[2]) / e.ls;
  const hs = projectTo(v, c[0] + (F[0] * k0 + U[0] * k1 + S[0] * k2), c[1] + (F[1] * k0 + U[1] * k1 + S[1] * k2), c[2] + (F[2] * k0 + U[2] * k1 + S[2] * k2), PJ);
  hx = (hs.x - P.x) / L[0];
  hy = (hs.y - P.y - L[1] * hx) / L[2];
  const hl = Math.hypot(hx, hy);
  if (hl > 0.62) {
    hx *= 0.62 / hl;
    hy *= 0.62 / hl;
  }
  lit = Math.max(0, (LIGHT[0] * tx + LIGHT[1] * ty + LIGHT[2] * tz) * 0.5 + 0.5);
  const xx = l11 * l11, yy = l21 * l21 + l22 * l22, xy = 2 * l11 * l21;
  const major = Math.sqrt((xx + yy + Math.sqrt((xx - yy) * (xx - yy) + xy * xy)) / 2);
  out.set([
    P.x,
    P.y,
    s,
    P.zc,
    l11,
    l21,
    l22,
    hx,
    hy,
    lit,
    major,
    l11 * l22 / major,
    Math.atan2(xy, xx - yy) / 2,
    P.x + l11 * (hx * 1.05),
    P.y + l21 * (hx * 1.05) + l22 * (hy * 1.05),
    Math.min(1.6, Math.max(0.7, s * 0.9))
  ], at);
  return P;
}
var SP = new Float64Array(7);
function surfAt(v, e, az, el, lift) {
  axLen(e);
  const A = az * RAD, B = el * RAD, cf = Math.cos(B) * Math.cos(A), cu = Math.sin(B), cs = Math.cos(B) * Math.sin(A);
  const c = e.c, F = e.F, U = e.U, S = e.S;
  const px = c[0] + (F[0] * cf + U[0] * cu + S[0] * cs) * lift;
  const py = c[1] + (F[1] * cf + U[1] * cu + S[1] * cs) * lift;
  const pz = c[2] + (F[2] * cf + U[2] * cu + S[2] * cs) * lift;
  const kf = cf / (e.lf * e.lf), ku = cu / (e.lu * e.lu), ks = cs / (e.ls * e.ls);
  let nx = F[0] * kf + U[0] * ku + S[0] * ks, ny = F[1] * kf + U[1] * ku + S[1] * ks, nz = F[2] * kf + U[2] * ku + S[2] * ks;
  const ln = Math.hypot(nx, ny, nz) || 1;
  nx = nx / ln;
  ny = ny / ln;
  nz = nz / ln;
  const C = v.C, tx = C[0] - px, ty = C[1] - py, tz = C[2] - pz, lt = Math.hypot(tx, ty, tz) || 1;
  SP[0] = px;
  SP[1] = py;
  SP[2] = pz;
  SP[3] = nx;
  SP[4] = ny;
  SP[5] = nz;
  SP[6] = nx * (tx / lt) + ny * (ty / lt) + nz * (tz / lt);
}
function sample(v, e, az, el, lift) {
  surfAt(v, e, az - 90, el, lift);
  return { ...projectTo(v, SP[0], SP[1], SP[2], PJ), facing: SP[6] };
}
function decal(v, e, az, el) {
  surfAt(v, e, az - 90, el, 1);
  const fc = SP[6];
  if (fc <= 0.02) return null;
  const nx = SP[3], ny = SP[4], nz = SP[5], U = e.U, lU = e.lu || 1;
  const hx = U[0] / lU, hy = U[1] / lU, hz = U[2] / lU, dn = nx * hx + ny * hy + nz * hz;
  let ax = hx - nx * dn, ay = hy - ny * dn, az2 = hz - nz * dn;
  const la = Math.hypot(ax, ay, az2) || 1;
  ax = ax / la;
  ay = ay / la;
  az2 = az2 / la;
  const t1x = ny * az2 - nz * ay, t1y = nz * ax - nx * az2, t1z = nx * ay - ny * ax;
  const bx = ax * -1, by = ay * -1, bz = az2 * -1;
  const P = projectTo(v, SP[0], SP[1], SP[2], PJ), s = P.s, r = v.r, u = v.u, m = [];
  m[0] = (t1x * r[0] + t1y * r[1] + t1z * r[2]) * s;
  m[1] = -(t1x * u[0] + t1y * u[1] + t1z * u[2]) * s;
  m[2] = (bx * r[0] + by * r[1] + bz * r[2]) * s;
  m[3] = -(bx * u[0] + by * u[1] + bz * u[2]) * s;
  m[4] = P.x;
  m[5] = P.y;
  return P.zc < v.near ? null : { m, alpha: Math.min(1, (fc - 0.02) / 0.22), s };
}

// src/kernel.js
var compiled;
function createKernel(backend) {
  if (backend === "js") return null;
  if (backend !== "auto" && backend !== "wasm") throw new RangeError("Expected auto, wasm or js");
  try {
    if (!compiled) compiled = new WebAssembly.Module(bytes);
    return new Kernel(new WebAssembly.Instance(compiled).exports);
  } catch (error) {
    if (backend === "wasm") throw error;
    return null;
  }
}
function angles(memory, pos, az, el) {
  const a = (az - 90) * RAD, b = el * RAD;
  memory[pos] = Math.cos(b) * Math.cos(a);
  memory[pos + 1] = Math.sin(b);
  memory[pos + 2] = Math.cos(b) * Math.sin(a);
}
var Kernel = class {
  constructor(ex) {
    this.ex = ex;
    this.data = new Float64Array(ex.memory.buffer);
    this.out = ex.outBase();
    this.chunk = ex.MAX.value;
    this.commands = ex.COMMANDS.value;
    this.groups = ex.GROUPS.value;
    this.capacity = ex.CAPACITY.value;
    this.groupLimit = (this.commands - this.groups) / 18;
    this.projected = ex.PROJECTED.value;
    this.order = ex.ORDER.value;
    this.bands = ex.BANDS.value;
    this.paint = ex.PAINT.value;
  }
  camera(v) {
    const b = this.data;
    b.set(v.C, 0);
    b.set(v.f, 3);
    b.set(v.r, 6);
    b.set(v.u, 9);
    b[12] = v.focal;
    b[13] = v.cx;
    b[14] = v.cy;
    b[15] = v.near / 2;
    b.set(v.light, 29);
  }
  compile(v, models, flat, depth) {
    this.camera(v);
    let slot = this.groups, dest = this.commands;
    const b = this.data;
    for (const model of models) {
      if (!model.count) continue;
      b.set(model.group, slot);
      b.set(model.commands, dest);
      const end = dest + model.count * 16;
      for (let p = dest; p < end; p += 16) {
        b[p + 12] = slot;
        if (depth) {
          if (b[p + 15] === -1) for (let j = 3; j < 12; j++) b[p + j] *= model.group[17];
          b[p + 15] = 2;
        }
      }
      slot += 18;
      dest = end;
    }
    const count = (dest - this.commands) / 16;
    this.size = this.ex.compileFrame(count, flat ? 1 : 0, 0, v.width, v.height);
    if (this.size < 0) throw new Error("Frame exceeds Wasm memory");
    if (depth || !flat) this.ex.prepare(this.size, depth ? 1 : 0, flat ? 0 : 1, v.width, v.height);
    this.packed = !depth && flat && this.ex.packPaint(this.size) > 0;
    return this;
  }
  // The first 2,080 doubles are scratch. Slots in the sorted frame never overlap.
  shape(index) {
    const i = this.commands + index * 16, b = this.data;
    return { c: b.subarray(i, i + 3), F: b.subarray(i + 3, i + 6), U: b.subarray(i + 6, i + 9), S: b.subarray(i + 9, i + 12) };
  }
  surface(index) {
    const start = this.commands + index * 16;
    this.data.copyWithin(16, start, start + 12);
  }
  decal(az, el) {
    const b = this.data, o = this.out;
    angles(b, 32, az, el);
    this.ex.decal();
    const facing = b[o];
    if (facing <= 0.02 || b[o + 3] > b[12] / (2 * b[15])) return null;
    return {
      m: [b[o + 4], b[o + 5], b[o + 6], b[o + 7], b[o + 1], b[o + 2]],
      alpha: Math.min(1, (facing - 0.02) / 0.22),
      s: b[o + 3]
    };
  }
  samples(points, lift, visit) {
    const b = this.data;
    b[28] = lift;
    for (let start = 0; start < points.length; start += this.chunk) {
      const n = Math.min(this.chunk, points.length - start);
      for (let j = 0; j < n; j++) {
        const p = points[start + j];
        angles(b, 32 + 3 * j, p[0], p[1]);
      }
      this.ex.sample(n);
      for (let j = 0; j < n; j++) {
        const o = this.out + 5 * j;
        visit(b[o], b[o + 1], b[o + 3], b[o + 4]);
      }
    }
  }
  project(v, points) {
    this.camera(v);
    const b = this.data, out = [];
    for (let start = 0; start < points.length; start += this.chunk) {
      const n = Math.min(this.chunk, points.length - start);
      for (let j = 0; j < n; j++) b.set(vector(points[start + j], "point"), 32 + 3 * j);
      this.ex.projPts(n);
      for (let j = 0; j < n; j++) {
        const o = this.out + 5 * j;
        out.push(b[o + 3] < v.near ? null : { x: b[o], y: b[o + 1], s: b[o + 2], zc: b[o + 3] });
      }
    }
    return out;
  }
};
function projectJS(v, points) {
  return points.map((p) => {
    const out = projectTo(v, ...vector(p, "point"), {});
    return out.zc < v.near ? null : out;
  });
}
function compileJS(v, models, count, depth) {
  const data = new Float64Array(count * 17);
  const shapes = [], depths = [], order = [];
  let index = 0;
  for (const model of models) {
    for (const part of model.items) {
      const i = index++, at = i * 16;
      const shape = world(model, part);
      const P = ellipse(v, shape, data, at);
      if (!P) continue;
      if (depth || part.surface) shapes[i] = shape;
      else {
        const pad = part.material.lineWidth * 0.64 + 2;
        const radius = Math.max(data[at + 4], data[at + 6]) + Math.abs(data[at + 5]) + pad;
        if (P.x < -radius || P.x > v.width + radius || P.y < -radius || P.y > v.height + radius) continue;
      }
      order.push(i);
      depths[i] = P.zc + part.bias;
    }
  }
  order.sort((a, b) => depths[b] - depths[a] || a - b);
  data.set(order, count * 16);
  return { data, order: count * 16, projected: 0, shapes, size: order.length, packed: false };
}

// src/surface.js
function angle(az, el) {
  number(az, "azimuth");
  if (Math.abs(number(el, "elevation")) >= 90) throw new RangeError("Elevation must be between -90 and 90 degrees");
}
function detail(ctx, v, frame, i, paint2) {
  const wasm = !frame.shapes;
  if (wasm) frame.surface(i);
  let shape = wasm ? null : frame.shapes[i];
  let live = true;
  function check() {
    if (!live) throw new Error("Surface tools are only valid inside their callback");
  }
  function stamp(az, el, draw) {
    check();
    angle(az, el);
    if (typeof draw !== "function") throw new TypeError("Expected a decal painter");
    const patch = wasm ? frame.decal(az, el) : decal(v, shape, az, el);
    if (!patch) return false;
    ctx.save();
    try {
      ctx.setTransform(...patch.m);
      ctx.globalAlpha = patch.alpha;
      ctx.beginPath();
      draw(ctx, patch.s);
    } finally {
      ctx.restore();
    }
    return true;
  }
  function stroke2(points, { color = "#ffffff", width = 1.5, lift = 1.01 } = {}) {
    check();
    number(width, "width", 0);
    number(lift, "lift", 0);
    for (const p of points) angle(p[0], p[1]);
    let started = false, drawn = false;
    ctx.beginPath();
    function visit(x, y, z, facing) {
      if (facing < 0.05 || z < v.near) {
        started = false;
        return;
      }
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
        drawn = true;
      }
    }
    if (wasm) frame.samples(points, lift, visit);
    else {
      for (const [az, el] of points) {
        const q = sample(v, shape, az, el, lift);
        visit(q.x, q.y, q.zc, q.facing);
      }
    }
    if (drawn) {
      const s = frame.data[frame.projected + 16 * i + 2];
      ctx.strokeStyle = color;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.lineWidth = width * Math.min(1.7, Math.max(0.6, s * 0.9));
      ctx.stroke();
    }
    return drawn;
  }
  function band(el, style = {}) {
    check();
    const n = style.steps ?? 36;
    if (!Number.isInteger(n) || n < 6 || n > 1024) throw new RangeError("Band steps must be 6..1024");
    const points = Array.from({ length: n + 1 }, (_, k) => [k * 360 / n - 180, el]);
    return stroke2(points, style);
  }
  ctx.save();
  try {
    paint2({ decal: stamp, stroke: stroke2, band });
  } finally {
    live = false;
    ctx.restore();
    ctx = frame = shape = v = null;
  }
}

// src/motion.js
function bez(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t) => ((ax * t + bx) * t + cx) * t;
  const sy = (t) => ((ay * t + by) * t + cy) * t;
  const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i++) {
      const e = sx(t) - x, d = dx(t);
      if (Math.abs(e) < 1e-5 || !d) break;
      t -= e / d;
    }
    t = Math.min(1, Math.max(0, t));
    return sy(t);
  };
}
var EASE_BEZ = {
  lin: [0, 0, 1, 1],
  io: [0.45, 0, 0.55, 1],
  out: [0.15, 0.7, 0.3, 1],
  in: [0.6, 0, 0.9, 0.4],
  snap: [0.05, 0.9, 0.2, 1],
  back: [0.3, 1.6, 0.5, 1],
  soft: [0.3, 0.1, 0.3, 1],
  whip: [0.7, 0, 0.1, 1]
};
var EASE_FN = /* @__PURE__ */ Object.create(null);
for (const k in EASE_BEZ) EASE_FN[k] = bez(...EASE_BEZ[k]);
function ease(name, x) {
  if (name === "step") return x < 1 ? 0 : 1;
  const f = EASE_FN[name] || EASE_FN.io;
  return f(x);
}
function createSpring(initial = 0, { stiffness = 240, damping = 22 } = {}) {
  let p = number(initial, "initial"), v = 0;
  number(stiffness, "stiffness", 0);
  number(damping, "damping", 0);
  const maxStep = Math.min(1 / 120, 1 / Math.sqrt(stiffness), 1 / damping);
  if (maxStep < 1e-4) throw new RangeError("Spring step too small");
  return {
    get value() {
      return p;
    },
    get velocity() {
      return v;
    },
    kick(impulse) {
      v += number(impulse, "impulse");
    },
    reset(value = initial) {
      p = number(value, "value");
      v = 0;
    },
    step(target, seconds) {
      number(target, "target");
      const dt = Math.max(0, Math.min(0.1, number(seconds, "seconds")));
      const n = Math.max(1, Math.ceil(dt / maxStep)), h = dt / n;
      for (let i = 0; i < n; i++) {
        v += (stiffness * (target - p) - damping * v) * h;
        p += v * h;
      }
      return p;
    }
  };
}
function sampleTrack(keys, seconds, loop = false) {
  if (!Array.isArray(keys) || !keys.length) throw new TypeError("Missing track keys");
  number(seconds, "seconds");
  let last = -Infinity;
  for (const key of keys) {
    last = number(key[0], "ascending key time", last);
    number(key[1], "key value");
  }
  const start = keys[0][0], duration = last - start;
  if (loop && duration > 0) seconds = start + ((seconds - start) % duration + duration) % duration;
  if (seconds <= start) return keys[0][1];
  for (let j = 1; j < keys.length; j++) {
    const a = keys[j - 1], b = keys[j];
    if (seconds <= b[0]) return a[1] + (b[1] - a[1]) * ease(b[2] || "io", (seconds - a[0]) / (b[0] - a[0]));
  }
  return keys[keys.length - 1][1];
}

// src/assembly.js
function paintMarks(marks) {
  const details = marks.map((m) => {
    if (!Array.isArray(m.at) || m.at.length !== 2) throw new TypeError("Mark requires [azimuth,elevation]");
    const az = number(m.at[0], "azimuth"), el = number(m.at[1], "elevation");
    if (Math.abs(el) >= 90) throw new RangeError("Mark elevation must be between -90 and 90");
    const radius = number(m.radius, "mark radius", 0);
    if (typeof m.color !== "string" || !/^#[0-9a-f]{6}$/i.test(m.color)) throw new TypeError("Expected #rrggbb mark");
    const color = m.color;
    return (surface) => surface.decal(az, el, (c) => {
      c.beginPath();
      c.arc(0, 0, radius, 0, 2 * Math.PI);
      c.fillStyle = color;
      c.fill();
    });
  });
  return (s) => {
    for (const draw of details) draw(s);
  };
}
var easing = ["lin", "io", "in", "out", "step", "snap", "back", "soft", "whip"];
var channels = ["x", "y", "z", "yaw", "lean", "spin", "scale", "breath"];
function record(dict, id, value) {
  if (typeof id !== "string" || !id.trim() || dict.has(id)) throw new Error("Invalid or duplicate id " + id);
  dict.set(id, value);
  return value;
}
function createAssembly(asset) {
  if (!asset || asset.format !== "chuzhao3d/1" || !Array.isArray(asset.groups)) throw new TypeError("Expected a chuzhao3d/1 asset");
  const groups = /* @__PURE__ */ new Map(), parts = /* @__PURE__ */ new Map(), models = [], actions = [];
  for (const entry of asset.groups) {
    const model = record(groups, entry.id, createModel(entry.pose));
    models.push(model);
    for (const spec of entry.parts) {
      if (spec.surface != null) throw new TypeError("Use marks in data assets");
      const opt = spec.marks?.length ? { ...spec, surface: paintMarks(spec.marks) } : spec;
      const kind = spec.kind || "ellipsoid";
      if (kind !== "ellipsoid" && kind !== "segment") throw new TypeError("Unknown geometry " + kind);
      record(parts, spec.id, kind === "segment" ? model.segment(opt) : model.ellipsoid(opt));
    }
    const tracks = entry.tracks;
    if (!tracks || !tracks.length) continue;
    const used = /* @__PURE__ */ new Set();
    const curves = tracks.map(({ channel, keys, loop = false }) => {
      if (!channels.includes(channel) || used.has(channel)) throw new Error("Invalid or duplicate channel " + channel);
      used.add(channel);
      if (typeof loop !== "boolean") throw new TypeError("Track loop must be boolean");
      const curve = keys.map((key) => {
        if (!Array.isArray(key) || key.length < 2 || key.length > 3 || key[2] !== void 0 && !easing.includes(key[2])) throw new TypeError("Invalid keyframe");
        if ((channel === "scale" || channel === "breath") && !(key[1] > 0)) throw new RangeError("Expected positive " + channel);
        return key.slice();
      });
      sampleTrack(curve, 0, loop);
      return { channel, curve, loop };
    });
    actions.push((t) => {
      const pose = {}, position = (model.pose.position || [0, 0, 0]).slice();
      for (const { channel, curve, loop } of curves) {
        const value = sampleTrack(curve, t, loop);
        const index = channels.indexOf(channel);
        if (index < 3) position[index] = value;
        else pose[channel] = value;
      }
      pose.position = position;
      model.setPose(pose);
    });
  }
  function sample2(seconds) {
    number(seconds, "seconds");
    for (const apply of actions) apply(seconds);
    return assembly;
  }
  function snapshot() {
    const names = /* @__PURE__ */ new Map();
    for (const [id, model] of groups) names.set(model, id);
    return Array.from(parts, ([id, part]) => {
      const { c, F, U, S } = world(part.model, part);
      return {
        id,
        group: names.get(part.model),
        center: c,
        axes: [F, U, S],
        color: part.material.tone[1],
        opacity: part.material.opacity,
        hasMarks: !!part.surface
      };
    });
  }
  const assembly = Object.freeze({
    models: Object.freeze(models),
    group: (id) => groups.get(id),
    part: (id) => parts.get(id),
    sample: sample2,
    snapshot,
    draw(ctx, scene, camera2, seconds = 0, quality) {
      sample2(seconds);
      return scene.draw(ctx, camera2, models, quality);
    }
  });
  return sample2(0);
}

// src/index.js
var idleKernel = null;
var idleDepth = [null, null];
function clearSceneCache() {
  idleKernel = idleDepth[0] = idleDepth[1] = null;
}
function createScene(options = {}) {
  const screen = viewport(options);
  const requested = options.backend ?? "auto";
  const defaultQuality = options.quality ?? "gloss";
  const visibility = options.visibility ?? "depth";
  if (!["depth", "contour", "painter"].includes(visibility)) throw new RangeError("Expected depth, contour or painter");
  const approximate = visibility === "contour";
  const slot = approximate ? 1 : 0;
  const reuse = options.reuse !== false && screen.width <= 480 && screen.height <= 352;
  let kernel;
  if (reuse && idleKernel && (requested === "wasm" || requested === "auto")) {
    kernel = idleKernel;
    idleKernel = null;
  } else kernel = createKernel(requested);
  function acquireDepth() {
    const entry = reuse && idleDepth[slot];
    if (entry && entry.w === screen.width && entry.h === screen.height) {
      idleDepth[slot] = null;
      return entry.buffer;
    }
    return createDepth(screen, true, approximate, kernel.capacity);
  }
  let busy = false, nativeDepth, jsDepth, disposed = false;
  function dispose() {
    if (busy) throw new Error("Cannot dispose during a frame");
    if (disposed) return;
    if (reuse && kernel) {
      if (!idleKernel) idleKernel = kernel;
      if (nativeDepth) idleDepth[slot] = { w: screen.width, h: screen.height, buffer: nativeDepth };
    }
    kernel = nativeDepth = jsDepth = null;
    disposed = true;
  }
  function project(camera2, points) {
    if (disposed) throw new Error("Scene disposed");
    if (!Array.isArray(points)) throw new TypeError("Expected an array of world points");
    const view = makeView(camera2, screen);
    return kernel && !busy ? kernel.project(view, points) : projectJS(view, points);
  }
  function draw(ctx, camera2, models, quality = defaultQuality) {
    if (disposed) throw new Error("Scene disposed");
    if (busy) throw new Error("Do not draw recursively on the same scene");
    if (quality !== "flat" && quality !== "gloss") throw new RangeError("Expected gloss or flat");
    if (!Array.isArray(models)) throw new TypeError("Expected an array of models");
    if (!ctx || typeof ctx.ellipse !== "function") throw new TypeError("Canvas 2D with ellipse() required");
    const v = makeView(camera2, screen);
    const flat = quality === "flat" || typeof ctx.createRadialGradient !== "function";
    const parts = [];
    let groups = 0;
    for (const model of models) {
      if (!(model instanceof Model)) throw new TypeError("Expected createModel() instances");
      if (model.count) groups++;
      for (const part of model.items) parts.push(part);
    }
    const count = parts.length;
    if (visibility !== "painter" && kernel && !nativeDepth && count <= kernel.capacity && groups <= kernel.groupLimit) {
      try {
        nativeDepth = acquireDepth();
      } catch (err) {
        if (requested === "wasm") throw err;
        kernel = null;
      }
    }
    const reason = !kernel ? requested === "js" ? null : "unavailable" : groups > kernel.groupLimit ? "groups" : count > kernel.capacity ? "parts" : null;
    const wasm = kernel && !reason;
    let depth = null;
    if (visibility !== "painter") {
      if (wasm) {
        depth = nativeDepth;
      } else {
        if (!jsDepth) jsDepth = createDepth(screen, false, approximate);
        depth = jsDepth;
      }
      depth.clear();
    }
    const f = wasm ? kernel.compile(v, models, flat, depth) : compileJS(v, models, count, depth);
    const b = f.data;
    let reordered;
    if (depth && parts.some((p) => p.material.opacity < 1)) {
      const solid = [], blended = [];
      for (let j = 0; j < f.size; j++) {
        const i = b[f.order + j];
        if (i >= 0) (parts[i].material.opacity === 1 ? solid : blended).push(i);
      }
      reordered = solid.concat(blended);
    }
    let drawn = 0, packed = 0, pos = f.paint;
    ctx.save();
    busy = true;
    try {
      identity(ctx);
      ctx.lineJoin = "round";
      for (let j = 0; j < f.size; j++) {
        const span = f.packed ? b[f.bands + j] : 0;
        if (span) {
          const end = j + span;
          for (; j < end; j++, pos += 12) {
            const part2 = parts[b[f.order + j]];
            flatPaint(ctx, part2.material, b[pos], b[pos + 1], b[pos + 2], b[pos + 3], b[pos + 4], b[pos + 10], b[pos + 11]);
          }
          drawn += span;
          packed += span;
          j--;
          continue;
        }
        const i = reordered ? reordered[j] : b[f.order + j];
        if (i < 0 || parts[i].material.opacity === 0) continue;
        const part = parts[i];
        const at = f.projected + 16 * i;
        let spans = -1;
        if (depth) {
          const pad = 1.5 + 0.64 * part.material.lineWidth;
          const solid = part.material.opacity === 1 ? 1 : 0;
          if (wasm) {
            const q = f.paint + 7 * i;
            spans = depth.raster(b[at], b[at + 1], b[q], b[q + 1], b[q + 2], b[q + 3], b[q + 4], b[q + 5], b[q + 6], 1 / v.near, pad, solid);
          } else {
            const coeff = footprint(v, f.shapes[i], b, at);
            if (!coeff) continue;
            spans = depth.raster(...coeff, pad, solid);
          }
          if (spans < -1) throw new RangeError("Depth clip buffer exhausted");
          if (spans === 0) continue;
        }
        if (spans > 0 || depth && part.surface) ctx.save();
        try {
          if (spans > 0) depth.clip(ctx, spans);
          paint(ctx, part.material, b, at, flat, wasm ? !!depth || !flat || !part.surface : !depth, !!wasm && !flat);
          if (part.surface) {
            if (depth) {
              if (wasm && !flat) ctx.setTransform(b[at + 8], b[at + 13], 0, b[at + 14], b[at], b[at + 1]);
              else ctx.setTransform(b[at + 4], b[at + 5], 0, b[at + 6], b[at], b[at + 1]);
              ctx.beginPath();
              ctx.arc(0, 0, 1, 0, Math.PI * 2);
              ctx.clip();
              identity(ctx);
            }
            detail(ctx, v, f, i, part.surface);
          }
          drawn++;
        } finally {
          if (spans > 0 || depth && part.surface) ctx.restore();
        }
      }
    } finally {
      busy = false;
      ctx.restore();
    }
    return {
      backend: wasm ? "wasm" : "js",
      fallback: reason,
      visibility,
      quality: flat ? "flat" : "gloss",
      submitted: count,
      drawn,
      culled: count - drawn,
      packed
    };
  }
  return Object.freeze({ visibility, dispose, get disposed() {
    return disposed;
  }, get backend() {
    return kernel ? "wasm" : "js";
  }, draw, project });
}
export {
  clearSceneCache,
  createAssembly,
  createModel,
  createScene,
  createSpring,
  ease,
  lerpCamera,
  material,
  sampleTrack
};
