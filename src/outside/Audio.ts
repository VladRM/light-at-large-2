/**
 * The score of NO OUTSIDE. The bed of src/many (96 BPM) under loops that close every two or three seconds:
 *  - the small reward is a melody. It answers at once, never stops the bed, and walks up a scale with the chain;
 *    whoever enters the loop, the whip and the fall already lead towards the note it will be;
 *    what follows it (a light or two) falls on the sixteenths of the bed, so careless flying still plays in time;
 *  - only a big one (five and more) holds its breath, moves the key and becomes the new first beat;
 *  - inside out: everything runs backwards into one beat of nothing, then the largest chord there is.
 *  - ablaze, a second hand drives the same bar in sixteenths and runs down before the fire is out;
 *  - broken, the bed is gone for a moment and comes back thin; the last breath is a heart in an empty room;
 *    saved, the largest warm chord of a single light; lost, a phrase that falls and a chord that waits.
 * Every level has its own chords, home and layers: audio/places.ts, and from the fifth on another music altogether: audio/worlds.ts. The first one is the sound described here.
 * Whatever is heard often gets tired: each repeat is a little softer until it has had its rest.
 */
import { musicOf, scoreOf } from './levels';
import { FIELD } from './types';
import type { AudioLike, GameEvent, Gift, Hollow, Phase, Vec, View } from './types';
import { climb, hz } from '../audio/harmony';
import type { Chord } from '../audio/harmony';
import type { Timbre } from '../audio/voices';
import { OPEN, buildGraph } from '../many/audio/graph';
import type { Graph } from '../many/audio/graph';
import { Sampler } from '../many/audio/sampler';
import { Backwards, renderDraw, renderGlass, renderWhip } from './audio/extra';
import { FIGURE, HOME, Places, TUNES } from './audio/places';
import { Worlds, into, isDark, isScale, isStill } from './audio/worlds';

const NOMINAL = 96 / 60;
const LOOK = 0.14;
const MAX_VOICES = 40;
const MAX_NOTES = 30;
/** big: it holds its breath, moves the key, sets the first beat */
const BIG = 5;
const LEVEL: Record<Timbre, number> = {
  you: 1, marimba: 0.72, harp: 0.7, epiano: 0.74, choir: 0.98, celesta: 0.7, rose: 0.8, string: 0.62, mote: 0.09, soft: 0.3, pluck: 0.8, spark: 0.8, pbass: 0.8, tick: 0.3,
};
/** who is caught alone sings with the voice of his hue */
const SINGER: Timbre[] = ['marimba', 'harp', 'epiano', 'you'];
/** the tune of single ones without a chain, and what the chain does once it is up there: chord steps */
const WALK = [1, 3, 2, 4, 1, 2, 5, 3, 0, 2, 4, 3], ABOVE = [0, -2, 1, -1, 2, -3, 0, 1];
/** the lights after a single one, in steps above it */
const FOLLOW = [[1, 2, 3], [2, 1, 3], [1, 3, 2], [3, 2, 1], [2, 3, 5]];
/** the answer to the question, by what was chosen: chord steps and seconds between them */
const ANSWER: Record<Gift, [number[], number]> = {
  long: [[0, 1, 2, 3, 4, 5, 6], 0.1], quick: [[3, 4, 5, 6, 7], 0.05], echo: [[4, 4, 4], 0.24], kindle: [[0, 2, 1, 3, 2, 4], 0.075], hold: [[2, 0], 0.2], elsewhere: [[0, 6, 1, 5, 3], 0.11], mend: [[5, 3, 2, 0], 0.13],
  tide: [[0, 2, 4, 3, 1, 0], 0.12], sun: [[0, 2, 4, 6, 8], 0.08], spark: [[4, 7, 5, 8], 0.06], thorn: [[7, 3, 7], 0.1], many: [[0, 1, 2, 3, 4, 5, 6, 7, 8], 0.045],
};
const UP = Float32Array.from({ length: 65 }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / 64));

/** env: a gain nobody else automates, so a voice can always be let go without a jump */
export interface Voice { note: boolean; bed: boolean; env: GainNode; src: AudioScheduledSourceNode[]; nodes: AudioNode[]; start: number; end: number; /** already let go */ gone?: boolean }
export interface NoteOpt { pan?: number; to?: AudioNode; bed?: boolean; /** seconds of slow rise */ rise?: number; /** cut after */ cut?: number; /** played backwards, this long */ back?: number }

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mod = (a: number, n: number) => ((a % n) + n) % n;
const panOf = (p: Vec) => clamp((p.x / FIELD.x) * 0.65, -0.7, 0.7);

export class Score implements AudioLike {
  private ctx: BaseAudioContext | null = null;
  private live: AudioContext | null = null;
  private g!: Graph;
  private whip!: AudioBuffer; private wind!: AudioBuffer; private glass!: AudioBuffer;
  private muted = false;
  private sampler = new Sampler();
  private backwards = new Backwards(this.sampler);
  private voices: Voice[] = [];
  private set = new WeakMap<AudioParam, number>();

  // beat(t) = b0 + (t - t0) * rate, unwrapped; steps are sixteenths
  private b0 = 0; private t0 = 0; private rate = NOMINAL; private nextStep = 0; private running = false;
  private held = false;

  private phase: Phase = 'title';
  private act = 0;
  private level = 0; private key = 0; // which walk of TUNES, follows the act at the next chord
  private tr = 0; // semitones the harmony has travelled
  private slow = 1; private danger = 0; private one = 0; private chain = 0; private choosing = false; private you = 1;
  /** 0..1 how many you are, for the ear: 1, 8, 30, 90 -> 0, 0.46, 0.76, 1 */ private rich = 0;
  private joined = 0;
  private union: { v: Voice; parts: { g: GainNode; a: number; from: number; /** Still, Larger: it moves from one pitch to another */ o: OscillatorNode[]; way?: [number, number]; at?: number; /** and is gone at */ till?: number }[] } | null = null;
  private farewell: Voice[] = [];
  /** seconds the fire still burns, and 0..1 how hot it is: it cools in the last half second */ private burning = 0; private heat = 0;
  private flame: { v: Voice; osc: OscillatorNode[]; lp: BiquadFilterNode; g: GainNode } | null = null;
  private burnPitch = 0;
  /** 1 after the line broke, heals with time and with growing */ private wound = 0;
  /** 1 after a last breath that was enough: the bed is full for a while, however few you are */ private glow = 0;
  private breath = 1; private heartAt = 0; private awe: Voice[] = []; private quick = false;
  private over: Voice | null = null; private doors: Voice[] = [];
  /** the game's own view, so that an event can look up what is true right now */ private seen: View | null = null;
  /** since when only one light is left, or -1 */ private lonely = -1;
  private tremble: { v: Voice; osc: OscillatorNode[]; g: GainNode } | null = null;

  private places!: Places; private worlds!: Worlds; /** Still: the last sixteenth read backwards */ private read: number | null = null; /** how fast the game itself runs */ private real = 1;
  private soon: Generator<void> | null = null;
  /** touched the well: what it broke is heard a moment later */ private fallen: { at: number; lost: number; pan: number } | null = null; private fellAt = -9;
  private last: Record<string, number> = {};
  private load: Record<string, { v: number; t: number }> = {};
  private catchAt = -1; private boomAt = -9; private snapAt = -9; private hushAt = -9; private travelAt = -99; private liftAt = -9;
  /** from when to when there is nothing: before the outside arrives */ private nothing: [number, number] = [-9, -9];
  private walk = 0; private lastPitch = 0; private lastCount = 0; private total = 1; private closeAt = -9; private alone = 0; private picks = { at: -9, k: 0 };
  private tells: { v: Voice; x: number }[] = [];
  private breaths = new Set<number>();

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

  get stats() { return { voices: this.alive, all: this.voices.length, buffers: this.sampler.size, queue: this.sampler.left, key: this.tr, rate: this.rate, stolen: this.stolen }; }

  private build(ctx: BaseAudioContext): void {
    this.ctx = ctx; this.g = buildGraph(ctx, this.muted);
    const own = (d: Float32Array<ArrayBuffer>) => { const b = ctx.createBuffer(1, d.length, ctx.sampleRate); b.copyToChannel(d, 0); return b; };
    this.whip = own(renderWhip(ctx.sampleRate)); this.wind = own(renderDraw(ctx.sampleRate)); this.glass = own(renderGlass(ctx.sampleRate));
    this.places = new Places({ ctx, g: this.g, whip: this.whip, glass: this.glass, wind: this.wind, boomAt: () => this.boomAt, warm: (...a) => this.warm(...a), gap: (l) => this.gap(l), hushed: () => { const t = this.ctx!.currentTime; return t > this.nothing[0] - 0.3 && t < this.nothing[1]; }, pump: (...a) => this.pump(...a), tooSoon: (...a) => this.tooSoon(...a), fresh: (...a) => this.fresh(...a), note: (...a) => this.note(...a), drop: (...a) => this.drop(...a), air: (...a) => this.air(...a), to: (...a) => this.to(...a), keep: (v) => this.keep(v), release: (...a) => this.release(...a), here: () => this.here(), grid: (...a) => this.grid(...a), home: () => this.homeChord().bass });
    this.worlds = new Worlds(this.places.stage, () => this.places.distance);
  }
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
  /** 1 for something not heard for a while, less with every repeat; `tau` seconds of rest bring it back. */
  private fresh(name: string, tau: number, weight = 0.25): number {
    const now = this.ctx!.currentTime, q = (this.load[name] ??= { v: 0, t: now });
    q.v *= Math.exp(-(now - q.t) / tau); q.t = now; const f = 1 / (1 + weight * q.v); q.v++; return f;
  }

  // ------------------------------------------------------------------ harmony and clock

  private beatAt(t: number): number { return this.b0 + (t - this.t0) * this.rate; }
  private timeOf(b: number): number { return this.t0 + (b - this.b0) / this.rate; }
  /** The next sixteenth of the bed after `t`, and `k` more. */
  private grid(t: number, k = 0): number { return this.running && !this.idle ? this.timeOf((Math.ceil(this.beatAt(t) * 4 - 0.05) + k) / 4) : t + k * 0.156; }
  /** The bar hardly moves: whatever waits for the next beat would wait too long. Only where time can stop. */
  private get idle(): boolean { return this.rate < 0.6 * NOMINAL; }
  private chordAt(beat: number): Chord {
    const c = TUNES[this.level][this.key][Math.floor(mod(beat, 16) / 4)], bass = c.bass + this.tr;
    return { name: c.name, bass: bass < 32 ? bass + 12 : bass > 44 ? bass - 12 : bass, pad: c.pad.map((m) => m + this.tr), tones: c.tones.map((m) => mod(m + this.tr, 12)) };
  }
  private here(): Chord { return this.chordAt(this.beatAt(this.ctx!.currentTime) + 0.02); }

