import { FIELD, SIZE, type Body, type GameEvent, type Hollow, type Kind, type Vec, type View } from './types.ts';

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);

/** Everything there is to tune. */
export const FEEL = {
  /** how fast you fly, and how wide a hollow you leave, as each kind */
  you: { kin: { speed: 6.4, ring: 2.0 }, heavy: { speed: 4.6, ring: 3.0 }, swift: { speed: 9.5, ring: 1.6 }, sleeper: { speed: 6.4, ring: 2.0 } } as Record<Kind, { speed: number; ring: number }>,
  grip: 13,              // how firmly you follow the pointer
  daring: 0.35,          // how much wider the ring grows when they almost touch you
  hollow: 0.5,           // seconds it stays open
  arrive: 0.5,           // seconds of safety in a new body
  breath: { slow: 0.28, time: 0.8, refill: 0.22 },   // time holds its breath when somebody is about to touch you
  flick: 30,             // units per second: a faster pointer is aiming
};
/** Groups of hunters, met one after the other. k kin, h heavy, s swift. A group is over when nobody is left but you. */
interface Move { waves: string[]; speed: number; text: string }
export const MOVES: Move[] = [
  { waves: ['kk', 'kkk'], speed: 2.5, text: 'They hunt the one you are.' },
  { waves: ['kkkk', 'kkkkkk'], speed: 2.8, text: 'From now on every leap costs a petal.' },
  { waves: ['kkkkh', 'kkkkkh'], speed: 3.0, text: 'The slow one leaves a wider ring.' },
  { waves: ['kkkks', 'kkkkks'], speed: 3.1, text: 'The quick one aims, then flies.' },
  { waves: ['kkkkkhs', 'kkkkkkhs'], speed: 3.3, text: 'All of you, now.' },
  { waves: [], speed: 1.7, text: 'One left.' },
];
export const LAST = MOVES.length - 1;

interface Mind { pace: number; flank: number; timer: number; rest: number; wander: number }
interface Pit { inside: Set<number>; next: number; kind: Kind }

export class Game {
  readonly view: View;
  paused = false;
  private subs: ((e: GameEvent) => void)[] = [];
  private minds = new Map<number, Mind>();
  private pits = new Map<number, Pit>();
  private ids = 1; private seed: number; private acc = 0;
  private spawnIn = 0; private waveT = 0; private breath = FEEL.breath.time; private hush = 0;
  private near = 0; private wasCount = 0; private lesson = 0; private next = -1; private waveIn = 0; private spent = 0; private mercy = 0; private shut = 0; private queue: Kind[] = []; private swaps = 0; private said = new Set<string>();
  private lines: { at: number; text: string; hold: number }[] = [];

  constructor(private startAt = 0, seed = 1) {
    this.seed = seed * 7919 + 11;
    this.view = { phase: 'title', time: 0, phaseT: 0, slow: 1, movement: startAt, wave: 0, got: 0, goal: 1, left: 0, me: -1, bodies: [], hollows: [], stars: [], ring: { r: 2, count: 0, target: -1, ready: false, want: 0, trapped: false }, target: { x: 0, y: 0 }, petals: 3, safe: 0, chain: 0, leaps: 0, perfect: 0, danger: 0, one: 0 };
    this.title();
  }
  on(f: (e: GameEvent) => void) { this.subs.push(f); }
  private emit(e: GameEvent) { for (const f of this.subs) f(e); }
  private rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  get you(): Body { return this.view.bodies.find((b) => b.id === this.view.me)!; }
  private say(text: string, hold = 3.4, wait = 0) { this.lines.push({ at: this.view.time + wait, text, hold }); }
  private once(text: string, hold?: number, wait?: number) { if (!this.said.has(text)) { this.said.add(text); this.say(text, hold, wait); } }

