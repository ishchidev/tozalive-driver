// Tozalive Driver mark: the shield of the Murojaatlar app, redrawn as vector.
// Colours and geometry live here; truck.cjs draws what is inside the shield.
const P = (cx, cy, r, a) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
const f = (n) => Math.round(n * 10) / 10;
// Ring segment a0 -> a1 (clockwise) ending in an arrow head, with a notched tail.
function arcArrow(cx, cy, r, w, a0, a1, head = 17, flare = 13, notch = 6) {
  const ro = r + w / 2, ri = r - w / 2, b = a1 - head;
  const p = (R, a) => P(cx, cy, R, a).map(f).join(' ');
  const la = b - a0 > 180 ? 1 : 0;
  return `M${p(ro, a0)}A${ro} ${ro} 0 ${la} 1 ${p(ro, b)}L${p(ro + flare, b - 1)}L${p(r, a1 + 2)}L${p(ri - flare, b - 1)}L${p(ri, b)}A${ri} ${ri} 0 ${la} 0 ${p(ri, a0)}L${p(r, a0 + notch)}Z`;
}
const rr = (x, y, w, h, r) => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
const circ = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const leaf = (x, y, len, w, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="M0 0C${len * 0.25} ${-w} ${len * 0.75} ${-w} ${len} 0C${len * 0.75} ${w} ${len * 0.25} ${w} 0 0Z"/></g>`;
const ring3 = (cx, cy, R, W, head, flare) => [[-84, 28], [36, 148], [156, 268]].map(([a, b]) => arcArrow(cx, cy, R, W, a, b, head, flare)).join('');

const glyphs = {};
const OUTER = 'M510 115L833 238C838 340 838 440 818 530C782 690 660 815 510 905C360 815 238 690 202 530C182 440 182 340 187 238Z';
const SIL = 'M510 222L736 308C744 378 744 470 726 540C696 642 614 722 510 782C406 722 324 642 294 540C276 470 276 378 284 308Z';
const CORE = 'M510 256L704 328C711 396 712 472 694 540C664 630 596 700 510 752C424 700 356 630 326 540C308 472 309 396 316 328Z';
const lg = (id, x2, y2, ...s) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${s.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const blur = (id, n) => `<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${n}"/></filter>`;
const defs = `<defs>
${lg('ind', 1, 1, [0, '#4B3A9E'], [0.45, '#43358C'], [1, '#352873'])}
${lg('blu', 1, 1, [0, '#3FA0DB'], [0.5, '#2F8AC4'], [1, '#246FA6'])}
${lg('silv', 1, 1, [0, '#C9D0D8'], [0.5, '#97A3B0'], [1, '#5F6E7C'])}
${lg('gl', 0, 1, [0, '#7AC231'], [1, '#5FAE22'])}
${lg('gd', 0, 1, [0, '#4F8F28'], [1, '#3D7A20'])}
${lg('rimL', 0, 1, [0, '#9C8FE6'], [0.5, '#6A5ABF'], [1, '#4B3C9C'])}
${lg('rimR', 0, 1, [0, '#A9DCF8'], [0.5, '#6FC3F0'], [1, '#4FA9DE'])}
${lg('plate', 1, 1, [0, '#067A62'], [0.5, '#064836'], [1, '#04211A'])}
<linearGradient id="lime" gradientUnits="userSpaceOnUse" x1="340" y1="320" x2="680" y2="660"><stop offset="0" stop-color="#E8F06A"/><stop offset=".55" stop-color="#D3E23F"/><stop offset="1" stop-color="#BDD130"/></linearGradient>
<clipPath id="cO"><path d="${OUTER}"/></clipPath><clipPath id="cS"><path d="${SIL}"/></clipPath><clipPath id="cC"><path d="${CORE}"/></clipPath>
<clipPath id="L"><rect x="0" y="0" width="510" height="1024"/></clipPath><clipPath id="R"><rect x="510" y="0" width="514" height="1024"/></clipPath>
${blur('b6', 6)}${blur('b4', 3.2)}${blur('b22', 20)}</defs>`;
const GT = {};
function shield(g, { shadow = true } = {}) {
  const G = glyphs[g]();
  return `${shadow ? `<path d="${OUTER}" transform="translate(6 18)" fill="#01130d" opacity=".55" filter="url(#b22)"/>` : ''}
<g clip-path="url(#L)"><path d="${OUTER}" fill="url(#ind)"/></g><g clip-path="url(#R)"><path d="${OUTER}" fill="url(#blu)"/></g>
<g clip-path="url(#cO)"><path d="${OUTER}" fill="none" stroke="#160f45" stroke-width="26" opacity=".35" filter="url(#b6)"/><g clip-path="url(#L)"><path d="${OUTER}" fill="none" stroke="url(#rimL)" stroke-width="14"/></g><g clip-path="url(#R)"><path d="${OUTER}" fill="none" stroke="url(#rimR)" stroke-width="14"/></g></g>
<g clip-path="url(#L)"><path d="${SIL}" transform="translate(-1 -8)" fill="#8577D6"/></g><g clip-path="url(#R)"><path d="${SIL}" transform="translate(1 -8)" fill="#A6DBF8"/></g>
<path d="${SIL}" fill="url(#silv)"/>
<g clip-path="url(#cS)"><path d="${SIL}" fill="none" stroke="#2b3644" stroke-width="22" opacity=".5" filter="url(#b6)"/></g>
<path d="${CORE}" transform="translate(5 8)" fill="#1d2a1a" opacity=".6" filter="url(#b4)"/>
<g clip-path="url(#L)"><path d="${CORE}" fill="url(#gl)"/></g><g clip-path="url(#R)"><path d="${CORE}" fill="url(#gd)"/></g>
<g clip-path="url(#cC)"><g clip-path="url(#L)"><path d="${CORE}" fill="none" stroke="#A9E05B" stroke-width="10"/></g><g clip-path="url(#R)"><path d="${CORE}" fill="none" stroke="#77B545" stroke-width="10"/></g></g>
<g clip-path="url(#cC)"><g transform="${GT[g] || ''}">
<path d="${G.solid}" transform="translate(6 8)" fill="#1c430a" opacity=".6" filter="url(#b4)"/>
<path d="${G.solid}" fill="#3a6b12" stroke="#3a6b12" stroke-width="11" stroke-linejoin="round" opacity=".45"/>
<path d="${G.solid}" fill="none" stroke="#F8FBC4" stroke-width="7" stroke-linejoin="round"/>
<path d="${G.solid}" fill="url(#lime)"/>
${G.holes ? `<path d="${G.holes}" fill="#4b7d1a" stroke="#3a6713" stroke-width="3"/>` : ''}${G.extra}</g></g>`;
}
const bg = { pine: '<rect width="1024" height="1024" fill="url(#plate)"/>', none: '' };
module.exports = { glyphs, GT, ring3, rr, circ, leaf, OUTER, SIL, CORE, defs, bg, shield };
