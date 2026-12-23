import { BEATS, BPM, FIELD } from '../core/types';
import type { AudioLike, GameEvent, Phase, Seed, View } from '../core/types';
import { KEYS, chordsOf, climb, degreePitch, hz } from './harmony';
import type { Chord } from './harmony';
import { ECHO_TIMBRES, renderImpulse, renderNote, renderSteps, renderSwish } from './voices';
import type { Timbre } from './voices';

const NOMINAL = BPM / 60; // beats per second
const LOOK = 0.2; // seconds scheduled ahead
const MAX_NOTES = 30;
const QUANTISE = 0.09; // a late hit waits for the next 16th only if it is nearer than this
const CACHE = 330;
const OPEN = 17000; // hz: the veil is not there
const BED = 0.42; // the bed stays behind the notes

const STAR_WAIT = 0.045; // stars answer sooner than rings
const STAR_ECHO: Timbre[] = ['marimba', 'spark', 'pluck', 'spark', 'marimba'];
const ECHO = 0.71; // the others, 3 dB under you

/** How loud each instrument sits, relative to equal loudness. */
const LEVEL: Record<Timbre, number> = {
  you: 1, marimba: 0.72, harp: 0.7, epiano: 0.74, choir: 0.98, celesta: 0.7, rose: 0.8, string: 0.62, mote: 0.09, soft: 0.3,
  pluck: 0.8, spark: 0.8, pbass: 0.8, tick: 0.3,
};

/** env: a gain nobody else automates, so a voice can always be let go without a jump. */
interface Voice { note: boolean; env: GainNode; src: AudioScheduledSourceNode[]; nodes: AudioNode[]; start: number; end: number; bed: boolean; gain: number }
interface Buses {
  notes: GainNode; near: GainNode; mine: GainNode; echo: GainNode; pad: GainNode; air: GainNode; bass: GainNode; pulse: GainNode; arp: GainNode; drive: GainNode; bed: GainNode;
  padLp: BiquadFilterNode; out: GainNode; tone: GainNode;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mod = (a: number, n: number) => ((a % n) + n) % n;

export class Score implements AudioLike {
  private ctx: BaseAudioContext | null = null;
  private live: AudioContext | null = null;
  private bus!: Buses;
  private muted = false;

  // clock: beat(t) = b0 + (t - t0) * rate, in unwrapped beats; steps are sixteenths
  private b0 = 0;
  private t0 = 0;
  private rate = NOMINAL;
  private synced = false;
  private lastBeat = -1;
  private still = 0;
  private held = false; // pause event
  private stopped = true; // the bed is silent because the game clock stands still
  private nextStep = 0;

  private chamber = 0;
  private reversed = false;
  private phase: Phase = 'title';
  private echoes = 0;
  private progress = 0;
  private unfold = 0;
  private galaxy = 0;
  private far = 0;

  /** What rang in this round (it is whispered backwards when time runs back). */
  private rung: { t: Timbre; midi: number; pan: number; beat: number }[] = [];
  /** Everything you rang in this game, in order: the stars of the galaxy. */
  private sung: { note: number; hue: number }[] = [];
  /** Audio time at which a rewind lands on beat 0, or -1. */
  private landing = -1;
  private flow = 0;
  private layer = 0;
  private cuts = 0; // shades cut in quick succession
  private lastCut = -9;
  private starTimes: { t: number; midi: number }[] = [];
  private mineTimes: number[] = [];
  private pair = false; // the first lesson of II: two rings and nothing else
  private revealed = -9;

  private voices: Voice[] = [];
  private recent: number[] = [];
  private lastMote = -1;
  private buffers = new Map<string, AudioBuffer>();
  private queue: [Timbre, number][] = [];
  private queued = '';
  private work: { key: string; gen: ReturnType<typeof renderSteps> } | null = null;
  private frame = 0;
  private wave!: PeriodicWave[];
  private airWave!: PeriodicWave[];
  private bassWave!: PeriodicWave[];
  private set = new WeakMap<AudioParam, number>();
  private swelled = new Set<string>();
  private longTone: Voice | null = null;
  private farewell: Voice[] = [];

