import { compiling, world } from './data.js?v=2.0';
import { $, escH, icon } from './dom.js?v=2.0';
import { homeOpen } from './hub.js?v=2.0';
import { dpr, groundImage, heightAt, vcache } from './plan.js?v=2.0';

export let threeP = null;
export function loadThree() {
  if (window.THREE3D) return Promise.resolve(window.THREE3D);
  if (!threeP) threeP = (async () => {
    const urls = ['https://cdn.jsdelivr.net/npm/three@0.160.0/+esm', 'https://unpkg.com/three@0.160.0/build/three.module.js', 'https://esm.sh/three@0.160.0'];
    let err = null;
    for (const u of urls) {
      try { const THREE = await import(u); if (THREE.WebGLRenderer) return (window.THREE3D = { THREE }); }
      catch (e) { err = e; }
    }
    threeP = null;
    throw err || new Error('немає відповіді від CDN');
  })();
  return threeP;
}

export const FOV = 60;
export const cur3d = { visible: false, ready: false, builtFor: null, dirty: true, group: null, res: [], size: '' };
export const fly = { x: 0, y: 600, z: 600, yaw: 0, pitch: -0.78, v: [0, 0, 0], keys: new Set(), ext: 2000, anim: null, drag: null };
export const LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
export const fwd = () => { const cp = Math.cos(fly.pitch); return [-Math.sin(fly.yaw) * cp, Math.sin(fly.pitch), -Math.cos(fly.yaw) * cp]; };
export const right = () => [Math.cos(fly.yaw), 0, -Math.sin(fly.yaw)];
export const flySpeed = () => Math.min(Math.max(fly.y * 1.2, 30), fly.ext * 0.8);

export function rayAt(nx, ny) {
  const f = fwd(), r = right(), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const el = cur3d.renderer.domElement, asp = el.clientWidth / Math.max(1, el.clientHeight), t = Math.tan(FOV * Math.PI / 360);
  const d = [0, 1, 2].map(i => f[i] + r[i] * nx * t * asp + u[i] * ny * t), L = Math.hypot(d[0], d[1], d[2]);
  return d.map(v => v / L);
}
export function groundHit(d) {
  const w = cur3d.builtFor;
  if (w && w.HT) {
    const above = t => fly.y + d[1] * t - heightAt(w, fly.x + d[0] * t, fly.z + d[2] * t);
    const far = fly.ext * 4, n = 240;
    let t0 = 0;
    for (let k = 1; k <= n; k++) {
      const t1 = far * (k / n) ** 2;
      if (above(t1) <= 0) {
        let a = t0, b = t1;
        for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (above(m) > 0) a = m; else b = m; }
        return { t: b, x: fly.x + d[0] * b, z: fly.z + d[2] * b };
      }
      t0 = t1;
    }
    return null;
  }
  if (d[1] > -1e-4) return null;
  const t = -fly.y / d[1];
  return { t, x: fly.x + d[0] * t, z: fly.z + d[2] * t };
}
export function clampFly() {
  const e = fly.ext * 2;
  fly.y = Math.min(Math.max(fly.y, heightAt(cur3d.builtFor, fly.x, fly.z) + 1.5), fly.ext * 3);
  fly.x = Math.max(-e, Math.min(e, fly.x));
  fly.z = Math.max(-e, Math.min(e, fly.z));
}
export function flyTo(to) { fly.anim = { from: { x: fly.x, y: fly.y, z: fly.z, yaw: fly.yaw, pitch: fly.pitch }, to, t: 0 }; fly.v = [0, 0, 0]; cur3d.dirty = true; }
export function overview(animate) {
  const e = fly.ext, to = { x: 0, y: e * 0.62, z: e * 0.62, yaw: 0, pitch: -Math.PI / 4 };
  if (animate) flyTo(to); else { Object.assign(fly, to); fly.v = [0, 0, 0]; fly.anim = null; }
  cur3d.dirty = true;
}

