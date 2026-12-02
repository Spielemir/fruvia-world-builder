import { STUDS_PER_M } from './config.js?v=2.0';
import { bounds, inPoly, segDist, segT } from './geometry.js?v=2.0';

export function autoRules(N) {
  return { paths: N < 1.5, service: N < 2.5, garages: N < 2, minArea: Math.round(15 * N * N) };
}

export function zonesToMetres(project, lat0, lon0) {
  const kx = Math.cos(lat0 * Math.PI / 180) * 111320, kz = 110574;
  return project.zones.map(z => {
    const ring = z.pts.map(([lat, lng]) => [(lng - lon0) * kx, -(lat - lat0) * kz]);
    return { ring, box: bounds(ring) };
  });
}

function ringsClash(A, B, gap) {
  if (inPoly(B[0][0], B[0][1], A) || inPoly(A[0][0], A[0][1], B)) return true;
  for (let i = 0; i < A.length; i++) {
    const a1 = A[i], a2 = A[(i + 1) % A.length];
    for (let j = 0; j < B.length; j++) {
      const b1 = B[j], b2 = B[(j + 1) % B.length];
      const t = segT(a1, a2, b1, b2);
      if (t >= 0 && t <= 1) return true;
      if (gap > 0 && (segDist(a1[0], a1[1], b1, b2)[0] < gap || segDist(a2[0], a2[1], b1, b2)[0] < gap ||
                      segDist(b1[0], b1[1], a1, a2)[0] < gap || segDist(b2[0], b2[1], a1, a2)[0] < gap)) return true;
    }
  }
  return false;
}
const ringArea = R => { let a = 0; for (let i = 0, j = R.length - 1; i < R.length; j = i++) a += R[j][0] * R[i][1] - R[i][0] * R[j][1]; return Math.abs(a / 2); };
const ringCen = R => {
  let a = 0, x = 0, z = 0;
  for (let i = 0, j = R.length - 1; i < R.length; j = i++) {
    const f = R[j][0] * R[i][1] - R[i][0] * R[j][1];
    a += f; x += (R[j][0] + R[i][0]) * f; z += (R[j][1] + R[i][1]) * f;
  }
  return Math.abs(a) < 1e-9 ? [R[0][0], R[0][1]] : [x / (3 * a), z / (3 * a)];
};

