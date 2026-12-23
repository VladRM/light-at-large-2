/**
 * Listening by measurement: renders the score offline in headless Chromium with a small imitation of the game,
 * writes WAVs and spectrograms to shots/audio/ and prints loudness, peaks, balance, clicks, voices and cost.
 *   node scripts/listen.mjs [scenario ...]
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const root = new URL('..', import.meta.url).pathname;
const out = root + 'shots/audio/';
mkdirSync(out, { recursive: true });

const bundle = await build({
  stdin: { contents: `export * from './src/audio/Audio'; export * from './src/audio/harmony'; export * from './src/audio/voices';`, resolveDir: root, loader: 'ts' },
  bundle: true, format: 'iife', globalName: 'A', write: false, target: 'es2022',
});

// ---- the imitation of the game (runs in the page)
function simulate({ segments, tail = 3, seed = 1, solo = '' }) {
  const SR = 48000, FPS = 60, BPS = 96 / 60;
  let rnd = seed * 7919; const R = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  // seeds of our own, so that the core may change freely: [beat, note, x, kind, span, rose]
  const mk = (rows) => rows.map(([beat, note, x, kind = 'spark', span = 1, rose = false], id) => ({ id, kind, beat, note, span, rose, path: [{ x, y: 0 }] }));
  const CH = [
    mk([[4, 4, 4], [6, 7, 0], [8, 5, -4], [10, 9, 0], [11.5, 7, 3, 'arc', 4]]),
    mk([[4, 7, 7], [4, 0, -7], [6, 8, 5], [6, 4, -5], [8, 9, 1], [8, 5, -1], [10, 11, -3], [10, 7, 3], [12, 9, -6], [12, 4, 6], [14, 12, -3], [14, 8, 3], [15, 14, 0]]),
    mk([[4, 0, -6], [4, 4, 6], [5, 2, -6, 'arc', 4], [5, 4, 6, 'arc', 4], [10, 5, -6, 'arc', 4], [10, 7, 6, 'arc', 4], [6, 8, 2, 'knot', 2], [8, 4, -2, 'knot', 2], [12, 9, 1, 'knot', 2]]),
    mk([[2, 9, 6, 'spark', 1, true], [3, 4, -5], [3.5, 8, 5, 'spark', 1, true], [4.5, 5, 0], [5, 7, -2, 'spark', 1, true], [6, 4, 4], [7, 9, -2, 'spark', 1, true], [7, 7, 2], [9, 9, 5, 'arc', 4, true], [9, 4, -5, 'arc', 4], [15, 7, 0]]),
  ];
  CH[4] = CH[3].map((s) => ({ ...s, beat: 16 - s.beat - s.span }));
  let uid = 0; // VI: rings of every life, spread over the round
  CH[5] = CH.slice(0, 4).flatMap((c) => c.filter((_, i) => i % 2 === 0)).map((s) => ({ ...s, kind: 'spark', id: uid++ }));
  const total = segments.reduce((a, s) => a + s.sec, 0) + tail;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * SR), SR);
  const score = new A.Score(ctx);
  if (solo === 'bed') score.bus.notes.disconnect(); else if (solo === 'only bed') { score.bus.mine.disconnect(); score.bus.echo.disconnect(); }
  else if (solo === 'only you' || solo === 'only echo') { score.bus.bed.disconnect(); score.bedWet.disconnect(); score.bus[solo === 'only you' ? 'echo' : 'mine'].disconnect(); }
  if (solo.startsWith('only')) for (const d of score.dynamics) d.ratio.value = 1; // groups are compared before the compressor
  if (solo === 'notes') { score.bus.bed.disconnect(); score.bedWet.disconnect(); }
  const view = { phase: 'title', chamber: 0, time: 0, beat: 0, reversed: false, round: 0, lights: [], threads: [], seeds: [], lives: [], allLives: [], target: { x: 0, y: 0 }, phaseT: 0, flow: 0, layer: 0, tilt: 0, unfold: 0, white: 0, done: 0, total: 0 };
  let t = 0, seg = -1, left = 0, cur = null, plan = [], maxVoices = 0, cost = 0, worst = 0, frames = 0, count = 0, motes = 0;
  const steps = [], st = score.step.bind(score); score.step = (i) => { steps.push([+score.timeOf(i / 4).toFixed(3), ((i % 64) + 64) % 64]); st(i); };
  let mineAt = 0.4, chain = 0, sid = 100, flock = 0; const echoAt = []; // stars: seconds until the next one
  const run = []; let wasBack = false; // when time ran back and when it went on
  const hits = []; const lag = []; let prevPhase = '', paused = false;
  const enter = () => {
    cur = segments[++seg]; if (!cur) return;
    left = cur.sec;
    if (cur.beat !== undefined) view.beat = cur.beat;
    view.reversed = !!cur.reversed; view.chamber = cur.chamber ?? view.chamber; view.phase = cur.phase ?? 'play';
    const seeds = cur.pair ? [[-7, 0], [7, 4]].map(([x, note], id) => ({ id, kind: 'spark', beat: 6, span: 1, path: [{ x, y: 0 }], note })) : CH[view.chamber], L = cur.lives ?? 0;
    view.lights = [...Array.from({ length: L }, (_, h) => ({ hue: h, alpha: 1 })), { hue: -2, alpha: 1 }];
    plan = cur.bare || view.phase === 'end' || view.phase === 'title' ? [] : seeds.map((s, i) => {
      const all = view.phase === 'perform' || view.phase === 'finale' || view.chamber === 5, who = all ? i % Math.max(1, L) : i % (L + 1), echo = all || who < L;
      return { s, echo, hue: s.rose && view.chamber === 3 ? -1 : echo ? who : view.lights.at(-1).hue, at: s.kind === 'arc' ? s.beat + s.span : s.kind === 'knot' ? s.beat + s.span / 2 + 0.3 * (R() - 0.5) : s.beat + (i % 3 === 2 ? (i % 5) * 0.11 : 0), skip: !echo && cur.miss && i % 2 };
    });
    view.seeds = seeds.map((s, i) => ({ seed: s, pos: s.path[0], owner: plan[i]?.echo ? plan[i].hue : null, rungBy: null }));
    view.total = seeds.length; view.done = cur.done ?? 0;
  };
  const ev = (e) => { const a = performance.now(); score.onEvent(e); cost += performance.now() - a; count++; };
  enter(); let next = 0;
  const frame = () => {
    const dt = (1 / FPS) * (0.8 + 0.4 * R()); // uneven frames
    const cdt = Math.max(dt, ctx.currentTime - t); t = ctx.currentTime;
    if (cur) {
      left -= cdt;
      if (left <= 0) { enter(); }
    }
    if (cur) {
      const b0 = view.beat, sp = cur.speed ?? 1;
      if (cur.phase !== 'end' && cur.phase !== 'title' && !cur.hold && !cur.rewind) view.beat += cdt * BPS * sp;
      if (cur.rewind) { if (!cur.sent) { cur.sent = true; cur.b = view.beat; if (!cur.quiet) ev({ type: 'rewind', seconds: cur.rewind }); run.push(+ctx.currentTime.toFixed(3)); } const q = 1 - left / cur.sec; view.rewind = q; view.beat = Math.max(0, cur.b * (1 - q * q * (3 - 2 * q))); }
      let wrapped = false; if (view.beat >= 16) { view.beat -= 16; wrapped = true; view.round++; }
      if (cur.phase === 'finale') { view.phaseT = 1 - left / cur.sec; const T = view.phaseT * cur.sec, u = (a, b) => Math.min(1, Math.max(0, (T - a) / (b - a))); view.unfold = u(12, 21); view.galaxy = u(23, 33); view.far = u(33, 42); }
      if (!!cur.pause !== paused) { paused = !!cur.pause; ev({ type: 'pause', on: paused }); }
      if (prevPhase !== view.phase) { ev({ type: 'phase', phase: view.phase }); prevPhase = view.phase; }
      if (sp > 0 && !cur.rewind) for (const p of plan) {
        const hit = (b) => (wrapped ? b >= b0 || b < view.beat : b >= b0 && b < view.beat);
        if (p.skip) { if (hit(p.s.beat + 0.6)) ev({ type: 'miss', seed: p.s, pos: p.s.path[0] }); continue; }
        if (hit(p.at)) { hits.push([ctx.currentTime, p.echo]); ev({ type: 'ring', seed: p.s, pos: p.s.path[0], hue: p.hue, beat: p.at, echo: p.echo, by: 0 }); if (!p.echo) view.done++; }
        if (p.s.kind === 'arc') for (let k = 1; k <= p.s.span * 2; k++) if (hit(p.s.beat + k / 2)) ev({ type: 'ride', seed: p.s, pos: p.s.path[0], hue: p.hue, step: k, echo: p.echo });
      }
      view.layer = cur.layer ?? 0; const wantFlow = cur.flow ?? 0; view.flow += (wantFlow - view.flow) * Math.min(1, cdt * 1.2);
      if (cur.opens && !cur.opened) { cur.opened = true; ev({ type: 'layer', layer: view.layer }); }
      const at = (x) => ({ x, y: 0 }), star = (id) => ({ id, kind: 'star', beat: 0, span: 0, note: id % 10, path: [at(0)] });
      if (cur.stars) {
        mineAt -= cdt;
        if (mineAt <= 0) {
          chain++; sid++; const x = 7 * Math.sin(sid * 0.7), off = sid % 9 === 0;
          ev({ type: 'leap', from: at(7 * Math.sin((sid - 1) * 0.7)), to: at(x), hit: sid % 11 !== 0, offSelf: off });
          if (sid % 11) { hits.push([ctx.currentTime, false]); ev({ type: 'star', seed: star(sid), pos: at(x), hue: -2, beat: view.beat, echo: false, chain }); }
          mineAt = (0.8 + 0.4 * R()) / cur.stars;
        }
        for (let h = 0; h < (cur.lives ?? 0); h++) {
          echoAt[h] = (echoAt[h] ?? 0.3 + h * 0.13) - cdt;
          if (echoAt[h] <= 0) { sid++; hits.push([ctx.currentTime, true]); ev({ type: 'star', seed: star(sid), pos: at(7 * Math.cos(sid * 0.9 + h)), hue: h, beat: view.beat, echo: true, chain: 1 + (sid >> 1) % 20 }); echoAt[h] = (0.7 + 0.6 * R()) / cur.stars; }
        }
      }
      for (const [n, when] of cur.cuts ?? []) { const into = cur.sec - left; for (let k = 0; k < n; k++) if (into >= when + k * 0.07 && into - cdt < when + k * 0.07) ev({ type: 'cut', seed: { ...star(k), kind: 'shade' }, pos: at(k - 3), echo: false }); }
      if (cur.hurt && !cur.ouch && left < cur.sec - cur.hurt) { cur.ouch = true; chain = 0; run.push(+ctx.currentTime.toFixed(3)); ev({ type: 'hurt', pos: at(2) }); }
      if (cur.motes && R() < cur.motes * cdt) ev({ type: 'mote', pos: { x: R() * 16 - 8, y: 0 }, index: motes++ });
      if (cur.complete && !cur.fired && left < cur.sec - cur.complete) { cur.fired = true; ev({ type: 'complete', chamber: view.chamber }); }
    }
    if (wasBack && !cur?.rewind) run.push(+ctx.currentTime.toFixed(3)); wasBack = !!cur?.rewind;
    const a = performance.now(); score.update(view, cdt); const c = performance.now() - a;
    cost += c; frames++; if (frames > 5) worst = Math.max(worst, c);
    maxVoices = Math.max(maxVoices, score.stats.voices);
    if (cur && view.phase === 'play' && !cur.speed && !cur.rewind && !cur?.hold && score.stats.stopped === false) { let e = score.beatNow() - view.beat; if (e > 8) e -= 16; if (e < -8) e += 16; lag.push(Math.abs(e) * 750); }
    next = ctx.currentTime + dt;
    if (next < total - 0.05) ctx.suspend(next).then(() => { frame(); ctx.resume(); });
  };
  ctx.suspend(0).then(() => { frame(); ctx.resume(); });
  const t0 = performance.now();
  return ctx.startRendering().then((buf) => {
    const wall = performance.now() - t0, end = score.stats;
    lag.sort((a, b) => a - b);
    const l = buf.getChannelData(0), r = buf.getChannelData(1), n = l.length;
    // spectrogram, 40 Hz – 16 kHz, log
    const W = 1500, H = 420, N = 4096, cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d'), im = g.createImageData(W, H);
    const re = new Float64Array(N), xi = new Float64Array(N);
    const fft = () => {
      for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [xi[i], xi[j]] = [xi[j], xi[i]]; } }
      for (let len = 2; len <= N; len <<= 1) { const w = (-2 * Math.PI) / len; for (let k = 0; k < len / 2; k++) { const c = Math.cos(w * k), s = Math.sin(w * k); for (let i = k; i < N; i += len) { const j = i + len / 2, a = re[j] * c - xi[j] * s, b = re[j] * s + xi[j] * c; re[j] = re[i] - a; xi[j] = xi[i] - b; re[i] += a; xi[i] += b; } } }
    };
    const bands = [[20, 80], [80, 250], [250, 800], [800, 2000], [2000, 6000], [6000, 16000]], sum = bands.map(() => 0);
    for (let x = 0; x < W; x++) {
      const at = Math.floor((x / W) * (n - N));
      for (let i = 0; i < N; i++) { re[i] = (l[at + i] + r[at + i]) * 0.5 * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); xi[i] = 0; }
      fft();
      const P = (k) => re[k] * re[k] + xi[k] * xi[k];
      for (let k = 1; k < N / 2; k++) { const f = (k * SR) / N, b = bands.findIndex(([a, z]) => f >= a && f < z); if (b >= 0) sum[b] += P(k); }
      for (let y = 0; y < H; y++) {
        const f = 40 * 400 ** (1 - y / H), k = (f * N) / SR, i0 = Math.floor(k), v = Math.max(P(i0), P(i0 + 1));
        const q = Math.min(1, Math.max(0, (10 * Math.log10(v / (N * N) * 16 + 1e-14) + 100) / 80)), o = 4 * (y * W + x);
        im.data[o] = 255 * q ** 1.4; im.data[o + 1] = 255 * q ** 2.4; im.data[o + 2] = 255 * Math.min(1, q * 0.8 + 0.08); im.data[o + 3] = 255;
      }
    }
    g.putImageData(im, 0, 0); g.fillStyle = '#fff'; g.font = '11px sans-serif';
    for (const f of [100, 440, 1000, 2000, 6000]) g.fillText(f, 2, H * (1 - Math.log(f / 40) / Math.log(400)));
    for (let s = 0; s < total; s += 3) g.fillRect((s / total) * W, H - (s % 12 ? 4 : 12), 1, 12);
    const all = sum.reduce((a, b) => a + b, 1e-20);
    const pcm = new Int16Array(n * 2); for (let i = 0; i < n; i++) { pcm[2 * i] = l[i] * 32767; pcm[2 * i + 1] = r[i] * 32767; }
    // clicks: a jump holds energy at every frequency, so the sixth difference (which all but erases
    // what lies under 6 kHz) leaps to 20 times the step. Counted from a step of 0.00025 (-72 dBFS); one is planted at 1 s in a copy as proof
    const clicks = [];
    const planted = l.slice(); for (let i = SR; i < SR * 1.01; i++) planted[i] += 0.0008;
    let proof = 0;
    for (const d of [l, r, planted]) { let e = 1e-6, last = -1; for (let i = 6; i < n; i++) { const q = Math.abs(d[i] - 6 * d[i - 1] + 15 * d[i - 2] - 20 * d[i - 3] + 15 * d[i - 4] - 6 * d[i - 5] + d[i - 6]); if (q > 0.005 && q > 12 * e && i - last > 480) { if (d === planted) proof++; else clicks.push([+(i / SR).toFixed(3), +q.toFixed(4)]); last = i; } e += (q - e) * 0.004; } }
    const u8 = new Uint8Array(pcm.buffer); let bin = ''; for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode(...u8.subarray(i, i + 32768));
    return { proof, hits, steps, run, pcm: btoa(bin), png: cv.toDataURL('image/png'), clicks, bands: sum.map((v) => +(10 * Math.log10(v / all + 1e-9)).toFixed(1)), maxVoices, left: end.voices, buffers: end.buffers, jsPerFrame: cost / frames, worst, load: wall / (total * 1000), lag95: lag[Math.floor(lag.length * 0.95)] ?? 0, events: count };
  });
}

// ---- loudness, BS.1770 with gating (48 kHz)
function loudness(pcm) {
  const n = pcm.length / 2, z = [];
  let peak = 0; const pw = new Float64Array(n);
  for (let ch = 0; ch < 2; ch++) {
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0;
    for (let i = 0; i < n; i++) {
      const x = pcm[2 * i + ch] / 32768; if (Math.abs(x) > peak) peak = Math.abs(x);
      const y = 1.53512485958697 * x - 2.69169618940638 * a1 + 1.19839281085285 * a2 + 1.69065929318241 * b1 - 0.73248077421585 * b2;
      a2 = a1; a1 = x;
      const w = y - 2 * b1 + b2 + 1.99004745483398 * c1 - 0.99007225036621 * c2;
      b2 = b1; b1 = y; c2 = c1; c1 = w; pw[i] += w * w;
    }
  }
  const win = (len, hop) => { const o = []; for (let i = 0; i + len <= n; i += hop) { let s = 0; for (let k = i; k < i + len; k++) s += pw[k]; o.push(s / len); } return o; };
  const L = (p) => -0.691 + 10 * Math.log10(p + 1e-12), mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  let m = win(19200, 4800).filter((p) => L(p) > -70); const gate = L(mean(m)) - 10; m = m.filter((p) => L(p) > gate);
  return { mean: L(pw.reduce((a, b) => a + b, 0) / n), lufs: L(mean(m)), peak: 20 * Math.log10(peak + 1e-9), st: win(144000, 144000).map((p) => Math.round(L(p))) };
}
function wav(pcm) {
  const h = Buffer.alloc(44); h.write('RIFF'); h.writeUInt32LE(36 + pcm.byteLength, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.byteLength, 40);
  return Buffer.concat([h, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)]);
}

const R = 10;
const scenarios = {
  title: { segments: [{ phase: 'title', sec: 15 }] },
  one: { segments: [{ chamber: 0, beat: 0, sec: R, motes: 1, complete: 11 }, { chamber: 0, phase: 'perform', lives: 1, sec: R }] },
  again: { segments: [{ chamber: 1, beat: 0, sec: R, miss: true }, { chamber: 1, lives: 1, sec: R, miss: true, done: 4 }, { chamber: 1, lives: 2, sec: R, done: 6, complete: 11 }, { chamber: 1, phase: 'perform', lives: 3, sec: R }] },
  between: { segments: [{ chamber: 2, beat: 0, lives: 1, sec: R, motes: 3 }, { chamber: 2, lives: 2, sec: R, motes: 3, done: 5, complete: 11 }, { chamber: 2, phase: 'perform', lives: 3, sec: R }] },
  someone: { segments: [{ chamber: 3, beat: 0, lives: 1, sec: R, motes: 2 }, { chamber: 3, lives: 2, sec: R, motes: 2, done: 5 }, { chamber: 4, beat: 0, reversed: true, lives: 3, sec: R, motes: 2, done: 3, complete: 11 }, { chamber: 4, phase: 'perform', beat: 0, lives: 3, sec: R }] },
  everyone: { segments: [{ chamber: 5, beat: 0, lives: 8, sec: R, motes: 3 }, { chamber: 5, phase: 'finale', lives: 8, sec: 44 }, { chamber: 5, phase: 'end', sec: 13 }] },
  chaos: { segments: [{ chamber: 1, beat: 0, lives: 2, sec: 5 }, { chamber: 1, lives: 2, sec: 2, hold: true, pause: true }, { chamber: 1, lives: 2, sec: 3, hold: true }, { chamber: 1, lives: 2, sec: 5 }, { chamber: 1, lives: 2, sec: 4, speed: 1.6 }, { chamber: 2, beat: 7, lives: 1, sec: 4 }, { chamber: 4, reversed: true, beat: 3, lives: 2, sec: 4 }, { chamber: 4, reversed: true, beat: 0, lives: 2, sec: 3 }, { chamber: 0, phase: 'title', beat: 0, sec: 5 }] },
  soloNotes: { solo: 'notes', segments: [{ chamber: 1, beat: 0, lives: 1, sec: R }, { chamber: 1, phase: 'perform', lives: 3, sec: R }] },
  soloBed: { solo: 'bed', segments: [{ chamber: 1, beat: 0, lives: 1, sec: R }, { chamber: 1, phase: 'perform', lives: 3, sec: R }] },
  stars: { segments: [{ chamber: 0, beat: 0, bare: true, stars: 2, flow: 0.4, sec: R }, { chamber: 0, bare: true, layer: 1, opens: true, stars: 3, flow: 1, lives: 1, sec: R }, { chamber: 0, bare: true, layer: 1, stars: 0.5, flow: 0, sec: 6, lives: 1 }] },
  dense: { segments: [{ chamber: 3, beat: 0, layer: 2, stars: 3.5, flow: 0.8, lives: 3, sec: R }, { chamber: 3, layer: 3, opens: true, stars: 4, flow: 1, lives: 4, sec: R, cuts: [[6, 3]] }, { chamber: 4, reversed: true, beat: 0, layer: 3, stars: 4, flow: 1, lives: 4, sec: R, cuts: [[4, 5]] }] },
  cuts: { segments: [{ chamber: 2, beat: 0, bare: true, lives: 1, flow: 0.2, sec: 14, cuts: [[1, 1.5], [3, 5], [8, 9]] }] },
  hurt: { segments: [{ chamber: 2, beat: 0, bare: true, lives: 1, stars: 3, flow: 0.8, sec: 5, hurt: 4 }, { chamber: 2, bare: true, lives: 1, stars: 2, flow: 0.1, sec: 6 }] },
  lesson: { segments: [{ chamber: 1, pair: true, beat: 0, lives: 0, sec: 6, miss: true }, { chamber: 1, pair: true, rewind: 1.6, sec: 1.6, lives: 0 }, { chamber: 1, pair: true, lives: 1, sec: 9, complete: 4.6 }] },
  lessonSlow: { segments: [{ chamber: 1, pair: true, beat: 0, lives: 0, sec: 6, miss: true }, { chamber: 1, pair: true, rewind: 1.6, sec: 2.3, lives: 0 }, { chamber: 1, pair: true, lives: 1, sec: 9, complete: 4.6 }] },
  lessonUnannounced: { segments: [{ chamber: 1, pair: true, beat: 0, lives: 0, sec: 6, miss: true }, { chamber: 1, pair: true, rewind: 1.6, sec: 1.6, lives: 0, quiet: true }, { chamber: 1, pair: true, lives: 1, sec: 9, complete: 4.6 }] },
  storm: { segments: [{ chamber: 5, beat: 0, lives: 12, sec: R, motes: 40, complete: 6 }, { chamber: 5, lives: 12, sec: R, motes: 40, speed: 2.5 }] },
};

// any headless shell already in the Playwright cache will do: nothing is downloaded
const cache = homedir() + '/Library/Caches/ms-playwright/';
const shell = existsSync(chromium.executablePath()) || !existsSync(cache) ? undefined : readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort()
  .map((d) => `${cache}${d}/chrome-headless-shell-mac-arm64/chrome-headless-shell`).filter(existsSync).at(-1);
const browser = await chromium.launch({ headless: true, executablePath: shell });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()));
  await page.setContent('<!doctype html><title>listen</title>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });

  // harmony: every degree against every other, against the pad and bass, and against what rings on from the chord before
  console.log('dissonance', JSON.stringify(await page.evaluate(() => {
    let pairs = 0, bad = [], low = 0;
    const sharp = (a, b) => { const d = Math.abs(a - b); return d === 1 || d % 12 === 1 || d === 6 || (d % 12 === 11 && d < 11); };
    for (let ch = 0; ch < 6; ch++) for (const rev of [false, true]) {
      const cs = A.chordsOf(ch, rev);
      cs.forEach((c, i) => {
        const prev = cs[(i + 3) % 4], P = [], Q = [];
        for (let d = -7; d <= 14; d++) { P.push(A.degreePitch(ch, c, d)); Q.push(A.degreePitch(ch, prev, d)); }
        for (let k = 1; k < P.length; k++) if (P[k] < P[k - 1]) bad.push(['contour', ch, c.name, k - 7]);
        for (const [nm, set] of [['self', P], ['pad', c.pad], ['ringing', Q], ['prevpad', prev.pad], ['bass', [c.bass]]])
          for (const a of P) for (const b of set) { pairs++; if (nm === 'bass' ? [1, 6].includes((((a - b) % 12) + 12) % 12) : sharp(a, b)) bad.push([nm, ch, c.name, a, b]); if (Math.abs(a - b) === 2 && Math.max(a, b) < 52) low++; }
      });
    }
    return { pairs, bad: bad.length, first: bad.slice(0, 6), lowSeconds: low };
  })));
  console.log('timbres (ms to render, peak, first ms above 30 % of peak)', JSON.stringify(await page.evaluate(() => ['you', ...A.ECHO_TIMBRES, 'rose', 'string', 'mote', 'soft'].map((t) => {
    A.renderNote(t, 60, 48000); const a = performance.now(); const b = A.renderNote(t, 66, 48000), ms = performance.now() - a; let p = 0; for (const x of b) p = Math.max(p, Math.abs(x));
    return [t, +ms.toFixed(1), +p.toFixed(2), +(b.findIndex((x) => Math.abs(x) > 0.3 * p) / 48).toFixed(1), +b.at(-1).toFixed(5)];
  }))));

  // loudest 400 ms after a hit, median over the hits: you, echoes, and the bed at the same moments (LUFS, before the compressor)
  const at = (pcm, from, to) => { let m = -99; for (let t = from; t <= to; t += 0.05) { const i = Math.round(Math.max(0, t) * 48000) * 2; m = Math.max(m, loudness(pcm.subarray(Math.max(0, i - 9600), i + 38400)).mean); } return m; };
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  const solo = async (sc, kind) => { const r = await page.evaluate(`(${simulate})(${JSON.stringify({ ...sc, solo: kind })})`); const b = Buffer.from(r.pcm, 'base64'); return { hits: r.hits, pcm: new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }; };
  for (let c = 0; c < 5; c++) for (const lives of c === 4 ? [3] : [0, 2]) {
    const sc = { segments: [{ chamber: c, beat: 0, reversed: c === 4, lives, done: 3, sec: 12 }] }, o = {};
    for (const [k, echo] of [['only you', false], ['only echo', true], ['only bed', false]]) {
      const r = await solo(sc, k), h = r.hits.filter((x) => x[1] === echo);
      o[k.slice(5)] = h.length ? med(h.map(([t]) => at(r.pcm, t, t + 0.25))) : NaN;
      o[k.slice(5) + 'All'] = loudness(r.pcm.subarray(0, 48000 * 20)).lufs;
    }
    console.log(`balance ${'I II III IV V'.split(' ')[c]}, ${lives} echoes: you ${o.you.toFixed(1)} | over bed ${(o.you - o.bed).toFixed(1)} dB | over echoes ${(o.you - o.echo).toFixed(1)} dB | whole round: over bed ${(o.youAll - o.bedAll).toFixed(1)} dB, over echoes ${(o.youAll - o.echoAll).toFixed(1)} dB`);
  }
  for (const lives of [1, 3]) {
    const sc = { segments: [{ chamber: 1, beat: 0, bare: true, stars: 3, flow: 0.7, lives, sec: 10 }] }, o = {};
    for (const k of ['only you', 'only echo', 'only bed']) o[k] = loudness((await solo(sc, k)).pcm.subarray(0, 48000 * 20)).lufs;
    console.log(`stars at 3/s, ${lives} echoes, whole round: over bed ${(o['only you'] - o['only bed']).toFixed(1)} dB, over echoes together ${(o['only you'] - o['only echo']).toFixed(1)} dB`);
  }
  const T = await page.evaluate(() => ['you', ...A.ECHO_TIMBRES, 'rose', 'string'].map((t) => [t, [54, 62, 69, 76, 83].map((m) => { const b = A.renderNote(t, m, 48000), o = []; for (let i = 0; i < 19200; i++) { const v = Math.round((b[i] ?? 0) * 32767); o.push(v, v); } return o; })]));
  const T0 = T[0][1].map((x) => loudness(Int16Array.from(x)).mean);
  console.log('timbre against yours, same level (dB, five pitches)', T.map(([t, x]) => `${t} ${x.map((y, i) => (loudness(Int16Array.from(y)).mean - T0[i]).toFixed(1)).join(' ')}`).join(' | '));

  const want = process.argv.slice(2);
  for (const [name, sc] of Object.entries(scenarios)) {
    if (want.length && !want.includes(name)) continue;
    const r = await page.evaluate(`(${simulate})(${JSON.stringify(sc)})`);
    const b = Buffer.from(r.pcm, 'base64'), pcm = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const l = loudness(pcm);
    writeFileSync(out + name + '.wav', wav(pcm)); writeFileSync(out + name + '.png', Buffer.from(r.png.split(',')[1], 'base64'));
    console.log(`\n${name}: ${l.lufs.toFixed(1)} LUFS, peak ${l.peak.toFixed(1)} dBFS | bands dB <80 ${r.bands[0]} <250 ${r.bands[1]} <800 ${r.bands[2]} <2k ${r.bands[3]} 2-6k ${r.bands[4]} >6k ${r.bands[5]}`);
    console.log(`  3 s loudness ${l.st.join(' ')}`);
    console.log(`  clicks ${r.clicks.length} (planted found: ${r.proof > r.clicks.length / 2 ? 'yes' : 'NO'}) ${JSON.stringify(r.clicks.slice(0, 6))} | voices max ${r.maxVoices} left ${r.left} buffers ${r.buffers} | js ${r.jsPerFrame.toFixed(2)} ms/frame worst ${r.worst.toFixed(1)} | render ${(100 * r.load).toFixed(1)} % of real time | sync p95 ${r.lag95.toFixed(1)} ms`);
    if (name === 'hurt') { const w = (t) => loudness(pcm.subarray(Math.round(t * 48000) * 2, Math.round((t + 0.3) * 48000) * 2)).mean.toFixed(1); console.log(`  hurt at ${r.run[0]}: loudness 0.3 s before ${w(r.run[0] - 0.4)}, during ${w(r.run[0] + 0.1)}, 1 s after ${w(r.run[0] + 1)}`); }
    if (name.startsWith('lesson')) {
      const twice = r.steps.filter(([t, s], i) => r.steps.some(([u, z], j) => j < i && z === s && Math.abs(u - t) < 0.5)), back = r.steps.filter(([t], i) => i && t < r.steps[i - 1][0]);
      const zero = r.steps.filter(([, s]) => s === 0).map(([t]) => t);
console.log(`  ran back ${r.run[0]} -> ${r.run[1]} s: beat 0 scheduled at ${zero.join(', ')} s | steps ${r.steps.length}, doubled ${twice.length}, out of order ${back.length}, steps while running back ${r.steps.filter(([t]) => t > r.run[0] + 0.21 && t < r.run[1] - 0.05).length}`);
    }
  }
} finally { await browser.close(); }
