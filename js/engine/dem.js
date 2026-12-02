import { IDB } from './cache.js?v=2.0';

export const DEM_SERVERS = [
  'https://elevation-tiles-prod-eu.s3.eu-central-1.amazonaws.com/terrarium',
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium',
];
export const DEM_V = 1;
const MAX_TILES = 40, MAX_Z = 14, MIN_Z = 10, MAX_AGE = 90 * 864e5;

const tileX = (lon, z) => (lon + 180) / 360 * 2 ** z;
const tileY = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };

export function demTiles(boxes) {
  for (let z = MAX_Z; z >= MIN_Z; z--) {
    const set = new Map();
    for (const b of boxes) {
      const x0 = Math.floor(tileX(b.w, z)), x1 = Math.floor(tileX(b.e, z));
      const y0 = Math.floor(tileY(b.n, z)), y1 = Math.floor(tileY(b.s, z));
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) set.set(`${z}/${x}/${y}`, { z, x, y });
    }
    if (set.size <= MAX_TILES || z === MIN_Z) return { z, list: [...set.values()] };
  }
}

async function decode(buf) {
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height)
    : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const size = bmp.width, px = g.getImageData(0, 0, size, bmp.height).data, out = new Float32Array(size * bmp.height);
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
  if (bmp.close) bmp.close();
  return { size, h: out };
}

async function getTile(t, signal, force) {
  const key = `${t.z}/${t.x}/${t.y}`;
  const hit = force ? null : await IDB.get('dem', key);
  if (hit && hit.v === DEM_V && Date.now() - hit.time < MAX_AGE) return { buf: hit.buf, cached: true };
  let err = '';
  for (const base of DEM_SERVERS) {
    try {
      const r = await fetch(`${base}/${key}.png`, { signal });
      if (!r.ok) { err = 'HTTP ' + r.status; continue; }
      const buf = await r.arrayBuffer();
      IDB.put('dem', key, { v: DEM_V, time: Date.now(), buf });
      return { buf, cached: false };
    } catch (e) {
      if (signal && signal.aborted) throw new Error('завантаження скасовано');
      err = e.message;
    }
  }
  throw new Error('висоти недоступні (' + err + ')');
}

export async function fetchDEM(boxes, { signal, progress = () => { }, force = false, cacheOnly = false } = {}) {
  const { z, list } = demTiles(boxes);
  if (cacheOnly) {
    for (const t of list) {
      const hit = await IDB.get('dem', `${t.z}/${t.x}/${t.y}`);
      if (!hit || hit.v !== DEM_V) return { miss: true };
    }
  }
  const tiles = new Map();
  let done = 0, fresh = 0;
  const queue = list.slice();
  const worker = async () => {
    while (queue.length) {
      const t = queue.shift(), r = await getTile(t, signal, force);
      tiles.set(`${t.x}/${t.y}`, await decode(r.buf));
      if (!r.cached) fresh++;
      progress({ phase: 'dem', done: ++done, of: list.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, list.length) }, worker));
  let lo = Infinity, hi = -Infinity;
  for (const t of tiles.values()) for (const v of t.h) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return { ok: true, z, tiles, fresh, count: list.length, key: z + ':' + list.map(t => t.x + '/' + t.y).sort().join(','), lo, hi };
}

export function demSampler(dem) {
  const z = dem.z, n = 256;
  const px = (ix, iy) => {
    const t = dem.tiles.get(`${Math.floor(ix / n)}/${Math.floor(iy / n)}`);
    if (!t) return NaN;
    const s = t.size, x = ((ix % n) + n) % n * s / n | 0, y = ((iy % n) + n) % n * s / n | 0;
    return t.h[y * s + x];
  };
  return (lat, lon) => {
    const gx = tileX(lon, z) * n - 0.5, gy = tileY(lat, z) * n - 0.5;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    const a = px(x0, y0), b = px(x0 + 1, y0), c = px(x0, y0 + 1), d = px(x0 + 1, y0 + 1);
    if (a === a && b === b && c === c && d === d) return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    let t = 0, w = 0;
    for (const [v, k] of [[a, (1 - fx) * (1 - fy)], [b, fx * (1 - fy)], [c, (1 - fx) * fy], [d, fx * fy]]) if (v === v) { t += v * k; w += k; }
    return w > 0 ? t / w : NaN;
  };
}

export const demPixelM = (dem, lat) => 40075016.7 * Math.cos(lat * Math.PI / 180) / (256 * 2 ** dem.z);
