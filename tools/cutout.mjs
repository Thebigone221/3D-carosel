// Chroma-key cutout: green screen -> transparent WebP + metrics + product thumbs.
// Flood-fill from borders (protects olive garments), strong-green pass for enclosed holes,
// edge feather + despill, autocrop, feet/footprint measurement from the alpha channel.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const RAW = path.join(ROOT, 'assets/raw');
const OUT = path.join(ROOT, 'public/assets/models');
const THUMBS = path.join(ROOT, 'public/assets/products');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(THUMBS, { recursive: true });

const CREAM = { r: 241, g: 238, b: 232 };
const looks = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/looks.json'), 'utf8'));
const metrics = {};

for (const look of looks.looks) {
  const file = path.join(RAW, `${look.model}.png`);
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, N = W * H;
  const score = new Int16Array(N);
  for (let i = 0; i < N; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
    score[i] = g - Math.max(r, b);
  }
  // --- background mask: flood fill from borders ---
  const bg = new Uint8Array(N);
  const stack = [];
  const seed = (i) => { if (!bg[i] && score[i] > 12 && data[i * 4 + 1] > 45) { bg[i] = 1; stack.push(i); } };
  for (let x = 0; x < W; x++) { seed(x); seed((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { seed(y * W); seed(y * W + W - 1); }
  while (stack.length) {
    const i = stack.pop();
    const x = i % W, y = (i / W) | 0;
    if (x > 0) seed(i - 1);
    if (x < W - 1) seed(i + 1);
    if (y > 0) seed(i - W);
    if (y < H - 1) seed(i + W);
  }
  // enclosed green holes (between legs/arms): strong green anywhere
  for (let i = 0; i < N; i++) if (!bg[i] && score[i] > 40 && data[i * 4 + 1] > 70) bg[i] = 1;

  // --- alpha + feather on the boundary ---
  const alpha = new Uint8Array(N);
  for (let i = 0; i < N; i++) alpha[i] = bg[i] ? 0 : 255;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (bg[i]) continue;
    if (bg[i - 1] || bg[i + 1] || bg[i - W] || bg[i + W]) {
      const a = Math.round(255 * Math.min(1, Math.max(0.35, 1 - score[i] / 34)));
      alpha[i] = Math.min(alpha[i], a);
    }
  }
  // --- despill + write alpha ---
  for (let i = 0; i < N; i++) {
    const o = i * 4;
    let r = data[o], g = data[o + 1], b = data[o + 2];
    const cap = Math.max(r, b) + 4;
    if (g > cap) g = cap;
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = alpha[i];
  }
  // --- autocrop to content ---
  let minX = W, minY = H, maxX = 0, maxY = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (alpha[y * W + x] > 12) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  const pad = 6;
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
  maxX = Math.min(W - 1, maxX + pad); maxY = Math.min(H - 1, maxY + pad);
  const cw = maxX - minX + 1, ch = maxY - minY + 1;
  const cut = sharp(data, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: minX, top: minY, width: cw, height: ch });
  const TARGET_H = 1200;
  const scale = TARGET_H / ch;
  const tw = Math.round(cw * scale);
  const modelBuf = await cut.resize(tw, TARGET_H, { fit: 'fill' }).webp({ quality: 88, alphaQuality: 90 }).toBuffer();
  fs.writeFileSync(path.join(OUT, `${look.model}.webp`), modelBuf);

  // --- feet metrics from alpha (bottom-most solid row + footprint) ---
  const m = await sharp(modelBuf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const mw = m.info.width, mh = m.info.height, md = m.data;
  let feetY = mh - 1;
  outer: for (let y = mh - 1; y >= 0; y--) {
    let count = 0;
    for (let x = 0; x < mw; x++) if (md[(y * mw + x) * 4 + 3] > 60) count++;
    if (count >= 3) { feetY = y; break outer; }
  }
  let fMinX = mw, fMaxX = 0;
  const bandTop = Math.max(0, feetY - Math.round(mh * 0.03));
  for (let y = bandTop; y <= feetY; y++) for (let x = 0; x < mw; x++) {
    if (md[(y * mw + x) * 4 + 3] > 60) { if (x < fMinX) fMinX = x; if (x > fMaxX) fMaxX = x; }
  }
  metrics[look.model] = {
    w: mw, h: mh,
    feet: +(feetY / mh).toFixed(4),
    footW: +((fMaxX - fMinX) / mw).toFixed(4),
    footCx: +(((fMinX + fMaxX) / 2) / mw).toFixed(4),
    bytes: modelBuf.length
  };

  // --- product thumbs: real garment crops on cream tiles ---
  for (let a = 0; a < look.articles.length; a++) {
    const art = look.articles[a];
    const [x0, y0, x1, y1] = art.crop;
    const box = {
      left: Math.round(x0 * mw), top: Math.round(y0 * mh),
      width: Math.max(8, Math.round((x1 - x0) * mw)), height: Math.max(8, Math.round((y1 - y0) * mh))
    };
    box.width = Math.min(box.width, mw - box.left);
    box.height = Math.min(box.height, mh - box.top);
    const thumb = await sharp(modelBuf).extract(box)
      .flatten({ background: CREAM })
      .resize(150, 150, { fit: 'inside' })
      .extend({ top: 5, bottom: 5, left: 5, right: 5, background: CREAM })
      .resize(160, 160, { fit: 'cover' })
      .webp({ quality: 82 }).toBuffer();
    fs.writeFileSync(path.join(THUMBS, `${look.model}-${a + 1}.webp`), thumb);
  }
  console.log(`${look.model}: ${tw}x${TARGET_H}  feet=${metrics[look.model].feet}  footW=${metrics[look.model].footW}  ${(modelBuf.length / 1024).toFixed(0)}KB`);
}
fs.writeFileSync(path.join(ROOT, 'data/metrics.json'), JSON.stringify(metrics, null, 2));
console.log('cutout done');
