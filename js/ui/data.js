// Дані OSM частинами, компіляція світу у фоні, кеш скомпільованих мап.
import { CATS } from '../core/config.js';
import { inPoly, segT } from '../core/geometry.js';
import { unionBox } from '../core/osm.js';
import { hashStr, IDB } from '../engine/cache.js';
import { engineHandle } from '../engine/engine.js';
import { $, escH, fmtDate, status } from './dom.js';
import { record } from './history.js';
import { exporting, renderInspector } from './inspector.js';
import { makeThumb, paint, requestFit } from './plan.js';
import { project, save } from './project.js';
import { readOpts } from './settings.js';
import { showTab } from './tabs.js';
import { cur3d, render3D } from './viewer3d.js';
import { ensurePinZone } from './zones.js';

export let world = null, lastN = null, timer = null, thumbTimer = null;   // world — скомпільована мапа, яку показуємо
export function resetWorld() {   // інший проєкт: стару мапу не показуємо
  world = null;
  lastN = null;
  clearTimeout(thumbTimer);
  for (const c in CATS) $('n_' + c).textContent = '–';
  $('btnExport').disabled = true;
}

// ---------- дані OSM і компіляція світу (у фоновому потоці) ----------
// публічні сервери Overpass (overpass.kumi.systems тепер працює як overpass.private.coffee)
export const OVERPASS = ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter',
                                         'https://maps.vk.com/osm/tools/overpass/api/interpreter'];

// фоновий потік (engine/worker.js): інтерфейс не зависає, поки світ збирається;
// якщо браузер не дає створити Worker — усе виконується тут, як раніше
export const engine = (() => {
  let w = null, seq = 0, ok = false, local = false;
  const waits = new Map();
  const runLocal = async (m, onProgress) => { try { return (await engineHandle(m, onProgress)).msg; } catch (e) { return { error: e.message || String(e) }; } };
  const toLocal = () => {
    if (local) return;
    local = true;
    if (w) w.terminate();
    w = null;
    for (const [id, x] of waits) { waits.delete(id); runLocal(x.m, x.onProgress).then(x.res); }
  };
  try {
    w = new Worker(new URL('../engine/worker.js', import.meta.url), { type: 'module' });
    w.onmessage = e => {
      ok = true;
      const x = waits.get(e.data.id);
      if (!x) return;
      if (e.data.progress) { if (x.onProgress) x.onProgress(e.data.progress); return; }   // проміжний стан (завантаження)
      waits.delete(e.data.id);
      x.res(e.data);
    };
    w.onerror = e => {
      if (e.preventDefault) e.preventDefault();
      if (!ok) return toLocal();
      for (const [id, x] of waits) { waits.delete(id); x.res({ error: 'фоновий потік зупинився (можливо, забракло пам\'яті)' }); }
      toLocal();
    };
    setTimeout(() => { if (!ok) toLocal(); }, 4000);
  } catch (e) { local = true; }
  const call = (m, onProgress) => {
    m.id = ++seq;
    if (local) return runLocal(m, onProgress || (() => { }));
    return new Promise(res => { waits.set(m.id, { m, res, onProgress }); w.postMessage(m); });
  };
  call({ cmd: 'ping' });
  return { call, get local() { return local; } };
})();

export let dataInfo = null;          // які дані OSM зараз завантажені в двигун
export const worldMem = new Map();   // останні скомпільовані світи: ключ → світ (повернення налаштування — миттєве)
export let compiling = false, compileAgain = false, persistTimer = null, loading = false;

