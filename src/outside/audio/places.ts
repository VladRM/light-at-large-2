/**
 * What each level adds to the score: its chords, its home, and the one or two layers that are its own. First Light has none.
 *  1 Night: far single lights, a room that rings on; every loop's light can be heard fading; who is near and unseen, breathes.
 *  2 The Well: one deep tone, louder the closer you are; what the bed plays falls instead of rising.
 *  3 The Other: your four notes, and then the same four, in the minor, late, from where it is.
 * The four after that (No Edge, Still, The Dark, Larger) change more than a layer: worlds.ts. Their chords are here too.
 */
import type { GameEvent, View } from '../types';
import { FIELD } from '../types';
import { KEYS, climb, hz } from '../../audio/harmony';
import type { Chord } from '../../audio/harmony';
import type { Timbre } from '../../audio/voices';
import type { Graph } from '../../many/audio/graph';
import type { NoteOpt, Voice } from '../Audio';
import { renderBreath } from './extra';

const c = (name: string, bass: number, pad: number[], tones: number[]): Chord => ({ name, bass, pad, tones });
// one pentatonic set for each level, as in harmony.ts: whatever sounds together agrees
const nB = c('Bbm11', 34, [53, 56, 61, 63], [10, 1, 5, 8]), nG = c('Gbmaj9', 42, [53, 56, 58, 61], [10, 1, 5, 8]), nE = c('Ebm11', 39, [53, 56, 58, 61], [3, 5, 10, 1]), nA = c('Ab6sus', 44, [56, 58, 61, 63], [8, 10, 1, 3]), nD = c('Dbadd9', 37, [53, 56, 61, 63], [1, 3, 5, 8]);
const wA = c('Abmaj9', 44, [55, 58, 60, 63], [0, 3, 7, 10]), wG = c('Eb/G', 43, [55, 58, 63, 65], [3, 5, 7, 10]), wF = c('Fm11', 41, [55, 58, 60, 63], [5, 0, 3, 7]), wE = c('Ebadd9', 39, [55, 58, 63, 65], [3, 5, 7, 10]), wC = c('Cm11', 36, [55, 58, 63, 65], [0, 3, 7, 10]), wB = c('Bb6sus', 34, [53, 55, 58, 63], [10, 0, 3, 5]);
const oD = c('Dm7', 38, [53, 57, 60, 62], [2, 5, 9, 0]), oB = c('Bbmaj9', 34, [53, 57, 60, 62], [2, 5, 9, 0]), oG = c('Gm11', 43, [53, 57, 60, 62], [7, 2, 5, 9]), oC = c('C6sus', 36, [53, 55, 57, 62], [0, 2, 5, 7]), oA = c('Am11', 33, [55, 57, 60, 62], [9, 0, 2, 7]), oF = c('F69', 41, [53, 57, 60, 67], [5, 7, 9, 0]);
const eG = c('G69', 43, [55, 59, 62, 64], [7, 11, 2, 4]), eE = c('Em11', 40, [55, 59, 62, 69], [4, 7, 11, 2]), eC = c('Cmaj9', 36, [55, 59, 62, 64], [4, 7, 11, 2]), eD = c('D6sus', 38, [55, 57, 62, 64], [2, 4, 9, 7]), eA = c('Am11', 33, [55, 57, 62, 64], [9, 2, 4, 7]), eB = c('Bm7', 35, [57, 59, 62, 69], [11, 2, 4, 9]);
const sE = c('Eadd9', 40, [56, 59, 64, 66], [4, 8, 11, 6]), sC = c('C#m9', 37, [56, 59, 61, 66], [1, 4, 8, 11]), sA = c('Amaj9', 33, [56, 59, 61, 64], [8, 11, 1, 4]), sB = c('B6sus', 35, [54, 59, 61, 64], [11, 1, 4, 6]), sF = c('F#7sus', 42, [54, 59, 61, 64], [6, 11, 1, 4]), sG = c('E/G#', 44, [56, 59, 64, 66], [8, 11, 4, 6]);
const dA = c('Am7', 33, [52, 55, 57, 60], [9, 0, 4, 7]), dF = c('Fmaj9', 41, [52, 55, 57, 60], [9, 0, 4, 7]), dD = c('Dm11', 38, [52, 55, 57, 62], [2, 7, 9, 0]), dE = c('Em11', 40, [50, 55, 57, 62], [4, 7, 9, 2]), dG = c('G6sus', 43, [52, 55, 57, 62], [7, 9, 2, 4]), dC = c('C69', 36, [52, 55, 57, 62], [0, 4, 7, 9]);
const lD = c('D69', 38, [54, 57, 59, 64], [2, 6, 9, 4]), lB = c('Bm11', 35, [54, 57, 59, 64], [11, 2, 6, 9]), lG = c('Gmaj9', 43, [54, 57, 59, 62], [2, 6, 9, 11]), lE = c('Em11', 40, [54, 57, 59, 62], [4, 9, 11, 2]), lA = c('A6sus', 33, [54, 57, 59, 64], [9, 11, 2, 4]), lF = c('D/F#', 42, [54, 57, 59, 64], [6, 9, 11, 2]);
/** score (`scoreOf` in levels.ts), act: four chords of four beats */
export const TUNES: Chord[][][] = [
  [0, 0, 1, 2, 3, 5].map((i) => KEYS[i].chords),
  [[nB, nG, nB, nE], [nB, nG, nE, nA], [nE, nB, nG, nA], [nG, nE, nB, nA], [nE, nG, nA, nB], [nG, nA, nE, nD]],
  [[wA, wG, wF, wC], [wC, wB, wA, wG], [wF, wE, wC, wB], [wA, wF, wE, wC], [wA, wG, wF, wB], [wF, wG, wA, wE]],
  [[oF, oB, oD, oC], [oD, oB, oG, oA], [oG, oD, oB, oC], [oB, oG, oD, oA], [oD, oC, oB, oA], [oG, oC, oB, oF]],
  [[eG, eE, eC, eD], [eG, eD, eE, eC], [eE, eC, eG, eD], [eC, eE, eA, eD], [eE, eB, eC, eA], [eC, eD, eB, eG]],
  [[sE, sA, sC, sB], [sA, sC, sE, sB], [sC, sF, sA, sB], [sF, sC, sG, sA], [sC, sG, sF, sA], [sA, sB, sG, sE]],
  [[dA, dF, dD, dE], [dA, dD, dF, dE], [dD, dA, dG, dE], [dF, dG, dA, dE], [dA, dE, dF, dD], [dF, dG, dA, dC]],
  [[lD, lB, lG, lA], [lB, lG, lD, lA], [lG, lB, lE, lA], [lE, lG, lF, lB], [lG, lF, lE, lA], [lG, lA, lF, lD]],
];
/** the tone everything ends on: D, D flat, E flat, F, G, E, C, and D again; all of them major, however dark the way was */
export const HOME = [38, 37, 39, 41, 43, 40, 36, 38];
/** the figure of the bed */
export const FIGURE = [[0, 2, 4, 3, 5, 4, 2, 3], [0, 3, 1, 4, 2, 3, 1, 2], [5, 4, 3, 4, 2, 3, 1, 0], [0, 2, 4, 2, 5, 2, 4, 2], [0, 3, 2, 4, 3, 5, 4, 2], [0, 4, 2, 5, 3, 4, 1, 2], [0, 0, 2, 0, 3, 2, 1, 0], [0, 1, 2, 3, 4, 3, 2, 1]];
/** so do mi do: yours, from home; and theirs, the same steps from the minor third below */
export const YOURS = [19, 24, 28, 24], THEIRS = [16, 21, 24, 21], WHEN = [4, 6, 8, 12];

