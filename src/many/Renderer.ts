import * as THREE from 'three';
import { HITS, clamp, damp, frameUniforms, rt, smooth } from '../render/util';
import { FIELD, SIZE, type Body, type GameEvent, type Kind, type RendererLike, type Vec, type View } from './types';
import { Bodies, You } from './render/Bodies';
import { B, Bursts, HOLD, Hollows } from './render/Burst';
import { Heaven } from './render/Heaven';
import { Lines } from './render/Lines';
import { Motes } from './render/Motes';
import { Post } from './render/Post';
import { Ring } from './render/Ring';
import { Sky } from './render/Sky';
import { ROWS_MAX, Trails } from './render/Trails';
import { GOLD, WARM, hue3, mix3, type RGB } from './render/batch';

const FOV = 32, TAN = Math.tan((FOV / 2) * (Math.PI / 180)), AIR = 0.6;
const MAX_PIXELS = 2560 * 1440 * 1.15;
const KIND: Record<Kind, number> = { kin: 0, heavy: 1, swift: 2, sleeper: 3 };
const RED: RGB = [1, 0.42, 0.12], COLD: RGB = [0.6, 0.76, 1];

export interface RendererOptions { dpr?: number; adaptive?: boolean }
/** what the eye remembers of a body */
interface Mem { row: number; light: number; fall: number; held: number; near: number; dx: number; dy: number; sp: number; seed: number; show: number; seen: boolean; b: Body }
interface Pit { r0: number; seed: number; show: number; seen: boolean; warm: number; c: RGB }

