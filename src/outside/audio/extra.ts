/** What NO OUTSIDE needs beside the instruments of src/audio: a whip, glass, a breath, wind that runs backwards, and notes played from their end. */
import type { Timbre } from '../../audio/voices';
import type { Sampler } from '../../many/audio/sampler';

const noise = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };

/** At full strength after 2.5 ms, so the click is answered at once; bright air rushing up over a tiny wooden chirp. */
export function renderWhip(sr: number): Float32Array<ArrayBuffer> {
  const n = Math.floor(0.16 * sr), out = new Float32Array(n), r = noise(77); let y1 = 0, y2 = 0, ph = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, f = 1500 + 2300 * (1 - Math.exp(-t / 0.03)), rr = 1 - (Math.PI * f * 0.45) / sr;
    const y = r() * (1 - rr) * 2 + 2 * rr * Math.cos((2 * Math.PI * f) / sr) * y1 - rr * rr * y2; y2 = y1; y1 = y;
    ph += (2 * Math.PI * (620 + 1500 * Math.exp(-t / 0.011))) / sr;
    const on = t < 0.0025 ? 0.5 - 0.5 * Math.cos((Math.PI * t) / 0.0025) : 1, off = i > n * 0.7 ? 0.5 + 0.5 * Math.cos((Math.PI * (i - n * 0.7)) / (n * 0.3)) : 1;
    out[i] = on * off * (y * (0.75 * Math.exp(-t / 0.02) + 0.25 * Math.exp(-t / 0.05)) + 0.5 * Math.sin(ph) * Math.exp(-t / 0.014));
    sum = Math.max(sum, Math.abs(out[i]));
  }
  for (let i = 0; i < n; i++) out[i] *= 0.5 / sum;
  return out;
}

/** Thin glass that breaks far away: rounded, inharmonic, no hiss; the pieces do not all go at once. */
export function renderGlass(sr: number): Float32Array<ArrayBuffer> {
  const n = Math.floor(0.7 * sr), out = new Float32Array(n), r = noise(1301), at = Math.floor(0.0025 * sr); let top = 0;
  for (let k = 0; k < 22; k++) {
    const u = k / 21, f = 1500 * 3.4 ** ((k * 0.618) % 1) * (1 + 0.02 * r()), a = (1 - 0.6 * u) / (1 + (f / 3000) ** 2), d = (0.03 + 0.11 * (0.5 + 0.5 * r())) * sr, from = Math.floor(0.13 * u * u * sr), w = (2 * Math.PI * f) / sr;
    for (let i = from; i < n && i < from + d * 9; i++) { const j = i - from; out[i] += a * (j < at ? 0.5 - 0.5 * Math.cos((Math.PI * j) / at) : 1) * Math.exp(-j / d) * Math.sin(w * j); }
  }
  for (let i = 0; i < n; i++) { if (i > n * 0.8) out[i] *= 0.5 + 0.5 * Math.cos((Math.PI * (i - n * 0.8)) / (n * 0.2)); top = Math.max(top, Math.abs(out[i])); }
  for (let i = 0; i < n; i++) out[i] *= 0.5 / top;
  return out;
}

/** Somebody breathes, close to your ear: in with a small catch, out and down, a rest. Air at 600 to 1900 Hz, where small speakers live; never a voice. It begins and ends at nothing, so it can go round. */
export function renderBreath(sr: number): Float32Array<ArrayBuffer> {
  const n = Math.floor(2.5 * sr), out = new Float32Array(n), r = noise(911), y = [0, 0, 0, 0]; let sum = 0;
  const shape = (t: number, a: number, len: number, up: number) => (t < a || t > a + len ? 0 : Math.min(1, (t - a) / up) ** 1.5 * (0.5 + 0.5 * Math.cos((Math.PI * (t - a)) / len)));
  for (let i = 0; i < n; i++) {
    const t = i / sr, inn = shape(t, 0, 0.62, 0.035), ex = shape(t, 0.78, 1.15, 0.028), f = t < 0.7 ? 900 + 900 * t : 1500 - 620 * Math.min(1, (t - 0.78) / 0.9), x = r();
    let q = 0; for (const [k, g, m, w] of [[0, 1, 1, 0.3], [2, 0.6, 0.52, 0.35]]) { // the mouth and the chest
      const h = f * m, rr = 1 - (Math.PI * h * w) / sr, z = x * (1 - rr) * 2 + 2 * rr * Math.cos((2 * Math.PI * h) / sr) * y[k] - rr * rr * y[k + 1]; y[k + 1] = y[k]; y[k] = z; q += g * z; }
    out[i] = q * (0.75 * inn + ex); sum += out[i] * out[i];
  }
  const g = 0.12 / Math.sqrt(sum / n); for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}

/** One second of air that grows until it is cut off. */
export function renderDraw(sr: number): Float32Array<ArrayBuffer> {
  const n = sr, out = new Float32Array(n), r = noise(4711); let y1 = 0, y2 = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    const x = i / n, f = 240 * 7 ** (x * x), rr = 1 - (Math.PI * f * 0.6) / sr;
    const y = r() * (1 - rr) + 2 * rr * Math.cos((2 * Math.PI * f) / sr) * y1 - rr * rr * y2; y2 = y1; y1 = y;
    out[i] = y * x ** 2.6 * (i > n - 480 ? 0.5 - 0.5 * Math.cos((Math.PI * (n - i)) / 480) : 1); sum += out[i] * out[i];
  }
  const g = 0.12 / Math.sqrt(sum / n); for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}

/** The notes of the sampler from their end to their beginning: they swell and stop where they were struck. */
export class Backwards {
  private map = new Map<string, AudioBuffer>();
  constructor(private from: Sampler) {}
  /** buffer (about `sec` long when played at the returned rate) and that rate */
  get(t: Timbre, midi: number, sec: number): [AudioBuffer, number] {
    const [b, rate] = this.from.get(t, midi), n = Math.min(b.length, Math.floor(sec * rate * b.sampleRate)), key = `${t}${Math.round(midi / 3)}:${n}`;
    let q = this.map.get(key);
    if (!q) {
      if (this.map.size > 40) this.map.clear();
      const d = b.getChannelData(0).slice(0, n).reverse(), fade = Math.floor(n * 0.6);
      for (let i = 0; i < fade; i++) d[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fade);
      q = new AudioBuffer({ length: n, sampleRate: b.sampleRate, numberOfChannels: 1 }); q.copyToChannel(d, 0); this.map.set(key, q);
    }
    return [q, rate];
  }
}
