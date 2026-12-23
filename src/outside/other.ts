import { FIELD, type Body, type Other, type Vec } from './types.ts';
import { area, clamp, dist, inside } from './geometry.ts';

/** One like you: it flies, draws a line and goes round things, you included. */
export const RIVAL = {
  speed: 9, haste: 4, reach: 15, perBead: 0.12, most: 19, step: 0.12,
  you: 0.9, them: 0.75,       // seconds from "you are inside" to the snap
  radius: 2.5, linger: 0.55, rest: 1.1,     // how close it goes round you; pause after a snap
  daze: 2.2, rings: 2,        // harmless after losing a ring; how often you must go round it
};
export interface World { head: Vec; vel: Vec; /** you cannot be taken now */ safe: boolean; bodies: Body[]; rnd(): number; hurry: number }

export class Rival {
  readonly o: Other; path: Vec[] = []; calm = false; private age = 0;
  private c: Vec = { x: 0, y: 0 }; private r = RIVAL.radius; private think = 0; private rest = 1.2; private dir = 1; private goal: Other['after'] = 'you';
  constructor(id: number, hue: number, rings: number) { this.o = { id, line: [], lineLen: 0, hue, beads: 0, rings, most: rings, tell: 0, fly: -1, after: 'you' }; }
  /** its line is gone and so is its plan */
  drop() { this.path = []; this.o.tell = 0; this.o.fly = -1; this.rest = RIVAL.rest; this.draw(null); }
  slice(i: number) { this.path.length = Math.min(this.path.length, i); this.o.tell = 0; this.o.fly = -1; this.rest = Math.max(this.rest, 0.8); }

  /** 'circle': it has begun to close round you. A polygon: it closed. */
  step(b: Body, w: World, dt: number): 'circle' | Vec[] | null {
    const o = this.o; if (b.stun > 0) { b.stun -= dt; const f = Math.exp(-dt * 3); b.vel.x *= f; b.vel.y *= f; b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; o.tell = 0; o.fly = -1; this.path.length = Math.floor(this.path.length * (1 - Math.min(1, dt * 2))); this.edge(b); this.draw(b.pos); return null; }
    this.age += dt; if ((this.think -= dt) <= 0) this.choose(b, w);
    if (this.goal === 'you') { const l = 1 - Math.exp(-dt / RIVAL.linger); this.c.x += (w.head.x - this.c.x) * l; this.c.y += (w.head.y - this.c.y) * l; this.r = this.calm ? 2.3 : RIVAL.radius; }
    this.c.x = clamp(this.c.x, -FIELD.x + 1.5, FIELD.x - 1.5); this.c.y = clamp(this.c.y, -FIELD.y + 1.5, FIELD.y - 1.5);
    const x = b.pos.x - this.c.x, y = b.pos.y - this.c.y, d = Math.hypot(x, y) || 1, S = (this.calm ? 0.25 + 3.2 * clamp(1.3 - this.age / 9) : RIVAL.speed + RIVAL.haste * clamp((d - this.r - 1) / 4)) * w.hurry, // it goes wide round the place where you linger
      far = clamp((d - this.r) / 1.6, -1, 1), turn = Math.sqrt(1 - far * far * 0.85); // straight there, then round
    const gx = ((-y / d) * this.dir * turn - (x / d) * far) * S, gy = ((x / d) * this.dir * turn - (y / d) * far) * S, k = 1 - Math.exp(-dt * 9); b.vel.x += (gx - b.vel.x) * k; b.vel.y += (gy - b.vel.y) * k; b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; this.edge(b); this.draw(b.pos);
    if (o.fly >= 0) { o.fly += dt / 0.14; if (o.fly < 1) return null; const poly = o.line.map((q) => ({ x: q.x, y: q.y })); this.drop(); if (this.rnd2(w) < 0.4) this.dir = -this.dir; this.think = 0; return poly; }
    this.rest -= dt; if (this.calm || this.rest > 0 || b.born < 1 || o.lineLen < 3.4 || Math.abs(area(o.line)) < 1.2) { o.tell = Math.max(0, o.tell - dt * 3); return null; }
    const you = !w.safe && inside(w.head, o.line); let n = 0; if (!you) for (const q of w.bodies) if (this.prey(q) && inside(q.pos, o.line)) n++;
    if (you && o.after !== 'you') { o.after = 'you'; o.tell = Math.min(o.tell, 0.2); }
    if (!you && n < 2) { o.tell = Math.max(0, o.tell - dt * 3); if (o.tell === 0) o.after = 'them'; return null; }
    const fresh = you && o.tell <= 0.2; if (!you) o.after = 'them'; const was = o.tell; o.tell = Math.min(1, o.tell + dt / (you ? RIVAL.you : RIVAL.them)); if (o.tell >= 1) o.fly = 0; return fresh && was <= 0.2 && o.tell > 0.2 ? 'circle' : null;
  }
  private rnd2(w: World) { return w.rnd(); }
  prey(q: Body) { return q.falling < 0 && !q.gift && q.born > 0.6 && q.kind !== 'other' && q.kind !== 'heavy'; }
  /** whom to go round: a crowd close by, or you */
  private choose(b: Body, w: World) {
    this.think = 1.1 + w.rnd() * 0.8; this.goal = 'you'; if (this.calm || w.rnd() < 0.55) return; let best = 1e9; for (const q of w.bodies) {
      if (!this.prey(q)) continue; const near = w.bodies.filter((p) => this.prey(p) && dist(p.pos, q.pos) < 1.7); if (near.length < 3) continue; const c = { x: 0, y: 0 }; for (const p of near) { c.x += p.pos.x / near.length; c.y += p.pos.y / near.length; } const d = dist(c, b.pos) - near.length * 0.5; if (d < best) { best = d; this.c = c; this.r = Math.min(2.4, Math.max(...near.map((p) => dist(p.pos, c))) + 0.75); this.goal = 'them'; }
    }
  }
  private edge(b: Body) { const m = this.calm ? 2.2 : 0.3; b.pos.x = clamp(b.pos.x, -FIELD.x + m, FIELD.x - m); b.pos.y = clamp(b.pos.y, -FIELD.y + m, FIELD.y - m); } // the last one leaves you room to go round
  /** its line as it is now */
  private draw(h: Vec | null) {
    const L = this.o.line, P = this.path, most = Math.min(RIVAL.most, RIVAL.reach + RIVAL.perBead * this.o.beads); if (!h) { L.length = 0; this.o.lineLen = 0; return; }
    const p0 = P[0]; if (!p0) P.unshift({ x: h.x, y: h.y }); else { const d = dist(h, p0), n = Math.floor(d / RIVAL.step); for (let i = 1; i <= n; i++) P.unshift({ x: p0.x + ((h.x - p0.x) * i * RIVAL.step) / d, y: p0.y + ((h.y - p0.y) * i * RIVAL.step) / d }); }
    let n = 0, len = 0, px = h.x, py = h.y; const put = (x: number, y: number) => { const q = L[n]; if (q) { q.x = x; q.y = y; } else L.push({ x, y }); n++; }; put(h.x, h.y);
    for (let i = 0; i < P.length; i++) { const p = P[i]!, d = Math.hypot(p.x - px, p.y - py); if (len + d > most) { P.length = i + 1; break; } put(p.x, p.y); len += d; px = p.x; py = p.y; } L.length = n; this.o.lineLen = len;
  }
}