export interface Stage {
  ctx: BaseAudioContext; g: Graph;
  note(t: Timbre, midi: number, when: number, gain: number, o?: NoteOpt): Voice | null;
  drop(t: number, f0: number, f1: number, glide: number, gain: number, attack: number, decay: number, to: AudioNode, o?: { wave?: PeriodicWave; bed?: boolean; pan?: number }): void;
  air(name: keyof Graph['swish'] | AudioBuffer, gain: number, a: number, z?: number, when?: number, to?: AudioNode, speed?: number): void;
  to(p: AudioParam, v: number, tau: number): void; keep(v: Voice): Voice; release(v: Voice, tau: number): void;
  here(): Chord; grid(t: number, k?: number): number; whip: AudioBuffer; glass: AudioBuffer; wind: AudioBuffer;
  /** when the last reward struck */ boomAt(): number; /** a warm chord, as for four */ warm(n: number, chain: number, x: number): void;
  /** nothing at all for so many seconds */ gap(len: number): void; /** the bed steps back */ pump(level: number, len: number, back: number): void;
  /** in the beat of nothing before the outside arrives */ hushed(): boolean;
  tooSoon(name: string, gap: number): boolean; fresh(name: string, tau: number, weight?: number): number;
  /** bass of the home chord, as far as the key has travelled */ home(): number;
}
interface Drone { v: Voice; g: GainNode; osc: OscillatorNode[]; lp: BiquadFilterNode; pan: StereoPannerNode; lfo: OscillatorNode; depth: GainNode }

