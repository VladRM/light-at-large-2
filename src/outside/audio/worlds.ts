/**
 * The levels that change what the music itself is.
 *  4 No Edge: a canon. You are there several times, so your tune is: from the middle, then left, right, far away, each one a beat later.
 *  5 Still: the clock of the bed is your flight. You stop: one chord of glass hangs in the air. Time turns round: the bar is read backwards.
 *  6 The Dark (the number of its score, not of its level: `scoreOf` in levels.ts): you are the pack, a hum of many low voices that thins out with everyone lost; the light has your old tune, high, cold and fast.
 *    What was good is bad: its loops swallow, and that it is touched is a feast.
 *  7 Larger: from grains and glass to a bed as slow as the sky, over a tone that always sinks and never arrives.
 */
import type { Body, GameEvent, View } from '../types';
import { FIELD, SIZE } from '../types';
import { climb as climbing, hz } from '../../audio/harmony';
import type { Chord } from '../../audio/harmony';
import type { Timbre } from '../../audio/voices';
import { FIGURE, YOURS } from './places';
import type { Stage } from './places';
import type { Voice } from '../Audio';

/** climb() walks by semitones until it meets the chord: from between two of them it would walk for ever */
const climb = (c: Chord, pitch: number, steps: number) => climbing(c, Math.round(pitch) || 60, Math.max(0, Math.round(steps) || 0));
const EDGE = 4, STILL = 5, DARK = 6, SCALE = 7;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mod = (a: number, n: number) => ((a % n) + n) % n;
const panOf = (x: number) => clamp((x / FIELD.x) * 0.65, -0.7, 0.7);
/** `m` in the octave that begins at `low`: a tune stays where a small speaker can sing it, wherever the key has gone */
export const into = (m: number, low: number) => low + mod(m - low, 12);
const chance = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };

/** several tones behind one filter which go on until they are let go; each has its own loudness */
interface Bank { v: Voice; each: { o: OscillatorNode[]; g: GainNode }[]; lp: BiquadFilterNode; am: GainNode; g: GainNode; pan: StereoPannerNode }
type Name = 'pad' | 'low' | 'glass' | 'hum' | 'dread' | 'sink' | 'giant';
/** what each part of the bed is multiplied by */
export interface Parts { pad: number; air: number; bass: number; pulse: number; arp: number; drive: number; line: number; cut: number; bed: number; /** seconds, at most */ tau: number }
const ONE: Parts = { pad: 1, air: 1, bass: 1, pulse: 1, arp: 1, drive: 1, line: 1, cut: 1, bed: 1, tau: 9 };

/** No Edge: sixteenth and step of G major pentatonic above the first note, two bars; the second bar answers the first */
const SUBJECT = [[[0, 0], [3, 4], [4, 7], [6, 9], [8, 7], [11, 4], [12, 2]], [[0, 7], [3, 9], [4, 12], [6, 9], [8, 7], [10, 4], [12, 0]]];
/** who sings it after you: sixteenths later, octaves, where, how loud; `far` comes back through the long echo */
const CANON: { late: number; up: number; pan: number; g: number; who: Timbre; far?: boolean }[] = [
  { late: 0, up: 0, pan: 0, g: 0.34, who: 'you' }, { late: 4, up: 0, pan: -0.85, g: 0.3, who: 'harp' }, { late: 8, up: 12, pan: 0.85, g: 0.2, who: 'marimba' }, { late: 12, up: 12, pan: 0.3, g: 0.16, who: 'celesta', far: true },
];

export const isStill = (level: number) => level === STILL, isDark = (level: number) => level === DARK, isScale = (level: number) => level === SCALE;

export class Worlds {
  level = 0;
  /** Still: 0..1 how fast the bar goes, and how much it goes backwards */ pace = 1; back = 0;
  /** Larger: 0..6 */ size = 0;
  /** The Dark: how many you are, against how many you were */ private pack = 0; private most = 8; private near = 0; private lightX = 0; private lightAt = -9;
  private banks: Partial<Record<Name, Bank>> = {}; private set = new WeakMap<AudioParam, number>();
  private lean = { a: 0, until: 0 };
  /** the pad was left in the middle of a backward swell */ private swept = false; private froze = 0; private moved = 0; private struck = -9;
  private turning: { at: number; x: number; way: number } | null = null;
  private depth = 0; private sunk = 0; private stood = 0; private speed = 0; private grain = { k: 0, at: -9 }; private began = false;
  private held = 0; private bell = 0;
  constructor(private s: Stage, private far: () => GainNode) {}

  get front(): number { return this.s.ctx.currentTime < this.lean.until ? this.lean.a : 0; }
  private forward(a: number, until: number): void { if (this.s.ctx.currentTime > this.lean.until || a > this.lean.a) this.lean.a = a; this.lean.until = Math.max(this.lean.until, until); }

  enter(level: number): void { this.level = level; this.still(0.3); this.pace = 1; this.back = 0; this.size = 0; this.depth = this.sunk = this.stood = this.speed = 0; this.pack = 0; this.most = 8; this.began = false; }
  still(tau: number): void { for (const k of Object.keys(this.banks) as Name[]) this.off(k, tau); this.turning = null; this.lean.until = 0; this.held = 0; }
  /** a run begins */
  begin(): void { this.depth = this.sunk = this.stood = 0; this.most = 8; this.began = false; this.froze = 0; this.moved = 0; }

