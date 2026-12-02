import { CATS, COVER, RAIL_STYLE } from '../core/config.js?v=2.0';
import { build, compiling, covered, dataInfo, engine, loadData, loading, projState, setBusy, world, worldKey } from './data.js?v=2.0';
import { $, escH, fmtDate, icon, status, toast } from './dom.js?v=2.0';
import { fileBase, modelName } from './hub.js?v=2.0';
import { readOpts } from './settings.js?v=2.0';

export let exporting = false;

export function renderInspector() {
  const box = $('inspBody'), w = world;
  if (!w) {
    box.innerHTML = '<div class="empty">Мапу ще не зібрано.<br>Виділіть зони й натисніть <b>Зібрати</b> або <kbd>B</kbd>.</div>';
    return;
  }
  const st = w.st, [W, H] = w.ext, parts = w.parts;
  const kpi = (v, t) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`;
  const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
  const sw = rgb => `<span class="sw" style="background:rgb(${rgb})"></span>`;
  let html = '<div class="kpis">' + kpi('1:' + st.N, 'масштаб') + kpi(`${Math.round(W)}×${Math.round(H)}`, 'studs') +
    kpi(parts.toLocaleString('uk-UA'), 'деталей') + kpi(st.kept, 'будівель') + kpi(st.roads, 'доріг') + kpi(st.railKm.toFixed(1) + ' км', 'колій') + '</div>';
  html += '<div class="subh">Деталі</div><dl class="dl">' +
    row('Зони / кластери', `${st.zones} / ${st.clusters}`) + row('Станції', st.stations) + row('Платформи', st.platforms) +
    row('Переїзди', st.crossings) + row('Мости', st.bridges) +
    (st.zones > 1 ? row('Зшито на стиках зон', `${st.joins || 0} доріг, ${st.railJoins || 0} колій`) + row('Межові вулиці', st.seams || 0) : '') +
    (st.relief ? row('Рельєф', `${Math.round(st.relief.hi - st.relief.lo)} м (${Math.round(st.relief.top - st.relief.bottom)} studs)` +
      (st.relief.k !== 1 ? `, ×${st.relief.k}` : '')) : '') +
    (w.ground === 'terrain' ? row(st.relief ? 'Шматки Terrain' : 'Блоки Terrain', st.blocks) : '') +
    row(`Малі будівлі (< ${st.minArea} м²)`, st.genDrop) + row('Не вмістились', st.colDrop) + (st.off ? row('Вимкнені типи', st.off) : '') +
    row('Компіляція', `${(w.wall / 1000).toFixed(2)} с`) + '</dl>';
  if (st.reliefOff) html += `<div class="alert warn">Земля пласка: ${escH(st.reliefOff)}.</div>`;
  if (Math.max(W, H) / 2 > 10000) html += '<div class="alert warn">Мапа дуже далеко від центру координат, у Roblox можливі похибки фізики. Оберіть дрібніший масштаб.</div>';
  if (parts > 100000) html += '<div class="alert warn">Понад 100 тис. деталей, Studio може гальмувати. Вимкніть частину шарів або зменште зони.</div>';

  html += '<div class="subh">Легенда</div>';
  const seen = new Set();
  COVER.forEach((it, code) => { if (it && w.cover.includes(code) && !seen.has(it[0])) { seen.add(it[0]); html += `<div class="lg">${sw(it[1])}${it[0]}</div>`; } });
  if (st.roads) html += `<div class="lg">${sw([58, 60, 64])}Дороги</div>`;
  for (const k in RAIL_STYLE) if (st.railByKind[k]) html += `<div class="lg">${sw(RAIL_STYLE[k].rgb)}${RAIL_STYLE[k].name}<b>${st.railByKind[k].toFixed(1)} км</b></div>`;
  if (st.platforms) html += `<div class="lg">${sw([178, 172, 160])}Платформи<b>${st.platforms}</b></div>`;
  for (const k in CATS) if (st.byCat[k]) html += `<div class="lg">${sw(CATS[k].rgb)}${CATS[k].name}<b>${st.byCat[k]}</b></div>`;

  const mn = modelName().replace(/"/g, '');
  html += '<div class="subh">Експорт у Roblox Studio</div>' +
    `<button class="primary block" id="btnExport2">${icon('download')}Експортувати .rbxmx</button>` +
    `<p class="note" style="margin:6px 0 0">Файл: <code>${escH(fileBase())}.rbxmx</code></p>` +
    '<ol class="steps" style="margin-top:10px"><li>Workspace → ПКМ → <b>Insert from File…</b></li>' +
    (w.ground === 'terrain' ? '<li>View → <b>Command Bar</b>, виконайте команду:</li></ol>' +
      `<div class="cmdrow"><input id="cmd" readonly value="require(workspace[&quot;${escH(mn)}&quot;].TerrainBuilder)()"><button class="icon" id="btnCopy" title="Копіювати">${icon('copy', 'sm')}</button></div>` +
      (st.relief ? '<p class="note" style="margin:6px 0 0">Рельєф будується шматками, прогрес видно в Output. Щоб спершу стерти старий Terrain: <code>…TerrainBuilder)(nil, true)</code></p>' : '')
      : '<li>Земля вже складається з Part-ів, команда не потрібна.</li></ol>');
  const dnote = dataInfo
    ? `${dataInfo.cached ? 'З кешу браузера' : 'Завантажено з Overpass'} ${fmtDate(dataInfo.time)}, ${dataInfo.mb.toFixed(1)} МБ` +
      (dataInfo.dem ? `; висоти: ${dataInfo.dem.tiles} тайлів` : dataInfo.demErr ? '; висоти недоступні' : '')
    : `Мапу відкрито зі збереження (${fmtDate(w.time)}). Дані підтягнуться з кешу, щойно щось зміните.`;
  html += '<div class="subh">Дані OpenStreetMap</div>' +
    `<p class="note" style="margin:0 0 8px">${dnote}</p>` +
    `<button class="block" id="btnReload">${icon('refresh', 'sm')}Оновити дані з OSM</button>`;
  box.innerHTML = html;
  $('btnExport2').onclick = exportMap;
  $('btnReload').onclick = () => build(true);
  if ($('btnCopy')) $('btnCopy').onclick = copyCmd;
}

export async function exportMap() {
  if (!world || exporting) return;
  exporting = true;
  setBusy('Експорт .rbxmx');
  $('btnExport').disabled = true;
  try {
    const o = readOpts();
    const ask = () => engine.call({ cmd: 'export', key: worldKey(o), dkey: dataInfo && dataInfo.dkey, project: projState(), opts: o, modelName: modelName() });
    let r = dataInfo && covered() ? await ask() : { nodata: true };
    if (r.nodata) {
      if (loading) throw new Error('зачекайте, поки завантажаться дані');
      setBusy('Підготовка даних');
      if (!(await loadData(false, true))) throw new Error('даних немає в кеші, натисніть «Зібрати» (B)');
      setBusy('Експорт .rbxmx');
      r = await ask();
    }
    if (r.error) throw new Error(r.error);
    if (!r.blob) throw new Error('двигун не повернув файл');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(r.blob);
    a.download = fileBase() + '.rbxmx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    status(`Експортовано ${escH(a.download)} (${(r.size / 1048576).toFixed(1)} МБ). У Studio: Workspace → Insert from File…`);
    toast(`Файл <b>${escH(a.download)}</b> готовий. У Studio: Workspace → ПКМ → Insert from File`, 'ok');
  } catch (e) { status('Експорт не вдався: ' + escH(e.message), 'err'); }
  finally { exporting = false; setBusy(compiling ? 'Компіляція світу' : null); $('btnExport').disabled = !world; }
}
$('btnExport').onclick = exportMap;
export function copyCmd() {
  const done = () => { status('Команду скопійовано. Вставте її в Command Bar у Studio.'); toast('Команду скопійовано'); };
  const el = $('cmd');
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(el.value).then(done, () => { el.select(); document.execCommand('copy'); done(); });
  else { el.select(); document.execCommand('copy'); done(); }
}