/** where its tune begins: always between 400 and 750 Hz */
const theirs = (T: number) => { let m = T; while (m + 16 < 66) m += 12; return m; };
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const panOf = (x: number) => clamp((x / FIELD.x) * 0.65, -0.7, 0.7);
const chance = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };

export class Places {
  level = 0;
  /** 0..1 the light of the last loops at night */ light = 0;
  /** cents by which the well bends the bed */ bend = 0;
  /** 0..1 how nearly it has closed round you */ tight = 0;
  /** 0..1 how far the bed steps back, and until when, because something here must be heard */ private lean = { a: 0, until: 0 };
  private far: GainNode | null = null; private airs: AudioBuffer | null = null;
  private drones: Partial<Record<'light' | 'deep' | 'noose', Drone>> = {};
  private breathing: { v: Voice; g: GainNode; pan: StereoPannerNode; since: number; heard: number } | null = null;
  private near = { a: 0, x: 0 }; private size = 0.5; private bell = 0; private sung = 0;
  constructor(private s: Stage) {}
  get stage(): Stage { return this.s; }

  /** How much the bed makes room just now. */
  get front(): number { return this.s.ctx.currentTime < this.lean.until ? this.lean.a : 0; }
  private forward(a: number, until: number): void { if (this.s.ctx.currentTime > this.lean.until || a > this.lean.a) this.lean.a = a; this.lean.until = Math.max(this.lean.until, until); }

  enter(level: number): void { this.level = level; this.still(0.3); }
  /** Lets go of everything that sounds by itself. */
  still(tau: number): void {
    for (const k of ['light', 'deep', 'noose'] as const) this.off(k, tau);
    if (this.breathing) { this.s.release(this.breathing.v, tau); this.breathing = null; }
    this.light = this.bend = this.tight = 0; this.near.a = this.sung = 0; this.lean.until = 0;
  }

  // ------------------------------------------------------------------ what follows the view

  frame(v: View, on: boolean): void {
    if (this.level === 0 || this.level > 3) return;
    if (!on || (v.phase !== 'play' && v.phase !== 'down') || v.one > 0) { if (Object.keys(this.drones).length || this.breathing || this.light || this.bend) this.still(0.25); return; }
    if (this.level === 1) this.night(v); else if (this.level === 2) this.well(v); else this.others(v);
  }

