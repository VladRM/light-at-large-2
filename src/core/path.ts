import type { Vec } from './types.ts';

/** Point on a uniform Catmull–Rom path (ends clamped), u in 0..1. */
export function catmull(p: readonly Vec[], u: number, out: Vec = { x: 0, y: 0 }): Vec {
  const n = p.length - 1;
  if (n <= 0) { out.x = p[0].x; out.y = p[0].y; return out; }
  const s = Math.min(1, Math.max(0, u)) * n;
  const i = Math.min(n - 1, Math.floor(s));
  const t = s - i;
  const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(n, i + 2)];
  const t2 = t * t, t3 = t2 * t;
  out.x = 0.5 * (2 * b.x + (c.x - a.x) * t + (2 * a.x - 5 * b.x + 4 * c.x - d.x) * t2 + (3 * b.x - a.x - 3 * c.x + d.x) * t3);
  out.y = 0.5 * (2 * b.y + (c.y - a.y) * t + (2 * a.y - 5 * b.y + 4 * c.y - d.y) * t2 + (3 * b.y - a.y - 3 * c.y + d.y) * t3);
  return out;
}

export type Flight = (beat: number) => Vec;

/** Smooth curve through values given at uneven beats (cubic Hermite, finite-difference tangents). */
export function curve(keys: readonly (readonly [number, number])[]): (b: number) => number {
  const n = keys.length;
  const m = keys.map((k, i) => {
    const a = keys[Math.max(0, i - 1)], c = keys[Math.min(n - 1, i + 1)];
    return c[0] === a[0] ? 0 : (c[1] - a[1]) / (c[0] - a[0]);
  });
  return (b) => {
    if (b <= keys[0][0]) return keys[0][1];
    if (b >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (b > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (b - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * keys[i][1] + (t3 - 2 * t2 + t) * h * m[i]
      + (3 * t2 - 2 * t3) * keys[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

/** Flight through points given as [beat, x, y]. */
export function flight(keys: readonly (readonly [number, number, number])[]): Flight {
  const x = curve(keys.map((k) => [k[0], k[1]] as const));
  const y = curve(keys.map((k) => [k[0], k[2]] as const));
  return (b) => ({ x: x(b), y: y(b) });
}

/** The piece of a flight between two beats, as evenly timed control points. */
export function piece(f: Flight, from: number, to: number, every = 0.5): Vec[] {
  const n = Math.round((to - from) / every);
  return Array.from({ length: n + 1 }, (_, i) => f(from + ((to - from) * i) / n));
}

export const lerp = (a: Vec, b: Vec, f: number): Vec => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const smooth = (t: number) => { const c = clamp(t, 0, 1); return c * c * c * (c * (c * 6 - 15) + 10); };
