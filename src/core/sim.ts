import { BEATS, BPM, FIELD, PUPIL, ROUND, SAMPLE_HZ } from './types.ts';
import type { GameEvent, Life, LightView, Seed, SeedView, Thread, Vec, View } from './types.ts';
import { catmull, clamp, smooth } from './path.ts';

export const HZ = 120;
export const TICKS = ROUND * HZ;              // 1200
export const TPB = (HZ * 60) / BPM;           // ticks per beat: 75
const HALF = (k: number) => Math.round((k * TPB) / 2);  // tick of the k-th half beat
const SKIP = HZ / SAMPLE_HZ;                  // ticks per recorded sample
export const SAMPLES = ROUND * SAMPLE_HZ + 1; // 601

/** How the light sits in the hand. */
export const FEEL = {
  speed: 12,      // top speed, units/s
  pull: 11,       // desired speed per unit of distance
  grip: 42,       // how fast velocity follows desire, 1/s: near critical damping, it goes there and stops
  ease: 0.01,     // s, softens every change of mind
  touch: 1.0,     // spark radius
  magnet: 1.15,   // spark radius on the very beat
  ride: 1.45,     // arc radius
  carry: 0.45,    // how much of a ridden arc's own motion it lends you
  rideShare: 0.6, // part of an arc to be ridden
  star: 0.55,     // a leap lights every star it passes this near
  brush: 0.32,    // flying by hand lights only what it really touches, and keeps a chain but does not lengthen it
  shade: 0.55,    // touching a shade
  cut: 0.42,      // thread to shade
};

/** The leap. */
export const LEAP = {
  reach: 5.5,     // how far an ordinary leap finds a target
  sling: 7.5,     // and how far when leaving from one of your own lights
  empty: 2.8,     // a leap into nothing
  time: 0.1,      // s, plus a little for distance
  recharge: 0.7,  // s, after a leap into nothing
  stop: 4,        // ticks of stillness in which a hit is felt (the clock goes on)
  exit: 9,        // speed kept when leaving a star
  glide: 0.28,    // s until the hand has it wholly back
  buffer: 0.16,   // s a too early press is remembered
  keep: 1.6,      // beats without a hit until the chain is lost
  armed: 1.7,     // beats in which a leap off yourself is still a slingshot
  daze: 0.5,      // s
} as const;

/** A star which only answers to a leap off yourself (or off the star before it). */
export const isDeep = (s: Seed) => s.kind === 'star' && s.span === 0;
const DEEP_SPAN = 6;
/** Part of a layer that must be lit for the next to open. It falls with every further round, so nobody is ever stuck. */
export const ENOUGH = [0.55, 0.3, 0] as const;
/** Lit part at which the next layer opens within the round, on a bar. */
const EARLY = 0.8;

export interface CoreLife extends Life {
  /** arc id -> half-beat steps that were ridden */
  rides: Map<number, number[]>;
  /** ticks at which it leapt, and was dazed */
  leaps?: number[]; hurts?: number[];
  /** star -> how long the chain was when it was lit */
  chains?: Map<number, number>;
}

/** Beats before its moment at which a seed appears: later things wait, so the eye is never flooded. */
const LEAD = { spark: 4, arc: 3.5, knot: 2.25, star: 2, shade: 0 } as const;
/** What a life already does by itself shows only just before its light arrives. */
const OWN_LEAD = 1.25;
/** Calm: never more than this for the eye at once. */
export const LIMIT = { rings: 3 } as const;

interface State {
  view: SeedView;
  seed: Seed;
  open: number; close: number;      // ticks
  owner: CoreLife | null;
  ownTick: number;
  ownIndex: number;
  ridden: number; steps: number[];
  rungBeat: number;                 // by you, this round; -1 = not
  /** not here yet: a later layer, or a shade while there is no thread */
  idle: boolean;
  layer: number;
  perfect: boolean;                 // leapt into just before it closed
  eatenBy: State | null;
  missedAt: number;                 // tick
  doom: number;                     // tick at which a shade falls apart, once a thread has crossed it; -1
  chain: number;
  shownAt: number;                  // tick at which it came into view this round, or -1
  misses: number;                   // rounds in a row
  kind: number;                     // silent kindness 0..3
}

export interface SimOptions {
  chamber: number;
  seeds: readonly Seed[];
  /** layer of a seed; all 0 by default */
  layerOf?: (id: number) => number;
  layers?: number;
  /** chamber I: its next layer opens within the round, at this beat at the latest */
  openAt?: number;
  /** time waits for the first leap, and the first three find their star wherever the hand points */
  first?: boolean;
  threads?: boolean;
  /** lives which are there from the start (V: the lives of IV; perform; finale) */
  lives?: CoreLife[];
  /** the scripted other (IV) */
  rose?: CoreLife;
  /** hue given to new lives; default by order */
  hue?: (index: number) => number;
  /** lives[0..hub) are each joined to later lives and to you, as the rose was to them (V) */
  hub?: number;
  record?: boolean;
  /** a lesson: taken rings stay in view, and kindness comes after the first miss */
  lesson?: boolean;
  pos?: Vec; vel?: Vec; tick?: number;
  /** extra echo rings (finale) */
  chorus?: { tick: number; seed: Seed; light: number }[];
}

export function samplePath(p: Float32Array, tick: number, out: Vec): Vec {
  const s = clamp(tick / SKIP, 0, SAMPLES - 1), i = Math.min(SAMPLES - 2, Math.floor(s)), t = s - i;
  const j = i * 2;
  out.x = p[j] + (p[j + 2] - p[j]) * t;
  out.y = p[j + 1] + (p[j + 3] - p[j + 1]) * t;
  return out;
}

/** The same life seen with time running the other way. Arcs still finish at the end of their travel. */
export function reverseLife(l: CoreLife, seeds: readonly Seed[], hue = l.hue): CoreLife {
  const path = new Float32Array(l.path.length);
  for (let i = 0; i < SAMPLES; i++) {
    path[i * 2] = l.path[(SAMPLES - 1 - i) * 2];
    path[i * 2 + 1] = l.path[(SAMPLES - 1 - i) * 2 + 1];
  }
  const byId = new Map(seeds.map((s) => [s.id, s]));
  const rung = new Map<number, number>();
  // seeds are those of l's own world; an arc rung at its end there is rung at its other end here
  for (const [id, b] of l.rung) {
    const s = byId.get(id);
    rung.set(id, s?.kind === 'arc' ? BEATS - s.beat : BEATS - b);
  }
  const rides = new Map<number, number[]>();
  for (const [id, st] of l.rides) {
    const n = Math.round((byId.get(id)?.span ?? 0) * 2);
    rides.set(id, st.map((k) => n - k).sort((a, b) => a - b));
  }
  const back = (x?: number[]) => x?.map((t) => TICKS - t).reverse();
  return { path, hue, rung, rides, chamber: l.chamber, leaps: back(l.leaps), hurts: back(l.hurts), chains: l.chains };
}

