// Компактний світ для показу: типізовані масиви й контури для 2D-плану.

// світ для показу: лише видимі деталі в типізованих масивах (швидко передаються й зберігаються)
export function packWorld(R, ground) {
  const vis = R.flat.filter(p => !(p.tr >= 1));
  const nc = vis.reduce((t, p) => t + (p.up ? 1 : 0), 0), nb = vis.length - nc;
  const B = new Float32Array(nb * 8), BC = new Uint8Array(nb * 3), C = new Float32Array(nc * 5), CC = new Uint8Array(nc * 3);
  let ib = 0, ic = 0;
  for (const p of vis) {
    if (p.up) {   // циліндр віссю вгору: x, y, z, висота, діаметр
      C[ic * 5] = p.x; C[ic * 5 + 1] = p.y; C[ic * 5 + 2] = p.z; C[ic * 5 + 3] = p.sx; C[ic * 5 + 4] = p.sy;
      CC.set(p.rgb, ic * 3); ic++;
    } else {      // брусок: x, y, z, sx, sy, sz, напрям (ux, uz)
      const o = ib * 8;
      B[o] = p.x; B[o + 1] = p.y; B[o + 2] = p.z; B[o + 3] = p.sx; B[o + 4] = p.sy; B[o + 5] = p.sz; B[o + 6] = p.ux; B[o + 7] = p.uz;
      BC.set(p.rgb, ib * 3); ib++;
    }
  }
  const G = R.G, cnt = new Uint32Array(256);
  for (let i = 0; i < G.grid.length; i++) cnt[G.grid[i]]++;
  return { v: 6, cover: [...cnt.keys()].filter(k => cnt[k]), plan: planPaths(B, BC, C, CC, R.ext), st: R.st, ext: R.ext, s: R.s, N: R.N, ground, parts: R.flat.length, zonesW: R.zonesW, pinsW: R.pinsW, stationsW: R.stationsW,
           blds: R.blds.map(b => ({ r: b.r, name: b.name, cat: b.cat, levels: b.levels, pin: b.pin })),
           G: { c: G.c, W: G.W, H: G.H, X0: G.X0, Z0: G.Z0, grid: G.grid.slice() }, B, BC, C, CC };
}

// контури для 2D-плану: SVG-шляхи за кольором і тайлом (рахуються у фоні, план їх лише малює)
export function planPaths(B, BC, C, CC, ext) {
  const n = 8, T = Math.max(ext[0], ext[1]) / n, X0 = -ext[0] / 2, Z0 = -ext[1] / 2, groups = new Map();
  const cell = v => Math.min(n - 1, Math.max(0, Math.floor(v / T)));
  const f = v => Math.round(v * 10) / 10;
  const slot = (cols, i, top, x, z, rad) => {
    const r = cols[i * 3], g = cols[i * 3 + 1], b = cols[i * 3 + 2], key = r << 16 | g << 8 | b;
    let gr = groups.get(key);
    if (!gr) groups.set(key, gr = { col: `rgb(${r},${g},${b})`, top, maxW: 0, tiles: new Map() });
    if (top < gr.top) gr.top = top;
    const ti = cell(x - X0) * n + cell(z - Z0);
    let t = gr.tiles.get(ti);
    if (!t) gr.tiles.set(ti, t = { bb: [Infinity, Infinity, -Infinity, -Infinity], major: [], minor: [], lines: [] });
    const bb = t.bb;
    bb[0] = Math.min(bb[0], x - rad); bb[1] = Math.min(bb[1], z - rad); bb[2] = Math.max(bb[2], x + rad); bb[3] = Math.max(bb[3], z + rad);
    return [gr, t];
  };
  for (let i = 0; i < B.length / 8; i++) {
    const o = i * 8, x = B[o], z = B[o + 2], sx = B[o + 3], sz = B[o + 5], ux = B[o + 6], uz = B[o + 7];
    const [gr, t] = slot(BC, i, B[o + 1] + B[o + 4] / 2, x, z, Math.hypot(sx, sz) / 2);
    const ax = ux * sx / 2, az = uz * sx / 2, bx = -uz * sz / 2, bz = ux * sz / 2, w = Math.min(sx, sz);
    const s = 'M' + f(x + ax + bx) + ' ' + f(z + az + bz) + 'L' + f(x - ax + bx) + ' ' + f(z - az + bz) +
              'L' + f(x - ax - bx) + ' ' + f(z - az - bz) + 'L' + f(x + ax - bx) + ' ' + f(z + az - bz) + 'Z';
    if (w < 2) { t.minor.push(s); continue; }   // тонке (рейки) — лише при наближенні
    t.major.push(s);
    if (Math.max(sx, sz) > 3 * w) {   // довга смуга (дорога, полотно колії): осьова лінія для дрібного масштабу
      if (w > gr.maxW) gr.maxW = w;
      const [lx, lz] = sx >= sz ? [ax, az] : [bx, bz];
      t.lines.push('M' + f(x - lx) + ' ' + f(z - lz) + 'L' + f(x + lx) + ' ' + f(z + lz));
    }
  }
  for (let i = 0; i < C.length / 5; i++) {   // стики-циліндри — кола
    const o = i * 5, x = C[o], z = C[o + 2], r = f(C[o + 4] / 2);
    const [, t] = slot(CC, i, C[o + 1] + C[o + 3] / 2, x, z, r);
    t.minor.push('M' + f(x + r) + ' ' + f(z) + 'A' + r + ' ' + r + ' 0 1 0 ' + f(x - r) + ' ' + f(z) + 'A' + r + ' ' + r + ' 0 1 0 ' + f(x + r) + ' ' + f(z) + 'Z');
  }
  // знизу вгору: тротуари → дороги → колії → платформи → будинки
  return [...groups.values()].sort((a, b) => a.top - b.top).map(g => ({ col: g.col, maxW: g.maxW,
    tiles: [...g.tiles.values()].map(t => ({ bb: t.bb, major: t.major.join(''), minor: t.minor.join(''), lines: t.lines.join('') })) }));
}
