/**
 * Instruments, computed (no samples): each note is rendered once into a small buffer by additive synthesis and
 * then played with three nodes. That keeps the audio graph tiny and lets every partial have its own decay.
 */
import { hz } from './harmony';

export type Timbre =
  | 'you' | 'marimba' | 'harp' | 'epiano' | 'choir' | 'celesta' | 'rose' | 'string' | 'mote' | 'soft' | 'pluck' | 'spark' | 'pbass' | 'tick';

/** echoes in palette order: mint, cyan, azure, violet, orchid */
export const ECHO_TIMBRES: Timbre[] = ['marimba', 'harp', 'epiano', 'choir', 'celesta'];

interface Partial_ { r: number; a: number; d: number } // ratio, amplitude, decay time constant (s)
interface Spec {
  dur: number;
  attack: number;
  partials(f: number): Partial_[];
  /** vibrato depth (cents) and rate */
  vib?: [number, number];
  /** sustained shape: fraction of dur at which the slow release begins */
  hold?: number;
  /** soft low knock at the start: [hz, level, decay] */
  knock?: [number, number, number];
  /** breath: band-passed noise around the note */
  breath?: number;
  /** detuned second layer in cents, for chorus */
  chorus?: number;
}

const p = (r: number, a: number, d: number): Partial_ => ({ r, a, d });
/** lower notes ring longer */
const len = (f: number) => Math.min(1.6, Math.max(0.5, (330 / f) ** 0.45));

const SPECS: Record<Timbre, Spec> = {
  you: { // felt piano body, glass on top
    dur: 3.4, attack: 0.005, knock: [150, 0.16, 0.03], chorus: 2.2,
    partials: (f) => { const l = len(f); return [
      p(1, 1, 0.95 * l), p(2.001, 0.34, 0.6 * l), p(3.003, 0.13, 0.3 * l), p(4.01, 0.07, 0.42 * l), p(5.43, 0.022, 0.22 * l),
      p(0.5, 0.1, 0.5 * l)]; },
  },
  marimba: {
    dur: 1.9, attack: 0.004, knock: [190, 0.12, 0.02],
    partials: (f) => { const l = len(f); return [p(1, 1, 0.42 * l), p(2, 0.05, 0.3 * l), p(3.93, 0.16, 0.075 * l), p(9.2, 0.012, 0.03)]; },
  },
  harp: {
    dur: 2.8, attack: 0.0035,
    partials: (f) => { const l = len(f), o: Partial_[] = [];
      for (let n = 1; n < 10; n++) o.push(p(n * (1 + 0.00012 * n * n), (Math.abs(Math.sin(n * Math.PI * 0.37)) + 0.05) / n ** 1.75, (0.8 * l) / n ** 0.75));
      return o; },
  },
  epiano: { // the spectrum of a 1:1 FM pair whose index falls, plus a slow tremble
    dur: 3, attack: 0.007, knock: [120, 0.1, 0.03], chorus: 3,
    partials: (f) => { const l = len(f); return [
      p(1, 1, 0.9 * l), p(2, 0.42, 0.42 * l), p(3, 0.15, 0.22 * l), p(4, 0.05, 0.13 * l), p(7.02, 0.012, 0.1)]; },
  },
  choir: { // speaks quickly enough to answer a hit, then swells
    dur: 3, attack: 0.09, hold: 0.32, vib: [7, 4.7], chorus: 7,
    partials: (f) => { const o: Partial_[] = [];
      for (let n = 1; n < 8; n++) { const q = f * n; // two gentle vowel bumps ("oo"/"ah")
        const v = Math.exp(-(((q - 480) / 420) ** 2)) + 0.32 * Math.exp(-(((q - 1050) / 380) ** 2)) + 0.03;
        o.push(p(n, (v * 1.1) / n ** 0.9 + (n === 1 ? 0.5 : 0), 9)); }
      return o; },
  },
  celesta: {
    dur: 2.6, attack: 0.004,
    partials: (f) => { const l = len(f); return [p(1, 1, 0.7 * l), p(2.002, 0.2, 0.5 * l), p(4.01, 0.1, 0.24 * l), p(6.1, 0.012, 0.08)]; },
  },
  rose: { // breath and glass
    dur: 3, attack: 0.045, hold: 0.25, vib: [9, 4.9], breath: 0.035, chorus: 4,
    partials: () => [p(1, 1, 4), p(2, 0.24, 1.6), p(3, 0.09, 0.9), p(4, 0.02, 0.5)],
  },
  string: { // the thread: plucked softly, a third of the way along
    dur: 4.6, attack: 0.006, chorus: 1.6,
    partials: (f) => { const o: Partial_[] = [];
      for (let n = 1; n < 13 && f * n < 1900; n++)
        o.push(p(n * (1 + 0.00018 * n * n), Math.abs(Math.sin(n * Math.PI * 0.31)) / n ** 1.25, 1.9 / (1 + 0.32 * (n - 1))));
      return o; },
  },
  mote: { dur: 1.5, attack: 0.008, partials: () => [p(1, 1, 0.3), p(2.003, 0.06, 0.12)] },
  pluck: { // your stars: silk, gone before the next one crowds it
    dur: 1.15, attack: 0.004, knock: [170, 0.07, 0.015], chorus: 2,
    partials: (f) => { const l = len(f); return [p(1, 1, 0.24 * l), p(2.001, 0.26, 0.15 * l), p(3.002, 0.08, 0.08 * l), p(4.01, 0.025, 0.05 * l)]; },
  },
  spark: { // stars of an echo: smaller and hollow
    dur: 0.9, attack: 0.005,
    partials: (f) => { const l = len(f); return [p(1, 1, 0.19 * l), p(3.001, 0.09, 0.07 * l)]; },
  },
  pbass: {
    dur: 0.9, attack: 0.006,
    partials: () => [p(1, 1, 0.2), p(2, 0.5, 0.14), p(3, 0.2, 0.09), p(4, 0.08, 0.05)],
  },
  tick: { dur: 0.25, attack: 0.004, partials: () => [p(1, 1, 0.022), p(1.51, 0.4, 0.014)] }, // a fingertip on wood, no noise in it
  soft: { dur: 2, attack: 0.03, partials: (f) => { const l = len(f); return [p(1, 1, 0.5 * l), p(2, 0.12, 0.3 * l)]; } },
};

