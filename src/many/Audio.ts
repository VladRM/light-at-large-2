/**
 * The score of EVERYONE. A generative bed at 96 BPM in the sound world of src/audio, bent by time and closed by danger;
 * every star resolves: the key falls a fifth, the boom is the new downbeat.
 */
import { FIELD } from './types';
import type { AudioLike, GameEvent, Phase, Vec, View } from './types';
import { KEYS, climb, hz } from '../audio/harmony';
import type { Chord } from '../audio/harmony';
import type { Timbre } from '../audio/voices';
import { OPEN, buildGraph } from './audio/graph';
import type { Graph } from './audio/graph';
import { Sampler } from './audio/sampler';

const NOMINAL = 96 / 60;
const LOOK = 0.14;
const MAX_VOICES = 40;
const MAX_NOTES = 30;
/** which chords each movement walks through; the travelling key is added on top */
const SET = [0, 0, 1, 2, 3, 5];
const LEVEL: Record<Timbre, number> = {
  you: 1, marimba: 0.72, harp: 0.7, epiano: 0.74, choir: 0.98, celesta: 0.7, rose: 0.8, string: 0.62, mote: 0.09, soft: 0.3, pluck: 0.8, spark: 0.8, pbass: 0.8, tick: 0.3,
};
const UP = Float32Array.from({ length: 65 }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / 64));

/** env: a gain nobody else automates, so a voice can always be let go without a jump */
interface Voice { note: boolean; bed: boolean; env: GainNode; src: AudioScheduledSourceNode[]; nodes: AudioNode[]; start: number; end: number; /** already let go */ gone?: boolean }
interface NoteOpt { pan?: number; to?: AudioNode; bed?: boolean; /** seconds of slow rise */ rise?: number; /** cut after */ cut?: number }

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mod = (a: number, n: number) => ((a % n) + n) % n;
const panOf = (p: Vec) => clamp((p.x / FIELD.x) * 0.65, -0.7, 0.7);

export class Score implements AudioLike {
  private ctx: BaseAudioContext | null = null;
  private live: AudioContext | null = null;
  private g!: Graph;
  private muted = false;
  private sampler = new Sampler();
  private voices: Voice[] = [];
  private set = new WeakMap<AudioParam, number>();

  // beat(t) = b0 + (t - t0) * rate, unwrapped; steps are sixteenths
  private b0 = 0; private t0 = 0; private rate = NOMINAL; private nextStep = 0; private running = false;
  private held = false;

  private phase: Phase = 'title';
  private movement = 0;
  private key = 0; // index into KEYS, follows the movement at the next chord
  private tr = 0; // semitones the harmony has travelled
  private slow = 1; private danger = 0; private one = 0; private ready = false; private chain = 0;
  private starsMade = 0; private joined = 0;
  private union: { v: Voice; parts: { g: GainNode; a: number; from: number }[] } | null = null;
  private farewell: Voice[] = [];

  private last: Record<string, number> = {};
  private catchAt = -1; private readyAt = -9; private boomAt = -9;
  private tells: { v: Voice; x: number }[] = [];

  constructor(offline?: BaseAudioContext) { if (offline) this.build(offline); }

