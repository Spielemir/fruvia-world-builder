import { AMENITY_CAT, ROAD, WATER_W } from '../core/config.js?v=2.0';
import { unionBox } from '../core/osm.js?v=2.0';
import { hashStr, IDB } from './cache.js?v=2.0';

export const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.osm.jp/api/interpreter',
];
export const NET = { wait: 200, stall: 60, pause: 20 };
export const OSM_V = 4;
const MAX_AGE = 14 * 864e5;

const re = list => `"^(${list.join('|')})$"`;
const HIGHWAY = re(Object.keys(ROAD));
const AMENITY = re([...Object.keys(AMENITY_CAT), 'parking']);
const LANDUSE = re(['residential', 'commercial', 'retail', 'industrial', 'railway', 'reservoir', 'basin', 'forest', 'quarry', 'garages',
  'cemetery', 'orchard', 'village_green', 'recreation_ground', 'farmland', 'farmyard', 'construction', 'brownfield', 'allotments',
  'greenhouse_horticulture', 'meadow', 'grass']);
const NATURAL = re(['water', 'wetland', 'wood', 'sand', 'beach', 'scrub', 'grassland', 'heath']);
const LEISURE = re(['park', 'garden', 'playground', 'dog_park', 'pitch']);
const WATERWAY = re([...Object.keys(WATER_W), 'riverbank', 'dock']);
const RAILWAY = re(['rail', 'tram', 'light_rail', 'subway', 'narrow_gauge', 'monorail', 'funicular', 'preserved', 'disused', 'abandoned', 'platform']);

const bboxStr = p => `${p.s.toFixed(6)},${p.w.toFixed(6)},${p.n.toFixed(6)},${p.e.toFixed(6)}`;
function zoneStatements(box) {
  const b = bboxStr(box);
  return `way["building"](${b});relation["building"](${b});way["highway"~${HIGHWAY}](${b});` +
    `way["railway"~${RAILWAY}](${b});way["public_transport"="platform"](${b});way["waterway"~${WATERWAY}](${b});` +
    `way["landuse"~${LANDUSE}](${b});way["natural"~${NATURAL}](${b});way["leisure"~${LEISURE}](${b});` +
    `way["amenity"~${AMENITY}](${b});way["place"="square"](${b});` +
    `relation["type"="multipolygon"]["landuse"~${LANDUSE}](${b});relation["type"="multipolygon"]["natural"~${NATURAL}](${b});` +
    `relation["type"="multipolygon"]["leisure"~${LEISURE}](${b});relation["type"="multipolygon"]["amenity"~${AMENITY}](${b});` +
    `node["amenity"~${AMENITY}](${b});node["shop"](${b});node["office"](${b});` +
    `node["railway"~"^(station|halt|tram_stop|level_crossing|crossing)$"](${b});node["public_transport"="station"](${b});`;
}

function linkStatements(u, minor) {
  const b = bboxStr(u);
  return `way["railway"~"^(rail|light_rail|narrow_gauge)$"][!"service"](${b});` +
    `way["highway"~"^(motorway|trunk|primary|secondary${minor ? '|tertiary|unclassified' : ''})$"](${b});`;
}
const wrap = s => `[out:json][timeout:180];${s}`;
const part = st => `(${st});out geom qt;out count;`;

export function linkPairs(boxes) {
  const lat0 = boxes.reduce((t, b) => t + (b.s + b.n) / 2, 0) / boxes.length, kx = Math.cos(lat0 * Math.PI / 180) * 111320, kz = 110574;
  const c = boxes.map(b => [(b.w + b.e) / 2 * kx, (b.s + b.n) / 2 * kz]), r = boxes.map(b => Math.hypot((b.e - b.w) * kx, (b.n - b.s) * kz) / 2);
  const gap = (i, j) => Math.max(0, Math.hypot(c[i][0] - c[j][0], c[i][1] - c[j][1]) - r[i] - r[j]);
  const set = new Map(), add = (i, j) => { const k = Math.min(i, j) + ',' + Math.max(i, j); if (i !== j && !set.has(k)) set.set(k, [i, j]); };
  for (let i = 0; i + 1 < boxes.length; i++) add(i, i + 1);
  const inT = [0];
  while (inT.length < boxes.length) {
    let best = null;
    for (const i of inT) for (let j = 0; j < boxes.length; j++) if (!inT.includes(j) && (!best || gap(i, j) < best[2])) best = [i, j, gap(i, j)];
    inT.push(best[1]); add(best[0], best[1]);
  }
  return [...set.values()].map(([i, j]) => ({ box: unionBox([boxes[i], boxes[j]]), minor: gap(i, j) < 6000 }));
}

export function pause(sec, signal, tick) {
  return new Promise((res, rej) => {
    let left = sec;
    const step = () => {
      if (signal.aborted) return rej(new Error('завантаження скасовано'));
      if (left <= 0) return res();
      tick(left--);
      setTimeout(step, 1000);
    };
    step();
  });
}

