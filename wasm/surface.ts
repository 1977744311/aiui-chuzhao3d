// Chuzhao3D · 3D 场景计算，由 src/kernel.js 调用。修改后执行 npm run build。
// JS 版投影和曲面计算见 src/geometry.js，向量长度的末位可能有 1 ulp 差异。
//
// 内存布局（f64 下标）：
//   0..15   镜头：C[3] f[3] r[3] u[3] focal cx cy halfNear
//   16..28  椭球：c[3] F[3] U[3] S[3] lift
//   29..31  光源方向 LIGHT[3]
//   32..    输入：sample 每点 cf cu cs；decal 只用第 0 点；projPts 每点 x y z
//   OUT..   输出：sample 每点 x y s zc fc；projPts 每点 x y s zc -；ell / decal 见各函数
//   parts 复用 IN 开头的 18 个数存模型变换，之后每个部件 12 个数。OUT 前 14 个数留给 ell。
export const MAX = 256;
const CAM: i32 = 0, ELL: i32 = 16, LIGHT: i32 = 29, IN: i32 = 32, OUT: i32 = IN + 3 * MAX;

@inline function rd(i: i32): f64 { return load<f64>(i << 3); }
@inline function wr(i: i32, v: f64): void { store<f64>(i << 3, v); }

export function outBase(): i32 { return OUT; }

// 投影：写 x y s zc 到 o..o+3
@inline function projTo(px: f64, py: f64, pz: f64, o: i32): void {
  const dx = px - rd(CAM), dy = py - rd(CAM + 1), dz = pz - rd(CAM + 2);
  const zc = dx * rd(CAM + 3) + dy * rd(CAM + 4) + dz * rd(CAM + 5);
  const z = Math.max(rd(CAM + 15), zc), s = rd(CAM + 12) / z;
  wr(o, rd(CAM + 13) + (dx * rd(CAM + 6) + dy * rd(CAM + 7) + dz * rd(CAM + 8)) * s);
  wr(o + 1, rd(CAM + 14) - (dx * rd(CAM + 9) + dy * rd(CAM + 10) + dz * rd(CAM + 11)) * s);
  wr(o + 2, s);
  wr(o + 3, zc);
}

// —— 曲面采样（band / surfStroke）——
export function sample(n: i32): void {
  const Cx = rd(CAM), Cy = rd(CAM + 1), Cz = rd(CAM + 2);
  const ox = rd(ELL), oy = rd(ELL + 1), oz = rd(ELL + 2);
  const Fx = rd(ELL + 3), Fy = rd(ELL + 4), Fz = rd(ELL + 5);
  const Ux = rd(ELL + 6), Uy = rd(ELL + 7), Uz = rd(ELL + 8);
  const Sx = rd(ELL + 9), Sy = rd(ELL + 10), Sz = rd(ELL + 11);
  const lift = rd(ELL + 12);
  const lf = Math.sqrt(Fx * Fx + Fy * Fy + Fz * Fz), lu = Math.sqrt(Ux * Ux + Uy * Uy + Uz * Uz), ls = Math.sqrt(Sx * Sx + Sy * Sy + Sz * Sz);
  const lf2 = lf * lf, lu2 = lu * lu, ls2 = ls * ls;
  for (let i: i32 = 0; i < n; i++) {
    const cf = rd(IN + 3 * i), cu = rd(IN + 3 * i + 1), cs = rd(IN + 3 * i + 2);
    const px = ox + ((Fx * cf + Ux * cu) + Sx * cs) * lift;
    const py = oy + ((Fy * cf + Uy * cu) + Sy * cs) * lift;
    const pz = oz + ((Fz * cf + Uz * cu) + Sz * cs) * lift;
    const kf = cf / lf2, ku = cu / lu2, ks = cs / ls2;
    let nx = (Fx * kf + Ux * ku) + Sx * ks, ny = (Fy * kf + Uy * ku) + Sy * ks, nz = (Fz * kf + Uz * ku) + Sz * ks;
    let l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l == 0) l = 1;
    nx = nx / l; ny = ny / l; nz = nz / l;
    const tx = Cx - px, ty = Cy - py, tz = Cz - pz;
    let lt = Math.sqrt(tx * tx + ty * ty + tz * tz); if (lt == 0) lt = 1;
    const o = OUT + 5 * i;
    projTo(px, py, pz, o);
    wr(o + 4, nx * (tx / lt) + ny * (ty / lt) + nz * (tz / lt));
  }
}

