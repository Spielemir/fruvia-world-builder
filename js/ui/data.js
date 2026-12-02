import { CATS } from '../core/config.js?v=2.0';
import { hashStr, IDB } from '../engine/cache.js?v=2.0';
import { engineHandle } from '../engine/engine.js?v=2.0';
import { $, confirmBox, escH, fmtDate, status, toast } from './dom.js?v=2.0';
import { record } from './history.js?v=2.0';
import { exporting, renderInspector } from './inspector.js?v=2.0';
import { makeThumb, paint, requestFit } from './plan.js?v=2.0';
import { project, save } from './project.js?v=2.0';
import { readOpts } from './settings.js?v=2.0';
import { showTab } from './tabs.js?v=2.0';
import { cur3d, loadThree, render3D } from './viewer3d.js?v=2.0';
import { ensurePinZone, zoneAreaKm2 } from './zones.js?v=2.0';

export let world = null, lastN = null, timer = null, thumbTimer = null, announce = false;
export function resetWorld() {
  world = null;
  lastN = null;
  worldMem.clear();
  clearTimeout(thumbTimer);
  for (const c in CATS) $('n_' + c).textContent = '–';
  $('btnExport').disabled = true;
}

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
    w = new Worker(new URL('../engine/worker.js?v=2.0', import.meta.url), { type: 'module' });
    w.onmessage = e => {
      ok = true;
      const x = waits.get(e.data.id);
      if (!x) return;
      if (e.data.progress) { if (x.onProgress) x.onProgress(e.data.progress); return; }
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

export let dataInfo = null;
export const worldMem = new Map();
export let compiling = false, compileAgain = false, persistTimer = null, loading = false;

export function zoneBoxes() {
  return project.zones.map(z => {
    const lats = z.pts.map(p => p[0]), lngs = z.pts.map(p => p[1]);
    const dl = 50 / 110574, dg = 50 / (111320 * Math.cos(lats[0] * Math.PI / 180));
    return { s: Math.min(...lats) - dl, n: Math.max(...lats) + dl, w: Math.min(...lngs) - dg, e: Math.max(...lngs) + dg };
  });
}
export const needDem = (o = readOpts()) => o.relief > 0 && o.ground === 'terrain';
export function covered() {
  if (!dataInfo || !project.zones.length) return false;
  if (needDem() && !dataInfo.dem && !dataInfo.demErr) return false;
  return zoneBoxes().every(b => dataInfo.boxes.some(d => b.s >= d.s - 1e-9 && b.n <= d.n + 1e-9 && b.w >= d.w - 1e-9 && b.e <= d.e + 1e-9));
}

export async function loadData(force, cacheOnly, onProgress) {
  const boxes = zoneBoxes();
  const r = await engine.call({ cmd: 'load', boxes, force: !!force, cacheOnly: !!cacheOnly, relief: needDem() }, onProgress);
  if (r.error) throw new Error(r.error);
  if (r.miss) return false;
  dataInfo = { boxes, dkey: r.dkey, time: r.time, cached: r.cached, fresh: r.fresh, mb: r.mb, counts: r.counts, dem: r.dem, demErr: r.demErr };
  return true;
}

export const projState = () => ({ zones: project.zones.map(z => ({ pts: z.pts })), pins: project.pins.map(p => ({ name: p.name, lat: p.lat, lng: p.lng })) });
export const worldKey = o => hashStr(JSON.stringify([dataInfo ? dataInfo.dkey : '', projState(), o]));

export function setBusy(text) {
  $('busy').style.display = text ? 'flex' : 'none';
  if (text) $('busyText').textContent = text;
}

export async function compile() {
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
  if (r.nodata) {
    try { if (await loadData(false, true)) { key = worldKey(o); r = await ask(); } } catch (e) { }
  }
  compiling = false;
  setBusy(exporting ? 'Експорт .rbxmx' : null);
  if (project.id !== pid) { compileAgain = false; return; }
  if (r.world) {
    const w = Object.assign(r.world, { key, opts: o, time: Date.now(), wall: performance.now() - t0 });
    worldMem.set(key, w);
    if (worldMem.size > 2) worldMem.delete(worldMem.keys().next().value);
    applyWorld(w);
  } else if (r.error) status('Помилка збірки: ' + escH(r.error), 'err');
  else status('Даних OSM немає в кеші. Натисніть «Зібрати» (B).', 'warn');
  if (compileAgain) { compileAgain = false; compile(); }
}

export function applyWorld(w, fromStore) {
  world = w;
  for (const c in CATS) $('n_' + c).textContent = w.st.byCat[c] || 0;
  $('btnExport').disabled = false;
  renderInspector();
  const fit = w.N + ':' + w.ext.map(Math.round).join('x');
  if (lastN !== fit) { lastN = fit; requestFit(); }
  paint();
  if (cur3d.visible) render3D();
  else (window.requestIdleCallback || setTimeout)(() => loadThree().catch(() => { }));
  const parts = w.parts.toLocaleString('uk-UA');
  if (fromStore) status(`Відкрито мапу, зібрану ${fmtDate(w.time)}: ${parts} деталей`);
  else status(`Мапу зібрано за ${(w.wall / 1000).toFixed(1)} с: ${parts} деталей`);
  if (announce && !fromStore) {
    announce = false;
    toast(`Мапу зібрано: ${parts} деталей` + (w.st.relief ? `, перепад висот ${Math.round(w.st.relief.hi - w.st.relief.lo)} м` : ''), 'ok');
  }
  clearTimeout(thumbTimer);
  if (!fromStore) {
    thumbTimer = setTimeout(() => { try { save(makeThumb()); } catch (e) { } }, 1200);
    persistWorld(w);
  }
}

export function persistWorld(w) {
  const id = project.id;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => IDB.put('world', id, w), 1500);
}

