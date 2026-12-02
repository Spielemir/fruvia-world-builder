// Поточний проєкт: збереження в браузері, відкриття.
import { IDB } from '../engine/cache.js?v=1.4';
import { applyWorld, resetWorld, world } from './data.js?v=1.4';
import { $, fmtTime, status, uid } from './dom.js?v=1.4';
import { resetHistory } from './history.js?v=1.4';
import { hideHome } from './hub.js?v=1.4';
import { renderInspector } from './inspector.js?v=1.4';
import { map } from './map.js?v=1.4';
import { applyOpts, readOpts, updateScaleInfo } from './settings.js?v=1.4';
import { showTab } from './tabs.js?v=1.4';
import { redrawAll, resetSel } from './zones.js?v=1.4';

export const newProject = name => ({ version: 5, id: uid(), name: name || 'Новий проєкт', zones: [], pins: [], opts: null, view: null,
                              created: Date.now(), updated: Date.now() });
export const store = {
  index() { try { return JSON.parse(localStorage.getItem('rmb_index') || '[]'); } catch (e) { return []; } },
  setIndex(a) { localStorage.setItem('rmb_index', JSON.stringify(a)); },
  load(id) { try { return JSON.parse(localStorage.getItem('rmb_p_' + id)); } catch (e) { return null; } },
  put(p, thumb) {
    localStorage.setItem('rmb_p_' + p.id, JSON.stringify(p));
    const idx = this.index(), old = idx.find(e => e.id === p.id);
    const entry = { id: p.id, name: p.name, updated: p.updated, zones: p.zones.length, pins: p.pins.length, thumb: thumb || (old && old.thumb) || null };
    this.setIndex([entry, ...idx.filter(e => e.id !== p.id)]);
  },
  remove(id) { localStorage.removeItem('rmb_p_' + id); this.setIndex(this.index().filter(e => e.id !== id)); },
};
try {   // перенесення проєкту з першої версії
  const old = localStorage.getItem('rmb_project');
  if (old) { const p = Object.assign(newProject(), JSON.parse(old)); p.id = p.id || uid(); store.put(p); localStorage.removeItem('rmb_project'); }
} catch (e) { }

export let project = newProject(), projectOpen = false;
export function setProjectOpen(v) { projectOpen = v; }

export function save(thumb) {
  if (!projectOpen) return;
  project.name = $('projName').value.trim() || project.name;
  project.opts = readOpts();
  project.view = { c: map.getCenter(), z: map.getZoom() };
  project.updated = Date.now();
  try { store.put(project, thumb); $('saveState').textContent = 'Збережено о ' + fmtTime(project.updated); }
  catch (e) { $('saveState').textContent = ''; status('Сховище браузера заповнене — збережіть проєкт у .json.', 'err'); }
}

export function loadProject(p) {
  project = Object.assign(newProject(), p);
  if (!project.id) project.id = uid();
  projectOpen = true;
  $('projName').value = project.name || '';
  if (project.opts) applyOpts(project.opts);
  resetWorld();
  resetSel();
  redrawAll();
  hideHome();
  if (project.zones.length) map.fitBounds(L.latLngBounds(project.zones.flatMap(z => z.pts)).pad(0.2));
  else if (project.view) map.setView(project.view.c, project.view.z);
  updateScaleInfo();
  resetHistory();
  renderInspector();
  $('saveState').textContent = project.updated ? 'Збережено о ' + fmtTime(project.updated) : '';
  status(project.zones.length ? 'Проєкт відкрито. Натисніть «Зібрати» (B), щоб згенерувати мапу.' : 'Новий проєкт. Знайдіть місто й виділіть першу зону.');
  showTab('map');
  const id = project.id;   // остання компіляція цього проєкту — показуємо одразу, без збирання
  IDB.get('world', id).then(w => { if (w && w.v === 6 && project.id === id && !world) applyWorld(w, true); });
}
