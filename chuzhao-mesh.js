// AIUI Chuzhao3D · optional mesh player · MIT · see LICENSE and THIRD_PARTY_NOTICES.txt

// tools/glb/mesh/wasm.mjs
var wasm_default = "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";

// tools/glb/mesh/pose.mjs
var stride = 16;
function multiply(out, k, a, i, b, j) {
  for (let col = 0; col < 16; col += 4) {
    const x = b[j + col], y = b[j + col + 1], z = b[j + col + 2], w = b[j + col + 3];
    for (let row = 0; row < 4; row++) out[k + col + row] = a[i + row] * x + a[i + row + 4] * y + a[i + row + 8] * z + a[i + row + 12] * w;
  }
}
function matrix(q, o, a, i) {
  const x = q[o + 3], y = q[o + 4], z = q[o + 5], w = q[o + 6], sx = q[o + 7], sy = q[o + 8], sz = q[o + 9];
  a[i] = (1 - 2 * (y * y + z * z)) * sx;
  a[i + 1] = 2 * (x * y + z * w) * sx;
  a[i + 2] = 2 * (x * z - y * w) * sx;
  a[i + 3] = 0;
  a[i + 4] = 2 * (x * y - z * w) * sy;
  a[i + 5] = (1 - 2 * (x * x + z * z)) * sy;
  a[i + 6] = 2 * (y * z + x * w) * sy;
  a[i + 7] = 0;
  a[i + 8] = 2 * (x * z + y * w) * sz;
  a[i + 9] = 2 * (y * z - x * w) * sz;
  a[i + 10] = (1 - 2 * (x * x + y * y)) * sz;
  a[i + 11] = 0;
  a[i + 12] = q[o];
  a[i + 13] = q[o + 1];
  a[i + 14] = q[o + 2];
  a[i + 15] = 1;
}
function sample(q, track, time) {
  const { path, times: t, values: v, mode, node } = track;
  const rot = path === "rotation", n = rot ? 4 : 3;
  const at = node * 10 + (rot ? 3 : path === "scale" ? 7 : 0);
  const cubic = mode === "CUBICSPLINE", width = n * (cubic ? 3 : 1);
  let lo = 0, hi = t.length - 1;
  while (lo < hi) {
    const m = lo + hi + 1 >> 1;
    if (t[m] <= time) lo = m;
    else hi = m - 1;
  }
  const end = Math.min(lo + 1, t.length - 1), dt = t[end] - t[lo];
  let s = dt > 0 && mode !== "STEP" ? Math.max(0, Math.min(1, (time - t[lo]) / dt)) : 0;
  const a = lo * width + (cubic ? n : 0), b = end * width + (cubic ? n : 0);
  let x = 1 - s, y = s;
  if (rot && !cubic && s > 0) {
    let cosine = 0;
    for (let k = 0; k < 4; k++) cosine += v[a + k] * v[b + k];
    if (Math.abs(cosine) < 0.9995) {
      const angle = Math.acos(Math.abs(cosine)), den = Math.sin(angle);
      x = Math.sin((1 - s) * angle) / den;
      y = Math.sin(s * angle) / den;
    }
    if (cosine < 0) y = -y;
  }
  for (let k = 0; k < n; k++) {
    q[at + k] = cubic ? (1 - s) * (1 - s) * ((1 + 2 * s) * v[a + k] + s * dt * v[a + n + k]) + s * s * ((3 - 2 * s) * v[b + k] + (s - 1) * dt * v[b - n + k]) : x * v[a + k] + y * v[b + k];
  }
  if (rot) {
    const l = Math.hypot(q[at], q[at + 1], q[at + 2], q[at + 3]);
    if (!l) throw new Error("Invalid rotation");
    for (let i = 0; i < 4; i++) q[at + i] /= l;
  }
}
function createPose(nodes, clips) {
  const count = nodes.length;
  if (!count || count > 8192) throw new Error("Invalid node count");
  const nodeIndex = (i) => Number.isInteger(i) && i >= 0 && i < count;
  const valid = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
  const rest = new Float64Array(10 * count);
  for (const [i, n] of nodes.entries()) {
    if (!(n.parent === -1 || nodeIndex(n.parent) && n.parent < i) || !valid(n.trs, 10)) throw new Error("Invalid hierarchy");
    rest.set(n.trs, 10 * i);
  }
  for (const clip of clips) {
    if (!(clip.duration >= 0 && Number.isFinite(clip.duration))) throw new Error("Invalid clip duration");
    for (const { path, times, values, mode, node } of clip.tracks) {
      const n = path === "rotation" ? 4 : 3;
      if (!nodeIndex(node) || !["rotation", "translation", "scale"].includes(path) || !["LINEAR", "STEP", "CUBICSPLINE"].includes(mode) || !times?.length || !valid(times, times.length) || !times.every((v, i) => !i || v > times[i - 1]) || !valid(values, n * times.length * (mode === "CUBICSPLINE" ? 3 : 1))) throw new Error("Invalid animation track");
    }
  }
  const q = rest.slice(), local = new Float64Array(stride), world = new Float64Array(stride * count);
  return (index = -1, time = 0, loop = true) => {
    if (!Number.isFinite(time) || !(index === -1 || Number.isInteger(index) && clips[index])) throw new Error("Invalid animation seek");
    q.set(rest);
    if (index !== -1) {
      const clip = clips[index], d = clip.duration;
      const t = loop && d > 0 ? (time % d + d) % d : Math.max(0, Math.min(time, d));
      for (const track of clip.tracks) sample(q, track, t);
    }
    for (let i = 0; i < count; i++) {
      const parent = nodes[i].parent;
      if (parent < 0) matrix(q, 10 * i, world, stride * i);
      else {
        matrix(q, 10 * i, local, 0);
        multiply(world, stride * i, world, parent * stride, local, 0);
      }
    }
    return world;
  };
}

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
var cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
var unit = (a) => {
  const len = number(Math.hypot(...a), "direction length", 0);
  return [a[0] / len, a[1] / len, a[2] / len];
};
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