  /** Notes the sampler does not make by itself, before they are needed. */
  *prepare(sampler: { get(t: Timbre, m: number): unknown }): Generator<void> {
    const more: [Timbre, number, number][] = this.level === EDGE ? [['you', 87, 93], ['marimba', 87, 96], ['celesta', 102, 105]] : this.level === SCALE ? [['spark', 102, 108], ['tick', 87, 108]] : [];
    for (const [t, a, z] of more) for (let m = a; m <= z; m += 3) { sampler.get(t, m); yield; }
  }

  // ------------------------------------------------------------------ tones that go on

  private glide(p: AudioParam, v: number, tau: number): void {
    const last = this.set.get(p); if (last !== undefined && Math.abs(last - v) <= 0.0006 * Math.abs(last) + 1e-6) return;
    this.set.set(p, v); p.setTargetAtTime(v, this.s.ctx.currentTime, tau);
  }
  private bank(k: Name, n: number, wave: PeriodicWave, to: AudioNode, o: { det?: number; spread?: number; f?: number; q?: number } = {}): Bank {
    const have = this.banks[k]; if (have) return have;
    const { ctx } = this.s, t = ctx.currentTime, lp = ctx.createBiquadFilter(), am = ctx.createGain(), g = ctx.createGain(), env = ctx.createGain(), pan = ctx.createStereoPanner(), src: OscillatorNode[] = [], nodes: AudioNode[] = [lp, am, g, env, pan], each: Bank['each'] = [];
    lp.type = 'lowpass'; lp.frequency.value = o.f ?? 900; lp.Q.value = o.q ?? 0.5; g.gain.value = 0; lp.connect(am); am.connect(g); g.connect(env); env.connect(pan); pan.connect(to);
    for (let i = 0; i < n; i++) {
      const e = ctx.createGain(), p = ctx.createStereoPanner(), pair: OscillatorNode[] = []; e.gain.value = 0; p.pan.value = (o.spread ?? 0) * (n > 1 ? (i % 2 ? 1 : -1) * (0.35 + (0.65 * i) / n) : 0); e.connect(p); p.connect(lp); nodes.push(e, p);
      for (const d of o.det ? [-1, 1] : [0]) { const q = ctx.createOscillator(); q.setPeriodicWave(wave); q.frequency.value = 220; q.detune.value = d * ((o.det ?? 0) + 0.7 * i); q.connect(e); q.start(t); pair.push(q); src.push(q); nodes.push(q); }
      each.push({ o: pair, g: e });
    }
    return (this.banks[k] = { each, lp, am, g, pan, v: this.s.keep({ note: false, bed: false, env, src, nodes, start: t, end: Infinity }) });
  }
  private off(k: Name, tau: number): void { const b = this.banks[k]; if (b) { this.s.release(b.v, tau); delete this.banks[k]; } }
  private tune(b: Bank, i: number, midi: number, gain: number, slide: number, swell: number): void { const e = b.each[i]; for (const o of e.o) this.glide(o.frequency, hz(midi), slide); this.glide(e.g.gain, gain, swell); }

  // ------------------------------------------------------------------ what follows the view

  frame(v: View, dt: number, on: boolean): void {
    const L = this.level; if (L < EDGE) return;
    const play = v.phase === 'play' || v.phase === 'down';
    if (L === EDGE && on && play) this.edge(); // also over the last loop
    if (!on || !play || v.one > 0) { if (Object.keys(this.banks).length || (this.turning && !play)) this.still(v.one > 0 ? 0.5 : 0.25); if (!play) { this.pace = 1; this.back = 0; } if (v.phase === 'title') this.size = 0; return; }
    if (L === STILL) this.time(v, dt); else if (L === DARK) this.dark(v, dt); else if (L === SCALE) this.larger(v, dt);
  }

  private edge(): void {
    const q = this.turning, now = this.s.ctx.currentTime; if (!q || now < Math.max(q.at + 0.5, this.s.boomAt() + 0.3)) return; this.turning = null;
    // round the world in one breath, from ear to ear; the last note is the first one, and now it is a home
    const n = this.s, T = n.home(), r = into(T, 64), t = Math.max(now, n.grid(now + 0.02)), gap = 0.098, way = q.way, tune = [0, 4, 7, 9, 12, 16, 14, 12, 9, 7, 4, 2];
    tune.forEach((m, i) => { const a = (i / tune.length) * Math.PI * 2, x = way * Math.sin(a) * 0.85, near = 0.75 + 0.25 * Math.cos(a), w = t + i * gap; n.note(i % 2 ? 'harp' : 'you', r + m, w, 0.52 * near, { pan: x, cut: 0.6 }); n.note('celesta', r + m + 12, w, 0.17 * near, { pan: x }); });
    const z = t + tune.length * gap; n.note('you', r, z, 0.66); n.note('harp', r + 12, z, 0.4, { pan: -0.5 }); n.note('string', into(T, 40), z, 0.5); n.note('epiano', r - 12, z, 0.4);
    [0, 4, 7].forEach((m, i) => n.note('choir', r + m, z, 0.42, { pan: [-0.7, 0.7, 0][i] })); [0, 1, 2, 3].forEach((i) => n.note('celesta', r + [16, 19, 24, 28][i], z + 0.09 * (i + 1), 0.24 - 0.03 * i, { pan: (i % 2 ? 1 : -1) * 0.7 }));
    this.forward(0.8, z + 1);
  }

