// Інструменти малювання й гарячі клавіші.
import { build } from './data.js?v=1.4';
import { $ } from './dom.js?v=1.4';
import { undo } from './history.js?v=1.4';
import { homeOpen } from './hub.js?v=1.4';
import { map } from './map.js?v=1.4';
import { project, projectOpen, save } from './project.js?v=1.4';
import { changed } from './settings.js?v=1.4';
import { showTab } from './tabs.js?v=1.4';
import { addPin, addZone, rectPts, removeZone, sel, select } from './zones.js?v=1.4';

export let mode = 'none', draft = null;   // поточний інструмент і недомальована фігура

// ---------- інструменти малювання ----------
export const DRAFT = { color: '#d6a23a', weight: 2, dashArray: '5 4', fillOpacity: 0.08 };
export function setMode(m) {
  cancelDraft();
  mode = m === 'none' || mode === m ? 'none' : m;
  if (mode !== 'none') showTab('map');
  document.querySelectorAll('#mapTools button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  map.getContainer().style.cursor = mode === 'none' ? '' : 'crosshair';
  if (mode === 'poly' || mode === 'rect') map.doubleClickZoom.disable(); else map.doubleClickZoom.enable();
  if (mode !== 'none' && sel) select(null);
  showHint();
}
export function showHint() {
  const H = {
    rect: 'Клікніть перший кут, потім протилежний · <b>Esc</b> — скасувати',
    poly: 'Ставте вершини кліками · завершити: клік по першій точці, подвійний клік або <b>Enter</b> · <b>Backspace</b> — крок назад',
    pin: 'Клікніть об\'єкт, який обов\'язково має бути на мапі',
  };
  let txt = H[mode] || '';
  if (!txt && sel) txt = 'Тягніть вершини · точка на ребрі — нова вершина · ПКМ по вершині — видалити · <b>Delete</b> — видалити зону';
  if (!txt && projectOpen && !project.zones.length && $('map').style.display !== 'none')
    txt = 'Знайдіть місто в пошуку, потім виділіть ділянку: <b>R</b> — рамка, <b>P</b> — контур';
  $('hint').innerHTML = txt;
  $('hint').style.display = txt && $('map').style.display !== 'none' ? 'block' : 'none';
}
export function cancelDraft() {
  if (!draft) return;
  for (const k of ['layer', 'line', 'rubber']) if (draft[k]) map.removeLayer(draft[k]);
  draft = null;
}
export function finishPoly() {
  if (!draft || !draft.pts) return;
  const pts = [];
  for (const p of draft.pts)   // прибираємо дублікати від подвійного кліку
    if (!pts.length || map.latLngToContainerPoint(pts[pts.length - 1]).distanceTo(map.latLngToContainerPoint(p)) > 4) pts.push(p);
  cancelDraft();
  if (pts.length >= 3) { const z = addZone('poly', pts.map(p => [p.lat, p.lng])); setMode('none'); select(z.id); changed(true); }
  else setMode('none');
}
document.querySelectorAll('#mapTools button').forEach(b => b.onclick = () => setMode(b.dataset.mode));

map.on('click', e => {
  if (mode === 'rect') {
    if (!draft) { draft = { a: e.latlng, layer: L.rectangle(L.latLngBounds(e.latlng, e.latlng), DRAFT).addTo(map) }; return; }
    const b = L.latLngBounds(draft.a, e.latlng);
    cancelDraft();
    const z = addZone('rect', rectPts(b));
    setMode('none'); select(z.id); changed(true);
  } else if (mode === 'poly') {
    if (!draft) draft = { pts: [], line: L.polyline([], DRAFT).addTo(map), rubber: L.polyline([], { color: '#d6a23a', weight: 1, dashArray: '3 4' }).addTo(map) };
    if (draft.pts.length >= 3 && map.latLngToContainerPoint(draft.pts[0]).distanceTo(e.containerPoint) < 12) return finishPoly();
    draft.pts.push(e.latlng);
    draft.line.setLatLngs(draft.pts);
  } else if (mode === 'pin') {
    addPin(e.latlng);
    setMode('none');
  } else if (sel) select(null);
});
map.on('dblclick', () => { if (mode === 'poly' && draft && draft.pts.length >= 3) finishPoly(); });
map.on('mousemove', e => {
  $('cursorPos').textContent = `${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`;
  if (!draft) return;
  if (mode === 'rect') draft.layer.setBounds(L.latLngBounds(draft.a, e.latlng));
  if (mode === 'poly' && draft.pts.length) draft.rubber.setLatLngs([draft.pts[draft.pts.length - 1], e.latlng]);
});
map.on('moveend', () => { clearTimeout(map._st); map._st = setTimeout(() => save(), 800); });

document.addEventListener('keydown', e => {
  if (homeOpen()) return;
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.code === 'KeyS') { e.preventDefault(); $('btnSaveFile').click(); return; }
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (ctrl && e.code === 'KeyZ') { e.preventDefault(); undo(e.shiftKey ? 1 : -1); return; }
  if (ctrl && e.code === 'KeyY') { e.preventDefault(); undo(1); return; }
  if (ctrl || e.altKey) return;
  if (e.code === 'KeyR') setMode('rect');
  else if (e.code === 'KeyP') setMode('poly');
  else if (e.code === 'KeyM') setMode('pin');
  else if (e.code === 'KeyB') build(false);
  else if (e.code === 'Digit1') showTab('map');
  else if (e.code === 'Digit2') showTab('prev');
  else if (e.code === 'Digit3') showTab('v3d');
  else if (e.key === 'Escape') { cancelDraft(); setMode('none'); if (sel) select(null); }
  else if (e.key === 'Enter' && mode === 'poly') finishPoly();
  else if (e.key === 'Backspace' && mode === 'poly' && draft && draft.pts.length) { draft.pts.pop(); draft.line.setLatLngs(draft.pts); e.preventDefault(); }
  else if (e.key === 'Delete' && sel && mode === 'none') removeZone(sel);
});