  // ---------------------------------------------------------------- phases
  private title() {
    const v = this.view; this.phase('title'); v.bodies = []; v.hollows = []; v.stars = []; v.one = 0; v.leaps = 0; v.perfect = 0; v.wave = 0; v.left = 0; this.queue = []; this.mercy = 0; v.ring.want = 0; v.ring.trapped = false; v.chain = 0; v.petals = 3; v.movement = this.startAt; v.got = 0;
    this.minds.clear(); this.pits.clear(); this.lines = []; this.said.clear(); this.next = -1; this.swaps = 0;
    this.paused = false; v.slow = 1; v.danger = 0; v.safe = 0; v.ring.r = 2; v.ring.count = 0; v.ring.target = -1; v.ring.ready = false; this.hush = 0; this.near = 0; this.breath = FEEL.breath.time;
    v.me = this.add('kin', 0, 0, 1).id; this.you.hue = 0.12;
    for (let i = 0; i < 7; i++) this.add('kin', Math.cos((i / 7) * 6.283) * 2.05, Math.sin((i / 7) * 6.283) * 2.05, 1);
  }
  private phase(p: View['phase']) { this.view.phase = p; this.view.phaseT = 0; this.emit({ type: 'phase', phase: p }); }
  private movement(i: number) {
    const v = this.view, m = MOVES[i]!; v.movement = i; v.phaseT = 0; this.emit({ type: 'movement', index: i }); this.once(m.text, i === 0 ? 3 : 3.8, 0.4);
    if (i < LAST) { this.waveIn = 0; this.wave(); return; }
    this.queue = []; v.left = 1; this.next = -1; const y = this.you.pos, b = this.add('kin', y.x > 0 ? -FIELD.x : FIELD.x, y.y > 0 ? -2.5 : 2.5, 0); b.hue = (this.you.hue + 0.5) % 1;
  }
  /** a new group comes, or the same one again */
  private wave() {
    const v = this.view, w = MOVES[v.movement]!.waves[this.waveIn]!; v.got = 0; v.goal = w.length; this.next = -1; this.lesson = 0; this.spent = 0; this.spawnIn = 0.5; this.waveT = 0;
    if (v.petals < 3) { v.petals = 3; this.emit({ type: 'heal' }); }
    this.queue = [...w].map((c) => (c === 'h' ? 'heavy' : c === 's' ? 'swift' : 'kin')); v.left = w.length; this.emit({ type: 'wave', index: v.wave, count: w.length });
    if (v.movement === 0 && this.waveIn === 0) { // one is near and one is far: the first thing to see
      this.queue = []; const y = this.you.pos, s = y.x > 0 ? -1 : 1; const a = this.add('kin', y.x + s * 5, clamp(y.y - 1.2, -4, 4)), b = this.add('kin', clamp(y.x - s * 8.4, -8.6, 8.6), clamp(y.y + 2.6, -4, 4));
      this.minds.get(a.id)!.pace = 1.15; this.minds.get(b.id)!.pace = 0.55; this.minds.get(a.id)!.flank = this.minds.get(b.id)!.flank = 0;
    }
    if (v.movement === 0 && this.waveIn === 1) this.once('Three now. Leave one outside.', 4, 0.4);
    if (v.movement === 1 && this.waveIn === 1) this.once('Gold: one leap takes them all.', 4, 0.3);
  }
  private down() { this.mercy = Math.min(0.32, this.mercy + 0.08); this.phase('down'); this.once('It is still you. Again.', 2.4, 0.1); }

  // ---------------------------------------------------------------- what the player does
  setTarget(x: number, y: number) { const t = this.view.target; t.x = clamp(x, -FIELD.x, FIELD.x); t.y = clamp(y, -FIELD.y, FIELD.y); }
  /** where you fly. A flick of the wrist towards a far body is aiming, not steering: it must not drag you through the pack. */
  private steer: Vec = { x: 0, y: 0 }; private was: Vec = { x: 0, y: 0 }; private flick = 0; private flicked = 0;
  private wrist(real: number) {
    const t = this.view.target, sp = dist(t, this.was) / real; this.was.x = t.x; this.was.y = t.y;
    this.flick += (Math.min(sp, 400) - this.flick) * (1 - Math.exp(-real * 28));
    if (this.flick > FEEL.flick && this.flicked < 0.3) this.flicked += real; else { if (this.flick < FEEL.flick) this.flicked = 0; this.steer.x = t.x; this.steer.y = t.y; }
  }
  pause(on = !this.paused) { if (this.view.phase === 'title') on = false; if (on !== this.paused) { this.paused = on; this.emit({ type: 'pause', on }); } }
  again() { this.title(); }
  /** back to the start of this movement */
  retry() { const v = this.view; if ((v.phase !== 'play' && v.phase !== 'down') || this.next >= 0 || v.one > 0) return; this.clear(); v.petals = 3; if (v.phase === 'down') this.phase('play'); if (v.movement === LAST) this.movement(LAST); else this.wave(); }
  private clear() { const v = this.view, y = this.you; v.bodies = [y]; this.queue = []; v.hollows = []; this.pits.clear(); y.stun = 0; v.safe = 1.4; v.chain = 0; this.breath = FEEL.breath.time; }