  private time(v: View, dt: number): void {
    const n = this.s, G = n.g, now = n.ctx.currentTime, f = v.flow ?? 1, want = v.phase === 'down' ? Math.max(0.5, smooth(0.04, 0.4, f)) : smooth(0.04, 0.4, f);
    this.pace = want; this.back = clamp(v.back ?? 0);
    const ch = n.here(), b = this.bank('pad', 4, G.wave[0], G.pad, { det: 3, spread: 0.6, f: 4000 }), lo = this.bank('low', 1, G.bassWave[0], G.bass, { f: 2000 });
    ch.pad.forEach((m, i) => { if (i < 4) this.tune(b, i, m, 0.034, 0.05, 0.2); }); this.tune(lo, 0, ch.bass, 0.13, 0.04, 0.2); this.glide(b.g.gain, 1, 0.3); this.glide(lo.g.gain, 1, 0.3);
    for (const e of [...b.each, ...lo.each]) for (const [i, o] of e.o.entries()) this.glide(o.detune, (e.o.length > 1 ? (i ? 3.4 : -3.4) : 0) - 45 * this.back, 0.06);
    if (this.back < 0.3 && this.swept) { this.swept = false; const p = b.am.gain; p.cancelScheduledValues(now); p.setTargetAtTime(1, now, 0.08); }
    // stopped: a chord of glass, struck once, that stays in the air and grows thinner
    if (want > 0.6) { this.moved += dt; this.froze = 0; } else if (want < 0.25) { if (!this.froze && this.moved > 0.45 && now - this.struck > 0.9) { this.struck = now; [0, 2, 3, 5].forEach((s, i) => n.note('celesta', climb(ch, 74, s), now + 0.028 * i, 0.17 - 0.02 * i, { pan: (i % 2 ? 1 : -1) * 0.5 })); } this.moved = 0; this.froze += dt; }
    const g = this.bank('glass', 5, G.airWave[0], G.notes, { det: 2.5, spread: 0.9, f: 5000 }), a = (1 - want) ** 1.5 * (0.45 + 0.55 * Math.exp(-this.froze / 3.5));
    [0, 1, 2, 3].forEach((s, i) => this.tune(g, i, climb(ch, 67, s + (i > 1 ? 1 : 0)), [0.5, 0.4, 0.34, 0.26][i] * (0.8 + 0.2 * Math.sin(now * (0.5 + 0.23 * i) + i)), 0.08, 0.3)); this.tune(g, 4, climb(ch, 79, 2) + 5.6, 0.05, 0.08, 0.3); // a partial that fits nothing: glass
    this.glide(g.g.gain, 0.017 * a, 0.1);
  }

  private dark(v: View, dt: number): void {
    const n = this.s, G = n.g, now = n.ctx.currentTime, h = v.head.pos; let count = 0, held = 0, hx = 0, best = 99, cx = 0;
    for (const b of v.bodies) { if (b.falling >= 0 || b.gift) continue; count++; cx += b.pos.x; const d = Math.hypot(b.pos.x - h.x, b.pos.y - h.y); if (d < best && b.born > 0.3) best = d; if (b.held) { held++; hx += b.pos.x; } }
    if (count > this.most) this.most = count; this.pack += (count - this.pack) * (1 - Math.exp(-dt / 0.25));
    this.near = v.act >= 5 ? 0.75 : clamp(1.35 - best / 5.5); this.lightX = panOf(h.x);
    // the pack hums: one voice for each of you as far as there are voices, breathing against each other
    const ch = n.here(), hum = this.bank('hum', 8, G.wave[0], G.bedLp, { det: 5, spread: 0.7, f: 900 }), root = climb(ch, 48, 0), sing = 1 + 7 * clamp(this.pack / Math.max(8, this.most));
    for (let i = 0; i < 8; i++) this.tune(hum, i, climb(ch, root, [0, 2, 1, 3, 4, 0, 5, 2][i]) + (i === 5 ? 12 : 0), clamp(sing - i) * (0.72 + 0.28 * Math.sin(now * (0.9 + 0.13 * i) + 1.7 * i)) * (i < 3 ? 1 : 0.8), 0.07, 0.15);
    this.glide(hum.g.gain, v.phase === 'down' ? 0.02 : 0.05, 0.25); this.glide(hum.lp.frequency, 700 + 900 * clamp(this.pack / 14), 0.3); this.glide(hum.pan.pan, count ? panOf(cx / count) * 0.6 : 0, 0.4);
    // some of you are inside its loop: get out
    if (held && v.act < 5) {
      if (!this.held) this.bell = climb(ch, 60, 0); this.held = Math.min(1, this.held + dt / 1.4); const x = clamp(0.35 * clamp(held / 5) + 0.65 * this.held), d = this.bank('dread', 2, G.wave[0], G.notes, { det: 5, f: 700, q: 1.2 }), beat = 5 + 8 * x;
      this.tune(d, 0, this.bell + 7 * x, 0.6, 0.03, 0.03); this.tune(d, 1, this.bell + 7 + 7 * x, 0.45, 0.03, 0.03); this.glide(d.lp.frequency, 600 * 5 ** x, 0.04); this.glide(d.pan.pan, panOf(hx / held), 0.06);
      this.phase += dt * beat; this.glide(d.g.gain, (0.02 + 0.05 * x) * (0.55 + 0.45 * Math.cos(this.phase * Math.PI * 2)), 0.02); this.forward(0.4 + 0.4 * x, now + 0.12);
    } else { this.held = 0; this.off('dread', 0.02); }
  }
  private phase = 0; private broke = -9;

