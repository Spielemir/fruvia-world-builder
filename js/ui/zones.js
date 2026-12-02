import { inPoly } from '../core/geometry.js?v=2.0';
import { $, escH, icon, uid, ZCOL } from './dom.js?v=2.0';
import { map, MID_ICON, MOVE_ICON, PIN_ICON, VTX_ICON } from './map.js?v=2.0';
import { project } from './project.js?v=2.0';
import { changed } from './settings.js?v=2.0';
import { showTab } from './tabs.js?v=2.0';
import { mode, showHint } from './tools.js?v=2.0';

export const zL = new Map(), pL = new Map();
export let sel = null, handles = [];
export function resetSel() { sel = null; }

export function zoneColor(z) { return ZCOL[project.zones.indexOf(z) % ZCOL.length]; }
export const rectPts = b => [[b.getSouth(), b.getWest()], [b.getNorth(), b.getWest()], [b.getNorth(), b.getEast()], [b.getSouth(), b.getEast()]];

export function drawZone(z) {
  const poly = L.polygon(z.pts, { color: zoneColor(z), weight: z.id === sel ? 3 : 2, fillOpacity: 0.08 }).addTo(map);
  poly.bindTooltip(escH(z.name), { permanent: true, direction: 'center', className: 'ztip' });
  poly.on('click', e => { if (mode !== 'none') return; L.DomEvent.stopPropagation(e); select(z.id); });
  zL.set(z.id, poly);
}
export function drawPin(p) {
  const m = L.marker([p.lat, p.lng], { draggable: true, icon: PIN_ICON }).addTo(map);
  m.bindTooltip(escH(p.name), { permanent: true, direction: 'top', offset: [0, -22], className: 'ptip' });
  m.on('dragend', () => { const ll = m.getLatLng(); p.lat = ll.lat; p.lng = ll.lng; ensurePinZone(p); changed(true); });
  pL.set(p.id, m);
}
export function redrawAll() {
  zL.forEach(l => map.removeLayer(l)); pL.forEach(l => map.removeLayer(l));
  zL.clear(); pL.clear(); clearHandles();
  project.zones.forEach(drawZone);
  project.pins.forEach(drawPin);
  if (sel && project.zones.some(z => z.id === sel)) select(sel); else { sel = null; renderLists(); }
}
export function clearHandles() { handles.forEach(h => map.removeLayer(h)); handles = []; }

export function select(id) {
  clearHandles();
  sel = id;
  zL.forEach((l, k) => l.setStyle({ weight: k === id ? 3 : 2 }));
  const z = project.zones.find(z => z.id === id);
  if (z) {
    const poly = zL.get(z.id);
    z.pts.forEach((pt, i) => {
      const h = L.marker(pt, { draggable: true, icon: VTX_ICON }).addTo(map);
      h.on('drag', e => moveVertex(z, i, e.target.getLatLng()));
      h.on('dragend', () => { select(z.id); changed(true); });
      h.on('contextmenu', () => {
        if (z.pts.length <= 3) return;
        z.type = 'poly'; z.pts.splice(i, 1); poly.setLatLngs(z.pts); select(z.id); changed(true);
      });
      handles.push(h);
    });
    z.pts.forEach((pt, i) => {
      const nx = z.pts[(i + 1) % z.pts.length];
      const h = L.marker([(pt[0] + nx[0]) / 2, (pt[1] + nx[1]) / 2], { draggable: true, icon: MID_ICON }).addTo(map);
      let ins = -1;
      h.on('dragstart', () => { const ll = h.getLatLng(); z.type = 'poly'; z.pts.splice(i + 1, 0, [ll.lat, ll.lng]); ins = i + 1; });
      h.on('drag', e => { const ll = e.target.getLatLng(); z.pts[ins] = [ll.lat, ll.lng]; poly.setLatLngs(z.pts); });
      h.on('dragend', () => { select(z.id); changed(true); });
      handles.push(h);
    });
    const cen = [z.pts.reduce((t, p) => t + p[0], 0) / z.pts.length, z.pts.reduce((t, p) => t + p[1], 0) / z.pts.length];
    const mh = L.marker(cen, { draggable: true, icon: MOVE_ICON, title: 'Перемістити зону' }).addTo(map);
    let start = null, orig = null;
    mh.on('dragstart', () => { start = mh.getLatLng(); orig = z.pts.map(p => p.slice()); handles.forEach(h => { if (h !== mh) h.setOpacity(0); }); });
    mh.on('drag', e => {
      const ll = e.target.getLatLng(), dl = ll.lat - start.lat, dg = ll.lng - start.lng;
      z.pts = orig.map(([a, b]) => [a + dl, b + dg]);
      poly.setLatLngs(z.pts);
    });
    mh.on('dragend', () => { select(z.id); changed(true); });
    handles.push(mh);
  }
  renderLists();
  showHint();
}

export function moveVertex(z, i, ll) {
  if (z.type === 'rect') {
    const o = z.pts[(i + 2) % 4];
    z.pts = rectPts(L.latLngBounds([[ll.lat, ll.lng], o]));
    handles.forEach((h, k) => { if (k < 4 && k !== i) h.setLatLng(z.pts[k]); });
  } else z.pts[i] = [ll.lat, ll.lng];
  zL.get(z.id).setLatLngs(z.pts);
}

