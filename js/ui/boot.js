import { IDB } from '../engine/cache.js?v=2.0';
import { DEM_V } from '../engine/dem.js?v=2.0';
import { OSM_V } from '../engine/overpass.js?v=2.0';
import { $ } from './dom.js?v=2.0';
import { drawTopo } from './topo.js?v=2.0';

const DAY = 864e5;

export async function cleanCache() {
  const index = (() => { try { return JSON.parse(localStorage.getItem('rmb_index') || '[]'); } catch (e) { return []; } })();
  const live = index.filter(e => localStorage.getItem('rmb_p_' + e.id) !== null);
  if (live.length !== index.length) localStorage.setItem('rmb_index', JSON.stringify(live));
  const ids = new Set(live.map(e => e.id));
  let removed = 0;
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const k = localStorage.key(i);
    if (k && k.startsWith('rmb_p_') && !ids.has(k.slice(6))) { localStorage.removeItem(k); removed++; }
  }
  const now = Date.now();
  removed += await IDB.sweep('world', (k, v) => ids.has(k) && v.v === 7);
  removed += await IDB.sweep('osm', (k, v) => v.v === OSM_V && now - v.time < 14 * DAY);
  removed += await IDB.sweep('dem', (k, v) => v.v === DEM_V && now - v.time < 90 * DAY);
  return removed;
}

export async function storageMB() {
  try { const e = await navigator.storage.estimate(); return e.usage / 1048576; } catch (e) { return null; }
}

export async function boot(then) {
  document.querySelectorAll('canvas.topo').forEach(drawTopo);
  const sp = $('splash'), t0 = performance.now();
  try { await Promise.race([cleanCache(), new Promise(r => setTimeout(r, 2500))]); } catch (e) { }
  const left = 450 - (performance.now() - t0);
  if (left > 0) await new Promise(r => setTimeout(r, left));
  then();
  sp.classList.add('out');
  setTimeout(() => sp.remove(), 400);
}
