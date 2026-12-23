// Contact sheet: node scripts/sheet.mjs out.png cols width a.png b.png …   an entry may end in @x,y,w,h (crop in pixels)
import { chromium } from 'playwright';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
const [out, cols, width, ...files] = process.argv.slice(2);
const cache = join(homedir(), 'Library/Caches/ms-playwright');
const exe = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).map((d) => join(cache, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing')).find(existsSync);
const browser = await chromium.launch({ headless: true, executablePath: exe });
const page = await browser.newPage();
const ims = files.map((f) => { const [p, c] = f.split('@'); return { u: 'data:image/png;base64,' + readFileSync(p).toString('base64'), c: c ? c.split(',').map(Number) : null }; });
const u = await page.evaluate(async ({ ims, cols, w }) => {
  const im = await Promise.all(ims.map(async (i) => { const m = new Image(); m.src = i.u; await m.decode(); return { m, c: i.c ?? [0, 0, m.width, m.height] }; }));
  const h = Math.round(w * im[0].c[3] / im[0].c[2]); const c = document.createElement('canvas'); c.width = w * cols; c.height = h * Math.ceil(im.length / cols);
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; im.forEach((i, k) => g.drawImage(i.m, ...i.c, (k % cols) * w, Math.floor(k / cols) * h, w, h)); return c.toDataURL();
}, { ims, cols: +cols, w: +width });
writeFileSync(out, Buffer.from(u.split(',')[1], 'base64')); await browser.close();
