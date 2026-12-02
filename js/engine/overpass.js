// Завантаження даних OpenStreetMap з Overpass API: один запит на всі зони, сервери по черзі.
// Лише якщо сервер прямо відповів, що спільний запит завеликий, качаємо зони по одній.
import { AMENITY_CAT, ROAD, WATER_W } from '../core/config.js?v=1.5';
import { unionBox } from '../core/osm.js?v=1.5';
import { hashStr, IDB } from './cache.js?v=1.5';

export const SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.osm.jp/api/interpreter',
];
export const NET = { wait: 200, stall: 60, pause: 20 };   // секунди: чекати відповідь, чекати нові дані, пауза перед другим колом
export const OSM_V = 3;   // версія формату запиту: змінилась — старий кеш не підходить
const MAX_AGE = 14 * 864e5;

// --- запит: лише ті об'єкти й теги, які реально використовує генератор ---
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
function linkStatements(u) {   // між зонами: лише траси, магістральні колії й річки (вони з'єднують зони)
  const b = bboxStr(u);
  return `way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified)(_link)?$"](${b});` +
    `way["railway"~"^(rail|light_rail|narrow_gauge)$"](${b});way["waterway"~"^(river|canal)$"](${b});`;
}
const wrap = s => `[out:json][timeout:180];(${s});out geom qt;`;
export const allQuery = (boxes, link) => wrap(boxes.map(zoneStatements).join('') + (link ? linkStatements(link) : ''));   // усі зони одним запитом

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

// один запит до одного сервера; heavy — сервер сам відповів, що запит завеликий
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
    if (r.body && r.body.getReader) {   // читаємо частинами, щоб показувати, скільки вже завантажено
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

export const NET_STATE = { good: null };   // сервер, що відповів останнім, — з нього й починаємо

async function fetchQuery(q, signal, progress, net) {   // сервери по черзі; якщо всі відмовили — пауза й друге коло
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

async function fromCache(q, force) {
  const hit = force ? null : await IDB.get('osm', hashStr(q));
  return hit && hit.v === OSM_V && Date.now() - hit.time < MAX_AGE ? hit : null;
}

// Дані для зон: об'єкти OSM без повторів і відомості для кешу.
export async function fetchOSM(boxes, { signal, progress = () => { }, force = false, cacheOnly = false, net = NET }) {
  net = Object.assign({}, NET, net);
  const link = boxes.length > 1 ? unionBox(boxes) : null;
  const all = allQuery(boxes, link);
  const got = [];
  let fresh = 0;
  const save = (q, text, json) => {
    const hit = { v: OSM_V, time: Date.now(), text };
    IDB.put('osm', hashStr(q), hit);
    got.push({ q, text, json, time: hit.time });
    fresh++;
  };

  // 1) зазвичай — один запит на все
  let hit = await fromCache(all, force);
  if (hit && typeof hit.text === 'string') got.push({ q: all, text: hit.text, json: JSON.parse(hit.text), time: hit.time });
  else if (!hit || !hit.split) {
    if (cacheOnly) return { miss: true };
    try {
      const r = await fetchQuery(all, signal, progress, net);
      save(all, r.text, r.json);
    } catch (e) {
      if (!e.heavy) throw e;
      if (boxes.length < 2) throw new Error('зона завелика для сервера Overpass — зменште її або поділіть на кілька зон');
      IDB.put('osm', hashStr(all), { v: OSM_V, time: Date.now(), split: true });   // наступного разу — одразу по зонах
      hit = { split: true };
    }
  }

  // 2) спільний запит завеликий — зони по одній
  if (hit && hit.split) {
    const parts = [...boxes.map(b => wrap(zoneStatements(b))), ...(link ? [wrap(linkStatements(link))] : [])];
    for (let i = 0; i < parts.length; i++) {
      const h = await fromCache(parts[i], force);
      if (h && typeof h.text === 'string') { got.push({ q: parts[i], text: h.text, json: JSON.parse(h.text), time: h.time }); continue; }
      if (cacheOnly) return { miss: true };
      const r = await fetchQuery(parts[i], signal, p => progress(Object.assign({ part: i + 1, of: parts.length }, p)), net)
        .catch(e => { throw e.heavy ? new Error(`зона ${i + 1} завелика для сервера Overpass — зменште її або поділіть на кілька`) : e; });
      save(parts[i], r.text, r.json);
    }
  }

  const seen = new Set(), elements = [];
  for (const g of got) for (const el of g.json.elements || []) {   // об'єкти на межі зон приходять двічі
    const k = el.type + el.id;
    if (!seen.has(k)) { seen.add(k); elements.push(el); }
  }
  return { elements, keys: got.map(g => hashStr(g.q) + '.' + g.time), mb: got.reduce((t, g) => t + g.text.length, 0) / 1048576,
           oldest: Math.min(...got.map(g => g.time)), fresh, total: got.length };
}