  act() {
    const v = this.view; if (this.paused) return;
    if (v.phase === 'title') {
      const y = this.you; y.vel.x = y.vel.y = 0;
      for (const b of v.bodies) if (b !== y) { this.minds.delete(b.id); } v.bodies = [y]; v.safe = 1; this.phase('play');
      if (this.startAt > 0) for (let i = 1; i < this.startAt; i++) this.said.add(MOVES[i]!.text);
      this.movement(this.startAt); return;
    }
    if (v.phase !== 'play' || v.one > 0) return;
    this.pick();
    const to = v.bodies.find((b) => b.id === v.ring.target); if (!to) return;
    this.leap(to);
  }

  private leap(to: Body) {
    const v = this.view, y = this.you, from = { ...y.pos }, r = v.ring.r, close = this.near;
    this.emit({ type: 'leap', from, to: { ...to.pos }, hue: to.hue, kind: to.kind, held: v.ring.count, close }); v.leaps++; this.spent++;
    v.me = to.id; to.held = false; to.tell = 0; to.dart = false; to.stun = 0; to.born = 1; v.safe = FEEL.arrive; this.wasCount = 0;
    if (to.kind === 'sleeper') to.kind = 'kin';
    if (v.movement === LAST) { // nobody else is left: you only change places
      y.stun = 0.9; this.minds.get(y.id)!.flank = 0; if (++this.swaps === 1) this.once('It is you, either way.', 3); else if (this.swaps === 2) this.once('Stop running.', 5); return;
    }
    if (v.movement > 0) v.petals--;
    v.bodies.splice(v.bodies.indexOf(y), 1);
    const h: Hollow = { id: this.ids++, pos: from, r, age: 0, life: FEEL.hollow, caught: 0, hue: y.hue, state: 0 }; v.hollows.push(h);
    const pit: Pit = { inside: new Set(), next: 0.09, kind: y.kind }; this.pits.set(h.id, pit);
    for (const b of v.bodies) if (b !== to && b.falling < 0 && this.prey(b) && dist(b.pos, from) < r) pit.inside.add(b.id);
    this.fall(h, pit); this.hush = 0.05; this.flicked = 0; this.flick = 0; this.steer.x = this.view.target.x; this.steer.y = this.view.target.y;
  }
  private prey(b: Body) { return b.kind !== 'sleeper' && b.born > 0.5; }
  private fall(h: Hollow, pit: Pit) { for (const id of pit.inside) { const b = this.view.bodies.find((q) => q.id === id); if (b) { b.falling = h.id; b.held = false; b.tell = 0; b.dart = false; } } }

  // ---------------------------------------------------------------- bodies
  private add(kind: Kind, x: number, y: number, born = 0): Body {
    const b: Body = { id: this.ids++, kind, pos: { x, y }, vel: { x: 0, y: 0 }, hue: this.rnd(), born, stun: 0, held: false, falling: -1, tell: 0, aim: { x: 1, y: 0 }, dart: false };
    this.view.bodies.push(b); this.minds.set(b.id, { pace: 0.62 + this.rnd() * 0.66, flank: (this.rnd() - 0.5) * 2, timer: 1.2 + this.rnd() * 1.6, rest: 0, wander: this.rnd() * 6.28 });
    return b;
  }
  private spawn(dt: number) {
    if (!this.queue.length || (this.spawnIn -= dt) > 0) return; const kind = this.queue.shift()!; this.spawnIn = 0.22;
    let p = { x: 0, y: 0 }; const y = this.you.pos;
    for (let i = 0; i < 12; i++) { // from the edge, never next to you
      const a = this.rnd() * 2 - 1, side = this.rnd();
      p = side < 0.32 ? { x: -FIELD.x - 0.3, y: a * FIELD.y } : side < 0.64 ? { x: FIELD.x + 0.3, y: a * FIELD.y } : { x: a * FIELD.x, y: (side < 0.82 ? 1 : -1) * (FIELD.y + 0.3) };
      if (dist(p, y) > 4.5) break;
    }
    const b = this.add(kind, p.x, p.y); this.emit({ type: 'spawn', pos: { ...b.pos }, kind });
  }

