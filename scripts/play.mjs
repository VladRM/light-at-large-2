// Plays the real page from the title to the end with the real mouse, guided by the in-page bot.
// Usage: node scripts/play.mjs [--base url] [--query "debug=1&bot=ok"] [--speed 1] [--every seconds] [--out shots/play] [--size 1280x720] [--dpr 1] [--stop seconds]
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';

const opt = { query: '', speed: '1', every: '0', out: 'shots/play', size: '1280x720', dpr: '1', stop: '900' };
for (let i = 2; i < process.argv.length; i += 2) opt[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const [width, height] = opt.size.split('x').map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = fileURLToPath(new URL('..', import.meta.url));
mkdirSync(opt.out, { recursive: true });

// Playwright's own chromium, or else the newest one already on this Mac
function installed() {
  if (existsSync(chromium.executablePath())) return { channel: 'chromium' };
  const dir = `${homedir()}/Library/Caches/ms-playwright`;
  const found = (existsSync(dir) ? readdirSync(dir) : []).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()
    .map((d) => `${dir}/${d}/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`).find(existsSync);
  return found ? { executablePath: found } : { channel: 'chromium' };
}

let server;
if (!opt.base) {
  // no reloading: files may be edited while the game is being played
  server = await createServer({ root, server: { port: 5205, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
  await server.listen();
  opt.base = 'http://127.0.0.1:5205';
}

const errors = [], warnings = [], shots = [];
let state = {}, failed = false;
const browser = await chromium.launch({ headless: true, ...installed(), args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] })
  .catch((e) => { server?.close(); throw e; });
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(opt.dpr) });
  page.on('console', (m) => (m.type() === 'error' ? errors : m.type() === 'warning' ? warnings : []).push(m.text()));
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  await page.goto(`${opt.base}/?${opt.query}&speed=${opt.speed}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
  const shot = async (name) => { const path = `${opt.out}/${name}.png`; await page.screenshot({ path }); shots.push(path); };
  await sleep(2500);
  await shot('00-title');
  await page.evaluate(() => {
    const G = window.__game;
    G.advising = true;
    G.marks = [];
    G.game.on((e) => { if (e.type === 'phase' || e.type === 'complete') G.marks.push({ ...e, chamber: G.view.chamber, t: G.view.time }); });
    // field -> css pixels, by inverting the renderer's own toField around the middle of the screen
    G.where = () => {
      const w = innerWidth / 2, h = innerHeight / 2, d = 60, f = (x, y) => G.renderer.toField(x, y);
      const o = f(w, h), a = f(w + d, h), b = f(w, h + d);
      const ax = (a.x - o.x) / d, ay = (a.y - o.y) / d, bx = (b.x - o.x) / d, by = (b.y - o.y) / d, k = ax * by - ay * bx;
      const dx = G.advice.x - o.x, dy = G.advice.y - o.y;
      return { x: w + (dx * by - dy * bx) / k, y: h + (ax * dy - ay * dx) / k,
        phase: G.view.phase, chamber: G.view.chamber, round: G.view.round, beat: G.view.beat, tilt: G.view.tilt, unfold: G.view.unfold, galaxy: G.view.galaxy, far: G.view.far, rewind: G.view.rewind, lesson: (G.view.seeds[0]?.seed.id ?? 0) >= 100, tag: G.view.tag?.alpha ?? 0, done: G.view.done, total: G.view.total, t: G.view.time, lives: G.view.allLives.length, taps: G.taps };
    };
  });
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.click(width / 2, height / 2);
  const t0 = Date.now();
  const seen = new Set();
  let lastEvery = 0, doneAt = 0, taps = 0;
  while (Date.now() - t0 < Number(opt.stop) * 1000) {
    state = await page.evaluate(() => window.__game.where());
    if (state.phase === 'end') break;
    if (Number.isFinite(state.x)) await page.mouse.move(Math.min(width - 1, Math.max(0, state.x)), Math.min(height - 1, Math.max(0, state.y)));
    if (state.taps > taps) { taps = state.taps; if (state.phase === 'play') { await page.mouse.down(); await page.mouse.up(); } }
    const c = `${state.chamber + 1}`;
    let key = '';
    if (state.phase === 'play' && state.lesson) {
      const l = `${c}-lesson-round${state.round}`;
      if (state.rewind > 0) key = state.rewind > 0.4 ? `${l}-rewind` : '';
      else if (state.done >= state.total) key = state.t - (doneAt ||= state.t) > 0.35 ? (state.t - doneAt > 2 ? `${l}-after` : `${l}-together`) : '';
      else { doneAt = 0; key = state.beat < 0.01 && state.round > 0 ? (state.tag > 0.9 || c === '3' ? `${l}-still` : '') : state.beat > 2.6 && state.beat < 3.4 ? `${l}-a` : state.beat > 5.2 && state.beat < 6 ? `${l}-b` : ''; }
    }
    else if (state.phase === 'play' && state.beat > 6.4 && state.beat < 8) key = `${c}-round${state.round}-a`;
    else if (state.phase === 'play' && state.beat > 11.8 && state.beat < 13) key = `${c}-round${state.round}-b`;
    else if (state.phase === 'perform' && state.tilt > 0.97) key = `${c}-perform-tilt`;
    else if (state.phase === 'finale') {
      if (state.tilt === 0) key = state.beat > 8 ? '6-fly' : '';
      else if (state.far > 0.9) key = '6-far';
      else if (state.far > 0.4) key = '6-leaving';
      else if (state.galaxy > 0.97) key = '6-galaxy';
      else if (state.galaxy > 0.4) key = '6-winding';
      else if (state.unfold >= 0.99) key = '6-unfolded';
      else if (state.unfold > 0.4) key = '6-unfolding';
      else if (state.tilt > 0.97) key = '6-tilt';
    }
    if (key && !seen.has(key)) { seen.add(key); await shot(key); }
    if (Number(opt.every) && state.t - lastEvery >= Number(opt.every)) { lastEvery = state.t; await shot(`t${String(Math.round(state.t)).padStart(4, '0')}`); }
    await sleep(12);
  }
  await sleep(3000);
  await shot('98-last-note');
  await sleep(5000);
  await shot('99-end');
  const r = await page.evaluate(() => {
    const f = window.__game.frames.slice(30).sort((a, b) => a - b), q = (p) => +f[Math.floor(f.length * p)]?.toFixed(1);
    return { frames: f.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), over33ms: f.filter((x) => x > 33.4).length, log: window.__game.game.log, lives: window.__game.view.allLives.length, time: +window.__game.view.time.toFixed(1), phase: window.__game.view.phase };
  });
  console.log(JSON.stringify(r, null, 1));
  if (r.phase === 'end') {
    // the quiet buttons work: again brings the title back
    await page.getByRole('button', { name: 'Again', exact: true }).click();
    await sleep(500);
    const p = await page.evaluate(() => window.__game.view.phase);
    if (p !== 'title') errors.push(`"Again" led to ${p}`);
  } else failed = true;
} catch (e) {
  errors.push(e.stack ?? String(e));
} finally {
  await browser.close();
  await server?.close();
}
console.log(`${shots.length} shots in ${opt.out}`);
if (warnings.length) console.log(`warnings (${warnings.length}):\n` + [...new Set(warnings)].slice(0, 8).join('\n'));
console.log(errors.length ? `ERRORS (${errors.length}):\n${[...new Set(errors)].slice(0, 12).join('\n')}` : 'zero errors');
process.exitCode = errors.length || failed ? 1 : 0;