export async function tryServer(url, q, signal, progress, net) {
  const host = new URL(url).host, ctrl = new AbortController(), stop = () => ctrl.abort();
  let timer = 0, why = '';
  const arm = (sec, reason) => { clearTimeout(timer); timer = setTimeout(() => { why = reason; ctrl.abort(); }, sec * 1000); };
  signal.addEventListener('abort', stop);
  try {
    progress({ phase: 'wait', host });
    arm(net.wait, `не відповів за ${net.wait} с`);
    const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), signal: ctrl.signal });
    if (!r.ok) return { err: 'HTTP ' + r.status + ({ 429: ' — забагато запитів', 406: ' — запит відхилено', 504: ' — перевантажений' }[r.status] || '') };
    let text;
    if (r.body && r.body.getReader) {
      const reader = r.body.getReader(), chunks = [];
      let got = 0, shown = 0;
      for (;;) {
        arm(net.stall, `дані перестали надходити понад ${net.stall} с`);
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        got += value.length;
        if (got - shown > 200000) { shown = got; progress({ phase: 'download', host, mb: got / 1048576 }); }
      }
      const buf = new Uint8Array(got);
      let o = 0;
      for (const c of chunks) { buf.set(c, o); o += c.length; }
      text = new TextDecoder().decode(buf);
    } else text = await r.text();
    clearTimeout(timer);
    progress({ phase: 'parse', host });
    const json = JSON.parse(text);
    if (json.remark && /error|timed out|memory/i.test(json.remark)) return { err: json.remark.slice(0, 140), heavy: /timed out|memory/i.test(json.remark) };
    return { ok: true, text, json };
  } catch (e) {
    return { err: signal.aborted ? 'скасовано' : why || e.message };
  } finally { clearTimeout(timer); signal.removeEventListener('abort', stop); }
}

export const NET_STATE = { good: null };

async function fetchQuery(q, signal, progress, net) {
  const order = NET_STATE.good ? [NET_STATE.good, ...SERVERS.filter(s => s !== NET_STATE.good)] : SERVERS;
  let lastErr = 'немає відповіді';
  for (let round = 0; round < 2; round++) {
    if (round) await pause(net.pause, signal, sec => progress({ phase: 'pause', sec }));
    for (const url of order) {
      const r = await tryServer(url, q, signal, progress, net);
      if (signal.aborted) throw new Error('завантаження скасовано');
      if (r.ok) { NET_STATE.good = url; return r; }
      lastErr = new URL(url).host + ': ' + r.err;
      if (r.heavy) { const e = new Error('запит завеликий для сервера (' + lastErr + ')'); e.heavy = true; throw e; }
    }
  }
  throw new Error('сервери Overpass не відповідають (' + lastErr + ')');
}

export async function fetchOSM(boxes, { signal, progress = () => { }, force = false, cacheOnly = false, net = NET }) {
  net = Object.assign({}, NET, net);
  const parts = [...boxes.map(b => ({ st: zoneStatements(b), name: 'зона' })),
                 ...(boxes.length > 1 ? linkPairs(boxes) : []).map(p => ({ st: linkStatements(p.box, p.minor), name: 'проміжок' }))];
  for (const p of parts) p.key = hashStr(OSM_V + ':' + p.st);
  await Promise.all(parts.map(async p => {
    const h = force ? null : await IDB.get('osm', p.key);
    if (h && h.v === OSM_V && Date.now() - h.time < MAX_AGE && typeof h.text === 'string') p.hit = h;
  }));
  const miss = parts.filter(p => !p.hit);
  if (miss.length && cacheOnly) return { miss: true };

  let fresh = 0, done = 0;
  const total = miss.length;
  const run = async batch => {
    let r;
    try {
      r = await fetchQuery(wrap(batch.map(p => part(p.st)).join('')), signal,
        q => progress(Object.assign(total > 1 && batch.length < total ? { part: done + 1, of: total } : {}, q)), net);
    } catch (e) {
      if (!e.heavy) throw e;
      if (batch.length > 1) { const h = Math.ceil(batch.length / 2); await run(batch.slice(0, h)); await run(batch.slice(h)); return; }
      throw new Error(batch[0].name === 'зона' ? 'зона завелика для сервера Overpass — зменште її або поділіть на кілька'
        : 'зони надто далеко одна від одної — сервер не встигає знайти колії й дороги між ними');
    }
    const segs = batch.map(() => []);
    let k = 0;
    for (const el of r.json.elements || []) { if (el.type === 'count') k++; else if (k < segs.length) segs[k].push(el); }
    const time = Date.now();
    batch.forEach((p, i) => {
      p.hit = { v: OSM_V, time, text: JSON.stringify({ elements: segs[i] }) };
      IDB.put('osm', p.key, p.hit);
      fresh++; done++;
    });
  };
  if (miss.length) await run(miss);

  const seen = new Set(), elements = [];
  for (const p of parts) for (const el of JSON.parse(p.hit.text).elements || []) {
    const k = el.type + el.id;
    if (!seen.has(k)) { seen.add(k); elements.push(el); }
  }
  return { elements, keys: parts.map(p => p.key + '.' + p.hit.time), mb: parts.reduce((t, p) => t + p.hit.text.length, 0) / 1048576,
           oldest: Math.min(...parts.map(p => p.hit.time)), fresh, total: parts.length, got: total };
}
