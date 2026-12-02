import { CATS, COVER } from '../core/config.js?v=2.0';
import { inRect } from '../core/geometry.js?v=2.0';
import { compiling, world } from './data.js?v=2.0';
import { $, escH } from './dom.js?v=2.0';

export const cv = $('prev'), ctx = cv.getContext('2d');
export let view = { x: 0, z: 0, sc: 1 }, paintReq = 0, needFit = true;
export function requestFit() { needFit = true; }
export const VC = new WeakMap();
export const vcache = w => { let c = VC.get(w); if (!c) VC.set(w, c = {}); return c; };
export const dpr = () => window.devicePixelRatio || 1;
export function resizeCanvas() { cv.width = cv.clientWidth * dpr(); cv.height = cv.clientHeight * dpr(); }

export function heightAt(w, x, z) {
  const G = w && w.G, A = w && w.HT;
  if (!A) return 0;
  const gx = Math.min(G.W - 1, Math.max(0, (x - G.X0) / G.c - 0.5)), gy = Math.min(G.H - 1, Math.max(0, (z - G.Z0) / G.c - 0.5));
  const x0 = Math.floor(gx), y0 = Math.floor(gy), x1 = Math.min(G.W - 1, x0 + 1), y1 = Math.min(G.H - 1, y0 + 1), fx = gx - x0, fy = gy - y0;
  return (A[y0 * G.W + x0] * (1 - fx) + A[y0 * G.W + x1] * fx) * (1 - fy) + (A[y1 * G.W + x0] * (1 - fx) + A[y1 * G.W + x1] * fx) * fy;
}
const niceStep = v => { const p = 10 ** Math.floor(Math.log10(v)), m = v / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };

export function groundImage(w, flat = false) {
  const c = vcache(w), key = flat ? 'imgFlat' : 'img';
  if (c[key]) return c[key];
  const G = w.G, step = Math.max(1, Math.ceil(Math.max(G.W, G.H) / 4096));
  const W = Math.ceil(G.W / step), H = Math.ceil(G.H / step);
  const off = document.createElement('canvas');
  off.width = W; off.height = H;
  const g = off.getContext('2d'), img = g.createImageData(W, H), px = new Uint32Array(img.data.buffer), pal = new Uint32Array(256);
  for (let k = 0; k < 256; k++) { const col = COVER[k] ? COVER[k][1] : [24, 27, 32]; pal[k] = 0xff000000 | col[2] << 16 | col[1] << 8 | col[0]; }
  const A = w.HT, shade = A && !flat;
  let ci = 0;
  if (shade) {
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < A.length; i += 7) { if (A[i] < mn) mn = A[i]; if (A[i] > mx) mx = A[i]; }
    ci = mx - mn > 2 ? niceStep((mx - mn) / 18) : 0;
    c.contour = ci;
  }
  const hv = (x, y) => A[Math.min(G.H - 1, y * step) * G.W + Math.min(G.W - 1, x * step)];
  const d = 2 * step * G.c, Lx = -0.5, Ly = 0.7, Lz = -0.5, Ln = Math.hypot(Lx, Ly, Lz);
  for (let y = 0; y < H; y++) {
    const row = y * step * G.W;
    for (let x = 0; x < W; x++) {
      let col = pal[G.grid[row + x * step]];
      if (shade) {
        const h0 = hv(x, y), gx = (hv(Math.min(W - 1, x + 1), y) - hv(Math.max(0, x - 1), y)) / d * 1.6,
              gz = (hv(x, Math.min(H - 1, y + 1)) - hv(x, Math.max(0, y - 1))) / d * 1.6;
        let f = 0.45 + 0.78 * Math.max(0, (-gx * Lx + Ly - gz * Lz) / (Math.hypot(gx, 1, gz) * Ln));
        if (ci && (Math.floor(h0 / ci) !== Math.floor(hv(Math.min(W - 1, x + 1), y) / ci) ||
                   Math.floor(h0 / ci) !== Math.floor(hv(x, Math.min(H - 1, y + 1)) / ci))) f *= 0.78;
        const r = Math.min(255, (col & 255) * f), gg = Math.min(255, (col >> 8 & 255) * f), b = Math.min(255, (col >> 16 & 255) * f);
        col = 0xff000000 | b << 16 | gg << 8 | r;
      }
      px[y * W + x] = col;
    }
  }
  g.putImageData(img, 0, 0);
  c.step = step;
  return (c[key] = off);
}

