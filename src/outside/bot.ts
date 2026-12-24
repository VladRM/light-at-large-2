import { FIELD, SIZE, type Vec } from './types.ts';
import { dist, inside } from './geometry.ts';
import type { Game } from './game.ts';
/** good: a practised player: quick, waits for three, keeps its distance. plain: circles a cluster, clicks with some inside. big: waits for more. small: one by one. slow: late, imprecise hand. mash: random strokes, clicks all the time. still: never moves. wall: runs along the edge and clicks.
 * For 'still', a slow hand which grows sure while it stands and looks (and forgets again in flight): brief: half a second before every new loop. wait: the same, but as long as it lasts, until time runs on. sly: goes on just before that. */
export type Style = 'brief' | 'wait' | 'sly' | 'good' | 'plain' | 'big' | 'small' | 'slow' | 'mash' | 'still' | 'wall';
export class Bot {
  private n: number; private t = 0; private p: Vec = { x: 0, y: 0 }; private a = 0; private turned = 0; private dir = 1; private c: Vec | null = null; private r = 1.6; private wait = 0; private aim: Vec = { x: 0, y: 0 }; private think = 0; private run = 0; private t0 = 0; private dull = 0; private undone = 0; private sure = 0; private stood = 0; private flown = 0;
  /** it flies the light in 'dark', not the dark ones */ light = false; wary = 1;
  constructor(readonly style: Style = 'plain', seed = 1) { this.n = seed * 9301 + 7; }
  private rnd() { this.n = (this.n * 1664525 + 1013904223) >>> 0; return this.n / 4294967296; }
  /** 'mirror': whoever is near the twin is as near to you on the other side, so everybody counts twice, there and opposite */
  private both(g: Game): Game { const v = g.view, o = <T extends { pos: Vec }>(a: T[]): T[] => [...a, ...a.map((b) => ({ ...b, pos: { x: -b.pos.x, y: -b.pos.y } }))], seen = Object.create(v) as Game['view']; seen.bodies = o(v.bodies); seen.loose = o(v.loose); return { view: seen, act: () => g.act(), setTarget: (x: number, y: number) => g.setTarget(x, y) } as unknown as Game; }
  update(g: Game, dt: number) {
    if (g.view.twist === 'mirror') g = this.both(g); const v = g.view, s = this.style, h = v.head.pos; this.t += dt; if (v.phase === 'title') { g.act(); this.p = { ...h }; return; } if (v.will && !this.light) { this.pack(g, dt); return; } if ((v.phase !== 'play' && v.phase !== 'down') || v.one > 0 || s === 'still') return;
    if (s === 'mash') { if ((this.think -= dt) < 0) { this.think = 0.35; this.aim = { x: (this.rnd() * 2 - 1) * FIELD.x, y: (this.rnd() * 2 - 1) * FIELD.y }; } this.move(g, this.aim, dt, 16); if (this.rnd() < dt * 5) g.act(); return; }
    if (s === 'wall') { this.a += dt * 0.55 * this.dir; const c = Math.cos(this.a) * 1.6, q = Math.sin(this.a) * 1.6; this.move(g, { x: Math.max(-1, Math.min(1, c)) * FIELD.x, y: Math.max(-1, Math.min(1, q)) * FIELD.y }, dt, 12); if (v.chord.count > 0 && v.chord.ready) this.press(g, dt, 0.3); return; }
    if (v.act === 5 && v.twist === 'still') return; // be still
    if (v.act === 5 && v.twist === 'edge') { if (Math.abs(h.y) > 5.6) this.dir = h.y > 0 ? -1 : 1; this.move(g, { x: h.x, y: h.y + 4 * this.dir }, dt, 16); return; } // straight on until you meet yourself
    if (v.twist === 'still' && this.looks(g, dt)) return;
    if (v.twist === 'still') { if (v.back > 0.5 && this.dull < 1 && (this.undone += dt) > 0.25) { this.undone = 0; this.dull = 1; this.aim = { x: h.x - v.head.vel.y * 0.4 * this.dir - h.x * 0.3, y: h.y + v.head.vel.x * 0.4 * this.dir - h.y * 0.3 }; } if (Math.hypot(v.head.vel.x, v.head.vel.y) < 1.2) this.dull += dt; else if (this.dull < 0.35) this.dull = 0; if (this.dull > 0.35) { if (this.dull < 1) { this.dull = 1; this.aim = { x: -h.x * 0.6 + (this.rnd() - 0.5) * 6, y: -h.y * 0.6 + (this.rnd() - 0.5) * 4 }; } this.dull += dt; if (this.dull > 1.8) this.dull = 0; this.c = null; this.move(g, this.aim, dt, 14); return; } } // nothing moves unless you do
    const calm = v.act === 5, all = v.bodies.filter((b) => b.falling < 0 && b.born > 0.3 && b.seen > 0.2 && b.size >= 0.6 && (b.size < 1.7 || calm || (SIZE[b.kind] * b.size + 0.9) * 6.6 < v.reach || v.phase === 'down')), foes = all.filter((b) => b.kind === 'other' && !calm), looker = s === 'brief' || s === 'wait' || s === 'sly', k = this.sure, lag = looker ? 0.32 - 0.21 * k : s === 'slow' ? 0.32 : s === 'good' ? 0.11 : 0.16, hand = looker ? 9.5 + 10.5 * k : s === 'slow' ? 9.5 : s === 'good' ? 20 : 15; let prey = all.filter((b) => b.kind !== 'other' || calm || (b.stun > 0.2 && dist(b.pos, h) < 4) || v.bodies.length < 3);
    if (v.phase === 'down') { // the last breath: round the nearest, at once
      this.t0 += dt; if (this.t0 < (s === 'slow' ? 0.8 : 0.45)) return; if (v.chord.count && v.chord.ready) { this.press(g, dt, lag); } const near = prey.filter((b) => b.kind !== 'heavy' || prey.length < 2).sort((a, b) => dist(a.pos, h) - dist(b.pos, h))[0]; if (!near) return;
      const a = Math.atan2(h.y - near.pos.y, h.x - near.pos.x) + 0.8 * this.dir, r = SIZE[near.kind] * near.size + 0.75; this.move(g, { x: near.pos.x + Math.cos(a) * r, y: near.pos.y + Math.sin(a) * r }, dt, hand * 0.8); return;
    } this.t0 = 0;
    if (v.blaze > (s === 'slow' ? 0.5 : 0.3) && s !== 'small') { const q = prey.filter((b) => !b.gift).sort((a, b) => dist(a.pos, h) - dist(b.pos, h))[0]; if (q && dist(q.pos, h) < v.blaze * 8) { this.c = null; this.move(g, { x: q.pos.x + (q.pos.x - h.x) * 0.3, y: q.pos.y + (q.pos.y - h.y) * 0.3 }, dt, hand); return; } }
    if (v.loose.length) { const l = [...v.loose].sort((a, b) => dist(a.pos, h) - dist(b.pos, h))[0]!, risk = prey.some((b) => b.stun <= 0 && b.kind !== 'sleeper' && dist(b.pos, l.pos) < 1); if (!risk && dist(l.pos, h) < 8 * l.life) { this.c = null; this.move(g, l.pos, dt, hand); return; } }
    const twin = v.twist === 'mirror', many = twin ? prey.length / 2 : prey.length, want = v.act === 5 ? 0 : s === 'big' ? Math.min(4, many) : s === 'good' ? Math.min(3, many) : s === 'small' ? 1 : Math.min(2, many);
    if (v.full >= 1 && prey.length >= 5 && v.lineLen > 2.4 && !v.chord.count && !v.choosing) { this.press(g, dt, 0.25); }
    const wait = v.twist === 'mirror' && !!this.c && !this.c.x && !this.c.y && this.turned < 3.6 && (v.join?.count ?? 0) >= v.chord.count; // the two halves are about to join by themselves
    if (!wait && v.chord.ready && ((v.chord.count >= Math.max(1, want)) || (v.chord.count > 0 && this.turned > 4) || (v.act === 5 && this.turned > 4))) { if (this.press(g, dt, lag)) { this.c = null; return; } } else this.wait = 0;
    for (const o of v.others) if (o.tell > (s === 'slow' ? 0.45 : s === 'good' ? 0.2 : 0.3) && o.after === 'you' && inside(h, o.line)) { // out through its line, the nearest way
      let q: Vec | null = null, w = 1e9; for (const p of o.line.slice(6)) { const d = dist(p, h); if (d < w) { w = d; q = p; } } if (q) { this.c = null; const l = w || 1; this.move(g, { x: q.x + ((q.x - h.x) / l) * 1.6, y: q.y + ((q.y - h.y) / l) * 1.6 }, dt, hand); return; }
    }
    if (v.well && !calm) { const w = v.well, d = dist(h, w.pos), e = w.r + (s === 'slow' ? 0.65 : s === 'good' ? 1 : 0.8); if (d < e) { const k = 2.4 / (d || 1); this.c = null; this.move(g, { x: h.x + (h.x - w.pos.x) * k, y: h.y + (h.y - w.pos.y) * k }, dt, hand); return; } }
    if (v.twist === 'night' && !prey.length && !calm) { this.a += dt * 0.9 * this.dir; this.c = null; this.move(g, { x: Math.cos(this.a) * 5, y: Math.sin(this.a) * 2.8 }, dt, hand * 0.45); return; } // look for them
    if (v.twist === 'well' && calm && v.well) prey = [];
    let foe: Vec | null = null, gap = 9; for (const b of foes) { const q = dist(b.pos, h) - 0.3; if (b.stun <= 0 && q < gap) { gap = q; foe = b.pos; } } for (const b of prey) { if (b.kind === 'sleeper' || b.stun > 0 || (calm && b.kind === 'other')) continue; const q = dist(b.pos, h) - SIZE[b.kind] * b.size; if (q < gap) { gap = q; foe = b.pos; } }
    if (v.twist === 'scale' && !calm) for (const b of v.bodies) if (b.size > 1.7 && b.falling < 0) { const q = dist(b.pos, h) - SIZE[b.kind] * b.size; if (q < gap) { gap = q; foe = b.pos; } }
    if (v.twist === 'scale' && !calm) for (const b of v.bodies) if (b.size > 1.7 && b.falling < 0 && (b.dart || b.tell > (s === 'slow' ? 0.7 : s === 'good' ? 0.4 : 0.5))) { // out of the way of a giant, sideways
      const x = h.x - b.pos.x, y = h.y - b.pos.y, off = x * b.aim.y - y * b.aim.x, along = x * b.aim.x + y * b.aim.y, R = SIZE[b.kind] * b.size + 0.7; if (along < -R || along > 10 || Math.abs(off) > R) continue; let k = off < 0 ? -1 : 1; if (Math.abs(h.x + b.aim.y * k * 2) > FIELD.x || Math.abs(h.y - b.aim.x * k * 2) > FIELD.y) k = -k; this.c = null; this.move(g, { x: h.x + b.aim.y * k * 3, y: h.y - b.aim.x * k * 3 }, dt, hand); return; }
    if (!foe) this.run = 0; const shy = looker ? 0.55 + 0.25 * k : this.light ? this.wary : s === 'good' ? 0.8 : 0.55; if (gap < shy || (this.run > 0 && foe)) { if (gap < shy) this.run = 0.28; this.run -= dt; let dx = h.x - foe!.x, dy = h.y - foe!.y; const l = Math.hypot(dx, dy) || 1; if (v.twist === 'still') { const a = Math.cos(1), q = Math.sin(1) * this.dir, x = dx; dx = dx * a - dy * q; dy = x * q + dy * a; } // aside: straight back would only undo it
      const home = v.well ? Math.max(-1, 1 - 3.2 / (dist(h, v.well.pos) || 1)) : 1; this.move(g, { x: h.x + (dx / l) * 3 - h.x * 0.25 * home, y: h.y + (dy / l) * 3 - h.y * 0.4 * home }, dt, hand); return; }
    if ((this.think -= dt) < 0 || !this.c) { // whom to go round
      this.think = s === 'slow' ? 0.4 : 0.2; let best: Vec | null = null, r = 1.5, score = 1e9;
      for (const b of prey) { const near = s === 'small' ? [b] : prey.filter((o) => dist(o.pos, b.pos) < 2.2 || o.id === b.mate); const c = { x: 0, y: 0 }; for (const o of near) { c.x += o.pos.x / near.length; c.y += o.pos.y / near.length; } const q = dist(c, h) / (0.6 + near.length * 0.5); if (q < score) { score = q; best = c; r = Math.max(...near.map((o) => dist(o.pos, c) + SIZE[o.kind] * o.size)) + 0.95; } }
      if (twin) { // round the middle, half the way is enough: worth it for whoever is not too far out
        const far = prey.filter((b) => dist(b.pos, { x: 0, y: 0 }) < 5); if (far.length) { const R = Math.min(3.5, Math.max(1.7, ...far.map((b) => dist(b.pos, { x: 0, y: 0 }) + SIZE[b.kind] + 0.8))), q = (Math.abs(Math.hypot(h.x, h.y) - R) * 0.7 + 0.4 * R) / (0.6 + far.length * 0.25); if (q < score) { best = { x: 0, y: 0 }; r = R; } }
      }
      if (best && v.well && !calm && dist(best, v.well.pos) - r < v.well.r + 0.5) { const w = v.well.pos, ring = Math.min(3.3, dist(best, w) + 1), n = prey.filter((b) => dist(b.pos, w) < ring - 0.3).length; if (v.reach > ring * 5.6 && n) { best = { ...w }; r = ring; } else { const o = prey.filter((b) => dist(b.pos, w) > v.well!.r + 2.1).sort((a, b) => dist(a.pos, h) - dist(b.pos, h))[0]; if (o) { best = { ...o.pos }; r = SIZE[o.kind] * o.size + 0.95; } else { this.c = null; this.a += dt * this.dir; const e = Math.atan2(h.y - w.y, h.x - w.x) + 0.5 * this.dir; this.move(g, { x: w.x + Math.cos(e) * 3.6, y: w.y + Math.sin(e) * 3.4 }, dt, hand * 0.6); return; } } } // round the well as well, or wait until they swing out
      if (best && v.tile) { let q = best, w = 1e9; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const p: Vec = { x: best.x + i * v.tile.x, y: best.y + j * v.tile.y }, d = dist(p, h) + (Math.abs(p.x) > 10 || Math.abs(p.y) > 5 ? 50 : 0); if (d < w) { w = d; q = p; } } best = q; }
      const c = best ?? (v.well && calm ? { ...v.well.pos } : { x: 0, y: 0 }); if (!this.c || dist(c, this.c) > 2.5) { this.a = Math.atan2(h.y - c.y, h.x - c.x); this.turned = 0; this.dir = this.rnd() < 0.5 ? -1 : 1; } this.c = c; this.r = twin && !c.x && !c.y ? Math.min(r, 4.2) : Math.min(r, 3.4, Math.max(1.2, v.reach / 6.6 + 0.3));
    }
    const now = Math.atan2(h.y - this.c.y, h.x - this.c.x); let d = now - this.a; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; this.turned += d * this.dir; this.a = now; const lead = 0.75, w = looker ? 0.35 - 0.23 * k : s === 'slow' ? 0.35 : 0.12, a = now + this.dir * lead;
    this.aim = { x: this.c.x + Math.cos(a) * this.r + (this.rnd() - 0.5) * w, y: this.c.y + Math.sin(a) * this.r + (this.rnd() - 0.5) * w }; this.move(g, this.aim, dt, hand);
  }
  /** 'still': stands and looks */
  private looks(g: Game, dt: number): boolean {
    const v = g.view, s = this.style, h = v.head.pos; if (s !== 'brief' && s !== 'wait' && s !== 'sly') return false; const foes = v.bodies.some((b) => b.falling < 0 && !b.gift);
    const stand = foes && v.phase === 'play' && !v.choosing && !v.spent && (this.stood > 0 ? this.stood < (s === 'brief' ? 0.5 : 3.5) && v.calm > (s === 'sly' ? 0.06 : 0) : this.flown > 0.8 && v.calm > 0.15 && !this.c);
    if (!stand) { this.stood = 0; this.flown += dt; this.sure *= Math.exp(-dt / 2.5); return false; } this.stood += dt; this.flown = 0; this.dull = 0; this.c = null; this.sure += (1 - this.sure) * (1 - Math.exp(-dt)); this.p = { x: h.x, y: h.y }; g.setTarget(h.x, h.y); return true;
  }
  /** the player in 'dark': the pack after the light; leaps apart when a click of the light would take some */
  private pack(g: Game, dt: number) {
    const v = g.view, h = v.head.pos, s = this.style, all = v.bodies.filter((b) => b.falling < 0); if (v.phase !== 'play' || v.one > 0 || s === 'still' || !all.length) return; if (v.act === 5) { this.move(g, { x: 0, y: 0 }, dt, 9); return; } if (s === 'mash') { if ((this.think -= dt) < 0) { this.think = 0.35; this.aim = { x: (this.rnd() * 2 - 1) * FIELD.x, y: (this.rnd() * 2 - 1) * FIELD.y }; } this.move(g, this.aim, dt, 16); if (this.rnd() < dt * 5) g.act(); return; }
    const c = { x: 0, y: 0 }; for (const b of all) { c.x += b.pos.x / all.length; c.y += b.pos.y / all.length; } if (v.chord.count >= (s === 'big' ? 3 : 2) && v.will!.ready >= 1) { if (this.press(g, dt, s === 'slow' ? 0.4 : s === 'good' ? 0.14 : 0.22)) return; } else this.wait = 0;
    const lead = s === 'good' ? 0.35 : s === 'slow' ? 0 : 0.2, burn = v.blaze > 0.1; this.move(g, burn ? { x: c.x + (c.x - h.x), y: c.y + (c.y - h.y) } : { x: h.x + v.head.vel.x * lead, y: h.y + v.head.vel.y * lead }, dt, s === 'slow' ? 10 : 18);
  }
  private press(g: Game, dt: number, lag: number) { if ((this.wait += dt) < lag) return false; this.wait = 0; g.act(); return true; }
  private move(g: Game, to: Vec, dt: number, sp: number) {
    const w = g.view.well, h = g.view.head.pos; if (w && g.view.act < 5) { // round the dark sun, never through it
      const e = w.r + (this.style === 'slow' ? 0.55 : 0.75), wx = w.pos.x - h.x, wy = w.pos.y - h.y, D = Math.hypot(wx, wy) || 1, tx = to.x - h.x, ty = to.y - h.y, T = Math.hypot(tx, ty) || 1, along = (wx * tx + wy * ty) / T, off = (wx * ty - wy * tx) / T;
      if (along > 0 && along < T + e && Math.abs(off) < e) { const side = off > 0 ? 1 : -1, a = Math.atan2(wy, wx) + side * Math.asin(Math.min(1, e / Math.max(D, e))) , l = Math.max(1.4, Math.min(T, Math.sqrt(Math.max(0.5, D * D - e * e)))); to = { x: h.x + Math.cos(a) * l, y: h.y + Math.sin(a) * l }; }
    }
    const d = dist(to, this.p), k = Math.min(1, (sp * dt) / (d || 1)); this.p.x += (to.x - this.p.x) * k; this.p.y += (to.y - this.p.y) * k; g.setTarget(this.p.x, this.p.y); }
}
