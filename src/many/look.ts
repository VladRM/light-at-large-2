/** Bench for the eye: made-up views, stepped by hand, so that every picture can be repeated. */
import { Bot, type Style } from './bot';
import { Game } from './game';
import { Renderer } from './Renderer';
import { type Body, type GameEvent, type Kind, type Vec, type View } from './types';
const q = new URLSearchParams(location.search);
const renderer = new Renderer(document.getElementById('stage') as HTMLCanvasElement, { dpr: Number(q.get('dpr') ?? 1), adaptive: false });
renderer.resize(innerWidth, innerHeight);
let rs = 7; const rnd = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
let id = 1, view!: View, script: ((dt: number) => void) | null = null;
const emit = (e: GameEvent) => renderer.onEvent(e);
const body = (kind: Kind, x: number, y: number, hue = rnd()): Body => ({ id: id++, kind, pos: { x, y }, vel: { x: 0, y: 0 }, hue, born: 1, stun: 0, held: false, falling: -1, tell: 0, aim: { x: 1, y: 0 }, dart: false });
const blank = (): View => ({ phase: 'play', time: 0, phaseT: 0, slow: 1, movement: 1, got: 0, goal: 4, me: 0, bodies: [], hollows: [], stars: [], ring: { r: 1.5, count: 0, target: -1, ready: false, want: 3, trapped: false }, target: { x: 0, y: 0 }, petals: 3, safe: 0, chain: 0, leaps: 0, perfect: 0, wave: 0, left: 4, danger: 0, one: 0 });
const STARS = () => [[-6, 3.2, 3, 0.55], [-2.6, 2.4, 5, 0.9], [1.5, 3.6, 4, 0.12], [5.6, 2.2, 8, 0.72], [6.8, -2.6, 3, 0.35], [0.6, -3.7, 6, 0.02]].map(([x, y, n, hue]) => ({ pos: { x: x!, y: y! }, n: n!, hue: hue!, age: 20 }));
/** `near` in your ring, `far` outside; everybody comes for you */
const scene = (near = 4, far = 8, hue = 0.58, extra = true) => {
  rs = 7; id = 1; view = blank(); const me = body('kin', -0.6, -0.2, hue); view.me = me.id; view.bodies.push(me); view.stars = STARS();
  for (let i = 0; i < near; i++) { const a = i * 2.4 + 0.4; view.bodies.push(body('kin', me.pos.x + Math.cos(a) * (0.9 + 0.5 * rnd()), me.pos.y + Math.sin(a) * (0.95 + 0.4 * rnd()), (hue + 0.13 * (i + 1)) % 1)); }
  for (let i = 0; i < far; i++) { const a = i * 2.4 + 1; view.bodies.push(body('kin', me.pos.x + Math.cos(a) * (3 + 3.6 * rnd()), me.pos.y + Math.sin(a) * (2.3 + 1.7 * rnd()))); }
  if (extra) { view.bodies.push(body('heavy', 4.6, 1.2)); const s = body('swift', -6.4, -2.4); s.tell = 0.7; view.bodies.push(s, body('sleeper', 3.4, -2.9), body('swift', 6.6, -0.6)); }
  script = (dt) => {
    const g = dt * view.slow; view.time += g; view.phaseT += dt; const m = view.bodies.find((b) => b.id === view.me)!; const t = view.time; const mv = { x: Math.cos(t * 0.8) * 1.5, y: Math.sin(t * 1.1) * 1.1 }; m.vel = mv; m.pos.x += mv.x * g; m.pos.y += mv.y * g;
    let c = 0, best = 99; view.ring.target = -1; for (const b of view.bodies) { if (b === m || b.falling >= 0) continue; const dx = m.pos.x - b.pos.x, dy = m.pos.y - b.pos.y, l = Math.hypot(dx, dy); const s = b.kind === 'sleeper' ? 0.15 : b.kind === 'heavy' ? 0.7 : b.tell > 0 ? 0 : 1.7 * Math.min(1, Math.max(0, l - 0.85)); b.vel = { x: (dx / l) * s, y: (dy / l) * s }; b.pos.x += b.vel.x * g; b.pos.y += b.vel.y * g; if (b.tell > 0) b.aim = { x: dx / l, y: dy / l }; b.held = l < view.ring.r; if (b.held) c++; else if (l < best && b.kind === 'kin') { best = l; view.ring.target = b.id; } }
    if (c > view.ring.count) emit({ type: 'enter', count: c, ready: c >= view.ring.want }); view.ring.count = c; view.ring.ready = c >= 3 && view.ring.target >= 0; for (const h of view.hollows) h.age += g;
    for (const s of view.stars) s.age += dt; for (const h of view.hollows) { for (const b of view.bodies) if (b.falling === h.id) { const k = h.age / h.life, dx = h.pos.x - b.pos.x, dy = h.pos.y - b.pos.y, l = Math.hypot(dx, dy) || 1, sp = 2 + 13 * k * k; b.vel = { x: (dx / l) * sp - (dy / l) * sp * 0.75, y: (dy / l) * sp + (dx / l) * sp * 0.75 }; b.pos.x += b.vel.x * g; b.pos.y += b.vel.y * g; if (l < 0.22 || k > 0.93) { b.falling = -2; h.caught++; emit({ type: 'catch', pos: { ...h.pos }, hollow: h.id, n: h.caught, hue: b.hue }); } }
      if (h.state === 0 && h.age >= h.life) { h.state = h.caught >= 1 ? 1 : 2; if (h.state === 1) { emit({ type: 'star', pos: { ...h.pos }, n: h.caught, hue: h.hue, chain: 1, clear: false, perfect: false }); view.stars.push({ pos: { ...h.pos }, n: h.caught, hue: h.hue, age: 0 }); } else emit({ type: 'fail', pos: { ...h.pos }, n: h.caught }); } }
    view.bodies = view.bodies.filter((b) => b.falling !== -2); view.hollows = view.hollows.filter((h) => h.age < h.life + 0.05);
  };
};
const leap = (life = 0.85) => {
  const m = view.bodies.find((b) => b.id === view.me)!, t = view.bodies.find((b) => b.id === view.ring.target)!; let held = 0; const h = { id: id++, pos: { ...m.pos }, r: view.ring.r, age: 0, life, caught: 0, hue: m.hue, state: 0 as const };
  for (const b of view.bodies) if (b.held) { b.falling = h.id; b.held = false; held++; } view.bodies.splice(view.bodies.indexOf(m), 1); view.me = t.id; t.held = false; view.hollows.push(h); view.ring.count = 0;
  emit({ type: 'leap', from: { ...h.pos }, to: { ...t.pos }, hue: t.hue, kind: t.kind, held, close: 0.4 });
};
const title = () => { view = blank(); view.phase = 'title'; script = null; };
const frame = (dt = 1 / 60) => { script?.(dt); renderer.render(view, dt); };
const step = (s: number) => { for (let i = 0, n = Math.round(s * 60); i < n; i++) frame(); };
const finale = (one: number) => { scene(0, 1, 0.58, false); view.movement = 5; step(0.4); script = null; const p: Vec = { ...view.bodies[0]!.pos }; emit({ type: 'touch', pos: p }); for (let k = 0; k < one; k += 1 / 240) { view.one = k; frame(); } view.one = one; if (one >= 1) { view.phase = 'end'; step(2); } };
/** the real game, flown by the bot */
const real = (from = 1, style: Style = 'patient', seed = 5) => { const g = new Game(from, seed), b = new Bot(style, seed); lastEvent = null; g.on((e) => { renderer.onEvent(e); lastEvent = e; if (e.type === 'star') big = e.n; }); view = g.view; script = (dt) => { b.update(g, dt); g.update(dt); view = g.view; }; };
let lastEvent: GameEvent | null = null, big = 0;
const until = (f: (e: GameEvent | null, v: View, big: number) => boolean, max = 60) => { let t = 0; big = 0; while (t < max && !f(lastEvent, view, big)) { frame(); t += 1 / 60; } return +t.toFixed(2); };
const cost = (n = 90) => { const gl = renderer.gl.getContext() as WebGL2RenderingContext, px = new Uint8Array(4), wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); step(0.1); wait(); let cpu = 0; const a = performance.now(); for (let i = 0; i < n; i++) { const c = performance.now(); frame(); cpu += performance.now() - c; } wait(); return { ms: +((performance.now() - a) / n).toFixed(2), cpu: +(cpu / n).toFixed(2), size: `${renderer.gl.domElement.width}x${renderer.gl.domElement.height}` }; };
scene();
Object.assign(window, { look: { real, until, scene, leap, title, step, frame, emit, finale, cost, body, renderer, get view() { return view; } }, ready: true });
if (q.has('live')) { let last = performance.now(); const loop = (n: number) => { frame(Math.min(0.05, (n - last) / 1000)); last = n; requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
