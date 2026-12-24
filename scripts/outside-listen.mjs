/**
 * Measures the score of NO OUTSIDE offline (headless Chromium, OfflineAudioContext): loudness, peak, clicks, voices.
 * WAVs go to shots/audio/outside-*.wav.   node scripts/outside-listen.mjs [events small rest streak flow out crowd union beds bed blaze broken breath savedbig lonely play0 ... play4 as-big as-small as-slow as-mash as-still whole]
 * By name only, the levels: night well other edge still dark scale edgeend stillend scaleend titles next nextwell (from one level into the next), bed1-3 end1-3 union1-8 (6 The Mirror, which has the sound of First Light; 8 The Dark), and played by the bot real11 (level, act) ... real84.
 *   STAND=26-40 does what is not the bed stand out on a small speaker then? (no WAV)
 *   ONLY=bed or ONLY=rest half of it
 *   LOG=1 levels round every event, NOTES=4-20 the notes in that time, EACH=9-12,17-20 loudness every tenth of a second
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { build } from 'esbuild';
import { chromium } from 'playwright';
const root = new URL('..', import.meta.url).pathname, out = root + 'shots/audio/'; mkdirSync(out, { recursive: true });
const pack = async (contents) => (await build({ stdin: { contents, resolveDir: root, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'A', write: false, target: 'es2022', logLevel: 'silent' })).outputFiles[0].text;
const js = await pack(`export * from './src/outside/Audio'; export * from './src/outside/game'; export * from './src/outside/bot';`).catch(() => (console.log('game.ts does not build: only made-up events'), pack(`export * from './src/outside/Audio';`)));

async function render({ sec, script, from, next = 0, only = '', level = 0, style = 'plain', seed = 5, union, solo, init = {} }) { // in the page
  const SR = 48000, ctx = new OfflineAudioContext(2, sec * SR, SR), score = new A.Score(ctx), log = [], errs = [];
  let cost = 0, worst = 0, frames = 0, maxV = 0, t = 0;
  const notes = [], N = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], play = score.note.bind(score); score.note = (t, m, w, g, o = {}) => { if (!o.bed) notes.push([Math.max(w, ctx.currentTime), `${t} ${N[m % 12]}${Math.floor(m / 12) - 1} ${g.toFixed(2)}`]); return play(t, m, w, g, o); };
  if (only === 'bed') for (const k of ['notes', 'impact', 'chord', 'heart', 'one']) score.g[k].disconnect(); if (only === 'rest') score.g.duck.disconnect();
  if (solo) { score.g.notes.disconnect(); score.g.impact.disconnect(); score.g.chord.disconnect(); }
  const ev = (e) => { log.push([+ctx.currentTime.toFixed(3), e.type, e.hollow ? (e.hollow.out ? 'out ' : '') + e.hollow.total : e.n ? e.n + (e.chain ? 'x' + e.chain : '') + (e.out ? ' out' : '') : e.count ?? e.lost ?? e.index ?? '', score.voices.length]); const a = performance.now(); try { score.onEvent(e); } catch (x) { errs.push(e.type + ': ' + x.message); } cost += performance.now() - a; };
  let view, tick;
  if (script) {
    view = { phase: 'title', time: 0, phaseT: 0, slow: 1, act: 0, choosing: false, head: { pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, hue: 0 }, line: [], lineLen: 0, reach: 7.5, beads: [], loose: [], bodies: [], hollows: [], stars: [], chord: { ready: true, wait: 1, count: 0, fly: -1 }, you: 1, best: 0, blaze: 0, blazeOf: 0, breath: 0, breaths: 1, lives: 3, most: 3, top: 1, sparks: [], level: 0, twist: 'none', sight: { head: 0, line: 0 }, flares: [], well: null, others: [], zoom: 1, tile: null, flow: 1, back: 0, calm: 1, spent: false, will: null, scale: 0, full: 0, safe: 0, chain: 0, danger: 0, gifts: [], hint: null, target: { x: 0, y: 0 }, one: 0, ...init };
    const q = script.slice().sort((a, b) => a[0] - b[0]);
    tick = (dt) => {
      for (const h of view.hollows) h.age += dt;
      for (const f of view.flares) f.life -= dt / 2.4; view.flares = view.flares.filter((f) => f.life > 0);
      view.blaze = Math.max(0, view.blaze - dt); if (view.phase === 'down') view.breath = Math.max(0, view.breath - dt / 3.2);
      while (q.length && q[0][0] <= ctx.currentTime) { const [, x] = q.shift(); if (x.set) Object.assign(view, x.set); else { if (x.type === 'close') { x.hollow = { ...x.hollow }; view.hollows.push(x.hollow); if (x.hollow.out) view.full = 0; } if (x.type === 'blaze') view.blaze = view.blazeOf = x.time; if (x.type === 'phase') { view.phase = x.phase; view.breath = x.phase === 'down' ? 1 : 0; if (x.lives) view.lives = x.lives; } if (x.type === 'hurt') { view.you = 1; view.chain = 0; view.lives = Math.max(0, view.lives - 1); } if (x.type === 'heal') view.lives = x.lives; if (x.type === 'pick') view.you += x.n; if (x.type === 'gather' && view.level === 1) view.flares.push({ pos: x.pos, r: 3, life: 1 }); if (x.type === 'gather') { view.chain = x.chain; view.you += x.n; view.hollows = []; } ev(x); } }
    };
  } else {
    const game = new A.Game(from, seed, undefined, level), bot = new A.Bot(style, seed); view = game.view; game.on(ev); let begun = false;
    tick = (dt) => {
      if (!begun && ctx.currentTime > 1) { begun = true; game.act(); }
      if (next && ctx.currentTime > next) { next = 0; game.act(); union = false; }
      if (union) { if (ctx.currentTime > 5 && view.one === 0 && view.phase === 'play') bot.update(game, dt); else if (begun && view.one === 0) { game.setTarget(3 * Math.cos(ctx.currentTime * 2), 2 * Math.sin(ctx.currentTime * 2)); } }
      else if (begun) bot.update(game, dt);
      game.update(dt);
    };
  }
  const frame = () => {
    const dt = Math.max(0, ctx.currentTime - t); t = ctx.currentTime; try { tick(dt); } catch (x) { if (errs.length < 5) errs.push('game or script: ' + x.message); }
    const a = performance.now(); try { score.update(view, dt); } catch (x) { errs.push('update: ' + x.message); } const c = performance.now() - a; cost += c; if (++frames > 5) worst = Math.max(worst, c); maxV = Math.max(maxV, score.stats.voices);
    const next = t + (1 / 60) * (0.8 + 0.4 * Math.random()); if (next < sec - 0.02) ctx.suspend(next).then(() => { frame(); ctx.resume(); });
  };
  ctx.suspend(0).then(() => { frame(); ctx.resume(); });
  const buf = await ctx.startRendering(), l = buf.getChannelData(0), r = buf.getChannelData(1), n = l.length, clicks = []; let kinks = 0; // the limiter of Chromium bends its gain every 32 samples: tiny (-60 dB), counted apart
  // a jump holds energy at every frequency: the sixth difference all but erases what lies under 6 kHz. One is planted as proof.
  // it bends on its own grid: a few samples long, beginning exactly there
  const six = (d, k) => Math.abs(d[k] - 6 * d[k - 1] + 15 * d[k - 2] - 20 * d[k - 3] + 15 * d[k - 4] - 6 * d[k - 5] + d[k - 6]), bends = (d, i, q) => [0.06, 0.12, 0.25].some((low) => { let k = i; while (k > i - 12 && six(d, k - 1) > low * q) k--; return k % 32 <= 2; });
  const planted = l.slice(); for (let i = SR * 2; i < SR * 2.01; i++) planted[i] += 0.002; let proof = 0;
  for (const d of [l, r, planted]) { let e = 1e-6, last = -1; for (let i = 6; i < n; i++) { const q = Math.abs(d[i] - 6 * d[i - 1] + 15 * d[i - 2] - 20 * d[i - 3] + 15 * d[i - 4] - 6 * d[i - 5] + d[i - 6]); if (q > 0.005 && q > 12 * e && i - last > 480) { if (d === planted) { if (Math.abs(i / SR - 2) < 0.02) proof++; } else { if (bends(d, i, q)) kinks++; else clicks.push([+(i / SR).toFixed(3), +q.toFixed(4)]); } last = i; } e += (q - e) * 0.004; } }
  const pcm = new Int16Array(n * 2); for (let i = 0; i < n; i++) { pcm[2 * i] = l[i] * 32767; pcm[2 * i + 1] = r[i] * 32767; }
  const u = new Uint8Array(pcm.buffer); let bin = ''; for (let i = 0; i < u.length; i += 32768) bin += String.fromCharCode(...u.subarray(i, i + 32768));
  return { pcm: btoa(bin), clicks, proof: proof > 0, kinks, log, notes, errs: [...new Set(errs)], ms: cost / frames, worst, maxV, left: score.stats.voices, stolen: score.stats.stolen, end: [view.act, 'you ' + view.you, view.phase] };
}
function measure(pcm) { // BS.1770 with gating
  const n = pcm.length / 2, pw = new Float64Array(n); let peak = 0;
  for (let ch = 0; ch < 2; ch++) { let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0; for (let i = 0; i < n; i++) { const x = pcm[2 * i + ch] / 32768; peak = Math.max(peak, Math.abs(x)); const y = 1.53512485958697 * x - 2.69169618940638 * a1 + 1.19839281085285 * a2 + 1.69065929318241 * b1 - 0.73248077421585 * b2; a2 = a1; a1 = x; const w = y - 2 * b1 + b2 + 1.99004745483398 * c1 - 0.99007225036621 * c2; b2 = b1; b1 = y; c2 = c1; c1 = w; pw[i] += w * w; } }
  const L = (p) => -0.691 + 10 * Math.log10(p + 1e-12), mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const win = (a, b) => { let s = 0; a = Math.max(0, Math.round(a * 48000)); b = Math.min(n, Math.round(b * 48000)); for (let i = a; i < b; i++) s += pw[i]; return s / Math.max(1, b - a); };
  let m = []; for (let t = 0; t + 0.4 <= n / 48000; t += 0.1) m.push(win(t, t + 0.4)); m = m.filter((p) => L(p) > -70); const gate = L(mean(m)) - 10;
  const sec = []; for (let t = 0; t + 2 <= n / 48000; t += 2) sec.push(Math.round(L(win(t, t + 2))));
  const top = (a, b) => { let q = 0; for (let i = Math.max(0, Math.round(a * 96000)); i < Math.min(pcm.length, b * 96000); i++) q = Math.max(q, Math.abs(pcm[i])); return +(20 * Math.log10(q / 32768 + 1e-6)).toFixed(1); };
  const bright = (a, b) => { let x = 0, y = 0; for (let i = Math.round(a * 48000); i < Math.min(n - 1, b * 48000); i++) { const p = pcm[2 * i], q = pcm[2 * i + 2]; x += p * p; y += (q - p) ** 2; } return Math.round((Math.sqrt(y / (x + 1)) * 48000) / 6.2832); };
  return { top, bright, lufs: L(mean(m.filter((p) => L(p) > gate))), peak: 20 * Math.log10(peak + 1e-9), at: (a, b) => +L(win(a, b)).toFixed(1), sec };
}
/** Does a layer stand out on a small speaker? Both renders without what lies under 200 Hz; in the band that holds 80 % of the layer, while it sounds: layer over bed in dB. */
function stands(rest, bed, a, b) {
  const N = 4096, bins = N / 2, hop = 2048, hz = 48000 / N, spec = (pcm) => { const all = []; for (let at = Math.round(a * 48000); at + N < b * 48000 && at + N < pcm.length / 2; at += hop) { const P = new Float64Array(bins); for (const ch of [0, 1]) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (pcm[2 * (at + i) + ch] / 32768) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); fft(re, im); for (let k = 0; k < bins; k++) { const f = k * hz, hp = f <= 0 ? 0 : 1 / (1 + (200 / f) ** 8); P[k] += (re[k] ** 2 + im[k] ** 2) * hp; } } all.push(P); } return all; };
  const R = spec(rest), B = spec(bed), sum = (P, i, j) => { let q = 0; for (let k = i; k < j; k++) q += P[k]; return q; }, loud = R.map((P) => sum(P, 0, bins)), top = Math.max(...loud), on = R.map((_, i) => i).filter((i) => loud[i] > top / 16 && i < B.length);
  const total = new Float64Array(bins); for (const i of on) for (let k = 0; k < bins; k++) total[k] += R[i][k]; const T = sum(total, 0, bins); let lo = 0, hi = 0, q = 0; for (let k = 0; k < bins; k++) { q += total[k]; if (!lo && q > T * 0.1) lo = k; if (!hi && q > T * 0.9) hi = k + 1; }
  const db = (x, y) => 10 * Math.log10((x + 1e-15) / (y + 1e-15)), each = on.map((i) => db(sum(R[i], lo, hi), sum(B[i], lo, hi))).sort((x, y) => x - y), mean = (S, i, j) => on.reduce((x, n) => x + sum(S[n], i, j), 0);
  return `sounds ${Math.round((100 * on.length) / R.length)} % of the time, lives in ${Math.round(lo * hz)}-${Math.round(hi * hz)} Hz; there ${db(mean(R, lo, hi), mean(B, lo, hi)).toFixed(1)} dB over the bed (quarter of the time under ${each[each.length >> 2]?.toFixed(1)}), over 200 Hz as a whole ${db(mean(R, 0, bins), mean(B, 0, bins)).toFixed(1)} dB`;
}
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let l = 2; l <= n; l <<= 1) { const w = (-2 * Math.PI) / l; for (let k = 0; k < l / 2; k++) { const c = Math.cos(w * k), s = Math.sin(w * k); for (let i = k; i < n; i += l) { const j = i + l / 2, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } } } }
function wav(p) { const h = Buffer.alloc(44); h.write('RIFF'); h.writeUInt32LE(36 + p.byteLength, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(p.byteLength, 40); return Buffer.concat([h, Buffer.from(p.buffer, p.byteOffset, p.byteLength)]); }

const P = (x) => ({ x, y: 0 }); let ids = 1;
/** a click round `n`: entering, snap, close, catches, gather, as game.ts times them */
const loop = (t, n, chain, x = 2, o = {}) => {
  const life = o.out ? 1.05 : 0.24 + 0.022 * n, real = o.out ? 1.27 : life, first = o.out ? 0.6 : 0.07;
  return [...(o.out ? [] : Array.from({ length: n }, (_, i) => [t - 0.7 + (0.5 * i) / n, { type: 'enter', count: i + 1, pos: P(x) }])), ...(o.fly ? [] : [[t - 0.08, { type: 'snap', from: P(-x), to: P(x), count: o.out ? 0 : n }]]),
    [t, { type: 'close', hollow: { id: ids++, poly: [], c: P(x), r: 1.4, age: 0, life, caught: 0, total: n, hue: 0.4, state: 0, out: !!o.out, ghost: !!o.ghost } }],
    ...Array.from({ length: n }, (_, i) => [t + first + ((real - first) * i) / n, { type: 'catch', pos: P(x), at: P(x), n: i + 1, hue: 0.4, kind: 'kin' }]),
    ...(n ? [[t + real, { type: 'gather', pos: P(x), n, gain: n, chain, hue: (ids * 0.37) % 1, out: !!o.out }]] : [])];
};
const go = (act, more = {}) => [[1, { type: 'phase', phase: 'play' }], [1, { set: { phase: 'play', act, ...more } }]];
const flow = (from, to, sizes, chained, gap = 1.5) => { const o = []; let t = from, c = 0, i = 0; while (t < to) { c = chained ? c + 1 : 1; o.push(...loop(t, sizes[i % sizes.length], c, 5 * Math.sin(i * 1.7), { fly: i % 4 === 3 })); t += gap * (0.8 + 0.4 * ((i * 0.618) % 1)); i++; } return o; };
const one = (t, type, more = {}) => [t, { type, pos: P(2), ...more }];
const BEDS = [['lesson, 1', { act: 0, you: 1 }], ['act 1, 4', { act: 1, you: 4 }], ['act 2, 15', { act: 2, you: 15 }], ['act 3, 35', { act: 3, you: 35 }], ['act 4, 90', { act: 4, you: 90 }], ['act 4, 1', { act: 4, you: 1 }], ['act 2, 15, chain 4', { act: 2, you: 15, chain: 4 }], ['chain 9', { act: 2, you: 15, chain: 9 }], ['chain broken', { act: 2, you: 15 }], ['full', { act: 2, you: 15, full: 1 }], ['choosing', { act: 2, you: 15, choosing: true }], ['act 5', { act: 5, you: 90 }]];
const burns = (t, n, gap = 0.25) => Array.from({ length: n }, (_, i) => one(t + i * gap * (0.8 + 0.4 * ((i * 0.618) % 1)), 'burn', { n: i + 1, gain: 1, hue: 0.4, kind: i % 6 === 5 ? 'heavy' : 'kin' }));
const along = (a, b, dt, f) => Array.from({ length: Math.round((b - a) / dt) }, (_, i) => [a + i * dt, { set: f(a + i * dt) }]);
const head = (x) => ({ pos: { x, y: 0 }, vel: { x: 0, y: 0 }, hue: 0 }), body = (pos, o = {}) => ({ id: 1, kind: 'kin', pos, vel: { x: 0, y: 0 }, hue: 0, born: 1, stun: 0, held: false, falling: -1, tell: 0, aim: P(1), dart: false, mate: -1, lean: 0, gift: null, worth: 1, was: false, seen: 1, ...o });
/** speed of time: [from second, value], sudden as a hand is */
const moves = (list, a, b) => along(a, b, 0.05, (t) => { const f = list.filter(([s]) => s <= t).at(-1)?.[1] ?? 1; return { flow: f, slow: f }; });
const crowd = (n, near, held = 0) => Array.from({ length: n }, (_, i) => body({ x: Math.max(-9, 5 - near - (i % 4) * 0.7), y: ((i * 1.7) % 6) - 3 }, { id: i + 1, held: i < held }));
const eat = (t, n) => [...loop(t, n, 1)].filter(([, x]) => !['snap', 'enter'].includes(x.type));
const phase = (t, p, lives) => [t, { type: 'phase', phase: p, lives }];
const scenarios = {
  blaze: { sec: 34, script: [...go(2, { you: 12 }), ...loop(5, 3, 1), one(5.31, 'blaze', { time: 1.2 }), ...burns(5.6, 4), ...loop(11, 7, 2), one(11.4, 'blaze', { time: 2 }), ...burns(11.7, 8), ...loop(17, 4, 1), one(17.33, 'blaze', { time: 1.4 }), one(18.5, 'blaze', { time: 1.8 }), ...burns(17.8, 8, 0.3), ...loop(24, 3, 1), one(24.31, 'blaze', { time: 2.6 })] },
  broken: { sec: 40, script: [...go(3, { you: 40 }), ...flow(3, 8, [1, 2], true), one(10, 'hurt', { lost: 39 }), ...[[1.1, 6], [1.3, 6], [1.5, 6], [2.1, 1], [2.3, 3], [2.5, 7]].map(([d, n]) => one(10 + d, 'pick', { n, hue: 0 })), ...[4, 4.05, 4.12, 4.22, 4.3].map((d) => one(10 + d, 'forget', { hue: 0 })), one(17, 'hurt', { lost: 20 }), one(18, 'pick', { n: 1, hue: 0 }), ...[0, 0.5, 1.1].map((d) => one(21 + d, 'forget', { hue: 0 })),
    ...[0, 0.3, 0.9].flatMap((d) => [one(24 + d, 'spark', { from: P(-2), hue: 0 }), one(24.25 + d, 'catch', { at: P(0), n: 1, hue: 0, kind: 'kin' })]), ...[0, 0.4, 0.7].flatMap((d) => [one(26 + d, 'thorn', { hue: 0 }), one(26.05 + d, 'catch', { at: P(0), n: 1, hue: 0, kind: 'kin' })]), ...loop(33, 7, 1), one(33.4, 'heal', { lives: 2 })] },
  breath: { sec: 44, script: [...go(3, { you: 1, lives: 1 }), ...flow(3, 6, [1], true), one(8, 'hurt', { lost: 0 }), phase(8, 'down'), ...loop(10.2, 2, 1), phase(10.49, 'play', 1), one(10.49, 'saved'), one(10.49, 'blaze', { time: 2 }), ...loop(15, 1, 1), one(18, 'hurt', { lost: 0 }), phase(18, 'down'), phase(21.2, 'over'), [32, { set: { act: 0, you: 1 } }], phase(32, 'play', 3), [35, { set: { lives: 1 } }], one(36, 'hurt', { lost: 0 }), phase(36, 'down'), phase(39.2, 'over'), phase(39.8, 'play', 3)] },
  savedbig: { sec: 16, script: [...go(3, { you: 5, lives: 1 }), one(5, 'hurt', { lost: 0 }), phase(5, 'down'), ...loop(7.2, 7, 1), phase(7.594, 'play', 1), one(7.594, 'saved'), one(7.594, 'blaze', { time: 2 }), one(7.594, 'heal', { lives: 2 }), ...burns(8, 6)] },
  // the levels
  night: { sec: 46, script: [...go(2, { you: 12, level: 1 }), ...loop(6, 1, 1), ...loop(12, 4, 1), ...loop(20, 8, 1), ...along(26, 40, 0.1, (t) => ({ bodies: [body(P(t < 31 ? 6 - (t - 26) : 1 + 0.2 * (t - 31)), { seen: 0.1 }), body({ x: t < 36 ? -9 : -2, y: 1 }, { seen: 0 })] })), [40, { set: { bodies: [] } }]] },
  well: { sec: 40, script: [...go(2, { you: 12, level: 2, well: { pos: P(0), r: 0.7, pull: 1 }, head: head(8) }), ...along(4, 14, 0.1, (t) => ({ head: head(8 - 0.72 * (t - 4)) })), ...along(14, 18, 0.1, (t) => ({ head: head(0.9 + 1.5 * (t - 14)) })), ...loop(20, 3, 1), one(26, 'fall'), one(26, 'hurt', { lost: 12 }), [26.1, { set: { head: head(4), lives: 1 } }], one(33, 'fall'), one(33, 'hurt', { lost: 0 }), phase(33, 'down'), phase(36.2, 'over')] },
  other: { sec: 64, script: [...go(2, { you: 12, level: 3 }), ...along(4, 60, 0.05, (t) => { const d = t < 10 ? 9 : t < 30 ? 2.5 : 4; return { bodies: t < 52 ? [body(P(d), { id: 99, kind: 'other' })] : [], others: t < 52 ? [{ id: 99, line: [], lineLen: 5, hue: 0.7, beads: 3, rings: 2, most: 2, after: 'you', fly: -1, tell: t > 14 && t < 14.6 ? (t - 14) / 0.9 : t > 18 && t < 18.9 ? (t - 18) / 0.9 : 0 }] : [] }; }), one(14, 'circle', { id: 99 }), one(18, 'circle', { id: 99 }), one(18.95, 'circled', { poly: [] }), one(18.95, 'hurt', { lost: 11 }), one(24, 'steal', { n: 2, hue: 0.7 }), one(26, 'steal', { n: 5, hue: 0.7 }), one(30, 'slice', { lost: 4, hue: 0.7 }), one(33, 'slice', { lost: 12, hue: 0.7 }), one(38, 'ring', { left: 1, hue: 0.7 }), one(38, 'gather', { n: 3, gain: 9, chain: 2, hue: 0.7, out: false }), one(45, 'ring', { left: 2, hue: 0.7 }), one(45, 'gather', { n: 3, gain: 5, chain: 1, hue: 0.7, out: false }), ...loop(52, 1, 1).map((q) => (q[1].type === 'catch' ? [q[0], { ...q[1], kind: 'other' }] : q))] },
  edge: { sec: 60, script: [...go(2, { you: 12, level: 4, tile: { x: 23.4, y: 13 }, zoom: 1.3 }), ...loop(14, 1, 1), ...loop(17, 2, 2), ...loop(20, 4, 3), ...loop(23, 6, 4), one(30, 'round', { way: { x: 23.4, y: 0 }, line: [] }), ...loop(30, 5, 1, 1, { fly: 0.02 }), one(38, 'round', { way: { x: -23.4, y: 0 }, line: [] }), [44, { set: { act: 4, you: 40 } }], ...loop(50, 1, 1)] },
  still: { sec: 60, script: [...go(2, { you: 12, level: 5 }), ...moves([[2, 1], [9, 0.015], [13, 1], [16, 0.015], [16.4, 1], [18, 0.4], [20, 0.015], [28, 1], [33, 1], [40, 0.015], [40.5, 1], [41, 0.015], [41.5, 1], [42, 0.015], [42.5, 1], [43, 0.015], [43.5, 1]], 2, 52), one(33, 'rewind', { on: true }), [33, { set: { back: 1 } }], one(37.5, 'rewind', { on: false }), [37.5, { set: { back: 0 } }], ...loop(30, 3, 1), ...loop(46, 6, 1), one(50, 'hurt', { lost: 8 })] },
  dark: { sec: 78, script: [...go(2, { you: 5, level: 8, will: { pos: P(0), ready: 1, burst: 0 }, bodies: crowd(12, 9) }), ...along(4, 60, 0.1, (t) => ({ head: head(t < 16 ? 6 - 0.2 * (t - 4) : 5), bodies: crowd(t < 24 ? 12 : t < 26 ? 9 : t < 28 ? 4 : t < 52 ? 11 : 2, t < 10 ? 9 : t < 16 ? 1 : t < 40 ? 4 : 2, t > 18 && t < 21 ? 5 : 0) })), one(8, 'scatter'), one(21, 'scatter'), one(23.6, 'snap', { from: P(3), to: P(1), count: 3 }), ...eat(24, 3), ...eat(26, 5), ...['forget', 'forget', 'forget'].map((q, i) => one(30 + i * 0.4, q, { hue: 0 })), one(34, 'hurt', { lost: 7 }), one(38, 'hurt', { lost: 3 }), one(42, 'passed', { hue: 0.3, left: 2 }), one(50, 'blaze', { time: 2 }), ...[0, 1, 2, 3].map((i) => one(50.3 + i * 0.3, 'burn', { n: i + 1, gain: 1, hue: 0, kind: 'kin' })), one(56, 'passed', { hue: 0.3, left: 0 }), [60, { set: { act: 5, bodies: crowd(9, 3) } }], one(70, 'last'), ...along(70, 75, 0.05, (t) => ({ one: (t - 70) / 5 })), phase(75, 'end')] },
  scale: { sec: 84, script: [...go(0, { you: 1, level: 7, reach: 7.5 }), ...along(2, 76, 0.05, (t) => ({ scale: Math.max(0, Math.min(5.9, (t - 6) / 11)), act: Math.max(0, Math.min(4, Math.floor((t - 6) / 11))) })), ...Array.from({ length: 30 }, (_, i) => one(3 + i * 0.1, 'dust', { hue: 0 })), ...[8, 14, 20, 26, 32, 38, 44, 50, 56].map((t, i) => one(t, 'swell', { by: i === 5 ? -0.6 : 0.4 + 0.1 * i })), ...loop(8, 2, 1), ...loop(20, 4, 2), ...loop(44, 6, 1), one(38, 'hurt', { lost: 5 }), ...along(46, 60, 0.1, (t) => ({ bodies: [body(P(9 - 0.5 * (t - 46)), { size: 5, kind: 'heavy' })] })), [60, { set: { bodies: [] } }]] },
  edgeend: { sec: 24, script: [...go(4, { you: 60, level: 4 }), [3, { set: { act: 5 } }], one(5, 'round', { way: { x: 23, y: 0 }, line: [] }), one(5, 'last'), ...along(5, 12, 0.05, (t) => ({ one: (t - 5) / 7 })), phase(12, 'end')] },
  stillend: { sec: 34, script: [...go(4, { you: 60, level: 5 }), [3, { set: { act: 5 } }], ...moves([[2, 1], [6, 0.015], [34, 0.015]], 2, 30), ...along(8, 9.5, 0.05, (t) => ({ one: (t - 8) / 8 })), ...along(9.5, 12, 0.05, () => ({ one: 0, flow: 1 })), ...along(13, 21, 0.05, (t) => ({ one: (t - 13) / 8 })), one(13, 'last'), phase(21, 'end')] },
  scaleend: { sec: 26, script: [...go(4, { you: 60, level: 7, scale: 5.4 }), [3, { set: { act: 5, scale: 5.6 } }], one(7, 'last'), ...along(7, 14, 0.05, (t) => ({ one: (t - 7) / 7 })), phase(14, 'end')] },
  ...Object.fromEntries([1, 2, 3].flatMap((level) => [['bed' + level, { sec: 60, script: [[0, { set: { level } }], ...go(0, { level, you: 3 }).map(([t, q]) => [t + 8, q]), ...[1, 2, 3, 4].map((act) => [9 + act * 10, { set: { act, you: 3 + act * 14 } }])] }],
    ['end' + level, { sec: 24, script: [...go(4, { level, you: 60 }), [3, { set: { act: 5 } }], one(5, 'last'), ...along(5, 12, 0.05, (t) => ({ one: (t - 5) / 7 })), phase(12, 'end'), one(12.1, 'open', { index: level + 1 })] }]])),
  titles: { sec: 70, script: [1, 2, 3, 4, 5, 6, 7, 0].flatMap((level, i) => [[4 + i * 8, { set: { level } }], one(4 + i * 8, 'level', { index: level })]) },
  lonely: { sec: 70, script: go(2, { you: 15, lives: 1 }) },
  events: { sec: 60, script: [...go(1), one(3, 'enter', { count: 1 }), one(3.4, 'enter', { count: 2 }), [5, { type: 'snap', from: P(-3), to: P(3), count: 0 }], ...loop(5.1, 0, 0), ...loop(8, 1, 1), ...loop(11, 2, 2), ...loop(14, 3, 1), ...loop(17, 5, 1), ...loop(21, 8, 2), [25, { type: 'pair', a: P(-2), b: P(2) }], one(27, 'cut', { lost: 5 }), one(29, 'hurt', { lost: 6 }),
    ...Array.from({ length: 6 }, (_, i) => one(31 + i * 0.16, 'pick', { hue: 0, n: 1 })), one(33.5, 'tell'), one(34.35, 'dart'), one(35, 'spawn', { kind: 'kin' }), [36.5, { set: { danger: 1 } }], [38.5, { set: { danger: 0, slow: 0.35 } }], [39.1, { set: { slow: 1 } }], [41, { set: { full: 1 } }], one(41, 'full'), [45, { set: { full: 0 } }],
    [46, { set: { choosing: true } }], one(46, 'offer'), ...['long', 'quick', 'elsewhere'].map((gift, i) => one(50 + i * 2, 'gift', { gift })), [50, { set: { choosing: false } }], [56, { type: 'pause', on: true }], [58.5, { type: 'pause', on: false }]] },
  small: { sec: 96, script: [...go(2, { you: 20 }), ...flow(4, 94, [1], true)] },
  smallbroken: { sec: 96, script: [...go(2, { you: 20 }), ...flow(4, 94, [1], false)] },
  rest: { sec: 96, script: go(2, { you: 20 }) },
  streak: { sec: 40, script: [...go(2, { you: 8 }), ...flow(5, 28, [1, 2, 1, 3, 1, 2], true, 1.9), [31.5, { set: { chain: 0 } }]] },
  flow: { sec: 60, script: [...go(3, { you: 25 }), ...flow(4, 58, [2, 1, 3, 1, 5, 2, 4, 1, 7, 1, 2, 3, 6, 2, 12], true, 2.1)] },
  out: { sec: 24, script: [...go(4, { you: 30, full: 1 }), ...flow(3, 7, [1, 2], true), ...loop(10, 22, 1, 1, { out: true }), ...loop(18, 14, 1, -1, { out: true })] },
  crowd: { sec: 14, script: [...go(4, { you: 90, chain: 9, full: 1 }), ...Array.from({ length: 160 }, (_, i) => one(3 + i * 0.012, ['enter', 'catch', 'dart', 'spawn', 'tell', 'hurt', 'pick', 'cut', 'full', 'catch'][i % 10], { count: i % 13, n: (i % 14) + 1, lost: 4, hue: 0, kind: 'swift' })), ...[6, 6.05, 6.1, 6.5, 6.7, 7, 7.02].flatMap((t, i) => loop(t, [5, 3, 1, 9, 12, 20, 6][i], 5 + i, i - 3, { ghost: i % 2 === 1 }))] },
  beds: { sec: 122, script: [...go(0), ...BEDS.map(([, set], i) => [2 + i * 10, { set: { chain: 0, slow: 1, danger: 0, full: 0, choosing: false, ...set } }])] },
  union: { sec: 22, from: 5, union: true },
  ...Object.fromEntries([1, 2, 3].flatMap((level) => [['union' + level, { sec: 26, from: 5, level, union: true }], ...[1, 3, 4].map((m) => [`real${level}${m}`, { sec: 45, from: m, level, seed: 4 + m }])])),
  ...Object.fromEntries([4, 5, 6, 7, 8].flatMap((level) => [['union' + level, { sec: 45, from: 5, level }], ...(level === 6 ? [0, 1, 2] : [0, 1, 2, 3, 4]).map((m) => [`real${level}${m}`, { sec: 45, from: m, level, seed: 4 + m }])])),
  next: { sec: 40, from: 5, level: 0, union: true, next: 24 }, nextwell: { sec: 40, from: 5, level: 1, union: true, next: 24 },
  bed: { sec: 40, from: 3, solo: true },
  ...Object.fromEntries([0, 1, 2, 3, 4].map((m) => ['play' + m, { sec: 40, from: m }])),
  ...Object.fromEntries(['big', 'small', 'slow', 'mash', 'still'].map((style, i) => ['as-' + style, { sec: 60, from: 1 + (i % 4), style, seed: 3 + i }])),
  whole: { sec: 170, from: 0, style: 'plain', seed: 2 },
};
const cache = homedir() + '/Library/Caches/ms-playwright/', shell = readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort().map((d) => `${cache}${d}/chrome-headless-shell-mac-arm64/chrome-headless-shell`).filter(existsSync).at(-1);
const browser = await chromium.launch({ headless: true, executablePath: shell }); setTimeout(() => { console.log('too slow, stopped'); process.exit(1); }, 58000).unref();
try {
  const want = process.argv.slice(2), names = Object.keys(scenarios).filter((k) => (want.length ? want.includes(k) : k !== 'whole' && !/^(real|bed|end|union)\d|^(night|well|other|titles|next|nextwell|edge|still|dark|scale|edgeend|stillend|scaleend)$/.test(k)));
  await Promise.all(names.map(async (name) => {
    const page = await browser.newPage(); await page.setContent('<!doctype html>'); await page.addScriptTag({ content: js });
    const r = await page.evaluate(`(${render})(${JSON.stringify({ ...scenarios[name], only: process.env.ONLY ?? '' })})`), b = Buffer.from(r.pcm, 'base64'), pcm = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), m = measure(pcm);
    if (process.env.STAND) { const half = async (only) => { const p2 = await browser.newPage(); await p2.setContent('<!doctype html>'); await p2.addScriptTag({ content: js }); const q = await p2.evaluate(`(${render})(${JSON.stringify({ ...scenarios[name], only })})`), z = Buffer.from(q.pcm, 'base64'); await p2.close(); return new Int16Array(z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength)); }, [rest, bed] = [await half('rest'), await half('bed')];
      for (const w of process.env.STAND.split(',')) { const [a, b] = w.split('-').map(Number); console.log(`${name} ${w} s: ${stands(rest, bed, a, b)}`); } await page.close(); return; }
    writeFileSync(`${out}outside-${name}.wav`, wav(pcm));
    const count = {}; for (const [, k] of r.log) count[k] = (count[k] ?? 0) + 1;
    // a whip is bright on purpose: what sounds like a jump within 60 ms of one is counted apart
    const whips = r.log.filter((x) => ['snap', 'close', 'gather', 'slice', 'circled'].includes(x[1])).map((x) => x[0]), bad = r.clicks.filter(([t]) => !whips.some((w) => t >= w - 0.01 && t < w + 0.06));
    console.log(`\n${name}: ${m.lufs.toFixed(1)} LUFS, peak ${m.peak.toFixed(1)} dBFS, clicks ${bad.length} + ${r.clicks.length - bad.length} at whips + ${r.kinks} limiter bends (planted found: ${r.proof}) ${JSON.stringify(bad.slice(0, 5))}, voices max ${r.maxV} left ${r.left} stolen ${r.stolen}, js ${r.ms.toFixed(2)} ms/frame worst ${r.worst.toFixed(1)}${r.errs.length ? ' ERRORS ' + r.errs.join(' | ') : ''}\n  each 2 s: ${m.sec.join(' ')} | ${JSON.stringify(count)} ends ${r.end}`);
    if (name === 'events' || process.env.LOG) for (const [t, k, n] of r.log.filter((x) => !['enter', 'catch', 'spawn', 'phase', 'text', 'close'].includes(x[1])).slice(0, 60)) console.log(`  ${t.toFixed(2)} ${k} ${n}: peak ${m.top(t, t + 0.08)} before ${m.at(t - 0.3, t)} | 0-80 ms ${m.at(t, t + 0.08)} | -300 ${m.at(t + 0.08, t + 0.3)} | -900 ${m.at(t + 0.3, t + 0.9)} | -2 s ${m.at(t + 0.9, t + 2)}`);
    if (name === 'beds') BEDS.forEach(([label], i) => console.log(`  ${label}: ${m.at(5 + i * 10, 12 + i * 10)} LUFS, middle of the spectrum ${m.bright(5 + i * 10, 12 + i * 10)} Hz`));
    for (const w of (process.env.EACH ?? '').split(',').filter(Boolean)) { const [a, b] = w.split('-').map(Number); console.log(`  each 0.1 s from ${a}: ` + Array.from({ length: Math.round((b - a) * 10) }, (_, i) => Math.round(m.at(a + i * 0.1, a + i * 0.1 + 0.1))).join(' ') + ` | middle of the spectrum each 0.25 s ` + Array.from({ length: Math.round((b - a) * 4) }, (_, i) => m.bright(a + i * 0.25, a + i * 0.25 + 0.25)).join(' ')); }
    if (process.env.NOTES) { const [a, b] = process.env.NOTES.split('-').map(Number), all = [...r.log.map(([t, k, n]) => [t, `-- ${k} ${n}`]), ...r.notes].sort((x, y) => x[0] - y[0]); for (const [t, x] of all) if (t >= a && t < b) console.log(`  ${t.toFixed(3)} ${x}`); }
    for (const [t, , n] of r.log.filter((x) => x[1] === 'gather' && /out/.test(x[2]))) console.log(`  inside out n=${n} at ${t}: ` + Array.from({ length: 34 }, (_, i) => Math.round(m.at(t - 1.4 + i * 0.1, t - 1.3 + i * 0.1))).join(' '));
    await page.close();
  }));
} finally { await browser.close(); }