const BLOCK = 64;

export function renderNote(timbre: Timbre, midi: number, sr: number): Float32Array<ArrayBuffer> {
  const work = renderSteps(timbre, midi, sr);
  for (;;) { const s = work.next(); if (s.done) return s.value; }
}

/** The same in small pieces (one partial each), so it can be spread over frames. */
export function* renderSteps(timbre: Timbre, midi: number, sr: number): Generator<void, Float32Array<ArrayBuffer>> {
  const s = SPECS[timbre], f = hz(midi);
  const n = Math.floor(s.dur * sr);
  const out = new Float32Array(n);
  const layers = s.chorus ? [-s.chorus / 2, s.chorus / 2] : [0];
  const parts = s.partials(f);
  for (let li = 0; li < layers.length; li++) {
    const det = 2 ** (layers[li] / 1200);
    for (let k = 0; k < parts.length; k++) {
      const q = parts[k];
      const w0 = (2 * Math.PI * f * q.r * det) / sr;
      if (w0 > 2 * Math.PI * 0.4) continue;
      const amp = q.a / layers.length / (1 + (f * q.r / 2800) ** 2); // the higher, the softer: nothing pierces
      if (!s.vib) { // damped resonator: two multiplications per sample
        const r = Math.exp(-1 / (q.d * sr));
        const a1 = 2 * r * Math.cos(w0), a2 = -r * r;
        const ph = k * 0.9;
        let y1 = amp * Math.sin(ph - w0) / r, y2 = amp * Math.sin(ph - 2 * w0) / (r * r);
        const end = Math.min(n, Math.ceil(q.d * sr * 9.5));
        for (let i = 0; i < end; i++) { const y = a1 * y1 + a2 * y2; y2 = y1; y1 = y; out[i] += y; }
      } else {
        let re = Math.cos(k * 1.3 + li), im = Math.sin(k * 1.3 + li);
        const dec = Math.exp(-BLOCK / (q.d * sr));
        let g = amp;
        for (let b = 0; b < n; b += BLOCK) {
          const t = b / sr;
          const depth = s.vib[0] * Math.min(1, t / 0.7);
          const w = w0 * 2 ** ((depth * Math.sin(2 * Math.PI * s.vib[1] * t + li)) / 1200);
          const cw = Math.cos(w), sw = Math.sin(w);
          const g1 = g * dec, dg = (g1 - g) / BLOCK, e = Math.min(n, b + BLOCK);
          for (let i = b; i < e; i++) { const x = re * cw - im * sw; im = re * sw + im * cw; re = x; out[i] += im * g; g += dg; }
          const m = 1 / Math.hypot(re, im); re *= m; im *= m;
        }
      }
      yield;
    }
  }
  if (s.knock) {
    const [kf, ka, kd] = s.knock, r = Math.exp(-1 / (kd * sr)), w = (2 * Math.PI * kf) / sr;
    let g = ka;
    for (let i = 0; i < kd * 9 * sr && i < n; i++) { out[i] += g * Math.sin(w * i); g *= r; }
  }
  yield;
  if (s.breath) { // two-pole band-pass at the note, quiet and only at the start
    const r = 0.985, w = (2 * Math.PI * f * 1.0) / sr, a1 = 2 * r * Math.cos(w), a2 = -r * r;
    let y1 = 0, y2 = 0, seed = midi * 7919 + 1;
    for (let i = 0; i < n; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const y = (seed / 0x3fffffff - 1) * 0.03 + a1 * y1 + a2 * y2; y2 = y1; y1 = y;
      out[i] += y * s.breath * 4 * Math.exp(-i / (0.5 * sr));
    }
  }
  yield;
  // envelope: smooth attack, body, and an end which always reaches zero
  const at = Math.max(1, Math.floor(s.attack * sr));
  for (let i = 0; i < at && i < n; i++) out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / at);
  const rel = Math.floor(n * (s.hold ?? 0.75));
  for (let i = rel; i < n; i++) { const x = (i - rel) / (n - rel); out[i] *= s.hold ? (1 - x) ** 2.2 : 0.5 + 0.5 * Math.cos(Math.PI * x); }
  yield;
  // equal loudness: loudest 200 ms to a common level, high notes a little softer
  const win = Math.floor(0.2 * sr);
  let acc = 0, best = 1e-9;
  for (let i = 0; i < n; i++) { acc += out[i] * out[i]; if (i >= win) acc -= out[i - win] * out[i - win]; if (acc > best) best = acc; }
  const norm = (0.12 / Math.sqrt(best / win)) * Math.min(1.25, Math.max(0.42, (440 / f) ** 0.42));
  for (let i = 0; i < n; i++) out[i] *= norm;
  return out;
}