export function scheduleCompile() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    save();
    if (!project.zones.length || !(world || dataInfo) || loading) return;
    if (!covered()) {
      let ok = false;
      try { ok = await loadData(false, true); } catch (e) { }
      if (!ok) { status('Зони чи рельєф змінились. Натисніть «Зібрати» (B), щоб довантажити дані.', 'warn'); return; }
    }
    compile();
  }, 300);
}

export async function build(force) {
  if (!project.zones.length) { status('Спочатку виділіть хоча б одну зону (R або P).', 'warn'); return; }
  if (loading) return;
  const area = project.zones.reduce((t, z) => t + zoneAreaKm2(z), 0);
  if (!force && !covered() && area > 40 &&
      !await confirmBox('Велика площа', `Зони займають ${area.toFixed(0)} км². Завантаження може тривати кілька хвилин, а сервери можуть відмовити.`, 'Завантажити все одно'))
    return;
  project.pins.forEach(ensurePinZone);
  record();
  save();
  if (force || !covered()) {
    loading = true;
    const t0 = Date.now();
    let p = { phase: 'cache' }, pd = null;
    const show = () => {
      const sec = Math.round((Date.now() - t0) / 1000), zone = p.of > 1 ? `Частина ${p.part} з ${p.of}, ` : '';
      $('loaderTime').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      $('loaderText').textContent =
        (p.phase === 'wait' ? `${zone}${p.host} готує дані` :
        p.phase === 'download' ? `${zone}${p.host}: ${p.mb.toFixed(1)} МБ` :
        p.phase === 'parse' ? `${zone}обробка відповіді` :
        p.phase === 'pause' ? `Сервери перевантажені, повтор через ${p.sec} с` :
        p.phase === 'prepare' ? 'Підготовка даних' : 'Перевірка кешу') +
        (pd && p.phase !== 'prepare' ? `; висоти ${pd.done} з ${pd.of}` : '');
    };
    const tick = setInterval(show, 1000);
    show();
    $('loader').style.display = 'flex';
    $('btnCancelLoad').disabled = false;
    status('Завантаження даних OpenStreetMap…');
    $('btnBuild').disabled = true;
    try { await loadData(force, false, q => { if (q.phase === 'dem') pd = q; else p = q; show(); }); }
    catch (e) {
      if (/скасовано/.test(e.message)) status('Завантаження скасовано.', 'warn');
      else status(escH(e.message[0].toUpperCase() + e.message.slice(1)) + '.', 'err');
      return;
    }
    finally { loading = false; clearInterval(tick); $('loader').style.display = 'none'; $('btnBuild').disabled = false; }
    status((dataInfo.fresh ? `Завантажено ${dataInfo.mb.toFixed(1)} МБ даних OSM.` : 'Дані OSM взято з кешу браузера.') +
      (dataInfo.demErr ? ` <span class="warn">Висоти не завантажились (${escH(dataInfo.demErr)}), земля буде пласкою.</span>` : ''));
  }
  if ($('map').style.display !== 'none') showTab('prev');
  announce = true;
  await compile();
  if (world && world.key === worldKey(readOpts())) announce = false;
}
$('btnCancelLoad').onclick = () => { $('btnCancelLoad').disabled = true; $('loaderText').textContent = 'Скасування…'; engine.call({ cmd: 'abort' }); };
$('btnBuild').onclick = () => build(false);

window.addEventListener('beforeunload', e => { if (loading) { e.preventDefault(); e.returnValue = ''; } });
