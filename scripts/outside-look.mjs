// Pictures from the bench: node scripts/outside-look.mjs <out dir> <width> <height> <plan.mjs>; the plan exports [[name, js], …]; js is run in the page, then a picture is taken
import { chromium } from 'playwright'; import { readdirSync, mkdirSync } from 'node:fs'; import { homedir } from 'node:os'; import { join, resolve } from 'node:path'; import { pathToFileURL } from 'node:url';
const [out, w = 1280, h = 720, plan] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const cache = join(homedir(), 'Library/Caches/ms-playwright'), d = readdirSync(cache).find((x) => /^chromium-\d+$/.test(x));
const b = await chromium.launch({ headless: true, executablePath: join(cache, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'), args: ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const kill = setTimeout(() => { console.log('too long'); b.close().then(() => process.exit(1)); }, 55000);
try {
  const p = await b.newPage({ viewport: { width: +w, height: +h } }); p.on('pageerror', (e) => console.log('ERR', e.message)); let said = 0; p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !m.text().includes('404') && said++ < 4 && console.log('CON', m.text().slice(0, 1500)));
  await p.routeWebSocket(/.*/, () => {}); // others edit while we look: no hot reload here
  await p.goto('http://127.0.0.1:5203/outside-look.html?dpr=1'); await p.waitForFunction('window.ready', null, { timeout: 15000 });
  for (const [name, js] of (await import(pathToFileURL(resolve(plan)).href)).default) { const r = await p.evaluate(js); if (r !== undefined && r !== null) console.log(name, JSON.stringify(r)); if (!name.startsWith('-')) await p.screenshot({ path: join(out, name + '.png') }); }
} finally { clearTimeout(kill); await b.close(); }