// tools/glb/mesh/player.mjs
var module;
function decode(s, out) {
  if (typeof s !== "string" || s.length !== Math.ceil(out.length * 4 / 3)) throw new Error("Invalid encoded length");
  let word = 0, bits = 0, cursor = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const digit = c >= 97 && c <= 122 ? c - 71 : c >= 65 && c <= 90 ? c - 65 : c >= 48 && c <= 57 ? c + 4 : c === 43 ? 62 : c === 47 ? 63 : -1;
    if (digit < 0) throw new Error("Invalid encoded data");
    word = word << 6 | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[cursor++] = word >>> bits;
    }
  }
  return out;
}
function range(value, limit, zero = 1) {
  if (!Number.isSafeInteger(value) || value < zero || value > limit) throw new RangeError("Mesh index or size outside budget");
  return value;
}
function setup(asset, screen) {
  if (asset?.format !== "chuzhao3d/mesh-1") throw new TypeError("Expected chuzhao3d/mesh-1");
  const { nodes, clips, center, size } = asset;
  if (!(size > 0 && Number.isFinite(size) && center?.length === 3 && center.every(Number.isFinite))) throw new Error("Invalid bounds");
  const sample2 = createPose(nodes, clips);
  const { width, height } = screen;
  range(width, 4096);
  range(height, 4096);
  range(width * height, 4194304);
  let offset = 65536;
  const allocate = (length) => {
    const start = offset;
    offset += Math.ceil(length / 16) * 16;
    if (offset > 96 * 1024 * 1024) throw new Error("Mesh workspace exceeds 96 MiB. Use fewer triangles or smaller textures.");
    return start;
  };
  const image = allocate(4 * width * height), depth = allocate(4 * width * height);
  let maxPixels = 0, maxVertices = 0, maxJoints = 0, triangles = 0;
  range(asset.maps.length, 2048, 0);
  range(asset.surfaces.length, 2048);
  const textures = asset.maps.map(({ width: w, height: h }) => {
    const count = range(w, 2048) * range(h, 2048);
    maxPixels = Math.max(maxPixels, count);
    return { offset: allocate(count * 4), w, h };
  });
  const jobs = asset.surfaces.map((surface) => {
    const { count, nodes: indices, triangles: n, bind, map, wrap, cutoff } = surface;
    range(count, 4e5);
    range(n, 4e5);
    range(indices.length, 1024);
    range(map, textures.length - 1, -1);
    range(cutoff, 255, 0);
    if (wrap.length !== 2 || !wrap.every((v) => [10497, 33071, 33648].includes(v))) throw new Error("Invalid wrap mode");
    if (!Array.isArray(bind) || bind.length !== indices.length * 16 || !bind.every(Number.isFinite)) throw new Error("Invalid skin");
    for (const k of indices) range(k, nodes.length - 1, 0);
    maxVertices = Math.max(maxVertices, count);
    maxJoints = Math.max(maxJoints, indices.length);
    triangles += n;
    return { count, n, indices, bind, wrap, cutoff, texture: textures[map], v: allocate(count * 40), i: allocate(n * 12) };
  });
  const matrix2 = allocate(maxJoints * 64);
  const scratch = allocate(Math.max(32 * maxVertices, 2 * maxPixels));
  if (!module) module = new WebAssembly.Module(decode(wasm_default, new Uint8Array(Math.floor(wasm_default.length * 3 / 4))));
  const ex = new WebAssembly.Instance(module).exports;
  const pages = Math.ceil(offset / 65536);
  if (pages > 1) ex.memory.grow(pages - 1);
  const buffer = ex.memory.buffer;
  for (const [id, { offset: p, w, h }] of textures.entries()) {
    const map = asset.maps[id];
    decode(map.data, new Uint8Array(buffer, scratch, w * h * 2));
    ex.unpack(scratch, p, w * h, Number(!!map.alpha));
  }
  for (const [id, { count, n, v, i, indices }] of jobs.entries()) {
    const data = asset.surfaces[id];
    decode(data.vertices, new Uint8Array(buffer, v, count * 40));
    decode(data.indices, new Uint8Array(buffer, i, n * 12));
    const f = new Float32Array(buffer, v, count * 10), h = new Uint16Array(buffer, v, count * 20);
    for (let j = 0; j < count; j++) {
      for (let k = 0; k < 5; k++) if (!Number.isFinite(f[j * 10 + k])) throw new Error("Invalid vertex data");
      for (let k = 0; k < 4; k++) if (h[j * 20 + 12 + k] >= indices.length) throw new Error("Invalid joint index");
    }
    if (new Uint32Array(buffer, i, n * 3).some((x) => x >= count)) throw new Error("Invalid face index");
  }
  const bone = new Float64Array(16), packed = new Float32Array(buffer, matrix2, maxJoints * 16);
  const pixels = new Uint8ClampedArray(buffer, image, 4 * width * height);
  const cameraMatrix = new Float64Array(16);
  function render({ clip = -1, time = 0, loop = true, camera: camera2 = {}, lighting = 0.75, smooth = true, mono = false } = {}) {
    if (typeof clip === "string") {
      clip = clips.findIndex((c) => c.name === clip);
      if (clip < 0) throw new Error("Unknown animation");
    }
    if (!(Number.isFinite(lighting) && lighting >= 0 && lighting <= 1)) throw new RangeError("Expected lighting in [0,1]");
    const pose = sample2(clip, time, loop);
    const v = makeView({ distance: 840, zoom: Math.min(width, height) * 0.84 / 210, ...camera2 }, screen);
    const scale = 210 / size;
    const axes = [v.r, v.u, v.f];
    for (let j = 0; j < 3; j++) {
      const a = axes[j];
      cameraMatrix[j] = a[0] * scale;
      cameraMatrix[j + 4] = a[1] * scale;
      cameraMatrix[j + 8] = -a[2] * scale;
      cameraMatrix[j + 12] = -(a[0] * v.C[0] + a[1] * v.C[1] + a[2] * v.C[2]) - (a[0] * center[0] + a[1] * center[1] - a[2] * center[2]) * scale;
    }
    cameraMatrix[15] = 1;
    ex.clear(image, depth, width * height);
    let drawn = 0;
    for (const { count, n, indices, bind, v: pos, i, texture, wrap, cutoff } of jobs) {
      for (let j = 0; j < indices.length; j++) {
        multiply(bone, 0, pose, 16 * indices[j], bind, 16 * j);
        multiply(packed, 16 * j, cameraMatrix, 0, bone, 0);
      }
      ex.project(pos, scratch, count, matrix2, v.focal, v.cx, v.cy, v.near, lighting);
      drawn += ex.raster(
        image,
        depth,
        width,
        height,
        scratch,
        i,
        n,
        texture?.offset || 0,
        texture?.w || 0,
        texture?.h || 0,
        wrap[0],
        wrap[1],
        cutoff,
        Number(smooth),
        Number(mono)
      );
    }
    return { backend: "wasm", triangles, drawn, clip, time, workspaceBytes: buffer.byteLength };
  }
  return { render, pixels, bytes: buffer.byteLength };
}
function createMeshPlayer(asset, options = {}) {
  const screen = viewport(options);
  let state = setup(asset, screen), targets = /* @__PURE__ */ new WeakMap();
  const clips = Object.freeze(asset.clips.map(({ name, duration }) => Object.freeze({ name, duration })));
  function render(frame) {
    if (!state) throw new Error("Player disposed");
    return state.render(frame);
  }
  function draw(ctx, frame) {
    const stats = render(frame);
    let target = targets.get(ctx);
    if (!target) {
      if (typeof ctx?.createImageData !== "function" || typeof ctx?.putImageData !== "function") throw new Error("Canvas pixel access required");
      target = ctx.createImageData(screen.width, screen.height);
      targets.set(ctx, target);
    }
    target.data.set(state.pixels);
    ctx.putImageData(target, 0, 0);
    return stats;
  }
  function dispose() {
    state = targets = null;
  }
  return Object.freeze({ clips, render, draw, dispose, get pixels() {
    return state?.pixels ?? null;
  }, get workspaceBytes() {
    return state?.bytes ?? 0;
  }, get disposed() {
    return !state;
  } });
}
export {
  createMeshPlayer
};
