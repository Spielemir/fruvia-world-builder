import { CATS, STUDS_PER_M } from '../core/config.js?v=2.0';
import { autoScale, makeLayout, zonesToMetres } from '../core/layout.js?v=2.0';
import { scheduleCompile } from './data.js?v=2.0';
import { $, LAYERS } from './dom.js?v=2.0';
import { record } from './history.js?v=2.0';
import { openSec } from './panels.js?v=2.0';
import { project, save } from './project.js?v=2.0';
import { renderLists } from './zones.js?v=2.0';

$('legend').innerHTML = Object.entries(CATS).map(([k, c]) =>
  `<tr><td><span class="sw" style="background:rgb(${c.rgb})"></span>${c.name}</td><td class="n" id="n_${k}">–</td>` +
  `<td class="c"><input type="checkbox" id="c_${k}" checked title="Генерувати цей тип"></td></tr>`).join('');

export const RAIL_CHECKS = ['r_light', 'r_tram', 'r_disused', 'r_smooth', 'r_rails', 'r_platforms', 'r_stations', 'r_crossings'];
export function readOpts() {

  const v = id => $(id) ? $(id).value : undefined, chk = id => $(id) ? $(id).checked : true;
  const num = (id, d, min) => { const x = parseFloat(v(id)); return Math.max(min, isFinite(x) ? x : d); };
  const layers = {}, cats = {}, rail = { service: v('r_service'), bedW: num('r_bedW', 10, 6), gauge: num('r_gauge', 5, 2) };
  for (const k of LAYERS) layers[k] = chk('L_' + k);
  for (const c in CATS) cats[c] = chk('c_' + c);
  for (const id of RAIL_CHECKS) rail[id.slice(2)] = chk(id);
  rail.gauge = Math.min(rail.gauge, rail.bedW - 1);
  return {
    preset: v('preset'), scale: v('scale') === 'auto' ? 'auto' : +v('scale'), maxSize: num('maxSize', 6000, 1000), seam: num('seam', 0, 0),
    layout: v('layout') || 'center',
    layers, cats, rail, sidewalks: v('sidewalks'), paths: v('paths'), service: v('service'), garages: v('garages'), ground: v('ground'),
    floorH: num('floorH', 12, 8), laneW: num('laneW', 10, 6), sideW: num('sideW', 6, 2), minSide: num('minSide', 14, 8),
    relief: num('relief', 1, 0), reliefSmooth: num('reliefSmooth', 1, 0.25),
  };
}
export function applyOpts(o) {
  const set = (id, val) => { if (val !== undefined && $(id)) $(id).value = val; };
  set('preset', o.preset || 'custom'); set('scale', String(o.scale)); set('maxSize', o.maxSize); set('seam', o.seam);
  set('layout', o.layout || 'center');
  for (const k of ['sidewalks', 'paths', 'service', 'garages', 'ground', 'floorH', 'laneW', 'sideW', 'minSide']) set(k, o[k]);
  set('relief', o.relief === undefined ? '0' : String(o.relief));
  set('reliefSmooth', o.reliefSmooth === undefined ? '1' : String(o.reliefSmooth));
  if (o.layers) for (const k of LAYERS) if (k in o.layers) $('L_' + k).checked = o.layers[k];
  for (const c in CATS) $('c_' + c).checked = !(o.cats && o.cats[c] === false);
  if (o.rail) {
    set('r_service', o.rail.service); set('r_bedW', o.rail.bedW); set('r_gauge', o.rail.gauge);
    for (const id of RAIL_CHECKS) if (id.slice(2) in o.rail) $(id).checked = o.rail[id.slice(2)];
  }
}

