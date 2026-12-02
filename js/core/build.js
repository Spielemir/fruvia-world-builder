import { CATS, CONNECTOR, COVER, COVER_ORDER, hasWalk, MAT, RAIL_STYLE, ROAD, STUDS_PER_M, UNPAVED, WATER_W } from './config.js?v=2.0';
import { bounds, chaikin, Grid, inPoly, inRect, mergeLines, obb, offsetLine, overlap, polyLen, rectBox, segDist, simplify, splitByZones } from './geometry.js?v=2.0';
import { autoRules, autoScale, makeLayout, zonesToMetres } from './layout.js?v=2.0';
import { fillLine, fillRings, meshRects } from './raster.js?v=2.0';
import { makeRelief } from './relief.js?v=2.0';
import { TERRAIN_LUA, TERRAIN_RELIEF_LUA } from './rbxmx.js?v=2.0';

export function roadSpec(t, kind, defL, o) {
  let lanes = parseInt(t.lanes);
  if (!(lanes > 0)) lanes = t.oneway === 'yes' && defL >= 2 ? Math.max(1, defL / 2) : defL;
  lanes = Math.min(lanes, 6);
  const isPath = kind === 'path', unpaved = kind === 'track' || UNPAVED.test(t.surface || '');
  const w = isPath ? (t.highway === 'pedestrian' ? 2 * o.laneW : Math.max(4, 0.6 * o.laneW))
          : unpaved ? Math.max(6, 0.9 * o.laneW * Math.min(lanes, 2)) : lanes * o.laneW;
  const walk = !isPath && !unpaved && hasWalk(t, kind, o.sidewalks) ? o.sideW : 0;
  return { isPath, unpaved, w, walk };
}