function steer(pos: Vec, vel: Vec, wish: Vec, tx: number, ty: number, dt: number, cx = 0, cy = 0, grip = FEEL.grip) {
  const dx = clamp(tx, -FIELD.x + 0.35, FIELD.x - 0.35) - pos.x;
  const dy = clamp(ty, -FIELD.y + 0.35, FIELD.y - 0.35) - pos.y;
  const d = Math.hypot(dx, dy);
  const far = (d * FEEL.pull) / FEEL.speed;
  const want = FEEL.pull / Math.cbrt(1 + far * far * far); // proportional when near, top speed when far
  // the wished velocity is itself eased, so acceleration has no steps and the path no corners in its curvature
  const e = 1 - Math.exp(-dt / FEEL.ease), k = 1 - Math.exp(-grip * dt);
  wish.x += (dx * want + cx - wish.x) * e;
  wish.y += (dy * want + cy - wish.y) * e;
  vel.x += (wish.x - vel.x) * k;
  vel.y += (wish.y - vel.y) * k;
  pos.x += vel.x * dt;
  pos.y += vel.y * dt;
  if (Math.abs(pos.x) > FIELD.x) { pos.x = clamp(pos.x, -FIELD.x, FIELD.x); vel.x = 0; }
  if (Math.abs(pos.y) > FIELD.y) { pos.y = clamp(pos.y, -FIELD.y, FIELD.y); vel.y = 0; }
}

/** Distance from p to the inside of segment ab (Infinity near the ends, so touching does nothing). */
function threadDistance(a: Vec, b: Vec, p: Vec): number {
  const ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
  if (l2 < 1) return Infinity;
  const t = ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2, l = Math.sqrt(l2);
  if (t * l < 0.35 || (1 - t) * l < 0.35) return Infinity;
  return Math.hypot(p.x - a.x - ex * t, p.y - a.y - ey * t);
}

const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export const MOTES: readonly Vec[] = Array.from({ length: 96 }, (_, i) => ({
  x: (halton(i + 1, 2) * 2 - 1) * 8.2, y: (halton(i + 1, 3) * 2 - 1) * 4.4,
})).filter((m) => Math.hypot(m.x, m.y) > PUPIL + 0.5);

interface Link { thread: Thread; key: string; live: boolean }

export class Sim {
  readonly chamber: number;
  private given = new Set<number>(); // lit by others from the start
  readonly lights: LightView[] = [];
  readonly threads: Thread[] = [];
  readonly seeds: SeedView[] = [];
  readonly lives: CoreLife[] = [];
  readonly target: Vec = { x: 0, y: 0 };
  pos: Vec; vel: Vec;
  tick: number;
  round = 0;
  /** time stands still (you can still move) */
  hold = false;
  complete = false;
  done = 0; total = 0;
  onEvent: (e: GameEvent) => void = () => {};

  private opt: SimOptions;
  private states: State[] = [];
  private links: Link[] = [];
  private energy = new Map<string, number>();
  private rec = new Float32Array(SAMPLES * 2);
  private recording: boolean;
  private acc = 0;
  private you: LightView;
  private age = 0;
  private moteWait = 0;
  private moteRest = new Float32Array(MOTES.length);
  private moteSide = new Map<string, Float32Array>();
  private p: Vec = { x: 0, y: 0 };
  private carry: Vec = { x: 0, y: 0 };
  private back: { from: number; t: number; seconds: number; kept: boolean } | null = null;
  private wish: Vec = { x: 0, y: 0 };
  // the leap
  aim: View['aim'] = null;
  charge = 1; chain = 0; best = 0; flow = 0; layer = 0;
  roundsHere = 0;                  // rounds spent on this layer
  private aimSpot: NonNullable<View['aim']> = { pos: { x: 0, y: 0 }, seed: null, light: null };
  private jump: { from: Vec; to: Vec; t: number; n: number; s: State | null; light: number; hit: boolean } | null = null;
  private pressed = 0;             // s left of a remembered press
  private holding = false;
  private lastLeap = -99; private lastHit = -999;
  private still = 0; private loose = 0;
  private dazed = 0; private safe = 0;
  private armed = 0;
  private rest: number[] = [];     // per echo: ticks until it can be leapt to again
  private dir: Vec = { x: 1, y: 0 };
  private nextFall = 0;            // tick
  private hits = 0;
  private clock = 0;               // ticks, also while the round stands still
  private leaps: number[] = []; private hurts: number[] = [];

  constructor(opt: SimOptions) {
    this.opt = opt;
    this.chamber = opt.chamber;
    this.pos = { ...(opt.pos ?? { x: 0, y: 0 }) };
    this.vel = { ...(opt.vel ?? { x: 0, y: 0 }) };
    this.tick = opt.tick ?? 0;
    this.recording = opt.record ?? true;
    this.target.x = this.pos.x; this.target.y = this.pos.y;
    this.wish = { ...this.vel };
    this.you = { pos: { ...this.pos }, vel: { ...this.vel }, hue: -2, alpha: 1, focus: 1, leap: 0, daze: 0 };
    this.states = opt.seeds.map((seed) => ({
      seed, open: 0, close: 0, owner: null, ownTick: 0, ownIndex: -1, ridden: 0, steps: [], rungBeat: -1, idle: false, layer: opt.layerOf?.(seed.id) ?? 0, perfect: false, eatenBy: null, missedAt: 0, doom: -1, chain: 0, shownAt: -1, misses: 0, kind: 0,
      view: { seed, pos: { ...seed.path[0] }, approach: -1, open: false, rungBy: null, rungAge: -1, owner: null, ride: 0, missedAge: -1 },
    }));
    for (const s of this.states) { this.seeds.push(s.view); this.window(s); }
    if (opt.lives) this.lives.push(...opt.lives);
    this.assignOwners();
    this.wake();
    for (const s of this.states) if (s.owner) this.given.add(s.seed.id);
    if (!this.recording) this.layer = 99;
    this.count();
    this.complete = this.total === 0;
    this.rec[0] = this.pos.x; this.rec[1] = this.pos.y;
    this.seek();
    this.buildLights();
    this.sync(0);
  }

