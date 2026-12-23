import type { LightView, SeedView, Thread, Vec, View } from './types.ts';
import { BPM, FIELD } from './types.ts';
import { clamp } from './path.ts';

/** What a player can see. */
export interface World { beat: number; seeds: readonly SeedView[]; lights: readonly LightView[]; threads: readonly Thread[]; aim: View['aim']; charge: number }
export type Skill = 'perfect' | 'ok' | 'clumsy';

const HANDS = {
  //         reaction s, aim error, hand speed u/s, chance to overlook a ring, chance to idle after one
  // tap: s between seeing the next target and pressing; slip: chance to press while pointing elsewhere
  perfect: { delay: 0, noise: 0, hand: 60, blind: 0, tap: [0.12, 0.12], slip: 0 },
  ok: { delay: 0.25, noise: 0.28, hand: 20, blind: 0.03, tap: [0.26, 0.37], slip: 0.06 },
  clumsy: { delay: 0.4, noise: 0.6, hand: 11, blind: 0.12, tap: [0.45, 0.85], slip: 0.2 },
} as const;

const SEC = 60 / BPM; // seconds per beat

/** A player with human limits: sees late, aims roughly, moves a finite hand. */
export class Bot {
  readonly out: Vec = { x: 0, y: 0 };
  private h: (typeof HANDS)[Skill];
  private seen: { t: number; x: number; y: number }[] = [];
  private t = 0;
  private wobble: Vec = { x: 0, y: 0 };
  private drift: Vec = { x: 0, y: 0 };
  private hv: Vec = { x: 0, y: 0 };
  private think = 0;
  private goal: number | null = null;
  private blind = new Set<number>();
  private lastBeat = 0;
  private side = 1;
  /** the button goes down in this frame */
  tap = false;
  private tapAt = 0;
  private target = '';
  private slip: Vec | null = null;
  private echo: number | null = null;   // on the way to a far star: this light first

  /** false = never leaps, only follows with the hand (to measure what the leap is worth) */
  hands = true;

  constructor(readonly skill: Skill, private seed = 1) { this.h = HANDS[skill]; }

