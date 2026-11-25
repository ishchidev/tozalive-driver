// Draws every icon of the driver app from the vector mark. Run from the repo root:
//   npx -y -p sharp@0.34.4 node brand/build.cjs
// Output: assets/images (used by app.json) and brand/out (stores, documents, SVG).
// Do not retouch those files by hand; change shield.cjs / truck.cjs and run again.
const fs = require('fs');
const path = require('path');
const K = require('./truck.cjs');

const ROOT = path.join(__dirname, '..');
const find = () => {
  const paths = [ROOT, path.join(ROOT, '../landing'), ...(process.env.PATH || '').split(path.delimiter).filter((p) => p.endsWith('.bin')).map((p) => path.join(p, '../..'))];
  try {
    return require(require.resolve('sharp', { paths }));
  } catch {
    console.error('sharp topilmadi: npx -y -p sharp@0.34.4 node brand/build.cjs');
    process.exit(1);
  }
};
const sharp = find();

const IMG = path.join(ROOT, 'assets/images');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(path.join(OUT, 'svg'), { recursive: true });

// Share of the canvas the shield's long edge takes.
const FILL_ICON = 0.78; // iOS masks its own corners
const FILL_ADAPTIVE = 0.57; // Android: inside the 66dp safe circle of the 108dp layer
const FILL_MARK = 0.98; // in-app mark, cropped by its own box
const FILL_SPLASH = 0.6; // Android 12+ splash: inside the 2/3 circle

const wrap = (inner, w = 1024, h = 1024) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;
// The shield's bounding box is 185..836 x 115..905 in its own drawing.
const place = (glyph, fill, { bg = 'none', shadow = false } = {}) =>
  wrap(K.defs + K.bg[bg] + `<g transform="translate(512 512) scale(${(1024 * fill) / 790}) translate(-510.5 -510)">${K.shield(glyph, { shadow })}</g>`);
const mono = wrap(
  `<mask id="f"><rect width="1024" height="1024" fill="#fff"/><path d="${K.SIL}" fill="#000"/></mask>` +
    `<mask id="k"><rect width="1024" height="1024" fill="#fff"/><path d="${K.holes}${K.ringPath}" fill="#000"/><path d="M398 384L386 556" stroke="#000" stroke-width="9"/><circle cx="436" cy="576" r="41" fill="none" stroke="#000" stroke-width="8"/><circle cx="618" cy="576" r="41" fill="none" stroke="#000" stroke-width="8"/></mask>` +
    `<g transform="translate(512 512) scale(${(1024 * FILL_ADAPTIVE) / 790}) translate(-510.5 -510)"><path mask="url(#f)" fill="#fff" d="${K.OUTER}"/>` +
    `<g transform="translate(510 482) scale(1.04) translate(-510 -482)"><path mask="url(#k)" fill="#fff" d="${K.solid}"/></g></g>`,
);

// Supersample, then shrink: librsvg's own small renders are softer.
const raster = async (svg, size) => sharp(await sharp(Buffer.from(svg), { density: 144 }).png().toBuffer()).resize(size, size, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toBuffer();
const save = async (buf, dir, name) => fs.writeFileSync(path.join(dir, name), buf);

// Any size and placement of the rendered mark, cut from one big master.
const fit = async (master, masterFill, fill, size) => {
  const z = Math.round((size * fill) / masterFill);
  const art = await sharp(master).resize(z, z, { kernel: 'lanczos3' }).png().toBuffer();
  if (z >= size) { const o = Math.floor((z - size) / 2); return sharp(art).extract({ left: o, top: o, width: size, height: size }).png({ compressionLevel: 9 }).toBuffer(); }
  return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: art, left: Math.round((size - z) / 2), top: Math.round((size - z) / 2) }]).png({ compressionLevel: 9 }).toBuffer();
};

async function main() {
  const { render } = require('./premium.cjs');
  const N = Number(process.env.BRAND_N) || 3072; // render size; 1024 for a quick look
  const icon = await render({ N, fill: FILL_ICON });
  const mark = await render({ N, fill: FILL_MARK, plate: false });
  const adaptive = await render({ N, fill: FILL_ADAPTIVE, plate: false, shadow: true });
  const plate = await render({ N, art: false });
  const opaque = (buf, size) => sharp(buf).resize(size, size, { kernel: 'lanczos3' }).flatten({ background: '#06291E' }).removeAlpha().png({ compressionLevel: 9 }).toBuffer();

  // --- app.json ---
  await save(await opaque(icon, 1024), IMG, 'icon.png'); // App Store rejects alpha
  const iosArt = await fit(mark, FILL_MARK, FILL_ICON, 1024);
  await save(iosArt, IMG, 'ios-icon-dark.png'); // iOS draws its own dark plate
  // Expo flattens light and tinted onto white, so the tinted one brings its own black plate.
  await save(await sharp(iosArt).flatten({ background: '#000' }).grayscale().linear(1.15, 0).toColourspace('srgb').png({ compressionLevel: 9 }).toBuffer(), IMG, 'ios-icon-tinted.png');
  await save(await sharp(adaptive).resize(1024, 1024, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toBuffer(), IMG, 'android-icon-foreground.png');
  await save(await opaque(plate, 1024), IMG, 'android-icon-background.png');
  await save(await raster(mono, 1024), IMG, 'android-icon-monochrome.png'); // flat by platform rule
  await save(await fit(mark, FILL_MARK, FILL_SPLASH, 1024), IMG, 'splash-icon.png');
  const fav = await render({ N: 1024, fill: 0.88 });
  await save(await opaque(fav, 96), IMG, 'favicon.png');
  // --- in the app ---
  await save(await fit(mark, FILL_MARK, FILL_MARK, 512), IMG, 'brand-mark.png');

  // --- stores and documents ---
  await save(await sharp(await opaque(icon, 512)).ensureAlpha().png({ compressionLevel: 9 }).toBuffer(), OUT, 'play-store-icon-512.png'); // Play asks for 32-bit
  await save(await opaque(icon, 1024), OUT, 'app-store-icon-1024.png');
  await save(await opaque(icon, 2048), OUT, 'icon-2048.png');
  await save(await fit(mark, FILL_MARK, FILL_MARK, 2048), OUT, 'mark-2048.png');
  // Flat vector: print, embroidery, stamps, anything a render cannot do.
  const svgs = { 'icon-flat.svg': place('mash', FILL_ICON, { bg: 'pine', shadow: true }), 'mark-flat.svg': place('mash', FILL_MARK), 'mark-monochrome.svg': mono };
  for (const [n, s] of Object.entries(svgs)) fs.writeFileSync(path.join(OUT, 'svg', n), s);
  console.log('ok');
}
module.exports = { K, place, mono, wrap, sharp, OUT, IMG };
if (require.main === module) main();