  private larger(v: View, dt: number): void {
    const n = this.s, G = n.g, now = n.ctx.currentTime, was = this.size; this.size = clamp(v.scale ?? 0, 0, 6); if (!this.began) { this.began = true; this.depth = this.sunk = this.stood = 0; this.mote(now + 0.05, 0.3, 0); }
    // The tone that always sinks: octaves above each other, faint at both ends; what leaves below has long come back above. At rest it stands on a note of the chord.
    this.depth += dt * 0.035 + Math.max(0, this.size - was) * 0.5; const ch = n.here(); let stand = Math.ceil(Math.max(this.depth * 12, this.stood)); for (let k = 0; k < 12 && !ch.tones.includes(mod(-stand, 12)); k++) stand++; this.stood = stand; // the next note of the chord below, never one above
    const step = (stand - this.sunk) * (1 - Math.exp(-dt / 0.42)); this.sunk += step; this.speed += (Math.abs(step) / Math.max(dt, 0.001) - this.speed) * (1 - Math.exp(-dt / 0.2));
    const sh = this.bank('sink', 8, G.airWave[0], G.notes, { det: 1.5, spread: 0.5, f: 6000 }), mid = 72 - 1.6 * this.size;
    for (let i = 0; i < 8; i++) { const m = 24 + mod(i * 12 - this.sunk, 96), e = sh.each[i]; this.jump(e, m); this.glide(e.g.gain, Math.exp(-(((m - mid) / 17) ** 2)), 0.05); }
    this.glide(sh.g.gain, (0.0065 + 0.03 * clamp(this.speed / 14)) * (v.phase === 'down' ? 0.4 : 1), 0.12); if (this.speed > 4) this.forward(0.5, now + 0.2);
    // giants close by: so low that only their overtones reach you
    let who: Body | null = null, best = 5; for (const q of v.bodies) { const s = q.size ?? 1; if (s <= 2.5 || q.falling >= 0 || q.gift) continue; const d = Math.hypot(q.pos.x - v.head.pos.x, q.pos.y - v.head.pos.y) - SIZE[q.kind] * s; if (d < best) { best = d; who = q; } }
    if (!who || v.phase !== 'play') { if (this.banks.giant) this.glide(this.banks.giant.g.gain, 0, 0.25); return; }
    const big = who.size, k = clamp(1 - best / 5) ** 1.3, gi = this.bank('giant', 2, this.growl, G.notes, { det: 4, f: 800, q: 0.7 }), low = into(ch.bass, 34) - (big > 4.5 ? 5 : 0);
    this.tune(gi, 0, low, 0.7, 0.2, 0.1); this.tune(gi, 1, low + 12, 0.35, 0.2, 0.1); this.glide(gi.lp.frequency, 420 + 900 * k, 0.15); this.glide(gi.g.gain, 0.085 * k * (0.72 + 0.28 * Math.sin(now * 5.2)), 0.05); this.glide(gi.pan.pan, panOf(who.pos.x) * 1.1, 0.1); if (k > 0.15) this.forward(0.55 * k, now + 0.15);
  }
  /** an octave of the sinking tone that has left at the bottom begins again at the top, unheard */
  private jump(e: Bank['each'][number], m: number): void {
    const last = this.set.get(e.o[0].frequency), t = this.s.ctx.currentTime, f = hz(m);
    for (const o of e.o) if (last !== undefined && f > last * 8) { o.frequency.cancelScheduledValues(t); o.frequency.setValueAtTime(f, t); this.set.set(o.frequency, f); } else this.glide(o.frequency, f, 0.03);
  }
  private wave: PeriodicWave | null = null;
  /** a very low tone whose strength lies in its overtones, 200 to 900 Hz */
  private get growl(): PeriodicWave {
    if (this.wave) return this.wave; const n = 20, a = new Float32Array(n), z = new Float32Array(n); for (let k = 1; k < n; k++) a[k] = (0.45 / k ** 0.7) * (k < 3 ? 0.8 : 1) * (1 - k / (n + 2));
    return (this.wave = this.s.ctx.createPeriodicWave(z, a, { disableNormalization: true }));
  }

  // ------------------------------------------------------------------ the bed