  private rnd() { // mulberry32
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  private gauss() { return (this.rnd() + this.rnd() + this.rnd() - 1.5) * 1.6; }

  update(w: World, dt: number): Vec {
    this.t += dt; this.tap = false;
    if ((w.beat < 0.02 && this.lastBeat > 0.02) || w.beat < this.lastBeat - 1 || this.lastBeat === 0) {
      this.blind.clear();
      for (const s of w.seeds) if (this.rnd() < this.h.blind) this.blind.add(s.seed.id);
      this.side = this.rnd() < 0.5 ? -1 : 1;
    }
    this.lastBeat = Math.max(w.beat, 1e-3);
    // aim error wanders slowly and smoothly (noise filtered twice)
    const tau = 0.45, a = Math.exp(-dt / tau), n = this.h.noise * 2 * Math.sqrt(1 - a * a);
    this.drift.x = this.drift.x * a + this.gauss() * n; this.drift.y = this.drift.y * a + this.gauss() * n;
    this.wobble.x += (this.drift.x - this.wobble.x) * (1 - a); this.wobble.y += (this.drift.y - this.wobble.y) * (1 - a);

    this.think -= dt;
    if (this.think <= 0) { this.think = this.skill === 'perfect' ? 0 : 0.12; this.choose(w); }
    let aim = this.aim(w);
    const me = w.lights[w.lights.length - 1]?.pos;
    if (this.leap(w, dt)) return this.out;
    if (!w.seeds.length) aim = { x: 6 * Math.sin(this.t * 0.9), y: 3.2 * Math.sin(this.t * 1.35 + 1) }; // nothing to do: fly for pleasure
    else if (aim && me && this.skill !== 'perfect' && w.seeds[this.goal!]?.seed.kind === 'spark') {
      // people do not fly along rulers: a long way is taken in a curve round the pupil
      const dx = aim.x - me.x, dy = aim.y - me.y, d = Math.hypot(dx, dy), c = 0.42 * clamp((d - 1) / 3, 0, 1);
      const out = Math.sign(-dy * (me.x + aim.x) + dx * (me.y + aim.y)) || 1;
      aim = { x: clamp(aim.x - dy * c * out, -7.6, 7.6), y: clamp(aim.y + dx * c * out, -4.2, 4.2) };
    }
    if (aim) this.seen.push({ t: this.t, x: aim.x, y: aim.y });
    while (this.seen.length > 1 && this.seen[1].t <= this.t - this.h.delay) this.seen.shift();
    const g = this.seen[0];
    if (g && g.t <= this.t - this.h.delay) {
      const tx = g.x + this.wobble.x, ty = g.y + this.wobble.y;
      if (this.skill === 'perfect') { this.out.x = tx; this.out.y = ty; return this.out; }
      // a hand: bell-shaped speed (critically damped reach), never faster than it can
      const w0 = 11, dx = tx - this.out.x, dy = ty - this.out.y, d = Math.hypot(dx, dy) || 1;
      const pull = Math.min(d, (2 * this.h.hand) / w0) / d;
      this.hv.x += (dx * pull * w0 * w0 - 2 * w0 * this.hv.x) * dt; this.hv.y += (dy * pull * w0 * w0 - 2 * w0 * this.hv.y) * dt;
      this.out.x += this.hv.x * dt; this.out.y += this.hv.y * dt;
    }
    return this.out;
  }

  /** Leaping, the way people do it: see the next one, point roughly, press; now and then too soon. */
  private leap(w: World, dt: number): boolean {
    const v = this.goal === null ? null : w.seeds[this.goal], me = w.lights[w.lights.length - 1]?.pos;
    if (!v || !me || (v.seed.kind !== 'star' && this.echo === null)) { this.target = ''; return false; }
    const to = this.echo !== null ? w.lights[this.echo].pos : v.pos, key = `${this.goal}:${this.echo}`;
    if (key !== this.target) {
      this.target = key;
      const [a, b] = this.h.tap;
      this.tapAt = this.t + a + (b - a) * this.rnd();
      this.slip = this.rnd() < this.h.slip ? { x: this.gauss() * 3, y: this.gauss() * 3 } : null;
    }
    const x = to.x + this.wobble.x + (this.slip?.x ?? 0), y = to.y + this.wobble.y + (this.slip?.y ?? 0);
    const k = 1 - Math.exp(-dt * this.h.hand);
    this.out.x += (x - this.out.x) * k; this.out.y += (y - this.out.y) * k; this.hv.x = this.hv.y = 0;
    this.seen.length = 0;
    if (this.t >= this.tapAt && w.charge >= 1 && w.aim && this.hands) { this.tap = true; this.target = ''; }
    return true;
  }

  private choose(w: World) {
    this.echo = null;
    const me = w.lights[w.lights.length - 1].pos;
    let best: number | null = null, score = Infinity;
    w.seeds.forEach((v, i) => {
      const s = v.seed;
      if (v.owner !== null || v.rungBy !== null || v.missedAge >= 0 || v.approach < 0 || this.blind.has(s.id)) return;
      const end = s.beat + (s.kind === 'arc' ? s.span * 0.35 : s.span);
      if (s.kind === 'arc' ? w.beat > end && i !== this.goal : w.beat > end) return;
      if (s.kind === 'shade' && !w.threads.some((t) => t.b === w.lights.length - 1)) return;
      const p = v.pos, travel = Math.max(0, Math.hypot(me.x - p.x, me.y - p.y) - 0.9) / 10 / SEC;
      if (s.kind === 'star') {
        const d = Math.hypot(me.x - p.x, me.y - p.y);
        const deep = s.span === 0 && !v.open;
        if (deep) {
          // through one of my own lights, if one is near me and near enough to it
          w.lights.forEach((l, j) => {
            const a = Math.hypot(l.pos.x - me.x, l.pos.y - me.y), b = Math.hypot(l.pos.x - p.x, l.pos.y - p.y);
            if (j === w.lights.length - 1 || a > 5.2 || a < 0.7 || b > 6.8) return;
            const c = 0.1 + a * 0.1;
            if (c < score) { score = c; best = i; this.echo = j; }
          });
          return;
        }
        const c = (d < 5.3 || s.span === 0 ? 0 : 4) + Math.abs(d - 3.6) * 0.3 + (s.beat + s.span - w.beat) * 0.1 - (i === this.goal ? 0.4 : 0) - (s.span === 0 ? 3 : 0);
        if (c < score) { score = c; best = i; this.echo = null; }
        return;
      }
      if (w.beat + travel > end && i !== this.goal) return;
      // earliest first, near ones among equals; knots only when nothing else is to be done
      let c = s.kind === 'shade' ? 1.9 + (i === this.goal ? -0.3 : 0) : Math.max(0, s.beat - w.beat - travel - 0.4) * 2.5 + 0.3 - (i === this.goal ? 0.5 : 0);
      if (s.kind === 'arc' && w.beat > s.beat && i === this.goal) c -= 3;
      if (Math.abs(p.x) > 0.5 && Math.sign(p.x) === this.side) c -= 0.15;
      if (c < score) { score = c; best = i; this.echo = null; }
    });
    this.goal = best;
  }

  private aim(w: World): Vec | null {
    if (this.goal === null) return null;
    const v = w.seeds[this.goal];
    if (!v) return null;
    if (v.seed.kind !== 'shade') {
      // people lead a moving thing a little
      if (v.seed.kind === 'arc' && w.beat > v.seed.beat && v.seed.path.length > 1) {
        const p = v.seed.path, u = clamp((w.beat - v.seed.beat) / v.seed.span + (this.h.delay * 0.9 + (this.h.delay ? 0.15 : 0)) / (v.seed.span * SEC), 0, 1) * (p.length - 1);
        const i = Math.min(p.length - 2, Math.floor(u)), f = u - i;
        return { x: p[i].x + (p[i + 1].x - p[i].x) * f, y: p[i].y + (p[i + 1].y - p[i].y) * f };
      }
      return v.pos;
    }
    const me = w.lights.length - 1;
    let out: Vec | null = null, near = Infinity;
    for (const t of w.threads) {
      if (t.b !== me) continue;
      const q = w.lights[t.a], p = q.pos, k = v.pos, d = Math.hypot(k.x - p.x, k.y - p.y) || 1;
      const reach = 2.2, x = clamp(k.x + ((k.x - p.x) / d) * reach, -FIELD.x + 0.5, FIELD.x - 0.5), y = clamp(k.y + ((k.y - p.y) / d) * reach, -FIELD.y + 0.5, FIELD.y - 0.5);
      const c = Math.hypot(x - w.lights[me].pos.x, y - w.lights[me].pos.y);
      if (c < near) { near = c; out = { x, y }; }
    }
    return out;
  }
}