  private night(v: View): void {
    let l = 0; for (const f of v.flares ?? []) l = Math.max(l, f.life); this.light = clamp(l);
    if (l > 0.02) { // three high notes, as wide as they go, as bright as the light
      const d = this.on('light', 6, 0.23, 0.2), ch = this.s.here(), m = [0, 2, 3].map((k) => climb(ch, 72, k));
      d.osc.forEach((o, i) => this.s.to(o.frequency, hz(m[i >> 1]), 0.05));
      this.s.to(d.g.gain, 0.0095 * (0.5 + 0.7 * this.size) * l ** 1.4, 0.09); this.s.to(d.lp.frequency, 900 * 7 ** l, 0.1);
    } else this.off('light', 0.2);
    // who is close and cannot be seen
    let most = 0, sum = 0, x = 0; const h = v.head.pos, sees = v.sight?.head ?? 0, far = Math.max(4, sees + 1.9); // counted from where your light ends
    if (v.phase === 'play') for (const b of v.bodies) {
      if ((b.seen ?? 1) >= 0.3 || b.falling >= 0 || b.gift || b.kind === 'sleeper' || b.born < 0.3) continue;
      const dx = b.pos.x - h.x, dy = b.pos.y - h.y, d = Math.hypot(dx, dy); if (d >= far) continue;
      const w = clamp((far - d) / (far - sees)) ** 1.5; most = Math.max(most, w); sum += w; x += w * (dx / (Math.abs(dx) + 1.2));
    }
    const ctx = this.s.ctx, t = ctx.currentTime;
    if (this.breathing && most > 0.05 && t - this.breathing.heard > 1.2) { this.s.release(this.breathing.v, 0.03); this.breathing = null; } // someone new: from the first breath on
    if (!this.breathing) {
      if (most < 0.05) return;
      if (!this.airs) { const a = renderBreath(ctx.sampleRate); this.airs = ctx.createBuffer(1, a.length, ctx.sampleRate); this.airs.copyToChannel(a, 0); }
      const src = ctx.createBufferSource(), g = ctx.createGain(), env = ctx.createGain(), pan = ctx.createStereoPanner(); src.buffer = this.airs; src.loop = true; g.gain.value = 0;
      src.connect(g); g.connect(env); env.connect(pan); pan.connect(this.s.g.notes); src.start(t);
      this.breathing = { g, pan, since: t, heard: t, v: this.s.keep({ note: false, bed: false, env, src: [src], nodes: [src, g, env, pan], start: t, end: Infinity }) };
    }
    const b = this.breathing; if (most > 0.05) b.heard = t; else b.since += 0.05; // it grows fresh again while nobody is there
    const loud = clamp(0.3 + 0.75 * most + 0.15 * (sum - most)) * (most > 0.02 ? 1 : 0), rested = 0.72 + 0.28 * Math.exp(-Math.max(0, t - b.since) / 10);
    this.s.to(b.g.gain, 0.5 * loud * rested, most > 0 ? 0.05 : 0.3); if (loud > 0) this.forward(0.5 + 0.5 * loud, t + 0.15);
    if (sum > 0) this.s.to(b.pan.pan, clamp((x / sum) * 1.1, -0.85, 0.85), 0.12);
  }

  private well(v: View): void {
    const w = v.well; if (!w) { this.off('deep', 0.5); this.bend = 0; return; }
    const d = Math.max(0, Math.hypot(v.head.pos.x - w.pos.x, v.head.pos.y - w.pos.y) - w.r), near = clamp(1 - d / 7) ** 1.6 * clamp(w.pull), q = this.on('deep', 3, 0.13, 0.3);
    const b = this.s.here().bass, low = b > 38 ? b : b + 12; // 65 to 110 Hz: deep, but a laptop still has its overtones
    q.osc.forEach((o, i) => { this.s.to(o.frequency, hz(i === 2 ? low - 12 : low), 0.22); });
    this.s.to(q.g.gain, (v.phase === 'down' ? 0.4 : 1) * (0.018 + 0.115 * near), 0.18); this.s.to(q.lp.frequency, 170 + 330 * near, 0.18); this.s.to(q.pan.pan, panOf(w.pos.x) * 0.5, 0.3);
    this.bend = -16 * near;
  }

