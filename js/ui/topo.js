const field = (x, y) => {
  let v = 0;
  for (const [cx, cy, r, h] of [[0.28, 0.35, 0.22, 1], [0.7, 0.62, 0.3, 1.25], [0.55, 0.2, 0.14, 0.55], [0.15, 0.8, 0.2, 0.7], [0.88, 0.18, 0.16, 0.6]])
    v += h * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (r * r));
  return v + 0.08 * Math.sin(x * 9 + y * 4) + 0.05 * Math.cos(y * 13 - x * 3);
};

export function drawTopo(cv) {
  const W = cv.width = Math.min(1400, cv.clientWidth || 1200), H = cv.height = Math.round(W * (cv.clientHeight || 700) / (cv.clientWidth || 1200));
  const g = cv.getContext('2d'), img = g.createImageData(W, H), px = new Uint32Array(img.data.buffer);
  const step = 0.085, sx = 1 / W, sy = 1 / W, val = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) val[y * W + x] = field(x * sx, y * sy + (1 - H / W) / 2) / step;
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const i = y * W + x, a = Math.floor(val[i]), b = Math.floor(val[i + 1]), c = Math.floor(val[i + W]);
    if (a === b && a === c) continue;
    const major = Math.max(a, b, c) % 5 === 0;
    px[i] = major ? 0x9a4f7ab0 : 0x5a4f7ab0;
  }
  g.putImageData(img, 0, 0);
}