  private hunt(b: Body, dt: number) {
    const v = this.view, m = MOVES[v.movement]!, k = this.minds.get(b.id)!, y = this.you; k.wander += dt * (0.6 + 0.3 * k.flank);
    let sp = m.speed * (1 - this.mercy) * k.pace * (v.movement < LAST ? 1 + 0.45 * clamp((this.waveT - 6) / 30) : 1), ac = 9, ax = 0, ay = 0;
    const dx = y.pos.x - b.pos.x, dy = y.pos.y - b.pos.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    if (b.kind === 'sleeper') { sp = 0.55; ac = 2; ax = Math.cos(k.wander); ay = Math.sin(k.wander * 0.8); if (Math.abs(b.pos.x) > 7.5) ax = -Math.sign(b.pos.x); if (Math.abs(b.pos.y) > 4) ay = -Math.sign(b.pos.y); if (d < 3.6) { sp = 2.6; ac = 7; const t = b.pos.x * uy - b.pos.y * ux > 0 ? 1 : -1; const wall = Math.abs(b.pos.x) > 7 || Math.abs(b.pos.y) > 3.7 ? 1.4 : 0; ax -= ux * 2 + uy * t * wall; ay -= uy * 2 - ux * t * wall; } }
    else {
      if (b.kind === 'heavy') { sp *= 0.66; ac = 4.5; }
      if (v.movement === 0 && d < 1.2) sp = Math.min(sp, 1.2);
      // some come straight, some cut you off, some come round the side; near you everybody comes straight
      const wide = clamp((d - 1.6) / 4), lead = 0.35 * Math.abs(k.flank) * wide; const tx = dx + y.vel.x * lead, ty = dy + y.vel.y * lead, tl = Math.hypot(tx, ty) || 1, side = k.flank * 0.75 * wide;
      ax = tx / tl - (ty / tl) * side; ay = ty / tl + (tx / tl) * side;
      if (b.kind === 'swift') {
        k.timer -= dt;
        if (b.dart) { if (k.timer <= 0) { b.dart = false; k.rest = 2.1; k.timer = 1.6 + this.rnd() * 1.2; } else { b.vel.x = b.aim.x * 13; b.vel.y = b.aim.y * 13; b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; return; } }
        else if (b.tell > 0) {
          b.tell = Math.min(1, b.tell + dt / 0.8); if (b.tell < 0.7) { b.aim.x = ux; b.aim.y = uy; } ax = ay = 0; sp = 0; ac = 14;
          if (b.tell >= 1) { b.tell = 0; b.dart = true; k.timer = 0.5; this.emit({ type: 'dart', pos: { ...b.pos } }); return; }
        } else if (k.rest > 0) { k.rest -= dt; sp *= 0.35; }
        else { if (d < 3.2) { ax -= ux * 1.6; ay -= uy * 1.6; } if (k.timer <= 0 && b.born >= 1 && d < 8) { b.tell = 0.01; this.emit({ type: 'tell', pos: { ...b.pos } }); } }
      }
      for (const o of v.bodies) { // a pack, not a point
        if (o === b || o === y || o.falling >= 0) continue; const ox = b.pos.x - o.pos.x, oy = b.pos.y - o.pos.y, q = Math.hypot(ox, oy) || 0.01, w = SIZE[b.kind] + SIZE[o.kind] + 0.34; if (q < w) { const f = (1 - q / w) * 3.6; ax += (ox / q) * f; ay += (oy / q) * f; }
      }
    }
    if (b.stun > 0) { b.stun -= dt; const f = Math.exp(-dt * 3.2); b.vel.x *= f; b.vel.y *= f; }
    else { const l = Math.max(1, Math.hypot(ax, ay)), wx = (ax / l) * sp, wy = (ay / l) * sp, ex = wx - b.vel.x, ey = wy - b.vel.y, e = Math.hypot(ex, ey), s = Math.min(1, (ac * dt) / (e || 1)); b.vel.x += ex * s; b.vel.y += ey * s; }
    for (const h of v.hollows) if (h.state === 0) { const hx = h.pos.x - b.pos.x, hy = h.pos.y - b.pos.y, q = Math.hypot(hx, hy) || 1; if (q < h.r * 1.7) { const f = (1 - q / (h.r * 1.7)) * 26 * dt; b.vel.x += (hx / q) * f; b.vel.y += (hy / q) * f; } }
    b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt;
  }
  private shock(p: Vec, reach: number, k: number, stun: number) {
    for (const b of this.view.bodies) { if (b.id === this.view.me || b.falling >= 0) continue; const dx = b.pos.x - p.x, dy = b.pos.y - p.y, d = Math.hypot(dx, dy) || 1; if (d < reach) { const f = k * (1.15 - d / reach); b.vel.x = (dx / d) * f; b.vel.y = (dy / d) * f; b.stun = Math.max(b.stun, stun); b.tell = 0; b.dart = false; } }
  }

