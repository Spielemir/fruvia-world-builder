// Команди двигуна: load / build / export / abort. Працює у фоновому потоці або в основному.
import { buildCity } from '../core/build.js?v=1.4';
import { prepareOSM } from '../core/osm.js?v=1.4';
import { toRbxmx } from '../core/rbxmx.js?v=1.4';
import { hashStr, IDB } from './cache.js?v=1.4';
import { fetchOSM, OSM_V } from './overpass.js?v=1.4';
import { packWorld } from './pack.js?v=1.4';

export const ENGINE = { data: null, dkey: null, built: new Map(), pruned: false, abort: null };
export async function engineHandle(m, progress = () => { }) {
  if (m.cmd === 'ping') return { msg: { pong: true } };
  if (m.cmd === 'abort') { if (ENGINE.abort) ENGINE.abort.abort(); return { msg: { ok: true } }; }
  if (m.cmd === 'load') {   // дані OSM: з кешу або з Overpass → підготовка
    if (!ENGINE.pruned) { ENGINE.pruned = true; IDB.prune('osm', v => v.v === OSM_V && Date.now() - v.time < 14 * 864e5); }
    let signal = null;
    if (!m.cacheOnly) { ENGINE.abort = new AbortController(); signal = ENGINE.abort.signal; }
    const r = await fetchOSM(m.boxes, { signal, progress, force: m.force, cacheOnly: m.cacheOnly });
    if (r.miss) return { msg: { miss: true } };
    progress({ phase: 'prepare' });
    ENGINE.data = prepareOSM({ elements: r.elements }, m.boxes);
    ENGINE.dkey = hashStr(r.keys.join(','));
    ENGINE.built.clear();
    const D = ENGINE.data;
    return { msg: { dkey: ENGINE.dkey, time: r.oldest, cached: !r.fresh, fresh: r.fresh, parts: r.total, mb: r.mb,
                    counts: { elements: r.elements.length, buildings: D.B.length, roads: D.roads.length, rails: D.rails.length } } };
  }
  if (m.cmd === 'build' || m.cmd === 'export') {
    if (!ENGINE.data || ENGINE.dkey !== m.dkey) return { msg: { nodata: true } };
    let R = ENGINE.built.get(m.key);
    const t0 = Date.now();
    if (!R) {
      R = buildCity(ENGINE.data, m.project, m.opts);
      ENGINE.built.set(m.key, R);
      if (ENGINE.built.size > 2) ENGINE.built.delete(ENGINE.built.keys().next().value);
    }
    if (m.cmd === 'build') {
      const w = packWorld(R, m.opts.ground);
      w.ms = Date.now() - t0;
      return { msg: { world: w }, transfer: [w.B.buffer, w.BC.buffer, w.C.buffer, w.CC.buffer, w.G.grid.buffer] };
    }
    R.root.name = m.modelName || 'City';
    const blob = new Blob([toRbxmx(R.root)], { type: 'application/xml' });
    return { msg: { blob, size: blob.size } };
  }
  throw new Error('невідома команда ' + m.cmd);
}