function hullArea(P) {
  P = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = pts => { const h = []; for (const p of pts) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  return ringArea(half(P).concat(half(P.reverse())));
}

export function makeLayout(zones, s, seam = 0, links = [], mode = 'center') {
  const n = zones.length, gap = Math.max(0, seam) / s + 0.5;
  const par = zones.map((_, i) => i);
  const find = i => par[i] === i ? i : (par[i] = find(par[i]));
  const boxNear = (a, b, d) => a[0] - d <= b[2] && b[0] - d <= a[2] && a[1] - d <= b[3] && b[1] - d <= a[3];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (boxNear(zones[i].box, zones[j].box, 30) && ringsClash(zones[i].ring, zones[j].ring, 30)) par[find(i)] = find(j);
  const byRoot = new Map();
  zones.forEach((z, i) => { const r = find(i); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(i); });
  const cl = [...byRoot.values()].map((ids, idx) => {
    const box = bounds(ids.flatMap(i => zones[i].ring)), rc = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    let area = 0, cx = 0, cz = 0, thick = Infinity;
    for (const i of ids) {
      const R = zones[i].ring, a = ringArea(R), c = ringCen(R);
      let per = 0;
      for (let k = 0; k < R.length; k++) per += Math.hypot(R[(k + 1) % R.length][0] - R[k][0], R[(k + 1) % R.length][1] - R[k][1]);
      area += a; cx += c[0] * a; cz += c[1] * a;
      thick = Math.min(thick, 2 * a / (per || 1));
    }
    const cen = area ? [cx / area - rc[0], cz / area - rc[1]] : [0, 0];
    return { idx, ids, box, rc, cen, area: area || 1, thick, rings: ids.map(i => zones[i].ring.map(p => [p[0] - rc[0], p[1] - rc[1]])) };
  });
  const zc = [];
  cl.forEach((c, ci) => c.ids.forEach(i => { zc[i] = ci; }));
  const L = links.map(k => ({ a: zc[k.za], b: zc[k.zb], w: k.w, da: k.da || [0, 0], db: k.db || [0, 0],
    pa: [k.pa[0] - cl[zc[k.za]].rc[0], k.pa[1] - cl[zc[k.za]].rc[1]], pb: [k.pb[0] - cl[zc[k.zb]].rc[0], k.pb[1] - cl[zc[k.zb]].rc[1]] }))
    .filter(k => k.a !== k.b);
  for (const c of cl) c.links = L.filter(k => k.a === c.idx || k.b === c.idx);

  const A = cl.reduce((t, c) => t + c.area, 0);
  const real = c => [c.rc[0] + c.cen[0], c.rc[1] + c.cen[1]];
  const C = cl.reduce((t, c) => [t[0] + real(c)[0] * c.area / A, t[1] + real(c)[1] * c.area / A], [0, 0]);
  const h = Math.max(2, Math.min(...cl.map(c => c.thick)) / 2);
  const M = Math.max(100, 0.25 * Math.sqrt(A)), LAM = 0.7, GEO = 0.6;
  for (const c of cl) {
    const r = real(c), d = Math.hypot(r[0] - C[0], r[1] - C[1]);
    c.u = d > 1e-6 ? [(r[0] - C[0]) / d, (r[1] - C[1]) / d] : [0, 0];
  }

  const mk = (th, pc) => ({ th, cos: Math.cos(th), sin: Math.sin(th), pc });
  const T = (pl, p) => [p[0] * pl.cos - p[1] * pl.sin + pl.pc[0], p[0] * pl.sin + p[1] * pl.cos + pl.pc[1]];
  const set = (c, pl) => { c.pl = pl; c.wr = c.rings.map(r => r.map(p => T(pl, p))); c.bb = bounds(c.wr.flat()); };
  let act = [];
  const clash = (c, pl) => {
    const mine = c.rings.map(r => r.map(p => T(pl, p))), bb = bounds(mine.flat());
    for (const o of act) {
      if (o === c || !boxNear(bb, o.bb, gap)) continue;
      for (const R of o.wr) for (const B of mine) if (ringsClash(R, B, gap)) return true;
    }
    return false;
  };
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const linkCost = (c, pl) => {
    let t = 0, w = 0;
    for (const k of c.links) {
      const mine = k.a === c.idx, o = cl[mine ? k.b : k.a];
      if (!act.includes(o)) continue;
      t += k.w * Math.min(dist(T(pl, mine ? k.pa : k.pb), T(o.pl, mine ? k.pb : k.pa)), M);
      w += k.w;
    }
    return w ? t / w : 0;
  };
  const E = (c, pl) => {
    const w = T(pl, c.cen), x = w[0] - C[0], z = w[1] - C[1], along = x * c.u[0] + z * c.u[1];
    const off = along > 0 ? Math.abs(x * c.u[1] - z * c.u[0]) : Math.hypot(x, z);
    return Math.hypot(x, z) + GEO * off + LAM * linkCost(c, pl);
  };
  const Etot = () => act.reduce((t, c) => t + E(c, c.pl) * c.area, 0) / A;
  const near = () => act.slice().sort((a, b) => dist(T(a.pl, a.cen), C) - dist(T(b.pl, b.cen), C));

  const approach = (c, to = C) => {
    const p0 = c.pl, w0 = T(p0, c.cen), d = dist(w0, to), u = d > 1e-6 ? [(to[0] - w0[0]) / d, (to[1] - w0[1]) / d] : [1, 0];
    const at = t => mk(p0.th, [p0.pc[0] + u[0] * t, p0.pc[1] + u[1] * t]);
    let t = 0, hit = -1;
    for (let k = 0; k < 1e4 && clash(c, at(t)); k++) t -= h;
    while (t < d) {
      const t2 = Math.min(d, t + h);
      if (clash(c, at(t2))) { hit = t2; break; }
      t = t2;
    }
    if (hit >= 0) for (let k = 0; k < 10; k++) { const m = (t + hit) / 2; if (clash(c, at(m))) hit = m; else t = m; }
    set(c, at(t));
    act.push(c);
  };
  const DIRS = Array.from({ length: 16 }, (_, k) => [Math.cos(k * Math.PI / 8), Math.sin(k * Math.PI / 8)]);
  const settle = c => {
    let moved = false;
    for (let st = Math.min(64, 4 * h); st >= 0.5; st /= 2)
      for (let it = 0; it < 100; it++) {
        let best = null, be = E(c, c.pl) - 0.01;
        for (const d of DIRS) {
          const pl = mk(c.pl.th, [c.pl.pc[0] + d[0] * st, c.pl.pc[1] + d[1] * st]), e = E(c, pl);
          if (e < be && !clash(c, pl)) { be = e; best = pl; }
        }
        if (!best) break;
        set(c, best);
        moved = true;
      }
    return moved;
  };
  const settleAll = () => {
    for (let pass = 0; pass < 8; pass++) {
      let any = false;
      for (const c of near()) any = settle(c) || any;
      if (!any) break;
    }
  };
  const score = () => hullArea(act.flatMap(c => c.wr.flat())) / A + 0.5 * Etot() / Math.sqrt(A);

  if (mode === 'chain' && cl.length > 1) chain();
  else {
    const byDist = cl.slice().sort((a, b) => dist(real(a), C) - dist(real(b), C));
    const byArea = cl.slice().sort((a, b) => b.area - a.area);
    let win = null;
    for (const order of [byDist, byArea]) {
      act = [];
      for (const c of cl) set(c, mk(0, c.rc));
      for (const c of order) approach(c);
      settleAll();
      const sc = score();
      if (!win || sc < win.sc) win = { sc, poses: cl.map(c => c.pl) };
    }
    cl.forEach((c, i) => set(c, win.poses[i]));
  }

  function chain() {
    act = [];
    const order = cl.slice().sort((a, b) => Math.min(...a.ids) - Math.min(...b.ids));
    const rot = (v, th) => [v[0] * Math.cos(th) - v[1] * Math.sin(th), v[0] * Math.sin(th) + v[1] * Math.cos(th)];
    const ang = v => Math.atan2(v[1], v[0]);
    set(order[0], mk(0, order[0].rc));
    act.push(order[0]);
    for (let k = 1; k < order.length; k++) {
      const c = order[k], prev = order[k - 1];

      let best = null;
      for (const l of L) {
        const mine = l.a === c.idx ? 'a' : l.b === c.idx ? 'b' : null;
        if (!mine) continue;
        const o = cl[mine === 'a' ? l.b : l.a];
        if (!act.includes(o)) continue;
        const sc = (o === prev ? 10 : 0) + l.w;
        if (!best || sc > best.sc) best = { sc, l, o, mine };
      }
      if (best) {
        const { l, o, mine } = best;
        const pm = mine === 'a' ? l.pa : l.pb, dm = mine === 'a' ? l.da : l.db;
        const po = mine === 'a' ? l.pb : l.pa, dO = mine === 'a' ? l.db : l.da;
        const th = o.pl.th + ang(dO) + Math.PI - ang(dm);
        const exitW = T(o.pl, po), out = rot(dO, o.pl.th), pmR = rot(pm, th);
        const at = g => mk(th, [exitW[0] + out[0] * g - pmR[0], exitW[1] + out[1] * g - pmR[1]]);
        let g = gap;
        if (clash(c, at(g))) {
          let lo = g;
          for (let it = 0; it < 4000 && clash(c, at(g)); it++) { lo = g; g += h; }
          for (let it = 0; it < 14; it++) { const m = (lo + g) / 2; if (clash(c, at(m))) lo = m; else g = m; }
        }
        set(c, at(g));
      } else {

        const th = prev.pl.th, rp = real(prev), r = real(c), d = dist(rp, r) || 1;
        const u = rot([(r[0] - rp[0]) / d, (r[1] - rp[1]) / d], th), base = T(prev.pl, prev.cen);
        const far = Math.sqrt(prev.area) + Math.sqrt(c.area) + 4 * (prev.thick + c.thick) + 1000, cen = rot(c.cen, th);
        set(c, mk(th, [base[0] + u[0] * far - cen[0], base[1] + u[1] * far - cen[1]]));
        approach(c, base);
        continue;
      }
      act.push(c);
    }
  }

  const bb = bounds(cl.flatMap(c => c.wr.flat()));
  const cx = (bb[0] + bb[2]) / 2, cz = (bb[1] + bb[3]) / 2, m = 20;
  for (const c of cl) {
    Object.assign(c, { pc: [(c.pl.pc[0] - cx) * s, (c.pl.pc[1] - cz) * s], th: c.pl.th, cos: c.pl.cos, sin: c.pl.sin });
    delete c.wr; delete c.bb; delete c.pl; delete c.links;
  }
  return { cl, zc, sizeX: (bb[2] - bb[0]) * s + 2 * m, sizeZ: (bb[3] - bb[1]) * s + 2 * m };
}

export function autoScale(zones, o, links = []) {
  const L = makeLayout(zones, STUDS_PER_M, o.seam || 0, links, o.layout), size = Math.max(L.sizeX, L.sizeZ) - 40;
  const N = Math.ceil(Math.max(1, size / Math.max(o.maxSize - 40, 100)) * 4) / 4;
  return Math.min(N, 5);
}