export function stepFly(dt) {
  if (fly.anim) {
    const A = fly.anim;
    A.t = Math.min(1, A.t + dt / 0.7);
    const k = A.t * A.t * (3 - 2 * A.t);
    for (const p of ['x', 'y', 'z', 'pitch']) fly[p] = A.from[p] + (A.to[p] - A.from[p]) * k;
    let dy = (A.to.yaw - A.from.yaw) % (2 * Math.PI);
    if (dy > Math.PI) dy -= 2 * Math.PI;
    if (dy < -Math.PI) dy += 2 * Math.PI;
    fly.yaw = A.from.yaw + dy * k;
    if (A.t >= 1) fly.anim = null;
    return true;
  }
  const K = fly.keys, f = fwd(), r = right(), m = [0, 0, 0];
  const add = (v, s) => { m[0] += v[0] * s; m[1] += v[1] * s; m[2] += v[2] * s; };
  if (K.has('KeyW') || K.has('ArrowUp')) add(f, 1);
  if (K.has('KeyS') || K.has('ArrowDown')) add(f, -1);
  if (K.has('KeyD') || K.has('ArrowRight')) add(r, 1);
  if (K.has('KeyA') || K.has('ArrowLeft')) add(r, -1);
  if (K.has('KeyE') || K.has('Space')) m[1] += 1;
  if (K.has('KeyQ') || K.has('KeyC')) m[1] -= 1;
  const L = Math.hypot(m[0], m[1], m[2]), speed = flySpeed() * (K.has('ShiftLeft') || K.has('ShiftRight') ? 4 : 1);
  const a = 1 - Math.exp(-dt * 8);
  for (let i = 0; i < 3; i++) fly.v[i] += ((L ? m[i] / L * speed : 0) - fly.v[i]) * a;
  if (!L && Math.hypot(fly.v[0], fly.v[1], fly.v[2]) < speed * 0.003) { fly.v = [0, 0, 0]; return false; }
  fly.x += fly.v[0] * dt; fly.y += fly.v[1] * dt; fly.z += fly.v[2] * dt;
  clampFly();
  return true;
}

export function msg3d(text) {
  let m = $('v3dMsg');
  if (!m) { m = document.createElement('div'); m.id = 'v3dMsg'; m.className = 'msg'; $('v3d').appendChild(m); }
  m.innerHTML = text;
  m.style.display = text ? '' : 'none';
  for (const el of document.querySelectorAll('#v3d canvas, #v3d .hud3d')) el.style.display = text ? 'none' : '';
}

export async function render3D() {
  if (!world) { msg3d(compiling ? 'Компіляція світу…' : 'Мапу ще не зібрано. Натисніть «Зібрати» (B).'); return; }
  if (!window.THREE3D) {
    msg3d('Завантаження 3D-рушія…');
    try { await loadThree(); }
    catch (e) { msg3d(`Не вдалося завантажити three.js: ${escH(e && e.message || e)}<br>Перевірте доступ до cdn.jsdelivr.net, unpkg.com або esm.sh.`); return; }
    if (!cur3d.visible || !world) return;
  }
  const { THREE } = window.THREE3D;
  if (!cur3d.ready) {
    try { init3D(THREE); }
    catch (e) { msg3d('Не вдалося запустити WebGL: ' + escH(e && e.message || e)); return; }
  }
  msg3d('');
  if (cur3d.builtFor !== world) setWorld3D(THREE, world);
  cur3d.dirty = true;
}

export function init3D(THREE) {
  const box = $('v3d');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(dpr(), 1.5));
  box.appendChild(renderer.domElement);
  box.insertAdjacentHTML('beforeend',
    '<div class="floating hud3d" id="hudTop"><span id="hudInfo"></span><button class="ghost" id="btnOverview" title="Уся мапа (F)">' + icon('target', 'sm') + 'Уся мапа</button></div>' +
    '<div class="floating hud3d" id="hudHelp"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> політ, <kbd>Q</kbd> <kbd>E</kbd> вниз і вгору, <kbd>Shift</kbd> швидше<br>' +
    'ЛКМ обертає, ПКМ роззирається, <kbd>Shift</kbd>+ЛКМ зсуває, колесо наближає, <kbd>F</kbd> показує всю мапу</div>');
  $('btnOverview').onclick = () => overview(true);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b2024);
  scene.fog = new THREE.Fog(0x1b2024, 1e5, 2e5);
  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x334155, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(0.6, 1, 0.4);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 1e6);
  Object.assign(cur3d, { ready: true, renderer, scene, camera });
  input3D(renderer.domElement);

  let last = performance.now();
  const loop = now => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!cur3d.visible || !cur3d.builtFor) return;
    const w = box.clientWidth, h = box.clientHeight;
    if (w && h && cur3d.size !== w + 'x' + h) {
      cur3d.size = w + 'x' + h;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      cur3d.dirty = true;
    }
    if (stepFly(dt)) cur3d.dirty = true;
    if (!cur3d.dirty) return;
    cur3d.dirty = false;
    const f = fwd();
    camera.position.set(fly.x, fly.y, fly.z);
    camera.lookAt(fly.x + f[0], fly.y + f[1], fly.z + f[2]);
    renderer.render(scene, camera);
    $('hudInfo').textContent = `Висота ${Math.round(fly.y)} studs, ${Math.round(flySpeed())} studs/с`;
  };
  requestAnimationFrame(loop);
}