  // ---------------------------------------------------------------- hollows
  private collapse(dt: number) {
    const v = this.view;
    for (const h of v.hollows) {
      h.age += dt; if (h.state !== 0) continue; const pit = this.pits.get(h.id)!;
      for (const b of v.bodies) if (b.id !== v.me && b.falling < 0 && this.prey(b) && !pit.inside.has(b.id) && dist(b.pos, h.pos) < h.r * 0.8) { pit.inside.add(b.id); this.fall(h, pit); }
      const falling = v.bodies.filter((b) => b.falling === h.id).sort((a, b) => dist(a.pos, h.pos) - dist(b.pos, h.pos));
      for (const b of falling) { // in, and round
        const dx = h.pos.x - b.pos.x, dy = h.pos.y - b.pos.y, d = Math.hypot(dx, dy) || 0.01, sp = 3 + 34 * h.age + 0, sw = 0.75;
        b.vel.x = ((dx - dy * sw) / d) * sp; b.vel.y = ((dy + dx * sw) / d) * sp; const s = Math.min(1, d / (sp * dt + 1e-6)); b.pos.x += b.vel.x * dt * s; b.pos.y += b.vel.y * dt * s;
      }
      if (falling.length && h.age >= pit.next) {
        const b = falling[0]!, last = h.age > h.life; if (dist(b.pos, h.pos) < 0.7 || last) {
          v.bodies.splice(v.bodies.indexOf(b), 1); this.minds.delete(b.id); h.caught++; h.hue = b.hue; pit.next = h.age + Math.max(0.02, 0.055 - h.caught * 0.003);
          this.emit({ type: 'catch', pos: { ...h.pos }, hollow: h.id, n: h.caught, hue: b.hue });
        }
      }
      if (h.age >= h.life && !falling.length) {
        if (h.caught > 0) this.star(h, pit); else {
          h.state = 2; h.age = 0; this.emit({ type: 'fail', pos: { ...h.pos }, n: pit.inside.size }); v.chain = 0;
          const b = this.add(pit.kind === 'sleeper' ? 'kin' : pit.kind, h.pos.x, h.pos.y, 1); b.hue = h.hue; b.stun = 0.7; this.once('You left nobody behind but yourself.', 3.4); this.settle(false);
        }
      }
    }
    v.hollows = v.hollows.filter((h) => h.state === 0 || h.age < 1.6 || (this.pits.delete(h.id), false));
  }
  private star(h: Hollow, pit: Pit) {
    const v = this.view, n = h.caught; h.state = 1; h.age = 0; v.stars.push({ pos: { ...h.pos }, n, hue: h.hue, age: 0 }); void pit;
    const clear = this.hunters() === 0 && !v.bodies.some((b) => b.falling >= 0) && !v.hollows.some((o) => o !== h && o.state === 0), perfect = clear && this.spent === 1 && v.goal > 2; if (perfect) v.perfect++;
    v.chain = perfect ? 5 : clear ? 3 : 1;
    this.emit({ type: 'star', pos: { ...h.pos }, n, hue: h.hue, chain: v.chain, clear, perfect });
    this.hush = clear ? 0.12 : 0.06; if (!clear) this.shock(h.pos, 3.2, 6, 0.4); this.settle(clear);
  }
  private hunters() { const v = this.view; return this.queue.length + v.bodies.reduce((s, b) => s + (b.id !== v.me && b.falling < 0 ? 1 : 0), 0); }
  /** what a leap has led to */
  private settle(clear: boolean) {
    const v = this.view; v.left = this.hunters(); v.got = Math.max(0, v.goal - v.left);
    if (clear) { v.wave++; this.mercy = 0; this.next = v.movement === 0 ? 2.6 : 1.5; if (v.movement === 0 && this.waveIn === 0) this.once('It was light all along.', 2.4, 0.2); return; }
    if (v.hollows.some((h) => h.state === 0)) return; // the last one to close decides
    if (v.petals <= 0) { this.down(); return; }
    if (v.petals === 1) this.once('One petal left. Wait for gold.', 3.4);
    if (v.left === 1) { this.once('One left alone calls the others.', 3.6); this.queue.push('kin', 'kin'); this.spawnIn = 0.4; v.left = 3; v.goal += 2; }
  }