  /** what this level does to the parts of the bed */
  parts(act: number, title: boolean): Parts {
    if (title) return this.level === SCALE ? { ...ONE, bass: 1.4 } : ONE;
    if (this.level === EDGE) return { ...ONE, arp: 0.6, line: 0.9 };
    if (this.level === STILL) { const p = this.pace, b = 1 - this.back; return { pad: 0.15 + 0.85 * p, air: p, bass: p * (0.6 + 0.4 * b), pulse: p * b, arp: p * b, drive: p * b, line: p, cut: 0.25 + 0.75 * p + 0.5 * this.back, bed: 0.12 + 0.88 * p, tau: 0.09 }; }
    if (this.level === DARK) return act >= 5 ? { ...ONE, pad: 0.6 } : { ...ONE, pad: 0.35, air: 0, arp: 0.55, drive: 1.1, pulse: 1.5, line: 0.7, cut: 0.7 };
    if (this.level === SCALE) { const z = this.size; return { pad: 0.05 + 1.15 * smooth(0.8, 3.4, z), air: smooth(2.5, 4.5, z), bass: 1.2 * smooth(0.9, 3.2, z), pulse: 1, arp: 1, drive: 1, line: 1, cut: 0.8 + 0.6 * smooth(3, 5.5, z), bed: 1, tau: 0.8 }; }
    return ONE;
  }

  /** True: this level plays the whole bar itself. i: sixteenths, unwrapped; s: within 16 beats. */
  step(i: number, s: number, t: number, ch: Chord, act: number, title: boolean): boolean {
    if (this.level === EDGE) { this.canon(s, t, act, title); return false; }
    if (this.level === STILL) { if (!title && act < 5 && s % 8 === 0) this.s.note('celesta', climb(ch, 79, (s >> 3) % 5), t, 0.1, { pan: s % 16 ? 0.6 : -0.6, to: this.s.g.line, bed: true }); return false; }
    if (this.level === DARK) { this.hunt(i, s, t, ch, act, title); return false; }
    if (this.level === SCALE) { if (title) { if (s % 8 === 0) { const k = (s >> 3) % 8; this.s.note(k < 2 ? 'spark' : k < 4 ? 'celesta' : k < 6 ? 'harp' : 'string', climb(ch, 90 - 7 * k, 0), t, 0.18 + 0.03 * k, { pan: k % 2 ? 0.4 : -0.4, to: this.s.g.line, bed: true }); } return true; } this.grow(i, s, t, ch, act); return act < 5; }
    return false;
  }

  private canon(s: number, t: number, act: number, title: boolean): void {
    const n = this.s, T = n.home(), r = into(T, 62), many = title ? 2 : act >= 5 ? 4 : act >= 3 ? 4 : act >= 1 ? 3 : 2; if (title && s >= 32) return;
    for (let k = 0; k < many; k++) {
      const q = CANON[k], u = s - q.late; if (u < 0) continue; const bar = Math.floor(u / 16), hit = SUBJECT[bar % 2].find(([w]) => w === u % 16); if (!hit) continue;
      const g = q.g * (title ? 0.5 : 1) * (bar % 2 ? 0.85 : 1), o = q.far ? { pan: q.pan, to: this.far(), bed: true, cut: 0.4 } : { pan: q.pan, to: title ? n.g.line : n.g.notes, bed: true, cut: k ? 0.45 : 0.7 };
      n.note(q.who, r + q.up + hit[1], t, g, o); if (!title && !q.far) this.forward(0.35, t + 0.3);
    }
  }

  /** The pack goes on low drums; the light's tune cuts through it, more often the nearer it is. */
  private hunt(i: number, s: number, t: number, ch: Chord, act: number, title: boolean): void {
    const n = this.s, G = n.g, T = n.home(), full = clamp(this.pack / 14), peace = act >= 5;
    if (!title && !peace) { if ((s % 16 === 3 || s % 16 === 6 || (s % 16 === 11 && act > 1) || (s % 16 === 14 && act > 2)) && chance(i) < 0.35 + full) { const f = hz(climb(ch, 45, s % 4)); n.drop(t, f * 1.7, f, 0.03, 0.16 + 0.1 * full, 0.006, 0.07, G.pulse, { bed: true, wave: G.bodyWave, pan: s % 8 < 4 ? -0.4 : 0.4 }); } }
    const near = title ? 0.35 : this.near, every = peace ? 16 : near > 0.6 ? 8 : 16, k = [0, 1, 2, 4].indexOf(s % every); if (k < 0 || near < 0.06) return;
    if (k === 0) this.lightAt = near; const a = Math.max(this.lightAt, near), r = into(T, 72), m = r - 12 + YOURS[k] + (peace ? 0 : 12 * Math.floor((s % 32) / 16) * (k === 2 ? 1 : 0)), x = this.lightX * 1.1, to = title ? G.line : G.notes;
    n.note('celesta', Math.min(m, 98), t, (peace ? 0.2 : 0.34) * a, { pan: x, to }); n.note('spark', Math.min(m, 98), t + 0.004, (peace ? 0.1 : 0.24) * a, { pan: x, to }); if (!title) this.forward((peace ? 0.2 : 0.5) * a, t + 0.35);
    if (peace && s % 32 < 16) n.note('you', into(T, 55) + YOURS[k] - 12, t + 0.002, 0.34, { pan: -x * 0.4, to: G.notes, bed: true }); // the old tune in the voice of the pack, under its own light
  }

