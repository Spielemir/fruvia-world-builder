// Растр покриття землі (вода, ліси, поля) і склеювання клітинок у прямокутники.

export function fillRings(G, rings, code, mask, mval) {   // заливка полігона з дірками; mask — лише клітинки свого кластера
  let z0 = Infinity, z1 = -Infinity;
  for (const r of rings) for (const p of r) { if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; }
  const r0 = Math.max(0, Math.floor((z0 - G.Z0) / G.c)), r1 = Math.min(G.H - 1, Math.floor((z1 - G.Z0) / G.c));
  for (let row = r0; row <= r1; row++) {
    const zc = G.Z0 + (row + 0.5) * G.c, xs = [];
    for (const ring of rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const xi = ring[i][0], zi = ring[i][1], xj = ring[j][0], zj = ring[j][1];
        if ((zi > zc) !== (zj > zc)) xs.push(xi + (zc - zi) * (xj - xi) / (zj - zi));
      }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const q0 = Math.max(0, Math.ceil((xs[k] - G.X0) / G.c - 0.5)), q1 = Math.min(G.W - 1, Math.floor((xs[k + 1] - G.X0) / G.c - 0.5));
      if (q1 < q0) continue;
      const base = row * G.W;
      if (!mask) G.grid.fill(code, base + q0, base + q1 + 1);
      else for (let q = q0; q <= q1; q++) if (mask[base + q] === mval) G.grid[base + q] = code;
    }
  }
}

export function fillLine(G, pts, w, code) {   // товста лінія (річка, струмок)
  const r = Math.max(w, G.c) / 2, r2 = r * r;
  for (let i = 0; i + 1 < pts.length; i++) {
    const ax = pts[i][0], az = pts[i][1], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, L2 = dx * dx + dz * dz || 1;
    const q0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - r - G.X0) / G.c)), q1 = Math.min(G.W - 1, Math.floor((Math.max(ax, ax + dx) + r - G.X0) / G.c));
    const r0 = Math.max(0, Math.floor((Math.min(az, az + dz) - r - G.Z0) / G.c)), r1 = Math.min(G.H - 1, Math.floor((Math.max(az, az + dz) + r - G.Z0) / G.c));
    for (let y = r0; y <= r1; y++) {
      const pz = G.Z0 + (y + 0.5) * G.c;
      for (let x = q0; x <= q1; x++) {
        const px = G.X0 + (x + 0.5) * G.c;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2));
        const ex = px - ax - t * dx, ez = pz - az - t * dz;
        if (ex * ex + ez * ez <= r2) G.grid[y * G.W + x] = code;
      }
    }
  }
}

export function meshRects(G, maxRun) {   // склеює однакові клітинки у великі прямокутники
  const used = new Uint8Array(G.W * G.H), out = [];
  for (let r = 0; r < G.H; r++)
    for (let q = 0; q < G.W; q++) {
      const i = r * G.W + q, code = G.grid[i];
      if (!code || used[i]) continue;
      let w = 1;
      while (q + w < G.W && w < maxRun && G.grid[i + w] === code && !used[i + w]) w++;
      let h = 1;
      grow: while (r + h < G.H && h < maxRun) {
        const base = (r + h) * G.W + q;
        for (let k = 0; k < w; k++) if (G.grid[base + k] !== code || used[base + k]) break grow;
        h++;
      }
      for (let y = 0; y < h; y++) used.fill(1, (r + y) * G.W + q, (r + y) * G.W + q + w);
      out.push([code, q, r, w, h]);
    }
  return out;
}
