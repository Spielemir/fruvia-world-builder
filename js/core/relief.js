const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

export function boxBlur(a, W, H, r, passes = 2) {
  if (r < 1) return a;
  const tmp = new Float32Array(Math.max(W, H));
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < H; y++) line(a, y * W, 1, W, r, tmp);
    for (let x = 0; x < W; x++) line(a, x, W, H, r, tmp);
  }
  return a;
}
function line(a, o, st, n, r, tmp) {
  let sum = 0, cnt = 0;
  for (let i = 0; i < Math.min(r, n); i++) { sum += a[o + i * st]; cnt++; }
  for (let i = 0; i < n; i++) {
    if (i + r < n) { sum += a[o + (i + r) * st]; cnt++; }
    if (i - r - 1 >= 0) { sum -= a[o + (i - r - 1) * st]; cnt--; }
    tmp[i] = sum / cnt;
  }
  for (let i = 0; i < n; i++) a[o + i * st] = tmp[i];
}

export function boxExtreme(a, W, H, r, isMax) {
  const out = Float32Array.from(a), k = 2 * r + 1, N = Math.max(W, H);
  const v = new Float32Array(N), g = new Float32Array(N), h = new Float32Array(N);
  const pick = isMax ? (x, y) => (x > y ? x : y) : (x, y) => (x < y ? x : y);
  const pass = (o, st, n) => {
    for (let i = 0; i < n; i++) v[i] = out[o + i * st];
    for (let i = 0; i < n; i++) g[i] = i % k ? pick(g[i - 1], v[i]) : v[i];
    for (let i = n - 1; i >= 0; i--) h[i] = (i + 1) % k && i + 1 < n ? pick(h[i + 1], v[i]) : v[i];
    for (let i = 0; i < n; i++) {
      const lo = Math.max(0, i - r), hi = Math.min(n - 1, i + r);
      let m;
      if (Math.floor(lo / k) !== Math.floor(hi / k)) m = pick(h[lo], g[hi]);
      else if (lo % k === 0) m = g[hi];
      else if ((hi + 1) % k === 0 || hi === n - 1) m = h[lo];
      else { m = v[lo]; for (let j = lo + 1; j <= hi; j++) m = pick(m, v[j]); }
      out[o + i * st] = m;
    }
  };
  for (let y = 0; y < H; y++) pass(y * W, 1, W);
  for (let x = 0; x < W; x++) pass(x, W, H);
  return out;
}

