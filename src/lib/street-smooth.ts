// GPS bilan yozilgan ko'cha chizig'ini silliqlash (sof funksiya, node testlarida
// tekshiriladi). Xom nuqtalar serverda (mapping_points) o'zgarmasdan qoladi.

type Pt = [number, number];

/** GPS titrog'i shundan kichik — ko'chaning shakli emas (metr). */
const JITTER_M = 4;
/** Nuqtalar orasi bundan siyrak bo'lsa — qo'lda chizilgan, tegilmaydi (metr). */
const SPARSE_M = 15;
/** Burchakni yumaloqlash: uchidan shuncha metrdan oshmaydi. */
const ROUND_M = 10;
/** Bundan keskin burilish (orqaga qaytish) yumaloqlanmaydi — uchi yo'qoladi. */
const SHARP_DEG = 120;
const ROUND_STEPS = 5;

function rdp(p: Pt[], tol: number): Pt[] {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length);
  keep[0] = keep[p.length - 1] = 1;
  const stack: [number, number][] = [[0, p.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop()!;
    const a = p[from], b = p[to];
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    let far = 0, at = -1;
    for (let i = from + 1; i < to; i++) {
      const f = l2 ? Math.max(0, Math.min(1, ((p[i][0] - a[0]) * dx + (p[i][1] - a[1]) * dy) / l2)) : 0;
      const d = Math.hypot(p[i][0] - a[0] - f * dx, p[i][1] - a[1] - f * dy);
      if (d > far) { far = d; at = i; }
    }
    if (far > tol) { keep[at] = 1; stack.push([from, at], [at, to]); }
  }
  return p.filter((_, i) => keep[i]);
}

function roundCorners(p: Pt[]): Pt[] {
  if (p.length < 3) return p;
  const out: Pt[] = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], v = p[i], b = p[i + 1];
    const la = Math.hypot(a[0] - v[0], a[1] - v[1]), lb = Math.hypot(b[0] - v[0], b[1] - v[1]);
    if (!la || !lb) continue;
    const ua: Pt = [(a[0] - v[0]) / la, (a[1] - v[1]) / la], ub: Pt = [(b[0] - v[0]) / lb, (b[1] - v[1]) / lb];
    const turn = 180 - (Math.acos(Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1]))) * 180) / Math.PI;
    if (turn > SHARP_DEG) { out.push(v); continue; }
    const cut = Math.min(ROUND_M, la * 0.45, lb * 0.45);
    const s: Pt = [v[0] + ua[0] * cut, v[1] + ua[1] * cut], e: Pt = [v[0] + ub[0] * cut, v[1] + ub[1] * cut];
    for (let k = 0; k <= ROUND_STEPS; k++) {
      const t = k / ROUND_STEPS, q = 1 - t;
      out.push([q * q * s[0] + 2 * q * t * v[0] + t * t * e[0], q * q * s[1] + 2 * q * t * v[1] + t * t * e[1]]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

/** [lng, lat] chiziq: GPS titrog'i olinadi, burchaklar yengil yumaloqlanadi.
 *  Boshi va oxiri joyida qoladi; qo'lda (siyrak) chizilgan chiziq o'zgarmaydi. */
export function smoothStreet(path: Pt[]): Pt[] {
  if (path.length < 3) return path;
  const ky = 111132, kx = 111320 * Math.cos((path[0][1] * Math.PI) / 180);
  const [lng0, lat0] = path[0];
  const m: Pt[] = path.map(([lng, lat]) => [(lng - lng0) * kx, (lat - lat0) * ky]);
  const gaps = m.slice(1).map((p, i) => Math.hypot(p[0] - m[i][0], p[1] - m[i][1])).sort((a, b) => a - b);
  if (gaps[gaps.length >> 1] > SPARSE_M) return path;
  const out = roundCorners(rdp(m, JITTER_M)).map(([x, y]): Pt => [
    Math.round((lng0 + x / kx) * 1e7) / 1e7,
    Math.round((lat0 + y / ky) * 1e7) / 1e7,
  ]);
  out[0] = path[0];
  out[out.length - 1] = path[path.length - 1];
  return out;
}

/** Xarita sahifasi faqat {lat,lng} ni tushunadi: [lng,lat] juftlik jimgina tashlab yuboriladi. */
export function toMapPoints(path: Pt[] | null | undefined): { lat: number; lng: number }[] {
  return (path ?? []).map(([lng, lat]) => ({ lat, lng }));
}
