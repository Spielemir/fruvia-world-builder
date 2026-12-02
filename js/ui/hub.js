import { IDB } from '../engine/cache.js?v=2.0';
import { $, confirmBox, escH, fmtDate, icon, modal, status, toast, uid } from './dom.js?v=2.0';
import { renderInspector } from './inspector.js?v=2.0';
import { map } from './map.js?v=2.0';
import { loadProject, newProject, project, save, setProjectOpen, store } from './project.js?v=2.0';

const zonesLabel = n => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'зона' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'зони' : 'зон');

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
        <div class="cmeta">${zonesLabel(e.zones)}, ${fmtDate(e.updated)}</div></div>
      <div class="cact">
        <button data-act="dup" title="Дублювати">${icon('copy', 'sm')}</button>
        <button data-act="del" title="Видалити">${icon('trash', 'sm')}</button>
      </div>
    </div>`).join('')
    : `<div class="empty">${all.length ? 'Нічого не знайдено.' : 'Проєктів ще немає. Введіть назву вгорі й натисніть «Створити».'}</div>`;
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
$('hForm').onsubmit = e => e.preventDefault();
$('hSearch').oninput = showHome;
$('hOpen').onclick = () => $('fileOpen').click();
$('btnHome').onclick = showHome;
$('recent').addEventListener('wheel', e => {
  const el = $('recent');
  if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) { el.scrollLeft += e.deltaY; e.preventDefault(); }
}, { passive: false });
$('recent').onclick = e => {
  const card = e.target.closest('.card');
  if (!card) return;
  const id = card.dataset.id, btn = e.target.closest('button'), entry = store.index().find(x => x.id === id);
  if (btn && btn.dataset.act === 'del') {
    confirmBox('Видалити проєкт?', `«${escH(entry ? entry.name : '')}» зникне з цього браузера. Файли .json, які ви зберегли, лишаться.`, 'Видалити', true).then(ok => {
      if (!ok) return;
      store.remove(id);
      IDB.del('world', id);
      if (project.id === id) setProjectOpen(false);
      showHome();
      toast('Проєкт видалено');
    });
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
  } catch (err) { modal({ title: 'Не вдалося відкрити файл', html: `Це не схоже на проєкт Fruvia World Builder (${escH(err.message)}).` }); }
  e.target.value = '';
};
$('projName').onchange = () => { save(); renderInspector(); };
export const fileBase = () => (project.name || 'project').replace(/[^\wа-яіїєґ'-]+/gi, '_').replace(/^_+|_+$/g, '') || 'project';
export const modelName = () => (project.name || 'City').replace(/["\\[\]]/g, '').trim().slice(0, 60) || 'City';