  get beat() { return this.tick / TPB; }
  /** is the present flight still being written down */
  get writing() { return this.recording; }

  setTarget(x: number, y: number) { this.target.x = x; this.target.y = y; }

  advance(dt: number) {
    this.acc += dt * HZ;
    while (this.acc >= 1) { this.acc -= 1; this.step(); }
    this.sync(this.acc);
  }

  step() {
    const dt = 1 / HZ;
    this.age += dt;
    if (this.back) { this.unwind(dt); return; }
    this.carried();
    this.move(dt);
    for (const [k, e] of this.energy) this.energy.set(k, e < 0.002 ? 0 : e * Math.exp(-dt / 0.55));
    if (this.hold) { this.gather(); this.rec[0] = this.pos.x; this.rec[1] = this.pos.y; return; }
    this.tick++;
    if (this.recording && this.tick % SKIP === 0) {
      this.rec[this.tick] = this.pos.x;      // tick/2*2 = tick
      this.rec[this.tick + 1] = this.pos.y;
    }
    this.placeLights(this.tick);
    this.play();
    if (this.opt.threads && this.tick % 2 === 0) this.sweepMotes();
    if (this.tick >= TICKS) this.turn();
  }

  /** A moving ring takes along a light that wants to stay with it: no lag to fight. */
  private carried() {
    let cx = 0, cy = 0;
    const t = this.tick;
    if (this.recording && !this.hold) for (const s of this.states) {
      if (s.seed.kind !== 'arc' || s.idle || s.owner || t < s.open || t >= s.close) continue;
      const n = s.close - s.open, p = catmull(s.seed.path, (t - s.open) / n, this.p);
      const near = (d: number, r: number) => 1 - smooth((d - r) / r);
      const w = near(Math.hypot(this.pos.x - p.x, this.pos.y - p.y), 1.1) * near(Math.hypot(this.target.x - p.x, this.target.y - p.y), 1.6) * FEEL.carry * smooth((t - s.open) / 30) * smooth((s.close - t) / 30);
      if (w <= 0) continue;
      const x = p.x, y = p.y, q = catmull(s.seed.path, (t + 1 - s.open) / n, this.p);
      cx += (q.x - x) * HZ * w; cy += (q.y - y) * HZ * w;
    }
    // eased, so that joining and leaving are never felt as a tug
    this.carry.x += (cx - this.carry.x) * 0.12;
    this.carry.y += (cy - this.carry.y) * 0.12;
  }

  /** Fly the rest of the round at once (when a performance is skipped or time turns early). */
  finishLife(tx: number, ty: number) {
    if (!this.recording) return;
    const pos = { ...this.pos }, vel = { ...this.vel }, wish = { ...this.wish };
    for (let t = this.tick + 1; t <= TICKS; t++) {
      steer(pos, vel, wish, tx, ty, 1 / HZ);
      if (t % SKIP === 0) { this.rec[t] = pos.x; this.rec[t + 1] = pos.y; }
    }
    this.closeLife();
    this.recording = false;
  }

  /** Let time run back to the start of the round. What you did stays done; a round in which nothing was done leaves no life. */
  rewind(seconds: number) {
    if (this.back || !this.recording) return;
    const from = this.tick - (this.tick % SKIP);
    const kept = this.states.some((s) => s.rungBeat >= 0);
    this.jump = null; this.dazed = 0; this.aim = null;
    this.back = { from, t: 0, seconds, kept };
    if (kept) for (const s of this.states) if (s.rungBeat >= 0) s.view.owner = this.opt.hue ? this.opt.hue(this.lives.length) : this.lives.length % 5;
    this.onEvent({ type: 'rewind', seconds });
  }
  /** 0..1 while time runs back */
  get rewinding() { return this.back ? clamp(this.back.t / this.back.seconds, 0, 1) : 0; }

  private unwind(dt: number) {
    const b = this.back!;
    b.t += dt;
    const x = this.pos.x, y = this.pos.y;
    this.tick = b.from * (1 - smooth(b.t / b.seconds));
    samplePath(this.rec, this.tick, this.pos);
    this.vel.x = (this.pos.x - x) / dt; this.vel.y = (this.pos.y - y) / dt;
    if (b.t < b.seconds) return;
    // the life that was cut short stays where it was, then goes home to where it began: the line has no gap
    const home = { x: this.rec[0], y: this.rec[1] };
    this.back = null;
    if (b.kept) {
      const pos: Vec = { x: 0, y: 0 }, vel: Vec = { x: 0, y: 0 }, wish: Vec = { x: 0, y: 0 };
      samplePath(this.rec, b.from, pos);
      const rest = { ...pos };
      if (b.from >= 4) { // carry the speed it had
        vel.x = wish.x = (this.rec[b.from] - this.rec[b.from - 2]) * SAMPLE_HZ; vel.y = wish.y = (this.rec[b.from + 1] - this.rec[b.from - 1]) * SAMPLE_HZ;
      }
      for (let t = b.from + 1; t <= TICKS; t++) {
        const g = smooth((t - 12.5 * TPB) / (2.6 * TPB));
        steer(pos, vel, wish, rest.x + (home.x - rest.x) * g, rest.y + (home.y - rest.y) * g, 1 / HZ);
        if (t % SKIP === 0) { this.rec[t] = pos.x; this.rec[t + 1] = pos.y; }
      }
    }
    Object.assign(this.pos, home);
    this.vel.x = this.vel.y = this.wish.x = this.wish.y = this.carry.x = this.carry.y = 0;
    this.turn(b.kept);
  }

  /** Every seed's rings still to come in this round, for the views. */
  private seek() {
    for (const s of this.states) if (s.owner && s.ownTick <= this.tick && this.tick > 0) { s.view.rungBy = s.owner.hue; s.view.rungAge = 99; }
  }

  private wake() {
    const strings = !!this.opt.threads && (this.lives.length > 0 || !!this.opt.rose);
    for (const s of this.states) s.idle = s.layer > this.layer || (s.seed.kind === 'shade' && !strings);
  }