export const PC = new WeakMap();
export function tilePath(t, k) {
  if (!t[k]) return null;
  let c = PC.get(t);
  if (!c) PC.set(t, c = {});
  return c[k] || (c[k] = new Path2D(t[k]));
}

export function drawScene(g, Wpx, Hpx, v, labels) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#1b2024';
  g.fillRect(0, 0, Wpx, Hpx);
  const w = world;
  if (!w) return;
  const G = w.G, sc = v.sc, img = groundImage(w), step = vcache(w).step;
  g.setTransform(sc, 0, 0, sc, Wpx / 2 - v.x * sc, Hpx / 2 - v.z * sc);
  g.imageSmoothingEnabled = sc * G.c * step < 1.5;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, G.X0, G.Z0, img.width * step * G.c, img.height * step * G.c);
  const vx0 = v.x - Wpx / 2 / sc, vx1 = v.x + Wpx / 2 / sc, vz0 = v.z - Hpx / 2 / sc, vz1 = v.z + Hpx / 2 / sc, thin = sc >= 0.6;
  g.lineWidth = 1.3 * dpr() / sc;
  g.lineCap = 'round';
  for (const L of w.plan) {
    const asLines = L.maxW > 0 && L.maxW * sc < 1.5;
    g.fillStyle = g.strokeStyle = L.col;
    for (const t of L.tiles) {
      const b = t.bb;
      if (b[2] < vx0 || b[0] > vx1 || b[3] < vz0 || b[1] > vz1) continue;
      const pm = tilePath(t, 'major');
      if (pm) g.fill(pm);
      if (asLines) { const pl = tilePath(t, 'lines'); if (pl) g.stroke(pl); }
      else if (thin) { const pn = tilePath(t, 'minor'); if (pn) g.fill(pn); }
    }
  }
  if (!labels) return;
  g.setLineDash([6 / sc, 5 / sc]);
  g.lineWidth = 1.25 / sc;
  g.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  for (const ring of w.zonesW) {
    g.beginPath();
    ring.forEach(([x, z], i) => i ? g.lineTo(x, z) : g.moveTo(x, z));
    g.stroke();
  }
  g.setLineDash([]);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const d = dpr(), taken = [];
  const free = r => !taken.some(q => r[0] < q[2] && q[0] < r[2] && r[1] < q[3] && q[1] < r[3]);
  const mark = (pt, text, fill, square) => {
    const X = Wpx / 2 + (pt[0] - v.x) * sc, Y = Hpx / 2 + (pt[1] - v.z) * sc;
    if (X < -50 || Y < -50 || X > Wpx + 50 || Y > Hpx + 50) return;
    g.fillStyle = fill; g.strokeStyle = '#fff'; g.lineWidth = 1.5 * d;
    g.beginPath();
    if (square) g.rect(X - 4 * d, Y - 4 * d, 8 * d, 8 * d); else g.arc(X, Y, 4.5 * d, 0, 2 * Math.PI);
    g.fill(); g.stroke();
    const tw = g.measureText(text).width;
    let r = [X + 7 * d, Y - 9 * d, X + 13 * d + tw, Y + 7 * d];
    if (r[2] > Wpx - 4 * d) r = [X - 13 * d - tw, r[1], X - 7 * d, r[3]];
    if (!free(r)) return;
    taken.push(r);
    g.fillStyle = 'rgba(27,32,36,.82)';
    g.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
    g.fillStyle = '#ece8df';
    g.fillText(text, r[0] + 3 * d, Y + 3 * d);
  };
  g.font = `500 ${11.5 * d}px Inter, system-ui, sans-serif`;
  for (const pn of w.pinsW) mark(pn.p, pn.name, '#e8664f', false);
  for (const sn of w.stationsW.slice().sort((a, b) => a.small - b.small)) mark(sn.p, sn.name, '#2fb5c9', true);
  let len = 10;
  while (len * sc < 90 * d) len *= String(len)[0] === '2' ? 2.5 : 2;
  const x0 = 14 * d, y0 = Hpx - 16 * d, ci = vcache(w).contour;
  g.fillStyle = 'rgba(27, 32, 36, 0.85)';
  g.fillRect(x0 - 6 * d, y0 - 22 * d, Math.max(len * sc, (ci ? 250 : 120) * d) + 12 * d, 30 * d);
  g.fillStyle = '#ece8df';
  g.fillRect(x0, y0, len * sc, 2 * d);
  g.font = `${11 * d}px ui-monospace, monospace`;
  g.fillText(`${len} studs ≈ ${Math.round(len / w.s)} м` + (ci ? `, горизонталі через ${ci} studs` : ''), x0, y0 - 7 * d);
}

