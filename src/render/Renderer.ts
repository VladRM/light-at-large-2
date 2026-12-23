import * as THREE from 'three';
import { BPM, FIELD, PUPIL, ROUND, type GameEvent, type RendererLike, type SeedView, type Vec, type View } from '../core/types';
import { Dust } from './Dust';
import { Fluid, MAX_STIR } from './Fluid';
import { Fx } from './Fx';
import { GAL_R, GAL_Z, LINE_LEN, Lives } from './Lives';
import { MOODS } from './mood';
import { Play } from './Play';
import { Post } from './Post';
import { Hole } from './Hole';
import { Seeds } from './Seeds';
import { Sky } from './Sky';
import { Threads } from './Threads';
import { Trails } from './Trails';
import { Web } from './Web';
import { HITS, clamp, damp, frameUniforms, rt, smooth, smoother } from './util';

const FOV = 32, TAN = Math.tan((FOV / 2) * (Math.PI / 180));
const AIR = 0.72;
const GAL_INC = 0.98, GAL_ROLL = 0.30, GAL_D = 59, FAR = 31; // the galaxy in the picture; how much further away the camera ends
const MAX_PIXELS = 2880 * 1620 * 1.2;
const HUES: [number, number, number][] = [[0.16, 1, 0.6], [0.08, 0.68, 1], [0.14, 0.32, 1], [0.4, 0.23, 1], [0.72, 0.22, 1]];
const hue3 = (h: number): [number, number, number] => (h < -1.5 ? [0.62, 0.86, 1] : h < -0.5 ? [1, 0.17, 0.36] : HUES[Math.round(h) % 5]!);
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);

export interface RendererOptions { dust?: number; dpr?: number; adaptive?: boolean }

export class Renderer implements RendererLike {
  readonly gl: THREE.WebGLRenderer;
  readonly frame = frameUniforms();
  /** what the picture costs right now; for debugging */
  readonly stats = { dpr: 1, dust: 0, scale: 1 };
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(FOV, 1.78, 0.1, 400);
  private flat = new THREE.PerspectiveCamera(FOV, 1.78, 0.1, 400);
  private hdr: THREE.WebGLRenderTarget; private type: THREE.TextureDataType;
  private sky: Sky; private fluid: Fluid; private dust: Dust | null = null; private hole: Hole; private web: Web; private trails: Trails;
  private threads: Threads; private seeds: Seeds; private lives: Lives; private fx: Fx; private play: Play; private warm01 = 0; private drift = 0; private hurt = 9; private sx = 0; private sy = 0; private svx = 0; private svy = 0; private post: Post;
  private w = 1280; private h = 720; private dpr = 1; private scale = 1; private adaptive: boolean;
  private slow = 0; private frames = 0; private ema = 16; private triedAt = 0;
  private hitI = 0; private hitLen = new Float32Array(HITS).fill(1);
  private pulse = 0; private swell = 0; private lastBeat = -1; private grow = 0; private kick = 0; private camK = 0; private camV = 0;
  private mood = 0; private dip = 1; private ready = false; private flow = 0; private dirn = 1;
  private lx = 0; private ly = 0; private zs = 0; private back = 0; private endAge = 0; private fall = 0; private old: THREE.WebGLRenderTarget; private was: View['phase'] = 'title'; private finale = 0; private tower = 0;
  private px = new Float32Array(64); private py = new Float32Array(64); private lastN = 0;
  private last: View | null = null; private lost = false; private figIn = 1;
  private rose = 0; private figBase = new THREE.Vector4(); private ray = new THREE.Vector3(); private origin = new THREE.Vector3();
  private q0 = new THREE.Quaternion(); private q1 = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private tq = new THREE.Quaternion();
  private tgt = new THREE.Vector3(); private v = new THREE.Vector3();
  private zOf = (i: number): number => (i * ROUND + this.beatS) * this.zs; private beatS = 0;