  private window(s: State) {
    const extra = Math.round(s.kind * 0.5 * TPB);
    s.open = Math.round(s.seed.beat * TPB);
    s.close = s.open + Math.round(s.seed.span * TPB);
    // (in a lesson only once the twin is taken: two far rings must stay impossible alone)
    if (s.seed.kind === 'spark' && (!this.opt.lesson || this.lives.length)) s.close = Math.min(TICKS, s.close + extra);
    // whatever comes late stays to the end: a round never runs dry
    if (s.seed.kind === 'star' && s.seed.beat >= 7) s.close = TICKS;
    if (isDeep(s.seed)) s.close = Math.min(TICKS, s.open + DEEP_SPAN * TPB);
    s.close = Math.min(TICKS, s.close);
  }

  private assignOwners() {
    const all = this.cast();
    for (const s of this.states) {
      if (s.owner) { s.ownIndex = all.indexOf(s.owner); continue; }
      for (let i = 0; i < all.length; i++) {
        const b = all[i].rung.get(s.seed.id);
        if (b === undefined) continue;
        s.owner = all[i]; s.ownIndex = i; s.ownTick = Math.max(1, Math.round(b * TPB)); s.view.owner = all[i].hue;
        break;
      }
    }
  }

  /** all recorded lights, in the order of `lights` */
  private cast(): CoreLife[] { return this.opt.rose ? [...this.lives, this.opt.rose] : this.lives; }

  private buildLights() {
    const cast = this.cast();
    this.lights.length = 0;
    for (const l of cast) this.lights.push({ pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, hue: l.hue, alpha: 1, focus: 0, leap: 0, daze: 0 });
    this.lights.push(this.you);
    this.placeLights(this.tick);
    this.links = []; this.threads.length = 0; this.moteSide.clear();
    if (this.opt.threads) {
      const me = cast.length, n = this.lives.length, hub = this.opt.hub ?? 0;
      const join = (a: number, b: number, ka: string, kb: string) => {
        const key = `${ka}:${kb}`;
        const thread: Thread = { a, b, energy: this.energy.get(key) ?? 0 };
        this.threads.push(thread);
        this.links.push({ thread, key, live: b === me });
      };
      const name = (i: number) => (i === n ? (this.recording ? `${n}` : 'you') : `${i}`);
      const idx = (i: number) => (i === n ? me : i);
      if (hub > 0) {
        for (let i = 1; i < hub; i++) join(i - 1, i, name(i - 1), name(i));
        for (let j = hub; j < (this.recording ? n + 1 : n); j++) for (let i = Math.max(0, hub - 3); i < hub; i++) join(i, idx(j), name(i), name(j));
      } else {
        for (let i = 1; i <= n; i++) join(i - 1, idx(i), name(i - 1), name(i));
        if (this.opt.rose) for (let i = Math.max(0, n - 3); i <= n; i++) join(i === n ? n : i, i === n ? me : n, i === n ? 'rose' : name(i), i === n ? name(i) : 'rose');
      }
    }
  }

  private placeLights(tick: number) {
    const cast = this.cast();
    for (let i = 0; i < cast.length; i++) {
      const L = this.lights[i], p = cast[i].path;
      samplePath(p, tick, L.pos);
      const k = clamp(Math.floor(tick / SKIP), 0, SAMPLES - 2) * 2;
      L.vel.x = (p[k + 2] - p[k]) * SAMPLE_HZ; L.vel.y = (p[k + 3] - p[k + 1]) * SAMPLE_HZ;
      L.leap = 0; L.daze = 0;
      for (const at of cast[i].leaps ?? []) if (tick >= at && tick < at + 30) L.leap = Math.max(L.leap, 1 - (tick - at) / 30);
      for (const at of cast[i].hurts ?? []) if (tick >= at && tick < at + LEAP.daze * HZ) L.daze = 1 - (tick - at) / (LEAP.daze * HZ);
      // where one life ends the next begins, so only the first is born and only the other comes and goes
      const inn = smooth(tick / 70), out = smooth((TICKS - tick) / 50);
      L.alpha = cast[i] === this.opt.rose ? inn * out : i === 0 || i === this.opt.hub ? inn : 1;
    }
    this.you.pos.x = this.pos.x; this.you.pos.y = this.pos.y;
    this.you.vel.x = this.vel.x; this.you.vel.y = this.vel.y;
    this.you.leap = clamp(1 - (this.clock - this.lastLeap) / 30, 0, 1); this.you.daze = this.dazed / (LEAP.daze * HZ);
  }

  private ring(s: State, hue: number, beat: number, echo: boolean, by: number) {
    s.view.rungBy = hue; s.view.rungAge = 0; s.view.open = false;
    this.onEvent({ type: 'ring', seed: s.seed, pos: { ...s.view.pos }, hue, beat, echo, by });
  }

  /** stars and rings lit by leaping, and all */
  readonly tally = { leapt: 0, all: 0 };

  private mine(s: State, beat: number, perfect = false, brushed = false) {
    s.rungBeat = beat; s.misses = 0;
    this.count();
    this.tally.all++; if (!brushed) this.tally.leapt++;
    this.touched(perfect ? 3 : brushed ? 0 : 1);
    if (s.seed.kind === 'star') {
      s.chain = Math.max(1, this.chain); s.view.rungBy = -2; s.view.rungAge = 0; s.view.open = false;
      this.onEvent({ type: 'star', seed: s.seed, pos: { ...s.view.pos }, hue: -2, beat, echo: false, chain: s.chain });
    } else if (s.seed.kind === 'shade') {
      s.view.rungBy = -2; s.view.rungAge = 0; s.view.open = false;
      this.onEvent({ type: 'cut', seed: s.seed, pos: { ...s.view.pos }, echo: false });
      // what it had swallowed is free again
      for (const q of this.states) if (q.eatenBy === s) { q.eatenBy = null; q.view.missedAge = -1; q.close = Math.min(TICKS, this.tick + 4 * TPB); }
    } else this.ring(s, -2, beat, false, this.lights.length - 1);
  }