export function paint() {
  if (!paintReq) paintReq = requestAnimationFrame(() => { paintReq = 0; paintNow(); });
}
export function paintNow() {
  if (cv.style.display !== 'block') return;
  if (world && needFit) {
    view = { x: 0, z: 0, sc: Math.min(cv.width / world.ext[0], cv.height / world.ext[1]) * 0.92 };
    needFit = false;
  }
  drawScene(ctx, cv.width, cv.height, view, true);
  if (!world) {
    ctx.fillStyle = '#a6aeae';
    ctx.font = `${13 * dpr()}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(compiling ? 'Компіляція світу…' : 'Мапу ще не зібрано. Натисніть «Зібрати» (B)', cv.width / 2, cv.height / 2);
    ctx.textAlign = 'left';
  }
}
export function makeThumb() {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 200;
  drawScene(c.getContext('2d'), 320, 200, { x: 0, z: 0, sc: Math.min(320 / world.ext[0], 200 / world.ext[1]) * 0.98 }, false);
  return c.toDataURL('image/jpeg', 0.8);
}

export let drag = null;
export const toWorld = e => {
  const r = cv.getBoundingClientRect();
  return [view.x + ((e.clientX - r.left) * dpr() - cv.width / 2) / view.sc, view.z + ((e.clientY - r.top) * dpr() - cv.height / 2) / view.sc];
};
cv.onmousedown = e => { drag = [e.clientX, e.clientY, view.x, view.z]; cv.style.cursor = 'grabbing'; $('tip').style.display = 'none'; };
window.addEventListener('mouseup', () => { drag = null; cv.style.cursor = 'grab'; });
cv.onmousemove = e => {
  if (drag) {
    view.x = drag[2] - (e.clientX - drag[0]) * dpr() / view.sc;
    view.z = drag[3] - (e.clientY - drag[1]) * dpr() / view.sc;
    paint();
    return;
  }
  const tip = $('tip');
  if (!world) { tip.style.display = 'none'; return; }
  const [wx, wz] = toWorld(e);
  $('cursorPos').textContent = `x ${Math.round(wx)}  z ${Math.round(wz)}` + (world.HT ? `  висота ${Math.round(heightAt(world, wx, wz))}` : '');
  const b = world.blds.find(b => inRect(wx, wz, b.r));
  if (!b) { tip.style.display = 'none'; return; }
  tip.innerHTML = `<b>${escH(b.name)}</b><br><span>${CATS[b.cat].name}, ${b.levels} пов., ${Math.round(2 * b.r.hx)}×${Math.round(2 * b.r.hz)} studs${b.pin ? ', шпилька' : ''}</span>`;
  const r = $('stage').getBoundingClientRect();
  tip.style.left = Math.min(e.clientX - r.left + 14, r.width - 260) + 'px';
  tip.style.top = (e.clientY - r.top + 14) + 'px';
  tip.style.display = 'block';
};
cv.addEventListener('mouseleave', () => { $('tip').style.display = 'none'; });
cv.onwheel = e => {
  e.preventDefault();
  const r = cv.getBoundingClientRect();
  const mx = (e.clientX - r.left) * dpr() - cv.width / 2, mz = (e.clientY - r.top) * dpr() - cv.height / 2;
  const wx = view.x + mx / view.sc, wz = view.z + mz / view.sc;
  view.sc *= e.deltaY < 0 ? 1.2 : 1 / 1.2;
  view.x = wx - mx / view.sc; view.z = wz - mz / view.sc;
  paint();
};
cv.ondblclick = () => { needFit = true; paint(); };