  private others(v: View): void {
    // the nearest of them, for its four notes
    let best = 0, x = 0; for (const b of v.bodies) if (b.kind === 'other' && b.falling < 0) { const a = clamp(1.25 - Math.hypot(b.pos.x - v.head.pos.x, b.pos.y - v.head.pos.y) / 6.5) * clamp(b.born); if (a > best) { best = a; x = b.pos.x; } }
    this.near = { a: clamp(best), x: panOf(x) };
    let tell = 0, who = -1; if (v.phase === 'play') for (const o of v.others ?? []) if (o.after === 'you' && Math.max(o.tell, o.fly >= 0 ? 1 : 0) > tell) { tell = Math.max(o.tell, o.fly >= 0 ? 1 : 0); who = o.id; }
    this.tight = clamp(tell);
    if (tell <= 0) { this.off('noose', 0.01); return; }
    // the noose: a beat that quickens and a tone that climbs an octave while it closes
    const fresh = !this.drones.noose, d = this.on('noose', 4, 5, 0.5, true); if (fresh) this.bell = climb(this.s.here(), 57, 0);
    const m = this.bell + 12 * tell ** 1.4, head = v.bodies.find((b) => b.id === who);
    d.osc.forEach((o, i) => this.s.to(o.frequency, hz(m + (i > 1 ? 7 : 0)), 0.02));
    this.s.to(d.lfo.frequency, 5 + 9 * tell * tell, 0.03); this.s.to(d.lp.frequency, 420 * 8 ** tell, 0.03); this.s.to(d.g.gain, 0.02 + 0.05 * tell, 0.025);
    if (head) this.s.to(d.pan.pan, panOf(head.pos.x), 0.05);
  }