  private count() {
    let done = 0, total = 0;
    for (const s of this.states) {
      if (s.layer > this.layer || this.given.has(s.seed.id)) continue;
      total++;
      if (s.owner || s.rungBeat >= 0) done++;
    }
    this.done = done; this.total = total;
  }
  /** lit part of the newest layer */
  share(): number {
    let n = 0, lit = 0;
    for (const s of this.states) if (s.layer === this.layer && !this.given.has(s.seed.id)) { n++; if (s.owner || s.rungBeat >= 0) lit++; }
    return n ? lit / n : 1;
  }
  /** stars lit, of all */
  stars(): [number, number] {
    const st = this.states.filter((s) => s.seed.kind === 'star' && !this.given.has(s.seed.id));
    return [st.filter((s) => s.owner || s.rungBeat >= 0).length, st.length];
  }

  // ---- the leap

  /** The button goes down (and stays down). */
  press() { this.pressed = LEAP.buffer; this.holding = true; }
  release() { this.holding = false; }

  /** Anything hit: the leap is ready again, the chain grows. */
  private touched(by: number) {
    this.charge = 1; this.hits++;
    this.chain += by; this.best = Math.max(this.best, this.chain);
    this.lastHit = this.clock;
    this.flow += (1 - this.flow) * (by > 1 ? 0.35 : by ? 0.13 : 0.04);
  }

  private takable(s: State): boolean {
    return !s.idle && !s.owner && s.rungBeat < 0 && s.view.missedAge < 0 && s.shownAt >= 0;
  }

  /** What a leap would reach: near the line to the pointer, or right under it. Generous. */
  private seek4aim() {
    const p = this.pos, dx = this.target.x - p.x, dy = this.target.y - p.y, far = Math.hypot(dx, dy);
    if (far > 0.5) { this.dir.x = dx / far; this.dir.y = dy / far; }
    const sure = !!this.opt.first && this.hits < 3;
    const sling = this.armed > 0, reach = sure ? 9 : sling ? LEAP.sling : LEAP.reach;
    let best = Infinity, seed: State | null = null, light = -1;
    const old = this.aim;
    const rate = (c: Vec, bias: number) => {
      const x = c.x - p.x, y = c.y - p.y, d = Math.hypot(x, y);
      if (d < 0.55 || d > reach) return Infinity;
      const near = Math.hypot(c.x - this.target.x, c.y - this.target.y), dot = (x * this.dir.x + y * this.dir.y) / d;
      if (sure) return d;
      if (dot < 0.25 && near > 1.3) return Infinity;
      const a = Math.acos(clamp(dot, -1, 1));
      return (d / LEAP.reach) * 0.6 + a * a * 1.1 - 1.3 * Math.exp(-((near / 1.1) ** 2)) + bias;
    };
    if (this.recording && this.dazed <= 0) for (const s of this.states) {
      const k = s.seed.kind;
      if (k !== 'star' && k !== 'spark' || !this.takable(s)) continue;
      // a new star must have caught fire before it can be aimed at
      if (k === 'star' && !this.hold && !sure && this.roundsHere === 0 && this.tick - s.shownAt < 36) continue;
      const deep = isDeep(s.seed);
      if (deep && !sling) continue;
      if (k === 'spark' && this.tick < s.open - 1.5 * TPB) continue;
      const c = rate(s.view.pos, (deep ? -0.5 : 0) + (k === 'spark' ? -0.12 : 0) + (old?.seed === s.seed.id ? -0.08 : 0));
      if (c < best) { best = c; seed = s; light = -1; }
    }
    if (this.dazed <= 0) for (let i = 0; i < this.lights.length - 1; i++) {
      if (this.rest[i] > 0 || this.lights[i].alpha < 0.6) continue;
      const c = rate(this.lights[i].pos, 0.22 + (old?.light === i ? -0.08 : 0));
      if (c < best) { best = c; seed = null; light = i; }
    }
    if (best === Infinity) { this.aim = null; return { seed: null, light: -1 }; }
    const at = seed ? seed.view.pos : this.lights[light].pos;
    this.aim = this.aimSpot;
    this.aim.pos.x = at.x; this.aim.pos.y = at.y; this.aim.seed = seed ? seed.seed.id : null; this.aim.light = seed ? null : light;
    return { seed, light };
  }

  private launch(s: State | null, light: number) {
    if (this.opt.first) this.hold = false;   // the first leap starts the clock
    const hit = !!s || light >= 0, from = { ...this.pos };
    const far = Math.hypot(this.target.x - from.x, this.target.y - from.y);
    const n = hit ? 0 : clamp(far, 1, LEAP.empty);
    const to = s ? { ...s.view.pos } : light >= 0 ? { ...this.lights[light].pos }
      : { x: clamp(from.x + this.dir.x * n, -FIELD.x + 0.35, FIELD.x - 0.35), y: clamp(from.y + this.dir.y * n, -FIELD.y + 0.35, FIELD.y - 0.35) };
    const d = Math.hypot(to.x - from.x, to.y - from.y);
    this.jump = { from, to, t: 0, n: Math.round((LEAP.time + (d / LEAP.sling) * 0.045) * HZ), s, light, hit };
    this.pressed = 0; this.lastLeap = this.clock; this.still = 0;
    if (this.recording && !this.hold) this.leaps.push(this.tick);
    if (!hit) this.charge = 0;
    this.onEvent({ type: 'leap', from, to: { ...to }, hit, offSelf: this.armed > 0 });
  }

  private land(j: NonNullable<Sim['jump']>) {
    const x = this.pos.x - j.from.x, y = this.pos.y - j.from.y, d = Math.hypot(x, y) || 1;
    this.dir.x = x / d; this.dir.y = y / d;
    const beat = this.tick / TPB;
    let speed: number = LEAP.exit;
    if (j.s) {
      const deep = isDeep(j.s.seed);
      if (j.s.seed.kind === 'spark') {
        speed = 1.5;
        if (this.takable(j.s)) {
          const off = (this.tick - j.s.open) / TPB;
          if (off >= 0) this.mine(j.s, beat, off < 0.4);
          else { j.s.perfect = off > -0.4; this.lastHit = this.clock; this.charge = 1; }
        }
      } else if (this.takable(j.s)) this.mine(j.s, beat);
      else this.charge = 1; // it went out on the way: no blame
      this.armed = deep ? LEAP.armed * TPB : 0;
    } else if (j.light >= 0) {
      this.armed = LEAP.armed * TPB; this.rest[j.light] = 1.2 * TPB;
      this.touched(1);
      for (const l of this.links) if (l.thread.a === j.light || l.thread.b === j.light) this.pluck(l);
    } else speed = 5;
    if (j.hit) this.still = LEAP.stop;
    this.vel.x = this.wish.x = this.dir.x * speed; this.vel.y = this.wish.y = this.dir.y * speed;
    this.loose = 1;
  }