export function zoneBoxes() {
  return project.zones.map(z => {
    const lats = z.pts.map(p => p[0]), lngs = z.pts.map(p => p[1]);
    const dl = 50 / 110574, dg = 50 / (111320 * Math.cos(lats[0] * Math.PI / 180));   // запас 50 м
    return { s: Math.min(...lats) - dl, n: Math.max(...lats) + dl, w: Math.min(...lngs) - dg, e: Math.max(...lngs) + dg };
  });
}
// Великі зони (> 4 км²) качаємо частинами по сітці (0.02–0.03°): кожна частина — окремий невеликий запит і окремий запис у кеші.
// Частини, що не зачіпають жодної зони, пропускаємо; при зсуві зони докачуються лише нові частини.
export function tileQuery(b, timeout) {
  const bb = `${b.s.toFixed(6)},${b.w.toFixed(6)},${b.n.toFixed(6)},${b.e.toFixed(6)}`;
  return `[out:json][timeout:${timeout}];(` +
    `way["highway"](${bb});way["building"](${bb});relation["building"](${bb});` +
    `node["amenity"](${bb});node["shop"](${bb});node["office"](${bb});` +
    `node["railway"~"^(station|halt|tram_stop|level_crossing|crossing)$"](${bb});node["public_transport"="station"](${bb});` +
    `way["amenity"](${bb});way["landuse"](${bb});way["leisure"](${bb});way["natural"](${bb});way["place"="square"](${bb});` +
    `way["railway"](${bb});way["public_transport"="platform"](${bb});way["waterway"](${bb});` +
    `relation["type"="multipolygon"]["landuse"](${bb});relation["type"="multipolygon"]["leisure"](${bb});` +
    `relation["type"="multipolygon"]["natural"](${bb});relation["type"="multipolygon"]["amenity"](${bb});` +
    ');out geom qt;';
}
export function tileHitsZone(t, z) {   // чи зачіпає клітинка сітки зону (із запасом ~60 м)
  const dl = 60 / 110574, dg = 60 / (111320 * Math.cos(t.s * Math.PI / 180));
  const s = t.s - dl, n = t.n + dl, w = t.w - dg, e = t.e + dg;
  const ring = z.pts.map(([la, lo]) => [lo, la]);
  if (ring.some(([lo, la]) => la >= s && la <= n && lo >= w && lo <= e)) return true;
  const C = [[w, s], [e, s], [e, n], [w, n]];
  if (C.some(([lo, la]) => inPoly(lo, la, ring))) return true;
  for (let k = 0; k < ring.length; k++)
    for (let c = 0; c < 4; c++) {
      const tt = segT(ring[k], ring[(k + 1) % ring.length], C[c], C[(c + 1) % 4]);
      if (tt >= 0 && tt <= 1) return true;
    }
  return false;
}
export function loadPlan() {   // список запитів до Overpass для поточних зон
  const boxes = zoneBoxes();
  if (!boxes.length) return [];
  const lat0 = (boxes[0].s + boxes[0].n) / 2, kx = 111.32 * Math.cos(lat0 * Math.PI / 180);
  const area = boxes.reduce((t, b) => t + (b.n - b.s) * 110.574 * (b.e - b.w) * kx, 0);
  const dLat = area <= 40 ? 0.02 : 0.03;
  const dLon = dLat * Math.max(1, Math.round(10 / Math.cos(lat0 * Math.PI / 180)) / 10);   // клітинка приблизно квадратна
  const tiles = new Map();
  if (area <= 4) boxes.forEach((b, k) => tiles.set('z' + k, b));   // невеликі зони — один запит на зону
  else project.zones.forEach((z, k) => {
    const b = boxes[k];
    for (let i = Math.floor(b.s / dLat); i * dLat < b.n; i++)
      for (let j = Math.floor(b.w / dLon); j * dLon < b.e; j++) {
        const key = i + ':' + j, t = { s: i * dLat, n: (i + 1) * dLat, w: j * dLon, e: (j + 1) * dLon };
        if (!tiles.has(key) && tileHitsZone(t, z)) tiles.set(key, t);
      }
  });
  const qs = [...tiles.values()].map(t => tileQuery(t, 90));
  if (boxes.length > 1) {   // між зонами: траси, магістральні колії й річки (вони з'єднують зони)
    const u = unionBox(boxes), bb = `${u.s.toFixed(6)},${u.w.toFixed(6)},${u.n.toFixed(6)},${u.e.toFixed(6)}`;
    qs.push(`[out:json][timeout:180];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified)(_link)?$"](${bb});` +
      `way["railway"~"^(rail|light_rail|narrow_gauge)$"](${bb});way["waterway"~"^(river|canal)$"](${bb}););out geom qt;`);
  }
  return qs;
}
export function covered() {   // чи вже завантажені всі потрібні частини
  if (!dataInfo || !project.zones.length) return false;
  return loadPlan().every(q => dataInfo.qset.has(q));
}

export async function loadData(force, cacheOnly, onProgress) {   // false — даних немає в кеші (лише для cacheOnly)
  const boxes = zoneBoxes(), queries = loadPlan();
  const r = await engine.call({ cmd: 'load', boxes, queries, servers: OVERPASS, force: !!force, cacheOnly: !!cacheOnly }, onProgress);
  if (r.error) throw new Error(r.error);
  if (r.miss) return false;
  dataInfo = { boxes, qset: new Set(queries), dkey: r.dkey, time: r.time, cached: r.cached, fresh: r.fresh, parts: r.parts, mb: r.mb, counts: r.counts };
  return true;
}

export const projState = () => ({ zones: project.zones.map(z => ({ pts: z.pts })), pins: project.pins.map(p => ({ name: p.name, lat: p.lat, lng: p.lng })) });
export const worldKey = o => hashStr(JSON.stringify([dataInfo ? dataInfo.dkey : '', projState(), o]));

export function setBusy(text) {
  $('busy').style.display = text ? 'flex' : 'none';
  if (text) $('busyText').textContent = text;
}