  /** A tone that goes on until it is let go: `n` oscillators, a slow swell (`rate`, `depth`), a filter. */
  private on(k: 'light' | 'deep' | 'noose', n: number, rate: number, depth: number, sharp = false): Drone {
    const have = this.drones[k]; if (have) return have;
    const { ctx, g: G } = this.s, t = ctx.currentTime, lp = ctx.createBiquadFilter(), am = ctx.createGain(), g = ctx.createGain(), env = ctx.createGain(), pan = ctx.createStereoPanner(), lfo = ctx.createOscillator(), dep = ctx.createGain(), osc: OscillatorNode[] = [], nodes: AudioNode[] = [lp, am, g, env, pan, lfo, dep];
    lp.type = 'lowpass'; lp.frequency.value = k === 'light' ? 900 : 200; lp.Q.value = sharp ? 1.2 : 0.5; am.gain.value = 1 - depth; dep.gain.value = depth; lfo.frequency.value = rate; lfo.connect(dep); dep.connect(am.gain); g.gain.value = 0;
    lp.connect(am); am.connect(g); g.connect(env); env.connect(pan); pan.connect(k === 'deep' ? G.heart : G.notes);
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(); o.setPeriodicWave(k === 'light' ? G.wave[0] : k === 'deep' ? G.bodyWave : G.wave[0]); o.detune.value = (i % 2 ? 1 : -1) * (k === 'deep' ? 2.5 : k === 'light' ? 7 : 4); o.frequency.value = 110;
      if (k === 'light') { const p = ctx.createStereoPanner(); p.pan.value = i % 2 ? 0.9 : -0.9; o.connect(p); p.connect(lp); nodes.push(p); } else o.connect(lp);
      o.start(t); osc.push(o); nodes.push(o);
    }
    lfo.start(t);
    return (this.drones[k] = { g, osc, lp, pan, lfo, depth: dep, v: this.s.keep({ note: false, bed: false, env, src: [...osc, lfo], nodes, start: t, end: Infinity }) });
  }
  private off(k: 'light' | 'deep' | 'noose', tau: number): void { const d = this.drones[k]; if (d) { this.s.release(d.v, tau); delete this.drones[k]; } }

  // ------------------------------------------------------------------ what the bed plays here

  /** Sounds sent here come back again and again, softer and darker: the size of the night. */
  get distance(): GainNode {
    if (this.far) return this.far;
    const { ctx, g } = this.s, input = ctx.createGain();
    for (const [sec, x] of [[0.703, -0.7], [0.9375, 0.7]]) {
      const d = ctx.createDelay(2), f = ctx.createBiquadFilter(), b = ctx.createGain(), p = ctx.createStereoPanner(); d.delayTime.value = sec; f.type = 'lowpass'; f.frequency.value = 2200; f.Q.value = 0.4; b.gain.value = 0.62; p.pan.value = x;
      input.connect(d); d.connect(f); f.connect(b); b.connect(d); f.connect(p); p.connect(g.bedLp);
    }
    input.connect(g.bedLp); return (this.far = input);
  }

  /** i: sixteenths, unwrapped; s: within the 16 beats. */
  step(i: number, s: number, t: number, ch: Chord, act: number, title: boolean): void {
    const n = this.s, G = n.g;
    if (this.level === 1) { // now and then one light, very far away
      const r = chance(i); if (s % 8 === 6 && r < (title ? 0.45 : 0.36)) n.note('celesta', climb(ch, 81, Math.floor(r * 14)), t, 0.2, { pan: r < 0.18 ? -0.8 : 0.8, to: this.distance, bed: true });
      if (s % 32 === 0) n.note('choir', climb(ch, 57, 1), t, 0.2, { rise: 1.1, pan: 0.2, to: this.distance, bed: true });
    } else if (this.level === 2) { // six notes going round, always downwards
      if (!title && act < 5 && s % 4 === 2) { const k = (s >> 2) % 8; if (k < 6) n.note('harp', climb(ch, 65, 5 - k), t, 0.26 - 0.02 * k, { pan: 0.75 * Math.cos((k / 6) * Math.PI * 2), to: G.line, bed: true }); }
      if (title && s % 16 === 8) n.note('harp', climb(ch, 57, 3 - ((s >> 4) % 4)), t, 0.2, { to: G.line, bed: true });
    } else if (this.level === 3) {
      const T = n.home(), k = WHEN.indexOf(s % 16); if (k < 0) return;
      if (s < 16) { n.note('you', T + YOURS[k], t, title ? 0.2 : 0.3, { pan: -0.15, to: G.line, bed: true }); return; }
      if (title) { if (s >> 4 === 2) n.note('rose', T + THEIRS[k], t + 0.09, 0.09, { pan: 0.6, to: G.line, bed: true }); return; }
      if (k === 0) this.sung = this.near.a > 0.05 ? Math.max(0.45, this.near.a) : 0; // who has begun, ends
      if (this.sung) { // struck like glass, then it breathes; high enough for the smallest speaker
        const a = Math.max(this.sung * 0.85, this.near.a), m = theirs(T) + THEIRS[k], w = t + 0.09, x = this.near.x * 1.2;
        n.note('rose', m, w, 0.36 * a, { pan: x }); n.note('epiano', m, w, 0.32 * a, { pan: x, cut: 0.5 }); n.note('celesta', m + 12, w, 0.13 * a, { pan: x }); this.forward(0.55 + 0.45 * a, w + (k === 3 ? 0.7 : 0.5));
      }
    }
  }

  // ------------------------------------------------------------------ events

  /** Night: a loop has lit the dark. The rest of the light is heard in night(). */
  lit(n: number, x: number, at: number): void {
    this.size = clamp(n / 7); const ch = this.s.here(), many = Math.min(7, 2 + n);
    for (let i = 0; i < many; i++) this.s.note('celesta', climb(ch, 79, i % 5), at + 0.16 + 0.07 * i, (0.13 + 0.05 * this.size) * (1 - 0.09 * i), { pan: (i % 2 ? 1 : -1) * (0.45 + 0.06 * i) + x * 0.2 });
  }

  event(e: GameEvent, boomAt: number): void {
    const n = this.s, G = n.g, now = n.ctx.currentTime, T = n.home();
    switch (e.type) {
      case 'circle': { const x = panOf(e.pos.x); n.note('rose', T + 28, now, 0.24, { pan: x, cut: 0.12 }); n.note('rose', T + 21, now + 0.07, 0.24, { pan: x, cut: 0.2 }); break; }
      case 'circled': { // the string runs in round you; the blow is 'hurt'
        const x = panOf(e.pos.x); this.off('noose', 0.008); this.tight = 0;
        n.air(n.whip, 0.42, x, 0, 0, G.impact, 0.62); n.drop(now, hz(T + 40), hz(T + 9), 0.035, 0.24, 0.005, 0.07, G.impact, { wave: G.bodyWave }); break;
      }
      case 'steal': { // cold, and not for you
        const x = panOf(e.pos.x); [24, 21, 16].slice(0, e.n > 2 ? 3 : 2).forEach((m, i) => { n.note('spark', T + m + 12, now + 0.085 * i, 0.17 - 0.03 * i, { pan: x }); n.note('rose', T + m, now + 0.085 * i, 0.12, { pan: x, cut: 0.22 }); }); break;
      }
      case 'slice': { // a bright string goes, and what hung on it runs off
        const x = panOf(e.pos.x), ch = n.here(), m = climb(ch, 69, 2), many = Math.min(7, 2 + Math.ceil(e.lost / 2));
        n.air(n.whip, 0.55, x, -x, 0, G.impact, 1.25); n.drop(now, hz(m), hz(m + 12), 0.016, 0.2, 0.004, 0.05, G.impact, { wave: G.bodyWave, pan: x });
        n.note('harp', m, now, 0.55, { pan: x }); n.note('harp', climb(ch, m, 1), now + 0.015, 0.4, { pan: -x }); n.drop(now, hz(ch.bass + 12) * 1.9, hz(ch.bass + 12), 0.02, 0.26, 0.006, 0.07, G.notes, { wave: G.bodyWave });
        for (let i = 0; i < many; i++) n.note('spark', climb(ch, 79, many - 1 - i), now + 0.05 + 0.034 * i, 0.22 - 0.02 * i, { pan: x + (i % 2 ? 1 : -1) * 0.1 * i }); break;
      }
      case 'ring': { // a ring comes off: a low bell, and one note less of its tune
        const x = panOf(e.pos.x), t = Math.max(now, boomAt), b = T + 9;
        for (const [r, a, d] of [[1, 0.3, 0.5], [2.01, 0.2, 0.36], [2.42, 0.1, 0.24], [3.6, 0.07, 0.15], [5.1, 0.04, 0.08]]) n.drop(t, hz(b) * r * 1.012, hz(b) * r, 0.05, a * 0.8, 0.006, d, G.impact, { pan: x * 0.5 });
        THEIRS.slice(0, clamp(3 - e.left, 1, 3)).forEach((m, i) => n.note('rose', T + m, n.grid(t + 0.28, 2 * i) + 0.05, 0.34, { pan: x })); break;
      }
      default: break;
    }
  }

  /** It is you now: its tune begins, in the minor, and ends as yours. */
  becomes(x: number, boomAt: number): void {
    const n = this.s, T = n.home(), t = Math.max(n.ctx.currentTime + 0.3, boomAt + 0.55), at = (k: number) => n.grid(t, k), side = panOf(x);
    n.note('rose', T + 16, at(0), 0.36, { pan: side }); n.note('rose', T + 21, at(2), 0.36, { pan: side * 0.7 }); // la re ... and now
    YOURS.forEach((m, i) => { const w = at([4, 6, 8, 12][i]), g = [0.44, 0.48, 0.56, 0.5][i]; n.note('you', T + m, w, g, { pan: 0 }); n.note('rose', T + m + 12, w, 0.12, { pan: side * 0.4 }); });
    const z = at(8); n.note('string', T + (T > 38 ? 0 : 12), z, 0.4); n.note('choir', T + 24, z, 0.3, { pan: -0.5 }); n.note('choir', T + 31, z, 0.28, { pan: 0.5 }); n.note('celesta', T + 40, z + 0.03, 0.26);
  }

  /** The instruments only this level has, rendered before they are needed; true while there is more to do. */
  *prepare(sampler: { get(t: Timbre, m: number): unknown }): Generator<void> {
    if (this.level !== 3) return;
    for (const m of [54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84, 87]) { sampler.get('rose', m); yield; } for (const m of [75, 78, 81]) { sampler.get('epiano', m); yield; }
  }
}