export function buildCity(D, project, o, dem = null) {
  const zones = zonesToMetres(project, D.lat0, D.lon0);
  if (!zones.length) throw new Error('немає жодної зони');
  const P = ([lat, lng]) => [(lng - D.lon0) * D.kx, -(lat - D.lat0) * D.kz];
  const unit = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]; };
  const edgeZone = p => {
    let best = -1, bd = 2;
    zones.forEach((zn, i) => {
      if (p[0] < zn.box[0] - 2 || p[0] > zn.box[2] + 2 || p[1] < zn.box[1] - 2 || p[1] > zn.box[3] + 2) return;
      const R = zn.ring;
      for (let k = 0; k < R.length; k++) {
        const d = segDist(p[0], p[1], R[k], R[(k + 1) % R.length])[0];
        if (d < bd) { bd = d; best = i; }
      }
    });
    return best;
  };

  const links = [];
  const dirOut = q => {
    let k = 1;
    while (k + 1 < q.length && Math.hypot(q[k][0] - q[0][0], q[k][1] - q[0][1]) < 80) k++;
    return unit(q[0], q[k]);
  };
  const addLinks = (pts, w) => {
    for (const pc of splitByZones(pts, zones)) {
      const q = pc.pts;
      if (pc.inside || q.length < 2) continue;
      const za = edgeZone(q[0]), zb = edgeZone(q[q.length - 1]);
      if (za >= 0 && zb >= 0 && za !== zb)
        links.push({ za, zb, pa: q[0], pb: q[q.length - 1], da: dirOut(q), db: dirOut(q.slice().reverse()), w });
    }
  };

  if (o.layers.roads) {
    for (const l of mergeLines(D.roads.filter(r => CONNECTOR.has(r.t.highway) && ROAD[r.t.highway][1] === 'major').map(r => r.pts))) addLinks(l, 2);
    for (const l of mergeLines(D.roads.filter(r => CONNECTOR.has(r.t.highway) && ROAD[r.t.highway][1] !== 'major').map(r => r.pts))) addLinks(l, 1);
  }
  if (o.layers.rails) for (const l of mergeLines(D.rails.filter(r => r.kind === 'main' || r.kind === 'light').map(r => r.pts))) addLinks(l, 3);

  const N = o.scale === 'auto' ? autoScale(zones, o, links) : o.scale;
  const s = STUDS_PER_M / N;
  const LO = makeLayout(zones, s, o.seam || 0, links, o.layout), cl = LO.cl, zc = LO.zc;
  const Wc = (p, ci) => {
    const c = cl[ci], x = p[0] - c.rc[0], z = p[1] - c.rc[1];
    return [(x * c.cos - z * c.sin) * s + c.pc[0], (x * c.sin + z * c.cos) * s + c.pc[1]];
  };
  const Wd = (ux, uz, ci) => [ux * cl[ci].cos - uz * cl[ci].sin, ux * cl[ci].sin + uz * cl[ci].cos];
  const Wi = (x, z, ci) => {
    const c = cl[ci], dx = (x - c.pc[0]) / s, dz = (z - c.pc[1]) / s;
    return [dx * c.cos + dz * c.sin + c.rc[0], -dx * c.sin + dz * c.cos + c.rc[1]];
  };
  const ringsW = zones.map((zn, i) => zn.ring.map(p => Wc(p, zc[i])));
  const boxW = ringsW.map(bounds);
  const inZones = (x, z) => ringsW.some((R, i) => x >= boxW[i][0] && x <= boxW[i][2] && z >= boxW[i][1] && z <= boxW[i][3] && inPoly(x, z, R));
  const zoneOf = p => {
    for (let i = 0; i < zones.length; i++) {
      const zn = zones[i];
      if (p[0] >= zn.box[0] && p[0] <= zn.box[2] && p[1] >= zn.box[1] && p[1] <= zn.box[3] && inPoly(p[0], p[1], zn.ring)) return i;
    }
    return -1;
  };
  const mapPoint = p => { const z = zoneOf(p); return z < 0 ? null : Wc(p, zc[z]); };
  const edgeCluster = p => {
    let best = -1, bd = 2;
    zones.forEach((zn, i) => {
      if (p[0] < zn.box[0] - 2 || p[0] > zn.box[2] + 2 || p[1] < zn.box[1] - 2 || p[1] > zn.box[3] + 2) return;
      const R = zn.ring;
      for (let k = 0; k < R.length; k++) {
        const d = segDist(p[0], p[1], R[k], R[(k + 1) % R.length])[0];
        if (d < bd) { bd = d; best = zc[i]; }
      }
    });
    return best;
  };

  const mapLine = pts => {
    const out = [], pcs = splitByZones(pts, zones), joined = new Set(), key = p => Math.round(p[0] * 2) + ',' + Math.round(p[1] * 2);
    for (const pc of pcs) {
      const q = pc.pts;
      if (pc.inside || q.length < 2 || polyLen(q) > 60) continue;
      const za = edgeZone(q[0]), zb = edgeZone(q[q.length - 1]);
      if (za < 0 || zb < 0 || zc[za] !== zc[zb] || q.slice(1).some((p, i) => inZones(...Wc([(p[0] + q[i][0]) / 2, (p[1] + q[i][1]) / 2], zc[za])))) continue;
      pc.bridge = zc[za];
      joined.add(key(q[0])); joined.add(key(q[q.length - 1]));
    }
    for (const pc of pcs) {
      const q = pc.pts;
      if ((!pc.inside && pc.bridge === undefined) || q.length < 2) continue;
      const zi = pc.inside ? zoneOf([(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2]) : -1;
      const ci = pc.bridge !== undefined ? pc.bridge : zi >= 0 ? zc[zi] : edgeCluster(q[0]);
      if (ci < 0) continue;
      const line = q.map(p => Wc(p, ci)), end = p => !joined.has(key(p)) && edgeCluster(p) >= 0 ? p : null;
      line.ci = ci;
      line.edge = [end(q[0]), end(q[q.length - 1])];
      out.push(line);
    }
    return out;
  };

  const acrossGap = (p, q, inMax) => {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(2, Math.ceil(d / 6));
    let inside = 0;
    for (let k = 1; k < n; k++) if (inZones(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n)) inside += d / n;
    return inside <= inMax;
  };

  const seamRoads = (segs, others, spec) => {
    const w = spec.w, tol = (o.seam || 0) + 0.5 * s + 3, wide = Math.max(tol, 6 * w), step = 4;
    const eg = new Grid(64);
    ringsW.forEach((R, i) => R.forEach((a, k) => { const b = R[(k + 1) % R.length]; eg.add({ a, b, ci: zc[i] }, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]); }));
    const lg = new Grid(64);
    for (const g of segs.concat(others)) for (let i = 0; i + 1 < g.line.length; i++) {
      const a = g.line[i], b = g.line[i + 1];
      lg.add({ a, b, w: g.w || 0 }, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
    }
    const ends = [];
    for (const g of segs) { const L = g.line; if (L.edge && L.edge[0]) ends.push(L[0]); if (L.edge && L.edge[1]) ends.push(L[L.length - 1]); }

    const touch = (p, ci, u) => {
      let best = null;
      for (const e of eg.query([p[0] - wide, p[1] - wide, p[0] + wide, p[1] + wide])) {
        if (e.ci <= ci) continue;
        const [d, x, z] = segDist(p[0], p[1], e.a, e.b);
        if (d > wide || (best && d >= best.d)) continue;
        if (d > tol && Math.abs((x - p[0]) * u[0] + (z - p[1]) * u[1]) / d > 0.7) continue;
        best = { d, q: [x, z], cj: e.ci };
      }
      return best;
    };
    const runs = [];
    ringsW.forEach((R, i) => {
      const ci = zc[i];
      const dirOf = k => { const a = R[k], b = R[(k + 1) % R.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
      let k0 = R.findIndex((p, k) => !touch(p, ci, dirOf(k)));
      if (k0 < 0) k0 = 0;
      let cur = null;
      const flush = () => { if (cur && cur.pts.length > 1) runs.push(cur); cur = null; };
      for (let kk = 0; kk < R.length; kk++) {
        const k = (k0 + kk) % R.length, a = R[k], b = R[(k + 1) % R.length], u = dirOf(k);
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
        for (let q = 0; q < n; q++) {
          const p = [a[0] + (b[0] - a[0]) * q / n, a[1] + (b[1] - a[1]) * q / n], t = touch(p, ci, u);
          if (!t || (cur && cur.cj !== t.cj)) flush();
          if (!t) continue;
          cur = cur || { cj: t.cj, pts: [], h: [] };
          cur.pts.push([(p[0] + t.q[0]) / 2, (p[1] + t.q[1]) / 2]);
          cur.h.push(t.d / 2);
        }
      }
      flush();
    });
    const out = [];
    for (const run of runs) {
      const P = run.pts, free = P.map((p, k) => {
        const q = P[Math.min(k + 1, P.length - 1)], r = P[Math.max(k - 1, 0)], L = Math.hypot(q[0] - r[0], q[1] - r[1]) || 1, t = [(q[0] - r[0]) / L, (q[1] - r[1]) / L];
        for (const it of lg.query([p[0] - 3 * w, p[1] - 3 * w, p[0] + 3 * w, p[1] + 3 * w])) {
          const [d] = segDist(p[0], p[1], it.a, it.b), l = Math.hypot(it.b[0] - it.a[0], it.b[1] - it.a[1]) || 1;
          if (d <= (w + it.w) / 2 + 2 && Math.abs(((it.b[0] - it.a[0]) * t[0] + (it.b[1] - it.a[1]) * t[1]) / l) > 0.85) return false;
        }
        return true;
      });
      for (let k = 0; k < P.length;) {
        if (!free[k]) { k++; continue; }
        let e = k;
        while (e + 1 < P.length && free[e + 1]) e++;
        const piece = P.slice(k, e + 1), hit = [];
        for (const p of ends) {
          let bi = -1, bd = Infinity;
          piece.forEach((q, j) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]) - run.h[k + j]; if (d < bd) { bd = d; bi = j; } });
          if (bd <= tol + 3) hit.push(bi);
        }
        if (hit.length > 1) {
          const line = simplify(chaikin(piece.slice(Math.min(...hit), Math.max(...hit) + 1), 2), 1);
          if (line.length > 1 && polyLen(line) >= w) out.push(Object.assign(line, { ci: -1, edge: [null, null] }));
        }
        k = e + 1;
      }
    }
    return out;
  };

  const stitch = (segs, { reach, fits, bend, tee }) => {
    const stubs = [], byReal = new Map(), key = p => Math.round(p[0] * 2) + ',' + Math.round(p[1] * 2);
    for (const g of segs) {
      const L = g.line;
      [[0, 1], [L.length - 1, L.length - 2]].forEach(([i, j], e) => {
        if (!L.edge || !L.edge[e]) return;
        const st = { g, p: L[i], dir: unit(L[j], L[i]), ci: L.ci, used: false };
        stubs.push(st);
        byReal.set(key(L.edge[e]), st);
      });
    }
    const out = [];
    const join = (a, b) => {
      a.used = b.used = true;
      const d = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]), k = Math.min(d / 3, bend(a.g, b.g));
      const pts = d < 0.5 ? [a.p, b.p]
        : chaikin([a.p, [a.p[0] + a.dir[0] * k, a.p[1] + a.dir[1] * k], [b.p[0] + b.dir[0] * k, b.p[1] + b.dir[1] * k], b.p], 3);
      out.push({ pts, a: a.g, b: b.g });
    };
    for (const k of links) {
      const a = byReal.get(key(k.pa)), b = byReal.get(key(k.pb));
      if (a && b && !a.used && !b.used && a.ci !== b.ci && fits(a.g, b.g) &&
          Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]) <= 3 * Math.max(reach(a.g), reach(b.g))) join(a, b);
    }
    const pairs = [];
    for (let i = 0; i < stubs.length; i++)
      for (let j = i + 1; j < stubs.length; j++) {
        const a = stubs[i], b = stubs[j];
        if (a.ci === b.ci || a.used || b.used || !fits(a.g, b.g)) continue;
        const dx = b.p[0] - a.p[0], dz = b.p[1] - a.p[1], d = Math.hypot(dx, dz);
        if (d > Math.max(reach(a.g), reach(b.g))) continue;
        const fa = d < 1 ? 1 : (a.dir[0] * dx + a.dir[1] * dz) / d, fb = d < 1 ? 1 : -(b.dir[0] * dx + b.dir[1] * dz) / d;
        if (d > Math.max(a.g.w || 0, b.g.w || 0, 1) && (fa < 0.3 || fb < 0.3)) continue;
        pairs.push([d * (2 - (fa + fb) / 2), a, b]);
      }
    pairs.sort((x, y) => x[0] - y[0]);
    for (const [, a, b] of pairs) if (!a.used && !b.used) join(a, b);
    if (tee) {
      const sg = new Grid(64);
      for (const g of segs) for (let i = 0; i + 1 < g.line.length; i++) {
        const a = g.line[i], b = g.line[i + 1];
        sg.add({ g, a, b, ci: g.line.ci }, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
      }
      for (const a of stubs) {
        if (a.used) continue;
        const R = tee.reach(a.g), Rf = Math.max(R, tee.far(a.g));
        let best = null;
        for (const it of sg.query([a.p[0] - Rf, a.p[1] - Rf, a.p[0] + Rf, a.p[1] + Rf])) {
          if (it.ci === a.ci || !tee.fits(a.g, it.g)) continue;
          const [d, qx, qz] = segDist(a.p[0], a.p[1], it.a, it.b);
          if (d > Rf || (best && d >= best.d)) continue;
          const ahead = d > 1 ? ((qx - a.p[0]) * a.dir[0] + (qz - a.p[1]) * a.dir[1]) / d : 1;
          if (ahead < (d > R ? Math.max(tee.cos, 0.8) : tee.cos)) continue;
          if (d > R && !acrossGap(a.p, [qx, qz], R)) continue;
          best = { d, q: [qx, qz], g: it.g };
        }
        if (!best) continue;
        a.used = true;
        if (best.d <= (best.g.w || 0) / 2) continue;
        const k = Math.min(best.d / 2, bend(a.g, best.g));
        out.push({ pts: best.d < 0.5 ? [a.p, best.q] : chaikin([a.p, [a.p[0] + a.dir[0] * k, a.p[1] + a.dir[1] * k], best.q], 2), a: a.g, b: best.g, tee: true });
      }
    }
    return out;
  };

  const gen = autoRules(N), pick = (v, a) => v === 'auto' ? a : v === 'yes';
  const show = { paths: pick(o.paths, gen.paths), service: pick(o.service, gen.service), garages: pick(o.garages, gen.garages) };
  const Ly = o.layers;
  const flat = [];
  const folder = name => ({ cls: 'Folder', name, kids: [] });
  const F = {};
  for (const k of ['Ground', 'Water', 'Sidewalks', 'Roads', 'Paths', 'Bridges', 'Railway', 'Pins']) F[k] = folder(k);
  const RFold = {};
  const railFolder = name => RFold[name] || (F.Railway.kids.push(RFold[name] = folder(name)), RFold[name]);
  const part = (list, name, x, y, z, sx, sy, sz, ux, uz, rgb, mat, extra) => {
    const p = Object.assign({ cls: 'Part', name, x, y, z, sx, sy, sz, ux, uz, rgb, mat, shape: 1 }, extra);
    list.push(p); flat.push(p);
    return p;
  };
  const CYL = { shape: 2, up: true };
  const st = { N, s, zones: zones.length, clusters: cl.length, roads: 0, rails: 0, railKm: 0, railByKind: {},
               stations: 0, platforms: 0, crossings: 0, bridges: 0, joins: 0, railJoins: 0, seams: 0, kept: 0, genDrop: 0, colDrop: 0,
               off: 0, byCat: {}, blocks: 0, minArea: gen.minArea, relief: null };
  const wantRelief = o.relief > 0 && o.ground === 'terrain';

  const ext = [LO.sizeX, LO.sizeZ], big = Math.max(ext[0], ext[1]);
  let c = big <= 3000 ? 4 : big <= 8000 ? 8 : 16;

  while ((ext[0] / c) * (ext[1] / c) > (wantRelief && dem ? 1.05e6 : 6e6)) c *= 2;
  const G = { c, W: Math.max(1, Math.ceil(ext[0] / c)), H: Math.max(1, Math.ceil(ext[1] / c)), X0: -ext[0] / 2, Z0: -ext[1] / 2 };
  G.grid = new Uint8Array(G.W * G.H).fill(1);
  const mask = new Uint8Array(G.W * G.H);
  zones.forEach((zn, i) => fillRings(Object.assign({}, G, { grid: mask }), [zn.ring.map(p => Wc(p, zc[i]))], zc[i] + 1));
  const boxHit = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
  const covers = D.covers.filter(a => a.code === 7 ? Ly.water : Ly.cover);
  covers.sort((a, b) => COVER_ORDER.indexOf(a.code) - COVER_ORDER.indexOf(b.code) || b.area - a.area);
  for (const a of covers)
    cl.forEach((cc, ci) => { if (boxHit(a.box, cc.box)) fillRings(G, a.rings.map(r => r.map(p => Wc(p, ci))), a.code, mask, ci + 1); });
  if (Ly.water)
    for (const wl of D.waterLines) {
      const real = parseFloat(wl.t.width) || WATER_W[wl.t.waterway];
      if (real < 2.5 && N > 2) continue;
      for (const line of mapLine(wl.pts)) fillLine(G, line, Math.max(real * s, 3), 7);
    }

  let RF = null;
  if (wantRelief && dem) {
    RF = makeRelief(G, mask, (ci, x, z) => { const [xm, zm] = Wi(x, z, ci); return dem.elev(D.lat0 - zm / D.kz, D.lon0 + xm / D.kx); },
                    { s, k: o.relief, smooth: o.reliefSmooth || 1, demPx: dem.pxM });
    if (!RF) st.reliefOff = 'висот для цих зон немає';
  } else if (wantRelief) st.reliefOff = 'висоти не завантажено';
  else if (o.relief > 0) st.reliefOff = 'рельєф працює лише з поверхнею Terrain';
  const Y = RF ? (x, z) => RF.at(x, z) : () => 0;

  const rgrid = new Grid(64);
  const addRect = (r, extra) => rgrid.add(Object.assign({ r }, extra), rectBox(r));

  const profile = (ax, az, bx, bz, len, ha, hb) => {
    const n = Math.ceil(len / 2000), T = [], P = [];
    if (!RF) { for (let k = 0; k <= n; k++) { T.push(k / n); P.push(0); } return [T, P]; }
    const m = Math.max(2, Math.ceil(len / RF.c));
    for (let k = 0; k <= m; k++) { T.push(k / m); P.push(k === 0 ? ha : k === m ? hb : Y(ax + (bx - ax) * k / m, az + (bz - az) * k / m)); }
    const keep = simplify(T.map((t, k) => [t * len, P[k]]), 0.3).map(q => q[0] / len);
    const T2 = [], P2 = [];
    for (let k = 0; k < keep.length; k++) {
      if (k) { const d = keep[k] - keep[k - 1], extra = Math.ceil(d * len / 2000) - 1;
        for (let e = 1; e <= extra; e++) { const t = keep[k - 1] + d * e / (extra + 1); T2.push(t); P2.push(Y(ax + (bx - ax) * t, az + (bz - az) * t)); } }
      T2.push(keep[k]); P2.push(keep[k] === 0 ? ha : keep[k] === 1 ? hb : Y(ax + (bx - ax) * keep[k], az + (bz - az) * keep[k]));
    }
    return [T2, P2];
  };

  const strip = (list, name, pts0, w, y, rgb, mat, h = 1, joints = true, prof0 = null) => {
    const pts = [], prof = prof0 ? [] : null;
    pts0.forEach((p, i) => {
      const q = pts[pts.length - 1];
      if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= 0.05) { pts.push(p); if (prof) prof.push(prof0[i]); }
    });
    const n = pts.length;
    if (n < 2) return;
    const hp = i => prof ? prof[i] : Y(pts[i][0], pts[i][1]);
    const len = [], dir = [];
    for (let i = 0; i + 1 < n; i++) {
      const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1], L = Math.hypot(dx, dz);
      len.push(L); dir.push([dx / L, dz / L]);
    }
    const ext = new Float64Array(n), sharp = new Uint8Array(n), slope = new Float64Array(n);
    for (let i = 1; i + 1 < n; i++) {
      const c = dir[i - 1][0] * dir[i][0] + dir[i - 1][1] * dir[i][1];
      if (c > 0.82) ext[i] = w / 2 * Math.tan(Math.acos(Math.min(1, c)) / 2) + (c < 0.9999 ? 0.02 : 0);
      else sharp[i] = 1;
    }
    for (let i = 0; i + 1 < n; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L0 = len[i], [ux, uz] = dir[i], ha = hp(i), hb = hp(i + 1);
      let T, P;
      if (prof) { const m = Math.ceil(L0 / 2000); T = []; P = []; for (let k = 0; k <= m; k++) { T.push(k / m); P.push(ha + (hb - ha) * k / m); } }
      else [T, P] = profile(ax, az, bx, bz, L0, ha, hb);
      const k1 = T.length - 1, s0 = (P[1] - P[0]) / ((T[1] - T[0]) * L0), s1 = (P[k1] - P[k1 - 1]) / ((T[k1] - T[k1 - 1]) * L0);
      slope[i] = Math.max(slope[i], Math.abs(s0)); slope[i + 1] = Math.max(slope[i + 1], Math.abs(s1));
      if (ext[i]) { T[0] -= ext[i] / L0; P[0] -= s0 * ext[i]; }
      if (ext[i + 1]) { T[k1] += ext[i + 1] / L0; P[k1] += s1 * ext[i + 1]; }
      for (let k = 0; k < k1; k++) {
        const Lk = (T[k + 1] - T[k]) * L0, dy = P[k + 1] - P[k], L3 = Math.hypot(Lk, dy), tm = (T[k] + T[k + 1]) / 2;
        part(list, name, ax + (bx - ax) * tm, y + (P[k] + P[k + 1]) / 2, az + (bz - az) * tm, L3, h, w, ux, uz, rgb, mat,
             Math.abs(dy) > 1e-3 ? { sp: dy / L3 } : undefined);
      }
    }
    if (joints) for (let i = 0; i < n; i++) {
      if (i > 0 && i + 1 < n && !sharp[i]) continue;
      part(list, name, pts[i][0], y + hp(i) - Math.min(slope[i], 1) * w / 2, pts[i][1], h, w, w, 1, 0, rgb, mat, CYL);
    }
  };
  const isBridge = t => t.bridge && t.bridge !== 'no';
  const deck = (pts, w, name, prof) => { strip(F.Bridges.kids, name, pts, w, -0.4, [150, 150, 148], MAT.concrete, 1, true, prof); st.bridges++; };
  const bridgeProf = pts => {
    if (!RF) return null;
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const a = Y(...pts[0]), b = Y(...pts[pts.length - 1]), T = L[L.length - 1] || 1;
    return L.map(l => a + (b - a) * l / T);
  };
  const blockRoad = (pts, half, extra) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      addRect({ cx: (ax + bx) / 2, cz: (az + bz) / 2, hx: len / 2, hz: half, ux: (bx - ax) / len, uz: (bz - az) / len },
              Object.assign({ a: pts[i], b: pts[i + 1] }, extra));
    }
    for (const [x, z] of pts) addRect({ cx: x, cz: z, hx: half, hz: half, ux: 1, uz: 0 }, Object.assign({ a: [x, z], b: [x, z], joint: true }, extra));
  };

  const RO = o.rail || {};
  const railShow = { main: true, service: pick(RO.service || 'auto', N < 2), light: RO.light !== false,
                     tram: RO.tram !== false, disused: !!RO.disused };
  const bedW = RO.bedW || 10, gauge = RO.gauge || 5;
  const railSegs = [];
  if (Ly.rails)
    for (const r of D.rails) if (railShow[r.kind]) for (const line of mapLine(r.pts)) railSegs.push({ line, r, w: r.kind === 'tram' ? gauge + 2 : bedW });
  const sameRail = (a, b) => (a.r.kind === 'tram') === (b.r.kind === 'tram');
  const roadSegs = [];
  if (Ly.roads)
    for (const r of D.roads) {
      const [defL, kind] = ROAD[r.t.highway];
      if (kind === 'path' && !show.paths && r.t.highway !== 'pedestrian') continue;
      if ((kind === 'service' || kind === 'track') && !show.service) continue;
      const spec = roadSpec(r.t, kind, defL, o), rank = { major: 3, minor: 2, service: 1, track: 1, path: 0 }[kind];
      for (const line of mapLine(r.pts)) roadSegs.push({ line, spec, name: r.t.name || r.t.highway, t: r.t, rank, w: spec.w });
    }
  if (Ly.roads && cl.length > 1) {
    const spec = roadSpec({ highway: 'residential' }, 'minor', 2, o);
    for (const line of seamRoads(roadSegs.filter(g => !g.spec.isPath), railSegs, spec)) {
      roadSegs.push({ line, spec, name: 'Межова вулиця', t: {}, rank: 2, w: spec.w, seam: true });
      st.seams++;
    }
  }
  for (const c of stitch(roadSegs, { reach: g => Math.max(30, 4 * g.spec.w), fits: (a, b) => Math.abs(a.rank - b.rank) <= 1 || a.rank + b.rank >= 5,
                                     bend: (a, b) => 2 * Math.max(a.spec.w, b.spec.w),
                                     tee: { reach: g => Math.max(60, 6 * g.spec.w), far: g => Math.max(400, 25 * g.spec.w), fits: (a, b) => b.rank >= a.rank - 1, cos: 0.5 } })) {
    const g = c.tee || c.a.rank >= c.b.rank ? c.a : c.b;
    roadSegs.push({ line: c.pts, spec: g.spec, name: g.name, t: {}, rank: g.rank, join: true });
    st.joins++;
  }
  for (const c of stitch(railSegs, { reach: () => Math.max(60, 6 * bedW), fits: sameRail, bend: () => 4 * bedW,
                                     tee: { reach: () => Math.max(80, 8 * bedW), far: () => Math.max(400, 30 * bedW), fits: sameRail, cos: 0.85 } })) {
    const g = c.tee || c.a.r.kind === 'main' || c.b.r.kind !== 'main' ? c.a : c.b;
    railSegs.push({ line: c.pts, r: { kind: g.r.kind, t: { name: g.r.t.name } }, join: true });
    st.railJoins++;
  }

  for (const g of roadSegs) g.pts = simplify(g.line, 1);
  for (const g of railSegs) g.pts = simplify(RO.smooth !== false ? chaikin(g.line, 2) : g.line, 0.4);
  if (RF) {
    for (const g of railSegs) if (g.pts.length > 1 && !isBridge(g.r.t)) RF.corridor(g.pts, (g.r.kind === 'tram' ? gauge : bedW) / 2 + 2, true);
    for (const g of roadSegs) if (g.pts.length > 1 && !isBridge(g.t)) RF.corridor(g.pts, g.spec.w / 2 + g.spec.walk + 1, false);
    RF.applyCorridors();
  }

  for (const g of roadSegs) {
    const { isPath, unpaved, w, walk } = g.spec;
    const pts = g.pts;
    if (pts.length < 2) continue;
    const prof = isBridge(g.t) ? bridgeProf(pts) : null;
    if (isBridge(g.t)) deck(pts, w + 2 * walk + 3, g.name, prof);
    if (isPath) strip(F.Paths.kids, g.name, pts, w, 0.1, [190, 186, 178], MAT.concrete, 1, true, prof);
    else {
      strip(F.Roads.kids, g.name, pts, w, unpaved ? 0.05 : 0.2, unpaved ? [125, 100, 72] : [58, 60, 64], unpaved ? MAT.ground : MAT.asphalt, 1, true, prof);
      if (walk) strip(F.Sidewalks.kids, g.name, pts, w + 2 * walk, 0, [176, 172, 164], MAT.concrete, 1, true, prof);
      blockRoad(pts, w / 2 + walk + 1, { hw: w / 2, walk, road: true });
    }
    st.roads++;
  }

  for (const { pts, r } of railSegs) {
    const tram = r.kind === 'tram', style = RAIL_STYLE[r.kind], name = r.t.name || style.name;
    if (pts.length < 2) continue;
    const fold = railFolder(style.name).kids, prof = isBridge(r.t) ? bridgeProf(pts) : null;
    if (isBridge(r.t)) deck(pts, (tram ? gauge + 4 : bedW) + 3, name, prof);
    if (!tram) strip(fold, name, pts, bedW, 0.1, style.rgb, MAT.pebble, 1, true, prof);
    if (RO.rails !== false)
      for (const sd of [-1, 1])
        strip(fold, 'Rail', offsetLine(pts, sd * gauge / 2), 0.5, tram ? 0.76 : 0.85, [72, 72, 78], MAT.metal, tram ? 0.1 : 0.5, false, prof);
    if (!tram) blockRoad(pts, bedW / 2 + 1, { rail: true });
    const len = polyLen(pts);
    st.rails++;
    st.railKm += len / s / 1000;
    st.railByKind[r.kind] = (st.railByKind[r.kind] || 0) + len / s / 1000;
  }

  function nearestRoad(x, z, R, key = 'road') {
    let best = null;
    for (const it of rgrid.query([x - R, z - R, x + R, z + R])) {
      if (!it[key] || it.joint) continue;
      const d = segDist(x, z, it.a, it.b);
      if (d[0] <= R && (!best || d[0] < best.d)) best = { d: d[0], qx: d[1], qz: d[2], it };
    }
    if (!best) return null;
    const { a, b } = best.it, L2 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    best.ux = (b[0] - a[0]) / L2; best.uz = (b[1] - a[1]) / L2;
    best.side = (x - best.qx) * -best.uz + (z - best.qz) * best.ux >= 0 ? 1 : -1;
    return best;
  }

  const stationsW = [];
  if (Ly.rails && RO.platforms !== false) {
    const railHit = r => { for (const it of rgrid.query(rectBox(r))) if (it.rail && overlap(r, it.r)) return true; return false; };
    for (const pf of D.platforms) {
      const name = pf.name ? `Платформа ${pf.name}` : 'Платформа';
      if (pf.ring) {
        const r0 = obb(pf.ring);
        if (!r0) continue;
        const zi = zoneOf([r0.cx, r0.cz]);
        if (zi < 0) continue;
        const [cx, cz] = Wc([r0.cx, r0.cz], zc[zi]);
        let r = null;
        for (const sc of [1, 0.8, 0.6, 0.45]) {
          const [ux, uz] = Wd(r0.ux, r0.uz, zc[zi]);
          r = { cx, cz, hx: r0.hx * s, hz: Math.max(r0.hz * s * sc, 2), ux, uz };
          if (!railHit(r)) break;
        }
        part(railFolder('Платформи').kids, name, r.cx, 1.5 + Y(r.cx, r.cz), r.cz, 2 * r.hx, 3, 2 * r.hz, r.ux, r.uz, [178, 172, 160], MAT.concrete);
        addRect(r, { platform: true, a: [r.cx, r.cz], b: [r.cx, r.cz] });
      } else {
        const lines = mapLine(pf.line);
        if (!lines.length) continue;
        for (const line of lines) strip(railFolder('Платформи').kids, name, simplify(line, 1), Math.max(pf.width * s, 6), 1.5, [178, 172, 160], MAT.concrete, 3);
      }
      st.platforms++;
    }
  }

  if (Ly.rails && RO.stations !== false)
    for (const sn of D.stations) {
      if (sn.tram && !railShow.tram) continue;
      const q = mapPoint(sn.p);
      if (!q) continue;
      const name = sn.name || (sn.tram ? 'Трамвайна зупинка' : sn.halt ? 'Зупинний пункт' : 'Станція');
      part(railFolder('Станції').kids, name, q[0], 4 + Y(q[0], q[1]), q[1], 6, 8, 6, 1, 0, [64, 132, 150], MAT.smooth, { tr: 1, nc: true });
      stationsW.push({ name, p: q, small: sn.halt || sn.tram });
      st.stations++;
    }

  if (Ly.rails && RO.crossings !== false)
    for (const cr of D.crossings) {
      const q = mapPoint(cr.p);
      if (!q) continue;
      const rr = nearestRoad(q[0], q[1], 30, 'rail');
      if (!rr) continue;
      const rd = cr.ped ? null : nearestRoad(rr.qx, rr.qz, 30);
      const along = rd ? 2 * rd.it.hw + 2 : 6;
      part(railFolder('Переїзди').kids, cr.ped ? 'PedestrianCrossing' : 'LevelCrossing', rr.qx, 0.65 + Y(rr.qx, rr.qz), rr.qz,
           along, 0.9, bedW + 2, rr.ux, rr.uz, cr.ped ? [150, 146, 138] : [64, 66, 70], cr.ped ? MAT.concrete : MAT.asphalt);
      st.crossings++;
    }

  const pins = project.pins.map(p => ({ name: p.name, p: P([p.lat, p.lng]) }));
  for (const b of D.B) b.pin = null;
  for (const pn of pins) {
    let best = null, bd = 25;
    for (const b of D.B) {
      if (inRect(pn.p[0], pn.p[1], b.r)) { best = b; break; }
      const d = Math.hypot(b.r.cx - pn.p[0], b.r.cz - pn.p[1]);
      if (d < bd) { bd = d; best = b; }
    }
    if (best) best.pin = pn.name;
  }
  const list = [];
  if (Ly.buildings)
    for (const b of D.B) {
      const zi = zoneOf([b.r.cx, b.r.cz]);
      if (zi < 0) continue;
      if (!b.pin && o.cats && o.cats[b.cat] === false) { st.off++; continue; }
      const imp = !!b.pin || CATS[b.cat].important;
      if (!imp && b.area < gen.minArea) { st.genDrop++; continue; }
      if (!b.pin && b.cat === 'garage' && !show.garages) { st.genDrop++; continue; }
      list.push({ b, imp, ci: zc[zi], rank: b.pin ? 2 : imp ? 1 : 0 });
    }
  list.sort((p, q) => q.rank - p.rank || q.b.area - p.b.area);

  const bgrid = new Grid(64), catF = {}, blds = [];
  for (const { b, imp, ci } of list) {
    const hx0 = Math.max(b.r.hx * s, o.minSide / 2), hz0 = Math.max(b.r.hz * s, o.minSide / 2);
    const [cx, cz] = Wc([b.r.cx, b.r.cz], ci), [ux, uz] = Wd(b.r.ux, b.r.uz, ci);
    const maxShift = b.pin ? 120 : imp ? 64 : 16;
    let pl = null;
    for (const sc of [1, 0.85, 0.7]) {
      const r = { cx, cz, hx: hx0 * sc, hz: hz0 * sc, ux, uz };
      for (let moved = 0; moved <= maxShift; moved += 8) {
        const box = rectBox(r);
        let px = 0, pz = 0, hitRoad = false, hitBld = false;
        for (const it of rgrid.query(box))
          if (overlap(r, it.r)) {
            hitRoad = true;
            const [d, qx, qz] = segDist(r.cx, r.cz, it.a, it.b);
            if (d > 0.01) { px += (r.cx - qx) / d; pz += (r.cz - qz) / d; }
          }
        if (!hitRoad) for (const q of bgrid.query(box)) if (overlap(r, q, 1)) { hitBld = true; break; }
        if (!hitRoad && !hitBld) { pl = r; break; }
        const len = Math.hypot(px, pz);
        if (hitBld || len < 0.01) break;
        r.cx += px / len * 8; r.cz += pz / len * 8;
      }
      if (pl) break;
    }
    if (!pl && b.pin) pl = { cx, cz, hx: hx0, hz: hz0, ux, uz };
    if (!pl) { st.colDrop++; continue; }
    bgrid.add(pl, rectBox(pl));
    st.kept++;
    st.byCat[b.cat] = (st.byCat[b.cat] || 0) + 1;
    const cc = CATS[b.cat], h = b.levels * o.floorH;
    const f = catF[b.cat] || (catF[b.cat] = folder(cc.name));
    const nm = b.pin ? `${b.pin} (${cc.name})` : b.name ? `${b.name} (${cc.name})` : cc.name;
    if (RF) {
      const { base, low } = RF.pad(pl, Math.max(2 * RF.c, 6)), foot = base - low + 1.5;
      part(f.kids, nm, pl.cx, base - foot + (h + foot) / 2, pl.cz, 2 * pl.hx, h + foot, 2 * pl.hz, pl.ux, pl.uz, cc.rgb, MAT.smooth);
    } else part(f.kids, nm, pl.cx, h / 2, pl.cz, 2 * pl.hx, h, 2 * pl.hz, pl.ux, pl.uz, cc.rgb, MAT.smooth);
    blds.push({ r: pl, name: nm, cat: b.cat, levels: b.levels, pin: b.pin });
  }

  const pinsW = pins.map(pn => ({ name: pn.name, p: mapPoint(pn.p) })).filter(pn => pn.p);
  for (const pn of pinsW)
    part(F.Pins.kids, pn.name, pn.p[0], 3 + Y(pn.p[0], pn.p[1]), pn.p[1], 4, 4, 4, 1, 0, [255, 80, 80], MAT.smooth, { tr: 1, nc: true });
  const spawnList = [];
  if (Ly.spawn) {
    const [sx, sz] = pinsW.length ? pinsW[0].p : [0, 0];
    const nr = nearestRoad(sx, sz, 600);
    let px = sx, pz = sz;
    if (nr) {
      const off = nr.side * (nr.it.hw + (nr.it.walk ? nr.it.walk / 2 : 4));
      px = nr.qx - nr.uz * off; pz = nr.qz + nr.ux * off;
    }
    part(spawnList, 'SpawnLocation', px, 1.2 + Y(px, pz), pz, 6, 1, 6, 1, 0, [240, 240, 240], MAT.smooth, { cls: 'SpawnLocation' });
  }

  let terrain = null;
  const dataModules = chunks => chunks.map((d, i) => ({ cls: 'ModuleScript', name: 'Data' + (i + 1), source: 'return "' + d + '"', kids: [] }));
  if (RF) {
    const E = RF.encode(), all = E.rows.join(''), chunks = [];
    for (let i = 0; i < all.length; i += 150000) chunks.push(all.slice(i, i + 150000));
    const WD = 6;
    terrain = { cls: 'ModuleScript', name: 'TerrainBuilder', kids: dataModules(chunks),
      source: TERRAIN_RELIEF_LUA.replace('%CELL%', c).replace('%X0%', G.X0.toFixed(3)).replace('%Z0%', G.Z0.toFixed(3))
        .replace('%W%', G.W).replace('%H%', G.H).replace('%Y0%', E.Y0.toFixed(3)).replace('%U%', E.U.toFixed(5)).replace('%WD%', WD) };
    st.blocks = Math.ceil(G.W * c / 128) * Math.ceil(G.H * c / 128);
    st.relief = { lo: RF.lo, hi: RF.hi, top: E.top, bottom: E.Y0, rock: E.rock, z: dem.z, k: o.relief };
  }
  const rects = RF ? [] : meshRects(G, Math.floor((o.ground === 'terrain' ? 512 : 2048) / c));
  if (!RF) st.blocks = rects.length;
  if (o.ground === 'terrain' && !RF) {
    const chunks = [];
    let cur = '';
    for (const [code, q, r, w, h] of rects) {
      const s1 = String.fromCharCode(64 + code) + q.toString(36) + '.' + r.toString(36) + '.' + w.toString(36) + '.' + h.toString(36) + ';';
      if (cur.length + s1.length > 150000) { chunks.push(cur); cur = ''; }
      cur += s1;
    }
    if (cur) chunks.push(cur);
    terrain = {
      cls: 'ModuleScript', name: 'TerrainBuilder',
      source: TERRAIN_LUA.replace('%CELL%', c).replace('%X0%', G.X0.toFixed(3)).replace('%Z0%', G.Z0.toFixed(3)),
      kids: dataModules(chunks),
    };
  } else if (!RF) {
    for (const [code, q, r, w, h] of rects) {
      const x = G.X0 + (q + w / 2) * c, z = G.Z0 + (r + h / 2) * c, [nm, rgb, , mat] = COVER[code];
      if (code === 7) part(F.Water.kids, 'Water', x, -0.9, z, w * c, 1, h * c, 1, 0, rgb, MAT.smooth, { tr: 0.25 });
      else part(F.Ground.kids, nm, x, -1, z, w * c, 2, h * c, 1, 0, rgb, mat);
    }
  }

  const bF = folder('Buildings');
  for (const k in CATS) if (catF[k]) bF.kids.push(catF[k]);
  const kids = [F.Ground, F.Water, F.Bridges, F.Sidewalks, F.Roads, F.Paths, F.Railway, bF, F.Pins].filter(f => f.kids.length);
  if (terrain) kids.unshift(terrain);
  kids.push(...spawnList);
  kids.push({ cls: 'StringValue', name: 'Attribution', kids: [],
    value: 'Map data © OpenStreetMap contributors (ODbL), openstreetmap.org/copyright' + (RF ? '. Elevation: Terrain Tiles (Mapzen, AWS Open Data)' : '') + '. Built with Fruvia World Builder.' });
  const root = { cls: 'Model', name: o.modelName || 'City', kids };
  const zonesW = ringsW.map(R => R.concat([R[0]]));
  return { root, flat, G, HT: RF ? RF.h : null, st, ext, s, N, zonesW, pinsW, stationsW, blds, mapPoint };
}
