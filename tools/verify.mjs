import puppeteer from 'puppeteer';
import fs from 'node:fs';
const SHOTS = new URL('../ref/shots/', import.meta.url).pathname;
fs.mkdirSync(SHOTS, { recursive: true });
const SITE = 'http://127.0.0.1:8123/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const report = {};

const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=1'] });

async function newPage(w, h, mobile = false) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`console.${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`http ${r.status()}: ${r.url()}`); });
  return page;
}

// ---------- desktop ----------
const page = await newPage(1600, 900);
await page.goto(SITE, { waitUntil: 'networkidle0' });
await sleep(1400);
report.initial = await page.evaluate(() => ({
  front: __runway.front, mode: __runway.mode, items: __runway.items.length,
  pins: document.querySelectorAll('.rw-pin').length,
  pinsOn: document.querySelector('.rw-sticky').classList.contains('rw-pins-on'),
  ready: document.querySelectorAll('.rw-item.ready').length,
  cta: document.querySelector('.rw-buy .rw-cta').textContent,
  rows: document.querySelectorAll('.rw-row').length
}));
await page.screenshot({ path: SHOTS + '01-desktop.png' });

// arrow key
await page.keyboard.press('ArrowRight');
await sleep(950);
report.afterArrow = await page.evaluate(() => ({ front: __runway.front, name: document.querySelector('.rw-name').textContent, cta: document.querySelector('.rw-buy .rw-cta').textContent }));
await page.screenshot({ path: SHOTS + '02-arrow.png' });

// drag
await page.mouse.move(800, 470);
await page.mouse.down();
for (let i = 1; i <= 12; i++) { await page.mouse.move(800 - i * 28, 470); await sleep(16); }
await page.mouse.up();
await sleep(950);
report.afterDrag = await page.evaluate(() => ({ front: __runway.front, name: document.querySelector('.rw-name').textContent }));
await page.screenshot({ path: SHOTS + '03-drag.png' });

// pin tooltip + add one
await page.evaluate(() => document.querySelectorAll('.rw-pin')[0].click());
await sleep(400);
report.pinOpen = await page.evaluate(() => document.querySelectorAll('.rw-pin.open').length);
await page.screenshot({ path: SHOTS + '04-pin.png' });
await page.evaluate(() => document.querySelector('.rw-pin.open .rw-tip-add').click());
await sleep(300);
report.toastOne = await page.evaluate(() => document.querySelector('.rw-toast').textContent);

// add all
await page.evaluate(() => document.querySelector('.rw-buy .rw-cta').click());
await sleep(300);
report.ctaAdded = await page.evaluate(() => ({ text: document.querySelector('.rw-buy .rw-cta').textContent, toast: document.querySelector('.rw-toast').textContent, bag: __runway.bag }));
await page.screenshot({ path: SHOTS + '05-cart.png' });

// autoplay (fresh load, no interaction)
const page2 = await newPage(1600, 900);
await page2.goto(SITE, { waitUntil: 'networkidle0' });
await sleep(5600);
report.autoplay = await page2.evaluate(() => ({ front: __runway.front, name: document.querySelector('.rw-name').textContent }));
await page2.screenshot({ path: SHOTS + '06-autoplay.png' });
await page2.close();

// ---------- mobile ----------
const m = await newPage(390, 844, true);
await m.goto(SITE, { waitUntil: 'networkidle0' });
await sleep(1200);
report.mobileInitial = await m.evaluate(() => ({
  mode: __runway.mode, front: __runway.front,
  hostH: document.querySelector('runway-section').offsetHeight,
  sheetH: document.querySelector('.rw-sheet').offsetHeight,
  stickyTop: document.querySelector('.rw-sticky').getBoundingClientRect().top
}));
await m.screenshot({ path: SHOTS + '07-mobile-top.png' });
await m.evaluate(() => scrollTo(0, innerHeight * 2.2));
await sleep(1000);
report.mobileScrolled = await m.evaluate(() => ({
  front: __runway.front, name: document.querySelector('.rw-name').textContent,
  stickyTop: document.querySelector('.rw-sticky').getBoundingClientRect().top,
  pinsOn: document.querySelector('.rw-sticky').classList.contains('rw-pins-on')
}));
await m.screenshot({ path: SHOTS + '08-mobile-mid.png' });
await m.evaluate(() => scrollTo(0, document.body.scrollHeight));
await sleep(1000);
report.mobileEnd = await m.evaluate(() => ({ front: __runway.front, name: document.querySelector('.rw-name').textContent }));
await m.screenshot({ path: SHOTS + '09-mobile-end.png' });

console.log(JSON.stringify(report, null, 2));
console.log('PROBLEMS:', problems.length ? problems : 'none');
await browser.close();
