import type { Vec } from './types.ts';
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
/** signed area */
export function area(p: Vec[]): number { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j]!.x * p[i]!.y - p[i]!.x * p[j]!.y; return s / 2; }
export function centre(p: Vec[]): Vec {
  let s = 0, x = 0, y = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const c = p[j]!.x * p[i]!.y - p[i]!.x * p[j]!.y; s += c; x += (p[j]!.x + p[i]!.x) * c; y += (p[j]!.y + p[i]!.y) * c; }
  if (Math.abs(s) > 0.2) { const c = { x: x / (3 * s), y: y / (3 * s) }; if (inside(c, p)) return c; }
  const m = { x: 0, y: 0 }; for (const q of p) { m.x += q.x / p.length; m.y += q.y / p.length; } if (inside(m, p)) return m;
  // a bent loop: the roomiest place in it
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of p) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  let best = m, room = 0; for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const c = { x: x0 + ((x1 - x0) * i) / 12, y: y0 + ((y1 - y0) * j) / 12 }; if (!inside(c, p)) continue; let d = 1e9; for (const q of p) d = Math.min(d, dist(q, c)); if (d > room) { room = d; best = c; } } return best;
}
/** any winding counts, so that a loop with a twist still holds what it goes round */
export function inside(q: Vec, p: Vec[]): boolean {
  let w = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[j]!, b = p[i]!, side = (b.x - a.x) * (q.y - a.y) - (q.x - a.x) * (b.y - a.y); if (a.y <= q.y) { if (b.y > q.y && side > 0) w++; } else if (b.y <= q.y && side < 0) w--; } return w !== 0;
}
export function crosses(a: Vec, b: Vec, c: Vec, d: Vec): boolean {
  const o = (p: Vec, q: Vec, r: Vec) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
export function thin(p: Vec[], max: number): Vec[] { if (p.length <= max) return p.map((q) => ({ x: q.x, y: q.y })); const out: Vec[] = []; for (let i = 0; i < max; i++) { const q = p[Math.floor((i * p.length) / max)]!; out.push({ x: q.x, y: q.y }); } return out; }
export const grown = (p: Vec[], c: Vec, k: number): Vec[] => p.map((q) => ({ x: c.x + (q.x - c.x) * k, y: c.y + (q.y - c.y) * k }));