  private move(dt: number) {
    if (this.opt.first && this.hold) { // until the first leap the light stays about the hole it came in by
      const d = Math.hypot(this.target.x, this.target.y);
      if (d > 1.5) { this.target.x *= 1.5 / d; this.target.y *= 1.5 / d; }
    }
    this.clock++;
    const grid = this.tick % 75;
    if (this.pressed > 0) this.pressed -= dt;
    if (this.charge < 1) this.charge = Math.min(1, this.charge + dt / LEAP.recharge);
    if (this.dazed > 0) this.dazed--;
    if (this.safe > 0) this.safe--;
    if (this.armed > 0) this.armed--;
    for (let i = 0; i < this.lights.length; i++) this.rest[i] = Math.max(0, (this.rest[i] ?? 0) - 1);
    const since = (this.clock - this.lastHit) / TPB;
    if (since > LEAP.keep && this.chain) this.chain = 0;
    this.flow *= Math.exp(-dt / (this.chain ? 9 : 1.1));

    const j = this.jump;
    if (j) {
      // the target may be moving
      const at = j.s ? j.s.view.pos : j.light >= 0 ? this.lights[j.light]?.pos : null;
      if (at) { j.to.x = at.x; j.to.y = at.y; }
      const u = Math.min(1, ++j.t / j.n), e = u * (1.45 - 0.45 * u), x = this.pos.x, y = this.pos.y;
      this.pos.x = j.from.x + (j.to.x - j.from.x) * e; this.pos.y = j.from.y + (j.to.y - j.from.y) * e;
      this.vel.x = (this.pos.x - x) / dt; this.vel.y = (this.pos.y - y) / dt;
      if (u >= 1) { this.jump = null; this.land(j); }
      return;
    }
    const found = this.seek4aim();
    if (this.still > 0) { this.still--; return; }
    const ready = this.charge >= 1 && this.dazed <= 0;
    const byItself = this.holding && (grid === 0 || grid === 37) && this.clock - this.lastLeap > 0.2 * HZ && (found.seed || found.light >= 0);
    if (ready && (this.pressed > 0 || byItself)) { this.launch(found.seed, found.light); return; }
    this.loose = Math.max(0, this.loose - dt / LEAP.glide);
    const grip = this.dazed > 0 ? 3 : FEEL.grip + (4 - FEEL.grip) * smooth(this.loose);
    steer(this.pos, this.vel, this.wish, this.target.x, this.target.y, dt, this.carry.x, this.carry.y, grip);
  }

  /** Stars one flies through, slow or in a leap. */
  private gather() {
    if (!this.recording || this.dazed > 0) return;
    for (const s of this.states) {
      if (s.seed.kind !== 'star' || isDeep(s.seed) || !this.takable(s) || this.jump?.s === s) continue;
      if (Math.hypot(this.pos.x - s.view.pos.x, this.pos.y - s.view.pos.y) < (this.jump ? FEEL.star : FEEL.brush)) this.mine(s, this.tick / TPB, false, !this.jump && this.clock - this.lastLeap > 30);
    }
  }

  private hurt(from: Vec) {
    const x = this.pos.x - from.x, y = this.pos.y - from.y, d = Math.hypot(x, y) || 1;
    this.dazed = LEAP.daze * HZ; this.safe = 1.3 * HZ; this.chain = 0; this.armed = 0; this.pressed = 0;
    this.vel.x = this.wish.x = (x / d) * 5; this.vel.y = this.wish.y = (y / d) * 5;
    this.hurts.push(this.tick);
    this.onEvent({ type: 'hurt', pos: { ...this.pos } });
  }

  private pluck(l: Link) { this.energy.set(l.key, 1); l.thread.energy = 1; }

