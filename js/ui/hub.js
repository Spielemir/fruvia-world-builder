// Стартовий екран зі списком проєктів, файли .json.
import { IDB } from '../engine/cache.js?v=1.5';
import { $, escH, fmtDate, icon, status, uid } from './dom.js?v=1.5';
import { renderInspector } from './inspector.js?v=1.5';
import { map } from './map.js?v=1.5';
import { loadProject, newProject, project, save, setProjectOpen, store } from './project.js?v=1.5';

export function showHome() {
  save();
  const q = $('hSearch').value.trim().toLowerCase();
  const all = store.index(), idx = all.filter(e => !q || e.name.toLowerCase().includes(q));
  $('recentCount').textContent = all.length ? String(all.length) : '';
  $('recent').innerHTML = idx.length ? idx.map((e, i) => `
    <div class="card" data-id="${e.id}">
      <div class="thumb">${e.thumb ? `<img src="${e.thumb}" alt="">` : icon('map')}</div>
      ${i === 0 && !q ? '<span class="tag">останній</span>' : ''}
      <div class="cbody"><div class="cname">${escH(e.name)}</div>
        <div class="cmeta">${e.zones} зон · ${e.pins} шпильок · ${fmtDate(e.updated)}</div></div>
      <div class="cact">
        <button data-act="dup" title="Дублювати">${icon('copy', 'sm')}</button>
        <button data-act="del" title="Видалити">${icon('trash', 'sm')}</button>
      </div>
    </div>`).join('')
    : `<div class="empty">${all.length ? 'Нічого не знайдено.' : 'Проєктів ще немає. Створіть перший ліворуч.'}</div>`;
  $('home').style.display = 'grid';
  setTimeout(() => $('hName').focus(), 50);
}
export function hideHome() { $('home').style.display = 'none'; setTimeout(() => map.invalidateSize(), 0); }
export const homeOpen = () => $('home').style.display !== 'none';

$('hNew').onclick = () => {
  const p = newProject($('hName').value.trim() || `Проєкт ${store.index().length + 1}`);
  p.view = { c: map.getCenter(), z: map.getZoom() };
  $('hName').value = '';
  loadProject(p);
  save();
};
$('hName').onkeydown = e => { if (e.key === 'Enter') $('hNew').click(); };
$('hSearch').oninput = showHome;
$('hOpen').onclick = () => $('fileOpen').click();
$('btnHome').onclick = showHome;
$('recent').onclick = e => {
  const card = e.target.closest('.card');
  if (!card) return;
  const id = card.dataset.id, btn = e.target.closest('button'), entry = store.index().find(x => x.id === id);
  if (btn && btn.dataset.act === 'del') {
    if (confirm(`Видалити проєкт «${entry ? entry.name : ''}» з браузера?`)) {
      store.remove(id);
      IDB.del('world', id);
      if (project.id === id) setProjectOpen(false);
      showHome();
    }
    return;
  }
  if (btn && btn.dataset.act === 'dup') {
    const p = store.load(id);
    if (p) {
      const nid = uid();
      IDB.get('world', id).then(w => { if (w) IDB.put('world', nid, w); });
      p.id = nid; p.name += ' (копія)'; p.updated = Date.now(); store.put(p, entry && entry.thumb); showHome();
    }
    return;
  }
  const p = store.load(id);
  if (p) loadProject(p);
};

$('btnSaveFile').onclick = () => {
  save();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(project, null, 1)], { type: 'application/json' }));
  a.download = fileBase() + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  status('Проєкт збережено у файл ' + escH(a.download));
};
$('fileOpen').onchange = async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const p = JSON.parse(await f.text());
    if (!Array.isArray(p.zones)) throw new Error('некоректний формат проєкту');
    loadProject(p);
    save();
    status('Відкрито проєкт ' + escH(project.name));
  } catch (err) { alert('Не вдалося прочитати файл: ' + err.message); }
  e.target.value = '';
};
$('projName').onchange = () => { save(); renderInspector(); };
export const fileBase = () => (project.name || 'project').replace(/[^\wа-яіїєґ'-]+/gi, '_').replace(/^_+|_+$/g, '') || 'project';
export const modelName = () => (project.name || 'City').replace(/["\\[\]]/g, '').trim().slice(0, 60) || 'City';
