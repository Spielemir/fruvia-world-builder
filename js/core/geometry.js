export function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  for (let i = p.length - 1; i >= 0; i--) {
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p[i]) <= 0) up.pop();
    up.push(p[i]);
  }
  lo.pop(); up.pop();
  return lo.concat(up);
}

export function obb(pts) {
  const h = hull(pts);
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-9) continue;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const q of h) {
      const pu = q[0] * ux + q[1] * uz, pv = -q[0] * uz + q[1] * ux;
      if (pu < u0) u0 = pu; if (pu > u1) u1 = pu; if (pv < v0) v0 = pv; if (pv > v1) v1 = pv;
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = { area, ux, uz, u0, u1, v0, v1 };
  }
  if (!best) return null;
  const { ux, uz, u0, u1, v0, v1 } = best;
  const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
  const r = { cx: mu * ux - mv * uz, cz: mu * uz + mv * ux, hx: (u1 - u0) / 2, hz: (v1 - v0) / 2, ux, uz };
  if (r.hz > r.hx) { [r.hx, r.hz] = [r.hz, r.hx]; r.ux = -uz; r.uz = ux; }
  return r;
}

export function bounds(pts) {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, z] of pts) { if (x < b[0]) b[0] = x; if (z < b[1]) b[1] = z; if (x > b[2]) b[2] = x; if (z > b[3]) b[3] = z; }
  return b;
}

export function rectBox(r) {
  const ex = r.hx * Math.abs(r.ux) + r.hz * Math.abs(r.uz), ez = r.hx * Math.abs(r.uz) + r.hz * Math.abs(r.ux);
  return [r.cx - ex, r.cz - ez, r.cx + ex, r.cz + ez];
}

export function inRect(x, z, r) {
  const dx = x - r.cx, dz = z - r.cz;
  return Math.abs(dx * r.ux + dz * r.uz) <= r.hx && Math.abs(-dx * r.uz + dz * r.ux) <= r.hz;
}

export function inPoly(x, z, pts) {
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins;
  }
  return ins;
}
export function inRings(x, z, rings) { let n = 0; for (const r of rings) if (inPoly(x, z, r)) n++; return n % 2 === 1; }

export function overlap(A, B, tol = 0) {
  const dx = B.cx - A.cx, dz = B.cz - A.cz;
  for (const [nx, nz] of [[A.ux, A.uz], [-A.uz, A.ux], [B.ux, B.uz], [-B.uz, B.ux]]) {
    const ra = A.hx * Math.abs(nx * A.ux + nz * A.uz) + A.hz * Math.abs(-nx * A.uz + nz * A.ux);
    const rb = B.hx * Math.abs(nx * B.ux + nz * B.uz) + B.hz * Math.abs(-nx * B.uz + nz * B.ux);
    if (Math.abs(dx * nx + dz * nz) >= ra + rb - tol) return false;
  }
  return true;
}

export function segDist(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
  const t = L2 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L2)) : 0;
  const x = a[0] + t * dx, z = a[1] + t * dz;
  return [Math.hypot(px - x, pz - z), x, z];
}

export function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop();
    let md = 0, mi = -1;
    for (let i = i0 + 1; i < i1; i++) {
      const d = segDist(pts[i][0], pts[i][1], pts[i0], pts[i1])[0];
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep[mi] = 1; stack.push([i0, mi], [mi, i1]); }
  }
  return pts.filter((_, i) => keep[i]);
}

export function segT(a, b, p, q) {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = q[0] - p[0], sz = q[1] - p[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return -1;
  const t = ((p[0] - a[0]) * sz - (p[1] - a[1]) * sx) / den;
  const u = ((p[0] - a[0]) * rz - (p[1] - a[1]) * rx) / den;
  return u >= 0 && u <= 1 ? t : -1;
}

export function splitByZones(pts, zones) {
  const out = [];
  let cur = null;
  const inside = (x, z) => zones.some(zn => x >= zn.box[0] && x <= zn.box[2] && z >= zn.box[1] && z <= zn.box[3] && inPoly(x, z, zn.ring));
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], ts = [0, 1];
    const sb = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    for (const zn of zones) {
      if (sb[2] < zn.box[0] || sb[0] > zn.box[2] || sb[3] < zn.box[1] || sb[1] > zn.box[3]) continue;
      const R = zn.ring;
      for (let k = 0; k < R.length; k++) {
        const t = segT(a, b, R[k], R[(k + 1) % R.length]);
        if (t > 0 && t < 1) ts.push(t);
      }
    }
    ts.sort((p, q) => p - q);
    for (let k = 0; k + 1 < ts.length; k++) {
      const t0 = ts[k], t1 = ts[k + 1];
      if (t1 - t0 < 1e-9) continue;
      const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const m = at((t0 + t1) / 2), ins = inside(m[0], m[1]);
      if (!cur || cur.inside !== ins) { cur = { inside: ins, pts: [at(t0)] }; out.push(cur); }
      cur.pts.push(at(t1));
    }
  }
  return out;
}