  constructor(canvas: HTMLCanvasElement, opt: RendererOptions = {}) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    const gl = this.gl; gl.autoClear = false; gl.setPixelRatio(1); gl.debug.checkShaderErrors = import.meta.env?.DEV ?? false;
    const ctx = gl.getContext() as WebGL2RenderingContext;
    const full = !!ctx.getExtension('EXT_color_buffer_float'); const half = full || !!ctx.getExtension('EXT_color_buffer_half_float');
    ctx.getExtension('OES_texture_float_linear');
    this.type = half ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.adaptive = opt.adaptive ?? true;
    this.dpr = opt.dpr ?? Math.min(globalThis.devicePixelRatio || 1, 2);
    this.hdr = rt(4, 4, this.type); this.old = rt(4, 4, this.type);
    const f = this.frame;
    this.sky = new Sky(f, this.type); this.fluid = new Fluid(f, this.type); this.hole = new Hole(f); this.web = new Web(f); this.trails = new Trails(f);
    this.threads = new Threads(f); this.seeds = new Seeds(f); this.lives = new Lives(f); this.fx = new Fx(f); this.play = new Play(f); this.sky.u.uBend.value = this.play.bends; this.post = new Post(this.type);
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.add(this.sky.group, this.web.group, this.hole.group, this.trails.group, this.threads.mesh, this.seeds.group, this.lives.mesh, this.lives.silk, this.lives.stars, this.lives.gas, this.fx.group, this.play.group);
    if (half) this.scene.add(this.fluid.smoke);
    if (full) { this.dust = new Dust(f, this.fluid, opt.dust ?? 288); this.scene.add(this.dust.mesh); this.stats.dust = this.dust.count; }
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.dust?.reset(); this.ready = false; });
    this.q2.setFromAxisAngle(X, (170 * Math.PI) / 180);
    { // the plane of the galaxy, chosen in the picture: leaning back, rolled a little
      const q = this.q2.clone().multiply(new THREE.Quaternion().setFromAxisAngle(Z, GAL_ROLL)).multiply(new THREE.Quaternion().setFromAxisAngle(X, -GAL_INC));
      this.lives.u.uPlane.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q)); this.web.u.uFrame.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(this.q2)); this.web.u.uOrigin.value.set(0, 0, GAL_Z);
    }
    this.applyMood(MOODS[0]!, 1, true);
    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
    this.pose(0, 0, 0, 0, 0, 0);
  }

  // ------------------------------------------------------------------ size
  resize(w: number, h: number): void {
    this.w = Math.max(1, w); this.h = Math.max(1, h); this.layout();
  }
  private layout(): void {
    let d = this.dpr * this.scale; const p = this.w * this.h * d * d; if (p > MAX_PIXELS) d *= Math.sqrt(MAX_PIXELS / p);
    const W = Math.max(2, Math.round(this.w * d)), H = Math.max(2, Math.round(this.h * d));
    this.gl.setSize(W, H, false); this.stats.dpr = d; this.stats.scale = this.scale;
    this.size(this.hdr, W, H);
  }
  private size(hdr: THREE.WebGLRenderTarget, W: number, H: number): void {
    hdr.setSize(W, H); this.sky.resize(W, H); this.post.resize(W, H);
    const a = W / H; for (const c of [this.cam, this.flat]) { c.aspect = a; c.updateProjectionMatrix(); }
    const D = Math.max((FIELD.y + AIR) / TAN, (FIELD.x + AIR) / (TAN * a)); this.frame.uDist.value = D;
    // the picture unit: a pixel of a 1080p frame that holds the field
    const span = D * TAN; this.frame.uHalf.value.set(W / 2, H / 2);
    this.frame.uPx.value = (H / 1080) * ((FIELD.y + AIR) / span); this.frame.uUnit.value = (2 * (FIELD.y + AIR)) / 1080;
    this.sky.u.uSpan.value.set(span * a, span);
  }

  toField(px: number, py: number): Vec {
    const c = this.flat; this.ray.set((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(c); this.origin.copy(c.position); this.ray.sub(this.origin);
    const t = -this.origin.z / this.ray.z; return { x: this.origin.x + this.ray.x * t, y: this.origin.y + this.ray.y * t };
  }

  toScreen(p: Vec): Vec {
    this.ray.set(p.x, p.y, 0).project(this.cam); return { x: (this.ray.x * 0.5 + 0.5) * this.w, y: (0.5 - this.ray.y * 0.5) * this.h };
  }

  // ------------------------------------------------------------------ events
  private hit(x: number, y: number, s: number, c: [number, number, number], shock = s): void {
    const i = this.hitI; this.hitI = (i + 1) % HITS;
    this.frame.uHits.value[i]!.set(x, y, 0, s); this.frame.uHitCol.value[i]!.set(c[0], c[1], c[2]); this.fx.u.uHitZ.value[i] = 0; void shock;
  }
  private later: { t: number; x: number; y: number; a: [number, number, number]; b: [number, number, number] } | null = null;
  /** you and your echo touch: both colours flash, at the moment the light arrives */
  private twin(dt: number): void {
    const l = this.later; if (!l || (l.t -= dt) > 0) return; this.later = null;
    this.hit(l.x, l.y, 0.8, l.a); this.hit(l.x, l.y, 0.32, l.b); this.play.burst(l, 18, 6, l.a, 2.2); this.play.burst(l, 12, 4, l.b, 2); this.swell = Math.max(this.swell, 0.7); this.kick += 0.35;
  }
  /** a push of the camera, gone in a tenth of a second */
  private push(x: number, y: number, k: number): void { const l = Math.hypot(x, y) || 1; this.svx += (x / l) * k; this.svy += (y / l) * k; }
  onEvent(e: GameEvent): void {
    this.play.onEvent(e, this.last, hue3);
    switch (e.type) {
      case 'leap': {
        const you: [number, number, number] = [0.62, 0.86, 1], dx = e.to.x - e.from.x, dy = e.to.y - e.from.y, rose = this.rose > 0.5; if (rose) { you[1] = 0.4; you[2] = 0.55; you[0] = 1; }
        let c0 = you, at = e.from; if (e.offSelf && this.last) { let m = 1.6; for (const l of this.last.lights.slice(0, -1)) for (const p of [e.from, e.to]) { const d = Math.hypot(l.pos.x - p.x, l.pos.y - p.y); if (d < m) { m = d; c0 = hue3(l.hue); at = p; } } }
        this.play.streak(e.from, e.to, c0, you, e.offSelf ? 1.5 : e.hit ? 1.1 : 0.6); this.dust?.leap(e.from.x, e.from.y, e.to.x, e.to.y); this.push(dx, dy, e.offSelf ? 4.2 : e.hit ? 2.6 : 1.1);
        if (e.offSelf) { // two lights at once
          this.later = { t: at === e.to ? 0.1 : 0, x: at.x, y: at.y, a: c0, b: you }; if (at !== e.to) this.twin(0);
        }
        break;
      }
      case 'star': if (!e.echo) { this.hit(e.pos.x, e.pos.y, 0.14, e.seed.rose ? [1, 0.3, 0.46] : [1, 0.68, 0.28]); this.swell = Math.max(this.swell, 0.16); } break;
      case 'cut': this.threads.cut(this.play.nearest(e.pos, this.last)); this.hit(e.pos.x, e.pos.y, e.echo ? 0.12 : 0.34, [1, 0.64, 0.24]); if (!e.echo) { this.swell = Math.max(this.swell, 0.8); this.kick += 0.32; } break;
      case 'hurt': { this.hurt = 0; const s = this.toScreen(e.pos); this.post.final.u.uHurt!.value.set(s.x / this.w, 1 - s.y / this.h, 0, 1); this.push(Math.random() - 0.5, Math.random() - 0.5, 4); break; }
      case 'layer': this.fx.u.uLayerAge.value = 0; this.swell = Math.max(this.swell, 1); this.kick += 0.6; break;
      case 'ring': {
        if (e.echo && this.last?.phase === 'finale') { this.swell = Math.max(this.swell, 0.22); break; } // there the rosette itself answers
        const knot = e.seed.kind === 'knot'; const c: [number, number, number] = knot ? [0.62, 0.6, 1] : e.seed.rose ? [1, 0.25, 0.42] : e.echo ? hue3(e.hue) : [1, 0.66, 0.24];
        this.hit(e.pos.x, e.pos.y, e.echo ? 0.2 : knot ? 0.5 : 1, c); this.swell = Math.max(this.swell, e.echo ? 0.2 : 1); this.kick += e.echo ? 0.15 : 0.55; break;
      }
      case 'ride': this.hit(e.pos.x, e.pos.y, e.echo ? 0.05 : 0.12, e.seed.rose ? [1, 0.25, 0.42] : [1, 0.66, 0.24]); this.swell = Math.max(this.swell, 0.2); break;
      case 'mote': this.hit(e.pos.x, e.pos.y, 0.1, [0.55, 0.85, 1]); break;
      case 'round': this.fx.u.uRoundAge.value = 0; break;
      case 'complete': this.hit(0, 0, 1.1, [0.8, 0.9, 1]); this.swell = 1.4; this.kick += 0.8; break;
      case 'chamber': break;
      default: break;
    }
  }

  // ------------------------------------------------------------------ mood
  private applyMood(m: (typeof MOODS)[number], k: number, snap: boolean): void {
    const s = this.sky.u, p = this.hole.u;
    const v3 = (u: { value: THREE.Vector3 }, a: number[], f = k) => { u.value.x += (a[0]! - u.value.x) * f; u.value.y += (a[1]! - u.value.y) * f; u.value.z += (a[2]! - u.value.z) * f; };
    v3(s.uLeft, m.left); v3(s.uRight, m.right); v3(p.uTintL, m.irisL); v3(p.uTintR, m.irisR);
    s.uNeb.value += (m.neb - s.uNeb.value) * k; s.uStars.value += (m.stars - s.uStars.value) * k; s.uTrails.value += (m.trails - s.uTrails.value) * k;
    if (this.dust) { const d = this.dust.u; d.uGain.value += (m.dust - d.uGain.value) * k; v3(d.uLeft, m.irisL); v3(d.uRight, m.irisR); }
    if (snap) { v3(s.uLeft, m.left, 1); v3(s.uRight, m.right, 1); s.uNeb.value = m.neb; s.uMirror.value = m.mirror; s.uSeed.value = MOODS.indexOf(m) * 5.31; s.uPole.value.set(m.pole[0]!, m.pole[1]!); this.figBase.set(m.fig[0]!, m.fig[1]!, m.fig[2]!, m.fig[3]!); this.dust?.u.uFig.value.copy(this.figBase); }
  }

  // ------------------------------------------------------------------ camera
  /** T tilt, U unfold, G galaxy, A far: 0..1, already eased */
  private pose(T: number, U: number, G: number, A: number, az: number, H: number, fin = false): void {
    const t = this.frame.uTime.value, D = this.frame.uDist.value, c = this.cam, f = this.flat;
    // a breath, and a little parallax towards where you are
    const bx = Math.sin(t * 0.21) * 0.05 + this.lx * 0.026, by = Math.sin(t * 0.17 + 1.3) * 0.04 + this.ly * 0.026;
    const dz = Math.sin(t * 0.26) * 0.05 - this.camK * 0.16;
    this.q0.setFromAxisAngle(X, -by / D).multiply(this.tq.setFromAxisAngle(this.v.set(0, 1, 0), bx / D));
    f.quaternion.copy(this.q0); f.position.set(0, 0, D + dz).applyQuaternion(this.q0); f.updateMatrixWorld();
    this.q1.setFromAxisAngle(Z, az).multiply(this.tq.setFromAxisAngle(X, (66 * Math.PI) / 180));
    const q = c.quaternion; q.copy(this.q0).slerp(this.q1, T); let dist = D + dz; this.tgt.set(0, 0, 0);
    this.tgt.z = H * 0.35 * T; dist += (Math.max(D * 1.12, H * (fin ? 2.2 : 1.85)) - D) * T;
    if (U > 0) { q.slerp(this.q2, U).multiply(this.tq.setFromAxisAngle(Z, 0.10 * Math.sin(this.drift * 0.32) * U * (1 - smooth(0, 0.8, G)))); this.tgt.lerp(this.v.set(0, 1.4, 12), U); dist += (19 - dist) * U; }
    if (G > 0) { // the camera hardly moves: it looks on while the line is wound in, and then draws back, ever faster by the measure of the field, evenly to the eye
      const g = smooth(0, 1, G), wide = Math.max(1, 1.55 / c.aspect); this.tgt.lerp(this.v.set(0, 0, GAL_Z), g); dist += (GAL_D * wide - dist) * g; dist *= Math.pow(FAR, A);
      this.v.set(0, -0.075 * dist * g, 0).applyQuaternion(q); this.tgt.add(this.v);
    }
    if (fin) dist *= 1 - 0.055 * Math.sin(this.drift * 0.5) * U * (1 - A); this.v.set(this.sx, this.sy, 0).applyQuaternion(q); this.tgt.add(this.v);
    c.position.set(0, 0, dist).applyQuaternion(q).add(this.tgt); c.updateMatrixWorld();
  }
  private swirl = 0;
  private camUniforms(): void {
    const F = this.frame, c = this.cam; F.uVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    F.uCamRight.value.setFromMatrixColumn(c.matrixWorld, 0); F.uCamUp.value.setFromMatrixColumn(c.matrixWorld, 1);
    // the lens sits where the pupil is seen
    const p = F.uPupil.value; this.v.set(p.x, p.y, p.z); const d = this.v.distanceTo(c.position); this.v.applyMatrix4(c.matrixWorldInverse); const front = this.v.z < -1; const vz = -this.v.z;
    const S = this.sky.u, D = F.uDist.value, k = (D / Math.max(d, 1)) * p.w;
    if (front) S.uLens.value.set((this.v.x / vz) * D, (this.v.y / vz) * D, Math.max(1.75 * k * k * (1 + 1.1 * Math.sin(Math.PI * Math.min(this.back, 1))), 1e-4), Math.min(1, k * 2)); else S.uLens.value.set(0, 0, 1e-4, 0);
  }

  private near = (s: SeedView): number => {
    const v = this.last!; let m = 9;
    for (let i = 0; i < v.threads.length; i++) {
      const t = v.threads[i]!, a = v.lights[t.a]?.pos, b = v.lights[t.b]?.pos; if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy + 1e-6; const h = clamp(((s.pos.x - a.x) * dx + (s.pos.y - a.y) * dy) / l);
      m = Math.min(m, Math.hypot(s.pos.x - a.x - dx * h, s.pos.y - a.y - dy * h));
    }
    return 1 - smooth(0.35, 1.9, m);
  };

  // ------------------------------------------------------------------ frame
  render(view: View, dt: number): void {
    if (this.lost) return;
    dt = Math.min(Math.max(dt, 0), 0.1); this.last = view;
    if (!this.ready) { this.ready = true; this.warm(view); }
    this.adapt(dt);
    const F = this.frame, n = view.lights.length, you = n ? view.lights[n - 1]! : null;
    F.uTime.value += dt; F.uBeat.value = view.beat; this.beatS = (view.beat * 60) / BPM;
    // time runs backwards in chamber V, smoothly
    this.dirn = damp(this.dirn, view.reversed ? -1 : 1, 2, dt); const rw = view.phase === 'play' ? view.rewind : 0; this.back = rw > 0 ? Math.sin(Math.PI * clamp(rw)) : damp(this.back, 0, 9, dt); if (this.back < 0.002) this.back = 0;
    this.flow += dt * (this.dirn - 26 * this.back); F.uFlow.value = this.flow; F.uDir.value = view.reversed ? -1 : 1;
    // pulses
    const b = Math.floor(view.beat); if (b !== this.lastBeat) { this.lastBeat = b; this.pulse = Math.max(this.pulse, b % 4 === 0 ? 1 : 0.55); }
    this.pulse = damp(this.pulse, 0, 4.2, dt); this.swell = damp(this.swell, 0, 2.6, dt); F.uPulse.value = damp(F.uPulse.value, this.pulse, 26, dt); F.uSwell.value = damp(F.uSwell.value, this.swell, 22, dt);
    this.camV += (this.kick * 60 - this.camK * 60 - this.camV * 11) * dt; this.kick = 0; this.camK += this.camV * dt;
    for (let i = 0; i < HITS; i++) F.uHits.value[i]!.z += dt;
    { const h = Math.min(dt, 0.02); this.svx += (-this.sx * 420 - this.svx * 34) * h; this.svy += (-this.sy * 420 - this.svy * 34) * h; this.sx += this.svx * h; this.sy += this.svy * h; }
    this.fx.u.uRoundAge.value += dt; this.fx.u.uLayerAge.value += dt; this.hurt += dt; this.post.final.u.uHurt!.value.z = this.hurt;
    this.warm01 = damp(this.warm01, view.phase === 'play' ? clamp(view.flow || 0) : 0, view.flow > this.warm01 ? 7 : 2.2, dt); this.hole.u.uWarm.value = this.trails.u.uWarm.value = this.warm01; this.drift = view.unfold > 0 ? this.drift + dt : 0;

    // chamber
    const ch = clamp(view.chamber, 0, MOODS.length - 1) | 0;
    if (ch !== this.mood) { this.dip = damp(this.dip, -0.12, 3.2, dt); this.figIn = damp(this.figIn, 0, 4, dt); if (this.dip <= 0.02) { this.mood = ch; this.applyMood(MOODS[ch]!, 0, true); } }
    else { this.dip = damp(this.dip, 1, 1.3, dt); this.figIn = damp(this.figIn, 1, 0.8, dt); this.applyMood(MOODS[ch]!, 1 - Math.exp(-dt * 1.2), false); }
    this.rose = damp(this.rose, ch === 4 && view.phase !== 'between' ? 1 : 0, 1.5, dt);
    const fin = view.phase === 'finale' || view.phase === 'end';
    if (view.phase !== this.was) { if (this.was === 'end' && view.phase === 'title') { this.post.keep(this.gl, this.hdr, this.old); this.fall = 1e-3; this.finale = 0; this.grow = 0; } if (view.phase === 'end') this.endAge = 0; this.was = view.phase; }
    if (view.phase === 'end') this.endAge += dt; if (this.fall > 0) { this.fall += dt / 2.4; if (this.fall >= 1) this.fall = 0; }
    this.finale = damp(this.finale, fin ? 1 : 0, 1.4, dt); if (fin && this.finale > 0.995) this.finale = 1;
    const prog = view.phase === 'title' ? 0.32 + 0.1 * Math.sin(F.uTime.value * 0.23) : fin ? 1 : view.total > 0 ? view.done / view.total : 0;
    this.grow = damp(this.grow, view.phase === 'perform' ? 1 : prog, 1.6, dt);
    if (you) { this.lx = damp(this.lx, you.pos.x, 1.6, dt); this.ly = damp(this.ly, you.pos.y, 1.6, dt); }

    // time as depth
    const T = view.tilt, U = view.unfold; // already eased by the core
    this.look(view, T, U, view.galaxy, view.far, fin, dt);
    // physics: from here on nothing depends on the size of the picture
    if (this.dust) { this.stir(view, dt, fin); this.fluid.step(this.gl, dt); this.dust.step(this.gl, dt); }
    this.trails.update(view, dt, this.zs, fin); this.threads.update(view, dt, this.zOf);
    this.seeds.update(view, dt, this.near, (1 - smooth(0.02, 0.3, view.tilt)) * (view.phase === 'perform' && view.tilt > 0.5 ? 0 : 1) * (1 - this.finale));
    this.twin(dt); this.play.update(view, dt, (1 - smooth(0.02, 0.3, view.tilt)) * (1 - this.finale) * (view.phase === 'title' ? 0 : 1));
    this.draw(this.hdr, null, this.hdr.width, this.hdr.height);
    if (you) for (let i = 0; i < Math.min(n, 64); i++) { this.px[i] = view.lights[i]!.pos.x; this.py[i] = view.lights[i]!.pos.y; } this.lastN = n;
  }

  /** Everything which decides what the picture is, given tilt, unfold, galaxy and far. */
  private look(view: View, T: number, U: number, G: number, A: number, fin: boolean, dt = 0): void {
    const F = this.frame, L = this.lives; F.uTilt.value = T;
    L.setLives(fin && view.allLives.length ? view.allLives : view.lives, fin); L.setMode(fin, dt); L.mesh.visible = L.count > 0; L.silk.visible = L.count > 0 && T > 0.01 && G < 0.36;
    const M = Math.max(fin ? L.count : Math.max(view.lives.length, view.lights.length), 1), H = fin ? 14 : clamp(4.4 * M + 1, 8, 15);
    this.zs = (H / (M * ROUND)) * T;
    this.pose(T, U, G, A, 0.42 + (view.phase === 'perform' ? view.phaseT * 0.5 : 0) + 0.06 * Math.sin(F.uTime.value * 0.2), H, fin);
    // the hole waits at the end of the line; the galaxy gathers round it and outshines it
    const P = F.uPupil.value; P.set(0, 0, U * LINE_LEN + (GAL_Z - U * LINE_LEN) * smooth(0, 1, G), (1 + 1.7 * U) * (1 - smooth(0.35, 0.95, G)));
    const l = L.u; l.uT.value = Math.max(T, U); l.uUnf.value = U; l.uGal.value = G; l.uCz.value = P.z; l.uSwirl.value = this.swirl; this.swirl += dt * 0.022 * G;
    const near = 1 - smooth(0.16, 0.50, A); l.uFade.value = near; L.stars.visible = G > 0.03 && near > 0.002; L.gas.visible = G > 0.42 && near > 0.002;
    const all = view.phase !== 'end' ? 0 : this.endAge < 2.5 ? smooth(2.2, 2.5, this.endAge) : Math.exp(-(this.endAge - 2.5) / 1.6), w = this.web.u;   // one pulse, all together, on the last note
    w.uAll.value = all; w.uShow.value = smooth(0.02, 0.42, A) + 0.10 * smooth(0.5, 1, G); w.uOurs.value.set(GAL_R * 1.2, 3 * (1 - near), GAL_ROLL, Math.cos(GAL_INC)); this.web.group.visible = G > 0.5; l.uZ.value = H / M; l.uSpin.value = F.uTime.value * 0.018;
    l.uPlay.value = view.phase === 'perform' || fin ? view.beat / 16 : -1; l.uGain.value = fin ? this.finale : smooth(0.02, 0.45, view.tilt); L.mesh.visible &&= l.uGain.value > 0.003 && near > 0.002;
    const p = this.hole.u; p.uGrow.value = this.grow; p.uTurn.value = this.dirn * (1 - 2 * this.back); p.uBack.value = this.back; p.uGlow.value = 0.30 + 0.50 * Math.max(this.finale * (0.4 + 0.6 * T), T); p.uClock.value = (1 - smooth(0, 0.3, view.tilt)) * (1 - this.finale) * (view.phase === 'title' ? 0 : 1);
    const s = this.sky.u; s.uDim.value = Math.max(this.dip, 0) * (1 - 0.66 * this.finale * (1 - 0.5 * U)) * (1 - 0.25 * T * (fin ? 0 : 1)); s.uPan.value.set(0.05 * F.uTime.value * T, T * 5 + U * 6); s.uPar.value.set(this.lx * 0.11, this.ly * 0.11);
    this.sky.stars.visible = this.sky.arcs.visible = A < 0.6; s.uStarDim.value = 1 - smooth(0.05, 0.5, A);
    s.uOpenSky.value = Math.max(smooth(0, 0.6, view.tilt), this.finale * 0.5); s.uVeil.value = (1 - 0.72 * smooth(0.1, 0.9, G)) * (1 - 0.8 * smooth(0, 0.6, A)); this.post.final.u.uQuiet!.value = fin ? 0.9 * T : T; this.post.final.u.uFall!.value = this.fall; this.post.final.u.uOld!.value = this.old.texture;
    const calm = 1 - smooth(0.05, 0.8, view.tilt) * 0.55; if (this.dust) { this.dust.u.uBack.value = this.back; this.dust.u.uHush.value = (1 - T) * (1 - this.finale) * (view.phase === 'title' ? 0 : 1); this.dust.u.uFigGain.value = this.figIn * (view.phase === 'title' ? 0.7 : 1); this.dust.mesh.visible = U < 0.6; }
    this.trails.u.uRose.value = this.threads.u.uRose.value = this.rose; const t = this.trails.u; t.uShow.value = fin ? (1 - smooth(0.02, 0.4, view.tilt)) * (1 - U) : 1; t.uImp.value = fin ? 0 : view.rewind > 0 ? smooth(0, 0.12, view.rewind) : 0; this.trails.imprint.visible = t.uImp.value > 0.002; t.uKal.value = fin ? L.fold : 0; this.trails.kal.visible = false; this.trails.group.visible = t.uShow.value > 0.004;
    this.fluid.u.uSmoke.value = calm * (1 - U); this.fx.u.uShow.value = fin ? 1 - smooth(0, 0.3, view.tilt) : 1 - 0.8 * smooth(0, 0.4, view.tilt); this.threads.u.uShow.value = fin ? 0 : 1;
    this.fx.tower(H / M, L.count, fin ? 0 : smooth(0.25, 0.9, view.tilt));
    const you = view.lights[view.lights.length - 1];
    const far = you ? smooth(0.25, 0.7, Math.hypot(view.target.x - you.pos.x, view.target.y - you.pos.y)) * you.alpha : 0;
    this.fx.u.uTarget.value.set(view.target.x, view.target.y, 0, view.phase === 'play' || view.phase === 'title' || (fin && view.unfold === 0) ? far * (1 - T) : 0);
    this.post.final.u.uTime!.value = F.uTime.value % 100;
  }

  private stir(view: View, dt: number, fin: boolean): void {
    const u = this.fluid.u; let m = 0; const n = Math.min(view.lights.length, 64);
    if (dt > 0) for (let i = n - 1; i >= 0 && m < MAX_STIR; i--) {
      const l = view.lights[i]!; if (l.alpha < 0.02) continue; if (fin && i !== n - 1) continue;
      let ox = this.px[i]!, oy = this.py[i]!; if (n !== this.lastN) { ox = l.pos.x; oy = l.pos.y; }
      let vx = (l.pos.x - ox) / dt, vy = (l.pos.y - oy) / dt; const sp = Math.hypot(vx, vy); if (sp > (l.leap > 0 ? 400 : 60)) { ox = l.pos.x; oy = l.pos.y; vx = vy = 0; }
      u.uSeg.value[m]!.set(ox, oy, l.pos.x, l.pos.y); u.uSv.value[m]!.set(vx, vy, 0, l.alpha * (i === n - 1 ? 1 : 0.8)); const c = hue3(l.hue), k = l.hue < -1.5 ? this.rose : 0; u.uSc.value[m]!.set(c[0] + (1 - c[0]) * k, c[1] + (0.24 - c[1]) * k, c[2] + (0.42 - c[2]) * k); m++;
    }
    u.uN.value = m; u.uTime.value = this.frame.uTime.value;
  }

  private draw(hdr: THREE.WebGLRenderTarget, out: THREE.WebGLRenderTarget | null, W: number, H: number): void {
    this.camUniforms(); this.sky.update(this.gl); this.gl.setRenderTarget(hdr); this.gl.render(this.scene, this.cam); this.post.render(this.gl, hdr, out, W, H);
  }

  /** Compile everything and draw it once, so that nothing is compiled during play. */
  private warm(view: View): void {
    const vis: [THREE.Object3D, boolean][] = []; this.scene.traverse((o) => { vis.push([o, o.visible]); o.visible = true; });
    const count: [THREE.InstancedBufferGeometry, number][] = [];
    this.scene.traverse((o) => { const g = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined; if (g?.isInstancedBufferGeometry && g.instanceCount === 0) { count.push([g, 0]); g.instanceCount = 1; } });
    this.camUniforms(); if (this.dust) { this.fluid.step(this.gl, 1 / 60); this.dust.step(this.gl, 1 / 60); this.dust.reset(); }
    this.draw(this.hdr, null, this.hdr.width, this.hdr.height);
    for (const [o, v] of vis) o.visible = v; for (const [g] of count) g.instanceCount = 0; void view;
  }

  /** Lower the resolution only if that really makes the picture smoother. */
  private adapt(dt: number): void {
    if (!this.adaptive || dt <= 0 || dt >= 0.1) return;
    this.ema += (dt * 1000 - this.ema) * 0.04; this.frames++;
    if (this.frames < 180) return;
    if (this.ema > 19.5) this.slow++; else this.slow = 0;
    if (this.slow > 75 && this.scale > 0.6) {
      if (this.triedAt > 0 && this.ema > this.triedAt * 0.93) { this.adaptive = false; this.scale = Math.min(1, this.scale / 0.82); this.layout(); return; } // it did not help: not the GPU's fault
      this.triedAt = this.ema; this.scale *= 0.82; this.slow = 0; this.frames = 60; this.layout();
    }
  }

  // ------------------------------------------------------------------ picture
  async snapshot(): Promise<Blob> {
    const view = this.last; const W = 2560, H = 1440;
    const hdr = rt(W, H, this.type), out = rt(W, H, THREE.UnsignedByteType);
    const keep = { finale: this.finale, lx: this.lx, ly: this.ly, grow: this.grow, dip: this.dip };
    const px = new Uint8Array(W * H * 4);
    try {
      this.size(hdr, W, H); this.finale = 1; this.lx = this.ly = 0; this.grow = 1; this.dip = 1;
      if (view) { const v: View = { ...view, phase: 'finale', tilt: 1, unfold: 1, galaxy: 1, far: 0, rewind: 0, threads: [], beat: view.beat }; this.look(v, 1, 1, 1, 0, true); }
      this.trails.group.visible = false; this.seeds.group.visible = false; this.fx.group.visible = false; this.play.group.visible = false; this.threads.mesh.visible = false;
      this.draw(hdr, out, W, H); this.gl.readRenderTargetPixels(out, 0, 0, W, H, px);
    } finally {
      this.fx.group.visible = true; Object.assign(this, keep); this.size(this.hdr, this.gl.domElement.width, this.gl.domElement.height); hdr.dispose(); out.dispose(); this.gl.setRenderTarget(null);
    }
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    g.putImageData(img, 0, 0);
    return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('no picture'))), 'image/png'));
  }
}
void PUPIL;