// —— 批量投影（世界坐标）——
export function projPts(n: i32): void {
  for (let i: i32 = 0; i < n; i++) projTo(rd(IN + 3 * i), rd(IN + 3 * i + 1), rd(IN + 3 * i + 2), OUT + 5 * i);
}

// —— 椭球：ellScreen + shadeEll 的光照 ——
// 输出 OUT+0..9：Px Py Ps Pzc  L0 L1 L2  hx hy lit
export function ell(): void {
  const cx = rd(ELL), cy = rd(ELL + 1), cz = rd(ELL + 2);
  const Fx = rd(ELL + 3), Fy = rd(ELL + 4), Fz = rd(ELL + 5);
  const Ux = rd(ELL + 6), Uy = rd(ELL + 7), Uz = rd(ELL + 8);
  const Sx = rd(ELL + 9), Sy = rd(ELL + 10), Sz = rd(ELL + 11);
  const rx = rd(CAM + 6), ry = rd(CAM + 7), rz = rd(CAM + 8);
  const ux = rd(CAM + 9), uy = rd(CAM + 10), uz = rd(CAM + 11);
  projTo(cx, cy, cz, OUT);
  const Px = rd(OUT), Py = rd(OUT + 1), Ps = rd(OUT + 2);
  // projVec(w) = [dot(w, r) * s, -dot(w, u) * s]
  const pu0 = (Ux * rx + Uy * ry + Uz * rz) * Ps, pu1 = -(Ux * ux + Uy * uy + Uz * uz) * Ps;
  const pf0 = (Fx * rx + Fy * ry + Fz * rz) * Ps, pf1 = -(Fx * ux + Fy * uy + Fz * uz) * Ps;
  const ps0 = (Sx * rx + Sy * ry + Sz * rz) * Ps, ps1 = -(Sx * ux + Sy * uy + Sz * uz) * Ps;
  const q11 = pu0 * pu0 + pf0 * pf0 + ps0 * ps0, q12 = pu0 * pu1 + pf0 * pf1 + ps0 * ps1, q22 = pu1 * pu1 + pf1 * pf1 + ps1 * ps1;
  const l11 = Math.sqrt(Math.max(1e-6, q11)), l21 = q12 / l11, l22 = Math.sqrt(Math.max(1e-6, q22 - l21 * l21));
  wr(OUT + 4, l11); wr(OUT + 5, l21); wr(OUT + 6, l22);
  // 光照
  let tx = rd(CAM) - cx, ty = rd(CAM + 1) - cy, tz = rd(CAM + 2) - cz;
  let lt = Math.sqrt(tx * tx + ty * ty + tz * tz); if (lt == 0) lt = 1;
  tx = tx / lt; ty = ty / lt; tz = tz / lt;
  const Lx = rd(LIGHT), Ly = rd(LIGHT + 1), Lz = rd(LIGHT + 2);
  let hx3 = Lx + tx, hy3 = Ly + ty, hz3 = Lz + tz;
  let lh = Math.sqrt(hx3 * hx3 + hy3 * hy3 + hz3 * hz3); if (lh == 0) lh = 1;
  hx3 = hx3 / lh; hy3 = hy3 / lh; hz3 = hz3 / lh;
  const lf = Math.sqrt(Fx * Fx + Fy * Fy + Fz * Fz), lu = Math.sqrt(Ux * Ux + Uy * Uy + Uz * Uz), ls = Math.sqrt(Sx * Sx + Sy * Sy + Sz * Sz);
  const k0 = (hx3 * Fx + hy3 * Fy + hz3 * Fz) / lf, k1 = (hx3 * Ux + hy3 * Uy + hz3 * Uz) / lu, k2 = (hx3 * Sx + hy3 * Sy + hz3 * Sz) / ls;
  const hpx = cx + ((Fx * k0 + Ux * k1) + Sx * k2), hpy = cy + ((Fy * k0 + Uy * k1) + Sy * k2), hpz = cz + ((Fz * k0 + Uz * k1) + Sz * k2);
  projTo(hpx, hpy, hpz, OUT + 10);
  let hx = (rd(OUT + 10) - Px) / l11, hy = ((rd(OUT + 11) - Py) - l21 * hx) / l22;
  const hl = Math.sqrt(hx * hx + hy * hy);
  if (hl > 0.62) { hx = hx * (0.62 / hl); hy = hy * (0.62 / hl); }
  wr(OUT + 7, hx); wr(OUT + 8, hy);
  wr(OUT + 9, Math.max(0, (Lx * tx + Ly * ty + Lz * tz) * 0.5 + 0.5));
}