  /** From grains to a sky. The instrument, its place and its pace all follow the size. */
  private grow(i: number, s: number, t: number, ch: Chord, act: number): void {
    const n = this.s, G = n.g, z = this.size, r = chance(i);
    if (z < 2) { const a = 1 - z / 2; if (r < 0.62) n.note('tick', 81 + 3 * Math.floor(r * 9), t, 1.5 * a * (0.5 + r), { pan: 1.6 * chance(i + 7) - 0.8, to: G.drive, bed: true }); if (s % 4 === 2 && r < 0.7) n.note('spark', climb(ch, 90, Math.floor(r * 6)), t, 0.2 * a, { pan: r > 0.35 ? 0.7 : -0.7, to: G.line, bed: true, cut: 0.1 }); }
    const every = z < 3 ? 2 : z < 4 ? 4 : 8, who: Timbre = z < 0.9 ? 'spark' : z < 1.8 ? 'pluck' : z < 2.8 ? 'harp' : z < 3.8 ? 'you' : 'string', base = 92 - 9 * Math.min(z, 4.6);
    if (s % every === 0 && act < 5) { const k = Math.floor(s / every), m = climb(ch, who === 'string' ? Math.min(base, 46) : base, FIGURE[SCALE][k % 8]); n.note(who, m, t, who === 'string' ? 0.5 : who === 'you' ? 0.34 : 0.3 - 0.06 * (k % 2), { pan: 0.55 * Math.sin(k * 0.9), to: G.line, bed: true, cut: z < 2 ? 0.3 : z < 4 ? 1.2 : undefined }); if (z >= 3.6) n.note('choir', climb(ch, 60, FIGURE[SCALE][(k + 3) % 8]), t, 0.12 + 0.07 * (z - 3.6), { pan: -0.5 * Math.sin(k * 0.9), rise: 0.7, to: G.line, bed: true }); }
    // the ground: a tap, a step, a drum, a slow tide
    const beat = z < 1 ? 8 : z < 3.6 ? 4 : z < 4.6 ? 8 : 16; if (s % beat === 0 && act < 5) { const f = 250 * 0.62 ** z + 34; n.drop(t, f * 1.9, f, 0.02 + 0.012 * z, 0.13 + 0.045 * z, 0.006 + 0.004 * z, 0.03 + 0.05 * z, G.pulse, { bed: true, wave: G.bodyWave }); }
    if (z >= 1 && z < 4 && s % 8 === 4) n.note('pbass', ch.bass + 12, t, 0.7, { to: G.drive, bed: true });
  }

  /** Still, time runs back: the bar from right to left, every note from its end to its beginning. */
  reverse(i: number, ch: Chord): void {
    const n = this.s, G = n.g, now = n.ctx.currentTime, s = mod(i, 16);
    if (s % 2 === 0) n.note(s % 4 ? 'harp' : 'you', climb(ch, 60, s >> 1), now, 0.36, { back: 0.3, pan: 0.6 * Math.sin(i), to: G.notes });
    if (s % 4 === 0) { const b = this.banks.pad; if (b) { const p = b.am.gain; p.cancelScheduledValues(now); p.setTargetAtTime(0.12, now, 0.012); p.setTargetAtTime(1.7, now + 0.07, 0.3); this.swept = true; } n.note('epiano', climb(ch, 48, 0), now, 0.3, { back: 0.45 }); }
  }

  // ------------------------------------------------------------------ events

  /** grain of dust: the smallest sound here, the first of the level and the last */
  mote(t: number, gain: number, k: number, pan = 0): Voice | null { const c = this.s.here(); this.s.note('tick', 84, t, 2.2 * gain, { pan }); return this.s.note('spark', climb(c, 86, k), t, gain, { pan, cut: 0.09 }); }