  // ---------------------------------------------------------------- aim and ring
  private pick() {
    const v = this.view, y = this.you, g = FEEL.you[y.kind]; let gap = 9, n = 0;
    for (const b of v.bodies) if (b !== y && b.falling < 0 && this.prey(b) && b.stun <= 0) gap = Math.min(gap, dist(b.pos, y.pos) - SIZE[b.kind] - SIZE[y.kind]);
    this.near = clamp((1.3 - gap) / 1.1);
    v.ring.r = v.ring.r + (g.ring * (1 + FEEL.daring * this.near) - v.ring.r) * 0.12;
    const last = v.movement === LAST; let best = -1, bd = 1e9;
    for (const b of v.bodies) {
      if (b === y) { b.held = false; continue; } if (b.falling >= 0) continue; const d = dist(b.pos, y.pos); b.held = !last && this.prey(b) && d < v.ring.r; if (b.held) { n++; continue; }
      if (b.born < 0.5 || Math.abs(b.pos.x) > FIELD.x || Math.abs(b.pos.y) > FIELD.y || (d < v.ring.r && !last)) continue; const q = dist(b.pos, v.target); if (q < bd) { bd = q; best = b.id; }
    }
    if (n > this.wasCount && v.phase === 'play') { this.emit({ type: 'enter', count: n, ready: n > 0 && n === this.hunters() - 1 }); }
    this.wasCount = n; const all = this.hunters(), free = v.hollows.some((h) => h.state === 0); v.ring.want = Math.max(1, all - 1); v.ring.trapped = !last && all > 0 && n === all && !free;
    v.ring.count = n; v.ring.target = v.petals > 0 || last ? best : -1; v.ring.ready = best >= 0 && n > 0 && n === all - 1 && !free;
  }

