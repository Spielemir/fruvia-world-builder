// Крок 2: масштаб, генералізація й компонування зон без проміжків.
import { STUDS_PER_M } from './config.js';
import { bounds } from './geometry.js';

export function autoRules(N) {   // генералізація: що прибирати на дрібному масштабі
  return { paths: N < 1.5, service: N < 2.5, garages: N < 2, minArea: Math.round(15 * N * N) };
}

export function zonesToMetres(project, lat0, lon0) {
  const kx = Math.cos(lat0 * Math.PI / 180) * 111320, kz = 110574;
  return project.zones.map(z => {
    const ring = z.pts.map(([lat, lng]) => [(lng - lon0) * kx, -(lat - lat0) * kz]);
    return { ring, box: bounds(ring) };
  });
}

// Зони, що торкаються, — один кластер. Найбільший кластер — у центр, решту підсуваємо
// до найближчого вже поставленого по прямій між ними, поки між рамками не лишиться gap studs.
export function makeLayout(zones, s, gap) {
  const n = zones.length, par = zones.map((_, i) => i);
  const find = i => par[i] === i ? i : (par[i] = find(par[i]));
  const near = (a, b) => a[0] - 30 <= b[2] && b[0] - 30 <= a[2] && a[1] - 30 <= b[3] && b[1] - 30 <= a[3];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) if (near(zones[i].box, zones[j].box)) par[find(i)] = find(j);
  const byRoot = new Map();
  zones.forEach((z, i) => { const r = find(i); if (!byRoot.has(r)) byRoot.set(r, []); byRoot.get(r).push(i); });
  const cl = [...byRoot.values()].map(ids => {
    const box = bounds(ids.flatMap(i => [[zones[i].box[0], zones[i].box[1]], [zones[i].box[2], zones[i].box[3]]]));
    return { ids, box, rc: [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], w: (box[2] - box[0]) * s, h: (box[3] - box[1]) * s };
  });
  cl.sort((a, b) => b.w * b.h - a.w * a.h);
  const sep = (a, pa, b, pb) => Math.abs(pa[0] - pb[0]) - (a.w + b.w) / 2 >= gap - 1e-6 ||
                                Math.abs(pa[1] - pb[1]) - (a.h + b.h) / 2 >= gap - 1e-6;
  const placed = [];
  for (const c of cl) {
    if (!placed.length) { c.pc = [0, 0]; placed.push(c); continue; }
    let anc = placed[0], bd = Infinity;
    for (const p of placed) { const d = Math.hypot(p.rc[0] - c.rc[0], p.rc[1] - c.rc[1]); if (d < bd) { bd = d; anc = p; } }
    const off = [(c.rc[0] - anc.rc[0]) * s, (c.rc[1] - anc.rc[1]) * s];
    c.pc = null;
    for (let t = 0; t <= 30 && !c.pc; t += 0.01) {
      const q = [anc.pc[0] + off[0] * t, anc.pc[1] + off[1] * t];
      if (placed.every(p => sep(c, q, p, p.pc))) c.pc = q;
    }
    if (!c.pc) c.pc = [anc.pc[0] + off[0], anc.pc[1] + off[1]];
    placed.push(c);
  }
  const bb = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of cl) {
    bb[0] = Math.min(bb[0], c.pc[0] - c.w / 2); bb[1] = Math.min(bb[1], c.pc[1] - c.h / 2);
    bb[2] = Math.max(bb[2], c.pc[0] + c.w / 2); bb[3] = Math.max(bb[3], c.pc[1] + c.h / 2);
  }
  const cx = (bb[0] + bb[2]) / 2, cz = (bb[1] + bb[3]) / 2, m = 20;
  for (const c of cl) { c.pc[0] -= cx; c.pc[1] -= cz; }
  const zc = [];
  cl.forEach((c, ci) => c.ids.forEach(i => { zc[i] = ci; }));
  return { cl, zc, sizeX: bb[2] - bb[0] + 2 * m, sizeZ: bb[3] - bb[1] + 2 * m };
}

export function autoScale(zones, o) {   // найменше стиснення, при якому мапа влазить у maxSize
  for (let N = 1; N <= 5; N += 0.25) {
    const L = makeLayout(zones, STUDS_PER_M / N, o.gap);
    if (Math.max(L.sizeX, L.sizeZ) <= o.maxSize) return N;
  }
  return 5;
}
