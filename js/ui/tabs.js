// Вкладки Карта / План / 3D.
import { $ } from './dom.js?v=1.5';
import { map } from './map.js?v=1.5';
import { cv, paint, resizeCanvas } from './plan.js?v=1.5';
import { showHint } from './tools.js?v=1.5';
import { cur3d, fly, render3D } from './viewer3d.js?v=1.5';

export function showTab(t) {
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  $('map').style.display = t === 'map' ? '' : 'none';
  $('mapTools').style.display = t === 'map' ? 'flex' : 'none';
  cv.style.display = t === 'prev' ? 'block' : 'none';
  $('v3d').style.display = t === 'v3d' ? 'block' : 'none';
  $('tip').style.display = 'none';
  $('cursorPos').textContent = '';
  cur3d.visible = t === 'v3d';
  if (!cur3d.visible) { fly.keys.clear(); fly.drag = null; }
  if (t === 'map') map.invalidateSize();
  showHint();
  if (t === 'prev') { resizeCanvas(); paint(); }
  if (t === 'v3d') {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();   // щоб пробіл не «натискав» кнопку
    render3D();
  }
}
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
window.addEventListener('resize', () => { if (cv.style.display === 'block') { resizeCanvas(); paint(); } });
