// 2.5D physically-based renderer for the approved mark. Same outlines, same colours;
// only relief, materials and light are new. Everything is computed per pixel.
const K = require('./truck.cjs');
const sharp = require('./build.cjs').sharp;

const hex = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.substr(i, 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const enc = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

async function render({ N = 2048, fill = 0.78, plate = true, dy = 0, shadow = plate, art = true }) {
  const k = (1024 * fill) / 790, S = N / 1024; // design unit -> px
  const U = k * S; // shield unit -> px
  const wrap = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}" viewBox="0 0 1024 1024"><g transform="translate(512 512) scale(${k}) translate(-510.5 ${dy - 510})">${inner}</g></svg>`;
  const mask = async (inner) => {
    const { data } = await sharp(Buffer.from(wrap(`<rect x="-900" y="-900" width="3000" height="3000" fill="#000"/>` + inner)), { limitInputPixels: false }).resize(N, N).removeAlpha().extractChannel(0).raw().toBuffer({ resolveWithObject: true });
    const m = new Float32Array(N * N); for (let i = 0; i < m.length; i++) m[i] = data[i] / 255; return m;
  };
  const shape = (d, off = 0, extra = '') => `<path d="${d}" fill="#fff" ${off > 0 ? `stroke="#fff" stroke-width="${off * 2}" stroke-linejoin="round"` : off < 0 ? `stroke="#000" stroke-width="${-off * 2}" stroke-linejoin="miter"` : ''} ${extra}/>`;
  const blur = (src, r) => { // three box passes
    if (r < 0.5) return src.slice();
    let a = src.slice(), b = new Float32Array(N * N);
    const w = Math.max(1, Math.round(Math.sqrt((12 * r * r) / 3 + 1) / 2 - 0.5)), inv = 1 / (2 * w + 1);
    for (let p = 0; p < 3; p++) {
      for (let y = 0; y < N; y++) { let o = y * N, s = a[o] * w; for (let i = 0; i < w; i++) s += a[o + i]; for (let x = 0; x < N; x++) { s += a[o + Math.min(N - 1, x + w)]; b[o + x] = s * inv; s -= a[o + Math.max(0, x - w)]; } }
      for (let x = 0; x < N; x++) { let s = b[x] * w; for (let i = 0; i < w; i++) s += b[x + i * N]; for (let y = 0; y < N; y++) { s += b[x + Math.min(N - 1, y + w) * N]; a[x + y * N] = s * inv; s -= b[x + Math.max(0, y - w) * N]; } }
    }
    return a;
  };
  const sdf = (m) => {
    const px = new Float32Array(N * N).fill(1e6), py = new Float32Array(N * N).fill(1e6), best = new Float32Array(N * N).fill(1e12);
    const g = blur(m, 0.9);
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
      const i = y * N + x, v = g[i]; if (v < 0.03 || v > 0.97) continue;
      const dx = g[i + 1] - g[i - 1], dyv = g[i + N] - g[i - N], gl = Math.hypot(dx, dyv); if (gl < 0.02) continue;
      const t = (0.5 - v) / (gl / 2); if (Math.abs(t) > 1.6) continue;
      px[i] = x + (dx / gl) * t; py[i] = y + (dyv / gl) * t; best[i] = t * t;
    }
    const tryN = (i, x, y, j) => { if (px[j] > 1e5) return; const d = (px[j] - x) ** 2 + (py[j] - y) ** 2; if (d < best[i]) { best[i] = d; px[i] = px[j]; py[i] = py[j]; } };
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 1; y < N - 1; y++) { for (let x = 1; x < N - 1; x++) { const i = y * N + x; tryN(i, x, y, i - 1); tryN(i, x, y, i - N); tryN(i, x, y, i - N - 1); tryN(i, x, y, i - N + 1); } for (let x = N - 2; x > 0; x--) { const i = y * N + x; tryN(i, x, y, i + 1); } }
      for (let y = N - 2; y > 0; y--) { for (let x = N - 2; x > 0; x--) { const i = y * N + x; tryN(i, x, y, i + 1); tryN(i, x, y, i + N); tryN(i, x, y, i + N + 1); tryN(i, x, y, i + N - 1); } for (let x = 1; x < N - 1; x++) { const i = y * N + x; tryN(i, x, y, i - 1); } }
    }
    const o = new Float32Array(N * N);
    for (let i = 0; i < o.length; i++) { const d = Math.sqrt(Math.min(best[i], 1e8)); o[i] = g[i] >= 0.5 ? d : -d; }
    return o;
  };
  // ---- studio: what a mirror pointing at (x,y,z) sees
  const soft = (r, cx, cy, sx, sy, f0) => (1 - sm(sx - f0, sx + f0, Math.abs(r[0] - cx))) * (1 - sm(sy - f0, sy + f0, Math.abs(r[1] - cy)));
  const env = (r, rough) => {
    const f0 = 0.08 + rough * 0.6, up = r[1] * 0.5 + 0.5;
    let l = 0.1 + 0.42 * up * up;
    l += 2.0 * soft(r, -0.42, 0.66, 0.36, 0.2, f0) / (1 + rough * 2);
    l += 0.9 * soft(r, 0.72, 0.18, 0.1, 0.5, f0) / (1 + rough * 2);
    l += 0.35 * soft(r, -0.85, -0.1, 0.07, 0.45, f0);
    l *= 0.72 + 0.28 * sm(-0.9, 0.1, r[1]);
    return l;
  };
  const chrome = (r, rough) => {
    const y = r[1], w = 0.06 + rough * 0.8;
    const sky = 0.34 + 1.15 * sm(0.0, 0.75, y), floor = 0.07 + 0.5 * (1 - sm(-0.8, 0.05, y));
    let l = floor + (sky - floor) * sm(-w, w, y - 0.02 + 0.16 * r[0]);
    l += 1.5 * soft(r, -0.45, 0.62, 0.34, 0.2, 0.1 + rough) / (1 + rough * 3);
    l += 0.9 * soft(r, 0.78, 0.1, 0.1, 0.5, 0.1 + rough) / (1 + rough * 3);
    return l;
  };
  const Lk = (() => { const v = [-0.45, 0.62, 0.64], n = Math.hypot(...v); return v.map((c) => c / n); })();

  const R = new Float32Array(N * N * 3), A = new Float32Array(N * N);
  const put = (i, c, a) => { if (a <= 0) return; const b = A[i]; const o = a + b * (1 - a); for (let c0 = 0; c0 < 3; c0++) R[i * 3 + c0] = (c[c0] * a + R[i * 3 + c0] * b * (1 - a)) / o; A[i] = o; };
  const darken = (m, dx, dyy, r, strength, col, clip) => { const b = blur(m, r * U), ox = Math.round(dx * U), oy = Math.round(dyy * U); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const sx = x - ox, sy = y - oy; if (sx < 0 || sy < 0 || sx >= N || sy >= N) continue; const i = y * N + x; let a = b[sy * N + sx] * strength; if (clip) a *= clip[i]; if (a > 0.002) put(i, col, a); } };

  const cxp = N / 2, D = N * 2.1;
  // height: array of [profile width, height, power]; facet: fold slope; mat(u,v,i)
  const layer = (m, { bevels, facet = 0, smooth = 1.2, mat, ao }) => {
    const d = sdf(m), h = new Float32Array(N * N);
    for (let i = 0; i < h.length; i++) { let z = 0; for (const [w, H, p = 1] of bevels) { const t = Math.min(1, Math.max(0, d[i]) / (w * U)); z += H * U * (p === 'in' ? -Math.sin((t * Math.PI) / 2) : p === 'lin' ? t : p === 'ch' ? (t < 0.8 ? t : 0.8 + 0.2 * Math.sin(((t - 0.8) / 0.2) * Math.PI / 2)) : Math.sqrt(Math.max(0, 1 - (1 - t) ** 2))); } h[i] = z; }
    const hs = blur(h, smooth * U * 0.5);
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
      const i = y * N + x; if (m[i] < 0.004) continue;
      let gx = (hs[i + 1] - hs[i - 1]) / 2, gy = (hs[i + N] - hs[i - N]) / 2;
      // outside the edge the height is cut off: fade the gradient so the rim does not flare
      
      const u = (x - N / 2) / U + 510.5, v = (y - N / 2) / U + 510 - dy;
      gx += (u < 510 ? -facet : facet) * 1 * -1 * -1; // right half falls away to the right
      let n = [-gx, gy, 1]; const nl = Math.hypot(n[0], n[1], n[2]); n = n.map((c) => c / nl);
      let V = [(cxp - x) / D, (y - cxp) / D, 1]; const vl = Math.hypot(...V); V = V.map((c) => c / vl);
      const nv = Math.max(0.02, n[0] * V[0] + n[1] * V[1] + n[2] * V[2]);
      const r = [2 * nv * n[0] - V[0], 2 * nv * n[1] - V[1], 2 * nv * n[2] - V[2]];
      const M = mat(u, v, i, d[i] / U);
      const diff = Math.max(0, n[0] * Lk[0] + n[1] * Lk[1] + n[2] * Lk[2]);
      const amb = 0.5 + 0.22 * (n[1] * 0.5 + 0.5);
      const occ = ao ? ao(u, v, i, d[i] / U) : 1;
      const F = 0.04 + 0.96 * (1 - nv) ** 5, E = M.metal ? chrome(r, M.rough) : env(r, M.rough);
      const c = [0, 0, 0];
      for (let q = 0; q < 3; q++) {
        const base = M.c[q];
        c[q] = M.metal ? base * (0.05 + 0.98 * E) * occ + base * diff * 0.06 * occ : base * (amb * 0.86 + 0.5 * diff) * occ;
        if (M.coat) { c[q] += (M.coat * (F * 1.6 + 0.01) * E + M.coat * 0.14 * Math.max(0, E - 0.62)) * occ; }
      }
      put(i, c, m[i]);
    }
  };
  const half = (u) => sm(-0.9, 0.9, u - 510);

  // ---- plate
  if (plate) {
    const a = hex('#067A62'), b = hex('#064836'), c = hex('#04211A');
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = (x + y) / (2 * N); let col = t < 0.5 ? mix(a, b, t * 2) : mix(b, c, t * 2 - 1);
      const g = Math.exp(-(((x / N - 0.5) / 0.42) ** 2 + ((y / N - 0.44) / 0.46) ** 2));
      col = col.map((q, j) => q * (0.74 + 0.34 * g) + [0.001, 0.008, 0.006][j] * g);
      put(y * N + x, col, 1);
    }
  }
  if (art) {
  const O = await mask(shape(K.OUTER));
  if (shadow) { darken(O, 10, 40, 34, 0.55, [0, 0.006, 0.004]); darken(O, 4, 12, 9, 0.5, [0, 0.004, 0.003]); }

  // ---- 1 polished trim (the light rim of the approved mark)
  const lavA = hex('#BDB2FA'), iceA = hex('#B4E2FB');
  layer(O, { bevels: [[10, 8.5, 'ch']], smooth: 1.6, facet: 0.1, mat: (u) => ({ c: mix(lavA, iceA, half(u)), metal: true, rough: 0.16 }) });
  // ---- 2 enamel frame
  const Fr = await mask(shape(K.OUTER, -8.5) + `<path d="${K.SIL}" fill="#000" stroke="#000" stroke-width="20" stroke-linejoin="miter"/>`);
  darken(Fr, 0, 0, 2.2, 0.55, [0.01, 0.005, 0.03], O);
  const indT = hex('#4B38AC'), indB = hex('#2C1C70'), bluT = hex('#2590DA'), bluB = hex('#115C9E');
  layer(Fr, { bevels: [[6, 3.4, 'ch'], [44, 5]], facet: 0.12, smooth: 1.8, mat: (u, v) => { const t = sm(120, 900, v); return { c: mix(mix(indT, indB, t), mix(bluT, bluB, t), half(u)).map((q) => q * (1 + 0.2 * Math.exp(-(((u + v * 0.55 - 560) / 150) ** 2)) + 0.1 * Math.exp(-(((u + v * 0.55 - 1130) / 120) ** 2)))), rough: 0.1, coat: 1 }; } });
  // ---- 3 inner polished trim
  const Tr = await mask(`<path d="${K.SIL}" fill="#fff" stroke="#fff" stroke-width="20" stroke-linejoin="miter"/>` + shape(K.SIL, 0, 'style="fill:#000"').replace('fill="#fff"', 'fill="#000"'));
  darken(Tr, 1, 3, 5, 0.5, [0.01, 0.006, 0.03], Fr);
  layer(Tr, { bevels: [[5, 4.4]], facet: 0.1, smooth: 1.4, mat: (u) => ({ c: mix(lavA, iceA, half(u)), metal: true, rough: 0.14 }) });
  // ---- 4 silver moat, recessed
  const Si = await mask(shape(K.SIL));
  const sun = (u, v) => { const t = Math.atan2(v - 470, u - 510); return 0.9 + 0.3 * (1 - sm(-0.9, 0.7, Math.sin(t))) + 0.2 * Math.cos(2 * (t + 1.0)) + 0.14 * Math.cos(4 * (t - 0.35)) + 0.22 * (1 - sm(-1, 0.2, Math.sin(t))); };
  layer(Si, { bevels: [[26, 8, 'in']], facet: 0.06, smooth: 2.4, mat: (u, v) => ({ c: hex('#EEF3F8').map((q) => q * sun(u, v)), metal: true, rough: 0.85 }), ao: (u, v, i, d) => 0.5 + 0.5 * sm(0, 17, d) });
  // ---- 5 core: lime metal edge, then domed green enamel
  const Co = await mask(shape(K.CORE));
  darken(Co, 4, 9, 7, 0.75, [0.008, 0.012, 0.016], Si);
  layer(Co, { bevels: [[7, 6, 'ch']], smooth: 1.4, facet: 0.1, mat: (u) => ({ c: mix(hex('#C9F27E'), hex('#8FCF55'), half(u)), metal: true, rough: 0.18 }) });
  const Ci = await mask(shape(K.CORE, -6));
  darken(Ci, 0, 0, 1.6, 0.5, [0.01, 0.03, 0.004], Co);
  const gl = [hex('#74C62B'), hex('#469614')], gd = [hex('#3F8A20'), hex('#235F12')];
  layer(Ci, { bevels: [[5, 2.6, 'ch'], [130, 9]], facet: 0.1, smooth: 2, mat: (u, v) => { const t = sm(250, 750, v); const th = Math.atan2(v - 470, u - 510), rad = Math.hypot(u - 510, v - 470); const ray = 1 + 0.034 * Math.cos(th * 72) * sm(40, 120, rad); const lift = 1 + 0.16 * Math.exp(-(((u - 440) / 150) ** 2 + ((v - 360) / 130) ** 2)); return { c: mix(mix(gl[0], gl[1], t), mix(gd[0], gd[1], t), half(u)).map((q) => q * ray * lift), rough: 0.08, coat: 1 }; } });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; if (Ci[i] < 0.01) continue; const u = (x - N / 2) / U + 510.5, v = (y - N / 2) / U + 510 - dy; const w = (v - 250) + (u - 510) * 0.42; const a = 0.15 * (1 - sm(-40, 190, w)) * Ci[i]; if (a > 0.002) put(i, [0.9, 1, 0.75], a); }

  // ---- 6 truck
  const T = `transform="${K.GT.mash}"`;
  const g = (inner) => `<g ${T}>${inner}</g>`;
  const parts = K.solid.split('M').filter(Boolean).map((s) => 'M' + s); // body, cab, wheel, wheel
  const bodyCab = parts.slice(0, 2).join(''), whl = parts.slice(2).join('');
  const arch = `<circle cx="436" cy="576" r="46" fill="#000"/><circle cx="618" cy="576" r="46" fill="#000"/>`;
  const seam = `<path d="M398 384L386 556" stroke="#000" stroke-width="7"/>`;
  const win = 'M590 456H622L650 504H590Z';
  const Bd = await mask(g(`<path d="${bodyCab}" fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>${arch}${seam}`));
  const Tires = await mask(g(`<circle cx="436" cy="576" r="41" fill="#fff"/><circle cx="618" cy="576" r="41" fill="#fff"/>`));
  const all = new Float32Array(N * N); for (let i = 0; i < all.length; i++) all[i] = Math.max(Bd[i], Tires[i]);
  darken(all, 9, 16, 12, 0.5, [0.006, 0.03, 0.002], Ci); darken(all, 3, 5, 3, 0.55, [0.005, 0.025, 0.002], Ci);
  const limT = hex('#F1F57A'), limM = hex('#E2EF46'), limB = hex('#C4DA2A');
  const lime = (u, v) => { const t = sm(340, 620, v); return t < 0.5 ? mix(limT, limM, t * 2) : mix(limM, limB, t * 2 - 1); };
  layer(Bd, { bevels: [[6.5, 5.6, 'ch'], [70, 3]], smooth: 1.6, mat: (u, v, i, d) => ({ c: mix(hex('#FBFDC8'), lime(u, v), sm(1.5, 6, d)), rough: 0.22, coat: 0.8 }) });
  // wheels: dark tyre, lime rim, dark hub
  layer(Tires, { bevels: [[10, 7]], mat: () => ({ c: hex('#2F5A12'), rough: 0.35, coat: 0.6 }) });
  const Rim = await mask(g(`<circle cx="436" cy="576" r="33.5" fill="#fff"/><circle cx="618" cy="576" r="33.5" fill="#fff"/>`));
  layer(Rim, { bevels: [[7, 6], [30, 5]], mat: (u, v, i, d) => ({ c: mix(hex('#FBFDC8'), lime(u, v), sm(1, 5, d)), rough: 0.2, coat: 0.9 }) });
  const Hub = await mask(g(`<circle cx="436" cy="576" r="15.5" fill="#fff"/><circle cx="618" cy="576" r="15.5" fill="#fff"/>`));
  layer(Hub, { bevels: [[6, 5, 'in']], mat: () => ({ c: hex('#3F7414'), rough: 0.3, coat: 0.7 }) });
  // engraved ring, inlaid with green enamel
  const Rg = await mask(g(`<path d="${K.ringPath}" fill="#fff"/>`));
  layer(Rg, { bevels: [[5, 4, 'in']], smooth: 1, mat: () => ({ c: hex('#4A8217'), rough: 0.15, coat: 0.9 }), ao: (u, v, i, d) => 0.62 + 0.38 * sm(0, 6, d) });
  // window glass
  const Wn = await mask(g(`<path d="${win}" fill="#fff"/>`));
  layer(Wn, { bevels: [[4, 3, 'in']], smooth: 1, mat: (u, v) => ({ c: mix(hex('#63A022'), hex('#2C5A10'), sm(-30, 34, (u - 610) * 0.75 + (v - 478))), rough: 0.06, coat: 1.3 }), ao: (u, v, i, d) => 0.6 + 0.4 * sm(0, 6, d) });

  }
  let seed = 1; // the same file every run, so git only sees real changes
  const dither = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const o = Buffer.alloc(N * N * 4);
  for (let i = 0; i < N * N; i++) { for (let q = 0; q < 3; q++) { let v = R[i * 3 + q]; if (v > 0.8) v = 0.8 + (1 - Math.exp(-(v - 0.8) / 0.2)) * 0.2; o[i * 4 + q] = Math.max(0, Math.min(255, Math.round(enc(v) + (dither() - 0.5) * 1.6))); } o[i * 4 + 3] = Math.round(A[i] * 255); }
  return sharp(o, { raw: { width: N, height: N, channels: 4 } }).png().toBuffer();
}
module.exports = { render, sharp };