  /** True: nothing else shall sound for it. */
  event(e: GameEvent): boolean {
    if (this.level < EDGE) return false; const n = this.s, G = n.g, now = n.ctx.currentTime;
    if (this.level === DARK) return this.turned(e);
    switch (e.type) {
      case 'round': { // you left, and here you are: air once round your head, and the first note of what follows
        if (n.tooSoon('round', 0.8)) return true; const way = e.way.x < 0 ? -1 : 1, r = into(n.home(), 64);
        n.air('fast', 0.34, way * 0.9, -way * 0.9, 0, G.impact, 0.55); n.air('fast', 0.2, -way * 0.9, way * 0.9, now + 0.2, G.impact, 0.7); n.note('you', r, now, 0.6, { pan: way * 0.6 }); n.note('celesta', r + 12, now, 0.24, { pan: way * 0.6 }); this.turning = { at: now, x: panOf(e.pos.x), way }; return true;
      }
      case 'gather': if (this.level === EDGE && !e.out && !n.tooSoon('places', 0.4)) { // it rings where you are, and where you also are
        const c = n.here(), m = climb(c, 76, Math.min(6, Math.max(0, e.chain - 1))), t = Math.max(now, n.boomAt()), x = panOf(e.pos.x), v = 0.2 + 0.05 * clamp(e.n / 6);
        [[2, -0.85, 1], [4, 0.85, 0.8], [6, x, 0.6]].forEach(([k, p, g]) => { const w = n.grid(t + 0.05, k); n.note('celesta', m, w, v * g, { pan: p }); if (e.n > 1) n.note('harp', climb(c, m - 12, 1), w, v * g * 0.9, { pan: p, cut: 0.5 }); }); n.note('celesta', m, n.grid(t + 0.05, 8), v, { pan: -x, to: this.far() });
      } return false;
      case 'rewind': {
        if (n.tooSoon('rewind', 0.18)) return true; const c = n.here();
        if (e.on) { n.air(n.wind, 0.3, -0.6, 0.6, 0, G.notes, 2.6); n.drop(now, hz(climb(c, 72, 2)), hz(climb(c, 48, 0)), 0.12, 0.12, 0.03, 0.12, G.notes, { wave: G.bodyWave }); [4, 2, 0].forEach((s, i) => n.note('harp', climb(c, 69, s), now, 0.5, { back: 0.3 + 0.09 * i, pan: 0.5 - 0.5 * i })); }
        else { n.note('harp', climb(c, 57, 0), now, 0.4); n.note('celesta', climb(c, 74, 1), now + 0.01, 0.16); } return true;
      }
      case 'dust': { // up a scale as long as they come; at the top it begins again below
        const g = this.grain; g.k = now - g.at < 0.6 ? g.k + 1 : 0; g.at = now; if (n.tooSoon('dust', 0.05)) return true; const k = g.k % 12; this.mote(now, 0.26 * n.fresh('dust', 1.5, 0.04), k > 7 ? 14 - k : k, panOf(e.pos.x)); return true;
      }
      case 'swell': { // everything sinks round you, or, struck, shoots up again
        this.depth += 0.55 * e.by; if (e.by < 0) this.stood = this.depth * 12; if (n.hushed() || n.tooSoon('swell', 0.12)) return true; const c = n.here(), a = clamp(Math.abs(e.by) / 1.2, 0.25, 1), b = into(c.bass, 36);
        if (e.by > 0) { const t = Math.max(now, n.boomAt()); n.drop(t, hz(b + 24), hz(b + 5), 0.16, 0.34 * a, 0.03, 0.22, G.impact, { wave: G.bodyWave }); n.drop(t + 0.02, hz(b + 43), hz(b + 24), 0.2, 0.13 * a, 0.05, 0.25, G.notes, { wave: G.bodyWave, pan: -0.5 }); n.drop(t + 0.04, hz(b + 36), hz(b + 17), 0.22, 0.13 * a, 0.05, 0.25, G.notes, { wave: G.bodyWave, pan: 0.5 }); }
        else n.drop(now, hz(b + 17), hz(b + 41), 0.12, 0.16 * a, 0.02, 0.12, G.notes, { wave: G.bodyWave });
        return true;
      }
      case 'phase': if (e.phase === 'play') this.begin(); return false;
      default: return false;
    }
  }

