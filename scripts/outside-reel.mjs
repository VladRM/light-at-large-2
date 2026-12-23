// Pictures of the bot playing: node scripts/outside-reel.mjs <movement> <start s> <count> <every ms> <out.png> [bot] [speed]
import { chromium } from 'playwright'; import { readdirSync, mkdirSync, rmSync } from 'node:fs'; import { homedir } from 'node:os'; import { join } from 'node:path'; import { execFileSync } from 'node:child_process';
const [c, t0, n, every, out, bot = 'plain', speed = 1] = process.argv.slice(2);
const cache = join(homedir(), 'Library/Caches/ms-playwright'), d = readdirSync(cache).find((x) => /^chromium-\d+$/.test(x));
const b = await chromium.launch({ headless: true, executablePath: join(cache, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'), args: ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('CON', m.text()));
const dir = out + '.d'; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
await p.goto(`http://127.0.0.1:5203/?from=${c}&bot=${bot}&speed=${speed}&seed=5`); await p.waitForTimeout(800);
await p.waitForTimeout(t0 * 1000);
for (let i = 0; i < +n; i++) { const s = Date.now(); await p.screenshot({ path: `${dir}/${String(i).padStart(3, '0')}.png` }); const v = await p.evaluate(() => { const v = window.__game.view; return `${v.phase} act${v.act} t${v.phaseT.toFixed(1)} you${v.you} held${v.chord.count} bodies${v.bodies.length} full${v.full.toFixed(2)} ${v.choosing ? "choose" : ""} line${v.lineLen.toFixed(0)} one${v.one.toFixed(2)}`; }); console.log(i, v); await p.waitForTimeout(Math.max(0, every - (Date.now() - s))); }
await b.close(); const cols = 3;
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${dir}/%03d.png`, '-vf', `scale=760:-1,tile=${cols}x${Math.ceil(n / cols)}:padding=4`, '-frames:v', '1', '-update', '1', out]);
