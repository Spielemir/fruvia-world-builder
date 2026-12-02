import { buildCity } from '../core/build.js?v=2.0';
import { prepareOSM } from '../core/osm.js?v=2.0';
import { toRbxmx } from '../core/rbxmx.js?v=2.0';
import { hashStr } from './cache.js?v=2.0';
import { demPixelM, demSampler, fetchDEM } from './dem.js?v=2.0';
import { fetchOSM } from './overpass.js?v=2.0';
import { packWorld } from './pack.js?v=2.0';

export const ENGINE = { data: null, dkey: null, dem: null, built: new Map(), abort: null };
export async function engineHandle(m, progress = () => { }) {
  if (m.cmd === 'ping') return { msg: { pong: true } };
  if (m.cmd === 'abort') { if (ENGINE.abort) ENGINE.abort.abort(); return { msg: { ok: true } }; }
  if (m.cmd === 'load') {
    let signal = null;
    if (!m.cacheOnly) { ENGINE.abort = new AbortController(); signal = ENGINE.abort.signal; }

    let demErr = null;
    const [r, dem] = await Promise.all([
      fetchOSM(m.boxes, { signal, progress, force: m.force, cacheOnly: m.cacheOnly }),
      m.relief ? fetchDEM(m.boxes, { signal, progress, force: m.force, cacheOnly: m.cacheOnly }).catch(e => {
        if (signal && signal.aborted) throw e;
        demErr = e.message;
        return null;
      }) : null,
    ]);
    if (r.miss || (dem && dem.miss)) return { msg: { miss: true } };
    progress({ phase: 'prepare' });
    ENGINE.data = prepareOSM({ elements: r.elements }, m.boxes);
    const D = ENGINE.data;
    ENGINE.dem = dem ? { z: dem.z, elev: demSampler(dem), pxM: demPixelM(dem, D.lat0) } : null;
    ENGINE.dkey = hashStr(r.keys.join(',') + '|' + (dem ? dem.key : '-'));
    ENGINE.built.clear();
    return { msg: { dkey: ENGINE.dkey, time: r.oldest, cached: !r.fresh, fresh: r.fresh + (dem ? dem.fresh : 0), parts: r.total, mb: r.mb,
                    dem: dem ? { z: dem.z, tiles: dem.count, lo: dem.lo, hi: dem.hi } : null, demErr,
                    counts: { elements: r.elements.length, buildings: D.B.length, roads: D.roads.length, rails: D.rails.length } } };
  }
  if (m.cmd === 'build' || m.cmd === 'export') {
    if (!ENGINE.data || ENGINE.dkey !== m.dkey) return { msg: { nodata: true } };
    let R = ENGINE.built.get(m.key);
    const t0 = Date.now();
    if (!R) {
      R = buildCity(ENGINE.data, m.project, m.opts, ENGINE.dem);
      ENGINE.built.set(m.key, R);
      if (ENGINE.built.size > 2) ENGINE.built.delete(ENGINE.built.keys().next().value);
    }
    if (m.cmd === 'build') {
      const w = packWorld(R, m.opts.ground);
      w.ms = Date.now() - t0;
      return { msg: { world: w }, transfer: [w.B.buffer, w.BC.buffer, w.C.buffer, w.CC.buffer, w.G.grid.buffer].concat(w.HT ? [w.HT.buffer] : []) };
    }
    R.root.name = m.modelName || 'City';
    const blob = new Blob([toRbxmx(R.root)], { type: 'application/xml' });
    return { msg: { blob, size: blob.size } };
  }
  throw new Error('невідома команда ' + m.cmd);
}