export function addZone(type, pts, name) {
  const z = { id: uid(), type, name: name || `Зона ${project.zones.length + 1}`, pts };
  project.zones.push(z);
  drawZone(z);
  return z;
}
export function removeZone(id) {
  project.zones = project.zones.filter(z => z.id !== id);
  if (sel === id) { sel = null; clearHandles(); }
  redrawAll();
  changed(true);
}
export function pointInZone(lat, lng, z) { return inPoly(lng, lat, z.pts.map(([a, b]) => [b, a])); }
export function ensurePinZone(p) {
  if (project.zones.some(z => pointInZone(p.lat, p.lng, z))) return;
  const dl = 150 / 110574, dg = 150 / (111320 * Math.cos(p.lat * Math.PI / 180));
  addZone('rect', [[p.lat - dl, p.lng - dg], [p.lat + dl, p.lng - dg], [p.lat + dl, p.lng + dg], [p.lat - dl, p.lng + dg]], `Навколо: ${p.name}`);
}
export function addPin(ll) {
  const p = { id: uid(), name: `Шпилька ${project.pins.length + 1}`, lat: ll.lat, lng: ll.lng };
  project.pins.push(p);
  drawPin(p);
  ensurePinZone(p);
  changed(true);
}
export function zoneAreaKm2(z) {
  const lat0 = z.pts[0][0], kx = Math.cos(lat0 * Math.PI / 180) * 111.32, kz = 110.574;
  let a = 0;
  for (let i = 0, j = z.pts.length - 1; i < z.pts.length; j = i++)
    a += (z.pts[j][1] * kx) * (z.pts[i][0] * kz) - (z.pts[i][1] * kx) * (z.pts[j][0] * kz);
  return Math.abs(a / 2);
}

export function renderLists() {
  const total = project.zones.reduce((t, z) => t + zoneAreaKm2(z), 0);
  $('zonesBadge').textContent = project.zones.length ? `${total.toFixed(2)} км²` : '';
  $('zoneList').innerHTML = project.zones.length ? project.zones.map(z => `
    <div class="item ${z.id === sel ? 'sel' : ''}" data-id="${z.id}" data-kind="zone">
      <span class="dot" style="background:${zoneColor(z)}"></span>
      <input value="${escH(z.name)}" data-act="name" spellcheck="false">
      <span class="meta">${zoneAreaKm2(z).toFixed(2)} км²</span>
      ${project.zones.indexOf(z) ? `<button data-act="up" title="Раніше в порядку (для компонування ланцюжком)">${icon('up', 'sm')}</button>` : ''}
      <button data-act="go" title="Показати">${icon('target', 'sm')}</button>
      <button data-act="del" title="Видалити">${icon('x', 'sm')}</button>
    </div>`).join('')
    : '<div class="empty">Зон ще немає. Виділіть ділянку інструментом <b>Рамка</b> (<kbd>R</kbd>) або <b>Контур</b> (<kbd>P</kbd>) на панелі зліва від карти.</div>';
  $('pinList').innerHTML = project.pins.map(p => `
    <div class="item" data-id="${p.id}" data-kind="pin">
      <span style="color:#e8664f;display:flex">${icon('pin', 'sm')}</span>
      <input value="${escH(p.name)}" data-act="name" spellcheck="false">
      <button data-act="go" title="Показати">${icon('target', 'sm')}</button>
      <button data-act="del" title="Видалити">${icon('x', 'sm')}</button>
    </div>`).join('');
  showHint();
}

for (const box of [$('zoneList'), $('pinList')]) {
  box.addEventListener('change', e => {
    const row = e.target.closest('.item');
    if (!row || e.target.dataset.act !== 'name') return;
    const isZone = row.dataset.kind === 'zone';
    const it = (isZone ? project.zones : project.pins).find(x => x.id === row.dataset.id);
    it.name = e.target.value.trim() || it.name;
    (isZone ? zL : pL).get(it.id).setTooltipContent(escH(it.name));
    changed(!isZone);
  });
  box.addEventListener('click', e => {
    const btn = e.target.closest('button'), row = e.target.closest('.item');
    if (!row) return;
    const id = row.dataset.id, isZone = row.dataset.kind === 'zone';
    if (!btn) { if (isZone && e.target.tagName !== 'INPUT') { showTab('map'); select(id); } return; }
    showTab('map');
    if (btn.dataset.act === 'go') {
      if (isZone) { const z = project.zones.find(z => z.id === id); map.fitBounds(L.latLngBounds(z.pts).pad(0.2)); select(id); }
      else { const p = project.pins.find(p => p.id === id); map.setView([p.lat, p.lng], Math.max(map.getZoom(), 16)); }
    }
    if (btn.dataset.act === 'up' && isZone) {
      const i = project.zones.findIndex(z => z.id === id);
      if (i > 0) { [project.zones[i - 1], project.zones[i]] = [project.zones[i], project.zones[i - 1]]; redrawAll(); changed(true); }
      return;
    }
    if (btn.dataset.act === 'del') {
      if (isZone) removeZone(id);
      else { map.removeLayer(pL.get(id)); pL.delete(id); project.pins = project.pins.filter(p => p.id !== id); changed(true); }
    }
  });
}
