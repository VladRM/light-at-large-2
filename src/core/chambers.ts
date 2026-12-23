import type { Seed, SeedKind, Vec } from './types.ts';
import { BEATS } from './types.ts';
import { curve, flight, lerp, piece, type Flight } from './path.ts';

export interface Chamber {
  seeds: Seed[];
  /** successive lives are joined by a thread */
  threads: boolean;
  /** the authored flight of the other */
  rose?: Flight;
  /** a chamber opens layer by layer; the contract knows nothing of it, so it is kept here */
  layers: number;
  layerOf: Map<number, number>;
}

const v = (x: number, y: number): Vec => ({ x, y });
/** Notes are diatonic scale degrees; only 0 1 2 4 5 (+7k) are used, so everything agrees. */
const SCALE = [0, 1, 2, 4, 5];
const degree = (i: number) => SCALE[((i % 5) + 5) % 5] + 7 * Math.floor(i / 5);

interface Row { beat: number; step: number; span?: number; note?: number; up?: number; rose?: boolean }

/** Stars come in figures, one after another along a line that can be flown. */
class Sheet {
  seeds: Seed[] = [];
  layerOf = new Map<number, number>();
  layer = 0;
  constructor(private first = 0) {}
  private add(kind: SeedKind, beat: number, span: number, path: Vec[], note: number, rose?: boolean) {
    const s: Seed = { id: this.first + this.seeds.length, kind, beat, span, path, note };
    if (rose) s.rose = true;
    this.layerOf.set(s.id, this.layer);
    this.seeds.push(s);
  }
  spark(beat: number, p: Vec, note: number, span = 1, rose = false) { this.add('spark', beat, span, [p], note, rose); }
  star(beat: number, p: Vec, note: number, span = 5, rose = false) { this.add('star', beat, Math.min(span, BEATS - beat), [p], note, rose); }
  /** only a leap off yourself reaches it: marked by span 0 */
  deep(beat: number, p: Vec, note: number) { this.add('star', beat, 0, [p], note); }
  row(n: number, at: (u: number, i: number) => Vec, r: Row) {
    for (let i = 0; i < n; i++) this.star(r.beat + i * r.step, at(n > 1 ? i / (n - 1) : 0, i), degree((r.note ?? 0) + i * (r.up ?? 1)), r.span, r.rose);
  }
  /** a run: a few stars close behind one another, which one leap to the last of them lights all together */
  run(beat: number, a: Vec, b: Vec, note: number, n = 3, span = 5) {
    for (let i = 0; i < n; i++) this.star(beat, lerp(a, b, n > 1 ? i / (n - 1) : 0), degree(note + i), span);
  }
  shade(beat: number, span: number, path: Vec[], note: number) { this.add('shade', beat, span, path, note); }
  /** a flock drifts along a flight (u 0..1) in a loose wedge */
  flock(n: number, beat: number, span: number, f: Flight, note = 5) {
    for (let k = 0; k < n; k++) {
      const wing = Math.ceil(k / 2) * (k % 2 ? 1 : -1), back = Math.abs(wing) * 0.5;
      const path = Array.from({ length: 9 }, (_, i) => {
        const u = i / 8, p = f(u), q = f(Math.min(1, u + 0.02)), o = f(Math.max(0, u - 0.02));
        const d = Math.hypot(q.x - o.x, q.y - o.y) || 1, x = (q.x - o.x) / d, y = (q.y - o.y) / d;
        return v(p.x - y * wing * 0.72 - x * back, p.y + x * wing * 0.72 - y * back);
      });
      this.shade(beat, span, path, degree(note + k));
    }
  }
  done(threads: boolean, rose?: Flight): Chamber {
    return { seeds: this.seeds, threads, rose, layers: Math.max(...this.layerOf.values()) + 1, layerOf: this.layerOf };
  }
}

const TAU = Math.PI * 2;
const oval = (cx: number, cy: number, rx: number, ry: number, from: number, to: number) => (u: number) => {
  const a = (from + (to - from) * u) * TAU;
  return v(cx + rx * Math.cos(a), cy + ry * Math.sin(a));
};
const path = (...keys: [number, number][]): Flight => flight(keys.map(([x, y], i) => [i / (keys.length - 1), x, y] as const));

// I · ONE. A line to leap along, a ring at its end, then a rosette that opens round the pupil.
export const ROSETTE_AT = 6.5;
function one(): Chamber {
  const s = new Sheet();
  // the first three stand alone, one leap apart; then the line comes in runs
  s.star(0, v(2.6, 1), 0, 9); s.star(0, v(5.2, 2.6), 2, 9); s.star(0, v(7.3, 0.4), 4, 9);
  s.run(2, v(6.2, -2), v(3.6, -2.9), 3, 3, 7);
  s.run(3, v(0.8, -2.2), v(-1.4, -3.1), 5, 3, 6);
  s.run(3.5, v(1.4, 2.2), v(-1.2, 3.1), 6, 3, 6);
  s.spark(6, v(-5, 0), 14, 1.5);
  s.layer = 1;
  // five petals: a run from the hole out to the tip; between two tips a lone star on the rim
  for (let k = 0; k < 5; k++) {
    const a = 0.52 + (k * 2) / 5, b = 7 + k * 1.3; // every second petal, as one draws a star
    s.run(b, oval(0, 0.1, 2.9, 1.5, a, 0)(0), oval(0, 0.1, 6.6, 3.2, a, 0)(0), k + 2, 3, 6);
    s.star(b + 0.6, oval(0, 0.1, 5.2, 3, a + 0.1, 0)(0), degree(k + 6), 6);
  }
  s.spark(15, v(0, 0), 14, 1);
  return s.done(false);
}