  private play() {
    const t = this.tick, me = this.pos;
    this.gather();
    for (const s of this.states) {
      const { seed, view } = s;
      if (s.idle && !s.owner) continue;
      if (seed.kind === 'arc' || (seed.kind === 'shade' && view.rungBy === null)) catmull(seed.path, (t - s.open) / (s.close - s.open), view.pos);
      const d = Math.hypot(me.x - view.pos.x, me.y - view.pos.y);

      if (s.owner) {
        if (seed.kind === 'arc' && t > s.open && t <= s.close) {
          for (const step of s.owner.rides.get(seed.id) ?? []) if (t - s.open === HALF(step)) {
            view.ride = step / (seed.span * 2);
            this.onEvent({ type: 'ride', seed, pos: { ...view.pos }, hue: s.owner.hue, step, echo: true });
          }
        }
        if (t === s.ownTick) {
          const beat = s.owner.rung.get(seed.id)!;
          if (seed.kind === 'star' || seed.kind === 'shade') {
            view.rungBy = s.owner.hue; view.rungAge = 0; view.open = false;
            if (seed.kind === 'star') this.onEvent({ type: 'star', seed, pos: { ...view.pos }, hue: s.owner.hue, beat, echo: true, chain: s.owner.chains?.get(seed.id) ?? 1 });
            else {
              this.onEvent({ type: 'cut', seed, pos: { ...view.pos }, echo: true });
              for (const l of this.links) if (threadDistance(this.lights[l.thread.a].pos, this.lights[l.thread.b].pos, view.pos) < 1) this.pluck(l);
            }
          } else this.ring(s, s.owner.hue, beat, true, s.ownIndex);
        }
        continue;
      }
      if (s.rungBeat >= 0 || !this.recording) continue;

      if (seed.kind === 'spark') {
        if (t >= s.open && t <= s.close) {
          const r = (t === s.open || t === s.close ? FEEL.magnet : FEEL.touch) + s.kind * 0.25;
          if (d < r && !(this.jump?.s === s)) this.mine(s, t / TPB, s.perfect && t === s.open);
          else if (t === s.close) this.miss(s);
        }
      } else if (seed.kind === 'arc') {
        if (t > s.open && t <= s.close) {
          const on = d < FEEL.ride + s.kind * 0.35;
          if (on) s.ridden++;
          view.ride = s.ridden / (s.close - s.open);
          const step = Math.round((t - s.open) / (TPB / 2));
          if (on && t - s.open === HALF(step)) {
            s.steps.push(step);
            this.onEvent({ type: 'ride', seed, pos: { ...view.pos }, hue: -2, step, echo: false });
          }
          if (t === s.close) {
            if (view.ride >= FEEL.rideShare - s.kind * 0.12) this.mine(s, t / TPB);
            else this.miss(s);
          }
        }
      } else if (seed.kind === 'star') {
        if (t === s.close && view.missedAge < 0 && this.jump?.s !== s) this.fade(s); // it fades quietly; another life will find it
      } else if (t >= s.open && t <= s.close) {
        if (s.doom < 0) for (const l of this.links) {
          if (l.live && threadDistance(this.lights[l.thread.a].pos, this.lights[l.thread.b].pos, view.pos) < FEEL.cut + s.kind * 0.2) {
            // a flock falls one after another along the thread, never all in one instant
            s.doom = Math.min(s.close, Math.max(t, this.nextFall)); this.nextFall = s.doom + 8; this.pluck(l);
            break;
          }
        }
        if (s.doom >= 0) { if (t >= s.doom) this.mine(s, t / TPB); continue; }
        if (d < FEEL.shade && this.safe <= 0 && !this.jump) this.hurt(view.pos);
        if (!this.opt.lesson) for (const q of this.states) {
          if (q.seed.kind !== 'star' || isDeep(q.seed) || !this.takable(q) || Math.hypot(q.view.pos.x - view.pos.x, q.view.pos.y - view.pos.y) > 0.5) continue;
          q.eatenBy = s; this.miss(q);
        }
        if (t === s.close) this.fade(s);
      }
    }
    if (this.opt.chorus) for (const c of this.opt.chorus) {
      if (c.tick !== t) continue;
      const L = this.lights[c.light];
      if (c.seed.kind === 'star') this.onEvent({ type: 'star', seed: c.seed, pos: { ...L.pos }, hue: L.hue, beat: t / TPB, echo: true, chain: 1 });
      else this.onEvent({ type: 'ring', seed: c.seed, pos: { ...L.pos }, hue: L.hue, beat: t / TPB, echo: true, by: c.light });
    }
    const last = (this.opt.layers ?? 1) - 1;
    if (this.opt.openAt && this.recording && this.layer < last && (this.share() >= 0.9 || t >= this.opt.openAt * TPB)) {
      this.layer++; this.count(); this.wake();
      this.onEvent({ type: 'layer', layer: this.layer });
    } else if (!this.opt.openAt && !this.opt.lesson && this.recording && !this.complete && this.chamber < 5 && t % (4 * TPB) === 0 && t > 0 && t <= 12 * TPB && this.share() >= EARLY) {
      // nearly all of it is lit: never leave an empty sky until the round is over, open on the next bar
      if (this.layer < last) {
        this.layer++; this.roundsHere = 0; this.count(); this.wake();
        this.onEvent({ type: 'layer', layer: this.layer });
      } else this.finish();
    }
    if (!this.complete && this.layer >= last && this.done >= this.total) this.finish();
  }

  private finish() {
    this.complete = true;
    this.onEvent({ type: 'complete', chamber: this.chamber });
  }

  private fade(s: State) { s.view.missedAge = 0; s.missedAt = this.tick; }
  private miss(s: State) {
    this.fade(s);
    this.onEvent({ type: 'miss', seed: s.seed, pos: { ...s.view.pos } });
  }

  private closeLife() {
    const i = this.lives.length;
    const life: CoreLife = {
      path: this.rec.slice(), hue: this.opt.hue ? this.opt.hue(i) : i % 5,
      rung: new Map(), rides: new Map(), chamber: this.chamber,
      leaps: this.leaps, hurts: this.hurts, chains: new Map(),
    };
    this.leaps = []; this.hurts = [];
    for (const s of this.states) if (s.rungBeat >= 0) {
      life.rung.set(s.seed.id, s.rungBeat);
      if (s.seed.kind === 'star') life.chains!.set(s.seed.id, s.chain);
      if (s.steps.length) life.rides.set(s.seed.id, s.steps.slice());
    }
    this.lives.push(life);
  }

  /** Time comes round. */
  private turn(keep = true) {
    const wrote = this.recording;
    if (wrote && keep) this.closeLife();
    if (this.complete) this.recording = false;
    this.tick = 0; this.nextFall = 0;
    this.round++;
    this.rec[0] = this.pos.x; this.rec[1] = this.pos.y;
    for (const s of this.states) {
      if (!s.owner && s.rungBeat < 0 && wrote && !s.idle) { s.misses++; s.kind = clamp(s.misses - (this.opt.lesson ? 0 : 2), 0, 3); }
      this.window(s);
      s.rungBeat = -1; s.ridden = 0; s.steps = []; s.shownAt = -1; s.perfect = false; s.eatenBy = null; s.doom = -1;
      const w = s.view;
      w.rungBy = null; w.rungAge = -1; w.ride = 0; w.missedAge = -1;
    }
    if (!keep) { this.leaps = []; this.hurts = []; }
    this.assignOwners();
    // enough of this layer is lit: the chamber opens further, or is done
    let opened = false, finished = false;
    if (wrote && !this.opt.lesson && !this.complete && this.chamber < 5) {
      const lit = this.opt.openAt ? this.done / this.total + 0.2 : this.share();
      const enough = lit > 0 && this.done > 0 && (lit >= ENOUGH[Math.min(this.roundsHere, ENOUGH.length - 1)] || this.round >= 2 * (this.layer + 1)); // two rounds a layer, no more
      this.roundsHere++;
      if (enough && this.layer < (this.opt.layers ?? 1) - 1) { this.layer++; this.roundsHere = 0; opened = true; }
      else if (enough) { finished = true; this.recording = false; }
    }
    this.count();
    this.wake();
    this.buildLights();
    this.onEvent({ type: 'round', round: this.round, lives: this.lives.length });
    if (opened) this.onEvent({ type: 'layer', layer: this.layer });
    if (finished) this.finish();
  }