  /** An offline context can be handed in for measurements. */
  constructor(offline?: BaseAudioContext) {
    if (offline) this.build(offline);
  }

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
      if (this.live.state !== 'running')
        await Promise.race([this.live.resume(), new Promise<void>((r) => setTimeout(r, 400))]);
    } catch (e) {
      console.warn('audio unavailable', e);
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.bus.out.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, m ? 0.08 : 0.25);
  }

  /** For the measuring script. */
  get stats() { return { voices: this.voices.length, buffers: this.buffers.size, queue: this.queue.length, rate: this.rate, stopped: this.stopped }; }
  beatNow(): number { return this.ctx ? mod(this.beatAt(this.ctx.currentTime), BEATS) : 0; }

  // ------------------------------------------------------------------ graph

  private build(ctx: BaseAudioContext): void {
    this.ctx = ctx;
    const g = (v: number, to?: AudioNode) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    const filter = (type: BiquadFilterType, f: number, q = 0.5, gain = 0) => {
      const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.gain.value = gain; return n;
    };
    const comp = (threshold: number, ratio: number, attack: number, release: number, knee: number) => {
      const n = ctx.createDynamicsCompressor();
      n.threshold.value = threshold; n.ratio.value = ratio; n.attack.value = attack; n.release.value = release; n.knee.value = knee; return n;
    };
    const out = g(this.muted ? 0 : 1, ctx.destination);
    // last guard: straight up to 0.5, then bends and never passes 0.7 (-3.1 dBFS)
    const clip = ctx.createWaveShaper();
    const curve = new Float32Array(4097);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / 2048 - 1), a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < 0.5 ? a : 0.5 + 0.2 * Math.tanh((a - 0.5) / 0.2));
    }
    clip.curve = curve; clip.connect(out);
    const trim = g(0.36, clip);
    const limiter = comp(-7, 14, 0.003, 0.18, 4); limiter.connect(trim);
    const glue = comp(-22, 2, 0.025, 0.3, 18); glue.connect(limiter);
    const shelf = filter('highshelf', 3200, 0.5, -3); shelf.connect(glue);
    const low = filter('highpass', 32, 0.6); low.connect(shelf);
    this.veil = filter('lowpass', OPEN, 0.3); this.veil.connect(low); // closes for a moment when you are hurt
    this.dip = g(1, this.veil);
    const master = g(1, this.dip);
    this.swishes = [[420, 760], [480, 1000], [560, 1300], [640, 1600], [430, 300]].map(([a, b], i) => {
      const d = renderSwish(ctx.sampleRate, a, b, i === 4 ? 0.24 : 0.2), buf = ctx.createBuffer(1, d.length, ctx.sampleRate);
      buf.copyToChannel(d, 0); return buf;
    });

    const verb = ctx.createConvolver(); verb.normalize = false; verb.buffer = renderImpulse(ctx);
    verb.connect(g(0.8, master));
    const toVerb = g(1, verb);
    const echoIn = g(1), dl = ctx.createDelay(2), lp = filter('lowpass', 1500), fb = g(0.3), pan = ctx.createStereoPanner(), dl2 = ctx.createDelay(2), pan2 = ctx.createStereoPanner();
    dl.delayTime.value = 0.75 / NOMINAL; dl2.delayTime.value = 0.75 / NOMINAL; pan.pan.value = -0.45; pan2.pan.value = 0.45;
    echoIn.connect(dl); dl.connect(lp); lp.connect(pan); lp.connect(dl2); dl2.connect(pan2); dl2.connect(fb); fb.connect(dl);
    const echoOut = g(0.5, master); pan.connect(echoOut); pan2.connect(echoOut); echoOut.connect(g(0.35, toVerb));

    const send = (from: AudioNode, v: number, e = 0) => { from.connect(g(v, toVerb)); if (e) from.connect(g(e, echoIn)); };
    const near = g(1, master), notes = g(2.1, near); send(notes, 0.34, 0.2); // `near` falls when everything recedes; the reverb stays
    const mine = g(1, notes), echo = g(1, notes);
    const bed = g(0, master);
    const bedVerb = g(1, toVerb); // follows the bed because it hangs behind it
    const padLp = filter('lowpass', 600, 0.4); padLp.connect(bed);
    const pad = g(0, padLp);
    const air = g(0, bed), bass = g(0, bed), pulse = g(0, bed), arp = g(0, bed), drive = g(0, bed);
    const tone = g(1, master); send(tone, 0.6);
    const wet = g(0, bedVerb); this.bedWet = wet;
    padLp.connect(g(0.35, wet)); air.connect(g(0.6, wet)); arp.connect(g(0.55, wet)); drive.connect(g(0.12, wet));
    this.dynamics = [glue, limiter];
    this.bus = { notes, near, mine, echo, pad, air, bass, pulse, arp, drive, bed, padLp, out, tone };

    const wave = (h: number[]) => [1.3, 0.5].map((k) => ctx.createPeriodicWave(new Float32Array(h.length + 1), new Float32Array([0, ...h.map((x) => x * k)]), { disableNormalization: true }));
    this.wave = wave([0.7, 0.3, 0.16, 0.08, 0.05, 0.025, 0.015]);
    this.bassWave = wave([0.62, 0.23, 0.08, 0.02]);
    this.airWave = wave([1]);
  }
  private bedWet!: GainNode;
  private veil!: BiquadFilterNode;
  private dip!: GainNode;
  private swishes: AudioBuffer[] = []; // four by flow, and the dull one
  private dynamics: DynamicsCompressorNode[] = []; // the measuring script takes them out

  /** Smooth parameter move; skips the call when nothing changed. */
  private to(param: AudioParam, v: number, tau: number): void {
    const last = this.set.get(param);
    if (last !== undefined && Math.abs(last - v) <= 0.004 * Math.max(Math.abs(last), 0.05)) return;
    this.set.set(param, v);
    param.setTargetAtTime(v, this.ctx!.currentTime, tau);
  }

  // ------------------------------------------------------------------ clock

  private beatAt(t: number): number { return this.b0 + (t - this.t0) * this.rate; }
  private timeOf(b: number): number { return this.t0 + (b - this.b0) / this.rate; }
  private chordAt(beat: number): Chord { return chordsOf(this.chamber, this.reversed)[Math.floor(mod(beat, BEATS) / 4)]; }

  private resync(beat: number): void {
    const now = this.ctx!.currentTime;
    this.fadeBed(0.35);
    this.b0 = beat; this.t0 = now; this.synced = true; this.stopped = false;
    this.nextStep = Math.ceil(beat * 4 - 1e-6);
    this.swelled.clear();
    // the chord under way is taken up again softly
    if (this.nextStep % 16 !== 0) this.chord(beat, now + 0.03, 4 - mod(beat, 4));
  }

  /** Time runs back: what rang is whispered in reverse order, and all of it breathes into the new beat 0. */
  private rewind(seconds: number): void {
    const now = this.ctx!.currentTime, end = now + Math.max(0.3, seconds);
    const from = this.synced ? mod(this.beatAt(now), BEATS) : Math.max(1, this.lastBeat);
    this.fadeBed(0.8);
    for (const x of this.rung.slice(-10)) {
      const at = now + (end - now) * clamp((from - x.beat) / from);
      this.swell(x.t, x.midi, Math.max(at, now + 0.35), 0.6, 0.3, -x.pan);
    }
    this.rung = [];
    const [c] = chordsOf(this.chamber, this.reversed), l = end - now;
    this.swell('you', c.pad[1], end, l, 0.26, -0.4); this.swell('you', c.pad[2], end, l * 0.8, 0.2, 0.4);
    this.swell('celesta', c.pad[2] + 12, end, l * 0.6, 0.12, 0.2); this.swell('string', c.bass + 12, end, l, 0.22);
    this.b0 = 0; this.t0 = end; this.rate = NOMINAL; this.nextStep = 0;
    this.synced = true; this.stopped = false; this.still = 0; this.landing = end; this.swelled.clear();
  }

  private halt(): void {
    if (this.stopped) return;
    this.stopped = true; this.synced = false;
    this.fadeBed(0.5);
  }

  private follow(view: View, dt: number): void {
    const now = this.ctx!.currentTime;
    let d = this.lastBeat < 0 ? 0 : view.beat - this.lastBeat;
    if (d < -BEATS / 2) d += BEATS;
    this.lastBeat = view.beat;
    const moves = Math.abs(d) > 1e-6;
    this.still = moves ? 0 : this.still + dt;
    if (this.held) { this.landing = -1; this.halt(); return; }
    if (this.landing >= 0) { // time runs back; the clock already waits at the new beat 0
      const forward = d > 0 && now > this.landing - 0.25;
      if (!forward && this.landing - now < LOOK + 0.05 && view.rewind > 0 && view.rewind < 0.8) { this.landing = now + LOOK + 0.05; this.t0 = this.landing; return; } // it takes longer than announced: wait with it
      if (!forward && now < this.landing + 0.25) return;
      this.landing = -1; this.still = 0;
    } else if (d < -1e-6) { // backwards without notice: be silent until time goes on again
      if (this.synced) { this.fadeBed(0.5); this.synced = false; }
      return;
    }
    if (this.still > 0.12) { // time is held (title, a chamber waiting to begin): the music goes on by itself
      if (!this.synced) this.resync(view.beat);
      this.b0 = this.beatAt(now); this.t0 = now; this.rate += (NOMINAL - this.rate) * (1 - Math.exp(-dt * 3)); // run free
      return;
    }
    if (!moves) return;
    if (d > 0 && dt > 0.002) {
      const r = clamp(d / dt, NOMINAL * 0.25, NOMINAL * 4);
      if (d < 1) this.rate += (r - this.rate) * (1 - Math.exp(-dt / 0.3));
    }
    if (!this.synced) { this.resync(view.beat); return; }
    const guess = this.beatAt(now);
    let err = mod(view.beat - guess, BEATS);
    if (err > BEATS / 2) err -= BEATS;
    if (Math.abs(err) > 0.4) { this.resync(view.beat); return; }
    this.b0 = guess + err * (1 - Math.exp(-dt * 5)); this.t0 = now;
  }

  // ------------------------------------------------------------------ notes

  private buffer(t: Timbre, midi: number, back = false): AudioBuffer {
    const key = `${t}${midi}${back ? 'r' : ''}`;
    let b = this.buffers.get(key);
    if (b) { this.buffers.delete(key); this.buffers.set(key, b); return b; } // newest last
    const sr = this.ctx!.sampleRate;
    return this.store(key, back ? Float32Array.from(this.buffer(t, midi).getChannelData(0)).reverse() : renderNote(t, midi, sr));
  }

  private store(key: string, data: Float32Array<ArrayBuffer>): AudioBuffer {
    const b = this.ctx!.createBuffer(1, data.length, this.ctx!.sampleRate);
    b.copyToChannel(data, 0);
    this.buffers.set(key, b);
    if (this.buffers.size > CACHE) this.buffers.delete(this.buffers.keys().next().value!);
    return b;
  }

  private keep(v: Voice): Voice {
    this.voices.push(v);
    let left = v.src.length;
    for (const s of v.src) s.onended = () => {
      if (--left > 0) return;
      for (const n of v.nodes) n.disconnect();
      const i = this.voices.indexOf(v);
      if (i >= 0) this.voices.splice(i, 1);
    };
    return v;
  }

  private release(v: Voice, tau: number): void {
    const now = this.ctx!.currentTime;
    if (v.end <= now) return;
    const stop = Math.min(v.end, Math.max(now, v.start) + tau * 11);
    v.env.gain.cancelScheduledValues(now);
    v.env.gain.setTargetAtTime(0, now, tau);
    for (const s of v.src) s.stop(stop);
    v.end = stop;
  }

  private fadeBed(sec: number): void { for (const v of [...this.voices]) if (v.bed) this.release(v, sec / 4); }

  private note(t: Timbre, midi: number, when: number, gain: number, pan = 0, to: AudioNode = this.bus.notes, bed = false): void {
    const ctx = this.ctx!;
    if (gain < 0.0015) return;
    const at = Math.max(when, ctx.currentTime);
    const playing = this.voices.filter((v) => v.note);
    if (playing.length >= MAX_NOTES) {
      let old = playing[0];
      for (const v of playing) if (v.start < old.start) old = v;
      this.release(old, 0.02);
      if (playing.length >= MAX_NOTES + 10) return;
    }
    const src = ctx.createBufferSource(), env = ctx.createGain(), p = ctx.createStereoPanner();
    src.buffer = this.buffer(t, midi);
    p.pan.value = clamp(pan, -0.7, 0.7);
    env.gain.value = gain * LEVEL[t];
    src.connect(env); env.connect(p); p.connect(to);
    src.start(at);
    this.keep({ note: true, env, src: [src], nodes: [src, env, p], start: at, end: at + src.buffer.duration, bed, gain });
  }

  /** The note backwards: it grows out of nothing and arrives at `end`. */
  private swell(t: Timbre, midi: number, end: number, length: number, gain: number, pan = 0, to: AudioNode = this.bus.notes): void {
    const ctx = this.ctx!, now = ctx.currentTime;
    const buf = this.buffer(t, midi, true);
    const l = Math.min(length, buf.duration - 0.05, end - now);
    if (l < 0.12) return;
    const src = ctx.createBufferSource(), env = ctx.createGain(), p = ctx.createStereoPanner();
    src.buffer = buf; p.pan.value = clamp(pan, -0.7, 0.7);
    const g = gain * LEVEL[t], s = end - l;
    env.gain.setValueAtTime(0, s);
    env.gain.linearRampToValueAtTime(g * 0.8, end - Math.min(0.07, l / 3));
    env.gain.linearRampToValueAtTime(0, end);
    const kill = ctx.createGain();
    src.connect(env); env.connect(kill); kill.connect(p); p.connect(to);
    src.start(s, buf.duration - l); src.stop(end + 0.02);
    this.keep({ note: true, env: kill, src: [src], nodes: [src, env, kill, p], start: s, end: end + 0.02, bed: true, gain });
  }

  private timbre(hue: number): Timbre { return hue === -2 ? 'you' : hue === -1 ? 'rose' : ECHO_TIMBRES[mod(hue, ECHO_TIMBRES.length)]; }

  /** When a hit sounds: on the next 16th if that is near, else at once. Returns [time, beat]. */
  private place(beat?: number, reach = QUANTISE): [number, number] {
    const now = this.ctx!.currentTime;
    if (!this.synced) return [now, beat ?? 0];
    const here = this.beatAt(now);
    let b = here;
    if (beat !== undefined) { // the beat it was rung at, brought next to the clock
      let d = mod(beat - here, BEATS); if (d > BEATS / 2) d -= BEATS;
      if (Math.abs(d) < 0.4) b = here + d;
    }
    const grid = Math.ceil(b * 4 - 0.15) / 4; // up to 28 ms late counts as on the grid
    const wait = this.timeOf(grid) - now;
    return wait > 0 && wait < reach ? [now + wait, grid] : [now, Math.max(b, grid - 0.25 + 0.15)];
  }

  private pitch(seed: Seed, beat: number): number {
    const m = degreePitch(this.chamber, this.chordAt(beat + 0.02), seed.note);
    if (seed.kind !== 'knot') return m;
    return m - 12 < 40 ? m : m - 12; // the string lies an octave lower; its runs keep their contour
  }

  /** An arc is a run from the octave below up to its note's octave; with time reversed it comes down again. */
  private run(seed: Seed, step: number, beat: number): number {
    const n = Math.max(1, Math.round(seed.span * 2)), k = clamp(this.reversed ? n - step : step, 0, n);
    const c = this.chordAt(beat + 0.02);
    return climb(c, this.pitch(seed, beat) - 12, n > 8 ? Math.round((k * 8) / n) : k);
  }

  private crowd(now: number): number { // many notes at once: each a little softer
    this.recent = this.recent.filter((t) => now - t < 0.35); this.recent.push(now);
    return 1 / (1 + 0.22 * (this.recent.length - 1));
  }

  private ring(e: Extract<GameEvent, { type: 'ring' }>): void {
    const [t, b] = this.place(e.beat);
    const pan = (e.pos.x / FIELD.x) * 0.6;
    const m = this.pitch(e.seed, b);
    const mine = !e.echo;
    const to = mine ? this.bus.mine : this.bus.echo;
    let g = mine ? 0.95 : 0.95 * ECHO * this.crowd(this.ctx!.currentTime) * (this.chamber === 4 ? 0.8 : 1); // yours never give way to the others
    if (this.phase === 'end' || (this.phase === 'finale' && this.unfold > 0.9)) return;
    if (this.phase === 'finale') { // the many thin out towards the one
      if (mod(Math.sin(e.seed.id * 78.233 + e.beat * 12.9898) * 43758.5453, 1) < this.unfold * 1.3) return;
      g *= 1 - 0.6 * this.unfold;
    }
    this.rung.push({ t: e.seed.kind === 'knot' ? 'string' : this.timbre(e.hue), midi: m, pan, beat: mod(b, BEATS) });
    if (this.rung.length > 40) this.rung.shift();
    if (mine) { this.sung.push({ note: e.seed.note, hue: Math.max(0, this.echoes) }); if (this.sung.length > 96) this.sung.shift(); }
    if (this.pair && this.rung.length > 1) {
      const a = this.rung[this.rung.length - 2], z = this.rung[this.rung.length - 1];
      if (Math.abs(z.beat - a.beat) < 1.5 && a.t !== z.t) this.reveal(a.midi, z.midi, t);
    }
    if (e.seed.kind === 'knot') {
      this.note('string', m, t, g * 1.05, pan, to);
      this.note(this.timbre(e.hue), m + 12, t + 0.012, g * 0.28, pan, to);
      return;
    }
    if (mine && this.chamber === 4) { // you are the someone
      this.note('you', m, t, g * 0.92, pan, to); this.note('rose', m, t, g * 0.55, pan * 0.5, to);
    } else {
      this.note(this.timbre(e.hue), m, t, g, pan, to);
      if (mine && m < 78) this.note('celesta', m + 12, t, g * 0.125, -pan * 0.6, to); // the glint
    }
  }

  onEvent(e: GameEvent): void {
    if (e.type === 'pause') this.held = e.on;
    if (!this.ctx || this.asleep()) return;
    const now = this.ctx.currentTime;
    switch (e.type) {
      case 'ring': this.ring(e); break;
      case 'ride': {
        const [t, b] = this.place();
        this.note(this.timbre(e.hue), this.run(e.seed, e.step, b), t, e.echo ? 0.36 * ECHO * this.crowd(now) : 0.36, (e.pos.x / FIELD.x) * 0.6, e.echo ? this.bus.echo : this.bus.mine);
        break;
      }
      case 'mote': {
        if (now - this.lastMote < 0.07) break;
        this.lastMote = now;
        const c = this.chordAt(this.beatAt(now));
        this.note('mote', climb(c, 84, mod(e.index * 5 + 2, 7)), now, 0.8 * this.crowd(now), (e.pos.x / FIELD.x) * 0.7);
        break;
      }
      case 'miss': { // a tiny low sigh
        const m = this.chordAt(this.beatAt(now)).bass + 12;
        this.note('soft', m, now, 0.3, (e.pos.x / FIELD.x) * 0.4);
        break;
      }
      case 'complete': if (now - this.revealed > 0.5) this.bloom(); break;
      case 'rewind': this.rewind(e.seconds); break;
      case 'round': case 'chamber': this.rung = []; break;
      case 'star': this.starHit(e); break;
      case 'leap': this.leap(e); break;
      case 'cut': this.cut(e); break;
      case 'hurt': this.hurt(e.pos.x); break;
      case 'layer': if (e.layer > 0) this.lift(); break;
      default: break;
    }
  }

  // ---- the play of stars

  /** The melody of a chain: runs of six chord notes which start a little higher each time, then come home. */
  private ladder(c: Chord, chain: number): number {
    const n = Math.max(0, Math.round(chain) - 1);
    return climb(c, 60, (n % 6) + [0, 1, 2, 1][Math.floor(n / 6) % 4]);
  }

  private starHit(e: Extract<GameEvent, { type: 'star' }>): void {
    if (this.phase === 'end' || (this.phase === 'finale' && this.unfold > 0.9)) return;
    const [t, b] = this.place(e.beat, STAR_WAIT), c = this.chordAt(b + 0.02), pan = (e.pos.x / FIELD.x) * 0.6;
    let m = e.chain > 0 ? this.ladder(c, e.chain) : degreePitch(this.chamber, c, e.seed.note);
    while (m > 86) m -= 12;
    this.starTimes = this.starTimes.filter((x) => t - x.t < 0.5);
    if (!e.echo) {
      this.sung.push({ note: e.seed.note, hue: Math.max(0, this.echoes) }); if (this.sung.length > 96) this.sung.shift();
      this.mineTimes = this.mineTimes.filter((x) => t - x < 1); this.mineTimes.push(t); // the faster you go, the lighter each touch
      this.note('pluck', m, t, (0.62 + 0.08 * this.flow) / (1 + 0.09 * (this.mineTimes.length - 1)), pan, this.bus.mine);
      if (e.chain % 6 === 0 && e.chain > 0) this.note('celesta', m + (m < 76 ? 12 : 0), t + 0.01, 0.13 + 0.08 * this.flow, -pan, this.bus.mine); // top of a run
      if (this.chamber === 4) this.note('rose', m, t, 0.14, pan * 0.5, this.bus.mine);
    } else {
      const h = Math.max(0, e.hue), up = [0, 12, -12][h % 3]; // each life in its own register: a canon, not a crowd
      if (m + up >= 55 && m + up <= 88) m += up;
      const n = this.starTimes.length;
      if (n >= 6 || (n >= 4 && e.seed.id % 2) || this.starTimes.some((x) => x.midi === m && Math.abs(t - x.t) < 0.06)) return;
      this.starTimes.push({ t, midi: m });
      this.note(e.hue === -1 ? 'celesta' : STAR_ECHO[h % STAR_ECHO.length], m, t, (0.31 * (this.phase === 'finale' ? 1 - 0.6 * this.unfold : 1)) / (1 + 0.12 * n), pan, this.bus.echo);
    }
    this.rung.push({ t: 'pluck', midi: m, pan, beat: mod(b, BEATS) }); if (this.rung.length > 40) this.rung.shift();
  }

  private swish(k: number, gain: number, pan: number, to: number): void {
    const ctx = this.ctx!, t = ctx.currentTime, src = ctx.createBufferSource(), env = ctx.createGain(), p = ctx.createStereoPanner();
    src.buffer = this.swishes[k]; env.gain.value = gain;
    p.pan.setValueAtTime(clamp(pan, -0.6, 0.6), t); p.pan.linearRampToValueAtTime(clamp(to, -0.6, 0.6), t + 0.15);
    src.connect(env); env.connect(p); p.connect(this.bus.mine); src.start(t);
    this.keep({ note: true, env, src: [src], nodes: [src, env, p], start: t, end: t + src.buffer.duration, bed: false, gain });
  }

  private leap(e: Extract<GameEvent, { type: 'leap' }>): void {
    const a = (e.from.x / FIELD.x) * 0.6, z = (e.to.x / FIELD.x) * 0.6;
    this.swish(e.hit ? Math.min(3, Math.floor(this.flow * 4)) : 4, e.hit ? 0.09 + 0.03 * this.flow : 0.08, a, z);
    if (!e.offSelf) return;
    const [t, b] = this.place(undefined, STAR_WAIT), c = this.chordAt(b + 0.02); // two of you, two notes
    const lo = climb(c, 59, 0); let hi = climb(c, lo, 1); if (hi - lo < 3) hi = climb(c, lo, 2);
    this.note('epiano', lo, t, 0.5, a, this.bus.mine); this.note('you', hi, t + 0.05, 0.42, z, this.bus.mine);
    this.note('choir', hi, t + 0.04, 0.2, -z, this.bus.mine);
    for (let i = 1; i <= 3; i++) this.note('celesta', climb(c, hi + 12, i - 1), t + 0.08 + i * 0.07, 0.13 - i * 0.02, 0.4 * (i - 2), this.bus.mine);
  }

  /** The thread goes through a shade like a bow through silk. Several in a row stack a chord upwards. */
  private cut(e: Extract<GameEvent, { type: 'cut' }>): void {
    const now = this.ctx!.currentTime;
    this.cuts = now - this.lastCut < 0.4 ? this.cuts + 1 : 0; this.lastCut = now;
    const n = Math.min(this.cuts, 9), c = this.chordAt(this.beatAt(now) + 0.02), pan = (e.pos.x / FIELD.x) * 0.6;
    const g = (e.echo ? ECHO : 1) / (1 + 0.1 * n), to = e.echo ? this.bus.echo : this.bus.mine;
    if (n === 0) this.note('string', c.bass + (c.bass < 38 ? 12 : 0), now, 0.42 * g, pan * 0.4, to); // the depth, once
    this.note('string', climb(c, 50, n), now, 0.8 * g, pan, to);
    if (n % 2 === 0 || n < 3) this.note('choir', climb(c, 57, n), now + 0.02, 0.34 * g, -pan * 0.7, to); // the chord stays in the air
    this.swish(1, 0.11 * g, pan, -pan);
    const top = climb(c, 74, Math.min(n, 3));
    for (let i = 0; i < (n < 2 ? 5 : 2); i++) this.note('celesta', climb(c, top - 12, Math.max(0, 4 - i)), now + 0.09 + i * 0.055, (0.25 - i * 0.03) * g, pan + (i - 2) * 0.18, to);
  }

  private hurt(x: number): void {
    const now = this.ctx!.currentTime, f = this.veil.frequency, d = this.dip.gain;
    for (const q of [f, d]) q.cancelScheduledValues(now);
    f.setTargetAtTime(380, now, 0.035); f.setTargetAtTime(OPEN, now + 0.38, 0.16);
    d.setTargetAtTime(0.5, now, 0.04); d.setTargetAtTime(1, now + 0.36, 0.14);
    this.note('soft', this.chordAt(this.beatAt(now)).bass + 12, now, 1.1, (x / FIELD.x) * 0.3);
    this.cuts = 0;
  }

  /** The chamber opens: a harp rises into the next beat and a held note stays above. */
  private lift(): void {
    const now = this.ctx!.currentTime, b = Math.ceil(this.beatAt(now) + 0.75), c = this.chordAt(b + 0.02), end = this.synced ? this.timeOf(b) : now + 0.6;
    for (let i = 0; i < 7; i++) this.note('harp', climb(c, 60, i), end - (6 - i) * 0.085, 0.16 + i * 0.03, -0.45 + i * 0.15);
    this.note('choir', climb(c, 67, 0), end, 0.32, -0.35); this.note('choir', climb(c, 67, 2), end + 0.06, 0.28, 0.35);
    this.note('string', c.bass + 12, end, 0.42);
  }

  private asleep(): boolean { return !!this.live && this.live.state !== 'running'; }

  private bloom(): void {
    const [t0, b] = this.place();
    const c = this.chordAt(b + 0.02);
    const root = climb(c, 60, 0), gap = 0.5 / this.rate / 3;
    for (let i = 0; i < 8; i++)
      this.note(i % 2 ? 'celesta' : 'you', climb(c, root, i), t0 + 0.12 + i * gap * (1 + i * 0.05), (0.36 - i * 0.022) * (i % 2 ? 0.8 : 1), (i % 2 ? 0.5 : -0.5) * (i / 8));
    this.note('choir', climb(c, 60, 1), t0 + 0.1, 0.3, -0.4);
    this.note('choir', climb(c, 60, 3), t0 + 0.25, 0.28, 0.4);
    this.note('string', c.bass + 12, t0 + 0.05, 0.6);
  }

  /** The two rings of the first lesson, together at last: their interval is held, opens, and is answered from above. */
  private reveal(a: number, b: number, t: number): void {
    this.revealed = this.ctx!.currentTime;
    const beat = 1 / this.rate, lo = Math.min(a, b), hi = Math.max(a, b);
    this.bloom();
    this.note('choir', lo, t + 0.04, 0.36, -0.45); this.note('choir', hi === lo ? lo + 12 : hi, t + 0.12, 0.36, 0.45);
    for (let k = 1; k <= 3; k++) { // three answers, wider and softer each time
      const g = 0.24 * 0.72 ** (k - 1), up = k < 3 ? 12 : 0;
      this.note('celesta', lo + up, t + k * beat * 1.5, g, -0.3 * k * 0.7); this.note('celesta', hi + up, t + k * beat * 1.5 + 0.05, g, 0.3 * k * 0.7);
    }
  }

  // ------------------------------------------------------------------ bed

  /** Pad and bass for the rest of a chord. */
  private chord(beat: number, t: number, beats: number): void {
    const ctx = this.ctx!, c = this.chordAt(beat);
    const len = beats / this.rate, back = this.reversed;
    const att = Math.min(back ? len * 0.92 : 1.1, len * 0.92), rel = back ? 0.5 : 1.5;
    const layer = (freqs: number[], wave: PeriodicWave[], level: number, bus: AudioNode, det: number, a: number, r: number, spread: number) => {
      const env = ctx.createGain(), l = ctx.createStereoPanner(), rr = ctx.createStereoPanner(), src: OscillatorNode[] = [];
      l.pan.value = -spread; rr.pan.value = spread; l.connect(env); rr.connect(env);
      const kill = ctx.createGain(); env.connect(kill); kill.connect(bus);
      freqs.forEach((m, i) => { for (const s of det ? [-1, 1] : [0]) {
        const o = ctx.createOscillator();
        o.setPeriodicWave(wave[s > 0 ? 1 : 0]); // the twin is weaker, so the pair shimmers and never pulses
        o.frequency.value = hz(m); o.detune.value = s * (det + i * 0.6);
        o.connect((i + (s > 0 ? 1 : 0)) % 2 ? rr : l); o.start(t); o.stop(t + len + r * 1.02 + 0.05); src.push(o);
      } });
      const g = env.gain;
      g.setValueAtTime(0, t);
      g.setValueCurveAtTime(CURVE_UP.map((x) => x * level), t, a);
      g.setValueCurveAtTime(CURVE_UP.map((x) => (1 - x) * level), t + Math.max(a + 0.01, len), r);
      this.keep({ note: false, env: kill, src, nodes: [...src, l, rr, env, kill], start: t, end: t + len + r * 1.02 + 0.05, bed: true, gain: level });
    };
    layer(c.pad, this.wave, 0.06, this.bus.pad, 2, att, rel, 0.55);
    layer([c.bass], this.bassWave, 0.15, this.bus.bass, 0, Math.min(back ? len * 0.8 : 0.12, len * 0.8), back ? 0.3 : 0.7, 0);
    if (this.phase === 'perform' || this.phase === 'finale' || this.echoes >= 2 || this.progress > 0.6)
      layer([c.pad[1] + 12, c.pad[3] + 12], this.airWave, 0.028, this.bus.air, 5, att, rel, 0.7);
  }

  private thump(t: number, g: number): void {
    const ctx = this.ctx!, o = ctx.createOscillator(), env = ctx.createGain();
    o.frequency.setValueAtTime(96, t); o.frequency.exponentialRampToValueAtTime(54, t + 0.09);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(g, t + 0.012); env.gain.setTargetAtTime(0, t + 0.012, 0.06);
    const kill = ctx.createGain();
    o.connect(env); env.connect(kill); kill.connect(this.bus.pulse); o.start(t); o.stop(t + 0.5);
    this.keep({ note: false, env: kill, src: [o], nodes: [o, env, kill], start: t, end: t + 0.5, bed: true, gain: g });
  }

  private step(i: number): void {
    const s = mod(i, 64), beat = s / 4, t = this.timeOf(i / 4), c = this.chordAt(beat);
    const full = this.phase === 'perform' || (this.phase === 'finale' && this.unfold < 0.35);
    if (s % 16 === 0) this.chord(beat, t, 4);
    if (s % 4 === 0 && this.phase !== 'title' && this.phase !== 'end') this.thump(t, s % 16 === 0 ? 0.3 : 0.17);
    // breath into the turn of the round
    if (this.phase !== 'end' && this.phase !== 'title') {
      const [c0] = chordsOf(this.chamber, this.reversed);
      if (!this.reversed && s === 56) {
        const end = this.timeOf(i / 4 + 2);
        this.swell('you', c0.pad[1], end, 1.5, 0.15, -0.4, this.bus.notes);
        this.swell('celesta', c0.pad[2] + 12, end, 1.2, 0.08, 0.4, this.bus.notes);
      } else if (this.reversed && s === 0) {
        this.note('you', c0.pad[1], t, 0.1, 0.4, this.bus.notes, true); // time runs the other way: the breath goes out
        this.note('celesta', c0.pad[2] + 12, t, 0.063, -0.4, this.bus.notes, true);
      }
    }
    // a harp-like figure, felt more than heard while playing, in front when the piece is performed
    if (s % 2 === 0 && this.phase !== 'title' && this.phase !== 'end') {
      const k = s / 2, on = full || (k % 4 === 3 || ((this.echoes >= 3 || this.layer >= 1) && k % 4 === 1) || (this.layer >= 3 && k % 2 === 0));
      if (on) {
        const shape = [0, 2, 4, 3, 5, 4, 2, 3][this.reversed ? 7 - (k % 8) : k % 8];
        const m = climb(c, 66, shape), pan = 0.5 * Math.sin(k * 0.9);
        if (this.reversed) this.swell('soft', m, t + 0.5 / this.rate, 0.5, 1, pan, this.bus.arp);
        else this.note('soft', m, t, 1 - 0.25 * (k % 2), pan, this.bus.arp, true);
      }
    }
    // each layer of a chamber brings a part: a tenor line, then its answer an octave up
    if (this.phase === 'play' && this.layer >= 1 && s % 8 === 4) this.note('harp', climb(c, 55, [1, 3, 2, 0][(s >> 3) % 4]), t, 0.22, -0.35, this.bus.notes, true);
    if (this.phase === 'play' && this.layer >= 2 && s % 16 === 14) this.note('celesta', climb(c, 72, (s >> 4) % 3), t, 0.12, 0.4, this.bus.notes, true);
    if ((this.phase === 'play' || this.phase === 'perform') && this.flow > 0.06) this.drive(s, c, t);
    if (this.phase === 'finale' && this.galaxy > 0.02) this.star(i, s, c, t);
    if (full && s % 16 === 10) this.note('string', c.bass + 12, t, 0.22, 0.1, this.bus.notes, true);
  }

  /** Flow is rhythm: a plucked bass in eighths and a fingertip between them. */
  private drive(s: number, c: Chord, t: number): void {
    if (s % 2 === 0) {
      const k = (s / 2) % 8, root = c.bass + (c.bass < 40 ? 12 : 0);
      this.note('pbass', k === 3 || k === 6 ? climb(c, root + 5, 1) : k === 7 ? root + 12 : root, t, k % 4 === 0 ? 1 : 0.7, 0, this.bus.drive, true);
    }
    if (s % 4 === 2 || (this.flow > 0.55 && s % 2 === 1)) this.note('tick', 83, t, s % 4 === 2 ? 0.8 : 0.4, s % 8 < 4 ? 0.3 : -0.3, this.bus.drive, true);
  }

  /** Your own notes come back in the order you rang them, each voice a little further round the circle. */
  private star(i: number, s: number, c: Chord, t: number): void {
    const G = this.galaxy, F = this.far;
    if (s % (G < 0.35 || F > 0.7 ? 4 : 2)) return;
    const k = i >> 1, x = this.sung.length ? this.sung[mod(k, this.sung.length)] : { note: [0, 4, 7, 5, 9, 7, 4, 2][mod(k, 8)], hue: k };
    const turn = (i / 4) * 0.55 + (k % 2) * Math.PI; // two arms, one turn in about eleven beats
    const depth = 0.72 + 0.28 * Math.cos(turn); // nearer in front, softer behind
    let m = degreePitch(5, c, x.note); while (m > 81) m -= 12;
    const g = 0.4 * smooth(0, 0.6, G) * depth * (1 - 0.55 * F) * (s % 4 ? 0.7 : 1);
    this.note(k % 5 === 0 ? 'you' : this.timbre(x.hue + (k % 3)), m, t, g, 0.7 * Math.sin(turn), this.bus.notes, true);
    if (s % 16 === 0) this.note('choir', climb(c, 60, 1 + ((i >> 4) % 3)), t, 0.3 * G * (1 - 0.4 * F), 0.5 * Math.cos(turn), this.bus.notes, true);
  }

  private tone(on: boolean): void {
    const ctx = this.ctx!;
    if (!on) { if (this.longTone) { this.release(this.longTone, 0.55); this.longTone = null; } return; }
    if (this.longTone) return;
    const t = ctx.currentTime, env = ctx.createGain(), src: OscillatorNode[] = [], nodes: AudioNode[] = [env];
    env.gain.value = 0; env.connect(this.bus.tone);
    for (const [m, a, det] of [[57, 0.4, 0], [69, 1.4, 0], [69, 0.14, 1.6], [81, 0.1, 0]]) { // A: shared by all four chords
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = hz(m); o.detune.value = det; g.gain.value = a; o.connect(g); g.connect(env); o.start(t);
      src.push(o); nodes.push(o, g);
    }
    this.longTone = this.keep({ note: false, env, src, nodes, start: t, end: Infinity, bed: false, gain: 1 });
  }

  // ------------------------------------------------------------------ frame

  update(view: View, dt: number): void {
    const was = this.phase, wasChamber = this.chamber;
    const turned = view.chamber !== this.chamber || view.reversed !== this.reversed;
    this.chamber = view.chamber; this.reversed = view.reversed; this.phase = view.phase; this.unfold = view.unfold;
    this.galaxy = view.galaxy ?? 0; this.far = view.far ?? 0;
    this.flow = clamp(view.flow ?? 0); this.layer = view.layer ?? 0;
    this.pair = view.chamber === 1 && view.seeds.length === 2 && view.seeds.every((q) => q.seed.kind === 'spark');
    if (view.phase === 'title') this.sung = [];
    let n = 0;
    for (const l of view.lights) if (l.hue >= 0 && l.alpha > 0.3) n++;
    this.echoes = n;
    this.progress = view.total > 0 ? view.done / view.total : 0;
    this.frame++;
    if (!this.ctx || this.asleep()) { this.synced = false; this.lastBeat = view.beat; return; }
    if (turned) { this.synced = false; this.landing = -1; } // new harmony: the bed crosses over
    this.follow(view, dt);

    if (view.phase !== was) {
      if (view.phase === 'end') this.lastNote();
      if (was === 'end') { // someone begins again: the last note, sounding or still to come, is gone within 0.3 s
        for (const v of this.farewell) this.release(v, 0.05);
        this.farewell = []; this.synced = false;
      }
    }
    if (view.phase === 'finale' && view.unfold > 0.3) this.tone(true);
    else if (this.longTone) this.tone(false);

    this.mix();
    if (!this.stopped && this.synced) {
      const until = this.ctx.currentTime + LOOK;
      const t = this.timeOf(this.nextStep / 4);
      if (t < this.ctx.currentTime - 0.08) this.nextStep = Math.ceil(this.beatAt(this.ctx.currentTime) * 4);
      while (this.timeOf(this.nextStep / 4) < until) this.step(this.nextStep++);
      if (view.reversed && view.phase === 'play') this.foretell(view);
    }
    this.prewarm(view, turned || wasChamber !== view.chamber);
  }

  private mix(): void {
    const b = this.bus, L = Math.min(this.echoes, 5), P = this.progress, u = this.unfold;
    let pad = 0, air = 0, bass = 0, pulse = 0, arp = 0, cut = 600, tau = 0.7;
    switch (this.phase) {
      case 'title': pad = 1.15; bass = 0.25; cut = 620; tau = 1.6; break;
      case 'play':
        pad = 0.62 + 0.08 * L + 0.18 * P; air = L >= 2 ? 0.35 + 0.3 * P : 0.35 * P; bass = 0.5 + 0.09 * L + 0.1 * P;
        pulse = 0.55 + 0.05 * L; arp = L >= 1 ? 0.22 + 0.09 * L + 0.15 * P : 0; cut = 620 + 110 * L + 260 * P; break;
      case 'perform': pad = 1.15; air = 0.95; bass = 0.95; pulse = 0.7; arp = 0.95; cut = 1500; tau = 1; break;
      case 'between': pad = 0.7; air = 0.3; bass = 0.45; pulse = 0.25; arp = 0.15; cut = 700; tau = 1; break;
      case 'finale': {
        const k = 1 - smooth(0, 0.85, u);
        pad = 1.1 * k; air = 0.9 * k; bass = 0.95 * k; pulse = 0.6 * (1 - smooth(0, 0.4, u)); arp = 0.8 * (1 - smooth(0, 0.5, u)); cut = 500 + 1000 * k;
        const w = smooth(0, 0.8, this.galaxy) * (1 - 0.5 * this.far); // the warm return, then distance
        pad += 0.95 * w; air += 0.8 * w; bass += 0.7 * w * (1 - 0.6 * this.far); pulse += 0.22 * w; arp += 0.35 * w; cut += 500 * w; break;
      }
      case 'end': tau = 0.6; break;
    }
    if (this.phase === 'play') { const y = Math.min(this.layer, 3); pad += 0.07 * y; air += 0.14 * y; arp += 0.1 * y; cut += 120 * y + 250 * this.flow; }
    const fl = this.phase === 'play' || this.phase === 'perform' ? this.flow : 0;
    if (this.phase === 'play') { const many = 1 - 0.05 * L * fl; pad *= many; air *= many; this.to(b.echo.gain, 1 - 0.22 * smooth(1, 4, L), 0.6); } else this.to(b.echo.gain, 1, 0.6); // full rounds stay as calm as empty ones
    this.to(b.drive.gain, 0.75 * smooth(0.05, 0.95, fl), fl > 0 ? 0.45 : 0.7);
    this.to(b.pad.gain, pad, tau); this.to(b.air.gain, air, tau); this.to(b.bass.gain, bass, tau);
    this.to(b.pulse.gain, pulse, tau); this.to(b.arp.gain, arp, tau); this.to(b.padLp.frequency, cut, tau);
    const open = this.stopped ? 0 : this.phase === 'title' ? 0.55 : BED;
    const f = this.phase === 'finale' ? this.far : 0;
    this.to(b.bed.gain, open * (1 - 0.75 * f), 0.25); this.to(this.bedWet.gain, open * (1 + 0.7 * f), 0.25);
    this.to(b.near.gain, 1 - 0.75 * f, 0.4);
    if (this.longTone && this.phase === 'finale') this.to(this.longTone.env.gain, 0.024 * smooth(0.3, 0.95, u) * (1 - 0.6 * smooth(0, 0.7, this.galaxy)), 0.6);
  }

  /** The eye is open: the long tone lets go, silence, and one last note, home. */
  private lastNote(): void {
    this.fadeBed(1.8);
    const t = this.ctx!.currentTime + 2.5, before = this.voices.length;
    this.note('you', 62, t, 0.42); this.note('string', 38, t, 0.22); this.note('celesta', 74, t + 0.02, 0.08);
    this.farewell = this.voices.slice(before);
  }

  /** Backwards, sounds are heard before they happen: owned rings swell into their beat. */
  private foretell(view: View): void {
    const here = this.beatAt(this.ctx!.currentTime);
    for (const s of view.seeds) {
      if ((s.seed.kind !== 'spark' && s.seed.kind !== 'arc') || (s.owner === null && !s.seed.rose)) continue;
      let at = s.seed.beat + (s.seed.kind === 'arc' ? s.seed.span : 0);
      if (s.owner !== null) for (const l of view.lives) { const x = l.hue === s.owner ? l.rung.get(s.seed.id) : undefined; if (x !== undefined) at = x; }
      const d = mod(at - here, BEATS);
      if (d > 1.1 || d < 0.35) continue;
      const beat = here + d, key = `${s.seed.id}@${Math.round(beat)}`;
      if (this.swelled.has(key)) continue;
      this.swelled.add(key);
      const pan = (s.pos.x / FIELD.x) * 0.6;
      if (s.owner !== null) this.swell(this.timbre(s.owner), this.pitch(s.seed, beat), this.timeOf(beat), d / this.rate, 0.34, pan);
      else this.swell('rose', this.pitch(s.seed, beat), this.timeOf(beat), d / this.rate, 0.2, pan);
    }
    if (this.swelled.size > 200) this.swelled.clear();
  }

  /** Render the notes this chamber will need ahead of time, a little in every frame, so that no hit ever waits for one. */
  private prewarm(view: View, turned: boolean): void {
    const key = `${view.chamber}${view.reversed}${this.echoes}${view.seeds.length}${view.round}`;
    if (turned || key !== this.queued) {
      this.queued = key; this.queue = [];
      const add = (t: Timbre, m: number) => this.queue.push([t, m]);
      const next = ECHO_TIMBRES[this.echoes % ECHO_TIMBRES.length];
      const seen = [...view.seeds].sort((a, b) => a.seed.beat - b.seed.beat);
      for (const c of chordsOf(this.chamber, this.reversed)) {
        for (let i = 0; i < 8; i++) { const m = climb(c, 60, i); add('pluck', m); for (const up of [0, 12, -12]) if (this.echoes && m + up >= 55 && m + up <= 88) add(up === 12 ? 'spark' : up ? 'pluck' : 'marimba', m + up); }
        const root = c.bass + (c.bass < 40 ? 12 : 0);
        add('pbass', root); add('pbass', root + 12); add('pbass', climb(c, root + 5, 1));
        for (let i = 0; i < 6; i++) { add('string', climb(c, 50, i)); add('choir', climb(c, 57, i)); add('celesta', climb(c, 62, i)); }
      }
      add('tick', 83);
      for (const { seed, owner } of seen) {
        if (seed.kind === 'star' || seed.kind === 'shade') continue;
        const end = seed.beat + (seed.kind === 'arc' ? seed.span : 0), m = this.pitch(seed, end);
        const t = owner === null ? 'you' : this.timbre(owner);
        if (seed.kind === 'knot') { add('string', m); add(t, m + 12); continue; }
        add(t, m);
        if (owner === null) { add('celesta', m + 12); if (this.chamber === 4) add('rose', m); }
        if (seed.kind === 'arc') for (let i = 1; i <= seed.span * 2; i++) add(t, this.run(seed, i, seed.beat + i / 2));
      }
      for (const { seed } of seen) if (seed.kind === 'spark' || seed.kind === 'arc') add(next, this.pitch(seed, seed.beat));
      if (this.chamber === 5) for (const h of [-2, -1, 0, 1, 2, 3, 4]) // the finale brings back notes of every life
        for (let m = climb(this.chordAt(0), 59, 0); m < 88; m++) if (KEYS[5].pent.includes(m % 12)) add(this.timbre(h), m);
      const chords = chordsOf(this.chamber, this.reversed);
      if (this.chamber === 1) { add('you', chords[0].pad[2]); add('string', chords[0].bass + 12); add('choir', 59); }
      add('you', chords[0].pad[1]); add('celesta', chords[0].pad[2] + 12); // the breath
      if (this.chamber === 5) { add('you', 62); add('string', 38); add('celesta', 74); } // the last note
      for (const c of chords) {
        for (let i = 0; i < 8; i++) add(i % 2 ? 'celesta' : 'you', climb(c, climb(c, 60, 0), i)); // the bloom
        add('choir', climb(c, 60, 1)); add('choir', climb(c, 60, 3));
        for (let i = 0; i < 6; i++) add('soft', climb(c, 66, i));
        for (let i = 0; i < 7; i++) add('mote', climb(c, 84, i));
        add('string', c.bass + 12);
      }
    }
    const until = performance.now() + 1.2; // at most about a millisecond of each frame
    do {
      if (!this.work) {
        const next = this.queue.shift();
        if (!next) return;
        const key = `${next[0]}${next[1]}`;
        if (!this.buffers.has(key)) this.work = { key, gen: renderSteps(next[0], next[1], this.ctx!.sampleRate) };
        continue;
      }
      const s = this.work.gen.next();
      if (s.done) { if (!this.buffers.has(this.work.key)) this.store(this.work.key, s.value); this.work = null; }
    } while (performance.now() < until);
  }
}

const CURVE_UP = Float32Array.from({ length: 65 }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / 64));