export function setWorld3D(THREE, w) {
  const S = cur3d.scene;
  if (cur3d.group) S.remove(cur3d.group);
  for (const r of cur3d.res) r.dispose();
  const g = new THREE.Group(), res = [], ext = Math.max(w.ext[0], w.ext[1]);
  const base = new THREE.Mesh(new THREE.PlaneGeometry(ext * 12, ext * 12), new THREE.MeshLambertMaterial({ color: 0x1a1e24 }));
  base.rotation.x = -Math.PI / 2;
  let hmin = 0;
  if (w.HT) { hmin = Infinity; for (let i = 0; i < w.HT.length; i += 5) if (w.HT[i] < hmin) hmin = w.HT[i]; }
  base.position.set(0, hmin - 8, 0);
  g.add(base);
  res.push(base.geometry, base.material);
  if (w.ground === 'terrain') {
    const img = groundImage(w, !!w.HT), G = w.G, k = vcache(w).step * G.c, gw = img.width * k, gh = img.height * k;
    const tex = new THREE.CanvasTexture(img);
    tex.magFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    const caps = cur3d.renderer.capabilities;
    if (caps && caps.getMaxAnisotropy) tex.anisotropy = Math.min(8, caps.getMaxAnisotropy());
    let plane;
    if (w.HT) {
      const nx = Math.max(1, Math.min(512, G.W - 1)), nz = Math.max(1, Math.min(512, G.H - 1));
      const pos = new Float32Array((nx + 1) * (nz + 1) * 3), uv = new Float32Array((nx + 1) * (nz + 1) * 2), idx = new Uint32Array(nx * nz * 6);
      for (let j = 0, v = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, v++) {
        const x = G.X0 + G.c * (0.5 + (G.W - 1) * i / nx), z = G.Z0 + G.c * (0.5 + (G.H - 1) * j / nz);
        pos[v * 3] = x; pos[v * 3 + 1] = heightAt(w, x, z) - 0.05; pos[v * 3 + 2] = z;
        uv[v * 2] = (x - G.X0) / gw; uv[v * 2 + 1] = 1 - (z - G.Z0) / gh;
      }
      for (let j = 0, t = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        idx.set([a, c, b, b, c, d], t); t += 6;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeVertexNormals();
      plane = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex }));
    } else {
      plane = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), new THREE.MeshLambertMaterial({ map: tex }));
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(G.X0 + gw / 2, -0.05, G.Z0 + gh / 2);
    }
    g.add(plane);
    res.push(tex, plane.geometry, plane.material);
  }

  const mat = new THREE.MeshLambertMaterial(), geoB = new THREE.BoxGeometry(1, 1, 1), geoC = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  res.push(mat, geoB, geoC);
  const n = Math.max(1, Math.min(10, Math.ceil(ext / 1200))), T = ext / n;
  const cell = v => Math.min(n - 1, Math.max(0, Math.floor((v + ext / 2) / T)));
  const inst = (geo, arr, stride, cols, fill) => {
    const cnt = arr.length / stride;
    if (!cnt) return;
    const ti = new Int32Array(cnt), per = new Int32Array(n * n), at = new Int32Array(n * n), meshes = [];
    for (let i = 0; i < cnt; i++) per[ti[i] = cell(arr[i * stride]) * n + cell(arr[i * stride + 2])]++;
    for (let t = 0; t < n * n; t++) if (per[t]) {
      const m = new THREE.InstancedMesh(geo, mat, per[t]);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(per[t] * 3), 3);
      meshes[t] = m;
    }
    for (let i = 0; i < cnt; i++) {
      const t = ti[i], m = meshes[t], k = at[t]++, col = m.instanceColor.array;
      fill(m.instanceMatrix.array, k * 16, arr, i * stride);
      col[k * 3] = LIN[cols[i * 3]]; col[k * 3 + 1] = LIN[cols[i * 3 + 1]]; col[k * 3 + 2] = LIN[cols[i * 3 + 2]];
    }
    for (const m of meshes) if (m) {
      m.instanceMatrix.needsUpdate = true;
      if (m.computeBoundingSphere) m.computeBoundingSphere(); else m.frustumCulled = false;
      g.add(m);
      res.push(m);
    }
  };
  inst(geoB, w.B, 9, w.BC, (M, o, a, j) => {
    const sx = a[j + 3], sy = a[j + 4], sz = a[j + 5], ux = a[j + 6], uz = a[j + 7], sp = a[j + 8], cp = Math.sqrt(1 - sp * sp);
    M[o] = ux * cp * sx; M[o + 1] = sp * sx; M[o + 2] = uz * cp * sx; M[o + 3] = 0;
    M[o + 4] = -ux * sp * sy; M[o + 5] = cp * sy; M[o + 6] = -uz * sp * sy; M[o + 7] = 0;
    M[o + 8] = -uz * sz; M[o + 9] = 0; M[o + 10] = ux * sz; M[o + 11] = 0;
    M[o + 12] = a[j]; M[o + 13] = a[j + 1]; M[o + 14] = a[j + 2]; M[o + 15] = 1;
  });
  inst(geoC, w.C, 5, w.CC, (M, o, a, j) => {
    M.fill(0, o, o + 16);
    M[o] = a[j + 4]; M[o + 5] = a[j + 3]; M[o + 10] = a[j + 4];
    M[o + 12] = a[j]; M[o + 13] = a[j + 1]; M[o + 14] = a[j + 2]; M[o + 15] = 1;
  });
  S.add(g);
  S.fog.near = ext * 1.2;
  S.fog.far = ext * 5;
  cur3d.camera.far = ext * 12;
  cur3d.camera.updateProjectionMatrix();
  const newSize = Math.abs(fly.ext - ext) > ext * 0.02;
  Object.assign(cur3d, { group: g, res, builtFor: w, dirty: true });
  fly.ext = ext;
  if (newSize) overview(false);
}

