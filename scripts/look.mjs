// Pictures of the renderer, repeatable. node scripts/look.mjs <out dir> [scene …] [--size WxH] [--dpr n] [--base url]
// A scene is name=js, where js runs in the page with `look` in scope, or one of the names below.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2), flag = {}, pos = [];
for (let i = 0; i < args.length; i++) args[i].startsWith('--') ? (flag[args[i].slice(2)] = args[++i]) : pos.push(args[i]);
const [out = 'shots/look', ...want] = pos;
const [w, h] = (flag.size ?? '1920x1080').split('x').map(Number);
const play = (c, t, skill = 'ok') => `look.start(${c},'${skill}'); look.until(v=>v.phase==='play',9); look.step(${t})`;
const fin = (t) => `look.start(5); look.until(v=>v.phase==='finale',9); look.step(${t})`;
const SCENES = {
  title: `look.start(-1); look.step(5)`,
  ch1: play(0, 5.6), ch1b: play(0, 11), ch2: play(1, 7), ch2b: play(1, 17.3), ch3: play(2, 6), ch3b: play(2, 20),
  ch4: play(3, 5.4), ch4b: play(3, 20.5), ch5: play(4, 6), ch5b: play(4, 21),
  perform2: `look.start(1); look.until(v=>v.phase==='perform',90); look.until(v=>v.tilt>.98,30); look.step(1)`,
  perform3: `look.start(2); look.until(v=>v.phase==='perform',160); look.until(v=>v.tilt>.98,30); look.step(1)`,
  tilt: `look.start(2); look.until(v=>v.phase==='perform',160); look.until(v=>v.tilt>.3,30)`,
  fin3: fin(3), fin10: fin(10), fin15: fin(15), fin17: fin(17.3), fin22: fin(22), fin26: fin(26.6), fin29: fin(29.5), fin31: fin(31), fin33: fin(33), fin35: fin(35), fin38: fin(38), fin40: fin(40), fin42: fin(42), fin45: fin(45.5), end: fin(56),
  seeds: `look.start(2); look.step(3); look.seedBoard(); look.step(.7)`,
};
const cache = join(homedir(), 'Library/Caches/ms-playwright');
const shell = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).map((d) => join(cache, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing')).find(existsSync);
const browser = await chromium.launch({ headless: true, ...(shell ? { executablePath: shell } : { channel: 'chromium' }), args: ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let bad = 0;
try {
  mkdirSync(out, { recursive: true });
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) { bad++; console.log(`[${m.type()}] ${m.text().slice(0, 1500)}`); } });
  page.on('pageerror', (e) => { bad++; console.log('[pageerror]', e.message); });
  await page.routeWebSocket(/.*/, () => {}); // no reloads while others edit
  await page.goto(`${flag.base ?? 'http://127.0.0.1:5206'}/look.html?dpr=${flag.dpr ?? 1}`);
  await page.waitForFunction('window.ready', null, { timeout: 30000 });
  for (const s of want.length ? want : Object.keys(SCENES)) {
    const [name, ...js] = s.split('='); const code = js.length ? js.join('=') : SCENES[name];
    if (!code) { console.log('no scene', name); continue; }
    const r = await page.evaluate(`(async()=>{ const p = await (async()=>{${/;|^\s*return/.test(code) && !js.length ? code : js.length ? code : code}})(); await new Promise(k=>requestAnimationFrame(k)); look.frame(1/60); const u = document.getElementById('stage').toDataURL('image/png'); return {p, u}; })()`);
    if (typeof r.p === 'string' && r.p.startsWith('data:')) writeFileSync(join(out, `${name}.png`), Buffer.from(r.p.split(',')[1], 'base64'));
    else { writeFileSync(join(out, `${name}.png`), Buffer.from(r.u.split(',')[1], 'base64')); if (r.p !== undefined) console.log(name, JSON.stringify(r.p)); }
    console.log('wrote', join(out, `${name}.png`));
  }
} finally { await browser.close(); }
if (bad) process.exitCode = 1;