  /** The bed takes up a new first beat at `t`: of the first chord, or of the one that comes next. */
  private downbeat(t: number, fade: number, next = false): void {
    const b = next ? mod(Math.floor(this.beatAt(t) / 4) * 4 + 4, 16) : 0;
    this.fadeBed(fade);
    this.key = clamp(this.act, 0, 5);
    this.b0 = b; this.t0 = t; this.nextStep = b * 4; this.running = true;
  }
  private travel(by: number): void { this.tr += by; if (this.tr > 5) this.tr -= 12; if (this.tr < -6) this.tr += 12; this.travelAt = this.ctx!.currentTime; }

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
    if (old) { this.release(old, 0.018); this.stolen++; }
    return !!old;
  }

  private note(t: Timbre, midi: number, when: number, gain: number, o: NoteOpt = {}): Voice | null {
    const ctx = this.ctx!, bed = !!o.bed;
    if (gain < 0.0015 || !this.room(bed)) return null;
    const [buf, rate] = o.back ? this.backwards.get(t, midi, o.back) : this.sampler.get(t, midi), at = Math.max(when, ctx.currentTime + (o.rise ? 0.01 : 0)); // in this order: a buffer may have to be made first, and time does not wait
    const src = ctx.createBufferSource(), env = ctx.createGain(), p = ctx.createStereoPanner(), nodes: AudioNode[] = [src, env, p];
    src.buffer = buf; src.playbackRate.value = rate; p.pan.value = clamp(o.pan ?? 0, -0.85, 0.85); env.gain.value = gain * LEVEL[t];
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

  private air(name: keyof Graph['swish'] | AudioBuffer, gain: number, a: number, z = a, when = 0, to: AudioNode = this.g.notes, speed = 1): void {
    if (!this.room(false)) return;
    const ctx = this.ctx!, t = Math.max(when, ctx.currentTime), src = ctx.createBufferSource(), env = ctx.createGain(), p = ctx.createStereoPanner();
    src.buffer = typeof name === 'string' ? this.g.swish[name] : name; src.playbackRate.value = speed; env.gain.value = gain;
    p.pan.setValueAtTime(a, t); p.pan.linearRampToValueAtTime(z, t + 0.2);
    src.connect(env); env.connect(p); p.connect(to); src.start(t);
    this.keep({ note: true, bed: false, env, src: [src], nodes: [src, env, p], start: t, end: t + src.buffer.duration / speed });
  }

  /** A tone whose pitch glides f0 -> f1 (time constant) and dies with `decay`. */
  private drop(t: number, f0: number, f1: number, glide: number, gain: number, attack: number, decay: number, to: AudioNode, o: { wave?: PeriodicWave; bed?: boolean; pan?: number } = {}): void {
    if (this.alive >= MAX_VOICES) return;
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

  onEvent(e: GameEvent): void { this.safely(() => this.hear(e)); }
  update(v: View, dt: number): void { this.safely(() => this.frame(v, dt)); }
  private failed = new Set<string>();
  /** A sound that fails is a sound less, never a game that stops. Measured offline it shall be seen. */
  private safely(f: () => void): void {
    if (!this.live) { f(); return; }
    try { f(); } catch (e) { const m = String(e); if (!this.failed.has(m.slice(0, 60))) { this.failed.add(m.slice(0, 60)); console.warn('sound:', m); } }
  }
  private hear(e: GameEvent): void {
    if (e.type === 'pause') this.held = e.on;
    if (this.asleep()) return;
    const now = this.ctx!.currentTime;
    if (this.level > 3 && this.union && (e.type === 'gather' || e.type === 'close')) return; // the last loop may take somebody: they are heard falling in, and nothing strikes over the end
    if (this.level > 3 && !(this.union && e.type === 'catch') && this.worlds.event(e)) return;
    switch (e.type) {
      case 'enter': this.enter(e.count, panOf(e.pos)); break;
      case 'snap': this.snap(e.count, panOf(e.from), panOf(e.to)); break;
      case 'close': this.close(e.hollow); break;
      case 'catch': this.fall(e.n, panOf(e.pos)); if (e.kind === 'other' && !this.tooSoon('becomes', 1)) this.places.becomes(e.pos.x, this.boomAt); break;
      case 'gather': this.gather(e); break;
      case 'cut': this.cut(e.lost, panOf(e.pos)); break;
      case 'hurt': this.hurt(e.lost, panOf(e.pos)); break;
      case 'pick': this.pick(e.n || 1, panOf(e.pos)); break;
      case 'forget': this.forget(panOf(e.pos)); break;
      case 'blaze': this.ignite(e.time, panOf(e.pos)); break;
      case 'burn': this.burn(e.n, e.kind === 'heavy', panOf(e.pos)); break;
      case 'saved': this.saved(); break;
      case 'heal': this.heal(); break;
      case 'pair': { // two that do not fit, stopped with the hand
        if (this.tooSoon('pair', 0.25)) break;
        const m = climb(this.here(), 57, 1);
        this.note('marimba', m, now, 0.42, { pan: panOf(e.a), cut: 0.07 }); this.note('marimba', m + 1, now + 0.085, 0.42, { pan: panOf(e.b), cut: 0.07 });
        break;
      }
      case 'calm': { // stillness: a breath let go, two notes down; it is whole again: a small light
        if (this.tooSoon('calm' + e.now, 0.6)) break;
        const c = this.here(), t = now + 0.02;
        if (e.now === 'out') { this.air('breath', 0.05, 0); this.note('celesta', climb(c, 72, 2), t, 0.2, { pan: -0.2 }); this.note('you', climb(c, 60, 1), t + 0.16, 0.22, { pan: 0.2 }); this.note('choir', climb(c, 55, 0), t + 0.2, 0.2, { rise: 0.3, cut: 0.9 }); }
        else if (e.now === 'low') this.note('celesta', climb(c, 79, 1), t, 0.1);
        else if (e.now === 'full') [0, 2].forEach((s, i) => this.note('celesta', climb(c, 81, s), t + 0.12 + 0.07 * i, 0.12, { pan: i ? 0.3 : -0.3 }));
        break;
      }
      case 'full': { // it runs up and stays there, trembling
        if (this.tooSoon('full', 1)) break;
        const c = this.here(), t = Math.max(now, this.boomAt + 0.35);
        for (let i = 0; i < 9; i++) this.note(i % 3 === 2 ? 'spark' : 'celesta', climb(c, 67, i), t + 0.055 * i, 0.16 + 0.022 * i, { pan: (i % 2 ? 1 : -1) * 0.07 * i });
        this.note('choir', climb(c, 67, 1), t, 0.34, { rise: 0.5, cut: 0.9 });
        break;
      }
      case 'offer': { // two steps up, and it waits
        if (this.tooSoon('offer', 1)) break;
        const c = this.here(), t = Math.max(now + 0.1, this.boomAt + 0.9);
        this.note('you', climb(c, 62, 0), t, 0.42, { pan: -0.35 }); this.note('you', climb(c, 62, 2), t + 0.31, 0.46, { pan: 0.35 });
        this.note('celesta', climb(c, 74, 2), t + 0.33, 0.16, { pan: 0.35 }); this.note('choir', climb(c, 62, 1), t + 0.31, 0.24, { rise: 0.4, cut: 1.3 });
        break;
      }
      case 'gift': {
        if (this.tooSoon('gift', 0.3)) break;
        const c = this.here(), [steps, gap] = ANSWER[e.gift] ?? ANSWER.long, x = panOf(e.pos), t = now + 0.02;
        steps.forEach((s, i) => this.note(i % 2 ? 'celesta' : 'harp', climb(c, 66, s), t + i * gap, 0.4, { pan: x * (1 - i / steps.length) }));
        const home = c.bass + (c.bass < 38 ? 24 : 12), z = t + steps.length * gap;
        this.note('you', home, z, 0.5); this.note('string', c.bass + 12, z, 0.36); this.note('choir', climb(c, home, 1), z, 0.34, { pan: -0.4 }); this.note('choir', climb(c, home, 2), z, 0.3, { pan: 0.4 });
        this.liftAt = z + 0.7;
        break;
      }
      case 'tell': this.tell(panOf(e.pos)); break;
      case 'dart': {
        const x = panOf(e.pos);
        const i = this.tells.reduce((b, q, k) => (b < 0 || Math.abs(q.x - x) < Math.abs(this.tells[b].x - x) ? k : b), -1);
        if (i >= 0) this.release(this.tells.splice(i, 1)[0].v, 0.012);
        if (this.tooSoon('dart', 0.06)) break;
        this.air('whip', 0.18, x, -x * 0.6); this.drop(now, 330, 120, 0.035, 0.14, 0.006, 0.05, this.g.notes, { pan: x });
        break;
      }
      case 'spawn': if (!this.tooSoon('spawn', 0.3)) this.air('breath', 0.022, panOf(e.pos), undefined, 0, this.g.notes, 0.85 + 0.3 * mod(now * 7.3, 1)); break;
      case 'last': this.touch(); break;
      case 'circle': case 'circled': case 'steal': case 'slice': case 'ring': {
        if (this.tooSoon(e.type, e.type === 'circle' ? 0.6 : 0.12)) break;
        this.places.event(e, this.boomAt); if (e.type === 'slice') this.pump(0.6, 0.1, 0.15);
        break;
      }
      case 'fall': this.suck(panOf(e.pos)); break;
      case 'level': if (this.phase === 'title' && this.running && !this.tooSoon('level', 0.15)) this.note('harp', HOME[scoreOf(e.index)] + 24, now, 0.26, { pan: -0.3 + (e.index < 4 ? 0.2 : 0.1) * e.index }); break;
      case 'open': { // a door, somewhere: after the last note if this was the end
        if (this.tooSoon('open', 1)) break;
        const c = { name: '', pad: [], ...this.homeChord() }, t = now + (this.phase === 'end' || this.phase === 'over' || this.one > 0 ? 5 : 0.2);
        const v = [0, 1, 2, 4, 5, 7].map((s, i) => this.note(i % 2 ? 'spark' : 'celesta', climb(c, 72, s), t + 0.09 * i, 0.17 + 0.012 * i, { pan: (i % 2 ? 1 : -1) * (0.15 + 0.1 * i) }));
        this.doors = v.filter((q): q is Voice => !!q);
        break;
      }
      case 'spark': { // a tiny whistle, upwards
        if (this.tooSoon('spark', 0.05)) break;
        const m = climb(this.here(), 84, this.alone % 3), x = panOf(e.from);
        this.drop(now, hz(m), hz(m + 12), 0.05, 0.05 * this.fresh('spark', 3), 0.012, 0.055, this.g.notes, { pan: x });
        break;
      }
      case 'thorn': if (!this.tooSoon('thorn', 0.06)) this.note('harp', climb(this.here(), 81, (this.alone * 2) % 5), now, 0.36 * this.fresh('thorn', 3), { pan: panOf(e.pos), cut: 0.6 }); break;
      default: break;
    }
  }

  /** One more would be taken now. Only what rises is told; it flickers a lot at the edge of the loop. */
  private enter(count: number, x: number): void {
    const now = this.ctx!.currentTime, k = clamp(Math.round(count) - 1, 0, 9), again = count <= this.lastCount && now - (this.last.enter ?? -9) < 0.5;
    if (count < 1 || again || this.tooSoon('enter', 0.045)) return;
    this.lastCount = count; const c = this.here();
    this.note('marimba', climb(c, climb(c, 57, 0), Math.max(0, Math.min(6, this.goal()) - 2) + k), now, (0.2 + 0.035 * k) * this.fresh('enter', 2.5, 0.12), { pan: x * 0.7 });
  }

  /** The click. The first thing heard is there after two thousandths of a second. */
  private snap(count: number, a: number, z: number): void {
    const now = this.ctx!.currentTime; if ((now > this.nothing[0] && now < this.nothing[1]) || this.tooSoon('snap', 0.05)) return;
    const k = clamp(count, 0, 10), f = this.fresh('snap', 5, 0.08), any = count > 0;
    this.snapAt = now; this.lastCount = 0;
    this.air(this.whip, (any ? 0.5 : 0.24) * f, a, z, 0, this.g.impact, 0.86 + 0.05 * k);
    if (!any) return;
    const c = this.here(), m = climb(c, climb(c, 57, 0), Math.min(6, this.goal()) + k);
    this.note('spark', m > 82 ? m : m + 12, now, 0.32 * f, { pan: z * 0.5 });
    if (count >= 3) this.note('pluck', m, now, 0.24, { pan: -z * 0.4 });
    this.pump(0.7, 0.12, 0.1);
  }

  /** The loop is shut; what is in it will fall. */
  private close(h: Hollow): void {
    const now = this.ctx!.currentTime, c = this.here(), x = panOf(h.c);
    if (h.theirs) return; // not yours: 'steal' and 'circled' tell
    this.closeAt = now;
    if (h.total < 1) { if (!this.tooSoon('shut', 0.25)) this.note('soft', climb(c, 50, 0), now, 0.22, { pan: x, cut: 0.05 }); return; }
    this.total = h.total; if (h.out) { this.draw(h); return; }
    const v = h.ghost ? 0.5 : 1;
    if (now - this.snapAt > 0.4 && !this.tooSoon('shut', 0.12)) this.air(this.whip, 0.15 * v * this.fresh('snap', 5, 0.08), x, x, 0, this.g.notes, 0.72); // flown shut, not clicked
    if (h.total < 3 || this.tooSoon('in', 0.3)) return;
    // the inhale, as long as the hollow stays open
    const l = clamp(h.life - h.age, 0.18, 0.7), b = clamp((h.total - 2) / 5) * v;
    this.note('choir', climb(c, 60, 0), now, 0.2 + 0.26 * b, { pan: x - 0.3, rise: l, cut: l }); this.note('choir', climb(c, 60, 2), now, 0.16 + 0.24 * b, { pan: x + 0.3, rise: l, cut: l });
    if (h.total >= BIG) this.pump(0.4, l, 0.3);
  }

  /** The bed makes room for `len` seconds. */
  private pump(level: number, len: number, back: number): void {
    const now = this.ctx!.currentTime, d = this.g.duck.gain;
    if (now < this.nothing[1] || now - this.boomAt < 0.6) return;
    d.cancelScheduledValues(now); d.setTargetAtTime(level, now, 0.03); d.setTargetAtTime(1, now + len, back);
  }

  /** One more has fallen in: the chord upwards, higher from the start when the chain is long. */
  private fall(n: number, pan: number): void {
    const now = this.ctx!.currentTime, t = Math.max(now, this.catchAt + 0.026);
    if (t - now > 0.1 || (t > this.nothing[0] && t < this.nothing[1])) return;
    this.catchAt = t;
    const c = this.here(), g = this.goal(), up = n > 1 || this.total > 1 ? Math.min(g, 4) + (n <= 10 ? n - 1 : 7 + (n % 4)) : g > 0 && this.walk % 3 ? g - 1 : g + 1; // alone: a neighbour of the note to come
    const lone = n === 1 && now - this.closeAt > 1.6; // a spark or a thorn took it: no loop, so a tune of its own
    let m = climb(c, climb(c, 57, 0), lone ? 3 + WALK[this.alone++ % WALK.length] : up); if (m > 95) m -= 12;
    const b = clamp((n - 1) / 8), side = pan * 0.6 + (n % 2 ? 0.25 : -0.25);
    this.note('pluck', m, t, (0.3 + 0.24 * b) * (n === 1 ? this.fresh('catch', 4, 0.1) : 1), { pan: side });
    if (n > 1 && n < 9) this.note('spark', m + (m < 82 ? 12 : 0), t + 0.004, 0.08 + 0.2 * b, { pan: -side });
  }

  // ------------------------------------------------------------------ the reward

  private gather(e: Extract<GameEvent, { type: 'gather' }>): void {
    const n = Math.round(e.n), chain = Math.max(1, Math.round(e.chain)), x = panOf(e.pos), near = this.ctx!.currentTime - this.boomAt < 0.45;
    if (n < 1) return;
    if (e.out) this.turn(n);
    else if (n < 3 || near || this.ctx!.currentTime < this.nothing[1]) this.single(n, chain, e.hue, x, near); // two at once: one boom, one more light; and nothing breaks the beat of nothing
    else if (n < BIG) this.warm(n, chain, x);
    else this.boom(n, chain, x);
    if (this.level === 1) this.places.lit(e.out ? 12 : n, x, Math.max(this.ctx!.currentTime, this.boomAt));
  }

  /** The step on which the next loop will land. */
  private goal(): number { return this.chain > 0 ? this.height(this.chain + 1) : WALK[this.walk % WALK.length]; }
  /** How far up the chain has come, in steps of the chord. */
  private height(chain: number): number { return chain <= 8 ? chain - 1 : 7 + ABOVE[chain % ABOVE.length]; }

  /** One or two: a round note and a soft thump. The chain is a tune that climbs; without it the tune wanders. */
  private single(n: number, chain: number, hue: number, x: number, near: boolean): void {
    const now = this.ctx!.currentTime, c = this.here(), G = this.g, root = climb(c, 57, 0), f = this.fresh('single', 6, 0.1);
    let s = chain > 1 ? this.height(chain) : WALK[this.walk % WALK.length]; const way = FOLLOW[this.walk++ % FOLLOW.length]; if (climb(c, root, s) === this.lastPitch) s++;
    const m = this.lastPitch = climb(c, root, s), who = SINGER[Math.floor(mod(hue, 1) * SINGER.length)];
    this.note(who, m, now, (near ? 0.4 : 0.58) * f, { pan: x * 0.6 });
    if (near || this.tooSoon('thump', 0.15)) return;
    if (n > 1) this.note(who, climb(c, root, s + 2), now + 0.012, 0.44 * f, { pan: -x * 0.5 });
    const b = c.bass > 38 ? c.bass : c.bass + 12;
    this.drop(now, hz(b) * 1.9, hz(b), 0.022, (n > 1 ? 0.4 : 0.32) * f, 0.007, 0.075, G.notes, { wave: G.bodyWave, pan: x * 0.3 });
    // the bed answers, in time: one more light for every second link
    const more = chain <= 7 ? Math.min(3, (chain >> 1) + n - 1) : 1 + (this.walk * 2) % 3, t = this.grid(now + 0.1), gap = this.grid(now + 0.1, 1) - t;
    for (let i = 0; i < more; i++) { let q = climb(c, root + 12, s + way[i]); while (q > 93) q -= 12; this.note('celesta', q, t + gap * i, (0.2 - 0.03 * i) * f, { pan: (i % 2 ? -1 : 1) * 0.35 }); }
    this.pump(0.72, 0.06, 0.12);
  }

  /** Three or four: a warm boom and a chord; the bed goes on under it. */
  private warm(n: number, chain: number, x: number): void {
    const t = this.ctx!.currentTime, G = this.g, c = this.here(), f = this.fresh('warm', 6, 0.14), v = (n > 3 ? 0.46 : 0.38) * f, up = Math.min(3, this.height(chain) >> 1), root = climb(c, 57, 0);
    const lo = hz(c.bass > 38 ? c.bass - 12 : c.bass), fb = hz(c.bass > 38 ? c.bass : c.bass + 12);
    this.drop(t, lo * 2.6, Math.max(lo, 38), 0.03, 0.62 * v, 0.008, 0.17, G.impact); this.drop(t, fb * 2, fb, 0.026, 0.8 * v, 0.008, 0.12, G.impact, { wave: G.bodyWave });
    this.note('string', c.bass + 12, t, 0.42 * v, { to: G.chord });
    [0, 2, 3].forEach((s, i) => this.note(i % 2 ? 'you' : 'harp', climb(c, root, s + up), t + i * 0.012, (0.62 - 0.06 * i) * v, { pan: [-0.5, 0.5, x * 0.4][i], to: G.chord }));
    this.note('choir', climb(c, root, 1 + up), t, 0.4 * v, { pan: -0.5, to: G.chord, cut: 1.1 }); this.note('choir', climb(c, root, 2 + up), t, 0.36 * v, { pan: 0.5, to: G.chord, cut: 1.1 });
    const g = this.grid(t + 0.1), gap = this.grid(t + 0.1, 1) - g, many = Math.min(5, n - 1 + (chain >> 1));
    for (let i = 0; i < many; i++) this.note('celesta', climb(c, root + 12, up + 1 + i), g + i * gap, (0.3 - 0.03 * i) * f, { pan: (i % 2 ? -1 : 1) * 0.4 });
    this.boomAt = t; const d = G.duck.gain; d.cancelScheduledValues(t); d.setTargetAtTime(0.35, t, 0.015); d.setTargetAtTime(1, t + 0.2, 0.3);
  }

  /** Near silence, so that the hit has somewhere to come from. */
  private hush(floor = 0.03): void {
    const now = this.ctx!.currentTime, G = this.g; this.hushAt = now;
    for (const v of [...this.voices]) if (v.note) this.release(v, 0.014);
    this.tells = [];
    for (const p of [G.dip.gain, G.duck.gain, G.veil.frequency]) p.cancelScheduledValues(now);
    G.veil.frequency.setTargetAtTime(OPEN, now, 0.05);
    G.dip.gain.setTargetAtTime(floor, now, 0.012); G.dip.gain.setTargetAtTime(1, now + 0.3, 0.1); // should nobody come
    G.duck.gain.setTargetAtTime(0.1, now, 0.012); G.duck.gain.setTargetAtTime(1, now + 0.5, 0.4);
  }

  /** Nothing at all, for `len` seconds; only what goes past the dip is heard. */
  private gap(len: number): void {
    const now = this.ctx!.currentTime, G = this.g; this.nothing = [now, now + len]; this.tells = [];
    for (const v of [...this.voices]) if (v.note) this.release(v, 0.03);
    for (const p of [G.dip.gain, G.duck.gain, G.veil.frequency]) p.cancelScheduledValues(now);
    G.veil.frequency.setTargetAtTime(OPEN, now, 0.05); G.dip.gain.setTargetAtTime(0, now, 0.03); G.dip.gain.setTargetAtTime(1, now + len, 0.03);
    G.duck.gain.setTargetAtTime(0, now, 0.03); G.duck.gain.setTargetAtTime(1, now + len + 0.7, 0.6);
  }

  /** When the held breath ends: at once if update() has seen it coming. */
  private hit(): number {
    const now = this.ctx!.currentTime, G = this.g, ready = now - this.hushAt < 0.28;
    if (!ready) this.hush();
    const t = ready ? Math.max(now, this.hushAt + 0.05) : now + 0.07; this.boomAt = t;
    for (const p of [G.dip.gain, G.duck.gain]) p.cancelScheduledValues(ready ? now : t);
    G.dip.gain.setTargetAtTime(1, t, 0.05); G.duck.gain.setTargetAtTime(1, t + 0.4, 0.45);
    return t;
  }

  /** Five and more. */
  private boom(n: number, chain: number, pan: number): void {
    const t = this.hit(), G = this.g, size = clamp((n - 4) / 6), ch = clamp((chain - 1) / 6);
    const far = t - this.travelAt > 5; if (far) this.travel(-7); // down a fifth: an arrival. Soon after another the next chord is enough
    this.downbeat(t, 0.08, !far);
    const c = this.chordAt(this.b0), big = (0.45 + 0.24 * size + 0.07 * ch) * (0.6 + 0.4 * this.fresh('boom', 8, 0.35));
    const f = hz(c.bass > 38 ? c.bass - 12 : c.bass), fb = hz(c.bass > 38 ? c.bass : c.bass + 12); // sub, body for small speakers, a skin, moved air
    this.drop(t, f * 3.2, Math.max(f, 38), 0.035, 0.78 * big, 0.01, 0.22 + 0.2 * size, G.impact);
    this.drop(t, fb * 2, fb, 0.03, 0.8 * big, 0.012, 0.14 + 0.1 * size, G.impact, { wave: G.bodyWave });
    this.note('pbass', c.bass + 12, t, 0.7 * big, { to: G.impact }); this.air('air', 0.08 + 0.08 * size, pan * 0.4, 0, t, G.impact, 1.05 - 0.3 * size);
    const root = climb(c, 57, 0), up = Math.min(2, Math.floor(ch * 3));
    this.note('string', c.bass + 12, t + 0.01, 0.5 * big, { to: G.chord });
    [0, 2, 3, 5].forEach((s, i) => this.note(i % 2 ? 'you' : 'harp', climb(c, root, s + up), t + 0.008 + i * 0.014, (0.6 - 0.05 * i) * big, { pan: [-0.6, 0.6, -0.25, 0.3][i], to: G.chord }));
    [1, 2, 4].slice(0, 2 + Math.round(size)).forEach((s, i) => this.note('choir', climb(c, root, s + up), t + 0.03, 0.4 * big, { pan: [-0.7, 0.7, 0][i], to: G.chord }));
    this.glitter(c, t, n < 6 ? 3 : Math.min(12, 2 + n + Math.min(3, chain - 1)), size);
  }

  /** Runs up and out; longer with every body. */
  private glitter(c: Chord, t: number, many: number, size: number, wide = 0.5): void {
    const gap = 0.062 - 0.012 * size;
    for (let i = 0; i < many; i++) {
      const m = climb(c, 72, i < 7 ? i : 8 - (i % 4)), q = i / many, at = t + 0.12 + i * gap * (1 + 0.35 * q);
      this.note('celesta', m, at, (0.42 - 0.18 * q) * (0.75 + 0.3 * size), { pan: (i % 2 ? 1 : -1) * (0.25 + wide * q), to: this.g.chord });
      if (i % 3 === 2) this.note('spark', m + 12, at + 0.03, 0.26 * (0.8 + 0.4 * size), { pan: i % 2 ? -0.7 : 0.7, to: this.g.chord }); // dust
    }
  }

  // ------------------------------------------------------------------ inside out

  /** The loop has turned: every sound runs backwards towards its middle, then there is one beat of nothing. */
  private draw(h: Hollow): void {
    const now = this.ctx!.currentTime, G = this.g, c = this.here(), life = Math.max(0.4, h.life - h.age), l = life - clamp(life * 0.35, 0.12, 1 / NOMINAL), t = now + l;
    this.nothing = [t - 0.01, now + life + 1]; // until turn() comes
    for (const v of this.voices) if (v.note && !v.bed) this.release(v, 0.05);
    for (const p of [G.dip.gain, G.duck.gain, G.veil.frequency]) p.cancelScheduledValues(now);
    G.veil.frequency.setTargetAtTime(OPEN, now, 0.05);
    G.duck.gain.setTargetAtTime(0.04, now, l * 0.4);
    G.dip.gain.setTargetAtTime(1, now, 0.03); G.dip.gain.setTargetAtTime(0, t, 0.008); G.dip.gain.setTargetAtTime(1, now + life + 1, 0.3);
    // the ground is pulled away upwards; scheduled first, the notes below may take their time
    const o = this.ctx!.createOscillator(), e = this.ctx!.createGain(), env = this.ctx!.createGain();
    o.setPeriodicWave(G.bodyWave); o.frequency.setValueAtTime(hz(c.bass), now); o.frequency.exponentialRampToValueAtTime(hz(c.bass + 24), t);
    e.gain.setValueAtTime(0, now); e.gain.setValueCurveAtTime(UP.map((x) => 0.2 * x * x), now, l - 0.012); e.gain.linearRampToValueAtTime(0, t);
    o.connect(e); e.connect(env); env.connect(G.notes); o.start(now); o.stop(t + 0.02);
    this.keep({ note: false, bed: false, env, src: [o], nodes: [o, e, env], start: now, end: t + 0.02 });
    const root = climb(c, 57, 0), all: [Timbre, number, number, number][] = [['string', c.bass + 12, 0.7, 0], ['you', root, 0.6, -0.8], ['harp', climb(c, root, 2), 0.7, 0.8], ['you', climb(c, root, 3), 0.55, 0.5], ['harp', climb(c, root, 5), 0.55, -0.5], ['celesta', climb(c, root, 7), 0.5, 0.7], ['celesta', climb(c, root, 9), 0.42, -0.7], ['epiano', climb(c, root, 1), 0.5, 0.2]];
    for (const [i, [w, m, g, x]] of all.entries()) this.note(w, m, now, 0.85 * g, { back: l - (i % 3) * 0.02, pan: x });
    this.air(this.wind, 0.42, -0.5, 0.5, now, G.notes, 1 / l);
  }

  /** Everybody outside has arrived. The widest chord of the game: five octaves, and it keeps opening. */
  private turn(n: number): void {
    const G = this.g, drawn = this.ctx!.currentTime < this.nothing[1]; if (drawn) this.hushAt = this.ctx!.currentTime - 0.1; else this.hush(0);
    this.nothing = [-9, -9];
    const t = this.hit(); this.travel(2); this.downbeat(t, 0.08); // up a step: as light as nothing else here
    for (const v of this.voices) if (v.note && v.start < t - 0.05) this.release(v, 0.02);
    const c = this.chordAt(0), root = climb(c, 57, 0), f = hz(c.bass > 38 ? c.bass - 12 : c.bass), fb = hz(c.bass > 38 ? c.bass : c.bass + 12), big = 1.3 + 0.1 * clamp(n / 20);
    this.drop(t, f * 4, Math.max(f, 38), 0.05, 0.8 * big, 0.01, 0.6, G.impact); this.drop(t, fb * 2.5, fb, 0.035, 0.8 * big, 0.012, 0.32, G.impact, { wave: G.bodyWave });
    this.note('pbass', c.bass + 12, t, 0.8 * big, { to: G.impact }); this.air('air', 0.24, -0.6, 0.6, t, G.impact, 0.55); this.air(this.whip, 0.3, 0, 0, t, G.impact, 0.7);
    this.note('string', c.bass + 12, t + 0.01, 0.62 * big, { to: G.chord }); this.note('string', c.bass + 19, t + 0.02, 0.34 * big, { to: G.chord, pan: 0.2 });
    [0, 2, 3, 5, 7, 8].forEach((s, i) => this.note(i % 2 ? 'you' : 'harp', climb(c, root, s), t + 0.008 + i * 0.016, (0.56 - 0.035 * i) * big, { pan: [-0.85, 0.85, -0.45, 0.45, -0.7, 0.7][i], to: G.chord }));
    [1, 3, 4, 6].forEach((s, i) => this.note('choir', climb(c, root, s), t + 0.03, 0.4 * big, { pan: [-0.85, 0.85, -0.4, 0.4][i], to: G.chord }));
    this.glitter(c, t + 0.1, 12, 1, 0.6);
  }

  // ------------------------------------------------------------------ trouble, beads, sharp ones

  /** The string snaps: it jumps up, falls slack, and a few beads roll. */
  private cut(lost: number, pan: number): void {
    if (this.tooSoon('cut', 0.2)) return;
    const now = this.ctx!.currentTime, c = this.here(), m = climb(c, 45, 0);
    this.note('string', m, now, 0.28, { pan, cut: 0.05 }); this.drop(now, hz(m) * 1.5, hz(m - 14), 0.09, 0.23, 0.006, 0.12, this.g.notes, { pan: pan * 0.7, wave: this.g.bodyWave });
    for (let i = 0; i < Math.min(4, lost); i++) this.note('spark', climb(c, 67, 4 - i), now + 0.09 + i * (0.07 + 0.012 * i), 0.15, { pan: pan + (i % 2 ? 0.25 : -0.25) });
  }

  /** The whole line breaks. Glass, a soft blow, and for less than half a second there is no music; then it comes back thin. */
  private hurt(lost: number, pan: number): void {
    if (this.level === 2 && this.ctx!.currentTime - this.fellAt < 0.1) { this.fallen = { at: this.fellAt + 0.34, lost, pan }; return; }
    if (this.tooSoon('hurt', 0.25)) return;
    const left = this.seen?.lives ?? 3, grave = left >= 2 ? 0 : left === 1 ? 0.5 : 1; // the fewer lights are left, the deeper it goes
    const now = this.ctx!.currentTime, G = this.g, c = this.here(), b = c.bass, many = Math.round(clamp(3 + 1.5 * Math.log2(1 + lost), 3, 10));
    this.nothing = [-9, -9]; this.wound = 1; this.burning = 0; this.rich = Math.min(this.rich, 0.15); this.glow = 0;
    for (const p of [G.dip.gain, G.duck.gain]) p.cancelScheduledValues(now);
    if (this.phase !== 'down') { G.veil.frequency.cancelScheduledValues(now); G.veil.frequency.setTargetAtTime(OPEN, now, 0.03); } // the last breath may already have begun
    G.dip.gain.setTargetAtTime(1, now, 0.03); G.dip.gain.setTargetAtTime(0.12, now + 0.26, 0.03); // the room goes too
    // it takes up the next chord on an eighth of the old beat, 0.28 to 0.6 s from now
    const t = this.running && !this.idle ? this.timeOf(Math.ceil(this.beatAt(now + 0.28 + 0.12 * grave) * 2) / 2) : now + 0.4;
    if (this.running) { this.downbeat(t, 0.05, true); this.quick = true; }
    G.duck.gain.setTargetAtTime(0, now, 0.012); G.duck.gain.setTargetAtTime(1, t - 0.02, 0.03); G.dip.gain.setTargetAtTime(1, Math.max(t - 0.03, now + 0.265), 0.02); // never before it went, or it would stay away
    this.air(this.glass, 0.17, pan, pan * 0.4, 0, G.impact, 0.9);
    this.drop(now, hz(b) * 2, hz(b > 38 ? b - 12 : b), 0.05, 0.46, 0.012, 0.15 + 0.14 * grave, G.impact, { pan: pan * 0.3 });
    this.note('epiano', b + 12, now, 0.36, { pan: pan * 0.4, to: G.impact }); if (grave) { this.note('string', b, now, 0.3 * grave + 0.1, { to: G.impact }); this.note('epiano', climb(c, b + 5, 0), now + 0.2, 0.3, { to: G.impact }); } this.note('soft', b + 19, now + 0.02, 0.6, { to: G.impact });
    // the pieces, falling and flying apart
    for (let i = 0; i < many; i++) this.note(i % 3 ? 'spark' : 'celesta', climb(c, 74 - 10 * grave, many - 1 - i), now + 0.03 + 0.026 * i, 0.2 - 0.011 * i, { pan: pan + (i % 2 ? 1 : -1) * (0.15 + 0.07 * i), to: G.notes, cut: 0.12 });
  }

  /** Into the well: everything runs down a drain, a moment of nothing, and only then the blow. */
  private suck(pan: number): void {
    if (this.tooSoon('suck', 0.6)) return;
    const now = this.ctx!.currentTime, G = this.g, l = 0.27, b = this.here().bass; this.fellAt = now;
    this.air(this.wind, 0.34, pan, 0, 0, G.impact, 1 / l);
    this.drop(now, hz(b + 36), hz(b), 0.075, 0.3, 0.02, 0.11, G.impact, { wave: G.bodyWave, pan: pan * 0.5 }); this.drop(now, hz(b + 31), hz(b - 5), 0.085, 0.16, 0.05, 0.1, G.impact, { pan: pan * -0.5 });
    for (const p of [G.dip.gain, G.duck.gain]) p.cancelScheduledValues(now);
    G.duck.gain.setTargetAtTime(0, now, 0.07); G.dip.gain.setTargetAtTime(0, now + l * 0.7, 0.025); G.dip.gain.setTargetAtTime(1, now + 0.6, 0.05); G.duck.gain.setTargetAtTime(1, now + 0.6, 0.2);
  }

  /** Beads come home: pearls that rise as long as they follow each other quickly; many in one piece bring their warmth along. */
  private pick(n: number, pan: number): void {
    const now = this.ctx!.currentTime, p = this.picks; p.k = now - p.at < 0.6 ? p.k + 1 : 0; p.at = now;
    if (this.tooSoon('pick', 0.03)) return;
    const k = p.k < 10 ? p.k : 7 + (p.k % 3), c = this.here(), m = climb(c, 74, k), full = clamp(Math.log2(n) / 3.5);
    this.note('spark', m, now, 0.3, { pan }); this.note('celesta', m, now, 0.13, { pan: pan * 0.5 });
    if (n < 2) return;
    const root = climb(c, 57, 0);
    this.note('you', climb(c, root, Math.min(k, 7)), now, 0.2 + 0.24 * full, { pan: pan * 0.5 });
    if (n >= 4) this.note('harp', climb(c, root, Math.min(k, 7) + 2), now + 0.012, 0.14 + 0.18 * full, { pan: -pan * 0.4 });
    if (n >= 7 && !this.tooSoon('home', 0.3)) this.note('choir', climb(c, root, 1 + (k % 3)), now, 0.16 + 0.12 * full, { rise: 0.12, cut: 0.5 });
  }

  /** A light comes back: two warm notes upwards, when the reward has had its say. */
  private heal(): void {
    if (this.tooSoon('heal', 0.5)) return;
    const now = this.ctx!.currentTime, t = this.grid(Math.max(now + 0.3, this.boomAt + (now - (this.last.saved ?? -9) < 0.3 ? 1.4 : 0.75))), c = this.chordAt(this.beatAt(t) + 0.02), lo = climb(c, 62, 0), hi = climb(c, 62, 2), z = t + 0.5 / NOMINAL;
    this.note('you', lo, t, 0.5, { pan: -0.2 }); this.note('choir', lo, t, 0.26, { pan: -0.4 }); this.note('celesta', lo + 12, t, 0.16, { pan: -0.2 });
    this.note('you', hi, z, 0.58, { pan: 0.2 }); this.note('choir', hi, z, 0.32, { pan: 0.4 }); this.note('celesta', hi + 12, z, 0.22, { pan: 0.2 }); this.note('harp', climb(c, 50, 0), z, 0.3);
  }

  /** A piece goes dark: low, falling, each one of several softer and deeper than the one before. */
  private forget(pan: number): void {
    if (this.tooSoon('forget', 0.09)) return;
    const now = this.ctx!.currentTime, f = this.fresh('forget', 0.7, 0.9), c = this.here(), m = climb(c, 45, 0) + (f > 0.8 ? 12 : f > 0.45 ? 7 : 0);
    this.drop(now, hz(m), hz(m - 5), 0.13, 0.2 * f, 0.018, 0.1, this.g.notes, { pan: pan * 0.8, wave: this.g.bodyWave });
    if (f > 0.8) this.note('soft', m, now, 0.4, { pan, cut: 0.12 });
  }

  // ------------------------------------------------------------------ ablaze

  private ignite(time: number, pan: number): void {
    const now = this.ctx!.currentTime, on = this.burning > 0.05; this.burning = Math.max(this.burning, time);
    if (!on) this.burnPitch = 0;
    if (this.tooSoon('blaze', 0.3)) return;
    this.air('fast', on ? 0.1 : 0.2, pan, 0, now, this.g.impact, on ? 0.8 : 0.62);
    if (on || !this.running || this.idle || this.phase !== 'play') return;
    for (let i = Math.ceil(this.beatAt(now + 0.02) * 4); i < this.nextStep; i++) this.drive(i, this.timeOf(i / 4)); // the bed is a little ahead already
  }

  /** The second hand: sixteenths that climb, and that come down again when the fire has half a second left. */
  private drive(i: number, t: number): void {
    const left = this.burning - (t - this.ctx!.currentTime); if (left < 0.03) return;
    const s = mod(i, 16), c = this.chordAt(i / 4 + 0.01), low = left < 0.5, h = low ? 0.35 + 0.65 * (left / 0.5) : 1, to = this.g.notes, x = 0.45 * Math.sin(s * 1.3);
    this.note('pluck', climb(c, 74, low ? Math.floor(left / 0.156) : [0, 2, 1, 3, 2, 4, 3, 5, 1, 3, 2, 4, 3, 5, 4, 6][s]), t, (s % 4 ? 0.13 : 0.18) * h, { pan: x, to, bed: true, cut: 0.16 });
    if (low) return;
    if (s % 2 === 0) this.note('pbass', c.bass + (c.bass < 38 ? 24 : 12) + (s % 4 ? 12 : 0), t, s % 4 ? 0.11 : 0.16, { to, bed: true, cut: 0.14 });
    if (s % 4 === 0) this.drop(t, 118, 52, 0.03, 0.15, 0.008, 0.06, to, { bed: true, wave: this.g.bodyWave });
    this.note('tick', 86, t, s % 4 === 2 ? 0.8 : 0.42, { pan: -x, to, bed: true });
  }

  /** The tone of the fire itself: two notes of the chord behind a filter which closes, and sink, as it runs out. */
  private glare(): void {
    const ctx = this.ctx!, t = ctx.currentTime, h = this.held ? 0 : this.heat;
    if (h <= 0) { if (this.flame) { this.release(this.flame.v, 0.09); this.flame = null; } return; }
    const c = this.here(), root = climb(c, 57, 0), tones = [root, climb(c, root + 12, 2)];
    if (!this.flame) {
      const lp = ctx.createBiquadFilter(), g = ctx.createGain(), env = ctx.createGain(), osc: OscillatorNode[] = [], nodes: AudioNode[] = [lp, g, env];
      lp.type = 'lowpass'; lp.frequency.value = 500; lp.Q.value = 0.7; g.gain.value = 0; lp.connect(g); g.connect(env); env.connect(this.g.notes);
      for (let i = 0; i < 4; i++) { const o = ctx.createOscillator(), p = ctx.createStereoPanner(); o.setPeriodicWave(this.g.wave[0]); o.frequency.value = hz(tones[i >> 1]); p.pan.value = i % 2 ? 0.7 : -0.7; o.connect(p); p.connect(lp); o.start(t); osc.push(o); nodes.push(o, p); }
      this.flame = { osc, lp, g, v: this.keep({ note: false, bed: false, env, src: osc, nodes, start: t, end: Infinity }) };
    }
    const f = this.flame;
    f.osc.forEach((o, i) => { this.to(o.frequency, hz(tones[i >> 1]), 0.02); this.to(o.detune, (i % 2 ? 6 : -6) - 300 * (1 - h) ** 1.5, 0.03); });
    this.to(f.lp.frequency, 380 * 12 ** h, 0.04); this.to(f.g.gain, 0.017 * h ** 0.8, 0.04);
  }

  /** The n-th you flew through: the blow is felt at once, the note falls on the next thirty-second and is higher than the last. */
  private burn(n: number, heavy: boolean, pan: number): void {
    if (this.tooSoon('burn', 0.05)) return;
    const now = this.ctx!.currentTime, c = this.here(), G = this.g, b = c.bass > 38 ? c.bass : c.bass + 12, f = this.fresh('burn', 2, 0.06);
    const t = this.running && !this.idle && this.beatAt(now) > this.b0 - 0.5 ? Math.max(now, this.timeOf(Math.ceil(this.beatAt(now) * 8 - 0.15) / 8)) : now;
    let m = n <= 1 || !this.burnPitch ? climb(c, 64, 0) : climb(c, this.burnPitch, 1); if (m > 93) m = climb(c, m - 12, 0);
    this.burnPitch = m;
    this.drop(now, hz(b) * 2, hz(b), 0.02, (heavy ? 0.4 : 0.2) * f, 0.006, heavy ? 0.1 : 0.05, G.notes, { wave: G.bodyWave, pan: pan * 0.4 });
    this.note('pluck', m, t, 0.46 * f, { pan: pan * 0.6 }); this.note('celesta', m + (m < 82 ? 12 : 0), t, 0.2 * f, { pan: -pan * 0.4 });
    if (n % 4 === 0) { this.note('harp', climb(c, m - 12, 0), t, 0.3, { pan: -0.4 }); this.note('harp', climb(c, m - 12, 2), t + 0.012, 0.28, { pan: 0.4 }); } // every fourth is a small arrival
  }

  // ------------------------------------------------------------------ the last breath, and what may follow it

  /** Touched with nothing left: the music sinks under a door, and there is a heart. */
  private sink(): void {
    const now = this.ctx!.currentTime, G = this.g, c = this.here(), f = G.veil.frequency;
    f.cancelScheduledValues(now); f.setTargetAtTime(520, now + 0.05, 0.14);
    this.heartAt = now + 0.5; this.burning = 0;
    this.awe = [0, 2].map((s, i) => this.note('choir', climb(c, 69, s), now + 0.45 + 1.1 * i, 0.05, { rise: 0.9, pan: i ? 0.5 : -0.5, to: G.chord })).filter((v): v is Voice => !!v);
  }
  private heartbeat(): void {
    const now = this.ctx!.currentTime; if (this.held || now < this.heartAt) return;
    const x = 1 - this.breath, gap = 0.98 - 0.52 * x, v = 0.44 + 0.12 * x, G = this.g; this.heartAt = now + gap;
    this.drop(now + 0.01, 112, 58, 0.03, v, 0.014, 0.075, G.heart, { wave: G.bodyWave }); this.drop(now + 0.01 + gap * 0.27, 96, 52, 0.03, v * 0.6, 0.016, 0.06, G.heart, { wave: G.bodyWave });
  }

  /** It was enough. The door flies open, and this is the first beat. */
  private saved(): void {
    const now = this.ctx!.currentTime, G = this.g, t = now + 0.02;
    if (this.tooSoon('saved', 0.5)) return;
    for (const v of [...this.voices]) if (!v.bed && v !== this.tremble?.v && v !== this.flame?.v) this.release(v, 0.014); // also the boom of the very loop that saved you: this one takes its place
    this.awe = []; this.wound = 0; this.glow = 1; this.nothing = [-9, -9]; this.boomAt = t; this.phase = 'play'; this.quick = true;
    for (const p of [G.dip.gain, G.duck.gain, G.veil.frequency]) p.cancelScheduledValues(now);
    G.veil.frequency.setTargetAtTime(OPEN, now, 0.012); G.dip.gain.setTargetAtTime(1, now, 0.01); G.duck.gain.setTargetAtTime(0.4, now, 0.012); G.duck.gain.setTargetAtTime(1, t + 0.2, 0.22);
    this.travel(-7); this.downbeat(t, 0.08);
    const c = this.chordAt(0), root = climb(c, 57, 0), f = hz(c.bass > 38 ? c.bass - 12 : c.bass), fb = hz(c.bass > 38 ? c.bass : c.bass + 12);
    this.drop(t, f * 2.4, Math.max(f, 38), 0.04, 0.56, 0.016, 0.42, G.impact); this.drop(t, fb * 1.8, fb, 0.03, 0.5, 0.016, 0.24, G.impact, { wave: G.bodyWave });
    this.note('string', c.bass + 12, t, 0.44, { to: G.chord }); this.note('epiano', c.bass + (c.bass < 38 ? 24 : 12), t, 0.4, { to: G.chord });
    [0, 1, 2, 3, 5, 7].forEach((s, i) => this.note(i % 2 ? 'you' : 'harp', climb(c, root, s), t + i * 0.024, 0.4 - 0.03 * i, { pan: [-0.3, 0.3, -0.6, 0.6, -0.4, 0.4][i], to: G.chord }));
    [1, 2, 4].forEach((s, i) => this.note('choir', climb(c, root, s), t + 0.02, 0.34, { pan: [-0.75, 0.75, 0][i], to: G.chord }));
    for (let i = 0; i < 4; i++) this.note('celesta', climb(c, root + 12, 2 + i), t + (0.25 + 0.25 * i) / NOMINAL, 0.3 - 0.04 * i, { pan: (i % 2 ? 0.5 : -0.5) }); // sixteenths up, into the bar
  }

  /** It was not. A phrase that falls, slower and slower, to a chord that waits as long as you do. */
  private lose(): void {
    const ctx = this.ctx!, now = ctx.currentTime, G = this.g, T = this.homeChord().bass, f = G.veil.frequency;
    this.running = false; this.fadeBed(0.8); for (const v of this.awe) this.release(v, 0.3); this.awe = [];
    for (const p of [G.dip.gain, G.duck.gain, f]) p.cancelScheduledValues(now);
    f.setTargetAtTime(5200, now, 0.25); G.dip.gain.setTargetAtTime(1, now, 0.05); G.duck.gain.setTargetAtTime(1, now, 0.3);
    let t = now + 0.45; const fall: Voice[] = [];
    [40, 38, 36, 31, 28].forEach((s, i) => { const v = this.note(i < 4 ? 'you' : 'epiano', T + s, t, 0.6 - 0.06 * i, { pan: 0.2 - 0.1 * i }); if (v) fall.push(v); t += 0.36 + 0.07 * i; });
    this.farewell = fall;
    // B minor seen from D: at rest, not at home
    const env = ctx.createGain(), e = ctx.createGain(), am = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain(), nodes: AudioNode[] = [env, e, am, lfo, depth], src: OscillatorNode[] = [lfo], a = t - 0.45;
    lfo.frequency.value = 0.11; depth.gain.value = 0.25; am.gain.value = 0.75; lfo.connect(depth); depth.connect(am.gain); lfo.start(a);
    e.gain.setValueAtTime(0, now); e.gain.setValueAtTime(0, a); e.gain.setValueCurveAtTime(UP.map((x) => 0.019 * x), a, 2.6); e.connect(am); am.connect(env); env.connect(G.notes);
    [[9, 1], [16, 0.7], [19, 0.55], [24, 0.5], [26, 0.36], [33, 0.14]].forEach(([m, g], i) => {
      const p = ctx.createStereoPanner(), q = ctx.createGain(); p.pan.value = i ? (i % 2 ? -0.55 : 0.55) : 0; q.gain.value = g; q.connect(p); p.connect(e); nodes.push(p, q);
      for (const s of [0, 1]) { const o = ctx.createOscillator(); o.setPeriodicWave(G.wave[s]); o.frequency.value = hz(T + m); o.detune.value = s ? 4 : -2; o.connect(q); o.start(a); src.push(o); nodes.push(o); }
    });
    this.over = this.keep({ note: false, bed: false, env, src, nodes, start: now, end: Infinity });
  }
  /** Again, at once: whatever was still sounding goes, and the bed is there before a beat has passed. */
  private again(): void {
    const now = this.ctx!.currentTime, G = this.g;
    for (const v of [this.over, ...this.farewell, ...this.awe, ...this.doors]) if (v) this.release(v, 0.07);
    this.over = null; this.farewell = []; this.awe = []; this.wound = this.glow = 0; this.quick = true; this.running = false;
    for (const p of [G.dip.gain, G.duck.gain, G.veil.frequency]) { p.cancelScheduledValues(now); p.setTargetAtTime(p === G.veil.frequency ? OPEN : 1, now, 0.03); }
  }

  /** It aims at the line: a thin tone that rises until the dart. */
  private tell(x: number): void {
    if (this.tooSoon('tell', 0.12) || this.alive > MAX_VOICES - 4) return;
    const ctx = this.ctx!, t = ctx.currentTime, l = 0.85, m = climb(this.here(), 69, 0), o = ctx.createOscillator(), e = ctx.createGain(), env = ctx.createGain(), p = ctx.createStereoPanner();
    o.setPeriodicWave(this.g.airWave[0]); o.frequency.setValueAtTime(hz(m), t); o.frequency.exponentialRampToValueAtTime(hz(m + 12), t + l);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.045, t + l * 0.8); e.gain.linearRampToValueAtTime(0, t + l + 0.25);
    p.pan.value = x; o.connect(e); e.connect(env); env.connect(p); p.connect(this.g.notes); o.start(t); o.stop(t + l + 0.27);
    this.tells = this.tells.filter((q) => q.v.end > t);
    this.tells.push({ x, v: this.keep({ note: false, bed: false, env, src: [o], nodes: [o, e, env, p], start: t, end: t + l + 0.27 }) });
  }

  /** Full: a thin light trembles in sixteenths above everything until it is used. */
  private shiver(on: boolean): void {
    const ctx = this.ctx!, t = ctx.currentTime;
    if (!on) { if (this.tremble) { this.release(this.tremble.v, 0.12); this.tremble = null; } return; }
    const m = climb(this.here(), 81, 0);
    if (!this.tremble) {
      const g = ctx.createGain(), am = ctx.createGain(), depth = ctx.createGain(), lfo = ctx.createOscillator(), env = ctx.createGain(), osc: OscillatorNode[] = [], nodes: AudioNode[] = [g, am, depth, lfo, env];
      g.gain.value = 0; am.gain.value = 0.6; depth.gain.value = 0.4; lfo.frequency.value = NOMINAL * 4; lfo.connect(depth); depth.connect(am.gain);
      for (const s of [-1, 1]) { const o = ctx.createOscillator(), p = ctx.createStereoPanner(); o.setPeriodicWave(this.g.airWave[0]); o.frequency.value = hz(m); o.detune.value = 6 * s; p.pan.value = 0.6 * s; o.connect(p); p.connect(am); o.start(t); osc.push(o); nodes.push(o, p); }
      am.connect(g); g.connect(env); env.connect(this.g.notes); lfo.start(t); g.gain.setTargetAtTime(0.013, t + 0.3, 0.5); g.gain.setTargetAtTime(0.007, t + 4, 2.5); // it steps back, but stays
      this.tremble = { osc, g, v: this.keep({ note: false, bed: false, env, src: [...osc, lfo], nodes, start: t, end: Infinity }) };
    }
    for (const o of this.tremble.osc) this.to(o.frequency, hz(m), 0.03);
  }

  // ------------------------------------------------------------------ the last union

  private touch(): void {
    if (this.union) return;
    const ctx = this.ctx!, t = ctx.currentTime, c = this.homeChord(), env = ctx.createGain(), nodes: AudioNode[] = [env], src: OscillatorNode[] = [], parts: NonNullable<Score['union']>['parts'] = [];
    this.fadeBed(3); this.joined = 0;
    env.gain.value = 1; env.connect(this.g.one);
    const T = c.bass, still = isStill(this.level), scale = isScale(this.level), r = into(T, 64);
    // from one tone (the fifth in the middle) outwards, down to the root and up to the ninth and the light above
    const plan: [number, number, number][] = [[T + 31, 0.16, -0.15], [T + 24, 0.15, 0.03], [T + 28, 0.12, 0.14], [T + 12, 0.17, 0.22], [T + 38, 0.08, 0.32], [T + 19, 0.12, 0.4], [T + 40, 0.07, 0.5], [T, 0.24, 0.55], [T + 43, 0.05, 0.66], [T + 50, 0.03, 0.78], [T + 55, 0.022, 0.86]];
    // Still: a chord of glass closes upon a single tone. Larger: the largest there is climbs out of itself until only a grain is left
    const ways: [number, number, number, number, number][] = still ? [[r - 9, r, 0.13, 0, 9], [r - 5, r, 0.13, 0.02, 9], [r, r, 0.15, 0, 9], [r + 4, r, 0.12, 0.04, 9], [r + 7, r, 0.1, 0.06, 9], [r + 14, r + 12, 0.05, 0.1, 9]]
      : scale ? [[T, T + 20, 0.3, 0, 0.3], [T + 12, T + 34, 0.24, 0, 0.38], [T + 19, T + 43, 0.17, 0, 0.46], [T + 24, T + 48, 0.16, 0, 0.54], [T + 28, T + 55, 0.12, 0, 0.62], [T + 31, T + 60, 0.11, 0, 0.7], [T + 38, T + 60, 0.07, 0, 0.95]] : [];
    if (ways.length) plan.splice(0, plan.length, ...ways.map(([a, , g, from]): [number, number, number] => [a, g, from]));
    plan.forEach(([m, a, from], i) => {
      const g = ctx.createGain(), p = ctx.createStereoPanner(); g.gain.value = 0; p.pan.value = m < T + 20 ? 0 : (i % 2 ? 1 : -1) * 0.5; g.connect(p); p.connect(env); nodes.push(g, p); const pair: OscillatorNode[] = []; parts.push({ g, a, from, o: pair, ...(ways[i] ? { way: [ways[i][0], ways[i][1]] as [number, number], till: ways[i][4] } : {}) });
      for (const s of [0, 1]) { const o = ctx.createOscillator(); o.setPeriodicWave(this.g.wave[s]); o.frequency.value = hz(m); o.detune.value = still ? 0 : s ? 3 + i * 0.4 : -1.5; o.connect(g); o.start(t); src.push(o); pair.push(o); nodes.push(o); }
    });
    this.union = { parts, v: this.keep({ note: false, bed: false, env, src, nodes, start: t, end: Infinity }) };
    if (still) return; // out of silence
    if (scale) { this.drop(t, hz(T + 24), hz(T), 0.2, 0.6, 0.02, 0.6, this.g.impact, { wave: this.g.bodyWave }); this.note('string', T + 12, t, 0.7, { to: this.g.chord }); return; }
    this.note('you', T + 31, t, 0.5); this.note('celesta', T + 43, t + 0.02, 0.2);
  }
  private homeChord(): { bass: number; tones: number[] } { const k = HOME[this.level] + this.tr; return { bass: k < 33 ? k + 12 : k > 45 ? k - 12 : k, tones: [0, 2, 4, 7].map((m) => mod(k + m, 12)) }; }

  private openUnion(): void {
    const u = this.union; if (!u) return;
    for (const p of u.parts) {
      this.to(p.g.gain, p.a * smooth(p.from, p.from + (isScale(this.level) ? 0.06 : 0.3), this.one) * (p.till ? 1 - smooth(p.till, p.till + 0.25, this.one) * (p.till > 0.9 ? 0.85 : 1) : 1), 0.3);
      if (p.way) { const f = hz(p.way[0] + (p.way[1] - p.way[0]) * (isStill(this.level) ? smooth(0.12, 0.9, this.one) : this.one ** 2)); if (Math.abs(f - (p.at ?? 0)) > f * 0.0003) { p.at = f; for (const o of p.o) o.frequency.setTargetAtTime(f, this.ctx!.currentTime, 0.08); } }
    }
    this.to(this.g.one.gain, 0.36, 0.5); this.to(this.g.oneLp.frequency, 320 * 12 ** smooth(0, 1, this.one), 0.3);
    // those you have become come home one after the other
    const all = Math.min(20, Math.max(6, this.you)), want = Math.floor(smooth(0.12, 0.95, this.one) * all), c = { name: '', pad: [], ...this.homeChord() };
    if (isStill(this.level)) return;
    if (this.joined < want) { const i = this.joined++; this.note(i % 3 === 1 ? 'harp' : 'celesta', climb(c, 66, i % 9), this.ctx!.currentTime, 0.2 + 0.1 * this.one, { pan: 0.7 * Math.sin(i * 2.4) * (1 - this.one) }); }
  }

  /** The chord lets go, a rest, and one note, home. */
  private lastNote(): void {
    this.fadeBed(2);
    const T = this.homeChord().bass, t = this.ctx!.currentTime + (this.union ? 3.4 : 2.2);
    if (this.union) { this.release(this.union.v, 0.8); this.union = null; }
    if (isScale(this.level)) { this.farewell = [this.worlds.mote(t, 0.4, 0)].filter((v): v is Voice => !!v); return; } // the largest was the smallest
    this.farewell = [this.note('you', isStill(this.level) ? into(T, 64) : T + 24, t, 0.95), this.note('string', T, t, 0.55), this.note('celesta', T + 36, t + 0.02, 0.2)].filter((v): v is Voice => !!v);
  }

  // ------------------------------------------------------------------ bed

  private chord(c: Chord, t: number): void {
    const ctx = this.ctx!, len = 4 / this.rate, R = this.fullness, play = this.phase === 'play', a0 = this.quick ? 0.22 : 0.9; this.quick = false;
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
    // alone you hear two voices of the chord; the more you are, the more of them sing and the wider they stand
    const night = this.level === 1, pad = !play || this.act >= 5 ? c.pad : c.pad.slice(0, 2 + Math.round(2 * smooth(0, 0.4, R)));
    const flows = play && isStill(this.level); // there the pad follows the clock by itself: worlds.ts
    if (!flows) layer(pad, this.g.wave, 0.06 * Math.sqrt(4 / pad.length), this.g.pad, 2 + 2 * R, a0, night ? 2.6 : 1.4, 0.35 + 0.35 * R);
    if (!flows) layer([c.bass], this.g.bassWave, 0.15, this.g.bass, 0, 0.12, 0.6, 0);
    if (!play || this.act >= 5) return;
    if (this.act >= 2 || R > 0.4 || this.chain >= 3) layer([c.pad[1] + 12, c.pad[3] + 12], this.g.airWave, 0.028, this.g.air, 5, 1, 1.4, 0.7);
    if (R > 0.3 && this.alive < MAX_VOICES - 14) { const root = climb(c, 57, 0); for (const i of R > 0.62 ? [0, 1, 2] : [0, 1]) this.note('choir', climb(c, root, [2, 4, 5][i]), t + 0.15 * i, 0.12 + 0.2 * R, { pan: [-0.6, 0.6, 0][i], rise: 0.5, to: this.g.line, bed: true }); }
  }

  private step(i: number): void {
    const s = mod(i, 64), t = Math.max(this.timeOf(i / 4), this.ctx!.currentTime + 0.012), M = this.density, G = this.g, R = this.fullness;
    if (s % 16 === 0) this.key = clamp(this.act, 0, 5);
    const c = this.chordAt(s / 4);
    if (s % 16 === 0) this.chord(c, t);
    if (this.level && (this.phase === 'title' || (this.phase === 'play' && !this.choosing))) this.places.step(i, s, t, c, this.act, this.phase === 'title');
    if (this.level > 3 && this.phase === 'title' && this.worlds.step(i, s, t, c, this.act, true)) return;
    if (this.phase === 'title') { if (s % 16 === 6 || s % 32 === 26) this.note('celesta', climb(c, 69, s % 5), t, 0.16, { pan: 0.4 * Math.sin(i), to: G.line, bed: true }); return; }
    if (this.phase !== 'play') return;
    // heart: every second beat, every beat, then twice a beat
    const d = this.danger;
    if (d > 0.3 && (s % 8 === 0 || (s % 4 === 0 && d > 0.5) || (s % 2 === 0 && d > 0.88))) {
      const v = 0.28 * smooth(0.3, 1, d) * (s % 4 ? 0.6 : 1), gap = (0.3 - 0.14 * d) * Math.min(1.6, NOMINAL / this.rate);
      this.drop(t, 116, 62, 0.03, v * 0.95, 0.012, 0.06, G.heart, { bed: true, wave: G.bodyWave });
      if (s % 4 === 0) this.drop(t + gap, 100, 54, 0.03, v * 0.6, 0.014, 0.05, G.heart, { bed: true, wave: G.bodyWave });
    }
    // one light left: a slow, round pulse far below, which steps back after a while but stays; the heart above takes its place
    if (this.lonely >= 0 && M < 5 && s % 8 === 0 && d <= 0.3 && this.heat <= 0) {
      const v = 0.058 * (0.6 + 0.4 * Math.exp(-(t - this.lonely) / 15)) * smooth(0, 1.5, t - this.lonely) * (s % 16 ? 0.7 : 1);
      this.drop(t, 66, 55, 0.08, v, 0.045, 0.14, G.heart, { bed: true }); this.drop(t, 132, 110, 0.08, v * 0.45, 0.045, 0.1, G.heart, { bed: true });
    }
    if (this.level > 3 && !this.choosing && this.worlds.step(i, s, t, c, this.act, false)) return;
    if (M >= 5) { if (s % 16 === 8) this.note('harp', climb(c, 62, (i >> 4) % 4), t, 0.3, { to: G.line, bed: true }); return; }
    if (this.choosing) { if (s % 8 === 4) this.note('soft', climb(c, 66, [0, 2, 3, 1][(s >> 3) % 4]), t, 0.9, { pan: s % 16 < 8 ? -0.3 : 0.3, to: G.arp, bed: true }); return; }
    if (this.burning > 0 && !isDark(this.level)) this.drive(i, t);
    if (s % 4 === 0 && (M >= 1 || s % 8 === 0)) this.drop(t, 96, 54, 0.04, s % 16 === 0 ? 0.3 : 0.18, 0.012, 0.06, G.pulse, { bed: true });
    // the figure: every second eighth, then all; from a dozen on a second hand plays between
    if (s % 2 === 0) {
      const k = s / 2;
      if (M >= 3 || k % 2 || (M >= 2 && k % 4 === 2) || this.chain >= 4) this.note('soft', climb(c, isDark(this.level) ? 57 : 66, FIGURE[this.level][k % 8]), t, 1 - 0.25 * (k % 2), { pan: 0.5 * Math.sin(k * 0.9), to: G.arp, bed: true, cut: 0.75 });
      if (M >= 1) { const q = k % 8, root = c.bass + (c.bass < 40 ? 12 : 0); if (M >= 2 || q % 4 === 0 || q === 3) this.note('pbass', q === 3 || q === 6 ? climb(c, root + 5, 1) : q === 7 ? root + 12 : root, t, q % 4 === 0 ? 1 : 0.7, { to: G.drive, bed: true }); }
    } else if (R > 0.5 && (s % 4 === 3 || this.chain >= 6)) this.note('soft', climb(c, 78, [3, 1, 4, 2, 0, 2, 5, 1][(s >> 1) % 8]), t, 0.25 + 0.4 * R, { pan: -0.6 * Math.sin(s * 0.9), to: G.arp, bed: true, cut: 0.5 });
    if (M >= 1 && (s % 4 === 2 || (M >= 3 && s % 2 === 1))) this.note('tick', 83, t, s % 4 === 2 ? 0.8 : 0.4, { pan: s % 8 < 4 ? 0.3 : -0.3, to: G.drive, bed: true });
    if (M >= 1 && s % 8 === 4) this.note('marimba', climb(c, 55, [1, 3, 2, 0][(s >> 3) % 4]), t, 0.3, { pan: -0.35, to: G.line, bed: true, cut: 1 });
    if ((M >= 3 || R > 0.6) && s % 16 === 14) this.note('harp', climb(c, 67, (s >> 4) % 3), t, 0.24, { pan: 0.4, to: G.line, bed: true });
    if (M >= 4 && s % 16 === 10) this.note('string', c.bass + 12, t, 0.4, { pan: 0.1, to: G.line, bed: true });
  }

  private mix(): void {
    const G = this.g, M = this.density, p = this.phase, E = clamp(M / 4), R = this.fullness, still = this.held || p === 'end' || p === 'over', ch = Math.min(1, Math.max(0, this.chain - 1) / 7);
    let pad = 0, air = 0, bass = 0, pulse = 0, arp = 0, drive = 0, line = 0.8, cut = 620, bed = 0.44, tau = 0.8;
    if (p === 'title') { pad = 1.2; bass = 0.3; bed = 0.6; tau = 1.4; }
    else if (p === 'down') { pad = 0.2 + 0.35 * this.breath; bass = 0.22; line = 0.2; cut = 300; tau = 0.25; }
    else if (M >= 5) { pad = 0.8; bass = 0.3; line = 0.6; cut = 560; tau = 1.5; }
    else if (this.choosing) { pad = 0.95; air = 0.3; bass = 0.4; pulse = 0; arp = 0.5; drive = 0; line = 0.55; cut = 480; bed = 0.38; tau = 0.7; }
    else {
      pad = 0.64 + 0.14 * E + 0.12 * R + 0.16 * ch; air = 0.45 * E + 0.25 * R + 0.8 * ch; bass = 0.55 + 0.35 * E; pulse = 0.5 + 0.25 * E; arp = 0.38 + 0.34 * E + 0.42 * ch; drive = 0.33 + 0.33 * E + 0.24 * ch;
      cut = (600 + 450 * E + 300 * R) * 3.6 ** ch; tau = ch > this.streak ? 0.25 : 1; // a chain opens the room, a broken one lets it sink back
    }
    this.streak = ch;
    if (p === 'play' && this.heat > 0) { const h = this.heat; cut *= 1 + 1.3 * h; air += 0.35 * h; arp += 0.15 * h; drive += 0.2 * h; tau = 0.09; } else if (this.glow > 0.9 || (p === 'play' && this.sunk)) tau = 0.08;
    this.sunk = p === 'down';
    if (this.level === 1) { const l = this.places.light; pad *= 0.85; arp *= 0.75; drive *= 0.55; pulse *= 0.7; line *= 1.15; cut *= 0.72 * (1 + 1.6 * l); if (l > 0) tau = Math.min(tau, 0.2); }
    else if (this.level === 2) { bass *= 0.8; cut *= 0.9; } else if (this.level === 3) bed *= 1 - 0.35 * this.places.tight;
    else if (this.level > 3 && (p === 'play' || p === 'title')) { const q = this.worlds.parts(M, p === 'title'); pad *= q.pad; air *= q.air; bass *= q.bass; pulse *= q.pulse; arp *= q.arp; drive *= q.drive; line *= q.line; cut *= q.cut; bed *= q.bed; tau = Math.min(tau, q.tau); }
    if (this.wound > 0) { const w = this.wound; pad *= 1 - 0.3 * w; air *= 1 - 0.6 * w; arp *= 1 - 0.45 * w; drive *= 1 - 0.6 * w; pulse *= 1 - 0.4 * w; line *= 1 - 0.5 * w; }
    if (this.union) bed *= 1 - smooth(0, 0.3, this.one);
    const front = this.front; if (this.scoop) { bed *= 1 - 0.3 * front; this.to(this.scoop.gain, -9 * front, front > 0 ? 0.05 : 0.25); }
    this.to(G.pad.gain, pad, tau); this.to(G.air.gain, air, tau); this.to(G.bass.gain, bass, tau); this.to(G.pulse.gain, pulse, tau);
    this.to(G.arp.gain, arp, tau); this.to(G.drive.gain, drive, tau); this.to(G.line.gain, line, tau); this.to(G.padLp.frequency, cut, tau);
    this.to(G.bed.gain, still ? 0 : bed, front > 0 ? 0.08 : 0.2);
    // fear closes the room a little; slowed time sinks for its short while
    const s = p === 'play' ? 1 - this.slow : 0, d = p === 'play' ? smooth(0.35, 1, this.danger) : 0;
    this.to(G.bedLp.frequency, Math.max(500, 12000 * 0.14 ** d * 0.25 ** Math.min(1, s * 1.3) * (isStill(this.level) && p === 'play' ? 0.05 ** (1 - this.worlds.pace) : 1)), s > 0.05 ? 0.06 : 0.16);
    this.to(G.bend.offset, -170 * Math.min(1, s / 0.7) + this.places.bend, s > this.sank ? 0.08 : 0.05); this.sank = s;
    this.to(G.heart.gain, still ? 0 : 1 + 0.3 * s, 0.1);
  }
  /** a dip in the middle of the bed, open while somebody speaks there; only from the second level on */ private scoop: BiquadFilterNode | null = null;
  private get front(): number { return Math.max(this.places.front, this.worlds.front); }
  private carve(): void {
    if (this.scoop) return; const G = this.g, f = this.scoop = this.ctx!.createBiquadFilter(); f.type = 'peaking'; f.frequency.value = 900; f.Q.value = 0.45; f.gain.value = 0;
    G.bedLp.disconnect(G.bed); G.bedLp.connect(f); f.connect(G.bed);
  }
  private sank = 0; private sunk = false; private streak = 0;
  /** how much the bed plays: at night one act less */
  private get density(): number { return this.act >= 5 || this.level !== 1 ? this.act : Math.max(0, this.act - 1); }
  /** what the bed goes by: how many you are, or more just after you were saved */
  private get fullness(): number { return Math.max(this.rich, 0.75 * smooth(0, 0.6, this.glow)); }
  private stolen = 0;

  // ------------------------------------------------------------------ frame

  private frame(v: View, dt: number): void {
    const was = this.phase, M = musicOf(v.level || 0, v.act), L = scoreOf(v.level || 0), dark = isDark(L), still = isStill(L);
    this.seen = v; this.phase = v.phase; this.real = clamp(v.slow, 0.05); this.slow = still ? clamp(v.slow / Math.max(v.flow || 1, 0.02), 0.05) : this.real; this.one = clamp(v.one); this.chain = dark ? 0 : v.chain; // the light's chain is not yours
    this.you = dark ? 1 + v.bodies.length : v.you || 1; this.choosing = v.choosing && v.phase === 'play';
    this.rich += (clamp(Math.log2(Math.max(1, this.you)) / 6.5) - this.rich) * (1 - Math.exp(-dt / 0.6));
    this.danger += (clamp(v.phase === 'play' && !dark ? v.danger : 0) - this.danger) * (1 - Math.exp(-dt / 0.12));
    const fire = v.phase === 'play' && !this.union ? v.blaze || 0 : 0; if (this.burning > 0 && fire === 0 && v.phase === 'play' && !v.choosing && !this.asleep()) { const c = this.here(); this.note('marimba', climb(c, 57, 0), this.ctx!.currentTime, 0.26); this.air('breath', 0.03, 0); } // out: it lands on the ground note
    this.burning = fire; this.heat = smooth(-0.05, 0.5, fire) * (fire > 0 ? 1 : 0) * (still ? 0.15 + 0.85 * (this.worlds?.pace ?? 1) : 1);
    this.breath = clamp(v.breath || 0); this.glow *= Math.exp(-dt / 6); if (this.glow < 0.02) this.glow = 0;
    if (v.lives !== 1 || v.phase !== 'play' || dark) this.lonely = -1; else if (this.lonely < 0 && this.ctx) this.lonely = this.ctx.currentTime;
    this.wound = Math.min(this.wound * Math.exp(-dt / 9), 1 - smooth(0.25, 0.6, this.rich)); if (this.wound < 0.02) this.wound = 0;
    this.sampler.warm(was === 'title' || this.sampler.left > 30 ? 3 : 1.2);
    const risen = M > this.act, moved = L !== this.level; this.act = M;
    if (moved) { this.level = L; this.tr = 0; }
    if (this.ctx && this.places.level !== L) { if (L > 0) this.carve(); this.places.enter(L); this.worlds.enter(L); this.read = null; this.soon = L > 3 ? this.worlds.prepare(this.sampler) : this.places.prepare(this.sampler); }
    if (this.soon && !this.sampler.left && this.soon.next().done) this.soon = null;
    if (this.asleep()) { this.running = false; return; }
    const now = this.ctx!.currentTime;

    if (v.phase !== was) {
      if (v.phase === 'end') this.lastNote();
      const late = now - (this.last.saved ?? -9) < 0.5; // saved() has already opened everything
      if (v.phase === 'down' && !late) this.sink();
      if (v.phase === 'over') this.lose();
      if ((was === 'over' || (was === 'down' && !late)) && v.phase !== 'down' && v.phase !== 'over') { this.again(); this.rich = clamp(Math.log2(Math.max(1, this.you)) / 6.5); }
      if (was === 'end' || v.phase === 'title') { for (const q of [...this.farewell, ...this.doors]) this.release(q, 0.05); this.farewell = []; this.doors = []; this.running = false; }
    }
    if (moved && this.running) this.downbeat(now + 0.1, 1.2); // another sky: it comes up as the old one goes
    if (this.fallen && now >= this.fallen.at) { const f = this.fallen; this.fallen = null; this.hurt(f.lost, f.pan); }
    if (this.union && (v.phase !== 'play' || (this.one === 0 && now - this.union.v.start > 1.5))) { this.release(this.union.v, 0.4); this.union = null; }
    if (!this.union && v.phase === 'play' && this.one > 0) this.touch();
    if (!this.union) this.to(this.g.one.gain, 0, 1.2);
    if (risen && v.phase === 'play' && was === 'play' && M < 5) this.lift();
    this.shiver(v.phase === 'play' && v.full >= 0.999 && !dark && !(still && this.worlds.pace < 0.15) && !this.held && !this.union && now > this.nothing[1]);
    this.glare(); if (v.phase === 'down') this.heartbeat();
    // a big one is about to arrive: hold the breath just before, so that the hit itself is not late
    if (v.phase === 'play' && !dark) for (const h of v.hollows) if (h.state === 0 && !h.out && !h.theirs && h.total >= BIG && !this.breaths.has(h.id) && (h.life - h.age) / this.real < 0.085) {
      this.breaths.add(h.id); if (now - this.boomAt > 0.45 && now > this.nothing[1]) this.hush();
    }
    if (!v.hollows.length) this.breaths.clear();

    this.places.frame(v, !this.held); if (L > 3) this.worlds.frame(v, dt, !this.held); this.mix(); this.openUnion();
    if (this.held || v.phase === 'end' || v.phase === 'over') { if (this.running) { this.running = false; this.fadeBed(0.5); } return; }
    if (this.union) { this.running = false; return; }
    if (!this.running) this.downbeat(now + 0.05, 0.3);
    if (still && v.phase === 'play' && this.worlds.back > 0.5) { // the bar is read from right to left
      const b = this.beatAt(now) - Math.max(0, now - this.t0) * (NOMINAL * Math.max(0.5, this.worlds.pace) + this.rate); this.b0 = b; this.t0 = now; this.rate = 0.004; const i = Math.ceil(b * 4);
      if (this.read !== null && i < this.read) this.worlds.reverse(i, this.chordAt(i / 4 + 0.01)); this.read = i; this.nextStep = i + 1; return;
    }
    this.read = null;
    const want = NOMINAL * (v.phase === 'play' ? 0.68 + 0.32 * this.slow : 1) * (still && v.phase === 'play' ? Math.max(0.003, this.worlds.pace) : 1);
    this.b0 = this.beatAt(now); this.t0 = now; this.rate += (want - this.rate) * (1 - Math.exp(-dt / 0.06));
    if (this.timeOf(this.nextStep / 4) < now - 0.08) this.nextStep = Math.ceil(this.beatAt(now) * 4);
    while (this.timeOf(this.nextStep / 4) < now + LOOK) this.step(this.nextStep++);
  }

  /** A new act: a harp rises into it. */
  private lift(): void {
    const now = this.ctx!.currentTime, t = Math.max(now, this.boomAt + 0.9, this.liftAt), c = this.here();
    for (let i = 0; i < 6; i++) this.note('harp', climb(c, 60, i), t + i * 0.085, 0.2 + i * 0.03, { pan: -0.4 + i * 0.16 });
    this.note('choir', climb(c, 67, 1), t + 0.5, 0.3, { pan: 0.3 });
  }
}