// 多个部件跟随同一组变换。与 JS 的世界变换同序，只有中心点参与平移。
@inline function transformPart(p: i32, o: i32, point: bool, scale: f64, group: i32 = IN): void {
  const xs = rd(p) * scale * rd(group), ys = rd(p + 1) * scale * rd(group + 1), s = rd(p + 2) * scale * rd(group);
  const x1 = xs * rd(group + 2) + ys * rd(group + 3);
  let y1 = ys * rd(group + 2) - xs * rd(group + 3);
  if (point) y1 -= rd(group + 6);
  let x = x1 * rd(group + 4) + y1 * rd(group + 5), y = y1 * rd(group + 4) - x1 * rd(group + 5);
  if (point) { x += rd(group + 7); y = y + rd(group + 6) + rd(group + 8); }
  const k = rd(group + 9);
  const wx = (rd(group + 10) * x + rd(group + 12) * s) * k, wy = y * k, wz = (rd(group + 11) * x + rd(group + 13) * s) * k;
  wr(o, point ? rd(group + 14) + wx : wx);
  wr(o + 1, point ? rd(group + 15) + wy : wy);
  wr(o + 2, point ? rd(group + 16) + wz : wz);
}

// 先变换再投影，前 scaled 个部件的半轴随呼吸缩放。输出按原部件顺序排列，稍后按深度排序绘制。
export function parts(n: i32, scaled: i32): void {
  for (let i: i32 = 0; i < n; i++) {
    const p = IN + 18 + i * 12, scale = i < scaled ? rd(IN + 17) : 1.0;
    transformPart(p, ELL, true, 1);
    transformPart(p + 3, ELL + 3, false, scale);
    transformPart(p + 6, ELL + 6, false, scale);
    transformPart(p + 9, ELL + 9, false, scale);
    ell();
    packProjection(OUT + 14 + i * 16, true);
  }
}

// 与单个椭球相同的十项投影和光照值。只有低档快速路径还用到椭圆参数和高光中心。
function packProjection(o: i32, flat: bool): void {
  memory.copy(o << 3, OUT << 3, 80);
  if (!flat) return;
  const a = rd(o + 4), b = rd(o + 5), d = rd(o + 6);
  const xx = a * a, yy = b * b + d * d, xy2 = 2 * a * b;
  const major = Math.sqrt((xx + yy + Math.sqrt((xx - yy) * (xx - yy) + xy2 * xy2)) / 2);
  wr(o + 10, major); wr(o + 11, a * d / major); wr(o + 12, Math.atan2(xy2, xx - yy) / 2);
  const x = rd(o + 7) * 1.05, y = rd(o + 8) * 1.05;
  wr(o + 13, rd(o) + a * x); wr(o + 14, rd(o + 1) + b * x + d * y);
  wr(o + 15, Math.min(1.6, Math.max(0.7, rd(o + 2) * 0.9)));
}

// 帧队列独占区，全部以 f64 为单位。工作区结束于 OUT + 5*MAX，贴花采样绝不覆盖帧数据。
// 8 组变换、144 个输入（各 16 项）、投影（16 项）、深度和有序索引。末端 < 8192（单页内存）。
export const GROUPS = OUT + 5 * MAX;
export const COMMANDS = GROUPS + 8 * 18;
export const CAPACITY = 144;
export const PROJECTED = COMMANDS + CAPACITY * 16;
const DEPTH = PROJECTED + CAPACITY * 16;
export const ORDER = DEPTH + CAPACITY;