export function pullPush(v, w, W, H) {
  if (W <= 1 && H <= 1) return;
  let full = true;
  for (let i = 0; i < w.length; i++) if (w[i] < 1) { full = false; break; }
  if (full) return;
  const W2 = Math.ceil(W / 2), H2 = Math.ceil(H / 2), v2 = new Float32Array(W2 * H2), w2 = new Float32Array(W2 * H2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, j = (y >> 1) * W2 + (x >> 1);
    v2[j] += v[i] * w[i]; w2[j] += w[i];
  }
  for (let j = 0; j < v2.length; j++) { if (w2[j] > 0) v2[j] /= w2[j]; w2[j] = Math.min(1, w2[j]); }
  pullPush(v2, w2, W2, H2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (w[i] >= 1) continue;

    const gx = Math.min(W2 - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), gy = Math.min(H2 - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
    const x0 = Math.floor(gx), y0 = Math.floor(gy), x1 = Math.min(W2 - 1, x0 + 1), y1 = Math.min(H2 - 1, y0 + 1), fx = gx - x0, fy = gy - y0;
    const up = (v2[y0 * W2 + x0] * (1 - fx) + v2[y0 * W2 + x1] * fx) * (1 - fy) + (v2[y1 * W2 + x0] * (1 - fx) + v2[y1 * W2 + x1] * fx) * fy;
    v[i] = v[i] * w[i] + up * (1 - w[i]);
  }
}

export function makeRelief(G, mask, sample, o) {
  const { W, H, c, X0, Z0 } = G, n = W * H;
  const raw = new Float32Array(n), known = new Float32Array(n);
  const vals = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!mask[i]) continue;
    const e = sample(mask[i] - 1, X0 + (x + 0.5) * c, Z0 + (y + 0.5) * c);
    if (e === e) { raw[i] = e; known[i] = 1; if ((i & 7) === 0) vals.push(e); }
  }
  if (!vals.length) return null;
  vals.sort((a, b) => a - b);
  const lo = vals[Math.floor(vals.length * 0.01)], hi = vals[Math.floor(vals.length * 0.99)];
  const k = o.s * o.k;
  for (let i = 0; i < n; i++) if (known[i]) raw[i] = (Math.max(raw[i], lo - 5) - lo) * k;

  const lab = Float32Array.from(mask), band = Math.max(2, Math.round(Math.max(32, 3 * o.demPx * o.s) / c));
  const lmin = boxExtreme(lab, W, H, band, false), lmax = boxExtreme(lab, W, H, band, true);

  let nc = 0;
  for (let i = 0; i < n; i++) if (mask[i] > nc) nc = mask[i];
  const off = new Float64Array(nc + 1);
  if (nc > 1) {
    const S = new Map();
    for (let i = 0; i < n; i++) {
      const k = mask[i];
      if (!k || !known[i] || lmin[i] === lmax[i]) continue;
      const j = lmax[i] !== k ? lmax[i] : lmin[i] !== k ? lmin[i] : 0;
      if (!j) continue;
      const key = k + ',' + j, a = S.get(key) || [0, 0];
      a[0] += raw[i]; a[1]++;
      S.set(key, a);
    }
    const E = [];
    for (const [key, [sk, ck]] of S) {
      const [k, j] = key.split(',').map(Number), b = S.get(j + ',' + k);
      if (k < j && b) E.push([k, j, sk / ck - b[0] / b[1], Math.min(ck, b[1])]);
    }
    for (let it = 0; it < 300; it++)
      for (let k = 1; k <= nc; k++) {
        let t = 0, w = 0;
        for (const [a, b, d, wt] of E) {
          if (a === k) { t += (off[b] - d) * wt; w += wt; }
          else if (b === k) { t += (off[a] + d) * wt; w += wt; }
        }
        if (w) off[k] = t / w;
      }
    const area = new Float64Array(nc + 1);
    for (let i = 0; i < n; i++) if (known[i]) area[mask[i]]++;
    let ms = 0, mw = 0;
    for (let k = 1; k <= nc; k++) { ms += off[k] * area[k]; mw += area[k]; }
    for (let k = 1; k <= nc; k++) off[k] -= mw ? ms / mw : 0;
    for (let i = 0; i < n; i++) if (known[i]) raw[i] += off[mask[i]];
  }
  for (let i = 0; i < n; i++) if (lmin[i] !== lmax[i]) known[i] = 0;
  let floor = Infinity;
  for (let i = 0; i < n; i++) if (known[i] && raw[i] < floor) floor = raw[i];
  if (floor !== Infinity && floor !== 0) for (let i = 0; i < n; i++) if (known[i]) raw[i] -= floor;
  pullPush(raw, known, W, H);

  const r0 = Math.max(1, Math.min(12, Math.round(0.6 * o.demPx * o.s * o.smooth / c)));
  boxBlur(raw, W, H, r0, 2);
  const h = raw;
  let hmin = Infinity;
  for (let i = 0; i < n; i++) if (h[i] < hmin) hmin = h[i];
  for (let i = 0; i < n; i++) h[i] -= hmin;

  const hs = boxBlur(Float32Array.from(h), W, H, Math.max(2, Math.round(24 * o.smooth / c)), 2);
  const hr = boxBlur(Float32Array.from(h), W, H, Math.max(3, Math.round(70 * o.smooth / c)), 3);

  const water = new Uint8Array(n);
  for (let i = 0; i < n; i++) water[i] = G.grid[i] === 7 ? 1 : 0;
  const wmin = boxExtreme(h, W, H, Math.max(2, Math.round(16 / c)), false);
  for (let i = 0; i < n; i++) if (water[i]) h[i] = wmin[i] - 0.5;

  const qRoad = new Float32Array(n).fill(9), qRail = new Float32Array(n).fill(9);
  const lock = new Uint8Array(n);

  const at = (A, x, z) => {
    const gx = Math.min(W - 1, Math.max(0, (x - X0) / c - 0.5)), gy = Math.min(H - 1, Math.max(0, (z - Z0) / c - 0.5));
    const x0 = Math.floor(gx), y0 = Math.floor(gy), x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), fx = gx - x0, fy = gy - y0;
    return (A[y0 * W + x0] * (1 - fx) + A[y0 * W + x1] * fx) * (1 - fy) + (A[y1 * W + x0] * (1 - fx) + A[y1 * W + x1] * fx) * fy;
  };
  const cells = (b, f) => {
    const q0 = Math.max(0, Math.floor((b[0] - X0) / c)), q1 = Math.min(W - 1, Math.floor((b[2] - X0) / c));
    const r0 = Math.max(0, Math.floor((b[1] - Z0) / c)), r1 = Math.min(H - 1, Math.floor((b[3] - Z0) / c));
    for (let y = r0; y <= r1; y++) for (let x = q0; x <= q1; x++) f(y * W + x, X0 + (x + 0.5) * c, Z0 + (y + 0.5) * c);
  };

  return {
    h, lo, hi, c,
    at: (x, z) => at(h, x, z),

    corridor(pts, hw, rail) {
      const q = rail ? qRail : qRoad, bw = Math.max(2 * c, hw, rail ? 16 : 8);
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i], b = pts[i + 1], R = hw + bw;
        const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1e-9;

        cells([Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R], (j, x, z) => {
          const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
          const v = (Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) - hw) / bw;
          if (v < q[j]) q[j] = v;
        });
      }
    },
    applyCorridors() {
      for (let i = 0; i < n; i++) {
        if (qRail[i] < 1) { const w = qRail[i] <= 0 ? 1 : 1 - smooth(qRail[i]); h[i] += (hr[i] - h[i]) * w; }
        if (qRoad[i] < 1) { const w = qRoad[i] <= 0 ? 1 : 1 - smooth(qRoad[i]); h[i] += (hs[i] - h[i]) * w; }
        if (qRoad[i] <= 0 || qRail[i] <= 0) lock[i] = 1;
      }
    },

    pad(r, margin) {
      const ex = r.hx * Math.abs(r.ux) + r.hz * Math.abs(r.uz) + margin, ez = r.hx * Math.abs(r.uz) + r.hz * Math.abs(r.ux) + margin;
      const inner = [], ring = [];
      let sum = 0, cnt = 0, mn = Infinity;
      cells([r.cx - ex, r.cz - ez, r.cx + ex, r.cz + ez], (j, x, z) => {
        const dx = x - r.cx, dz = z - r.cz, u = Math.abs(dx * r.ux + dz * r.uz) - r.hx, v = Math.abs(-dx * r.uz + dz * r.ux) - r.hz;
        const d = Math.hypot(Math.max(u, 0), Math.max(v, 0));
        if (d <= 0) { sum += h[j]; cnt++; if (h[j] < mn) mn = h[j]; if (!lock[j] && !water[j]) inner.push(j); }
        else if (d < margin && !lock[j] && !water[j]) ring.push([j, d]);
      });
      const base = cnt ? sum / cnt : at(h, r.cx, r.cz);
      for (const j of inner) { h[j] = base; lock[j] = 2; }
      for (const [j, d] of ring) h[j] += (base - h[j]) * (1 - smooth(d / margin));
      return { base, low: cnt ? Math.min(mn, base) : base };
    },

    encode() {
      const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
      let mn = Infinity, mx = -Infinity;
      for (let i = 0; i < n; i++) { if (h[i] < mn) mn = h[i]; if (h[i] > mx) mx = h[i]; }
      const U = Math.max(0.05, (mx - mn) / 4095), out = new Array(H);
      let rock = 0;
      for (let y = 0; y < H; y++) {
        let row = '';
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          let code = G.grid[i];
          if (code === 1 || code === 2 || code === 3 || code === 8 || code === 10) {
            const gx = (h[y * W + Math.min(W - 1, x + 1)] - h[y * W + Math.max(0, x - 1)]) / (2 * c);
            const gz = (h[Math.min(H - 1, y + 1) * W + x] - h[Math.max(0, y - 1) * W + x]) / (2 * c);
            if (gx * gx + gz * gz > 0.8 && !lock[i]) { code = G.grid[i] = 11; rock++; }
          }
          const q = Math.round((h[i] - mn) / U);
          row += A[code] + A[q >> 6] + A[q & 63];
        }
        out[y] = row;
      }
      return { rows: out, Y0: mn, U, top: mx, rock };
    },
  };
}