  // ---------------------------------------------------------------- time
  update(dt: number) { if (this.paused) return; this.acc += Math.min(dt, 0.1); while (this.acc >= 1 / 120) { this.acc -= 1 / 120; this.step(1 / 120); } }
  private step(real: number) {
    const v = this.view; v.time += real; v.phaseT += real;
    for (const s of v.stars) s.age += real;
    if (this.lines.length && v.time >= this.lines[0]!.at) { const l = this.lines.shift()!; this.emit({ type: 'text', text: l.text, hold: l.hold }); if (this.lines[0]) this.lines[0].at = Math.max(this.lines[0].at, v.time + Math.min(l.hold, 2.6)); }
    if (v.phase === 'title') {
      v.bodies.forEach((b) => { if (b.id === v.me) return; const a = Math.atan2(b.pos.y, b.pos.x) + real * 0.22, r = 2.05 + 0.1 * Math.sin(v.time * 0.7 + b.id * 2); b.vel.x = -Math.sin(a) * 0.8; b.vel.y = Math.cos(a) * 0.8; b.pos.x = Math.cos(a) * r; b.pos.y = Math.sin(a) * r; });
      return;
    }
    const y = this.you;
    if (v.one > 0) { v.one = Math.min(1, v.one + real / 7); const f = Math.exp(-real * 1.2); y.pos.x *= f; y.pos.y *= f; v.slow = 1; if (v.one >= 1 && v.phase !== 'end') { this.phase('end'); this.say('There was only ever one of you.', 6, 0.6); } return; }
    if (v.phase === 'end') return;
    if (v.phase === 'down') { v.slow += (0.12 - v.slow) * real * 6; this.collapse(real); if (v.phaseT > 1.7) this.retry(); }

    // how fast time runs
    let want = 1;
    if (v.phase === 'play') {
      let soon = false; for (const b of v.bodies) { if (b === y || b.kind === 'sleeper' || b.falling >= 0 || b.stun > 0 || b.born < 1) continue; const dx = y.pos.x - b.pos.x, dy = y.pos.y - b.pos.y, d = Math.hypot(dx, dy) || 1, gap = d - SIZE[b.kind] - SIZE[y.kind], c = ((b.vel.x - y.vel.x) * dx + (b.vel.y - y.vel.y) * dy) / d; if (gap < 0.12 || (c > 0.5 && gap / c < 0.2)) soon = true; }
      this.shut = v.ring.trapped ? this.shut + real : 0; if (this.shut > 0.7) this.once('All inside: no way out. Fly, until one is left behind.', 4);
      if (soon && v.safe <= 0 && this.breath > 0 && v.movement !== LAST) { want = FEEL.breath.slow; this.breath -= real; } else if (!soon) this.breath = Math.min(FEEL.breath.time, this.breath + FEEL.breath.refill * real);
      if (v.movement === 0 && this.lesson < 2) { // the one thing to learn: time waits until you have done it
        const gap = Math.min(9, ...v.bodies.filter((b) => b !== y).map((b) => dist(b.pos, y.pos)));
        if (v.ring.ready && (gap < 1.6 || this.lesson === 1)) { want = 0.03; if (this.lesson === 0) { this.lesson = 1; this.lines = []; this.say(this.waveIn === 0 ? 'Click the other one. Become it.' : 'Now become the last one.', 60); } } else if (this.lesson === 1) this.lesson = 2;
      }
    }
    this.waveT += real * v.slow; if (this.hush > 0) { this.hush -= real; want = 0.08; v.slow = Math.min(v.slow, 0.15); }
    v.slow += (want - v.slow) * (1 - Math.exp(-real * (want < v.slow ? 30 : 11)));
    const dt = real * v.slow; if (v.phase === 'down') return;

    // you
    this.wrist(real);
    const g = FEEL.you[y.kind], tx = (this.steer.x - y.pos.x) * 7, ty = (this.steer.y - y.pos.y) * 7, tl = Math.hypot(tx, ty), c = tl > g.speed ? g.speed / tl : 1, k = 1 - Math.exp(-dt * FEEL.grip);
    y.vel.x += (tx * c - y.vel.x) * k; y.vel.y += (ty * c - y.vel.y) * k; y.pos.x = clamp(y.pos.x + y.vel.x * dt, -FIELD.x, FIELD.x); y.pos.y = clamp(y.pos.y + y.vel.y * dt, -FIELD.y, FIELD.y);
    v.safe = Math.max(0, v.safe - dt);

    for (const b of [...v.bodies]) { b.born = Math.min(1, b.born + dt / 0.7); if (b !== y && b.falling < 0) this.hunt(b, dt); }
    this.collapse(dt); if ((v.phase as string) !== 'play') return; this.spawn(dt); this.pick(); v.danger += (this.near - v.danger) * Math.min(1, real * 8);

    // touched
    for (const b of v.bodies) {
      if (b === y || b.kind === 'sleeper' || b.falling >= 0 || b.born < 1 || b.stun > 0 || v.safe > 0) continue;
      if (dist(b.pos, y.pos) > (SIZE[b.kind] + SIZE[y.kind]) * 0.82) continue;
      if (v.movement === LAST) { v.one = 1e-4; this.lines = []; this.emit({ type: 'touch', pos: { x: (b.pos.x + y.pos.x) / 2, y: (b.pos.y + y.pos.y) / 2 } }); v.bodies = [y]; v.ring.target = -1; v.ring.count = 0; return; }
      v.petals = Math.max(v.movement === 0 ? 1 : 0, v.petals - 1); v.safe = 1.3; v.chain = 0; this.emit({ type: 'hurt', pos: { ...y.pos }, petals: v.petals }); this.shock(y.pos, 5, 11, 1); this.breath = FEEL.breath.time;
      if (v.petals <= 0) { this.down(); return; } break;
    }
    if (v.movement === LAST && v.phaseT > 0 && this.swaps === 0) { this.once('There is nobody else to become.', 3.2, 3.5); this.once('Stop running.', 6, 9); }
    if (this.next >= 0 && !v.hollows.some((h) => h.state === 0) && (this.next -= real) < 0) { if (++this.waveIn < MOVES[v.movement]!.waves.length) this.wave(); else this.movement(v.movement + 1); }
  }
}
