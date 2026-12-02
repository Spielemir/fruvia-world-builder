// Команди двигуна: load / build / export / abort. Працює у фоновому потоці або в основному.
import { buildCity } from '../core/build.js';
import { prepareOSM } from '../core/osm.js';
import { toRbxmx } from '../core/rbxmx.js';
import { hashStr, IDB } from './cache.js';
import { NET, overpassFetch } from './overpass.js';
import { packWorld } from './pack.js';

export const ENGINE = { data: null, dkey: null, built: new Map(), pruned: false, abort: null };
export async function engineHandle(m, progress = () => { }) {
  if (m.cmd === 'ping') return { msg: { pong: true } };
  if (m.cmd === 'abort') { if (ENGINE.abort) ENGINE.abort.abort(); return { msg: { ok: true } }; }
  if (m.cmd === 'load') {   // дані OSM частинами: кожна — з кешу або з Overpass, потім усе разом → підготовка
    const maxAge = 14 * 864e5, n = m.queries.length, seen = new Set(), elements = [], keys = [];
    if (!ENGINE.pruned) { ENGINE.pruned = true; IDB.prune('osm', maxAge); }
    let mb = 0, oldest = Date.now(), fresh = 0, signal = null;
    if (!m.cacheOnly) { ENGINE.abort = new AbortController(); signal = ENGINE.abort.signal; }
    for (let i = 0; i < n; i++) {
      const q = m.queries[i], qk = hashStr(q);
      let hit = m.force ? null : await IDB.get('osm', qk), json;
      if (hit && !(Date.now() - hit.time < maxAge && typeof hit.text === 'string')) hit = null;
      if (hit) json = JSON.parse(hit.text);
      else {
        if (m.cacheOnly) return { msg: { miss: true } };
        const r = await overpassFetch(q, m.servers, signal, p => progress(Object.assign({ part: i + 1, of: n }, p)), Object.assign({}, NET, m.net));
        json = r.json;
        hit = { time: Date.now(), text: r.text };
        fresh++;
        IDB.put('osm', qk, hit);   // частина збережена: якщо далі щось зірветься, вдруге її не качаємо
      }
      for (const el of json.elements || []) {   // об'єкти на межі частин приходять двічі
        const k = el.type + el.id;
        if (!seen.has(k)) { seen.add(k); elements.push(el); }
      }
      mb += hit.text.length / 1048576;
      oldest = Math.min(oldest, hit.time);
      keys.push(qk + '.' + hit.time);
    }
    progress({ phase: 'prepare' });
    ENGINE.data = prepareOSM({ elements }, m.boxes);
    ENGINE.dkey = hashStr(keys.join(','));
    ENGINE.built.clear();
    const D = ENGINE.data;
    return { msg: { dkey: ENGINE.dkey, time: oldest, cached: !fresh, fresh, parts: n, mb,
                    counts: { elements: elements.length, buildings: D.B.length, roads: D.roads.length, rails: D.rails.length } } };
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