// 插到同深度的已有图元之后，保持原来的画家顺序。只移动索引，不移动投影或材质。
function insert(index: i32, depth: f64, count: i32): void {
  wr(DEPTH + (index < 0 ? -1 - index : index), depth);
  let lo = 0, hi = count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const prev = i32(rd(ORDER + mid));
    if (rd(DEPTH + (prev < 0 ? -1 - prev : prev)) < depth) hi = mid;
    else lo = mid + 1;
  }
  if (lo < count) memory.copy((ORDER + lo + 1) << 3, (ORDER + lo) << 3, (count - lo) << 3);
  wr(ORDER + lo, f64(index));
}

// 输入 0..11 为中心、三根半轴；12 变换地址（0 世界坐标，-1 非椭球），13 深度偏移或绝对深度，
// 14 线宽，15 种类（-2 固定，-1 呼吸缩放，0 普通，1 世界空间贴花，2 局部贴花）。
// 返回有效索引数。近裁剪的图元彻底移除，完全离屏的用 -1-i 编码，调用端按需跳过。
export function compileFrame(n: i32, flat: i32, high: i32, width: f64, height: f64): i32 {
  if (n < 0 || n > CAPACITY) return -1;
  let count = 0;
  const near = 2 * rd(CAM + 15);
  for (let i = 0; i < n; i++) {
    const p = COMMANDS + 16 * i, group = i32(rd(p + 12)), kind = rd(p + 15);
    if (group < 0) { insert(i, rd(p + 13), count++); continue; }
    if (group == 0) memory.copy(ELL << 3, p << 3, 96);
    else {
      const scale = kind == -1 ? rd(group + 17) : 1.0;
      transformPart(p, ELL, true, 1, group);
      transformPart(p + 3, ELL + 3, false, scale, group);
      transformPart(p + 6, ELL + 6, false, scale, group);
      transformPart(p + 9, ELL + 9, false, scale, group);
      if (kind == 2) memory.copy(p << 3, ELL << 3, 96);
    }
    ell();
    const z = rd(OUT + 3);
    if (z < near) continue;
    const o = PROJECTED + 16 * i;
    let index = i;
    if (kind <= 0) {
      // 长半轴不超过 max(a,d) + |b|。额外计入圆角描边、高档发光和抗锯齿。
      const x = rd(OUT), y = rd(OUT + 1);
      const pad = rd(p + 14) * (high != 0 ? 1.67 : 0.64) + 2;
      const r = Math.max(rd(OUT + 4), rd(OUT + 6)) + Math.abs(rd(OUT + 5)) + pad;
      if (x < -r || x > width + r || y < -r || y > height + r) index = -1 - i;
    }
    packProjection(o, flat != 0 && kind <= 0 && index >= 0);
    insert(index, z + rd(p + 13), count++);
  }
  return count;
}

