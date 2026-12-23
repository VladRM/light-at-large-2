/**
 * Measures the score of EVERYONE offline (headless Chromium, OfflineAudioContext): loudness, peak, clicks, voices.
 * WAVs go to shots/audio/many-*.wav.   node scripts/many-listen.mjs [events union play1 play2 play3 play4 ...]
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { build } from 'esbuild';
import { chromium } from 'playwright';
const root = new URL('..', import.meta.url).pathname, out = root + 'shots/audio/'; mkdirSync(out, { recursive: true });
const js = (await build({ stdin: { contents: `export * from './src/many/Audio'; export * from './src/many/game'; export * from './src/many/bot';`, resolveDir: root, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'A', write: false, target: 'es2022' })).outputFiles[0].text;

async function render({ sec, script, from, union, solo }) { // in the page
  const SR = 48000, ctx = new OfflineAudioContext(2, sec * SR, SR), score = new A.Score(ctx), log = [], errs = [];
  let cost = 0, worst = 0, frames = 0, maxV = 0, t = 0;
  if (solo) { score.g.notes.disconnect(); score.g.impact.disconnect(); score.g.chord.disconnect(); }
  const ev = (e) => { log.push([+ctx.currentTime.toFixed(3), e.type, e.n ?? e.count ?? e.held ?? e.index ?? '', score.voices.length]); const a = performance.now(); try { score.onEvent(e); } catch (x) { errs.push(e.type + ': ' + x.message); } cost += performance.now() - a; };
  let view, tick;
  if (script) {
    view = { phase: 'title', time: 0, phaseT: 0, slow: 1, movement: 0, got: 0, goal: 9, me: 0, bodies: [], hollows: [], stars: [], ring: { r: 2, count: 0, target: -1, ready: false }, target: { x: 0, y: 0 }, petals: 3, safe: 0, chain: 0, score: 0, best: 0, danger: 0, one: 0 };
    const q = script.slice().sort((a, b) => a[0] - b[0]);
    tick = () => { while (q.length && q[0][0] <= ctx.currentTime) { const [, x] = q.shift(); if (x.set) { const { ready, ...r } = x.set; if (ready !== undefined) view.ring.ready = ready; Object.assign(view, r); } else ev(x); } };
  } else {
    const game = new A.Game(from, 5), bot = new A.Bot('plain', 3); view = game.view; game.on(ev); let begun = false;
    tick = (dt) => {
      if (!begun && ctx.currentTime > 1) { begun = true; game.act(); }
      if (union) { if (ctx.currentTime > 3 && view.one === 0 && view.phase === 'play') { const y = game.you, b = view.bodies.find((q) => q !== y); if (b) { b.born = 1; b.pos = { ...y.pos }; view.safe = 0; } } } else if (begun) bot.update(game, dt);
      game.update(dt);
    };
  }
  const frame = () => {
    const dt = Math.max(0, ctx.currentTime - t); t = ctx.currentTime; tick(dt);
    const a = performance.now(); try { score.update(view, dt); } catch (x) { errs.push('update: ' + x.message); } const c = performance.now() - a; cost += c; if (++frames > 5) worst = Math.max(worst, c); maxV = Math.max(maxV, score.stats.voices);
    const next = t + (1 / 60) * (0.8 + 0.4 * Math.random()); if (next < sec - 0.02) ctx.suspend(next).then(() => { frame(); ctx.resume(); });
  };
  ctx.suspend(0).then(() => { frame(); ctx.resume(); });
  const buf = await ctx.startRendering(), l = buf.getChannelData(0), r = buf.getChannelData(1), n = l.length, clicks = [];
  // a jump holds energy at every frequency: the sixth difference all but erases what lies under 6 kHz. One is planted as proof.
  const planted = l.slice(); for (let i = SR * 2; i < SR * 2.01; i++) planted[i] += 0.002; let proof = 0;
  for (const d of [l, r, planted]) { let e = 1e-6, last = -1; for (let i = 6; i < n; i++) { const q = Math.abs(d[i] - 6 * d[i - 1] + 15 * d[i - 2] - 20 * d[i - 3] + 15 * d[i - 4] - 6 * d[i - 5] + d[i - 6]); if (q > 0.005 && q > 12 * e && i - last > 480) { if (d === planted) { if (Math.abs(i / SR - 2) < 0.02) proof++; } else clicks.push([+(i / SR).toFixed(3), +q.toFixed(4)]); last = i; } e += (q - e) * 0.004; } }
  const pcm = new Int16Array(n * 2); for (let i = 0; i < n; i++) { pcm[2 * i] = l[i] * 32767; pcm[2 * i + 1] = r[i] * 32767; }
  const u = new Uint8Array(pcm.buffer); let bin = ''; for (let i = 0; i < u.length; i += 32768) bin += String.fromCharCode(...u.subarray(i, i + 32768));
  return { pcm: btoa(bin), clicks, proof: proof > 0, log, errs: [...new Set(errs)], ms: cost / frames, worst, maxV, left: score.stats.voices, end: [view.movement, view.got, view.phase] };
}
function measure(pcm) { // BS.1770 with gating
  const n = pcm.length / 2, pw = new Float64Array(n); let peak = 0;
  for (let ch = 0; ch < 2; ch++) { let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0; for (let i = 0; i < n; i++) { const x = pcm[2 * i + ch] / 32768; peak = Math.max(peak, Math.abs(x)); const y = 1.53512485958697 * x - 2.69169618940638 * a1 + 1.19839281085285 * a2 + 1.69065929318241 * b1 - 0.73248077421585 * b2; a2 = a1; a1 = x; const w = y - 2 * b1 + b2 + 1.99004745483398 * c1 - 0.99007225036621 * c2; b2 = b1; b1 = y; c2 = c1; c1 = w; pw[i] += w * w; } }
  const L = (p) => -0.691 + 10 * Math.log10(p + 1e-12), mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const win = (a, b) => { let s = 0; a = Math.max(0, Math.round(a * 48000)); b = Math.min(n, Math.round(b * 48000)); for (let i = a; i < b; i++) s += pw[i]; return s / Math.max(1, b - a); };
  let m = []; for (let t = 0; t + 0.4 <= n / 48000; t += 0.1) m.push(win(t, t + 0.4)); m = m.filter((p) => L(p) > -70); const gate = L(mean(m)) - 10;
  const sec = []; for (let t = 0; t + 2 <= n / 48000; t += 2) sec.push(Math.round(L(win(t, t + 2))));
  return { lufs: L(mean(m.filter((p) => L(p) > gate))), peak: 20 * Math.log10(peak + 1e-9), at: (a, b) => +L(win(a, b)).toFixed(1), sec };
}
function wav(p) { const h = Buffer.alloc(44); h.write('RIFF'); h.writeUInt32LE(36 + p.byteLength, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(p.byteLength, 40); return Buffer.concat([h, Buffer.from(p.buffer, p.byteOffset, p.byteLength)]); }

// every event once, and the crowd: a leap with 4, one with 9, one with 20 in half a second
const P = (x) => ({ x, y: 0 }), hit = (t, n, chain, x = 2) => [...Array.from({ length: n }, (_, i) => [t - 0.9 + (0.35 * Math.min(i, 9)) / Math.min(n, 9), { type: 'enter', count: i + 1 }]), [t - 0.5, { set: { ready: true } }], [t, { type: 'leap', from: P(x), to: P(-x), hue: 0.3, kind: 'kin', held: n, close: 0.8 }], [t, { set: { ready: false } }],
  ...Array.from({ length: n }, (_, i) => [t + 0.09 + (0.42 * i) / n, { type: 'catch', pos: P(x), hollow: 1, n: i + 1, hue: 0.4 }]), [t + 0.55, { type: 'star', pos: P(x), n, hue: 0.4, chain, points: 90 }]];
const base = { danger: 0, slow: 1 };
const scenarios = {
  events: { sec: 44, script: [[3, { type: 'phase', phase: 'play' }], [3, { set: { phase: 'play', movement: 1 } }], ...hit(8, 4, 1), [11.5, { set: { danger: 1 } }], [13, { set: { slow: 0.28 } }], [13.8, { set: { slow: 1 } }], [15, { type: 'hurt', pos: P(1), petals: 2 }], [15.1, { set: base }],
    ...hit(18, 9, 2, -4), [18.55, { type: 'heal' }], [21, { set: { movement: 4 } }], ...hit(23, 20, 3), ...hit(24.6, 5, 4, -3), [27, { type: 'tell', pos: P(7) }], [27.8, { type: 'dart', pos: P(7) }], [28.5, { type: 'spawn', pos: P(-8), kind: 'kin' }], [29.5, { type: 'leap', from: P(0), to: P(4), hue: 0, kind: 'heavy', held: 1, close: 0.2 }], [30.05, { type: 'fail', pos: P(0), n: 1 }],
    ...Array.from({ length: 40 }, (_, i) => [32 + i * 0.012, { type: ['enter', 'catch', 'dart', 'spawn', 'tell', 'hurt', 'star', 'leap'][i % 8], pos: P(i % 9), from: P(0), to: P(3), count: i, n: i, chain: 2, close: 1, held: 5, kind: 'swift', hollow: 1, hue: 0, petals: 1, points: 1 }]), [37, { type: 'pause', on: true }], [40, { type: 'pause', on: false }]] },
  union: { sec: 24, from: 5, union: true },
  ...Object.fromEntries([0, 1, 2, 3, 4].map((m) => ['play' + m, { sec: 30, from: m }])),
  bed: { sec: 30, from: 3, solo: true },
};
const cache = homedir() + '/Library/Caches/ms-playwright/', shell = readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort().map((d) => `${cache}${d}/chrome-headless-shell-mac-arm64/chrome-headless-shell`).filter(existsSync).at(-1);
const browser = await chromium.launch({ headless: true, executablePath: shell }); setTimeout(() => { console.log('too slow, stopped'); process.exit(1); }, 58000).unref();
try {
  const want = process.argv.slice(2), names = Object.keys(scenarios).filter((k) => !want.length || want.includes(k));
  await Promise.all(names.map(async (name) => {
    const page = await browser.newPage(); await page.setContent('<!doctype html>'); await page.addScriptTag({ content: js });
    const r = await page.evaluate(`(${render})(${JSON.stringify(scenarios[name])})`), b = Buffer.from(r.pcm, 'base64'), pcm = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), m = measure(pcm);
    writeFileSync(`${out}many-${name}.wav`, wav(pcm));
    const count = {}; for (const [, k] of r.log) count[k] = (count[k] ?? 0) + 1;
    console.log(`\n${name}: ${m.lufs.toFixed(1)} LUFS, peak ${m.peak.toFixed(1)} dBFS, clicks ${r.clicks.length} (planted found: ${r.proof}) ${JSON.stringify(r.clicks.slice(0, 5))}, voices max ${r.maxV} left ${r.left}, js ${r.ms.toFixed(2)} ms/frame worst ${r.worst.toFixed(1)}${r.errs.length ? ' ERRORS ' + r.errs.join(' | ') : ''}\n  each 2 s: ${m.sec.join(' ')} | ${JSON.stringify(count)} ends ${r.end}`);
    for (const [t, , n] of r.log.filter((x) => x[1] === 'star').slice(0, 5)) console.log(`  star n=${n} at ${t}: before ${m.at(t - 1.2, t - 0.6)}, catches ${m.at(t - 0.4, t)}, hush ${m.at(t + 0.045, t + 0.078)}, boom ${m.at(t + 0.08, t + 0.28)}, chord ${m.at(t + 0.3, t + 0.9)}, 2 s later ${m.at(t + 2, t + 2.5)}`);
    if (name === 'events') console.log('  danger', m.at(11.8, 12.9), 'slow', m.at(13.1, 13.8), 'back', m.at(14, 14.9), 'hurt', m.at(15, 15.3), 'after', m.at(15.3, 15.6), 'fail', m.at(30.05, 30.5), 'pause', m.at(38.5, 40));
    await page.close();
  }));
} finally { await browser.close(); }