  /** The Dark: the same events, seen from the other side. */
  private turned(e: GameEvent): boolean {
    const n = this.s, G = n.g, now = n.ctx.currentTime, c = n.here(), T = n.home(), cold = into(T, 72);
    switch (e.type) {
      case 'enter': return true; // the riser tells it
      case 'snap': if (!n.tooSoon('snap', 0.05)) { n.air(n.whip, e.count > 0 ? 0.5 : 0.26, panOf(e.from.x), panOf(e.to.x), 0, G.impact, 0.72); this.off('dread', 0.012); this.held = 0; } return true;
      case 'close': if (e.hollow.total > 0 && !n.tooSoon('swallow', 0.2)) { const x = panOf(e.hollow.c.x), a = clamp(0.4 + e.hollow.total / 8); n.air(n.wind, 0.2 * a, x, 0, 0, G.notes, 2.4); n.drop(now, hz(climb(c, 72, 0)), hz(climb(c, 45, 0)), 0.09, 0.2 * a, 0.02, 0.12, G.notes, { wave: G.bodyWave, pan: x }); } return true;
      case 'burn': case 'catch': { // one of you less: down, and down again
        if (n.tooSoon('lost', 0.045)) return true; const m = climb(c, 57, Math.max(0, 6 - ((e.n - 1) % 7))), x = panOf(e.pos.x), f = n.fresh('lost', 3, 0.05); n.note('epiano', Math.min(72, m), now, 0.4 * f, { pan: x, cut: 0.16 }); n.drop(now, hz(m), hz(m - 7), 0.07, 0.14 * f, 0.008, 0.06, G.notes, { wave: G.bodyWave, pan: x }); return true;
      }
      case 'gather': { // it has eaten; the floor goes, and the light is pleased with itself
        const a = clamp(0.35 + e.n / 8), b = into(c.bass, 36), x = panOf(e.pos.x), f = n.fresh('eaten', 5, 0.15); n.pump(0.25, 0.25 + 0.3 * a, 0.5);
        n.drop(now, hz(b + 19), hz(b - 5), 0.14, 0.62 * a * f, 0.012, 0.26, G.impact, { wave: G.bodyWave, pan: x * 0.4 }); n.note('string', b + 12, now, 0.5 * a, { pan: x * 0.4 }); n.note('epiano', climb(c, b + 12, 0) + 1, now + 0.02, 0.3 * a * f, { cut: 0.5 });
        [12, 16, 19].slice(0, e.n > 2 ? 3 : 2).forEach((m, i) => n.note('spark', Math.min(98, cold + m), now + 0.2 + 0.07 * i, 0.17 * a, { pan: this.lightX, cut: 0.14 })); return true;
      }
      case 'hurt': if (!n.tooSoon('hurt', 0.25)) this.feast(panOf(e.pos.x)); return true;
      case 'pick': if (!n.tooSoon('pick', 0.05)) n.note('spark', cold + 12, now, 0.1, { pan: panOf(e.pos.x), cut: 0.08 }); return true; // it mends itself
      case 'forget': if (!n.tooSoon('forget', 0.07)) { const m = climb(c, 55, (this.grain.k++ % 4) + 1), x = panOf(e.pos.x); n.note('epiano', m, now, 0.32, { pan: x }); n.note('choir', m, now, 0.2, { pan: x, cut: 0.6 }); } return true; // one more of you
      case 'heal': n.note('celesta', cold + 7, now, 0.2, { pan: this.lightX }); n.note('celesta', cold + 12, now + 0.16, 0.22, { pan: this.lightX }); return true;
      case 'blaze': if (!n.tooSoon('blaze', 0.3)) { n.air('fast', 0.2, panOf(e.pos.x), 0, now, G.impact, 0.8); [0, 4, 7, 12].forEach((m, i) => n.note('spark', Math.min(98, cold + m), now + 0.045 * i, 0.24, { pan: this.lightX })); } return true;
      case 'full': case 'thorn': case 'spark': case 'pair': case 'offer': return true;
      case 'scatter': { // all at once, to every side
        if (n.tooSoon('scatter', 0.2)) return true; const x = panOf(e.pos.x), many = 4 + Math.round(6 * clamp(this.pack / 12)), root = climb(c, 57, 0); n.air('fast', 0.26, x, x > 0 ? -0.8 : 0.8, 0, G.impact, 1.1); n.drop(now, 90, 190, 0.05, 0.34, 0.006, 0.08, G.impact, { wave: G.bodyWave });
        for (let i = 0; i < many; i++) n.note(i % 2 ? 'marimba' : 'pluck', climb(c, root, i % 7), now + 0.004 + 0.017 * i, 0.46 - 0.02 * i, { pan: clamp((i % 2 ? 1 : -1) * (0.15 + (0.75 * i) / many), -0.85, 0.85), cut: 0.25 }); this.off('dread', 0.02); this.held = 0; return true;
      }
      case 'passed': { // the light goes out. Nothing. Then the tune again, from the other side: first in your voice, then it is lit
        if (n.tooSoon('passed', 0.8)) return true; const x = panOf(e.pos.x), lo = into(T, 55), t = now + 0.95, gap = 0.17; this.off('dread', 0.01); this.held = 0; n.gap(0.8); if (now - this.broke > 0.05) n.air(n.glass, 0.2, x, 0, 0, G.impact, 0.8); // the touch itself may just have broken it n.drop(now, hz(cold + 12), hz(cold - 24), 0.09, 0.16, 0.009, 0.1, G.impact, { pan: x });
        YOURS.forEach((m, i) => { const w = t + gap * [0, 1, 2, 4][i], up = i / 3; n.note('you', lo - 12 + m, w, 0.56 - 0.1 * up, { pan: -x * (1 - up) }); n.note('choir', lo - 12 + m, w, 0.3 * (1 - up) + 0.1, { pan: -x, cut: 0.5 }); n.note('celesta', Math.min(98, cold - 12 + m), w, 0.08 + 0.26 * up, { pan: x }); });
        const z = t + gap * 4; n.note('string', into(T, 40), z, 0.4); if (e.left === 0) [0, 4, 7].forEach((m, i) => n.note('choir', into(T, 57) + m, z, 0.34, { pan: [-0.6, 0.6, 0][i] })); this.forward(0.6, z + 0.8); return true;
      }
      case 'phase': if (e.phase === 'play') this.begin(); return false;
      default: return false;
    }
  }

  /** You have touched the light: it breaks, and the whole pack cries out. */
  private feast(x: number): void {
    const n = this.s, G = n.g, now = n.ctx.currentTime, c = n.here(), root = climb(c, 57, 0); this.broke = now; n.warm(4, 3, x); n.air(n.glass, 0.17, x, -x, now + 0.012, G.impact, 0.95);
    [0, 1, 2, 3, 4, 5, 7].forEach((s, i) => n.note(i % 2 ? 'harp' : 'marimba', climb(c, root, s), now + 0.05 + 0.034 * i, 0.5 - 0.03 * i, { pan: (i % 2 ? 1 : -1) * (0.2 + 0.09 * i), to: G.notes }));
    [0, 2, 3].forEach((s, i) => n.note('choir', climb(c, root, s), now + 0.03, 0.42, { pan: [-0.7, 0.7, 0][i], cut: 1.4 }));
  }
}