export const PRESETS = {
  city: { layout: 'center', L_buildings: 1, L_roads: 1, L_rails: 1, L_water: 1, L_cover: 1, L_spawn: 1, sidewalks: 'auto', paths: 'auto', service: 'auto', garages: 'auto',
          r_service: 'auto', r_light: 1, r_tram: 1, r_disused: 0, r_smooth: 1, r_rails: 1, r_platforms: 1, r_stations: 1, r_crossings: 1 },
  rail: { layout: 'chain', L_buildings: 1, L_roads: 1, L_rails: 1, L_water: 1, L_cover: 1, L_spawn: 1, sidewalks: 'auto', paths: 'no', service: 'no', garages: 'no',
          r_service: 'yes', r_light: 1, r_tram: 0, r_disused: 0, r_smooth: 1, r_rails: 1, r_platforms: 1, r_stations: 1, r_crossings: 1 },
  net:  { L_buildings: 0, L_roads: 1, L_rails: 1, L_water: 1, L_cover: 0, L_spawn: 0, sidewalks: 'no', paths: 'no', service: 'auto', garages: 'no',
          r_service: 'auto', r_light: 1, r_tram: 1, r_disused: 0, r_smooth: 1, r_rails: 0, r_platforms: 1, r_stations: 1, r_crossings: 1 },
};
$('preset').onchange = () => {
  const P = PRESETS[$('preset').value];
  if (!P) return;
  for (const id in P) { const el = $(id); if (el.type === 'checkbox') el.checked = !!P[id]; else el.value = P[id]; }
  for (const c in CATS) $('c_' + c).checked = true;
  if ($('preset').value === 'rail') openSec('rail', true);
  settingsChanged();
};

const scaleCache = {};
export function updateScaleInfo() {
  const o = readOpts();
  $('maxSizeRow').style.display = o.scale === 'auto' ? '' : 'none';
  if (!project.zones.length) { $('scaleInfo').textContent = 'Додайте зону, щоб розрахувати габарити мапи.'; $('scaleBadge').textContent = '—'; return; }
  const key = JSON.stringify([project.zones.map(z => z.pts), o.scale, o.maxSize, o.seam, o.layout]);
  if (key !== scaleCache.key) {
    const all = project.zones.flatMap(z => z.pts);
    const lat0 = all.reduce((t, p) => t + p[0], 0) / all.length, lon0 = all.reduce((t, p) => t + p[1], 0) / all.length;
    const zones = zonesToMetres(project, lat0, lon0);
    const N = o.scale === 'auto' ? autoScale(zones, o) : o.scale;
    Object.assign(scaleCache, { key, N, lay: makeLayout(zones, STUDS_PER_M / N, o.seam, [], o.layout) });
  }
  const { N, lay } = scaleCache;
  const secs = Math.max(lay.sizeX, lay.sizeZ) / (16.67 * STUDS_PER_M);
  $('scaleBadge').textContent = '1:' + N;
  $('scaleInfo').innerHTML = `1 км = ${Math.round(1000 * STUDS_PER_M / N)} studs, габарит <code>${Math.round(lay.sizeX)}×${Math.round(lay.sizeZ)}</code>, ` +
    `проїзд на 60 км/год ≈ ${Math.round(secs)} с` + (N >= 3 ? '<br><span class="warn">Сильне стиснення: дрібні будівлі й провулки фільтруються.</span>' : '');
}

export function reliefUi() {
  const parts = $('ground').value === 'parts';
  $('relief').disabled = $('reliefSmooth').disabled = parts;
  $('reliefNote').innerHTML = parts ? '<span class="warn">Рельєф будується лише з поверхнею Terrain (розділ «Шари»).</span>'
    : 'Земля під дорогами, коліями й будинками вирівнюється, вода лягає в русла, круті схили стають скелями.';
}
export function settingsChanged() {
  reliefUi();
  updateScaleInfo();
  scheduleCompile();
}
$('left').addEventListener('input', e => {
  if (/^(q|preset)$/.test(e.target.id) || e.target.closest('#zoneList,#pinList')) return;
  if (!/^relief/.test(e.target.id)) $('preset').value = 'custom';
  settingsChanged();
});

export function changed(geom) { record(); afterChange(geom); }
export function afterChange(geom) {
  save();
  renderLists();
  updateScaleInfo();
  if (geom) scheduleCompile();
}