/** Stereo impulse: dense, dark, with a soft onset. Highs die first, so nothing hisses. */
export function renderImpulse(ctx: BaseAudioContext, seconds = 3.4): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.floor(seconds * sr);
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let l1 = 0, l2 = 0, h = 0, energy = 0;
    const pre = Math.floor((0.012 + 0.005 * ch) * sr);
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const cut = 700 + 4200 * Math.exp(-t * 2.6);
      const k = 1 - Math.exp((-2 * Math.PI * cut) / sr);
      const on = t < 0.03 ? t / 0.03 : 1;
      const x = (Math.random() * 2 - 1) * on * Math.exp(-t * 2.15);
      l1 += k * (x - l1); l2 += k * (l1 - l2);
      h += 0.018 * (l2 - h); // about 140 Hz high-pass: no boom
      d[i] = l2 - h; energy += d[i] * d[i];
    }
    const g = 1 / Math.sqrt(energy), fade = Math.floor(0.3 * sr);
    for (let i = 0; i < n; i++) d[i] *= g * (i > n - fade ? (n - i) / fade : 1);
  }
  return buf;
}

/** The air a leap moves: a narrow, rounded breath whose pitch glides from `from` to `to` hz. */
export function renderSwish(sr: number, from: number, to: number, dur: number): Float32Array<ArrayBuffer> {
  const n = Math.floor(dur * sr), out = new Float32Array(n);
  let y1 = 0, y2 = 0, seed = Math.round(from) * 7919 + 1, sum = 0;
  for (let i = 0; i < n; i++) {
    const x = i / n, f = from * (to / from) ** x, rr = 1 - (Math.PI * f * 0.5) / sr;
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const y = seed / 0x3fffffff - 1 + 2 * rr * Math.cos((2 * Math.PI * f) / sr) * y1 - rr * rr * y2; y2 = y1; y1 = y;
    out[i] = y * Math.sin(Math.PI * x ** 0.6) ** 2;
    sum += out[i] * out[i];
  }
  const g = 0.12 / Math.sqrt(sum / n);
  for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}