export class Renderer implements RendererLike {
  readonly gl: THREE.WebGLRenderer; readonly frame = frameUniforms();
  readonly stats = { dpr: 1, scale: 1 };
  private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(FOV, 1.78, 0.1, 400); private flat = new THREE.PerspectiveCamera(FOV, 1.78, 0.1, 400);
  private type: THREE.TextureDataType; private hdr: THREE.WebGLRenderTarget; private sky: Sky; private post: Post;
  private bodies: Bodies; private you: You; private trails: Trails; private lines: Lines; private leaps: Lines; private ring: Ring; private hollows: Hollows; private bursts: Bursts; private heaven: Heaven; private motes: Motes | null = null;
  private w = 1280; private h = 720; private dpr = 1; private scale = 1; private adaptive: boolean; private lost = false; private ready = false;
  private frames = 0; private ema = 16; private slowN = 0; private triedAt = 0;
  private mem = new Map<number, Mem>(); private free: number[] = Array.from({ length: ROWS_MAX }, (_, i) => ROWS_MAX - 1 - i); private pits = new Map<number, Pit>();
  private hitI = 0; private sx = 0; private sy = 0; private svx = 0; private svy = 0; private kick = 0; private camK = 0; private camV = 0; private roll = 0; private rollV = 0;
  private world: RGB = hue3(0.1); private hue = 0.1; private hurt = 9; private hold = 9; private holdAt: Vec = { x: 0, y: 0 }; private flash = 0; private dip = 0;
  private later: { t: number; f: () => void }[] = []; private streaks: { a: Vec; b: Vec; t: number; c: RGB }[] = [];
  private ringR = 0.3; private fill = 0; private count = 0; private rdy = 0; private ringShow = 0; private aimId = -1; private pop = 1; private aimShow = 0; private aim = { x: 0, y: 0, r: 0.3 };
  private danger = 0; private slowK = 0; private lx = 0; private ly = 0; private petals = 3; private blink = 0; private one = 0; private last: View | null = null; private mePos: Vec = { x: 0, y: 0 };
  private ray = new THREE.Vector3(); private origin = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, opt: RendererOptions = {}) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    const gl = this.gl; gl.autoClear = false; gl.setPixelRatio(1); gl.debug.checkShaderErrors = import.meta.env?.DEV ?? false;
    const ctx = gl.getContext() as WebGL2RenderingContext; const full = !!ctx.getExtension('EXT_color_buffer_float'), half = full || !!ctx.getExtension('EXT_color_buffer_half_float'); ctx.getExtension('OES_texture_float_linear');
    this.type = half ? THREE.HalfFloatType : THREE.UnsignedByteType; this.adaptive = opt.adaptive ?? true; this.dpr = opt.dpr ?? Math.min(globalThis.devicePixelRatio || 1, 2); this.hdr = rt(4, 4, this.type);
    const f = this.frame; this.sky = new Sky(f, this.type); this.post = new Post(this.type); const s = this.sky.u; s.uLens.value.set(0, 0, 1e-6, 0); s.uSeed.value = 5.31; s.uNeb.value = 0.85; s.uStars.value = 0.62; s.uTrails.value = 0; this.sky.arcs.visible = false;
    this.heaven = new Heaven(f, 3); this.lines = new Lines(f, 5); this.trails = new Trails(f, 6); this.hollows = new Hollows(f, 7); this.ring = new Ring(f, 8); this.bodies = new Bodies(f, 9); this.leaps = new Lines(f, 10, 8); this.you = new You(f, 10); this.bursts = new Bursts(f, 14);
    if (full) { this.motes = new Motes(f, 4, THREE.FloatType); this.scene.add(this.motes.mesh); this.motes.u.uSuck.value = s.uSuck.value; }
    this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.sky.group, this.heaven.group, this.lines.mesh, this.trails.mesh, this.hollows.mesh, this.ring.group, this.bodies.mesh, this.leaps.mesh, this.you.mesh, this.bursts.group);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.ready = false; this.motes?.reset(); });
    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
  }

  // ------------------------------------------------------------------ size
  resize(w: number, h: number): void { this.w = Math.max(1, w); this.h = Math.max(1, h); this.layout(); }
  private layout(): void {
    let d = this.dpr * this.scale; const p = this.w * this.h * d * d; if (p > MAX_PIXELS) d *= Math.sqrt(MAX_PIXELS / p);
    const W = Math.max(2, Math.round(this.w * d)), H = Math.max(2, Math.round(this.h * d)); this.gl.setSize(W, H, false); this.stats.dpr = d; this.stats.scale = this.scale;
    this.hdr.setSize(W, H); this.sky.resize(W, H); this.post.resize(W, H); const a = W / H, D = Math.max((FIELD.y + AIR) / TAN, (FIELD.x + AIR) / (TAN * a)), span = D * TAN, F = this.frame;
    for (const c of [this.cam, this.flat]) { c.aspect = a; c.position.set(0, 0, D); c.updateProjectionMatrix(); c.updateMatrixWorld(); }
    F.uDist.value = D; F.uHalf.value.set(W / 2, H / 2); F.uUnit.value = (2 * (FIELD.y + AIR)) / 1080; F.uPx.value = (H / (2 * span)) * F.uUnit.value; this.sky.u.uSpan.value.set(span * a, span); this.heaven.u.uSpan.value.set(span * a, span);
  }
  toField(px: number, py: number): Vec {
    this.ray.set((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(this.flat); this.origin.copy(this.flat.position); this.ray.sub(this.origin); const t = -this.origin.z / this.ray.z; return { x: this.origin.x + this.ray.x * t, y: this.origin.y + this.ray.y * t };
  }
  toScreen(p: Vec): Vec { this.ray.set(p.x, p.y, 0).project(this.flat); return { x: (this.ray.x * 0.5 + 0.5) * this.w, y: (0.5 - this.ray.y * 0.5) * this.h }; }

  // ------------------------------------------------------------------ events
  private wave(x: number, y: number, s: number): void { const i = this.hitI; this.hitI = (i + 1) % HITS; this.frame.uHits.value[i]!.set(x, y, 0, s); }
  private push(x: number, y: number, k: number): void { const l = Math.hypot(x, y) || 1; this.svx += (x / l) * k; this.svy += (y / l) * k; }
  onEvent(e: GameEvent): void {
    switch (e.type) {
      case 'leap': {
        const c = hue3(e.hue), dx = e.to.x - e.from.x, dy = e.to.y - e.from.y, near = 1 + 0.6 * clamp(e.held / 6);
        this.motes?.leap(e.from.x, e.from.y, e.to.x, e.to.y); this.motes?.u.uHot.value.set(...hue3(this.hue)); this.streaks.push({ a: { ...e.from }, b: { ...e.to }, t: 0, c }); this.push(dx, dy, 7 * near); this.rollV += -Math.sign(dx || 1) * 0.09; this.kick += 0.3;
        this.bursts.add(B.flash, e.to.x, e.to.y, c, 0.8, 0.7, 2.4); this.bursts.embers(e.to.x, e.to.y, c, 16, 2.6, 0.5); this.wave(e.to.x, e.to.y, 0.35); this.ringR = 0.15; this.rdy = 0; this.fill = 0; break;
      }
      case 'catch': { const c = hue3(e.hue), s = 0.55 + 0.05 * Math.min(e.n, 10); this.bursts.add(B.catch_, e.pos.x, e.pos.y, c, s, 0.6, 1.6); this.bursts.embers(e.pos.x, e.pos.y, c, 7 + e.n, 2.2, 0.45); this.kick -= 0.10 + 0.02 * e.n; break; }
      case 'star': {
        const c = hue3(e.hue), S = Math.pow((e.n + (e.perfect ? 4 : e.clear ? 1.5 : 0)) / 3.4, 0.72), p = { ...e.pos }; this.hold = 0; this.motes?.u.uHot.value.set(...c); this.holdAt = p;
        this.bursts.add(B.star, p.x, p.y, c, S, HOLD + 2.6, Math.min(4.6 * S, 13));
        this.bursts.embers(p.x, p.y, c, Math.min(34 + e.n * 9, 150), 3.4 + 1.1 * S, 1.5 + 0.35 * S, HOLD); if (e.perfect || e.n >= 6) this.bursts.embers(p.x, p.y, [1, 0.78, 0.45], Math.min(40 + e.n * 14, 150), 1.6 + S, 2.4, HOLD + 0.04, 0, 0.6);
        this.later.push({ t: HOLD, f: () => { this.wave(p.x, p.y, 0.8 + 0.9 * S); this.kick += 0.55 + 0.75 * S; this.flash = Math.max(this.flash, 0.28 * S); this.push(Math.random() - 0.5, Math.random() - 0.5, 1.6 * S); } }); if (S > 1.6) this.later.push({ t: HOLD + 0.13, f: () => this.wave(p.x, p.y, 1.1) }); break;
      }
      case 'fail': this.bursts.add(B.fail, e.pos.x, e.pos.y, [0.5, 0.53, 0.58], 1, 1.7, 1.9); this.bursts.embers(e.pos.x, e.pos.y, [0.32, 0.34, 0.38], 14, 1.2, 0.9, 0, 0.5); this.wave(e.pos.x, e.pos.y, 0.18); break;
      case 'hurt': { this.hurt = 0; const s = this.toScreen(e.pos); this.post.final.u.uHurt!.value.set(s.x / this.w, 1 - s.y / this.h, 0, 1); this.push(Math.random() - 0.5, Math.random() - 0.5, 9); this.kick += 0.5; this.bursts.add(B.hurt, e.pos.x, e.pos.y, RED, 1, 1.3, 4.2); this.bursts.embers(e.pos.x, e.pos.y, [1, 0.45, 0.2], 40, 4, 0.8); this.wave(e.pos.x, e.pos.y, 1); break; }
      case 'heal': this.bursts.add(B.flash, this.mePos.x, this.mePos.y, GOLD, 0.7, 0.8, 2.4); break;
      case 'enter': this.ring.u.uPing.value = 1; break;
      case 'dart': this.bursts.embers(e.pos.x, e.pos.y, RED, 14, 2.4, 0.45); break;
      case 'touch': this.bursts.add(B.flash, e.pos.x, e.pos.y, GOLD, 1.4, 1.4, 3.4); this.wave(e.pos.x, e.pos.y, 1.2); this.kick += 0.6; break;
      default: break;
    }
  }

  // ------------------------------------------------------------------ frame
  render(view: View, dt: number): void {
    if (this.lost) return; dt = clamp(dt, 0, 0.1); this.last = view; if (!this.ready) { this.ready = true; this.warm(); } this.adapt(dt);
    const F = this.frame, S = this.sky.u, slow = clamp(view.slow ?? 1), gt = dt * Math.max(slow, 0.12); F.uTime.value += dt; F.uFlow.value += dt * 1.6;
    for (const q of [...this.later]) if ((q.t -= dt) <= 0) { q.f(); this.later.splice(this.later.indexOf(q), 1); }
    for (let i = 0; i < HITS; i++) F.uHits.value[i]!.z += dt;
    const bodies = this.cast(view), me = bodies.find((b) => b.id === view.me) ?? null, play = view.phase === 'play', fin = view.phase === 'end' || view.one > 0; if (me) this.mePos = me.pos;
    this.one = fin ? Math.max(view.phase === 'end' ? 1 : view.one, 0) : damp(this.one, 0, 3, dt); if (this.one < 1e-3) this.one = 0; const o = this.one, fade = 1 - smooth(0.05, 0.45, o);
    this.lx = damp(this.lx, this.mePos.x * (1 - o), 1.6, dt); this.ly = damp(this.ly, this.mePos.y * (1 - o), 1.6, dt);

    // the world takes the colour of who you are
    const want = hue3(o > 0 ? 0.09 : me?.hue ?? this.hue, 0.8); this.hue = me?.hue ?? this.hue; this.world = mix3(this.world, want, 1 - Math.exp(-dt * 1.9)); const W = this.world, turn: RGB = [W[2] * 0.55 + W[0] * 0.25, W[0] * 0.18 + W[1] * 0.25, W[1] * 0.45 + W[2] * 0.6 + 0.15];
    S.uLeft.value.set(W[0], W[1], W[2]).multiplyScalar(0.17); S.uRight.value.set(turn[0], turn[1], turn[2]).multiplyScalar(0.17);
    this.dip = damp(this.dip, 1, 1.2, dt); S.uDim.value = this.dip * (1 - 0.6 * smooth(0.3, 1, o)); S.uPar.value.set(this.lx * 0.12, this.ly * 0.12); S.uOpenSky.value = view.phase === 'title' ? 0.1 : 0.6;

    this.lines.begin(); this.leaps.begin();
    this.pitfall(view, bodies, gt); this.crowd(view, bodies, me, dt, gt, fade); this.reach(view, bodies, me, dt, play, fade); this.stars(view, o, dt);
    this.streaks = this.streaks.filter((s) => s.t < 1); for (const s of this.streaks) { if (s === this.streaks[this.streaks.length - 1]) s.b = { ...this.mePos }; this.leaps.add(s.a.x, s.a.y, s.b.x, s.b.y, mix3(WARM, s.c, 0.25 + 0.6 * s.t), 7 * Math.exp(-s.t * 3.2), 0.035, 7 * (1 - 0.7 * s.t), 3, s.t); s.t += dt / 0.36; }
    this.lines.end(); this.leaps.end(); this.bursts.update(dt); this.lens(view, bodies);

    if (this.motes) { const m = this.motes.u; m.uTint.value.set(W[0], W[1], W[2]); m.uGain.value = 1 - 0.8 * smooth(0.2, 0.8, o); m.uMe.value.set(this.mePos.x, this.mePos.y, (me?.vel.x ?? 0) * fade, (me?.vel.y ?? 0) * fade); if (dt > 0) this.motes.step(this.gl, dt * (0.35 + 0.65 * slow)); }

    // camera: springs, and home again
    { const n = Math.max(1, Math.ceil(dt / 0.009)), h = dt / n; this.camV += this.kick * 9; this.kick = 0; for (let i = 0; i < n; i++) { this.svx += (-this.sx * 420 - this.svx * 27) * h; this.svy += (-this.sy * 420 - this.svy * 27) * h; this.sx += this.svx * h; this.sy += this.svy * h; this.camV += (-this.camK * 90 - this.camV * 11) * h; this.camK += this.camV * h; this.rollV += (-this.roll * 300 - this.rollV * 24) * h; this.roll += this.rollV * h; } }
    const c = this.cam, D = F.uDist.value; c.position.set(-this.sx, -this.sy, D * (1 - 0.045 * this.camK)); c.rotation.set(0, 0, this.roll); c.updateMatrixWorld(); F.uVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);

    const P = this.post.final.u; this.hurt += dt; P.uHurt!.value.z = this.hurt; this.danger = damp(this.danger, play ? clamp(view.danger) : 0, 5, dt); this.slowK = damp(this.slowK, play ? 1 - slow : 0, 12, dt); P.uDanger!.value = this.danger; P.uSlow!.value = this.slowK; this.bodies.u.uSharp.value = this.slowK;
    const hs = this.toScreen(this.holdAt); P.uHold!.value.set(hs.x / this.w, 1 - hs.y / this.h, this.hold < HOLD ? 1 : 0, 0); this.hold += dt; this.flash = damp(this.flash, 0, 7, dt); P.uExp!.value = 1 + this.flash; P.uTime!.value = F.uTime.value % 100;
    this.draw();
  }

  /** the bodies of the view; on a title without any, a circle of our own */
  private cast(v: View): Body[] {
    if (v.phase !== 'title' || v.bodies.length > 1) return v.bodies; const t = this.frame.uTime.value, mk = (id: number, x: number, y: number, vx: number, vy: number, hue: number): Body => ({ id, kind: 'kin', pos: { x, y }, vel: { x: vx, y: vy }, hue, born: 1, stun: 0, held: false, falling: -1, tell: 0, aim: { x: 1, y: 0 }, dart: false });
    const out = [v.bodies[0] ?? mk(v.me, 0, 0, 0, 0, 0.1)]; for (let i = 0; i < 9; i++) { const a = t * 0.16 + (i * Math.PI * 2) / 9; out.push(mk(-100 - i, Math.cos(a) * 3.1, Math.sin(a) * 1.9, -Math.sin(a) * 0.5, Math.cos(a) * 0.3, i / 9)); } return out;
  }

  private crowd(v: View, bodies: Body[], me: Body | null, dt: number, gt: number, fade: number): void {
    const T = this.trails, D = this.bodies.b, Y = this.you.b; T.begin(gt); D.begin(); Y.begin(); for (const m of this.mem.values()) m.seen = false;
    for (const b of bodies) {
      let m = this.mem.get(b.id); if (!m) { const row = this.free.pop(); if (row === undefined) continue; m = { row, light: b.id === v.me ? 1 : 0, fall: 0, held: 0, near: 0, dx: 0, dy: 1, sp: 0, seed: ((b.id * 0.618) % 1 + 1) % 1, show: 1, seen: true, b }; this.mem.set(b.id, m); T.reset(row, b.pos.x, b.pos.y, m.light); }
      m.seen = true; m.b = b; m.show = 1;
    }
    for (const [id, m] of this.mem) {
      const b = m.b; if (!m.seen) { m.show -= dt / 0.3; if (m.show <= 0) { this.mem.delete(id); this.free.push(m.row); continue; } }
      const mine = m.seen && b.id === v.me, falls = b.falling >= 0, r = SIZE[b.kind], c = hue3(b.hue), sp = Math.hypot(b.vel.x, b.vel.y);
      m.light = clamp(m.light + (mine ? dt : -dt) / 0.08); m.fall = damp(m.fall, falls ? 1 : 0, 14, dt); m.held = damp(m.held, b.held || falls ? 1 : 0, 11, dt); m.sp = damp(m.sp, sp, 12, dt);
      const ax = b.tell > 0 ? b.aim.x : b.vel.x, ay = b.tell > 0 ? b.aim.y : b.vel.y, al = Math.hypot(ax, ay); if (al > 0.05) { const k = 1 - Math.exp(-dt * 14); m.dx += (ax / al - m.dx) * k; m.dy += (ay / al - m.dy) * k; const l = Math.hypot(m.dx, m.dy) || 1; m.dx /= l; m.dy /= l; }
      const tx = me ? me.pos.x - b.pos.x : 0, ty = me ? me.pos.y - b.pos.y : 1, tl = Math.hypot(tx, ty) || 1; m.near = damp(m.near, mine || b.kind === 'sleeper' ? 0 : 1 - smooth(0.5, 2.6, tl), 8, dt);
      const show = m.show * fade, dark = (1 - m.light) * (b.kind === 'sleeper' ? 0 : 1);
      T.put(m.row, b.pos.x, b.pos.y, Math.max(m.light, m.fall * 2), r, show * b.born, dark, m.light > 0.5 ? WARM : c);
      if (m.light < 1 && m.seen) D.set(0, b.pos.x, b.pos.y, r * (1 - 0.45 * m.fall), KIND[b.kind]).set(1, m.dx, m.dy, clamp(m.sp / 8), m.held).set(2, c[0], c[1], c[2], b.born).set(3, clamp(b.stun * 2.5), m.near, b.dart ? 0.6 : b.tell, show * (1 - m.light) * (1 - 0.7 * m.fall)).set(4, tx / tl, ty / tl, 0, m.seed).next();
      if (m.light > 0) Y.set(0, b.pos.x, b.pos.y, r, m.light * m.show * fade).set(1, m.dx, m.dy, clamp(m.sp / 9), 0).set(2, c[0], c[1], c[2], KIND[b.kind]).next();
      if (!m.seen || mine) continue;
      if (b.held && me && fade > 0.5) this.lines.add(b.pos.x, b.pos.y, me.pos.x, me.pos.y, c, 0.55 * m.held, (m.seed - 0.5) * 0.35, 0.75, 0);
      if (b.tell > 0) { const k = b.tell, L = 9; this.lines.add(b.pos.x + b.aim.x * r * 2, b.pos.y + b.aim.y * r * 2, b.pos.x + b.aim.x * L, b.pos.y + b.aim.y * L, RED, (0.35 + 1.9 * k * k) * fade, 0, 0.6 + 3 * (1 - k) * (1 - k), 2); }
    }
    T.end(); D.end(this.bodies.mesh); Y.end(this.you.mesh);
    this.petals = damp(this.petals, v.phase === 'title' || this.one > 0 ? 0 : v.petals, 9, dt); this.blink = damp(this.blink, v.safe > 0 && v.phase === 'play' ? 1 : 0, 10, dt); this.you.u.uPetals.value = this.petals; this.you.u.uBlink.value = this.blink;
  }

  private pitfall(v: View, bodies: Body[], gt: number): void {
    const H = this.hollows.b; H.begin(); for (const p of this.pits.values()) p.seen = false; const K = this.sky.u.uSuck.value; let i = 0;
    for (const h of v.hollows) {
      let p = this.pits.get(h.id); if (!p) { p = { r0: Math.max(h.r, 0.6), seed: Math.random() * 50, show: 1, seen: true, warm: 0, c: hue3(h.hue) }; this.pits.set(h.id, p); } p.seen = true; p.r0 = Math.max(p.r0, h.r); if (h.state !== 0) p.show = 0;
      const k = clamp(h.life > 0 ? h.age / h.life : 1), R = p.r0 * (1 - 0.93 * Math.pow(k, 1.8)); p.warm = damp(p.warm, h.caught, 12, gt); const c = p.c = mix3(p.c, hue3(h.hue), 1 - Math.exp(-gt * 7));
      if (p.show > 0) { H.set(0, h.pos.x, h.pos.y, p.r0, k).set(1, c[0], c[1], c[2], p.warm).set(2, R, smooth(0, 0.08, k), p.seed, h.age).next(); if (i < 4) K[i++]!.set(h.pos.x, h.pos.y, p.r0 * (0.75 + 0.35 * k), smooth(0, 0.9, k)); }
    }
    for (; i < 4; i++) K[i]!.w = 0; for (const [id, p] of this.pits) if (!p.seen) this.pits.delete(id); H.end(this.hollows.mesh);
  }

  private reach(v: View, bodies: Body[], me: Body | null, dt: number, play: boolean, fade: number): void {
    const u = this.ring.u, on = play && !!me && v.ring.r > 0 && v.movement !== 5; this.ringShow = damp(this.ringShow, on ? 1 : 0, 8, dt); this.ringR = damp(this.ringR, Math.max(v.ring.r, 0.2), 13, dt); this.fill = damp(this.fill, Math.min(v.ring.count, v.ring.want), 15, dt); this.count = damp(this.count, v.ring.count, 15, dt); this.rdy = damp(this.rdy, on && v.ring.ready ? 1 : 0, 12, dt);
    u.uAt.value.set(this.mePos.x, this.mePos.y, this.ringR, this.ringShow * fade); u.uFill.value = this.fill; u.uCount.value = this.count; u.uWant.value = Math.max(1, v.ring.want); u.uTrap.value = damp(u.uTrap.value, on && v.ring.trapped ? 1 : 0, 10, dt); u.uReady.value = this.rdy; u.uPing.value = damp(u.uPing.value, 0, 6, dt);
    const t = on ? bodies.find((b) => b.id === v.ring.target) : undefined; if (t && t.id !== this.aimId) this.pop = 1; this.aimId = t?.id ?? -1; this.pop = damp(this.pop, 0, 13, dt); this.aimShow = damp(this.aimShow, t ? 1 : 0, 14, dt); if (t) this.aim = { x: t.pos.x, y: t.pos.y, r: SIZE[t.kind] * (t.kind === 'swift' ? 1.5 : 1) };
    u.uAim.value.set(this.aim.x, this.aim.y, this.aim.r, this.aimShow * fade); u.uPop.value = this.pop;
    if (t && me) { const dx = t.pos.x - me.pos.x, dy = t.pos.y - me.pos.y, l = Math.hypot(dx, dy) || 1, a = Math.min(this.ringR / l, 0.9), b = Math.max(1 - (this.aim.r * 1.7 + 0.1) / l, a); this.lines.add(me.pos.x + dx * a, me.pos.y + dy * a, me.pos.x + dx * b, me.pos.y + dy * b, mix3(COLD, GOLD, this.rdy), (0.30 + 0.5 * this.rdy) * this.aimShow * fade, dx > 0 ? 0.07 : -0.07, 0.85, 1); }
  }

  private stars(v: View, o: number, dt: number): void {
    const J = this.heaven.b; J.begin(); const n = v.stars.length, away = 1 - smooth(0.3, 0.9, o), cx = this.mePos.x * away, cy = this.mePos.y * away; let px = 0, py = 0, pa = 0, pc: RGB = WARM, got = 0;
    v.stars.forEach((s, i) => {
      const x0 = s.pos.x - this.lx * 0.05, y0 = s.pos.y - this.ly * 0.05, d0 = (0.35 * i) / Math.max(n, 1), e = smooth(d0, d0 + 0.4, o), k = 1 - e * e, a = e * 4.4, dx = (x0 - cx) * k, dy = (y0 - cy) * k, x = cx + dx * Math.cos(a) - dy * Math.sin(a), y = cy + dx * Math.sin(a) + dy * Math.cos(a), c = hue3(s.hue, 0.7);
      const birth = smooth(0.1, 0.6, s.age), glow = birth * (0.42 + 2.2 * Math.exp(-s.age * 1.5)) * (1 + 2.5 * e) * (1 - smooth(0.92, 1, e)) * (0.9 + 0.1 * Math.sin(this.frame.uTime.value * 1.7 + i * 2)), size = (0.036 + 0.0062 * Math.min(s.n, 14)) * (1 + 0.8 * Math.exp(-s.age * 2));
      J.set(0, x, y, size, 0).set(1, c[0], c[1], c[2], glow).next(); got += e / Math.max(n, 1); const al = smooth(0.5, 1.6, s.age) * (1 - smooth(0, 0.3, e)); if (i > 0) this.lines.add(px, py, x, y, mix3(mix3(pc, c, 0.5), COLD, 0.4), 0.13 * Math.min(al, pa) * (this.last!.movement === 5 ? 1 : 1 - smooth(2.5, 4, s.age)), 0, 0.6, 4); px = x; py = y; pa = al; pc = c;
    });
    J.end(this.heaven.jewels); this.heaven.open(o > 0); const u = this.heaven.u.uSun.value; u.set(cx, cy, smooth(0.48, 1, o), Math.max(smooth(0, 0.25, o) * 0.8, got) * smooth(0, 0.1, o)); void dt;
  }

  /** the nearest ten bend the sky */
  private lens(v: View, bodies: Body[]): void {
    const near = bodies.filter((b) => b.id !== v.me && b.kind !== 'sleeper' && b.falling < 0).map((b) => ({ b, d: Math.hypot(b.pos.x - this.mePos.x, b.pos.y - this.mePos.y) })).sort((a, b) => a.d - b.d); const U = this.sky.u.uBend.value;
    for (let i = 0; i < 10; i++) { const q = near[i]; if (!q) { U[i]!.z = 0; continue; } const r = SIZE[q.b.kind]; U[i]!.set(q.b.pos.x, q.b.pos.y, r * r * 2.1 * q.b.born * (1 - smooth(0.05, 0.4, this.one)), 0); }
  }

  private draw(): void { this.sky.update(this.gl); this.gl.setRenderTarget(this.hdr); this.gl.render(this.scene, this.cam); this.post.render(this.gl, this.hdr, null, this.hdr.width, this.hdr.height); }
  /** compile everything before the play, not during it */
  private warm(): void {
    const vis: [THREE.Object3D, boolean][] = []; this.scene.traverse((o) => { vis.push([o, o.visible]); o.visible = true; const g = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined; if (g?.isInstancedBufferGeometry && g.instanceCount === 0) g.instanceCount = 1; });
    this.draw(); for (const [o, v] of vis) o.visible = v;
  }
  /** lower the resolution only if that really makes the picture smoother */
  private adapt(dt: number): void {
    if (!this.adaptive || dt <= 0 || dt >= 0.1) return; this.ema += (dt * 1000 - this.ema) * 0.04; if (++this.frames < 180) return; if (this.ema > 19.5) this.slowN++; else this.slowN = 0;
    if (this.slowN > 75 && this.scale > 0.6) { if (this.triedAt > 0 && this.ema > this.triedAt * 0.93) { this.adaptive = false; this.scale = Math.min(1, this.scale / 0.82); this.layout(); return; } this.triedAt = this.ema; this.scale *= 0.82; this.slowN = 0; this.frames = 60; this.layout(); }
  }
}