  private sweepMotes() {
    const dt = 2 / HZ;
    this.moteWait -= dt;
    for (let i = 0; i < MOTES.length; i++) if (this.moteRest[i] > 0) this.moteRest[i] -= dt;
    for (const l of this.links) {
      if (!l.live) continue;
      const a = this.lights[l.thread.a].pos, b = this.lights[l.thread.b].pos;
      const ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey;
      let side = this.moteSide.get(l.key);
      if (!side) this.moteSide.set(l.key, side = new Float32Array(MOTES.length));
      for (let i = 0; i < MOTES.length; i++) {
        const m = MOTES[i], t = ((m.x - a.x) * ex + (m.y - a.y) * ey) / (l2 || 1);
        const c = t > 0.03 && t < 0.97 ? (ex * (m.y - a.y) - ey * (m.x - a.x) > 0 ? 1 : -1) : 0;
        if (c !== 0 && side[i] === -c && this.moteRest[i] <= 0 && this.moteWait <= 0) {
          this.moteRest[i] = 1.6; this.moteWait = 0.11;
          const e = Math.max(this.energy.get(l.key) ?? 0, 0.22);
          this.energy.set(l.key, e);
          this.onEvent({ type: 'mote', pos: { ...m }, index: i });
        }
        side[i] = c;
      }
    }
  }

  private pending(s: State) { return s.view.rungBy === null && s.view.missedAge < 0 && !s.idle; }

  /** What comes into view, and when. Rings: never a crowd. Stars and shades: a little before their moment. */
  private reveal(t: number) {
    let rings = 0;
    const next: State[] = [];
    for (const s of this.states) {
      if (s.owner || !this.pending(s)) continue;
      if (s.seed.kind === 'star') { if (s.shownAt < 0 && !this.back && t >= s.open - LEAD.star * TPB) s.shownAt = Math.max(0, t); continue; }
      if (s.seed.kind === 'shade') { if (s.shownAt < 0 && !this.back && t >= s.open) s.shownAt = t; continue; }
      if (s.shownAt >= 0) rings++; else next.push(s);
    }
    next.sort((a, b) => a.open - b.open);
    for (const s of next) {
      if (this.back || s.shownAt >= 0) continue;
      if (t < s.open - LEAD[s.seed.kind] * TPB) continue;
      // rings that close together appear together or not yet
      const twins = next.filter((q) => q.open === s.open && q.shownAt < 0);
      if (rings + twins.length > LIMIT.rings) break;
      for (const q of twins) { q.shownAt = t; rings++; }
    }
    for (const s of this.states) {
      const w = s.view, k = s.seed.kind;
      if (s.owner) {
        const at = k === 'arc' || k === 'shade' ? s.open : s.ownTick;
        w.approach = k === 'shade' ? (t >= at ? 1 : -1) : Math.min(1, 1 - (at - t) / ((this.opt.lesson ? 5 : k === 'star' ? 0.8 : OWN_LEAD) * TPB));
      } else if (s.shownAt < 0 || s.idle) w.approach = -1;
      else if (k === 'star' || k === 'shade') w.approach = clamp((t - s.shownAt) / (0.5 * TPB), 0.001, 1);
      else w.approach = t < s.shownAt ? -1 : s.open <= s.shownAt ? 1 : Math.min(1, (t - s.shownAt) / (s.open - s.shownAt));
    }
  }

  /** How much each echo matters just now: it rises about a beat before it acts, or while the thread it holds is needed. */
  private weigh(t: number) {
    const me = this.lights.length - 1;
    for (let i = 0; i < me; i++) this.lights[i].focus = 0;
    const rise = (i: number, from: number, to: number) => {
      if (i < 0 || i >= me) return;
      const f = Math.min(smooth((t - from + TPB) / TPB), 1 - smooth((t - to) / (TPB * 0.8)));
      if (f > this.lights[i].focus) this.lights[i].focus = f;
    };
    let need = false; // is there something for the threads to cut
    for (const s of this.states) {
      if (s.owner) {
        if (s.seed.kind === 'arc') rise(s.ownIndex, s.open, s.close);
        else rise(s.ownIndex, s.ownTick, s.ownTick);
      } else if (s.seed.kind === 'shade' && !s.idle && s.rungBeat < 0 && t >= s.open - TPB && t <= s.close) need = true;
      else if (isDeep(s.seed) && this.takable(s)) for (let i = 0; i < me; i++) this.lights[i].focus = Math.max(this.lights[i].focus, 0.6);
    }
    if (need) for (const l of this.links) if (l.live) this.lights[l.thread.a].focus = Math.max(this.lights[l.thread.a].focus, 0.7);
    if (this.aim?.light != null && this.lights[this.aim.light]) this.lights[this.aim.light].focus = 1;
    if (this.opt.chorus) for (const c of this.opt.chorus) rise(c.light, c.tick, c.tick);
  }

  /** Bring the views to the exact render moment, `a` ticks (0..1) after the last step. */
  private sync(a: number) {
    if (this.hold || this.back) a = 0;
    const t = Math.min(TICKS, this.tick + a);
    this.placeLights(t);
    this.you.pos.x += (this.vel.x * a) / HZ;
    this.you.pos.y += (this.vel.y * a) / HZ;
    for (const s of this.states) {
      const w = s.view;
      if (s.seed.kind === 'arc' || (s.seed.kind === 'shade' && (w.rungBy === null || this.back))) catmull(s.seed.path, (t - s.open) / (s.close - s.open), w.pos);
      const mine = s.rungBeat >= 0;
      if (this.back) { // seen backwards, everything that happened unhappens
        w.open = false;
        if (mine && t < s.rungBeat * TPB) { w.rungBy = null; w.rungAge = -1; } else if (mine) w.rungAge = (t - s.rungBeat * TPB) / HZ;
        if (s.owner && t < s.ownTick) { w.rungBy = null; w.rungAge = -1; }
        if (w.missedAge >= 0) w.missedAge = t < s.missedAt ? -1 : (t - s.missedAt) / HZ;
        continue;
      }
      w.open = s.seed.kind === 'star' ? !s.owner && this.takable(s) && (!isDeep(s.seed) || this.armed > 0) : t >= s.open && t <= s.close && !mine && !s.idle && w.rungBy === null;
      if (mine) w.rungAge = (t - s.rungBeat * TPB) / HZ;
      else if (s.owner && w.rungBy !== null && w.rungAge < 90) w.rungAge = Math.max(0, (t - s.ownTick) / HZ);
      if (w.missedAge >= 0) w.missedAge = Math.max(0, (t - s.missedAt) / HZ);
    }
    this.reveal(t);
    this.weigh(t);
    for (const l of this.links) l.thread.energy = this.energy.get(l.key) ?? 0;
  }

  /** beat for the views */
  get viewBeat() { return this.hold || this.back ? this.beat : Math.min(BEATS, (this.tick + this.acc) / TPB); }
  get present() { return this.you; }
}