// —— 贴花坐标系：decalFrame ——
// 输入 IN+0..2 = cf cu cs；输出 OUT+0..7：fc Px Py Ps a0 a1 b0 b1（fc <= 0.02 时只写 fc）
export function decal(): void {
  const Cx = rd(CAM), Cy = rd(CAM + 1), Cz = rd(CAM + 2);
  const ox = rd(ELL), oy = rd(ELL + 1), oz = rd(ELL + 2);
  const Fx = rd(ELL + 3), Fy = rd(ELL + 4), Fz = rd(ELL + 5);
  const Ux = rd(ELL + 6), Uy = rd(ELL + 7), Uz = rd(ELL + 8);
  const Sx = rd(ELL + 9), Sy = rd(ELL + 10), Sz = rd(ELL + 11);
  const cf = rd(IN), cu = rd(IN + 1), cs = rd(IN + 2);
  const px = ox + ((Fx * cf + Ux * cu) + Sx * cs) * 1.0;
  const py = oy + ((Fy * cf + Uy * cu) + Sy * cs) * 1.0;
  const pz = oz + ((Fz * cf + Uz * cu) + Sz * cs) * 1.0;
  const lf = Math.sqrt(Fx * Fx + Fy * Fy + Fz * Fz), lu = Math.sqrt(Ux * Ux + Uy * Uy + Uz * Uz), ls = Math.sqrt(Sx * Sx + Sy * Sy + Sz * Sz);
  const kf = cf / (lf * lf), ku = cu / (lu * lu), ks = cs / (ls * ls);
  let nx = (Fx * kf + Ux * ku) + Sx * ks, ny = (Fy * kf + Uy * ku) + Sy * ks, nz = (Fz * kf + Uz * ku) + Sz * ks;
  let l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l == 0) l = 1;
  nx = nx / l; ny = ny / l; nz = nz / l;
  const tx = Cx - px, ty = Cy - py, tz = Cz - pz;
  let lt = Math.sqrt(tx * tx + ty * ty + tz * tz); if (lt == 0) lt = 1;
  const fc = nx * (tx / lt) + ny * (ty / lt) + nz * (tz / lt);
  wr(OUT, fc);
  if (fc <= 0.02) return;
  // Uh = unit(U); t2 = unit(Uh - n * dot(n, Uh)); t1 = cross(n, t2)
  let lU = lu; if (lU == 0) lU = 1;
  const hx = Ux / lU, hy = Uy / lU, hz = Uz / lU;
  const dn = nx * hx + ny * hy + nz * hz;
  let ax = hx - nx * dn, ay = hy - ny * dn, az = hz - nz * dn;
  let la = Math.sqrt(ax * ax + ay * ay + az * az); if (la == 0) la = 1;
  ax = ax / la; ay = ay / la; az = az / la;
  const t1x = ny * az - nz * ay, t1y = nz * ax - nx * az, t1z = nx * ay - ny * ax;
  projTo(px, py, pz, OUT + 1);
  const s = rd(OUT + 3);
  const rx = rd(CAM + 6), ry = rd(CAM + 7), rz = rd(CAM + 8);
  const ux = rd(CAM + 9), uy = rd(CAM + 10), uz = rd(CAM + 11);
  const bx = ax * -1, by = ay * -1, bz = az * -1;
  wr(OUT + 4, (t1x * rx + t1y * ry + t1z * rz) * s);
  wr(OUT + 5, -(t1x * ux + t1y * uy + t1z * uz) * s);
  wr(OUT + 6, (bx * rx + by * ry + bz * rz) * s);
  wr(OUT + 7, -(bx * ux + by * uy + bz * uz) * s);
}

// 排序已经完成，深度区此后可记录每一批普通部件的长度。
// 每个部件压成 12 个 f64，不改投影区，轮廓和贴花仍能使用原始投影。
// 用负的类型标记常驻模型中无贴花的普通部件，超过单页空间照旧逐件提交。
export const BANDS = DEPTH;
export const PAINT = ORDER + CAPACITY;
export function packPaint(count: i32): i32 {
  if (count < 0 || count > CAPACITY) return 0;
  let first = -1, dest = PAINT;
  for (let j = 0; j < count; j++) {
    const i = i32(rd(ORDER + j));
    const cmd = COMMANDS + i * 16;
    if (i < 0 || rd(cmd + 12) <= 0 || rd(cmd + 15) >= 0) {
      wr(BANDS + j, 0); first = -1;
      continue;
    }
    if (dest + 12 > 8192) return 0;
    if (first < 0) first = j;
    wr(BANDS + first, j - first + 1);
    const o = PROJECTED + 16 * i;
    wr(dest, rd(o)); wr(dest + 1, rd(o + 1));
    wr(dest + 2, rd(o + 10)); wr(dest + 3, rd(o + 11)); wr(dest + 4, rd(o + 12));
    wr(dest + 5, rd(o + 4)); wr(dest + 6, rd(o + 5)); wr(dest + 7, rd(o + 6));
    wr(dest + 8, rd(o + 13)); wr(dest + 9, rd(o + 14));
    wr(dest + 10, rd(o + 9)); wr(dest + 11, rd(cmd + 14) * 0.8 * rd(o + 15));
    dest += 12;
  }
  return dest - PAINT;
}
