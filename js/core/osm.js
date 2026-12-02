// Крок 1: дані Overpass → метри, категорії, дороги, колії, станції.
import { BUILDING_CAT, CATS, coverCode, LANDUSE_CAT, levels, railKind, ROAD, tagCat, WATER_W } from './config.js?v=1.4';
import { bounds, Grid, inRect, inRings, obb, rectBox, stitch } from './geometry.js?v=1.4';

export function unionBox(boxes) {
  return { s: Math.min(...boxes.map(b => b.s)), w: Math.min(...boxes.map(b => b.w)),
           n: Math.max(...boxes.map(b => b.n)), e: Math.max(...boxes.map(b => b.e)) };
}

export function prepareOSM(json, boxes) {
  const u = unionBox(boxes);
  const lat0 = (u.s + u.n) / 2, lon0 = (u.w + u.e) / 2;
  const kx = Math.cos(lat0 * Math.PI / 180) * 111320, kz = 110574;
  const P = g => [(g.lon - lon0) * kx, -(g.lat - lat0) * kz];   // x — схід, z — південь (у Roblox північ = −Z)
  const D = { lat0, lon0, kx, kz, boxes, roads: [], rails: [], waterLines: [], covers: [], classAreas: [], B: [], pois: [],
              stations: [], crossings: [], platforms: [] };
  const blds = [];

  for (const el of json.elements || []) {
    const t = el.tags || {};
    if (el.type === 'node') {
      const p = P(el), c = tagCat(t);
      if (c) D.pois.push({ x: p[0], z: p[1], cat: c, name: t.name });   // для типу будівлі
      if (/^(station|halt|tram_stop)$/.test(t.railway || '') || (t.public_transport === 'station' && (t.train === 'yes' || t.railway)))
        D.stations.push({ p, name: t.name || '', halt: t.railway === 'halt', tram: t.railway === 'tram_stop' });
      if (t.railway === 'level_crossing' || t.railway === 'crossing') D.crossings.push({ p, ped: t.railway === 'crossing' });
      continue;
    }
    const lines = (el.type === 'way' ? [el.geometry || []] : (el.members || []).filter(m => m.type === 'way').map(m => m.geometry || []))
      .map(g => g.filter(Boolean).map(P)).filter(l => l.length >= 2);
    if (!lines.length) continue;

    if (t.building && t.building !== 'no') {
      const pts = el.type === 'way' ? lines[0]
        : (el.members || []).filter(m => m.role === 'outer' && m.geometry).flatMap(m => m.geometry.filter(Boolean).map(P));
      if (pts.length >= 3) blds.push({ pts, t });
      continue;
    }
    const pts = lines[0];
    const closedWay = el.type === 'way' && pts.length > 3 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
    if (el.type === 'way' && (t.railway === 'platform' ||
        (t.public_transport === 'platform' && (t.train === 'yes' || t.tram === 'yes' || t.light_rail === 'yes' || t.subway === 'yes')))) {
      D.platforms.push(closedWay ? { ring: pts, name: t.name || t.ref || '' }
                                 : { line: pts, width: parseFloat(t.width) || 6, name: t.name || t.ref || '' });
      continue;
    }
    if (el.type === 'way' && ROAD[t.highway] && t.area !== 'yes') {
      if (t.tunnel !== 'yes' && t.tunnel !== 'building_passage') D.roads.push({ pts, t });
      continue;
    }
    const rk = el.type === 'way' && t.area !== 'yes' ? railKind(t) : null;
    if (rk) {
      if (t.tunnel !== 'yes' && t.tunnel !== 'building_passage') D.rails.push({ pts, t, kind: rk });
      continue;
    }
    if (el.type === 'way' && WATER_W[t.waterway]) {
      if (t.tunnel !== 'yes' && t.tunnel !== 'culvert') D.waterLines.push({ pts, t });
      continue;
    }
    const closed = l => l.length > 3 && l[0][0] === l[l.length - 1][0] && l[0][1] === l[l.length - 1][1];
    const rings = el.type === 'way' ? (closed(pts) ? [pts] : []) : stitch(lines);
    if (!rings.length) continue;
    const box = bounds(rings.flat());
    const code = coverCode(t);
    if (code) D.covers.push({ rings, code, box, area: (box[2] - box[0]) * (box[3] - box[1]) });
    const c = tagCat(t) || LANDUSE_CAT[t.landuse];
    if (c) D.classAreas.push({ rings, cat: c, prio: t.landuse ? 1 : 2, box });
  }

  // будівлі: прямокутник, категорія, поверховість
  const grid = new Grid(50);
  for (const b of blds) {
    const r = obb(b.pts);
    if (!r) continue;
    const o = { r, t: b.t, area: 4 * r.hx * r.hz, name: b.t.name || '', pois: [] };
    D.B.push(o);
    grid.add(o, rectBox(r));
  }
  for (const p of D.pois) {   // точка (поліція, магазин…) → будівля, у якій вона стоїть
    let best = null;
    for (const o of grid.query([p.x, p.z, p.x, p.z]))
      if (inRect(p.x, p.z, o.r) && (!best || o.area < best.area)) best = o;
    if (best) best.pois.push(p);
  }
  const agrid = new Grid(300);
  for (const a of D.classAreas) agrid.add(a, a.box);
  for (const o of D.B) {
    const imp = o.pois.find(p => CATS[p.cat].important);
    let cat = tagCat(o.t) || (imp && imp.cat) || BUILDING_CAT[o.t.building] || (o.pois[0] && o.pois[0].cat);
    if (!cat) {   // будівля без типу → дивимось, на чиїй території стоїть
      let best = null;
      for (const a of agrid.query([o.r.cx, o.r.cz, o.r.cx, o.r.cz]))
        if ((!best || a.prio > best.prio) && inRings(o.r.cx, o.r.cz, a.rings)) best = a;
      cat = best ? best.cat : o.area < 300 ? 'residential' : 'other';   // невеличка будівля без типу — найчастіше хата
    }
    o.cat = cat;
    if (!o.name) { const p = o.pois.find(p => p.name && p.cat === cat); if (p) o.name = p.name; }
    o.levels = levels(o.t, cat, o.area);
  }
  return D;
}