// II · AGAIN. The same figure on both sides, for two of you; then the space between, which only the two of you can cross.
function again(): Chamber {
  const s = new Sheet();
  for (const k of [1, -1]) {
    const p = (x: number, y: number) => v(x * k, y * k), low = k < 0 ? 0 : 5;
    s.run(0.5, p(2.4, 1.2), p(4.6, 2.9), low);
    s.run(2, p(7.4, 2), p(7.7, -0.6), low + 2);
    s.run(3.5, p(6, -2.6), p(3.4, -2.9), low + 4);
    s.star(4.5, p(4.9, 0.1), degree(low + 3));
    s.spark(7, p(2.2, -0.4), degree(low + 9), 1.5);
    s.run(7.5, p(4.2, 1.9), p(6.6, 3), low + 6);
    s.run(9, p(7.8, 0.8), p(6.2, -1.4), low + 5);
    s.run(10.5, p(3.8, -2.2), p(1.6, -3.1), low + 3);
    s.star(11.5, p(3.6, 0.6), degree(low + 7), 4);
    s.spark(14, p(6.6, 1.2), degree(low + 4), 1.5);
  }
  s.layer = 1;
  s.run(0, v(-1.2, 1.6), v(1.4, 2.4), 2);
  s.run(1, v(1.3, -1.4), v(-1.3, -2.4), 4);
  s.deep(2, v(-0.2, 3.7), degree(12)); s.deep(2.5, v(8, 3.5), degree(13)); s.deep(3, v(-8, -3.2), degree(11));
  s.star(3, v(3.4, 0.4), 4); s.star(3, v(-3.4, -0.2), 5);
  s.run(5, v(-2.8, 2.8), v(-5.4, 1.8), 3);
  s.run(6, v(2.8, -2.6), v(5.4, -1.6), 5);
  s.deep(7, v(0.2, -3.4), degree(12)); s.deep(7.5, v(-8, 3.5), degree(14)); s.deep(8, v(8, -3.2), degree(13));
  s.star(8, v(0, 1.5), 7);
  s.run(9, v(-3.2, 0.4), v(-5.6, -1), 4);
  s.run(10, v(3.2, 0), v(5.6, 1.4), 6);
  s.run(11.5, v(-1.6, -1.6), v(0.8, -2.6), 7, 3, 4);
  s.spark(15, v(0, 0), 14, 1);
  return s.done(true);
}

// III · BETWEEN. Something to do on every side; dark flocks drift through the middle, where the thread is.
function between(): Chamber {
  const s = new Sheet();
  const rim = (u: number) => oval(0, 0.2, 6.9, 3.1, u, 0)(0);
  // runs round the rim, each with a lone star across the middle as the other way to go
  [0.45, 0.28, 0.1, 0.93, 0.75, 0.58, 0.4, 0.2].forEach((a, i) => {
    s.run(i * 1.7, rim(a), rim(a - 0.1), i);
    s.star(i * 1.7 + 0.8, oval(0, 0, 3.1, 1.6, a + 0.42, 0)(0), degree(i + 5));
  });
  s.layer = 1;
  s.flock(5, 2, 7, path([0.4, 4.8], [-0.4, 2.2], [0.5, 0], [0, -2.4], [0, -4.8]));
  s.run(0, v(-5.4, 1.6), v(-7.6, 2.8), 2); s.run(0, v(5.2, -1.4), v(7.4, -2.6), 4);
  s.star(1, v(-2.8, -1.4), 5, 6); s.star(1.5, v(2.8, 1.4), 7, 6);
  s.run(3.5, v(-4.6, -0.6), v(-6.6, -2.4), 3); s.run(5, v(4.8, 0.8), v(6.8, 2.6), 5);
  s.star(5, v(-3.4, 2.6), 7); s.star(6, v(3.4, -2.8), 8);
  s.flock(5, 9, 6.5, path([-1, -4.8], [0.6, -2], [-0.6, 0.6], [1, 4.8]));
  s.run(8, v(-3.2, 3.2), v(-5.8, 2.2), 6); s.run(9.5, v(3.2, -3), v(5.8, -2), 7);
  s.run(11, v(-7.6, 0), v(-5, -1.2), 4, 3, 4); s.run(12, v(7.6, 0.4), v(5, 1.6), 5, 3, 4);
  s.layer = 2;
  s.flock(7, 1.5, 6, path([-8.8, 0.8], [-4, 0.4], [0, 0], [4, 0.4], [8.8, 0.6]), 3);
  s.run(0, v(-3.6, -2.4), v(-1, -3.2), 2); s.run(1, v(1.2, 2.8), v(3.8, 3.4), 4);
  s.run(2.5, v(1.6, -3.1), v(4.2, -2.4), 3); s.run(4, v(-1.4, 3.2), v(-4, 2.6), 5);
  s.deep(3, v(8, 3.5), degree(14)); s.deep(6, v(-8, -3.2), degree(13)); s.deep(9, v(8, -0.4), degree(12));
  s.star(5.5, v(6.4, -1.6), 7); s.star(6, v(-6.6, 1.6), 9);
  s.flock(7, 8, 6.5, path([8.8, -2.6], [3, -1.4], [-1, 0.6], [-4, 2], [-8.8, 2.8]), 5);
  s.run(7.5, v(-5.8, -0.4), v(-3.4, -1.6), 6); s.run(9, v(1.6, 1.6), v(4.2, 2.6), 7);
  s.run(10.5, v(-1.2, -2), v(1.4, -3), 5); s.run(12, v(-3, 0.6), v(-1.2, 2.6), 8, 3, 4); s.run(12, v(3.2, -0.6), v(5.6, 0.6), 9, 3, 4);
  s.spark(15, v(0, 0), 14, 1);
  return s.done(true);
}