export async function compile() {   // збирає світ із завантажених даних; інтерфейс тим часом працює
  if (!dataInfo) return;
  if (compiling) { compileAgain = true; return; }
  const o = readOpts();
  let key = worldKey(o);
  if (world && world.key === key) return;
  if (worldMem.has(key)) { applyWorld(worldMem.get(key)); return; }
  compiling = true;
  setBusy('Компіляція світу');
  if (!world) paint();
  const t0 = performance.now(), pid = project.id;
  const ask = () => engine.call({ cmd: 'build', key, dkey: dataInfo.dkey, project: projState(), opts: o });
  let r = await ask();
  if (r.nodata) {   // двигун перезапустився й не має даних — беремо з кешу ще раз
    try { if (await loadData(false, true)) { key = worldKey(o); r = await ask(); } } catch (e) { }
  }
  compiling = false;
  setBusy(exporting ? 'Експорт .rbxmx' : null);
  if (project.id !== pid) { compileAgain = false; return; }   // поки збиралось, відкрили інший проєкт
  if (r.world) {
    const w = Object.assign(r.world, { key, opts: o, time: Date.now(), wall: performance.now() - t0 });
    worldMem.set(key, w);
    if (worldMem.size > 4) worldMem.delete(worldMem.keys().next().value);
    applyWorld(w);
  } else if (r.error) status('Помилка збірки: ' + escH(r.error), 'err');
  else status('Даних OSM немає в кеші — натисніть «Зібрати» (B).', 'warn');
  if (compileAgain) { compileAgain = false; compile(); }
}

export function applyWorld(w, fromStore) {
  world = w;
  for (const c in CATS) $('n_' + c).textContent = w.st.byCat[c] || 0;
  $('btnExport').disabled = false;
  renderInspector();
  if (lastN !== w.N) { lastN = w.N; requestFit(); }
  paint();
  if (cur3d.visible) render3D();
  const parts = w.parts.toLocaleString('uk-UA');
  if (fromStore) status(`Відкрито збережену мапу від ${fmtDate(w.time)} · ${parts} деталей`);
  else status(`Світ скомпільовано за ${(w.wall / 1000).toFixed(2)} с · ${parts} деталей`);
  clearTimeout(thumbTimer);
  if (!fromStore) {
    thumbTimer = setTimeout(() => { try { save(makeThumb()); } catch (e) { } }, 1200);
    persistWorld(w);
  }
}

export function persistWorld(w) {   // остання компіляція проєкту — у кеш браузера, щоб наступного разу відкрилась одразу
  const id = project.id;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => IDB.put('world', id, w), 1500);
}

export function scheduleCompile() {   // після змін зон чи налаштувань
  clearTimeout(timer);
  timer = setTimeout(async () => {
    save();
    if (!project.zones.length || !(world || dataInfo) || loading) return;
    if (!covered()) {   // спершу пробуємо кеш браузера, без мережі
      let ok = false;
      try { ok = await loadData(false, true); } catch (e) { }
      if (!ok) { status('Зони змінено — натисніть «Зібрати» (B), щоб довантажити дані й оновити мапу.', 'warn'); return; }
    }
    compile();
  }, 300);
}

export async function build(force) {
  if (!project.zones.length) { status('Спочатку виділіть хоча б одну зону (R або P).', 'warn'); return; }
  if (loading) return;
  project.pins.forEach(ensurePinZone);
  record();
  save();
  if (force || !covered()) {
    loading = true;
    const t0 = Date.now();
    let p = { phase: 'cache' };
    const show = () => {   // що зараз відбувається: частина, сервер, мегабайти, час
      const sec = Math.round((Date.now() - t0) / 1000), part = p.of > 1 ? `Частина ${p.part} з ${p.of} · ` : '';
      $('loaderText').textContent =
        p.phase === 'wait' ? `${part}${p.host} · сервер готує дані · ${sec} с` :
        p.phase === 'download' ? `${part}${p.host} · ${p.mb.toFixed(1)} МБ · ${sec} с` :
        p.phase === 'parse' ? `${part}обробка відповіді · ${sec} с` :
        p.phase === 'pause' ? `Сервери перевантажені — повтор через ${p.sec} с` :
        p.phase === 'prepare' ? `Підготовка даних · ${sec} с` : `Перевірка кешу · ${sec} с`;
    };
    const tick = setInterval(show, 1000);
    show();
    $('loader').style.display = 'flex';
    $('btnCancelLoad').disabled = false;
    status('Завантаження даних OpenStreetMap…');
    $('btnBuild').disabled = true;
    try { await loadData(force, false, q => { p = q; show(); }); }
    catch (e) {
      const saved = loadPlan().length > 1 ? ' Уже завантажені частини збережено — «Зібрати» продовжить з місця зупинки.' : '';
      if (/скасовано/.test(e.message)) status('Завантаження скасовано.' + saved, 'warn');
      else status(escH(e.message) + '.' + saved, 'err');
      return;
    }
    finally { loading = false; clearInterval(tick); $('loader').style.display = 'none'; $('btnBuild').disabled = false; }
    status(dataInfo.fresh ? `Завантажено ${dataInfo.mb.toFixed(1)} МБ даних OSM (${dataInfo.parts} част.).` : 'Дані OSM взято з кешу браузера.');
  }
  if ($('map').style.display !== 'none') showTab('prev');
  await compile();
}
$('btnCancelLoad').onclick = () => { $('btnCancelLoad').disabled = true; $('loaderText').textContent = 'Скасування…'; engine.call({ cmd: 'abort' }); };
$('btnBuild').onclick = () => build(false);