export function stitch(lines) {
  const key = p => p[0].toFixed(2) + ',' + p[1].toFixed(2);
  const open = lines.map(l => l.slice()), rings = [];
  while (open.length) {
    let cur = open.pop();
    for (let guard = 0; guard < 5000 && key(cur[0]) !== key(cur[cur.length - 1]); guard++) {
      const end = key(cur[cur.length - 1]);
      const i = open.findIndex(l => key(l[0]) === end || key(l[l.length - 1]) === end);
      if (i < 0) break;
      let l = open.splice(i, 1)[0];
      if (key(l[0]) !== end) l = l.reverse();
      cur = cur.concat(l.slice(1));
    }
    if (cur.length >= 4) rings.push(cur);
  }
  return rings;
}

export function chaikin(pts, it) {
  for (let k = 0; k < it && pts.length >= 3; k++) {
    const out = [pts[0]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      if (i > 0) out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      if (i + 2 < pts.length) out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
}

export function offsetLine(pts, d) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[Math.min(pts.length - 1, i + 1)];
    const n = (p, q) => { const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz); return L > 1e-9 ? [-dz / L, dx / L] : null; };
    const n1 = n(a, b) || n(b, c), n2 = n(b, c) || n1;
    let nx = n1[0] + n2[0], nz = n1[1] + n2[1];
    const L = Math.hypot(nx, nz);
    if (L < 1e-9) { nx = n1[0]; nz = n1[1]; } else { nx /= L; nz /= L; }
    const k = d / Math.max(nx * n1[0] + nz * n1[1], 0.35);
    out.push([b[0] + nx * k, b[1] + nz * k]);
  }
  return out;
}

export function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }

export class Grid {
  constructor(cell) { this.c = cell; this.m = new Map(); }
  each(b, f) {
    const c = this.c;
    for (let i = Math.floor(b[0] / c); i <= Math.floor(b[2] / c); i++)
      for (let j = Math.floor(b[1] / c); j <= Math.floor(b[3] / c); j++) f(i + ',' + j);
  }
  add(item, b) { this.each(b, k => { if (!this.m.has(k)) this.m.set(k, []); this.m.get(k).push(item); }); }
  query(b) {
    const out = new Set();
    this.each(b, k => { const a = this.m.get(k); if (a) for (const it of a) out.add(it); });
    return out;
  }
}

export function mergeLines(lines, tol = 0.5) {
  const key = p => Math.round(p[0] / tol) + ',' + Math.round(p[1] / tol);
  const at = new Map(), used = new Uint8Array(lines.length);
  lines.forEach((l, i) => { for (const p of [l[0], l[l.length - 1]]) { const k = key(p); if (!at.has(k)) at.set(k, []); at.get(k).push(i); } });
  const grow = cur => {
    for (;;) {
      const e = cur[cur.length - 1], f = cur[cur.length - 2], dx = e[0] - f[0], dz = e[1] - f[1], L = Math.hypot(dx, dz) || 1;
      let best = -1, bd = -2, rev = false;
      for (const j of at.get(key(e)) || []) {
        if (used[j]) continue;
        const l = lines[j], r = key(l[0]) !== key(e), a = r ? l[l.length - 1] : l[0], b = r ? l[l.length - 2] : l[1];
        const ux = b[0] - a[0], uz = b[1] - a[1], d = (ux * dx + uz * dz) / ((Math.hypot(ux, uz) || 1) * L);
        if (d > bd) { bd = d; best = j; rev = r; }
      }
      if (best < 0 || bd < -0.2) return cur;
      used[best] = 1;
      const l = rev ? lines[best].slice().reverse() : lines[best];
      cur = cur.concat(l.slice(1));
    }
  };
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (used[i] || lines[i].length < 2) continue;
    used[i] = 1;
    out.push(grow(grow(lines[i].slice()).reverse()));
  }
  return out;
}