// IV · SOMEONE. Two flights that are each other turned about the pupil.
const WIDE = 1.75;
const turn = curve([[0, 160], [2, 185], [3, 208], [4.5, 262], [6, 325], [7, 368], [9, 450], [11, 540], [13, 630], [15, 712], [16, 740]]);
const reach = curve([[0, 0], [2, 2.5], [3, 3], [4.5, 3.1], [6, 2.4], [7, 1.35], [9, 3.1], [11, 3.3], [13, 3.1], [14, 1.8], [15, 0.15], [16, 0]]);
export const guide: Flight = (b) => {
  const a = (turn(b) * Math.PI) / 180, r = reach(b);
  return v(Math.cos(a) * r * WIDE, Math.sin(a) * r);
};
const enter = curve([[0, 1], [2, 0], [3, 0]]);
export const roseFlight: Flight = (b) => {
  const g = guide(b), e = b < 2 ? enter(b) : 0;
  return v(-g.x + 8.8 * e, -g.y + 3.4 * e);
};
function someone(): Chamber {
  const s = new Sheet();
  const skip = (b: number) => b === 4 || b === 7 || b === 10 || b === 13;
  for (let i = 0; i < 24; i++) {
    const b = 2 + i * 0.5;
    if (skip(b)) { s.spark(b, roseFlight(b), degree(9 + (i % 4)), 1, true); s.spark(b, guide(b), degree(5 + (i % 4)), 1.5); }
    else { s.star(b, roseFlight(b), degree(5 + (i % 7)), 3, true); s.star(Math.max(0, b - 1), guide(b), degree(i % 7), 5); }
  }
  for (const b of [3.5, 9, 12] as const) {
    const at = (f: number) => (u: number) => lerp(guide(b + u * 2.5), roseFlight(b + u * 2.5), f);
    s.shade(b, 2.5, piece(at(0.35), 0, 1, 0.25), degree(9)); s.shade(b, 2.5, piece(at(0.6), 0, 1, 0.25), degree(11));
  }
  s.deep(5, v(0, 3.7), degree(12)); s.deep(8, v(-7.9, 0.4), degree(13)); s.deep(10, v(7.9, 0.4), degree(14));
  s.spark(15, v(0, 0), 7, 1);
  return s.done(true, roseFlight);
}

/** V · THE OTHER SIDE: the same seeds with time running the other way. */
export function reverseSeeds(seeds: readonly Seed[]): Seed[] {
  return seeds.map((s) => ({ ...s, beat: BEATS - s.beat - s.span, path: s.path.slice().reverse() }));
}

/** First steps, before chambers II and III: one new thing each. Their seeds are numbered apart. */
export const PAIR_AT = 6, KNOT = v(0, 2.5);
function firstPair(): Chamber {
  const s = new Sheet(100);
  s.spark(PAIR_AT, v(-6.8, 0), 0);
  s.spark(PAIR_AT, v(6.8, 0), 7);
  return s.done(false);
}
function firstShade(): Chamber {
  const s = new Sheet(110);
  s.spark(4, v(-5.4, 2.5), 4, 2);
  s.shade(6, 6, [v(0, 2.9), v(0.1, 2.5), v(-0.1, 2.4), v(0, 2.2)], 9);
  return s.done(true);
}
export const LESSONS: Readonly<Record<number, Chamber>> = { 1: firstPair(), 2: firstShade() };

const four = someone();
export const CHAMBERS: readonly Chamber[] = [
  one(), again(), between(), four,
  { ...four, rose: undefined, seeds: reverseSeeds(four.seeds) },
  { seeds: [], threads: true, layers: 1, layerOf: new Map() },
];
