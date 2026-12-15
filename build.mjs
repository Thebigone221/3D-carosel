// One JSON feeds the generator -> index.html (self-contained) + catalog.json.
// Copy and numbers can never disagree: totals are computed here, once.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = import.meta.dirname;
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/looks.json'), 'utf8'));
const metrics = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/metrics.json'), 'utf8'));
const css = fs.readFileSync(path.join(ROOT, 'src/styles.css'), 'utf8');
const js = fs.readFileSync(path.join(ROOT, 'src/runway.js'), 'utf8');

const b64 = (p, mime) => `data:${mime};base64,${fs.readFileSync(p).toString('base64')}`;

const catalog = {
  brand: data.brand, heading: data.heading, sub: data.sub, currency: data.currency, cta: data.cta,
  looks: data.looks.map((look) => {
    const total = look.articles.reduce((s, a) => s + a.price, 0);
    return {
      id: look.id, name: look.name, total,
      src: b64(path.join(ROOT, 'public/assets/models', `${look.model}.webp`), 'image/webp'),
      metrics: metrics[look.model],
      articles: look.articles.map((a, j) => ({
        name: a.name, price: a.price, pin: a.pin,
        thumb: b64(path.join(ROOT, 'public/assets/products', `${look.model}-${j + 1}.webp`), 'image/webp')
      }))
    };
  })
};

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${data.heading} — ${data.brand}</title>
<meta name="description" content="${data.sub}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ccircle cx='16' cy='16' r='13' fill='none' stroke='%2317150f' stroke-width='2.5'/%3E%3Ccircle cx='16' cy='16' r='4' fill='%2317150f'/%3E%3C/svg%3E">
<style>${css}</style>
</head>
<body>
<runway-section></runway-section>
<noscript><p style="padding:2rem;font-family:sans-serif">This carousel needs JavaScript.</p></noscript>
<script id="catalog" type="application/json">${JSON.stringify(catalog)}</script>
<script>${js}</script>
</body>
</html>`;

fs.mkdirSync(path.join(ROOT, 'public'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'public/index.html'), html);

// public catalog (asset paths instead of data URIs) — same numbers, same copy
const publicCatalog = {
  ...catalog,
  looks: catalog.looks.map((l, i) => ({
    ...l,
    src: `assets/models/${data.looks[i].model}.webp`,
    articles: l.articles.map((a, j) => ({ ...a, thumb: `assets/products/${data.looks[i].model}-${j + 1}.webp` }))
  }))
};
fs.writeFileSync(path.join(ROOT, 'public/catalog.json'), JSON.stringify(publicCatalog, null, 2));

console.log(`index.html  ${(html.length / 1024).toFixed(0)} KB`);
console.log(`catalog.json ${(JSON.stringify(publicCatalog).length / 1024).toFixed(0)} KB`);
for (const l of catalog.looks) console.log(`  ${l.name.padEnd(14)} total ${data.currency}${l.total}  (${l.articles.length} pieces)`);
