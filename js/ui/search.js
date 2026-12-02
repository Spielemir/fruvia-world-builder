// Пошук місця (Nominatim, запасний — Photon).
import { $, escH, status } from './dom.js?v=1.5';
import { map } from './map.js?v=1.5';
import { showTab } from './tabs.js?v=1.5';

$('btnFind').onclick = async () => {
  const q = $('q').value.trim();
  if (!q) return;
  showTab('map');
  const ll = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)\s*$/);   // координати «50.75, 25.33»
  if (ll) { map.setView([+ll[1], +ll[2]], 15); status('Перехід до координат ' + escH(q)); return; }
  status('Пошук…');
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=uk&q=' + encodeURIComponent(q));
    const j = await r.json();
    if (!j.length) { status('Нічого не знайдено', 'warn'); return; }
    const [s, n, w, e] = j[0].boundingbox.map(Number);
    map.fitBounds([[s, w], [n, e]]);
    status(escH(j[0].display_name));
    return;
  } catch (e) { /* заблокували — пробуємо Photon */ }
  try {
    const r = await fetch('https://photon.komoot.io/api/?limit=1&q=' + encodeURIComponent(q));
    const f = (await r.json()).features[0];
    if (!f) { status('Нічого не знайдено', 'warn'); return; }
    const ex = f.properties.extent;   // [захід, північ, схід, південь]
    if (ex) map.fitBounds([[ex[3], ex[0]], [ex[1], ex[2]]]);
    else map.setView([f.geometry.coordinates[1], f.geometry.coordinates[0]], 14);
    status(escH(f.properties.name || q));
  } catch (e) { status('Помилка пошуку: ' + escH(e.message), 'err'); }
};
$('q').onkeydown = e => { if (e.key === 'Enter') $('btnFind').click(); };
