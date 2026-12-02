// Дані OSM, компіляція світу у фоні, кеш скомпільованих мап.
import { CATS } from '../core/config.js?v=1.5';
import { hashStr, IDB } from '../engine/cache.js?v=1.5';
import { engineHandle } from '../engine/engine.js?v=1.5';
import { $, escH, fmtDate, status } from './dom.js?v=1.5';
import { record } from './history.js?v=1.5';
import { exporting, renderInspector } from './inspector.js?v=1.5';
import { makeThumb, paint, requestFit } from './plan.js?v=1.5';
import { project, save } from './project.js?v=1.5';
import { readOpts } from './settings.js?v=1.5';
import { showTab } from './tabs.js?v=1.5';
import { cur3d, render3D } from './viewer3d.js?v=1.5';
import { ensurePinZone } from './zones.js?v=1.5';

export let world = null, lastN = null, timer = null, thumbTimer = null;   // world — скомпільована мапа, яку показуємо
export function resetWorld() {   // інший проєкт: стару мапу не показуємо
  world = null;
  lastN = null;
  clearTimeout(thumbTimer);
  for (const c in CATS) $('n_' + c).textContent = '–';
  $('btnExport').disabled = true;
}

// ---------- дані OSM і компіляція світу (у фоновому потоці) ----------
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
    w = new Worker(new URL('../engine/worker.js?v=1.5', import.meta.url), { type: 'module' });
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
export function covered() {   // чи вже завантажені дані для всіх зон
  if (!dataInfo || !project.zones.length) return false;
  return zoneBoxes().every(b => dataInfo.boxes.some(d => b.s >= d.s - 1e-9 && b.n <= d.n + 1e-9 && b.w >= d.w - 1e-9 && b.e <= d.e + 1e-9));
}

export async function loadData(force, cacheOnly, onProgress) {   // false — даних немає в кеші (лише для cacheOnly)
  const boxes = zoneBoxes();
  const r = await engine.call({ cmd: 'load', boxes, force: !!force, cacheOnly: !!cacheOnly }, onProgress);
  if (r.error) throw new Error(r.error);
  if (r.miss) return false;
  dataInfo = { boxes, dkey: r.dkey, time: r.time, cached: r.cached, fresh: r.fresh, mb: r.mb, counts: r.counts };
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
    const show = () => {   // що зараз відбувається: сервер, мегабайти, час
      const sec = Math.round((Date.now() - t0) / 1000), zone = p.of > 1 ? `Зона ${p.part} з ${p.of} · ` : '';
      $('loaderTime').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      $('loaderText').textContent =
        p.phase === 'wait' ? `${zone}${p.host} · сервер готує дані` :
        p.phase === 'download' ? `${zone}${p.host} · ${p.mb.toFixed(1)} МБ` :
        p.phase === 'parse' ? `${zone}обробка відповіді` :
        p.phase === 'pause' ? `Сервери перевантажені — повтор через ${p.sec} с` :
        p.phase === 'prepare' ? 'Підготовка даних' : 'Перевірка кешу';
    };
    const tick = setInterval(show, 1000);
    show();
    $('loader').style.display = 'flex';
    $('btnCancelLoad').disabled = false;
    status('Завантаження даних OpenStreetMap…');
    $('btnBuild').disabled = true;
    try { await loadData(force, false, q => { p = q; show(); }); }
    catch (e) {
      if (/скасовано/.test(e.message)) status('Завантаження скасовано.', 'warn');
      else status(escH(e.message[0].toUpperCase() + e.message.slice(1)) + '.', 'err');
      return;
    }
    finally { loading = false; clearInterval(tick); $('loader').style.display = 'none'; $('btnBuild').disabled = false; }
    status(dataInfo.fresh ? `Завантажено ${dataInfo.mb.toFixed(1)} МБ даних OSM.` : 'Дані OSM взято з кешу браузера.');
  }
  if ($('map').style.display !== 'none') showTab('prev');
  await compile();
}
$('btnCancelLoad').onclick = () => { $('btnCancelLoad').disabled = true; $('loaderText').textContent = 'Скасування…'; engine.call({ cmd: 'abort' }); };
$('btnBuild').onclick = () => build(false);