export function input3D(el) {
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('mousedown', e => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const mode = e.button === 2 ? 'look' : e.button === 1 || e.shiftKey ? 'pan' : 'orbit';
    const d = { mode, x: e.clientX, y: e.clientY };
    if (mode !== 'look') {
      const f = fwd(), h = groundHit(f);
      d.dist = h ? Math.min(h.t, fly.ext * 2) : Math.max(fly.y, 100) * 1.5;
      d.pivot = [fly.x + f[0] * d.dist, fly.y + f[1] * d.dist, fly.z + f[2] * d.dist];
    }
    fly.drag = d;
    fly.anim = null;
    e.preventDefault();
  });
  window.addEventListener('mouseup', () => { fly.drag = null; });
  window.addEventListener('mousemove', e => {
    const d = fly.drag;
    if (!d || !cur3d.visible) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY;
    if (d.mode === 'look') {
      fly.yaw -= dx * 0.0032;
      fly.pitch = Math.max(-1.55, Math.min(1.4, fly.pitch - dy * 0.0032));
    } else if (d.mode === 'orbit') {
      fly.yaw -= dx * 0.005;
      fly.pitch = Math.max(-1.55, Math.min(-0.04, fly.pitch - dy * 0.005));
      const f = fwd();
      fly.x = d.pivot[0] - f[0] * d.dist; fly.y = d.pivot[1] - f[1] * d.dist; fly.z = d.pivot[2] - f[2] * d.dist;
    } else {
      const k = d.dist * 2 * Math.tan(FOV * Math.PI / 360) / Math.max(1, el.clientHeight), r = right();
      fly.x += (-r[0] * dx - Math.sin(fly.yaw) * dy) * k;
      fly.z += (-r[2] * dx - Math.cos(fly.yaw) * dy) * k;
    }
    clampFly();
    cur3d.dirty = true;
  });
  const ndc = e => { const rc = el.getBoundingClientRect(); return [(e.clientX - rc.left) / rc.width * 2 - 1, 1 - (e.clientY - rc.top) / rc.height * 2]; };
  el.addEventListener('wheel', e => {
    e.preventDefault();
    const d = rayAt(...ndc(e)), h = groundHit(d), dist = h ? Math.min(h.t, fly.ext * 3) : Math.max(fly.y, 60) * 2;
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY, amt = Math.max(-3, Math.min(3, dy / 100));
    const move = -amt * 0.22 * dist;
    fly.x += d[0] * move; fly.y += d[1] * move; fly.z += d[2] * move;
    fly.anim = null;
    clampFly();
    cur3d.dirty = true;
  }, { passive: false });
  el.addEventListener('dblclick', e => {
    const h = groundHit(rayAt(...ndc(e)));
    if (!h) return;
    const f = fwd(), D = Math.max(40, Math.min(h.t * 0.35, fly.ext));
    const gy = heightAt(cur3d.builtFor, h.x, h.z);
    flyTo({ x: h.x - f[0] * D, y: gy + Math.max(6, -f[1] * D), z: h.z - f[2] * D, yaw: fly.yaw, pitch: fly.pitch });
  });
}
export const FLY_KEYS = /^(Key[WASDQEC]|Space|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/;
window.addEventListener('keydown', e => {
  if (!cur3d.visible || homeOpen() || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (FLY_KEYS.test(e.code)) { fly.keys.add(e.code); fly.anim = null; if (/^(Space|Arrow)/.test(e.code)) e.preventDefault(); }
  if (e.code === 'KeyF') overview(true);
});
window.addEventListener('keyup', e => { fly.keys.delete(e.code); if (cur3d.visible && e.code === 'Space') e.preventDefault(); });
window.addEventListener('blur', () => fly.keys.clear());