  async start(): Promise<void> {
    try {
      if (!this.live) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.live = new Ctor({ latencyHint: 'interactive' });
        this.build(this.live);
        const wake = () => { if (this.live && this.live.state !== 'running') void this.live.resume().catch(() => {}); };
        for (const type of ['pointerdown', 'pointerup', 'keydown', 'touchend']) window.addEventListener(type, wake, { passive: true });
      }
      // resume() may stay pending without a gesture: never let the game wait for it
      if (this.live.state !== 'running') await Promise.race([this.live.resume(), new Promise<void>((r) => setTimeout(r, 400))]);
    } catch (e) { console.warn('audio unavailable', e); }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.g.out.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, m ? 0.08 : 0.25);
  }

  get stats() { return { voices: this.alive, all: this.voices.length, buffers: this.sampler.size, queue: this.sampler.left, key: this.tr, rate: this.rate }; }

  private build(ctx: BaseAudioContext): void { this.ctx = ctx; this.g = buildGraph(ctx, this.muted); }
  private asleep(): boolean { return !this.ctx || (!!this.live && this.live.state !== 'running'); }
  private to(p: AudioParam, v: number, tau: number): void {
    const last = this.set.get(p);
    if (last !== undefined && Math.abs(last - v) <= 0.015 * Math.max(Math.abs(last), 0.05)) return;
    this.set.set(p, v); p.setTargetAtTime(v, this.ctx!.currentTime, tau);
  }
  /** Rate limit: true if `name` sounded less than `gap` seconds ago. */
  private tooSoon(name: string, gap: number): boolean {
    const now = this.ctx!.currentTime;
    if (now - (this.last[name] ?? -9) < gap) return true;
    this.last[name] = now; return false;
  }

  // ------------------------------------------------------------------ harmony and clock

  private beatAt(t: number): number { return this.b0 + (t - this.t0) * this.rate; }
  private timeOf(b: number): number { return this.t0 + (b - this.b0) / this.rate; }
  private chordAt(beat: number): Chord {
    const c = KEYS[this.key].chords[Math.floor(mod(beat, 16) / 4)], bass = c.bass + this.tr;
    return { name: c.name, bass: bass < 32 ? bass + 12 : bass > 44 ? bass - 12 : bass, pad: c.pad.map((m) => m + this.tr), tones: c.tones.map((m) => mod(m + this.tr, 12)) };
  }
  private here(): Chord { return this.chordAt(this.beatAt(this.ctx!.currentTime) + 0.02); }

  /** The bed takes up a new first beat at `t`. */
  private downbeat(t: number, fade: number): void {
    this.fadeBed(fade);
    this.key = SET[this.movement] ?? 0;
    this.b0 = 0; this.t0 = t; this.nextStep = 0; this.running = true;
  }

  // ------------------------------------------------------------------ voices

  private keep(v: Voice): Voice {
    this.voices.push(v);
    let left = v.src.length;
    for (const s of v.src) s.onended = () => {
      if (--left > 0) return;
      for (const n of v.nodes) n.disconnect();
      if (v.bed) for (const x of v.src) { const d = (x as OscillatorNode).detune; if (d) try { this.g.bend.disconnect(d); } catch { /* was not bent */ } }
      const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1);
    };
    return v;
  }

  private release(v: Voice, tau: number): void {
    const now = this.ctx!.currentTime;
    if (v.end <= now) return;
    const stop = Math.min(v.end, now + tau * 10);
    v.env.gain.cancelScheduledValues(now); v.env.gain.setTargetAtTime(0, now, tau);
    for (const s of v.src) s.stop(stop);
    v.end = stop; v.gone = true;
  }
  private fadeBed(sec: number): void { for (const v of [...this.voices]) if (v.bed) this.release(v, sec / 4); }

  /** Voices that still count: one that was let go is silent within a tenth of a second. */
  private get alive(): number { let n = 0; for (const v of this.voices) if (!v.gone) n++; return n; }
  /** Makes room; false if there is none. */
  private room(bed: boolean): boolean {
    if (this.voices.length >= MAX_VOICES + 16) return false;
    const on = this.voices.filter((v) => v.note && !v.gone);
    if (on.length < MAX_NOTES && this.alive < MAX_VOICES) return true;
    if (bed) return false; // the bed never takes a voice from the game
    const pick = (l: Voice[]) => l.reduce<Voice | null>((a, v) => (!a || v.start < a.start ? v : a), null);
    const old = pick(on.filter((v) => v.bed)) ?? pick(on);
    if (old) this.release(old, 0.012);
    return !!old;
  }

  private note(t: Timbre, midi: number, when: number, gain: number, o: NoteOpt = {}): Voice | null {
    const ctx = this.ctx!, bed = !!o.bed;
    if (gain < 0.0015 || !this.room(bed)) return null;
    const at = Math.max(when, ctx.currentTime + (o.rise ? 0.01 : 0)), [buf, rate] = this.sampler.get(t, midi);
    const src = ctx.createBufferSource(), env = ctx.createGain(), p = ctx.createStereoPanner(), nodes: AudioNode[] = [src, env, p];
    src.buffer = buf; src.playbackRate.value = rate; p.pan.value = clamp(o.pan ?? 0, -0.75, 0.75); env.gain.value = gain * LEVEL[t];
    if (bed && src.detune) this.g.bend.connect(src.detune);
    let head: AudioNode = src, end = at + buf.duration / rate;
    if (o.rise || o.cut) {
      const s = ctx.createGain(), q = s.gain; head = src.connect(s); nodes.push(s);
      if (o.rise) { q.setValueAtTime(0, at); q.setValueCurveAtTime(UP.map((x) => x * x), at, o.rise); }
      if (o.cut) { q.setTargetAtTime(0, at + Math.max(o.cut, (o.rise ?? 0) + 0.005), 0.03); end = Math.min(end, at + o.cut + 0.35); }
    }
    head.connect(env); env.connect(p); p.connect(o.to ?? this.g.notes);
    src.start(at); if (o.cut) src.stop(end);
    return this.keep({ note: true, bed, env, src: [src], nodes, start: at, end: bed ? end + 2 : end });
  }

  private air(name: keyof Graph['swish'], gain: number, a: number, z = a, when = 0, to: AudioNode = this.g.notes, speed = 1): void {
    if (!this.room(false)) return;
    const ctx = this.ctx!, t = Math.max(when, ctx.currentTime), src = ctx.createBufferSource(), env = ctx.createGain(), p = ctx.createStereoPanner();
    src.buffer = this.g.swish[name]; src.playbackRate.value = speed; env.gain.value = gain;
    p.pan.setValueAtTime(a, t); p.pan.linearRampToValueAtTime(z, t + 0.2);
    src.connect(env); env.connect(p); p.connect(to); src.start(t);
    this.keep({ note: true, bed: false, env, src: [src], nodes: [src, env, p], start: t, end: t + src.buffer.duration / speed });
  }

  /** A tone whose pitch glides f0 -> f1 (time constant) and dies with `decay`. */
  private drop(t: number, f0: number, f1: number, glide: number, gain: number, attack: number, decay: number, to: AudioNode, o: { wave?: PeriodicWave; bed?: boolean; pan?: number } = {}): void {
    if (this.alive >= MAX_VOICES + 3) return;
    const ctx = this.ctx!, osc = ctx.createOscillator(), e = ctx.createGain(), env = ctx.createGain(), p = ctx.createStereoPanner(), end = t + attack + decay * 9;
    if (o.wave) osc.setPeriodicWave(o.wave);
    osc.frequency.setValueAtTime(f0, t); osc.frequency.setTargetAtTime(f1, t, glide);
    e.gain.setValueAtTime(0, t); for (let i = 8; i <= 64; i += 8) e.gain.linearRampToValueAtTime(gain * UP[i], t + (attack * i) / 64); // rounded: no corner to hear
    e.gain.setTargetAtTime(0, t + attack, decay);
    p.pan.value = o.pan ?? 0;
    osc.connect(e); e.connect(env); env.connect(p); p.connect(to); osc.start(t); osc.stop(end);
    this.keep({ note: false, bed: !!o.bed, env, src: [osc], nodes: [osc, e, env, p], start: t, end });
  }

  // ------------------------------------------------------------------ events

  onEvent(e: GameEvent): void {
    if (e.type === 'pause') this.held = e.on;
    if (e.type === 'star') this.starsMade++;
    if (this.asleep()) return;
    const now = this.ctx!.currentTime;
    switch (e.type) {
      case 'enter': this.enter(e.count, e.ready); break;
      case 'leap': this.leap(e); break;
      case 'catch': this.fall(e.n, panOf(e.pos)); break;
      case 'star': this.star(e.n, e.chain, panOf(e.pos)); break;
      case 'fail': this.fail(panOf(e.pos)); break;
      case 'hurt': this.hurt(panOf(e.pos)); break;
      case 'heal': {
        if (this.tooSoon('heal', 0.3)) break;
        const c = this.here(), t = Math.max(now + 0.5, this.boomAt + 0.55); // after the boom which gave it
        this.note('celesta', climb(c, 74, 0), t, 0.42, { pan: -0.15 }); this.note('celesta', climb(c, 74, 2), t + 0.13, 0.48, { pan: 0.15 });
        this.note('you', climb(c, 62, 2), t + 0.13, 0.22);
        break;
      }
      case 'tell': this.tell(panOf(e.pos)); break;
      case 'dart': {
        const x = panOf(e.pos);
        const i = this.tells.reduce((b, q, k) => (b < 0 || Math.abs(q.x - x) < Math.abs(this.tells[b].x - x) ? k : b), -1);
        if (i >= 0) this.release(this.tells.splice(i, 1)[0].v, 0.012);
        if (this.tooSoon('dart', 0.06)) break;
        this.air('whip', 0.2, x, -x * 0.6); this.drop(now, 330, 120, 0.035, 0.16, 0.006, 0.05, this.g.notes, { pan: x });
        break;
      }
      case 'spawn': if (!this.tooSoon('spawn', 0.22)) this.air('breath', 0.035, panOf(e.pos), undefined, 0, this.g.notes, 0.85 + 0.3 * mod(now * 7.3, 1)); break;
      case 'touch': this.touch(); break;
      default: break;
    }
  }

  /** One note per body in the ring; the one that makes the ring golden closes the chord. */
  private enter(count: number, ready: boolean): void {
    const now = this.ctx!.currentTime, c = this.here(), k = Math.max(0, Math.round(count) - 1);
    if (this.tooSoon('enter' + Math.min(count, 12), 0.16)) return;
    const m = climb(c, 60, Math.min(k, 9)), wide = ((k % 3) - 1) * 0.2;
    if (!ready) {
      this.note('marimba', m, now, Math.min(0.6, 0.4 + 0.06 * k), { pan: wide });
      return;
    }
    const again = now - this.readyAt < 1; this.readyAt = now;
    const v = again ? 0.6 : 1;
    this.note('marimba', m, now, 0.6 * v); this.note('you', m, now, 0.38 * v); this.note('harp', climb(c, 60, 0), now, 0.28 * v, { pan: -0.3 });
    if (again) return;
    this.note('celesta', climb(c, m, 1), now + 0.075, 0.36, { pan: 0.25 }); this.note('celesta', climb(c, m, 2), now + 0.15, 0.4, { pan: -0.25 });
  }

  private leap(e: Extract<GameEvent, { type: 'leap' }>): void {
    if (this.tooSoon('leap', 0.05)) return;
    const now = this.ctx!.currentTime, a = panOf(e.from), z = panOf(e.to), c = this.here(), big = e.held >= 2;
    this.air(e.kind === 'swift' ? 'fast' : e.kind === 'heavy' ? 'dull' : 'go', 0.2 + 0.06 * clamp(e.close), a, z);
    // you, over there: a small note says who
    this.note(e.kind === 'heavy' ? 'epiano' : e.kind === 'swift' ? 'pluck' : 'harp', climb(c, e.kind === 'heavy' ? 48 : e.kind === 'swift' ? 74 : 62, 1), now + 0.09, 0.34, { pan: z });
    // the inhale: air and choir drawn towards the place you left
    if (big) {
      const l = 0.5; // the hollow stays open that long
      this.note('choir', climb(c, 60, 0), now + 0.02, 0.5, { pan: a - 0.3, rise: l, cut: l }); this.note('choir', climb(c, 60, 2), now + 0.02, 0.42, { pan: a + 0.3, rise: l, cut: l });
      this.drop(now, c.bass > 38 ? hz(c.bass) : hz(c.bass + 12), hz(c.bass + 19), 0.4, 0.13, l, 0.03, this.g.notes, { pan: a * 0.5 });
      if (e.close > 0.6) for (let i = 0; i < 3; i++) this.note('spark', climb(c, 79, i), now + 0.05 + i * 0.05, 0.16, { pan: z }); // that was close
    }
    const d = this.g.duck.gain; d.cancelScheduledValues(now);
    d.setTargetAtTime(big ? 0.22 : 0.5, now, 0.05); d.setTargetAtTime(1, now + (big ? 0.85 : 0.35), 0.35);
  }

  /** One more has fallen in. */
  private fall(n: number, pan: number): void {
    const now = this.ctx!.currentTime, t = Math.max(now, this.catchAt + 0.03);
    if (t - now > 0.13) return;
    this.catchAt = t;
    const k = n <= 11 ? n - 1 : 8 + (n % 4), c = this.here(), m = climb(c, 57, k), b = clamp((n - 1) / 9), side = pan * 0.6 + (n % 2 ? 0.25 : -0.25);
    this.note('pluck', m, t, 0.5 + 0.16 * b, { pan: side });
    if (n < 12) this.note('spark', m + (m < 82 ? 12 : 0), t + 0.004, 0.1 + 0.24 * b, { pan: -side });
  }

  /** The reward: a breath of nothing, then the deep warm hit and the chord which opens over it. */
  private star(n: number, chain: number, pan: number): void {
    const now = this.ctx!.currentTime, t = now + 0.075, G = this.g;
    const size = clamp((n - 2) / 5), ch = clamp((chain - 1) / 5), near = now - this.boomAt < 0.45;
    if (near) { this.fall(3 + n, pan); this.note('celesta', climb(this.here(), 74, chain % 4), now + 0.05, 0.4, { pan }); return; } // two at once: one boom, one more light
    this.boomAt = t;
    for (const v of [...this.voices]) if (v.note) this.release(v, 0.014);
    this.tells = [];
    // near silence, then the world comes back slowly behind the chord
    for (const p of [G.dip.gain, G.duck.gain, G.veil.frequency]) p.cancelScheduledValues(now);
    G.veil.frequency.setTargetAtTime(OPEN, now, 0.05);
    G.dip.gain.setTargetAtTime(0.03, now, 0.012); G.dip.gain.setTargetAtTime(1, t, 0.05);
    G.duck.gain.setTargetAtTime(0.1, now, 0.012); G.duck.gain.setTargetAtTime(1, t + 0.45, 0.5);
    this.tr = this.tr + 5 > 5 ? this.tr - 7 : this.tr + 5; // down a fifth: every star is an arrival
    this.downbeat(t, 0.08);
    const c = this.chordAt(0), big = 0.7 + 0.5 * size + 0.15 * ch;
    // boom: sub, body for small speakers, a skin, moved air
    const f = hz(c.bass > 38 ? c.bass - 12 : c.bass), fb = hz(c.bass > 38 ? c.bass : c.bass + 12);
    this.drop(t, f * 3.2, Math.max(f, 38), 0.035, 0.78 * big, 0.01, 0.24 + 0.2 * size, G.impact);
    this.drop(t, fb * 2, fb, 0.03, 0.8 * big, 0.012, 0.15 + 0.1 * size, G.impact, { wave: G.bodyWave }); // what a laptop can play of it
    this.note('pbass', c.bass + 12, t, 0.7 * big, { to: G.impact }); this.air('air', 0.1 + 0.08 * size, pan * 0.4, 0, t, G.impact, 1.05 - 0.3 * size);
    // the chord, wide
    const root = climb(c, 57, 0), up = Math.min(2, Math.floor(ch * 3));
    this.note('string', c.bass + 12, t + 0.01, 0.5, { to: G.chord });
    [0, 2, 3, 5].forEach((s, i) => this.note(i % 2 ? 'you' : 'harp', climb(c, root, s + up), t + 0.008 + i * 0.014, (0.62 - 0.05 * i) * big, { pan: [-0.6, 0.6, -0.25, 0.3][i], to: G.chord }));
    [1, 2, 4].slice(0, 2 + Math.round(size)).forEach((s, i) => this.note('choir', climb(c, root, s + up), t + 0.03, 0.4 * big, { pan: [-0.7, 0.7, 0][i], to: G.chord }));
    // shimmer: runs up and out, longer with every body and every link of the chain
    const many = Math.min(12, 3 + Math.round(n * 0.7) + Math.min(3, chain - 1)), gap = 0.062 - 0.012 * size;
    for (let i = 0; i < many; i++) {
      const m = climb(c, 72, i < 7 ? i : 7 - (i % 3)), q = i / many;
      this.note('celesta', m, t + 0.12 + i * gap * (1 + 0.35 * q), (0.5 - 0.2 * q) * (0.85 + 0.3 * size), { pan: (i % 2 ? 1 : -1) * (0.25 + 0.5 * q), to: G.chord });
      if (i % 3 === 2) this.note('spark', m + 12, t + 0.15 + i * gap * (1 + 0.35 * q), 0.3 * (0.8 + 0.4 * size), { pan: (i % 2 ? -0.7 : 0.7), to: G.chord }); // dust
    }
  }

  private fail(pan: number): void {
    if (this.tooSoon('fail', 0.2)) return;
    const now = this.ctx!.currentTime, c = this.here(), m = climb(c, 48, 1);
    this.drop(now, hz(m), hz(m - 4), 0.3, 0.3, 0.025, 0.17, this.g.notes, { pan: pan * 0.6 });
    this.drop(now + 0.04, hz(m - 5), hz(m - 10), 0.35, 0.24, 0.03, 0.2, this.g.notes, { pan: pan * 0.4 });
    this.air('dull', 0.09, pan, pan * 0.5, 0, this.g.notes, 0.6);
  }

  private hurt(pan: number): void {
    if (this.tooSoon('hurt', 0.25)) return;
    const now = this.ctx!.currentTime, G = this.g, f = G.veil.frequency, d = G.dip.gain, b = this.here().bass;
    for (const q of [f, d]) q.cancelScheduledValues(now);
    f.setTargetAtTime(330, now, 0.03); f.setTargetAtTime(OPEN, now + 0.55, 0.22);
    d.setTargetAtTime(0.35, now, 0.03); d.setTargetAtTime(1, now + 0.5, 0.25);
    this.drop(now, hz(b) * 2, hz(b > 38 ? b - 12 : b), 0.05, 0.62, 0.012, 0.16, G.impact, { pan: pan * 0.3 });
    this.note('epiano', b + 12, now, 0.5, { pan: pan * 0.4, to: G.impact }); this.note('soft', b + 19, now + 0.02, 0.8, { to: G.impact });
  }

  /** It draws its line: a thin tone that rises until the dart. */
  private tell(x: number): void {
    if (this.tooSoon('tell', 0.09) || this.alive > MAX_VOICES - 4) return;
    const ctx = this.ctx!, t = ctx.currentTime, l = 0.85, m = climb(this.here(), 69, 0), o = ctx.createOscillator(), e = ctx.createGain(), env = ctx.createGain(), p = ctx.createStereoPanner();
    o.setPeriodicWave(this.g.airWave[0]); o.frequency.setValueAtTime(hz(m), t); o.frequency.exponentialRampToValueAtTime(hz(m + 12), t + l);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.05, t + l * 0.8); e.gain.linearRampToValueAtTime(0, t + l + 0.25);
    p.pan.value = x; o.connect(e); e.connect(env); env.connect(p); p.connect(this.g.notes); o.start(t); o.stop(t + l + 0.27);
    this.tells = this.tells.filter((q) => q.v.end > t);
    this.tells.push({ x, v: this.keep({ note: false, bed: false, env, src: [o], nodes: [o, e, env, p], start: t, end: t + l + 0.27 }) });
  }

  // ------------------------------------------------------------------ the last union

  private touch(): void {
    if (this.union) return;
    const ctx = this.ctx!, t = ctx.currentTime, c = this.homeChord(), env = ctx.createGain(), nodes: AudioNode[] = [env], src: OscillatorNode[] = [], parts: { g: GainNode; a: number; from: number }[] = [];
    this.fadeBed(3); this.joined = 0;
    env.gain.value = 1; env.connect(this.g.one);
    const T = c.bass;
    // from one tone (the fifth in the middle) outwards, down to the root and up to the ninth and the light above
    const plan: [number, number, number][] = [[T + 31, 0.16, -0.15], [T + 24, 0.15, 0.03], [T + 28, 0.12, 0.14], [T + 12, 0.17, 0.22], [T + 38, 0.08, 0.32], [T + 19, 0.12, 0.4], [T + 40, 0.07, 0.5], [T, 0.24, 0.55], [T + 43, 0.05, 0.66], [T + 50, 0.03, 0.78], [T + 55, 0.022, 0.86]];
    plan.forEach(([m, a, from], i) => {
      const g = ctx.createGain(), p = ctx.createStereoPanner(); g.gain.value = 0; p.pan.value = m < T + 20 ? 0 : (i % 2 ? 1 : -1) * 0.5; g.connect(p); p.connect(env); nodes.push(g, p); parts.push({ g, a, from });
      for (const s of [0, 1]) { const o = ctx.createOscillator(); o.setPeriodicWave(this.g.wave[s]); o.frequency.value = hz(m); o.detune.value = s ? 3 + i * 0.4 : -1.5; o.connect(g); o.start(t); src.push(o); nodes.push(o); }
    });
    this.union = { parts, v: this.keep({ note: false, bed: false, env, src, nodes, start: t, end: Infinity }) };
    this.note('you', T + 31, t, 0.5); this.note('celesta', T + 43, t + 0.02, 0.2);
  }
  private homeChord(): { bass: number; tones: number[] } { const k = 38 + this.tr; return { bass: k < 33 ? k + 12 : k, tones: [2, 4, 6, 9].map((m) => mod(m + this.tr, 12)) }; }

  private openUnion(): void {
    const u = this.union; if (!u) return;
    for (const p of u.parts) this.to(p.g.gain, p.a * smooth(p.from, p.from + 0.3, this.one), 0.3);
    this.to(this.g.one.gain, 0.36, 0.5); this.to(this.g.oneLp.frequency, 320 * 12 ** smooth(0, 1, this.one), 0.3);
    // your stars come home one after the other
    const all = Math.min(16, Math.max(6, this.starsMade)), want = Math.floor(smooth(0.12, 0.95, this.one) * all), c = { name: '', pad: [], ...this.homeChord() };
    if (this.joined < want) { const i = this.joined++; this.note(i % 3 === 1 ? 'harp' : 'celesta', climb(c, 66, i % 9), this.ctx!.currentTime, 0.2 + 0.1 * this.one, { pan: 0.7 * Math.sin(i * 2.4) * (1 - this.one) }); }
  }

  /** The chord lets go, a rest, and one note, home. */
  private lastNote(): void {
    this.fadeBed(2);
    const T = this.homeChord().bass, t = this.ctx!.currentTime + (this.union ? 3.4 : 2.2);
    if (this.union) { this.release(this.union.v, 0.8); this.union = null; }
    this.farewell = [this.note('you', T + 24, t, 0.95), this.note('string', T, t, 0.55), this.note('celesta', T + 36, t + 0.02, 0.2)].filter((v): v is Voice => !!v);
  }

  // ------------------------------------------------------------------ bed

  private chord(c: Chord, t: number): void {
    const ctx = this.ctx!, len = 4 / this.rate, M = this.movement;
    const layer = (freqs: number[], wave: PeriodicWave[], level: number, bus: AudioNode, det: number, a: number, r: number, spread: number) => {
      if (this.alive >= MAX_VOICES) return;
      const e = ctx.createGain(), env = ctx.createGain(), l = ctx.createStereoPanner(), rr = ctx.createStereoPanner(), src: OscillatorNode[] = [], end = t + len + r + 0.05;
      l.pan.value = -spread; rr.pan.value = spread; l.connect(e); rr.connect(e); e.connect(env); env.connect(bus);
      freqs.forEach((m, i) => { for (const s of det ? [-1, 1] : [0]) {
        const o = ctx.createOscillator(); o.setPeriodicWave(wave[s > 0 ? 1 : 0]); o.frequency.value = hz(m); o.detune.value = s * (det + i * 0.6); this.g.bend.connect(o.detune);
        o.connect((i + (s > 0 ? 1 : 0)) % 2 ? rr : l); o.start(t); o.stop(end); src.push(o);
      } });
      e.gain.setValueAtTime(0, t); e.gain.setValueCurveAtTime(UP.map((x) => x * level), t, a); e.gain.setValueCurveAtTime(UP.map((x) => (1 - x) * level), t + Math.max(a + 0.01, len), r);
      this.keep({ note: false, bed: true, env, src, nodes: [...src, l, rr, e, env], start: t, end });
    };
    layer(c.pad, this.g.wave, 0.06, this.g.pad, 2, 0.9, 1.4, 0.55);
    layer([c.bass], this.g.bassWave, 0.15, this.g.bass, 0, 0.12, 0.6, 0);
    if (M >= 2 && this.phase === 'play') layer([c.pad[1] + 12, c.pad[3] + 12], this.g.airWave, 0.028, this.g.air, 5, 1, 1.4, 0.7);
  }

  private step(i: number): void {
    const s = mod(i, 64), t = Math.max(this.timeOf(i / 4), this.ctx!.currentTime + 0.012), M = this.movement, G = this.g;
    if (s % 16 === 0) this.key = SET[M] ?? 0;
    const c = this.chordAt(s / 4);
    if (s % 16 === 0) this.chord(c, t);
    if (this.phase === 'title') { if (s % 16 === 6 || s % 32 === 26) this.note('celesta', climb(c, 69, s % 5), t, 0.16, { pan: 0.4 * Math.sin(i), to: G.line, bed: true }); return; }
    if (this.phase !== 'play') return;
    // heart: every second beat, every beat, then twice a beat
    const d = this.danger;
    if (d > 0.2 && (s % 8 === 0 || (s % 4 === 0 && d > 0.42) || (s % 2 === 0 && d > 0.84))) {
      const v = 0.42 * smooth(0.2, 1, d) * (s % 4 ? 0.6 : 1), gap = (0.3 - 0.14 * d) * (NOMINAL / this.rate);
      this.drop(t, 116, 62, 0.03, v * 0.95, 0.012, 0.06, G.heart, { bed: true, wave: G.bodyWave });
      if (s % 4 === 0) this.drop(t + gap, 100, 54, 0.03, v * 0.6, 0.014, 0.05, G.heart, { bed: true, wave: G.bodyWave });
    }
    if (M >= 5) { if (s % 16 === 8) this.note('harp', climb(c, 62, (i >> 4) % 4), t, 0.3, { to: G.line, bed: true }); return; }
    if (s % 4 === 0 && (M >= 1 || s % 8 === 0)) this.drop(t, 96, 54, 0.04, s % 16 === 0 ? 0.3 : 0.18, 0.012, 0.06, G.pulse, { bed: true });
    // the figure: every second eighth, then all
    if (s % 2 === 0) {
      const k = s / 2;
      if (M >= 3 || k % 2 || (M >= 2 && k % 4 === 2)) this.note('soft', climb(c, 66, [0, 2, 4, 3, 5, 4, 2, 3][k % 8]), t, 1 - 0.25 * (k % 2), { pan: 0.5 * Math.sin(k * 0.9), to: G.arp, bed: true });
      if (M >= 1) { const q = k % 8, root = c.bass + (c.bass < 40 ? 12 : 0); if (M >= 2 || q % 4 === 0 || q === 3) this.note('pbass', q === 3 || q === 6 ? climb(c, root + 5, 1) : q === 7 ? root + 12 : root, t, q % 4 === 0 ? 1 : 0.7, { to: G.drive, bed: true }); }
    }
    if (M >= 1 && (s % 4 === 2 || (M >= 3 && s % 2 === 1))) this.note('tick', 83, t, s % 4 === 2 ? 0.8 : 0.4, { pan: s % 8 < 4 ? 0.3 : -0.3, to: G.drive, bed: true });
    if (M >= 1 && s % 8 === 4) this.note('marimba', climb(c, 55, [1, 3, 2, 0][(s >> 3) % 4]), t, 0.3, { pan: -0.35, to: G.line, bed: true });
    if (M >= 3 && s % 16 === 14) this.note('harp', climb(c, 67, (s >> 4) % 3), t, 0.24, { pan: 0.4, to: G.line, bed: true });
    if (M >= 4 && s % 16 === 10) this.note('string', c.bass + 12, t, 0.4, { pan: 0.1, to: G.line, bed: true });
    // enough of them are in the ring: a small light on every off-beat, for as long as it is true
    if (this.ready && s % 4 === 2) this.note('celesta', climb(c, 76, (s >> 2) % 3), t, 0.2, { pan: s % 8 < 4 ? -0.3 : 0.3, to: G.notes, bed: true });
  }

  private mix(): void {
    const G = this.g, M = this.movement, p = this.phase, E = clamp(M / 4), still = this.held || p === 'end';
    let pad = 0, air = 0, bass = 0, pulse = 0, arp = 0, drive = 0, line = 0.8, cut = 620, bed = 0.44, tau = 0.8;
    if (p === 'title') { pad = 1.2; bass = 0.3; bed = 0.6; tau = 1.4; }
    else if (p === 'down') { pad = 0.8; bass = 0.35; cut = 380; tau = 0.4; }
    else if (M >= 5) { pad = 0.8; bass = 0.3; line = 0.6; cut = 560; tau = 1.5; }
    else { pad = 0.72 + 0.2 * E; air = 0.7 * E; bass = 0.55 + 0.35 * E; pulse = 0.5 + 0.25 * E; arp = 0.45 + 0.4 * E; drive = 0.35 + 0.4 * E; cut = 650 + 600 * E + 90 * Math.min(4, this.chain); }
    if (this.union) bed *= 1 - smooth(0, 0.3, this.one);
    this.to(G.pad.gain, pad, tau); this.to(G.air.gain, air, tau); this.to(G.bass.gain, bass, tau); this.to(G.pulse.gain, pulse, tau);
    this.to(G.arp.gain, arp, tau); this.to(G.drive.gain, drive, tau); this.to(G.line.gain, line, tau); this.to(G.padLp.frequency, cut, tau);
    this.to(G.bed.gain, still ? 0 : bed, 0.2);
    // fear closes the room; slowed time sinks and muffles it, and lets it snap back
    const s = p === 'play' ? 1 - this.slow : 0, d = p === 'play' ? smooth(0.3, 1, this.danger) : 0;
    this.to(G.bedLp.frequency, Math.max(240, 12000 * 0.075 ** d * 0.1 ** Math.min(1, s * 1.3)), s > 0.05 ? 0.05 : 0.14);
    this.to(G.bend.offset, -500 * Math.min(1, s / 0.7), s > (this.sank ?? 0) ? 0.07 : 0.035); this.sank = s;
    this.to(G.heart.gain, still ? 0 : 1 + 0.5 * s, 0.1);
  }
  private sank = 0;

  // ------------------------------------------------------------------ frame

  update(v: View, dt: number): void {
    const was = this.phase, M = v.movement;
    this.phase = v.phase; this.slow = clamp(v.slow, 0.05); this.one = clamp(v.one); this.ready = v.ring.ready && v.phase === 'play'; this.chain = v.chain;
    this.danger += (clamp(v.phase === 'play' ? v.danger : 0) - this.danger) * (1 - Math.exp(-dt / 0.12));
    this.sampler.warm(was === 'title' ? 3 : 1.2);
    const risen = M > this.movement; this.movement = M;
    if (v.phase === 'title') this.starsMade = 0;
    if (this.asleep()) { this.running = false; return; }
    const now = this.ctx!.currentTime;

    if (v.phase !== was) {
      if (v.phase === 'end') this.lastNote();
      if (was === 'end' || v.phase === 'title') { for (const q of this.farewell) this.release(q, 0.05); this.farewell = []; this.running = false; }
    }
    if (this.union && (v.phase !== 'play' || (this.one === 0 && now - this.union.v.start > 1))) { this.release(this.union.v, 0.4); this.union = null; }
    if (!this.union && v.phase === 'play' && this.one > 0) this.touch();
    if (!this.union) this.to(this.g.one.gain, 0, 1.2);
    if (risen && v.phase === 'play' && was === 'play' && M < 5) this.lift();

    this.mix(); this.openUnion();
    if (this.held || v.phase === 'end') { if (this.running) { this.running = false; this.fadeBed(0.5); } return; }
    if (this.union) { this.running = false; return; }
    if (!this.running) this.downbeat(now + 0.05, 0.3);
    const want = NOMINAL * (v.phase === 'play' ? 0.45 + 0.55 * this.slow : 1);
    this.b0 = this.beatAt(now); this.t0 = now; this.rate += (want - this.rate) * (1 - Math.exp(-dt / 0.06));
    if (this.timeOf(this.nextStep / 4) < now - 0.08) this.nextStep = Math.ceil(this.beatAt(now) * 4);
    while (this.timeOf(this.nextStep / 4) < now + LOOK) this.step(this.nextStep++);
  }

  /** A new movement: a harp rises into it. */
  private lift(): void {
    const now = this.ctx!.currentTime, t = Math.max(now, this.boomAt + 0.9), c = this.here();
    for (let i = 0; i < 6; i++) this.note('harp', climb(c, 60, i), t + i * 0.085, 0.2 + i * 0.03, { pan: -0.4 + i * 0.16 });
    this.note('choir', climb(c, 67, 1), t + 0.5, 0.3, { pan: 0.3 });
  }
}
