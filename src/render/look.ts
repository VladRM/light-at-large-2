/** Bench for the eye: the real game flown by the bot, stepped by hand, so that every picture can be repeated. */
import { Bot } from '../core/bot';
import { Game } from '../core/game';
import { ROUND, type Seed, type SeedKind, type SeedView, type View } from '../core/types';
import { Renderer } from './Renderer';

const q = new URLSearchParams(location.search);
const canvas = document.getElementById('stage') as HTMLCanvasElement;
const renderer = new Renderer(canvas, { dpr: Number(q.get('dpr') ?? 1), adaptive: false, dust: Number(q.get('dust') ?? 288) });
renderer.resize(innerWidth, innerHeight);
addEventListener('resize', () => renderer.resize(innerWidth, innerHeight));

let game!: Game, bot!: Bot, board: View | null = null, script: ((dt: number) => void) | null = null, force: Partial<View> | null = null;
const start = (chamber: number, skill: 'ok' | 'perfect' | 'clumsy' = 'ok', seed = 7) => {
  game = new Game(chamber); bot = new Bot(skill, seed); board = null; script = null; force = null; game.on((e) => renderer.onEvent(e)); if (chamber >= 0) game.click();
};
const frame = (dt: number) => {
  if (board) { board.time += dt; script?.(dt); renderer.render(board, dt); return; }
  const p = bot.update(game.view, dt); const v = game.view;
  game.setTarget(p.x + (game.sim.hold ? Math.sin(v.time * 1.1) * 2.4 : 0), p.y + (game.sim.hold ? Math.sin(v.time * 1.7) * 1.4 : 0));
  if (v.phase === 'finale' && v.tilt === 0) game.setTarget(Math.cos(v.time * 0.9) * 5.2, Math.sin(v.time * 1.31) * 3.3); 
  game.update(dt); if (force) Object.assign(v, force); renderer.render(v, dt);
};
const step = (seconds: number, fps = 60) => { const n = Math.round(seconds * fps); for (let i = 0; i < n; i++) frame(1 / fps); };
/** run until the condition holds (at most `max` seconds); returns the seconds it took */
const until = (cond: (v: View) => boolean, max = 200, fps = 60) => { let t = 0; while (t < max && !cond(board ?? game.view)) { frame(1 / fps); t += 1 / fps; } return t; };
/** all seed states side by side: rows are kinds, columns are moments */
const seedBoard = () => {
  const mk = (kind: SeedKind, id: number, x: number, y: number, rose: boolean, o: Partial<SeedView>): SeedView => {
    const path = kind === 'arc' ? [{ x, y }, { x: x + 0.7, y: y + 0.45 }, { x: x + 1.5, y: y + 0.2 }] : [{ x, y }];
    const seed: Seed = { id, kind, beat: 8, span: 4, path, note: 0, rose };
    return { seed, pos: { x, y }, approach: 0.5, open: false, rungBy: null, rungAge: -1, owner: null, ride: 0, missedAge: -1, ...o };
  };
  const cols: Partial<SeedView>[] = [{ approach: 0.3 }, { approach: 0.7 }, { approach: 0.95 }, { approach: 1, open: true }, { approach: 1, rungBy: -2, rungAge: 0.08 }, { approach: 1, rungBy: -2, rungAge: 2 }, { approach: 0.7, owner: 1 }, { approach: 1, missedAge: 0.4 }];
  const seeds: SeedView[] = []; let id = 0;
  (['spark', 'spark', 'arc', 'knot'] as SeedKind[]).forEach((k, r) => cols.forEach((c, i) => seeds.push(mk(k, id++, -8 + i * 2.28, 3.8 - r * 2.5, r === 1, c))));
  board = { ...game.view, phase: 'play', chamber: 2, seeds, lights: [], threads: [], lives: [], tilt: 0, beat: 7, done: 3, total: 9 } as View;
};
/** the verbs on made-up data: you leap from star to star, off an echo, and a thread sweeps through a flock */
const demo = (chamber = 1, flow = -1) => {
  let id = 500; const N = 11, stars: SeedView[] = [], shades: SeedView[] = [];
  const mk = (kind: SeedKind, x: number, y: number, o: Partial<SeedView> = {}): SeedView => ({ seed: { id: id++, kind, beat: 0, span: 16, path: [{ x, y }], note: 0 }, pos: { x, y }, approach: 1, open: true, rungBy: null, rungAge: -1, owner: null, ride: 0, missedAge: -1, ...o });
  for (let i = 0; i < N; i++) { const a = 2.9 - i * 0.47; stars.push(mk('star', Math.cos(a) * (5.4 + (i % 2) * 0.9), Math.sin(a) * 3.3)); }
  for (let i = 0; i < 9; i++) stars.push(mk('star', -7.6 + i * 0.75, -4.1 + 0.4 * Math.sin(i), { owner: i % 2 }));
  for (let i = 0; i < 6; i++) shades.push(mk('shade', 2.4 + (i % 3) * 1.25, -0.8 - Math.floor(i / 3) * 1.5 + (i % 3) * 0.25));
  const light = (hue: number, x: number, y: number) => ({ pos: { x, y }, vel: { x: 0, y: 0 }, hue, alpha: 1, focus: hue < -1 ? 1 : 0.8, leap: 0, daze: 0 });
  const e = light(0, 7.4, 0.8), y = light(-2, -7.2, 0.2); let t = 0, next = 0.5, k = 0, fly = -1; const from = { x: 0, y: 0 }, to = { x: 0, y: 0 };
  board = { ...game.view, phase: 'play', chamber, seeds: [...stars, ...shades, mk('spark', -6.6, -1.9, { approach: 0.6, open: false })], lights: [e, y], threads: [], lives: [], allLives: [], tilt: 0, unfold: 0, galaxy: 0, far: 0, rewind: 0, beat: 3, done: 3, total: 9, aim: null, charge: 1, chain: 0, flow: 0, layer: 0, tag: null, reversed: false, phaseT: 0 } as View; const v = board;
  const emit = (q: Parameters<typeof renderer.onEvent>[0]) => renderer.onEvent(q);
  script = (dt) => {
    t += dt; v.beat = (t * 1.6) % 16; for (const s of v.seeds) { if (s.rungAge >= 0) s.rungAge += dt; if (s.seed.kind === 'shade') { s.pos.x = s.seed.path[0]!.x + 0.35 * Math.sin(t * 0.9 + s.seed.id); s.pos.y = s.seed.path[0]!.y + 0.5 * Math.sin(t * 0.7 + s.seed.id * 2); } }
    e.pos.x = 7.4 + 0.3 * Math.sin(t * 2); e.pos.y = 0.8 + 0.5 * Math.sin(t * 1.7); v.charge = Math.min(1, v.charge + dt * 2.2); v.flow = flow >= 0 ? flow : Math.min(1, k / 9); y.leap = Math.max(0, y.leap - dt * 6); y.daze = Math.max(0, y.daze - dt * 2);
    const s = stars[k]; v.aim = k === N ? { pos: e.pos, seed: null, light: 0 } : s && fly < 0 ? { pos: s.pos, seed: s.seed.id, light: null } : null;
    if (fly < 0 && t > next && k <= N) { fly = 0; from.x = y.pos.x; from.y = y.pos.y; const p = k === N ? e.pos : s!.pos; to.x = p.x; to.y = p.y; y.leap = 1; v.charge = 0.3; emit({ type: 'leap', from: { ...from }, to: { ...to }, hit: true, offSelf: false }); }
    if (fly >= 0) { fly = Math.min(1, fly + dt / 0.11); y.vel.x = (to.x - from.x) / 0.11; y.vel.y = (to.y - from.y) / 0.11; y.pos.x = from.x + (to.x - from.x) * fly; y.pos.y = from.y + (to.y - from.y) * fly;
      if (fly >= 1) { fly = -1; next = t + 0.3; v.charge = 1; y.vel.x *= 0.05; y.vel.y *= 0.05; if (s) { s.rungBy = -2; s.rungAge = 0; v.chain++; emit({ type: 'star', seed: s.seed, pos: s.pos, hue: -2, beat: v.beat, echo: false, chain: v.chain }); } k++;
        if (k === N + 1) { from.x = y.pos.x; from.y = y.pos.y; y.pos.x = 1.2; y.pos.y = -3.9; emit({ type: 'leap', from: { ...from }, to: { ...y.pos }, hit: true, offSelf: true }); v.threads = [{ a: 0, b: 1, energy: 0.2 }]; y.leap = 1; next = t + 0.35; k = 99; } } }
    else if (k < 99) { y.pos.x += y.vel.x * dt; y.pos.y += y.vel.y * dt; y.vel.x *= 0.94; y.vel.y *= 0.94; }
    else if (t > next) { // the sweep
      y.pos.x = Math.max(-2.2, y.pos.x - dt * 3); y.pos.y = Math.min(3.6, y.pos.y + dt * 9);
      for (const q of shades) if (q.rungBy === null) { const ax = y.pos.x, ay = y.pos.y, bx = e.pos.x - ax, by = e.pos.y - ay; if (bx * (q.pos.y - ay) - by * (q.pos.x - ax) < 0) { q.rungBy = -2; q.rungAge = 0; emit({ type: 'cut', seed: q.seed, pos: { ...q.pos }, echo: false }); } }
    }
  };
};
/** milliseconds per frame, GPU included: draw n frames, then wait for the last pixel */
const cost = (n = 120) => {
  const gl = renderer.gl.getContext() as WebGL2RenderingContext, px = new Uint8Array(4);
  const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  step(0.2); wait(); let cpu = 0; const a = performance.now();
  for (let i = 0; i < n; i++) { const c = performance.now(); frame(1 / 60); cpu += performance.now() - c; } wait();
  return { ms: +((performance.now() - a) / n).toFixed(2), cpu: +(cpu / n).toFixed(2), size: `${renderer.gl.domElement.width}x${renderer.gl.domElement.height}` };
};
const snap = async () => { const b = await renderer.snapshot(); const r = new FileReader(); return new Promise<string>((k) => { r.onload = () => k(r.result as string); r.readAsDataURL(b); }); };
start(0);
Object.assign(window, { look: { start, step, until, seedBoard, demo, emit: (e: Parameters<typeof renderer.onEvent>[0]) => renderer.onEvent(e), cost, snap, renderer, frame, ROUND, set force(f: Partial<View> | null) { force = f; }, get view() { return board ?? game.view; }, get game() { return game; } }, ready: true });
if (q.has('live')) { let last = performance.now(); start(Number(q.get('live')) || 0); const loop = (n: number) => { frame(Math.min(0.05, (n - last) / 1000)); last = n; requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
