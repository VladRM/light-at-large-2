import * as THREE from 'three';
import { HITS, clamp, damp, frameUniforms, rt, smooth } from '../render/util';
import { FIELD, SIZE, YOU, type Bead, type Body, type GameEvent, type Hollow, type Kind, type Other, type Phase, type RendererLike, type Vec, type View } from './types';
import { Blaze, Shards } from './render/Blaze';
import { Bodies, You } from './render/Bodies';
import { B, Bursts, HOLD } from './render/Burst';
import { Calm } from './render/Calm';
import { COSMOS_STEP } from './render/Cosmos';
import { Echo, Round } from './render/Endless';
import { Filament, Strand } from './render/Filament';
import { G, Glints } from './render/Glints';
import { Heaven } from './render/Heaven';
import { Hint } from './render/Hint';
import { Lines } from './render/Lines';
import { Loops, ROWS } from './render/Loops';
import { Motes } from './render/Motes';
import { Night } from './render/Night';
import { Mask, Shade, cold } from './render/Others';
import { Post } from './render/Post';
import { Cord, Grains, Kin, Leap, Self, TINTS, WIDE } from './render/Sizes';
import { Sky } from './render/Sky';
import { TILE, nearX, nearY } from './render/tile';
import { ROWS_MAX, Trails } from './render/Trails';
import { Well } from './render/Well';
import { GOLD, WARM, hue3, mix3, type RGB } from './render/batch';

const FOV = 32, TAN = Math.tan((FOV / 2) * (Math.PI / 180)), AIR = 0.6;
const MAX_PIXELS = 2560 * 1440 * 1.15;
const KIND: Record<Kind, number> = { kin: 0, heavy: 1, swift: 2, sleeper: 3, other: 0 }; const GIFT = 4;
const RED: RGB = [1, 0.42, 0.12], COLD: RGB = [0.6, 0.76, 1], ROSE: RGB = [1, 0.4, 0.58], SILVER: RGB = [0.8, 0.88, 1], ROSY: RGB = [1, 0.55, 0.68];

/** the colour of the world, act by act, for every level; the last is the trial */
const ACTS = [[0.56, 0.47, 0.62, 0.74, 0.93, 0.09], [0.60, 0.56, 0.66, 0.74, 0.62, 0.09], [0.70, 0.64, 0.76, 0.68, 0.80, 0.09], [0.50, 0.55, 0.47, 0.60, 0.52, 0.09],
  [0.78, 0.52, 0.86, 0.66, 0.92, 0.09], [0.55, 0.50, 0.60, 0.46, 0.66, 0.09], [0.62, 0.72, 0.86], [0.09, 0.08, 0.60, 0.66, 0.75, 0.72], [0.03, 0.05, 0.01, 0.07, 0.98, 0.09]], TITLE = [0.56, 0.62, 0.70, 0.50, 0.78, 0.55, 0.62, 0.09, 0.03];
export interface RendererOptions { dpr?: number; adaptive?: boolean }
/** what the eye remembers of a body */
interface Mem { row: number; fall: number; held: number; near: number; lean: number; dx: number; dy: number; sp: number; seed: number; show: number; seen: boolean; seenK: number; old: number; form: number; daze: number; b: Body; px: number; py: number; vx: number; vy: number }
/** … and of a loop */
interface Pit { row: number; h: Hollow; ext: number; seed: number; t: number; done: number; suck: number; seen: boolean; warm: number; c: RGB }

/** somebody else, as the eye remembers him */
interface Rival { id: number; strand: Strand; shade: Shade; mask: Mask; k: number; seen: boolean; rings: number; crack: number; tell: number; phase: number; quiet: number; c: RGB; x: number; y: number; dx: number; dy: number; held: number; beads: number; fly: number }

export class Renderer implements RendererLike {
  readonly gl: THREE.WebGLRenderer; readonly frame = frameUniforms();
  readonly stats = { dpr: 1, scale: 1 };
  private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(FOV, 1.78, 0.1, 400); private flat = new THREE.PerspectiveCamera(FOV, 1.78, 0.1, 400);
  private type: THREE.TextureDataType; private hdr: THREE.WebGLRenderTarget; private sky: Sky; private post: Post;
  private bodies: Bodies; private you: You; private trails: Trails; private lines: Lines; private whips: Lines; private bursts: Bursts; private heaven: Heaven; private motes: Motes | null = null;
  private strand = new Strand(); private torn = new Strand(); private line: Filament; private twin: Filament; private rag: Filament; private glints: Glints; private loops: Loops; private hint: Hint;
  private w = 1280; private h = 720; private dpr = 1; private scale = 1; private adaptive: boolean; private lost = false; private ready = false;
  private frames = 0; private ema = 16; private slowN = 0; private triedAt = 0;
  private mem = new Map<number, Mem>(); private free: number[] = Array.from({ length: ROWS_MAX }, (_, i) => ROWS_MAX - 1 - i); private pits = new Map<number, Pit>(); private rows: number[] = Array.from({ length: ROWS }, (_, i) => ROWS - 1 - i);
  private was = new WeakMap<Bead, Vec>();
  private hitI = 0; private sx = 0; private sy = 0; private svx = 0; private svy = 0; private kick = 0; private camK = 0; private camV = 0;
  private world: RGB = hue3(0.56, 0.8); private hue = 0.56; private hurt = 9; private hold = 9; private holdAt: Vec = { x: 0, y: 0 }; private flash = 0;
  private later: { t: number; f: () => void }[] = [];
  private danger = 0; private slowK = 0; private lx = 0; private ly = 0; private blink = 0; private one = 0; private me: Vec = { x: 0, y: 0 };
  private warmth = 0; private chordOn = 0; private outK = 0; private full = 0; private rise = 0; private tornT = 9; private tornAt = 0; private endHot = 0; private whipT = 9; private whipA: Vec = { x: 0, y: 0 }; private whipB: Vec = { x: 0, y: 0 }; private gifts = 0; private born = 0; private hintA = 0; private hintAt = { x: 0, y: 0, r: 1 };
  private fire: Blaze; private shot = new Strand(); private shards: Shards; private ph: Phase = 'title'; private broken = false;
  /** ablaze, how much is left; last breath: colour gone, iris; run lost; seconds since the hit, the shatter, the rescue */
  private blazeK = 0; private blazeLeft = 1; private burned = 0; private drain = 0; private iris = 0; private irisR = 1; private overK = 0; private painT = 9; private shardT = 9; private floodT = 9; private floodAt: Vec = { x: 0, y: 0 }; private ember: Vec = { x: 0, y: 0 };
  /** your lights: lit or not, seconds since that changed */
  private lamps = Array.from({ length: 6 }, () => ({ on: false, t: 9 })); private lit = -1; private lampK = 0; private lampN = 3;
  /** the levels: how much of the night, of the dark sun; the others and what is left of a line that was cut */
  private night: Night; private nightK = 0; private flareSeed = new WeakMap<object, number>(); private level = 0; private act = 0;
  private well: Well; private wellK = 0; private wellAt = { x: 0, y: 0, r: 0.7 }; private wellPull = 0; private wellHeat = 0; private wellT = 0; private theirsT = 9;
  private rivals: Rival[]; private scrap = new Strand(); private scrapShade: Shade; private scrapT = 9; private scrapAt = 0; private traps: { row: number; t: number; x: number; y: number; ext: number; r: number }[] = [];
  /** how much of the sky is seen; a world without an edge */
  private zoom = -1; private zoomed = 1; private D0 = 20; private span0 = 5.6; private aspect = 1.78; private tileK = 0; private threaded = false; private bare = -1; private ringed = new Strand(); private round: Round; private echo: Echo;
  /** time which stands still, or runs backwards */
  private still = false; private flow = 1; private alive = 1; private stillK = 0; private back = 0; private tf = 1; private warp = 1; private calm: Calm;
  /** you are the dark ones */
  private darkK = 0; private isDark = false; private passT = 9; private passAt: Vec = { x: 0, y: 0 }; private bladePhase = 0;
  /** larger: how large you are as the sky shows it, what everything shrinks to */
  private cosK = 0; private cosAt = -1; private cosX = 0; private cosY = 0; private offerK = 0; private grows = false;
  /** … and what everything is at this size (0 dust … 5 everything), how far you have unfolded into it; the leap to the next */
  private kin: Kin; private grains: Grains; private self: Self; private cord: Cord; private leap: Leap; private form = 0; private formS = -1; private unfold = 1; private roll = 0; private forms = new WeakMap<Bead, number>();
  /** mirror: the twin is as much you as the head is; how near the two lines are to joining */
  private twins = false; private joinK = 0; private shot2 = new Strand(); private shards2: Shards; private rag2: Filament; private fire2: Blaze;
  private ray = new THREE.Vector3(); private origin = new THREE.Vector3(); private dir: Vec = { x: 1, y: 0 }; private tmp: Vec = { x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement, opt: RendererOptions = {}) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    const gl = this.gl; gl.autoClear = false; gl.setPixelRatio(1); gl.debug.checkShaderErrors = import.meta.env?.DEV ?? false;
    const ctx = gl.getContext() as WebGL2RenderingContext; const full = !!ctx.getExtension('EXT_color_buffer_float'), half = full || !!ctx.getExtension('EXT_color_buffer_half_float'); ctx.getExtension('OES_texture_float_linear');
    this.type = half ? THREE.HalfFloatType : THREE.UnsignedByteType; this.adaptive = opt.adaptive ?? true; this.dpr = opt.dpr ?? Math.min(globalThis.devicePixelRatio || 1, 2); this.hdr = rt(4, 4, this.type);
    const f = this.frame; this.sky = new Sky(f, this.type); this.post = new Post(this.type); const s = this.sky.u; s.uLens.value.set(0, 0, 1e-6, 0); s.uSeed.value = 5.31; s.uNeb.value = 0.85; s.uStars.value = 0.62; s.uTrails.value = 0; this.sky.arcs.visible = false;
    this.heaven = new Heaven(f, 3); this.rivals = [0, 1].map(() => { const st = new Strand(); return { id: -1, strand: st, shade: new Shade(f, st, 9.8), mask: new Mask(f, 12.6), k: 0, seen: false, rings: 0, crack: 9, tell: 0, phase: 0, quiet: 0, c: [0.5, 0.6, 1] as RGB, x: 0, y: 0, dx: 1, dy: 0, held: 0, beads: 0, fly: -1 }; }); this.scrapShade = new Shade(f, this.scrap, 9.8); this.night = new Night(f, this.strand, this.type); this.well = new Well(f, 6.7); this.round = new Round(f, s, this.ringed, 11.5, this.type); this.echo = new Echo(f, this.strand, this.type); s.uEcho.value = this.echo.target.texture;
    this.loops = new Loops(f, this.strand, this.rivals.map((q) => q.strand), this.type, { area: 5, well: 7, line: 13 }); this.trails = new Trails(f, 6); this.lines = new Lines(f, 9); this.bodies = new Bodies(f, 9.5); this.kin = new Kin(f, this.bodies.u, 9.2); this.hint = new Hint(f, 9.6);
    this.rag = new Filament(f, this.torn, 10); this.twin = new Filament(f, this.strand, 10, { mirror: true, width: 0.62, gain: 0.8, tint: ROSE, own: 0 }); this.line = new Filament(f, this.strand, 11); this.whips = new Lines(f, 12, 12); this.glints = new Glints(f, 12.5); this.fire = new Blaze(f, 12.7); this.shards = new Shards(f, this.shot, 12.2); this.you = new You(f, 12.8); this.bursts = new Bursts(f, 14); this.cord = new Cord(f, this.strand, this.line.u, 10.8); this.grains = new Grains(f, 12.4); this.self = new Self(f, 12.9); this.leap = new Leap(f, 13); this.calm = new Calm(f, 12.65);
    this.shards2 = new Shards(f, this.shot2, 12.2); this.shards2.mesh.visible = false; this.rag2 = new Filament(f, this.torn, 10, { mirror: true }); this.rag2.group.visible = false; this.fire2 = new Blaze(f, 12.7); this.fire2.mesh.visible = false; this.scene.add(this.shards2.mesh, this.rag2.group, this.fire2.mesh);
    if (full) { this.motes = new Motes(f, 4, THREE.FloatType); this.scene.add(this.motes.mesh); this.motes.u.uSuck.value = s.uSuck.value; this.motes.u.uLight.value = this.night.target.texture; } s.uLight.value = this.night.target.texture;
    const L = this.loops; this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.sky.group, this.heaven.group, L.area, L.theirs, this.well.mesh, ...this.rivals.flatMap((q) => [q.shade.mesh, q.mask.mesh]), this.scrapShade.mesh, L.well, L.ever, L.outline, this.trails.mesh, this.lines.mesh, this.kin.mesh, this.bodies.mesh, this.hint.mesh, this.rag.group, this.twin.group, this.line.group, this.round.mesh, this.whips.mesh, this.shards.mesh, this.glints.mesh, this.fire.mesh, this.you.mesh, this.bursts.group, this.cord.mesh, this.grains.mesh, this.self.mesh, this.leap.mesh, this.calm.mesh);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.ready = false; this.motes?.reset(); });
    this.resize(canvas.clientWidth || 1280, canvas.clientHeight || 720);
  }

  // ------------------------------------------------------------------ size
  resize(w: number, h: number): void { this.w = Math.max(1, w); this.h = Math.max(1, h); this.layout(); }
  private layout(): void {
    let d = this.dpr * this.scale; const p = this.w * this.h * d * d; if (p > MAX_PIXELS) d *= Math.sqrt(MAX_PIXELS / p);
    const W = Math.max(2, Math.round(this.w * d)), H = Math.max(2, Math.round(this.h * d)); this.gl.setSize(W, H, false); this.stats.dpr = d; this.stats.scale = this.scale;
    this.hdr.setSize(W, H); this.sky.resize(W, H); this.sky.cosmos.resize(W, H); this.post.resize(W, H); this.loops.resize(W, H); this.night.resize(W, H); const a = this.aspect = W / H; this.D0 = Math.max((FIELD.y + AIR) / TAN, (FIELD.x + AIR) / (TAN * a)); this.frame.uHalf.value.set(W / 2, H / 2); this.optics();
  }
  /** what depends on how much of the sky is seen */
  private optics(): void {
    const z = this.zoomed, D = this.D0 * z, a = this.aspect, H = this.hdr.height, span = D * TAN, F = this.frame; TILE.vx = span * a; TILE.vy = span;
    for (const c of [this.cam, this.flat]) { c.aspect = a; c.position.set(0, 0, D); c.updateProjectionMatrix(); c.updateMatrixWorld(); }
    F.uDist.value = D; F.uUnit.value = (2 * (FIELD.y + AIR)) / 1080; F.uPx.value = (H / (2 * span)) * F.uUnit.value; this.sky.u.uSpan.value.set(span * a, span); this.heaven.u.uSpan.value.set(span * a, span);
  }
  toField(px: number, py: number): Vec {
    this.ray.set((px / this.w) * 2 - 1, 1 - (py / this.h) * 2, 0.5).unproject(this.flat); this.origin.copy(this.flat.position); this.ray.sub(this.origin); const t = -this.origin.z / this.ray.z; return { x: this.origin.x + this.ray.x * t, y: this.origin.y + this.ray.y * t };
  }
  toScreen(p: Vec): Vec { this.ray.set(p.x, p.y, 0).project(this.flat); return { x: (this.ray.x * 0.5 + 0.5) * this.w, y: (0.5 - this.ray.y * 0.5) * this.h }; }

  // ------------------------------------------------------------------ events
  /** a line once round the world is a thread without an end */
  private meet(e: { pos: Vec; line: Vec[] }): void {
    if (e.line.length < 4) return; const L = this.ringed; L.begin(e.line, e.line[0]!, [1, 0.8, 0.5]); L.end(); this.round.start(); const p = { x: 0, y: 0 }; for (let i = 0; i < 5; i++) { L.point((L.len * (i + 0.5)) / 5, p); this.bursts.embers(p.x, p.y, hue3(i * 0.19 + 0.05), 110, 3.4, 1.3, 0.05 * i); const q = { ...p }; this.later.push({ t: 0.05 + 0.05 * i, f: () => this.wave(q.x, q.y, 0.9) }); }
    this.bursts.add(B.flash, e.pos.x, e.pos.y, GOLD, 1.8, 1.4, 3.4); this.flash = Math.max(this.flash, 0.35); this.kick += 0.9; this.born = 1; this.motes?.u.uHot.value.set(1, 0.8, 0.5);
  }
  /** mirror: the same place on your own line, if it happened to the twin's */
  private mine(p: Vec): Vec { return this.twins && Math.hypot(p.x + this.me.x, p.y + this.me.y) < Math.hypot(p.x - this.me.x, p.y - this.me.y) ? { x: -p.x, y: -p.y } : p; }
  private wave(x: number, y: number, s: number): void { const i = this.hitI; this.hitI = (i + 1) % HITS; this.frame.uHits.value[i]!.set(x, y, 0, s); }
  private push(x: number, y: number, k: number): void { const l = Math.hypot(x, y) || 1; this.svx += (x / l) * k; this.svy += (y / l) * k; }
  onEvent(e: GameEvent): void {
    switch (e.type) {
      case 'calm': this.calm.onEvent(e); if (e.now === 'full') this.bursts.embers(this.me.x, this.me.y, [0.62, 0.84, 1.15], 16, 1.5, 0.6); break;
      case 'snap': this.whipT = 0; this.whipA = { ...e.from }; this.whipB = { ...e.to }; this.motes?.leap(e.from.x, e.from.y, e.to.x, e.to.y); break;
      case 'close': { const h = e.hollow, n = h.total; if (this.threaded) { this.threaded = false; this.bare = h.id; } if (h.theirs && n) this.theirsT = 0; if (h.joined && n) { const c = hue3(h.hue), at = h.poly[0]!; for (const m of [1, -1]) { this.bursts.add(B.flash, m * at.x, m * at.y, GOLD, 0.7, 0.6, 2.2); this.bursts.embers(m * at.x, m * at.y, c, 30, 2.6, 0.8); } this.wave(h.c.x, h.c.y, 0.7); } if (n && !h.theirs) { this.kick -= 0.05 + 0.03 * Math.min(n, 10); this.motes?.u.uHot.value.set(...hue3(h.hue)); } break; }
      case 'catch': { const c = hue3(e.hue), s = 0.42 + 0.03 * Math.min(e.n, 10); this.bursts.add(B.catch_, e.at.x, e.at.y, c, s, 0.45, 1.4); break; }
      case 'gather': this.birth(e.pos, e.n, e.hue, e.out, e.chain); break;
      case 'cut': {
        const s = this.strand; if (s.n > 4) { this.torn.copy(s); this.tornT = 0; this.tornAt = s.arc(this.mine(e.pos)); const a = s.point(Math.max(0, this.tornAt - 0.1), { x: 0, y: 0 }), b = s.point(this.tornAt + 0.1, { x: 0, y: 0 }); this.bursts.add(B.cut, e.pos.x, e.pos.y, GOLD, 1, 0.9, 2.4, 0, Math.atan2(b.y - a.y, b.x - a.x) + 1.25); }
        this.endHot = 1; this.bursts.embers(e.pos.x, e.pos.y, [1, 0.5, 0.18], 34 + Math.min(e.lost, 20) * 2, 3.4, 0.75, 0, 0.5); this.wave(e.pos.x, e.pos.y, 0.45); this.kick += 0.25; break;
      }
      case 'dust': this.bursts.add(B.pick, e.pos.x, e.pos.y, mix3(hue3(e.hue), GOLD, 0.6), 0.8, 0.4, 0.6); this.bursts.embers(e.pos.x, e.pos.y, [1, 0.8, 0.5], 7, 1.2, 0.5); break;
      case 'swell': if (e.by > 0.05) { this.kick -= Math.min(0.10 + 0.5 * e.by, 0.7); this.wave(e.pos.x, e.pos.y, Math.min(0.3 + e.by * 1.6, 1.5)); } break;
      case 'round': this.meet(e); this.threaded = true; break;
      case 'rewind': this.bursts.add(B.turn, this.me.x, this.me.y, e.on ? [0.45, 0.62, 1] : [1, 0.78, 0.5], 1, 0.7, 3.9, e.on ? 1 : 0); break;
      case 'scatter': this.bursts.add(B.flash, e.pos.x, e.pos.y, GOLD, 1.5, 0.8, 3.2); this.bursts.embers(e.pos.x, e.pos.y, [1, 0.62, 0.25], 90, 5, 0.8); this.wave(e.pos.x, e.pos.y, 1.1); this.kick += 0.3; break;
      case 'passed': this.passT = 0; this.passAt = { ...e.pos }; this.later.push({ t: 0.42, f: () => { this.bursts.add(B.star, e.pos.x, e.pos.y, mix3(hue3(e.hue), [0.8, 0.92, 1.1], 0.6), 1.25, 1.6, 6); this.bursts.embers(e.pos.x, e.pos.y, [0.85, 0.93, 1.1], 120, 3.6, 1.4); this.wave(e.pos.x, e.pos.y, 1.3); this.kick += 0.5; } }); break;
      case 'hurt': {
        if (this.isDark) { // you got it
          if (e.lost > 0 && this.strand.n > 4) { this.shot.copy(this.strand); this.shardT = 0; this.shards.show(this.shot.n); this.shards.u.uFromAt.value.set(e.pos.x, e.pos.y); }
          this.bursts.add(B.star, e.pos.x, e.pos.y, GOLD, 1.35, 2, 6); this.bursts.embers(e.pos.x, e.pos.y, [1, 0.6, 0.22], 150, 4.4, 1.2); this.bursts.embers(e.pos.x, e.pos.y, [0.8, 0.92, 1.2], 90, 3, 0.8); this.wave(e.pos.x, e.pos.y, 1.5); this.kick += 0.7; this.flash = Math.max(this.flash, 0.16); this.push(Math.random() - 0.5, Math.random() - 0.5, 6); break;
        }
        this.painT = 0; this.blazeK = 0; if (e.lost > 0 && this.strand.n > 4) { const q = this.mine(e.pos); this.shot.copy(this.strand); this.shardT = 0; this.shards.show(this.shot.n); this.shards.u.uFromAt.value.set(q.x, q.y); if (this.twins) { this.shot2.copy(this.strand); this.shot2.flip(); this.shards2.show(this.shot2.n); this.shards2.u.uFromAt.value.set(-q.x, -q.y); } }
        this.hurt = 0; const s = this.toScreen(e.pos); this.post.final.u.uHurt!.value.set(s.x / this.w, 1 - s.y / this.h, 0, 1); this.push(Math.random() - 0.5, Math.random() - 0.5, 12); this.kick += 0.6; this.bursts.add(B.hurt, e.pos.x, e.pos.y, RED, 1, 0.8, 4.2); this.bursts.embers(e.pos.x, e.pos.y, [1, 0.45, 0.2], 40, 4, 0.8); this.wave(e.pos.x, e.pos.y, 1); break; }
      case 'pick': this.bursts.add(B.pick, e.pos.x, e.pos.y, hue3(e.hue), 1, 0.45, 0.7); if (e.n > 2) this.bursts.embers(e.pos.x, e.pos.y, hue3(e.hue), Math.min(6 + e.n * 2, 40), 1.6, 0.5); break;
      case 'forget': this.bursts.add(B.forget, e.pos.x, e.pos.y, hue3(e.hue), 1, 0.62, 1.7); break;
      case 'heal': this.bursts.add(B.flash, e.pos.x, e.pos.y, WARM, 0.35, 0.6, 1.4); this.bursts.embers(e.pos.x, e.pos.y, [1, 0.74, 0.4], 26, 1.7, 0.9); break;
      case 'blaze': this.burned = 0; this.bursts.add(B.flash, e.pos.x, e.pos.y, GOLD, 0.8, 0.7, 2.4); this.bursts.embers(e.pos.x, e.pos.y, [1, 0.6, 0.2], 46, 3, 0.7); this.wave(e.pos.x, e.pos.y, 0.5); break;
      case 'burn': {
        const c = hue3(e.hue), S = 0.62 + 0.10 * Math.min(e.n, 9) + (e.kind === 'heavy' ? 0.25 : 0), x = e.pos.x - this.me.x, y = e.pos.y - this.me.y; this.burned = e.n;
        this.bursts.add(B.burn, e.pos.x, e.pos.y, c, S, 0.42, 2.1 * S + 0.3); this.bursts.embers(e.pos.x, e.pos.y, c, Math.min(14 + e.n * 5, 60), 2.6 + 0.25 * Math.min(e.n, 9), 0.55); this.wave(e.pos.x, e.pos.y, 0.16 + 0.05 * Math.min(e.n, 9)); this.kick += 0.07 + 0.018 * Math.min(e.n, 9); this.push(x, y, 1.6 + 0.3 * Math.min(e.n, 9)); break;
      }
      case 'spark': this.bursts.add(B.pick, e.from.x, e.from.y, hue3(e.hue), 1, 0.4, 0.7); break;
      case 'thorn': this.bursts.add(B.thorn, e.pos.x, e.pos.y, hue3(e.hue), 1, 0.4, 1.1); this.bursts.embers(e.pos.x, e.pos.y, hue3(e.hue), 10, 1.8, 0.4); break;
      case 'saved': this.broken = false; this.floodT = 0; this.floodAt = { ...e.pos }; this.drain = this.iris = 1; this.wave(e.pos.x, e.pos.y, 1.4); this.kick += 0.3; break;
      case 'phase': { const from = this.ph; this.ph = e.phase; if (e.phase === 'over') this.ember = { ...this.me }; if (e.phase === 'title' && from !== 'title') this.reset(); if (e.phase !== 'play') break; if (from === 'down') this.broken = true; else if (from !== 'title') this.reset(); break; }
      case 'full': this.bursts.add(B.flash, this.me.x, this.me.y, GOLD, 1.5, 1.2, 3.6); this.bursts.embers(this.me.x, this.me.y, [1, 0.8, 0.5], 60, 2.6, 1.2); this.wave(this.me.x, this.me.y, 0.8); this.kick += 0.35; break;
      case 'gift': this.bursts.add(B.flash, e.pos.x, e.pos.y, GOLD, 1.6, 1.4, 4); this.bursts.embers(e.pos.x, e.pos.y, [1, 0.78, 0.42], 90, 3.2, 1.6); this.wave(e.pos.x, e.pos.y, 0.9); break;
      case 'pair': this.whipLine(e.a, e.b, SILVER, 1.5, 0.35); break;
      case 'dart': this.bursts.embers(e.pos.x, e.pos.y, RED, 14, 2.4, 0.45); break;
      case 'act': this.act = e.index; this.hue = ACTS[this.level]?.[e.index] ?? this.hue; break;
      case 'level': this.level = e.index; if (this.ph !== 'title') this.hue = ACTS[e.index]?.[this.act] ?? this.hue; break;
      case 'fall': this.wellHeat = 1; this.wave(this.wellAt.x, this.wellAt.y, 1.6); this.kick -= 0.5; this.bursts.embers(e.pos.x, e.pos.y, [1, 0.4, 0.1], 70, 2.6, 0.8); break;
      case 'circle': { const c = this.coldOf(e.id); this.bursts.add(B.warn, this.me.x, this.me.y, c, 1, 0.55, 2.4); break; } // round you: it is you who must go
      case 'circled': {
        const row = e.poly.length > 2 && this.theirsT > 0.05 ? this.rows.pop() : undefined; /* mostly its own hollow shows it already */ if (row !== undefined) { let x = 0, y = 0, ext = 0.3; for (const p of e.poly) { x += p.x / e.poly.length; y += p.y / e.poly.length; } for (const p of e.poly) ext = Math.max(ext, Math.hypot(p.x - x, p.y - y)); this.loops.put(row, e.poly); this.traps.push({ row, t: 0, x, y, ext, r: ext * 0.8 }); }
        this.wave(e.pos.x, e.pos.y, 1.1); this.kick -= 0.35; break;
      }
      case 'steal': { const c = this.thief(e.pos, e.hue); this.bursts.add(B.catch_, e.pos.x, e.pos.y, c, 0.5 + 0.04 * Math.min(e.n, 8), 0.5, 1.6); this.bursts.embers(e.pos.x, e.pos.y, c, 8 + 4 * Math.min(e.n, 8), 1.4, 0.6); break; }
      case 'slice': {
        const c = cold(e.hue); let q: Rival | null = null, d = 1e9, at = 0; for (const o of this.rivals) if (o.strand.n > 4 && o.k > 0.2) { const a = o.strand.arc(e.pos), p = o.strand.point(a, this.tmp), l = Math.hypot(p.x - e.pos.x, p.y - e.pos.y); if (l < d) { d = l; q = o; at = a; } }
        let turn = Math.atan2(this.dir.y, this.dir.x); if (q) { this.scrap.copy(q.strand); this.scrapT = 0; this.scrapAt = at; this.scrapShade.u.uCold.value.set(...q.c); const a = q.strand.point(Math.max(0, at - 0.1), { x: 0, y: 0 }), b = q.strand.point(at + 0.1, { x: 0, y: 0 }); turn = Math.atan2(b.y - a.y, b.x - a.x) + 1.35; }
        this.bursts.add(B.slice, e.pos.x, e.pos.y, c, 1, 0.8, 2.6, 0, turn); this.bursts.embers(e.pos.x, e.pos.y, [0.7, 0.85, 1.2], 36 + Math.min(e.lost, 20) * 2, 3.4, 0.7); this.wave(e.pos.x, e.pos.y, 0.5); this.kick += 0.22; break;
      }
      case 'ring': { const c = mix3(cold(e.hue), GOLD, 0.45); this.bursts.add(B.flash, e.pos.x, e.pos.y, c, 0.9 + (e.left ? 0 : 0.8), 0.9, 3); this.bursts.embers(e.pos.x, e.pos.y, c, e.left ? 60 : 140, 3, 1); this.wave(e.pos.x, e.pos.y, e.left ? 0.7 : 1.4); this.kick += e.left ? 0.3 : 0.7; break; }
      case 'last': this.threaded = false; this.bursts.add(B.flash, e.pos.x, e.pos.y, GOLD, 1.8, 1.6, 4.5); this.wave(e.pos.x, e.pos.y, 1.2); this.kick += 0.5; break;
      default: break;
    }
  }
  /** the hue which comes with a stolen one is its own, not the thief's: ask who is nearest */
  private thief(p: Vec, hue: number): RGB { let c: RGB | null = null, d = 1e9; for (const q of this.rivals) if (q.id >= 0) { const l = Math.hypot(q.x - p.x, q.y - p.y); if (l < d) { d = l; c = q.c; } } return c ?? cold(hue > 0.5 && hue < 0.82 ? hue : 0.62); }
  private coldOf(id: number): RGB { return this.rivals.find((q) => q.id === id)?.c ?? cold(0.62); }
  /** a new run may begin at any moment: nothing of the old one may linger */
  private reset(): void {
    for (const m of this.mem.values()) this.free.push(m.row); this.mem.clear(); for (const p of this.pits.values()) { this.loops.drop(p.row); this.rows.push(p.row); } this.pits.clear();
    for (const q of this.traps) { this.loops.drop(q.row); this.rows.push(q.row); } this.traps.length = 0; for (const q of this.rivals) { q.id = -1; q.k = 0; } this.scrapT = 9; this.wellHeat = 0; this.wellK = this.wellK > 0 && this.level === 2 ? 1 : 0;
    this.bursts.clear(); this.calm.clear(); this.later.length = 0; this.flicks.length = 0; for (const h of this.frame.uHits.value) h.z = 99; this.broken = false; this.lit = -1;
    this.hurt = this.hold = this.tornT = this.whipT = this.painT = this.shardT = this.floodT = 9; this.blazeK = this.drain = this.iris = this.overK = this.one = this.flash = this.danger = this.slowK = this.blink = this.warmth = this.chordOn = this.outK = this.full = this.rise = this.endHot = this.gifts = this.born = this.hintA = 0;
    this.threaded = false; this.bare = -1; this.passT = 9; this.back = 0; this.cosAt = this.formS = -1; this.unfold = 1; this.leap.u.uG.value.z = 9; this.cosX = this.cosY = 0; this.round.u.uAge.value = 9;
    this.kick = this.sx = this.sy = this.svx = this.svy = this.camK = this.camV = 0; this.lx = this.ly = 0;
  }
  /** the reward: a pop for one, a dawn for many */
  private birth(p0: Vec, n: number, hue: number, out: boolean, chain: number): void {
    const p = { ...p0 }, c = this.isDark ? mix3(hue3(hue), [0.6, 0.8, 1.2], 0.75) : hue3(hue), big = out ? 1 : smooth(4, 10, n), S = out ? 3.6 + 0.05 * Math.min(n, 20) : Math.pow((n + 0.25 + 0.12 * Math.min(chain, 6)) / 3.3, 0.74), hold = out ? 0.09 : n >= 6 ? HOLD * (0.5 + 0.5 * big) : 0;
    this.motes?.u.uHot.value.set(...c); if (n >= 3 && !this.isDark) { this.hue = hue; this.born = 1; } if (hold > 0) { this.hold = -hold; this.holdAt = p; }
    this.bursts.add(B.star, p.x, p.y, c, S, hold + (n < 3 ? 1.3 : 2.4), Math.min(4.6 * S, 14), hold);
    this.bursts.embers(p.x, p.y, c, Math.min(8 + n * 11, 150), 2.2 + 1.1 * S, 0.8 + 0.45 * S, hold); if (n >= 6) this.bursts.embers(p.x, p.y, [1, 0.78, 0.45], Math.min(30 + n * 12, 150), 1.4 + S, 2.2, hold + 0.04, 0, 0.6);
    if (out) for (let i = 0; i < 3; i++) this.bursts.embers(p.x, p.y, hue3(hue + 0.25 * (i + 1)), 150, 4 + 2.4 * i, 2.6, hold + 0.03 * i);
    const go = () => { this.wave(p.x, p.y, 0.16 + 0.75 * S); this.kick += 0.10 + 0.42 * S; this.flash = Math.max(this.flash, Math.min(0.05 * S * S, 0.5)); if (n >= 3) this.push(Math.random() - 0.5, Math.random() - 0.5, 1.6 * S); }; if (hold > 0) this.later.push({ t: hold, f: go }); else go();
    if (S > 1.6) this.later.push({ t: hold + 0.13, f: () => this.wave(p.x, p.y, 1.1) }); if (out) this.later.push({ t: hold + 0.28, f: () => this.wave(p.x, p.y, 1.8) });
  }
  private flicks: { a: Vec; b: Vec; t: number; life: number; c: RGB; w: number }[] = [];
  private whipLine(a: Vec, b: Vec, c: RGB, w: number, life: number): void { this.flicks.push({ a: { ...a }, b: { ...b }, t: 0, life, c, w }); }

  // ------------------------------------------------------------------ frame
  render(view: View, dt: number): void {
    if (this.lost) return; dt = clamp(dt, 0, 0.1); if (!this.ready) { this.ready = true; this.warm(); } this.adapt(dt);
    const F = this.frame, S = this.sky.u, slow = clamp(view.slow ?? 1), tf = this.clock(view, dt), gt = this.still ? dt * Math.max(tf, 0) : dt * Math.max(slow, 0.12); this.world_(view, dt); F.uTime.value += dt * tf; F.uFlow.value += dt * 1.6 * tf - dt * 12 * this.back;
    for (let i = this.later.length - 1; i >= 0; i--) { const q = this.later[i]!; if ((q.t -= dt * Math.max(tf, 0)) <= 0) { this.later.splice(i, 1); q.f(); } }
    for (let i = 0; i < HITS; i++) { const h = F.uHits.value[i]!; h.z += dt * tf; if (h.z < 0) h.z = 99; }
    if (this.broken) this.reset(); const head = view.head, down = view.phase === 'down', over = view.phase === 'over', play = view.phase === 'play' || down, fin = view.phase === 'end' || view.one > 0; this.me.x = head.pos.x; this.me.y = head.pos.y;
    this.one = fin ? Math.max(view.phase === 'end' ? 1 : view.one, 0) : damp(this.one, 0, 3, dt); if (this.one < 1e-3) this.one = 0; this.overK = over ? damp(this.overK, 1, 2.6, dt) : damp(this.overK, 0, 9, dt); const o = this.one, fade = (1 - smooth(0.05, 0.45, o)) * (1 - smooth(0, 0.75, this.overK));
    this.lx = damp(this.lx, this.me.x * (1 - o), 1.6, dt); this.ly = damp(this.ly, this.me.y * (1 - o), 1.6, dt); this.level = view.level ?? 0; if (view.phase === 'title') this.hue = TITLE[this.level] ?? 0.56;

    // the world takes the colour of those you have become
    const want = hue3(o > 0 ? 0.09 : this.hue, 0.8); this.born = damp(this.born, 0, 1, dt); const wk = 1 - Math.exp(-dt * (0.55 + 1.6 * this.born)), W = this.world; for (let i = 0; i < 3; i++) W[i]! += (want[i]! - W[i]!) * wk;
    S.uLeft.value.set(W[0], W[1], W[2]).multiplyScalar(0.17); S.uRight.value.set(W[2] * 0.55 + W[0] * 0.25, W[0] * 0.18 + W[1] * 0.25, W[1] * 0.45 + W[2] * 0.6 + 0.15).multiplyScalar(0.17);
    S.uDim.value = (1 - 0.6 * smooth(0.3, 1, o)) * (1 - 0.55 * this.overK) * (1 - 0.5 * (this.floodT < 0.45 ? 1 - this.floodT / 0.45 : down ? this.drain : 0)); if (this.cosK > 0) S.uDim.value *= (1 - 0.5 * this.offerK * this.cosK) * (1 + 1.1 * smooth(0.3, 1, o) * this.cosK); S.uPar.value.set(this.lx * 0.12, this.ly * 0.12); S.uOpenSky.value = view.phase === 'title' ? 0.1 : 0.55; this.loops.u.uHue.value.set(W[0], W[1], W[2]);

    this.lines.begin(); this.whips.begin(); this.glints.b.begin(); this.grains.b.begin();
    this.full = damp(this.full, play && view.full >= 1 ? 1 : 0, 7, dt); this.rise = damp(this.rise, play ? clamp(view.full) : 0, 5, dt); this.twins = view.twist === 'mirror'; this.gifts = damp(this.gifts, (this.twins || view.gifts.includes('elsewhere')) && play ? 1 : 0, this.twins ? 9 : 4, dt);
    this.drawn(view, dt, play, fade); this.dark(view, dt, fade, o); this.sun(view, dt, gt, o); this.others(view, dt, fade); this.pitfall(view, gt); this.crowd(view, dt, gt, fade); this.jewels(view, dt, (1 - smooth(0, 0.08, o)) * (1 - smooth(0, 0.6, this.overK))); this.stars(view, o); this.burning(view, dt, play, fade); this.lights(view, dt, play, fade); this.calm.update(view, dt, fade);
    this.lines.end(); this.whips.end(); this.glints.b.end(this.glints.mesh); this.grains.b.end(this.grains.mesh); this.bursts.update(dt * tf); this.lens(view); this.round.update(this.gl, dt * Math.max(tf, 0), (1 - smooth(0.1, 0.5, o)) * (TILE.on ? 1 : 0));

    if (this.motes) { const m = this.motes.u; m.uTint.value.set(W[0], W[1], W[2]); m.uGain.value = (1 - 0.8 * smooth(0.2, 0.8, o)) * (1 - 0.6 * this.overK); m.uMe.value.set(this.me.x, this.me.y, head.vel.x * fade * 0.6, head.vel.y * fade * 0.6); this.motes.place(19600); m.uWay.value = tf < 0 ? -1 : 1; if (dt > 0) this.motes.step(this.gl, this.still ? dt * Math.abs(tf) : dt * (0.35 + 0.65 * slow)); }

    // camera: springs, and home again
    { const n = Math.max(1, Math.ceil(dt / 0.009)), h = dt / n; this.camV += this.kick * 9; this.kick = 0; for (let i = 0; i < n; i++) { this.svx += (-this.sx * 420 - this.svx * 27) * h; this.svy += (-this.sy * 420 - this.svy * 27) * h; this.sx += this.svx * h; this.sy += this.svy * h; this.camV += (-this.camK * 90 - this.camV * 11) * h; this.camK += this.camV * h; } }
    const c = this.cam, D = F.uDist.value; c.position.set(-this.sx, -this.sy, D * (1 - 0.045 * this.camK)); c.updateMatrixWorld(); F.uVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);

    const P = this.post.final.u; this.hurt += dt * 1.5; P.uHurt!.value.z = this.hurt; this.danger = damp(this.danger, play && !down && view.blaze <= 0 ? clamp(view.danger) : 0, 5, dt); this.slowK = damp(this.slowK, play && !down && !this.still ? 1 - slow : 0, 12, dt); P.uDanger!.value = this.danger * 0.8; P.uSlow!.value = this.slowK * 0.8; this.bodies.u.uSharp.value = Math.max(this.slowK, this.stillK * (1 - this.alive));
    const hs = this.toScreen(this.holdAt); P.uHold!.value.set(hs.x / this.w, 1 - hs.y / this.h, this.hold < 0 ? 1 : 0, 0); this.hold += dt; this.flash = damp(this.flash, 0, 7, dt); P.uExp!.value = 1 + Math.min(this.flash, 0.9); P.uTime!.value = F.uTime.value % 100; this.breath(view, dt, down, over); this.grade(dt, o);
    this.draw();
  }

  /** how fast time runs. Only in 'still' it is not 1 */
  private clock(v: View, dt: number): number {
    const on = v.twist === 'still' && v.phase !== 'title' && v.phase !== 'end', flow = clamp(v.flow ?? 1), back = clamp(v.back ?? 0); this.still = on; this.stillK = damp(this.stillK, on ? 1 : 0, 3, dt); if (this.stillK < 0.002) this.stillK = 0;
    this.flow = on ? flow : 1; this.back = on ? damp(this.back, back, 10, dt) : damp(this.back, 0, 8, dt); if (this.back < 0.004) this.back = 0; this.alive = damp(this.alive, on ? Math.max(flow, back) : 1, flow > this.alive ? 5 : 2.6, dt);
    return (this.tf = on ? (back > 0.5 ? -1.3 * Math.max(flow, back) : flow) : 1);
  }
  /** its size, its edge, whose it is */
  private world_(v: View, dt: number): void {
    const z = v.zoom > 0 ? v.zoom : 1; this.zoom = this.zoom < 0 ? z : damp(this.zoom, z, 3.6, dt); if (Math.abs(this.zoom - z) < 5e-4) this.zoom = z; if (this.zoomed !== this.zoom) { this.zoomed = this.zoom; this.optics(); }
    const T = v.tile, S = this.sky.u, was = TILE.on, o = this.one, near = 1 - smooth(0.30, 0.80, o); TILE.on = !!T && o < 0.82; if (T) { TILE.x = T.x; TILE.y = T.y; TILE.sx = T.x * near; TILE.sy = T.y * near; S.uTileV.value.set(T.x, T.y); } if (TILE.on) TILE.u.uTile.value.set(TILE.x, TILE.y); else TILE.u.uTile.value.set(0, 0); if (was !== TILE.on) this.motes?.reset();
    this.tileK = damp(this.tileK, T ? 1 : 0, 3, dt); if (this.tileK < 0.002) this.tileK = 0; else if (this.tileK > 0.998) this.tileK = 1; S.uTileK.value = this.tileK * (1 - smooth(0.4, 0.8, o)); S.uYou.value.set(v.head.pos.x, v.head.pos.y, 0, v.phase === 'title' ? 0.6 : (1 - this.overK) * near); S.uStarDim.value = (1 - 0.55 * this.back) * (1 - 0.75 * this.darkK); this.sky.stars.visible = this.tileK < 1 && this.cosK < 1; this.sky.tileStars.place(this.tileK > 0, TILE.x, TILE.y);
    this.larger(v, dt);
    this.sky.arcs.visible = this.back > 0.01; S.uTrails.value = this.back * 2.2;
    this.isDark = v.twist === 'dark' && v.phase !== 'title' && v.phase !== 'end'; this.darkK = damp(this.darkK, v.twist === 'dark' && v.phase !== 'end' ? 1 - smooth(0.1, 0.6, o) : 0, 2.6, dt); if (this.darkK < 0.002) this.darkK = 0; S.uUmbra.value = this.darkK; const mine = this.isDark ? Math.max(this.darkK, 0.6) : 0; this.bodies.u.uMine.value = mine; this.you.u.uBlade.value = this.line.u.uBlade.value = mine;
  }
  /** the sky shrinks with everything else while you grow. Within an act as fast as the bodies do, between two acts through a whole world */
  private larger(v: View, dt: number): void {
    const on = v.twist === 'scale', S = this.sky.u, o = this.one, K = this.motes?.u.uShrink.value; this.grows = on; this.cosK = damp(this.cosK, v.twist === 'scale' ? 1 : 0, 3, dt); if (this.cosK < 0.002) { this.cosK = 0; this.cosAt = -1; } else if (this.cosK > 0.998) this.cosK = 1; S.uCosK.value = this.cosK; this.offerK = damp(this.offerK, on && v.choosing ? 1 : 0, 4, dt); S.uStarDim.value *= 1 - this.cosK; if (K) K.set(1, 0);
    if (this.cosK > 0) { const s = Math.max(v.scale ?? 0, 0), n = Math.min(Math.floor(s + 1e-6), 6), f = Math.max(s - n, 0), title = v.phase === 'title', to = o > 0 ? 5 + 1.5 * smooth(0, 0.98, o) : title ? 0.25 : n + (f < 0.98 ? (f / 0.98) * 0.55 : 0.55 + ((f - 0.98) / 0.02) * 0.45), was = this.cosAt < 0 || Math.abs(to - this.cosAt) > 2.5 ? to : this.cosAt;
      this.cosAt = damp(was, to, o > 0 ? 30 : 7, dt); const z = Math.pow(COSMOS_STEP, was - this.cosAt); this.cosX = this.me.x + (this.cosX - this.me.x) * z; this.cosY = this.me.y + (this.cosY - this.me.y) * z; const l = Math.hypot(this.cosX, this.cosY); if (l > 9) { this.cosX *= 9 / l; this.cosY *= 9 / l; }
      if (K && dt > 0 && Math.abs(z - 1) > 1e-5) K.set(z, (1 - z) / dt); }
    { const C = this.sky.cosmos.u.uCalm.value; let g: Body | null = null; for (const b of v.bodies) if (b.size > 1.8 && b.falling < 0 && (!g || b.size > g.size)) g = b; const near = 1 - smooth(0.1, 0.5, o); C[0]!.set(this.me.x, this.me.y, 0.8, 0.86 * near); if (g) C[1]!.set(g.pos.x, g.pos.y, g.size * SIZE[g.kind], 0.86 * near); else C[1]!.w = 0; }
    this.become(v, dt);
    this.sky.cosmos.set(this.cosX, this.cosY, Math.max(this.cosAt, 0), this.cosK);
  }
  /** one size further: the ring round the old world closes, and you unfold as the next thing */
  private become(v: View, dt: number): void {
    const L = this.leap.u, G = L.uG.value, on = this.grows && v.phase !== 'title', u = on && v.act < 5 ? clamp(((v.scale ?? 0) - v.act - 0.98) / 0.02) : 0, me = this.me; G.z += dt;
    if (this.formS < 0 || u <= 0 || !on) this.form = v.act; else if (u > 0.97 && this.form === v.act) { this.form = v.act + 1; this.formS = this.form - 0.35; this.unfold = 0; G.z = 0; L.uNext.value.set(...TINTS[this.form]!); this.wave(me.x, me.y, 1.7); this.kick += 1; this.flash = Math.max(this.flash, 0.3); this.bursts.embers(me.x, me.y, TINTS[this.form]!, 130, 4.4, 1.5); }
    const closing = u > 0 && this.form === v.act; if (closing) { L.uFrom.value.set(...TINTS[v.act]!); L.uNext.value.set(...TINTS[v.act + 1]!); G.x = 4 * u; G.y = smooth(0, 0.12, u) * (1 - smooth(0.88, 1, u)); }
    L.uAt.value.set(me.x, me.y, 15 * Math.pow(2, -5.6 * u), closing ? smooth(0, 0.08, u) : 0); this.leap.mesh.visible = closing || (on && G.z < 1.5);
    this.formS = this.formS < 0 || Math.abs(this.formS - this.form) > 1 ? this.form : damp(this.formS, this.form, 9, dt); if (Math.abs(this.formS - this.form) < 0.004) this.formS = this.form; this.unfold = Math.min(1, this.unfold + dt / 0.7);
    const sp = Math.hypot(v.head.vel.x, v.head.vel.y); this.roll += dt * (0.35 + 0.16 * sp); const n = Math.floor(this.formS), k = this.formS - n, e = this.unfold - 1; this.self.u.uF.value.set(n, k, 1 + 2.2 * e * e * e + 1.2 * e * e, this.roll); this.cord.uForm.value.x = n; this.cord.uForm.value.y = k; this.self.u.uGrew.value = clamp((v.scale ?? 0) - v.act);
  }
  /** what the last picture gets on top: glass, time backwards, the moment without any light */
  private grade(dt: number, o: number): void {
    const P = this.post.final.u, h = this.toScreen(this.me); (P.uHere!.value as THREE.Vector2).set(h.x / this.w, 1 - h.y / this.h); (P.uStill!.value as THREE.Vector4).set(this.stillK * (1 - smooth(0.05, 0.5, o)), 0.10 + 2.1 * Math.pow(this.alive, 1.4), this.back, 0);
    if (this.passT < 1.5) { this.passT += dt; const t = this.passT, k = smooth(0, 0.1, t) * (1 - smooth(1.1, 1.45, t)), p = this.toScreen(this.passAt); if (this.iris < 0.02) P.uIris!.value.set(p.x / this.w, 1 - p.y / this.h, -0.08 + 0.10 * smooth(0.28, 0.5, t) + 2.2 * Math.pow(smooth(0.42, 1.35, t), 1.6), k); }
  }

  /** ablaze: the corona, the flames behind you, the fear of the others; and the line in pieces */
  private burning(v: View, dt: number, play: boolean, fade: number): void {
    const on = play && v.blaze > 0, t = this.frame.uTime.value, h = v.head; if (on) this.blazeLeft = clamp(v.blaze / (v.blazeOf || v.blaze)); this.blazeK = damp(this.blazeK, on ? 1 : 0, on ? 16 : 22, dt); if (this.blazeK < 0.004) this.blazeK = 0;
    // the last half second stutters, faster and faster: nobody is surprised when it ends
    const late = on ? 1 - clamp(v.blaze / 0.5) : 0, beat = late > 0 ? (Math.sin(late * (26 + 22 * late)) > -0.1 ? 1 : 0.16) : 1, k = this.blazeK * beat * fade, u = this.fire.u, sp = clamp(Math.hypot(h.vel.x, h.vel.y) / 10);
    this.fire.mesh.visible = k > 0.004; u.uAt.value.set(h.pos.x, h.pos.y, this.dir.x, this.dir.y); u.uB.value.set(this.blazeLeft, k, sp, clamp(this.burned / 9)); this.line.u.uFire.value.set(k, 1.1 + 2.3 * this.blazeLeft);
    this.bodies.u.uFear.value = this.blazeK * (on ? 0.35 + 0.65 * smooth(0, 0.5, v.blaze) : 1);
    { const w = this.fire2.u; this.fire2.mesh.visible = this.twins && k > 0.004; w.uAt.value.set(-h.pos.x, -h.pos.y, -this.dir.x, -this.dir.y); w.uB.value.copy(u.uB.value); this.fire2.place(); this.twin.u.uFire.value.set(this.twins ? k : 0, 1.1 + 2.3 * this.blazeLeft); this.shards2.mesh.visible = this.twins && this.shardT + dt < 0.72; this.shards2.u.uAge.value = this.shardT + dt; }
    this.fire.place(); this.shardT += dt; this.shards.mesh.visible = this.shardT < 0.72; this.shards.u.uAge.value = this.shardT;
    for (const s of v.sparks) { const c = hue3(s.hue), q = Math.hypot(s.vel.x, s.vel.y) || 1, l = Math.min(3 + q * 0.4, 7.4), a = smooth(0, 0.08, s.age) * fade; this.glints.b.set(0, s.pos.x, s.pos.y, 0.075, G.spark).set(1, c[0], c[1], c[2], 1.5 * a).set(2, 0, (s.vel.x / q) * l, (s.vel.y / q) * l, 0).next(); }
    // the run is lost: one ember, which leaves the middle to the words
    if (this.overK > 0.02) { const e = this.ember, up = e.y >= 0 ? 1 : -1, y = Math.abs(e.y) < 2.5 ? up * 2.5 : e.y; e.y += (y - e.y) * (1 - Math.exp(-dt * 0.9)); const br = 0.72 + 0.2 * Math.sin(t * 1.9) + 0.08 * Math.sin(t * 7.3); this.glints.b.set(0, e.x, e.y, 0.060, G.spark).set(1, 1, 0.36, 0.10, 0.95 * br * smooth(0.05, 0.6, this.overK)).set(2, 0, 0, 0, 0).next(); }
  }

  /** mirror: how the two halves would join right now: from each light to the other's line, and at the place your head has to reach a mark */
  private joining(v: View, dt: number, on: number): void {
    const j = this.twins ? v.join : null, near = j && on > 0 ? 1 - smooth(1.5, 5, j.gap) : 0; this.joinK = damp(this.joinK, near * (j && j.count ? 1 : 0.35), 12, dt); if (!j || j.gap < 0.45 || on < 0.01) return;
    const h = v.head.pos, dx = j.at.x - h.x, dy = j.at.y - h.y, L = Math.hypot(dx, dy) || 1, a = 0.3 / L, b = 1 - 0.12 / L, hot = j.count > 0, k = on * (hot ? 0.35 + 1.15 * near : 0.10 + 0.25 * near), c = hot ? GOLD : COLD; if (b <= a) return;
    for (const m of [1, -1]) { this.lines.add(m * (h.x + dx * a), m * (h.y + dy * a), m * (h.x + dx * b), m * (h.y + dy * b), c, k, 0, 1.7, 1); this.glints.b.set(0, m * j.at.x, m * j.at.y, 0.085, G.end).set(1, c[0], c[1], c[2], k).set(2, hot ? 1 : 0, near, 0, 0).next(); }
  }
  /** your lights go round you; a lost one leaves an empty ring */
  private lights(v: View, dt: number, play: boolean, fade: number): void {
    const n = Math.min(v.most, this.lamps.length), t = this.frame.uTime.value, first = this.lit < 0; if (first) this.lampN = n; this.lampN = damp(this.lampN, n, 5, dt); this.lampK = damp(this.lampK, play ? 1 : 0, 6, dt); this.lit = v.lives; if (this.lampK * fade < 0.01) return;
    for (let i = 0; i < n; i++) {
      const q = this.lamps[i]!, on = i < v.lives; if (first) { q.on = on; q.t = 9; } else if (q.on !== on) { q.on = on; q.t = 0; } q.t += dt;
      const die = on ? 0 : clamp(1 - q.t / 0.65), flare = on ? Math.exp(-q.t * 3.5) : Math.exp(-q.t * 5) * 1.3 * smooth(0, 0.1, die), one = on && v.lives === 1 ? 0.5 + 0.5 * Math.sin(t * 3.4) : 1, a = t * 0.62 + (i * 6.2832) / this.lampN, Q = (this.isDark ? 0.62 : 0.42) + 0.09 * this.full, R = Q + 0.30 * (die > 0 ? 1 - die * die : 0);
      const ring = on ? 0 : 1 - die, x = v.head.pos.x, y = v.head.pos.y, k = this.lampK * fade; if (ring > 0.02) this.glints.b.set(0, x + Q * Math.cos(a), y + Q * Math.sin(a), 0.042, G.life).set(1, 0.72, 0.80, 0.95, k * ring).set(2, 0, 0, 0, 0).next();
      if (on || die > 0) { const c: RGB = this.isDark ? (on ? [0.66, 0.86, 1.25] : [1, 0.72, 0.3]) : on ? [1, 0.84, 0.52] : [1, 0.34, 0.16]; this.glints.b.set(0, x + R * Math.cos(a), y + R * Math.sin(a), (this.isDark ? 0.072 : 0.042) * (1 + (v.lives === 1 && on ? 0.35 * one : 0)), G.life).set(1, c[0], c[1], c[2], k * (on ? smooth(0, 0.12, q.t) * (0.5 + 0.5 * one) : Math.pow(die, 0.8))).set(2, flare, 1, 0, 0).next(); if (this.twins && on) this.glints.b.set(0, -x - R * Math.cos(a), -y - R * Math.sin(a), 0.042, G.life).set(1, c[0], c[1], c[2], k * smooth(0, 0.12, q.t) * (0.5 + 0.5 * one)).set(2, flare, 1, 0, 0).next(); }
    }
  }

  private nightLine = 1;
  /** night: only what is lit is there. In the end the dark lifts */
  private dark(v: View, dt: number, fade: number, o: number): void {
    const N = this.night, on = v.twist === 'night' && v.phase !== 'end'; this.nightK = damp(this.nightK, on ? 1 : 0, 3.2, dt); if (this.nightK < 0.002) this.nightK = 0; const k = this.nightK * (1 - smooth(0.05, 0.55, o)); this.sky.u.uNight.value = k; if (this.motes) this.motes.u.uNight.value = k; if (this.nightK === 0) return;
    const S = v.sight ?? { head: 2.6, line: 1 }, h = v.head.pos, R = Math.max(S.head || 2.6, 0.3); this.nightLine = S.line || 1; N.begin(); N.head(h.x, h.y, R * 1.12, fade, mix3([1, 0.93, 0.82], [1, 0.70, 0.34], this.blazeK)); if (this.gifts > 0.05) N.head(-h.x, -h.y, R * 0.8, 0.75 * this.gifts * fade, [1, 0.72, 0.78]);
    for (const f of v.flares ?? []) { let sd = this.flareSeed.get(f); if (sd === undefined) { sd = Math.random() * 40; this.flareSeed.set(f, sd); } N.flare(f.pos.x, f.pos.y, f.r, clamp(f.life), sd); }
  }
  /** the dark sun: sky bent round it, and at the end it opens */
  private sun(v: View, dt: number, gt: number, o: number): void {
    const w = v.well, on = !!w && v.twist === 'well', W = this.wellAt, L = this.sky.u.uLens.value; if (w && on) { W.x = w.pos.x; W.y = w.pos.y; W.r = w.r; } this.wellK = on || ((v.one > 0 || v.phase === 'end') && this.wellK > 0.5) ? damp(this.wellK, 1, 2.4, dt) : damp(this.wellK, 0, 3.5, dt); if (this.wellK < 0.003) this.wellK = 0; this.wellPull = damp(this.wellPull, on ? clamp(w!.pull) : 0, 4, dt); this.wellHeat = damp(this.wellHeat, 0, 1.8, dt); this.wellT += gt * (1 + 1.6 * this.wellPull + 5 * o);
    const k = this.wellK, away = 1 - smooth(0.3, 0.9, o), x = W.x * away, y = W.y * away, R = W.r * (0.35 + 0.65 * k); this.well.mesh.visible = k > 0 && o < 0.9; this.well.u.uWell.value.set(x, y, R, k * (1 - 0.75 * this.overK)); this.well.u.uW.value.set(this.wellPull, this.wellHeat, smooth(0.02, 0.75, o), this.wellT);
    if (k > 0) L.set(x, y, Math.max(R * R * (2.5 + 1.1 * this.wellPull) * k * (1 - smooth(0.25, 0.8, o)), 1e-6), k * (1 - smooth(0.25, 0.8, o))); else L.set(0, 0, 1e-6, 0);
  }
  /** one like you: a hollow line, dull beads, rings to be broken; and what he is about to close */
  private others(v: View, dt: number, fade: number): void {
    const U = this.loops.uTheirs, O: readonly Other[] = v.others ?? []; for (const q of this.rivals) q.seen = false; let top = 0;
    for (const e of O) {
      let q = this.rivals.find((r) => r.id === e.id); if (!q) { q = this.rivals.find((r) => r.k <= 0) ?? this.rivals.find((r) => !O.some((w) => w.id === r.id)); if (!q) continue; q.id = e.id; q.k = 0; q.rings = e.rings; q.crack = 9; q.tell = q.phase = q.held = 0; }
      const b = this.mem.get(e.id)?.b ?? v.bodies.find((x) => x.id === e.id), p = b?.pos ?? e.line[0]; if (!p) continue; q.seen = true; q.c = cold(e.hue); q.x = p.x; q.y = p.y; q.beads = e.beads; q.fly = e.fly;
      if (e.rings < q.rings) q.crack = 0; q.rings = e.rings; const born = b?.born ?? 1, falls = !!b && b.falling >= 0; q.k = damp(q.k, falls ? 0.35 : 1, 6, dt) * (born < 1 ? 0.2 + 0.8 * born : 1); q.tell = damp(q.tell, clamp(e.tell), 20, dt); q.quiet = damp(q.quiet, e.after === 'you' ? 1 : 0, 10, dt); q.held = damp(q.held, b?.held ? 1 : 0, 14, dt);
      const vx = b?.vel.x ?? 0, vy = b?.vel.y ?? 0, sp = Math.hypot(vx, vy); if (sp > 0.2) { const k = 1 - Math.exp(-dt * 14); q.dx += (vx / sp - q.dx) * k; q.dy += (vy / sp - q.dy) * k; }
      q.strand.begin(e.line, p, q.c); q.strand.end();
    }
    this.rivals.forEach((q, i) => {
      if (!q.seen) { q.k = Math.max(0, q.k - dt / 0.35); if (!this.isDark) q.tell = 0; if (q.k <= 0) q.id = -1; } const on = q.id >= 0 && q.k > 0, k = q.k * fade; q.crack += dt; q.shade.show(on); q.mask.mesh.visible = on && k > 0.004; if (!on) { if (!this.isDark) this.loops.rival(i, q.strand, 0); return; }
      const [r, g, b] = q.c, s = q.strand, n = s.n, tell = q.tell, me = 0.28 + 0.72 * q.quiet; q.phase += dt * 6.2832 * (1.4 + 1.4 * tell); const beat = Math.sin(q.phase); q.shade.u.uCold.value.set(r, g, b); q.shade.u.uGain.value = k; q.shade.u.uTell.value = tell * me;
      const M = q.mask.u; M.uAt.value.set(q.x, q.y, SIZE.other, k); M.uCold.value.set(r, g, b); M.uR.value.set(q.rings, q.crack, tell * me, q.held); M.uWay.value.set(q.dx, q.dy, 0, 0);
      const gap = Math.min(0.27, Math.max(0.05, (s.len - 0.7) / Math.max(q.beads, 1))), count = Math.min(q.beads, 60); if (s.len > 0.8) for (let j = 0; j < count; j++) { const p = s.point(0.55 + j * gap, this.tmp); this.glints.b.set(0, p.x, p.y, 0.082 * clamp(0.45 + gap * 2.2, 0.5, 1), G.dull).set(1, r * 0.7 + 0.12, g * 0.7 + 0.12, b * 0.7 + 0.12, k).set(2, 0, 0, 0, 0).next(); }
      // his chord, and the place inside
      if (n > 6 && (tell > 0.01 || q.fly >= 0)) {
        const ex = s.data[(n - 1) * 4]!, ey = s.data[(n - 1) * 4 + 1]!, dx = q.x - ex, dy = q.y - ey, L = Math.hypot(dx, dy) || 1, a = 0.10 / L, z = 1 - 0.30 / L, ice = mix3(q.c, [0.95, 1, 1.15], 0.35 + 0.5 * tell), lit = q.quiet > 0.5 ? (beat > -0.15 ? 1 : 0.22) : 0.6;
        if (q.fly < 0 && z > a) { this.lines.add(ex + dx * a, ey + dy * a, ex + dx * z, ey + dy * z, ice, (0.35 + 2.4 * tell) * lit * me * k, 0, 1.0 + 1.1 * tell, tell > 0.6 && q.quiet > 0.5 ? 4 : 1); this.glints.b.set(0, ex, ey, 0.058, G.end).set(1, r, g, b, (0.35 + 0.7 * tell) * me * k).set(2, tell, tell, 0, 0).next(); }
        if (q.fly >= 0) { const f = clamp(q.fly), e = f * f * (3 - 2 * f), x = ex + dx * e, y = ey + dy * e; this.whips.add(ex, ey, x, y, ice, 3.2 * k, 0, 2.2, 5); this.glints.b.set(0, x, y, 0.11, G.spark).set(1, r, g, b, 2.2 * k).set(2, 0, (dx / L) * 7, (dy / L) * 7, 0).next(); }
      }
      this.loops.rival(i, s, (q.fly >= 0 ? 1 : 0.10 * smooth(0, 0.08, tell) + 0.80 * tell) * (0.22 + 0.78 * q.quiet) * k); if (tell * me >= top) { top = tell * me; U.uCold.value.set(r * 0.55, g * 0.62, b); U.uTell.value.set(tell * me, q.phase * 0.5, q.quiet, 0); }
    });
    this.scrapT += dt; this.theirsT += dt; const S = this.scrapShade; S.show(this.scrapT < 0.65); if (this.scrapT < 0.65) { const k = this.scrapT / 0.65; S.u.uFrom.value = this.scrapAt + (this.scrap.len - this.scrapAt) * (1 - Math.pow(1 - k, 2.2)); S.u.uGain.value = Math.pow(1 - k, 1.2) * fade; S.u.uHotEnd.value = 1 - k; }
  }

  /** pain at the edges; the last breath; the light that floods back */
  private breath(v: View, dt: number, down: boolean, over: boolean): void {
    const P = this.post.final.u, uv = (p: Vec) => { const s = this.toScreen(p); return [s.x / this.w, 1 - s.y / this.h] as const; };
    this.painT += dt; P.uPain!.value = this.painT < 0.25 ? Math.pow(1 - this.painT / 0.25, 1.3) : 0;
    if (this.floodT < 0.45) { this.floodT += dt; if (this.floodT >= 0.45) this.drain = this.iris = 0; } else { this.drain = damp(this.drain, down ? 1 : over ? 0.7 : 0, down ? 7 : over ? 3 : 9, dt); this.iris = damp(this.iris, down ? 1 : 0, down ? 7 : over ? 1.8 : 9, dt); }
    const k = this.floodT < 0.45 ? this.floodT / 0.45 : 0, f = uv(this.floodAt), h = uv(this.me), span = 2 * this.frame.uDist.value * TAN; P.uFlood!.value.set(f[0], f[1], (Math.hypot(this.w / this.h, 1) + 0.25) * (1 - Math.pow(1 - k, 1.25)), k > 0 ? 1 : 0);
    if (down) this.irisR = (3.4 + 8 * Math.pow(clamp(v.breath), 1.25)) / span + 0.03; P.uIris!.value.set(h[0], h[1], this.irisR, this.iris); P.uDrain!.value = this.drain; this.bodies.u.uClear.value = down || k > 0 ? this.drain : 0;
  }

  /** you, your line, and what a click would take */
  private drawn(v: View, dt: number, play: boolean, fade: number): void {
    const s = this.strand, h = v.head, Y = this.you.b, title = v.phase === 'title', c = v.chord, flying = play && c.fly >= 0; const base: RGB = this.isDark ? [0.5, 0.72, 1.2] : this.grows ? mix3([1, 0.62, 0.30], TINTS[this.form]!, 0.6) : [1, 0.62, 0.30], own = this.grows ? this.cosK : 0;
    s.begin(v.line, h.pos, base); for (const b of v.beads) { const w = this.was.get(b), i = s.near(b.pos.x, b.pos.y); if (!this.isDark && i >= 0 && s.off(i, b.pos.x, b.pos.y) < 0.16) s.dye(b.pos.x, b.pos.y, hue3(b.hue), (w ? 1.4 : 0) * Math.exp(-b.age * 3.5)); }
    for (const b of v.bodies) if (b.lean > 0.02 && b.falling < 0) s.strain(b.pos.x, b.pos.y, b.kind === 'heavy' ? 0.25 + 0.75 * b.lean : 0.5 * b.lean, SIZE[b.kind] * (b.size ?? 1) * 0.9 + 0.08); if (this.twins) for (const b of v.bodies) if (b.lean > 0.02 && b.falling < 0) s.strain(-b.pos.x, -b.pos.y, b.kind === 'heavy' ? 0.25 + 0.75 * b.lean : 0.5 * b.lean, SIZE[b.kind] * 0.9 + 0.08); s.end();
    const u = this.line.u; const line = 1 - smooth(0, 0.06, this.one); const mend = this.shardT < 0.7 ? smooth(0.18, 0.62, this.shardT) : 1; u.uGain.value = fade * line * mend * (flying ? 1 + 0.7 * c.fly : 1); u.uTo.value = mend < 1 ? 0.3 + mend * (s.len + 0.3) : 1e5; /* it broke: it lights up again from you */ u.uFull.value = this.full; u.uWide.value = 1 + (WIDE[this.form]! - 1) * own; this.line.show(fade > 0.01); this.cord.show(fade > 0.01 ? own : 0); this.twin.show(this.gifts > 0.02 && fade > 0.01); this.twin.u.uGain.value = (this.twins ? 1 : 0.8) * this.gifts * fade * line * mend * (this.twins && flying ? 1 + 0.7 * c.fly : 1); this.twin.u.uFull.value = this.full * 0.3; this.twin.u.uWide.value = this.twins ? 0.95 : 0.62; this.twin.u.uOwn.value = this.twins ? 0.55 : 0; this.twin.u.uTo.value = this.twins ? u.uTo.value : 1e5;
    this.tornT += dt; this.rag.show(this.tornT < 0.6); if (this.tornT < 0.6) { const k = this.tornT / 0.6, r = this.rag.u; r.uFrom.value = this.tornAt + (this.torn.len - this.tornAt) * (1 - Math.pow(1 - k, 2.2)); r.uGain.value = Math.pow(1 - k, 1.3) * fade; r.uHotEnd.value = 1 - k; const w = this.rag2.u; w.uFrom.value = r.uFrom.value; w.uGain.value = r.uGain.value; w.uHotEnd.value = 1 - k; } this.rag2.show(this.twins && this.tornT < 0.6);

    // your two ends
    const n = s.n, len = s.len, on = n > 2 && (play || title) ? smooth(0.5, 1.6, len) * fade * line * mend : 0, ex = n ? s.data[(n - 1) * 4]! : h.pos.x, ey = n ? s.data[(n - 1) * 4 + 1]! : h.pos.y, dx = h.pos.x - ex, dy = h.pos.y - ey, L = Math.hypot(dx, dy) || 1;
    const prey = play && c.ready && c.count > 0; let out = false; if (play && v.full >= 1 && c.count === 0 && v.act < 5) for (const b of v.bodies) if (b.falling < 0 && !b.gift) { out = true; break; }
    this.warmth = damp(this.warmth, prey || flying || (out && c.ready) ? 1 : 0, 16, dt); this.chordOn = damp(this.chordOn, play && (c.ready || flying) ? 1 : 0, 13, dt); this.outK = damp(this.outK, out ? 1 : 0, 9, dt); this.endHot = damp(this.endHot, 0, 5, dt);
    const area = this.loops.u.uChord.value; area.set((0.05 + 0.95 * this.chordOn) * on * (play ? 1 : 0), this.warmth, this.outK, clamp((c.count - 1) / 7));
    if (this.isDark) { area.x = 0; this.blade(c.ready, c.count, dt, on, fade); } else if (this.darkK > 0 || this.bladePhase > 0) { this.bladePhase = 0; this.loops.rival(0, this.strand, 0); }
    const ink = this.isDark ? ([0.75, 0.9, 1.2] as RGB) : mix3(mix3(COLD, this.world, 0.25), GOLD, this.warmth);
    if (play && on > 0.01 && L > 0.7 && !flying) for (const m of this.gifts > 0.05 ? [1, -1] : [1]) { const a = 0.22 / L, b = 1 - 0.36 / L; this.lines.add(m * (ex + dx * a), m * (ey + dy * a), m * (ex + dx * b), m * (ey + dy * b), m > 0 ? ink : ROSY, (0.07 + 0.20 * this.chordOn + 0.95 * this.warmth) * on * (m > 0 ? 1 : (this.twins ? 0.9 : 0.55) * this.gifts) * (1 - 0.75 * this.joinK), 0, 1.05 + 0.35 * this.warmth, 1); }
    this.joining(v, dt, play && !flying ? fade * line * mend : 0);
    if (on > 0.01 && !flying) { const e = mix3(mix3(ink, SILVER, 0.4 * (1 - this.warmth)), RED, this.isDark ? 0 : this.endHot); for (const m of this.gifts > 0.05 ? [1, -1] : [1]) this.glints.b.set(0, m * ex, m * ey, 0.066 * (m > 0 ? 1 : 0.75), G.end).set(1, ...(m > 0 ? e : ROSY), on * (0.45 + 0.4 * this.chordOn + 0.35 * this.warmth) * (m > 0 ? 1 : this.gifts)).set(2, this.warmth, title ? 0 : clamp(c.wait) * smooth(1.2, 2, len), 0, 0).next(); }

    // the far end comes to you
    this.whipT += dt; if (flying) { const k = clamp(c.fly), e = k * k * (3 - 2 * k), x = ex + dx * e, y = ey + dy * e; this.whipA.x = ex; this.whipA.y = ey; this.whipB.x = x; this.whipB.y = y; this.whipT = 0; for (const m of this.gifts > 0.05 ? [1, -1] : [1]) this.glints.b.set(0, m * x, m * y, 0.12, G.spark).set(1, ...(this.isDark ? ink : m > 0 ? mix3(GOLD, WARM, 0.3) : ROSY), 2.4).set(2, 0, (m * dx / L) * 7, (m * dy / L) * 7, 0).next(); }
    if (this.whipT < 0.13) { const k = 1 - this.whipT / 0.13, q = flying ? 0 : 1 - k * k, A = this.whipA, B_ = this.whipB, x = A.x + (B_.x - A.x) * q, y = A.y + (B_.y - A.y) * q; this.whips.add(x, y, B_.x, B_.y, this.isDark ? [0.8, 0.94, 1.2] : mix3(GOLD, WARM, 0.55), 5 * k, 0, 3 * (0.4 + 0.6 * k), 5); if (this.gifts > 0.05) this.whips.add(-x, -y, -B_.x, -B_.y, ROSE, 2.6 * k, 0, 2 * k, 5); }
    for (let i = this.flicks.length - 1; i >= 0; i--) { const q = this.flicks[i]!, k = 1 - q.t / q.life; if (k <= 0) { this.flicks.splice(i, 1); continue; } this.whips.add(q.a.x, q.a.y, q.b.x, q.b.y, q.c, 3 * k * k, 0, q.w * k, 5); q.t += dt; }

    // the head
    const sp = Math.hypot(h.vel.x, h.vel.y); if (sp > 0.2) { const k = 1 - Math.exp(-dt * 20); this.dir.x += (h.vel.x / sp - this.dir.x) * k; this.dir.y += (h.vel.y / sp - this.dir.y) * k; const l = Math.hypot(this.dir.x, this.dir.y) || 1; this.dir.x /= l; this.dir.y /= l; }
    this.blink = damp(this.blink, v.safe > 0 && v.blaze <= 0 && play ? 1 : 0, 10, dt); this.you.u.uBlink.value = this.blink; this.you.u.uFull.value = this.full; this.you.u.uRise.value = this.rise; Y.begin();
    if (fade > 0.01) { Y.set(0, h.pos.x, h.pos.y, YOU, fade * (1 - 0.78 * own)).set(1, this.dir.x, this.dir.y, clamp(sp / 10), 0).set(2, this.world[0], this.world[1], this.world[2], 0).next(); if (this.gifts > 0.05) Y.set(0, -h.pos.x, -h.pos.y, YOU * (this.twins ? 1 : 0.75), (this.twins ? 1 : 0.7) * this.gifts * fade).set(1, -this.dir.x, -this.dir.y, clamp(sp / 10), 1).set(2, 1, 0.5, 0.6, 0).next(); } Y.end(this.you.mesh); this.self.mesh.visible = own * fade > 0.01; this.self.u.uAt.value.set(h.pos.x, h.pos.y, 0, own * fade); this.self.u.uW.value.set(this.dir.x, this.dir.y, clamp(sp / 10), this.blink); if (TILE.on && play && fade > 0.01) { this.glints.b.set(0, h.pos.x, h.pos.y, 0.2, G.mark).set(1, 1, 0.88, 0.66, 0.75 * fade).set(2, 0, 0, 0, 0).next(); this.glints.b.alone(); }
    const ht = v.hint; if (ht) { this.hintAt.x = ht.pos.x; this.hintAt.y = ht.pos.y; this.hintAt.r = ht.r; } this.hintA = damp(this.hintA, ht && play ? clamp(ht.a) : 0, 7, dt); const hu = this.hint.u; hu.uAt.value.set(this.hintAt.x, this.hintAt.y, this.hintAt.r, this.hintA); hu.uRun.value = (this.frame.uTime.value * (this.twins ? 0.25 : 0.42)) % 1; hu.uTwo.value = this.twins ? 1 : 0; this.loops.u.uTwin.value = this.twins ? 1 : 0; this.hint.place(); this.hint.mesh.visible = this.hintA > 0.01;
  }

  private jewels(v: View, dt: number, fade: number): void {
    const J = this.glints.b, room = this.strand.len / Math.max(1, v.beads.length), size = 0.073 * clamp(0.35 + 0.65 * (room / 0.30), 0.42, 1);
    for (let i = v.beads.length - 1; i >= 0; i--) {
      const b = v.beads[i]!, c = this.isDark ? mix3(hue3(b.hue), [0.62, 0.82, 1.2], 0.72) : hue3(b.hue); let w = this.was.get(b); if (!w) { w = { x: b.pos.x, y: b.pos.y }; this.was.set(b, w); } const vx = dt > 0 ? nearX(b.pos.x - w.x) / dt : 0, vy = dt > 0 ? nearY(b.pos.y - w.y) / dt : 0, sp = Math.hypot(vx, vy); w.x = b.pos.x; w.y = b.pos.y;
      const f = Math.exp(-b.age * 3.2), k = i / Math.max(v.beads.length, 14);
      if (this.grows) { let q = this.forms.get(b); if (q === undefined) { q = this.form; this.forms.set(b, q); } this.grains.b.set(0, b.pos.x, b.pos.y, size * 1.18 * (1 - 0.18 * k) * (1 + 0.45 * f), q).set(1, c[0], c[1], c[2], fade).set(2, (b.hue * 7.31 + i * 0.618) % 1, 0.75 * f, 0, 0).next(); }
      else J.set(0, b.pos.x, b.pos.y, size * (1 - 0.22 * k) * (1 + 0.45 * f), G.bead).set(1, c[0], c[1], c[2], fade).set(2, 0.75 * f, 0, 0, 0).next(); if (this.twins && this.gifts > 0.05) J.set(0, -b.pos.x, -b.pos.y, size * (1 - 0.22 * k) * (1 + 0.45 * f), G.bead).set(1, c[0], c[1], c[2], fade * this.gifts).set(2, 0.75 * f, 0, 0, 0).next();
      if (sp > 5) { const q = Math.min((sp - 5) / 14, 1) * Math.min(1, 14 / v.beads.length), l = Math.min(sp * 0.35, 7); J.set(0, b.pos.x, b.pos.y, 0.062, G.spark).set(1, c[0], c[1], c[2], q * 0.8 * fade).set(2, 0, (vx / sp) * l, (vy / sp) * l, 0).next(); }
    }
    const t = this.frame.uTime.value; for (const l of v.loose) { const c = hue3(l.hue), life = clamp(l.life), low = 1 - clamp(life / 0.3), gut = low > 0 ? (1 - 0.5 * low) * (0.62 + 0.38 * Math.sin(t * (17 + 13 * low) + l.id * 2.1) * Math.sin(t * 7.7 + l.id)) : 1; J.set(0, l.pos.x, l.pos.y, 0.082 * (1 + 0.20 * Math.sqrt(Math.max(0, l.n - 1))), G.loose).set(1, c[0], c[1], c[2], smooth(0, 0.05, life) * fade).set(2, life, l.n, gut, (l.id * 0.618) % 1).next(); }
  }

  private crowd(v: View, dt: number, gt: number, fade: number): void {
    const T = this.trails, D = this.bodies.b, me = this.me, W = this.kin.b; T.begin(gt); D.begin(); W.begin(); for (const m of this.mem.values()) m.seen = false;
    for (const b of v.bodies) {
      let m = this.mem.get(b.id); if (!m) { const row = this.free.pop(); if (row === undefined) continue; m = { row, fall: 0, held: 0, near: 0, lean: 0, dx: 0, dy: 1, sp: 0, seed: ((b.id * 0.618) % 1 + 1) % 1, show: 1, seen: true, seenK: 1, old: 0, form: v.act - ((b.size ?? 1) < 0.6 ? 1 : 0), daze: 0, b, px: b.pos.x, py: b.pos.y, vx: 0, vy: 0 }; this.mem.set(b.id, m); T.reset(row, b.pos.x, b.pos.y, 0);
        if (this.grows && b.stun > 0.4 && b.size < 1.7) { this.bursts.add(B.burn, b.pos.x, b.pos.y, [0.62, 0.8, 1.1], 0.38, 0.34, 1.2); this.bursts.embers(b.pos.x, b.pos.y, [0.6, 0.78, 1.1], 12, 2.4, 0.5); } /* it came off a giant */ }
      m.seen = true; m.b = b; m.show = 1; m.old += dt;
    }
    for (const [id, m] of this.mem) {
      const b = m.b, falls = b.falling >= 0; if (!m.seen) { m.show -= dt / (falls ? 0.22 : 0.3); if (m.show <= 0) { this.mem.delete(id); this.free.push(m.row); continue; } }
      const gift = !!b.gift, r = gift ? 0.26 : SIZE[b.kind] * (b.size ?? 1), c = gift ? GOLD : hue3(b.hue), sp = Math.hypot(b.vel.x, b.vel.y);
      m.fall = damp(m.fall, falls ? 1 : 0, 24, dt); m.held = damp(m.held, b.held || falls ? 1 : 0, 14, dt); m.sp = damp(m.sp, sp, 12, dt); m.lean = damp(m.lean, b.lean, 14, dt);
      const ax = b.tell > 0 ? b.aim.x : b.vel.x, ay = b.tell > 0 ? b.aim.y : b.vel.y, al = Math.hypot(ax, ay); if (al > 0.05) { const k = 1 - Math.exp(-dt * 14); m.dx += (ax / al - m.dx) * k; m.dy += (ay / al - m.dy) * k; const l = Math.hypot(m.dx, m.dy) || 1; m.dx /= l; m.dy /= l; }
      const mir = this.mine(b.pos) === b.pos ? 1 : -1, tx = nearX(me.x * mir - b.pos.x), ty = nearY(me.y * mir - b.pos.y), tl = Math.hypot(tx, ty) || 1; m.near = damp(m.near, b.kind === 'sleeper' ? 0 : 1 - smooth(0.5, 2.6, tl), 8, dt);
      const rival = b.kind === 'other', seen = Math.max(clamp(b.seen ?? 1), m.fall, v.phase === 'down' ? 0.6 * (1 - smooth(2.8, 4.4, tl)) : 0, 1 - this.nightK), whole = m.show * fade * (rival ? 0 : 1), z = b.size ?? 1, plain = this.grows && !gift, gk = plain && b.kind !== 'sleeper' ? smooth(1.25, 1.75, r / 0.26) : 0, grain = plain ? 1 - smooth(0.46, 0.64, z) : 0, kin = plain && b.kind !== 'sleeper', show = whole * (1 - grain), dark = b.kind === 'sleeper' ? 0 : 1, spent = b.kind === 'swift' && b.stun > 0 ? 1 : clamp(b.stun * 2.5) * 0.6;
      T.put(m.row, b.pos.x, b.pos.y, Math.max(m.fall * 2, this.bodies.u.uMine.value), Math.min(r, 0.6), show * (1 - gk) * b.born * seen * (1 - this.back) * (this.isDark ? 0.6 : 1), dark, this.isDark ? [1, 0.6, 0.24] : c); if (this.still) this.moves(b, m, r, dt, show);
      const daze = kin && z > 1.7 && b.stun > 0 ? clamp(b.stun / 1.7) : 0; if (daze > 0 && m.daze <= 0) { this.wave(b.pos.x, b.pos.y, 1.2); this.kick += 0.3; this.bursts.embers(b.pos.x, b.pos.y, [1, 0.7, 0.32], 70, 1.6 + r * 1.6, 0.8); } m.daze = daze;
      if (kin && show > 0.004) W.set(0, b.pos.x, b.pos.y, r * (1 - 0.6 * m.fall), m.seed).set(1, tx / tl, ty / tl, m.held, m.near).set(2, c[0], c[1], c[2], show * (1 - 0.96 * m.fall)).set(3, this.frame.uTime.value * 0.09 * (m.seed > 0.5 ? 1 : -1) + m.seed * 6, b.dart ? 0.6 : b.tell, z > 1.7 ? 0 : spent, Math.max(m.form, 0)).set(4, m.dx, m.dy, clamp(m.sp / 8), b.born).set(5, b.kind === 'swift' ? 1 : 0, clamp(b.kind === 'heavy' ? m.lean : m.lean * 0.5), b.was ? 0.5 + 1.5 * Math.exp(-m.old * 1.6) : 0, daze).next();
      if (grain > 0 && whole > 0) { const t = this.frame.uTime.value, w = 0.7 + 0.3 * Math.sin(t * (1.6 + m.seed * 2) + m.seed * 60), q = mix3(c, GOLD, 0.55); if (m.form >= 0) this.grains.b.set(0, b.pos.x, b.pos.y, 0.055 + r * 0.32, m.form).set(1, q[0], q[1], q[2], (0.85 + 0.3 * w) * grain * whole * b.born).set(2, m.seed, 0, 1, 0).next(); else this.glints.b.set(0, b.pos.x, b.pos.y, 0.035 + r * 0.30, G.spark).set(1, q[0], q[1], q[2], 1.9 * w * grain * whole * b.born).set(2, 0, 0, 0, 0).next(); }
      if (m.seen && !kin) D.set(0, b.pos.x, b.pos.y, r * (1 - 0.5 * m.fall), gift ? GIFT : KIND[b.kind]).set(1, m.dx, m.dy, clamp(m.sp / 8), m.held).set(2, c[0], c[1], c[2], b.born).set(3, spent, m.near, b.dart ? 0.6 : b.tell, show * (1 - 0.96 * m.fall)).set(4, tx / tl, ty / tl, clamp(b.kind === 'heavy' ? m.lean : m.lean * 0.5), m.seed + (b.was ? 2 + Math.round(100 * Math.exp(-m.old * 1.6)) : 0)).set(5, seen, 0, 0, 0).next(); m.seenK = seen;
      if (falls && m.show > 0.05) { const l = Math.min(sp * 0.4, 7) / Math.max(sp, 1e-3); this.glints.b.set(0, b.pos.x, b.pos.y, 0.05 + r * 0.26, G.spark).set(1, c[0], c[1], c[2], 1.25 * m.fall * m.show * fade).set(2, 0, b.vel.x * l, b.vel.y * l, 0).next(); }
      if (!m.seen) continue;
      if (b.tell > 0) { const k = b.tell, L = 9; this.lines.add(b.pos.x + b.aim.x * r * 2, b.pos.y + b.aim.y * r * 2, b.pos.x + b.aim.x * L, b.pos.y + b.aim.y * L, RED, (0.35 + 1.9 * k * k) * fade * (0.45 + 0.55 * seen), 0, 0.6 + 3 * (1 - k) * (1 - k), 2); }
      if (b.mate > b.id) { const q = this.mem.get(b.mate); if (q?.seen) { const dx = nearX(q.b.pos.x - b.pos.x), dy = nearY(q.b.pos.y - b.pos.y), p = { x: b.pos.x + dx, y: b.pos.y + dy }, l = Math.hypot(dx, dy) || 1, a = Math.min((r * 1.05) / l, 0.45); this.lines.add(b.pos.x + dx * a, b.pos.y + dy * a, p.x - dx * a, p.y - dy * a, SILVER, (0.75 + 0.6 * Math.max(m.held, q.held)) * Math.min(b.born, q.b.born) * Math.min(seen, q.seenK) * fade, 0, 1.0, 6, m.seed); } }
    }
    if (v.will && this.isDark && v.phase === 'play') this.wills(v, fade); T.end(); W.end(this.kin.mesh); D.end(this.bodies.mesh);
  }
  /** time stands: a hair of light says where each of them was going. Time runs back: light runs ahead of them, to where they came from */
  private moves(b: Body, m: Mem, r: number, dt: number, show: number): void {
    if (dt > 0) { const k = 1 - Math.exp(-dt * 12); m.vx += (nearX(b.pos.x - m.px) / dt - m.vx) * k; m.vy += (nearY(b.pos.y - m.py) / dt - m.vy) * k; } m.px = b.pos.x; m.py = b.pos.y; if (b.kind === 'sleeper' || b.falling >= 0 || b.gift) return; const x = b.pos.x, y = b.pos.y, sp = Math.hypot(m.vx, m.vy), a = show * b.born;
    if (this.back > 0.02 && sp > 0.15) { const u = m.vx / sp, w = m.vy / sp, L = Math.min(0.7 + sp * 0.34, 3); this.lines.add(x + u * r * 0.7, y + w * r * 0.7, x + u * (r + L), y + w * (r + L), [0.45, 0.72, 1.1], 0.95 * this.back * a, 0, (r * 0.62) / this.frame.uUnit.value, 7); }
    const v = Math.hypot(b.vel.x, b.vel.y), f = this.stillK * (1 - smooth(0.05, 0.4, this.alive)) * (1 - this.back) * a; if (f > 0.02 && v > 0.3 && b.tell <= 0) { const u = b.vel.x / v, w = b.vel.y / v, L = 0.30 + 0.10 * Math.min(v, 7); this.lines.add(x + u * r * 1.5, y + w * r * 1.5, x + u * (r * 1.5 + L), y + w * (r * 1.5 + L), [0.62, 0.84, 1.15], 0.55 * f, 0, 0.9, 0); }
  }
  /** all of you hang on one will */
  private wills(v: View, fade: number): void {
    const w = v.will!, p = w.pos, k = this.darkK * fade; for (const m of this.mem.values()) { const b = m.b; if (!m.seen || b.falling >= 0) continue; const dx = p.x - b.pos.x, dy = p.y - b.pos.y, l = Math.hypot(dx, dy) || 1, r = SIZE[b.kind] * (b.size ?? 1), a = (r * 1.25) / l, z = 1 - 0.42 / l; if (z <= a) continue; const c: RGB = m.held > 0.5 ? [0.75, 0.9, 1.15] : [1, 0.58, 0.22]; this.lines.add(b.pos.x + dx * a, b.pos.y + dy * a, b.pos.x + dx * z, b.pos.y + dy * z, c, (0.20 + 0.34 * Math.exp(-l * 0.35)) * k * b.born * (1 - 0.6 * w.burst), 0.05 * (m.seed - 0.5), 0.75, 6, m.seed); }
    this.glints.b.set(0, p.x, p.y, 0.105, G.will).set(1, 1, 0.62, 0.26, k).set(2, clamp(w.ready), clamp(w.burst), 0, 0).next();
  }
  /** the light's line as its prey sees it: a blade; and the place it is about to close */
  private blade(ready: boolean, count: number, dt: number, on: number, fade: number): void {
    const U = this.loops.uTheirs, k = ready && count > 0 ? 1 : 0; this.bladePhase += dt * 6.2832 * (0.8 + 0.8 * k); this.rivals[0]!.tell = damp(this.rivals[0]!.tell, k, 12, dt); const t = this.rivals[0]!.tell; U.uCold.value.set(0.52, 0.74, 1.25); U.uTell.value.set(0.3 + 0.7 * t, this.bladePhase, 1, 0); this.loops.rival(0, this.strand, (0.16 + 0.84 * t) * (ready ? 1 : 0.35) * on * fade);
  }

  private pitfall(v: View, gt: number): void {
    const K = this.sky.u.uSuck.value, L = this.loops, turn = this.sky.u.uTurn.value; for (const p of this.pits.values()) p.seen = false; let i = 0, top = 0; turn.w = 0; L.ever.visible = false;
    for (const h of v.hollows) { if ((h.theirs && !h.total) || h.id === this.bare) continue; // only you were inside: 'circled' shows it; once round the world: the thread itself is the picture
      let p = this.pits.get(h.id); if (!p) { if (h.state !== 0) continue; const row = this.rows.pop(); if (row === undefined) continue; let ext = 0.3; for (const q of h.poly) ext = Math.max(ext, Math.hypot(q.x - h.c.x, q.y - h.c.y)); p = { row, h, ext, seed: Math.random() * 50, t: 0, done: -1, suck: 0, seen: true, warm: 0, c: hue3(h.hue) }; this.pits.set(h.id, p); L.put(row, h.poly); }
      p.seen = true; p.h = h; if (h.state !== 0 && p.done < 0) p.done = 0;
    }
    for (const [id, p] of this.pits) {
      const h = p.h; if (!p.seen && p.done < 0) p.done = 0; const over = p.done >= 0, k = over ? 1 : clamp(h.life > 0 ? h.age / h.life : 1), n = h.total, c = p.c = h.theirs ? this.thief(h.poly[0] ?? h.c, h.hue) : mix3(p.c, hue3(h.hue), 1 - Math.exp(-gt * 8)); let size: number, show = 1, line = 1, round = 0, spin = 0, R = Math.max(h.r, 0.25);
      if (h.out) { const e = smooth(0.70, 1, k); size = (1 + 0.05 * Math.sin(p.t * 26) * (1 - e) * smooth(0, 0.3, k)) * (1 - 0.95 * e * e); round = smooth(0.15, 0.8, k); spin = -0.5 * k * k; show = over ? Math.max(0, 1 - p.done / 0.25) : 1; line = over ? 0 : 1.5; }
      else if (n > 0) { size = 1 - 0.955 * Math.pow(k, 1.7); round = smooth(0.1, 0.9, k) * 0.85; spin = 1.5 * k * k; show = over ? Math.max(0, 1 - p.done / 0.12) : 1; line = over ? 0 : 1; }
      else { const t = p.t / 0.5; size = 1 - 0.05 * smooth(0, 1, t); show = Math.max(0, 1 - t); show *= show; line = 0.16; }
      p.suck = over ? damp(p.suck, 0, 13, gt) : n > 0 ? smooth(0, 0.85, k) * (0.30 + 0.62 * smooth(1, 9, n)) : 0; if (i < 4 && p.suck > 0.004 && !h.out) K[i++]!.set(h.c.x, h.c.y, Math.min(Math.max(R, 0.5) * (0.9 + 0.35 * k), TILE.on ? 1.7 : 99), p.suck);
      if (h.out) { const a = over ? 1 - smooth(0.02, 0.62, p.done) : smooth(0.03, 0.55, k); turn.set(h.c.x, h.c.y, Math.max(R, 0.7), TILE.on ? 0 : a); const s = over ? Math.max(0, 1 - p.done / 0.3) : smooth(0, 0.08, k); if (s > 0.003) { const e = (L.ever.material as THREE.RawShaderMaterial).uniforms; e.uE!.value.set(h.c.x, h.c.y, Math.max(R, 0.5), k); e.uF!.value.set(s, p.seed, p.t, Math.max(size, 0.1)); L.ever.visible = true; } if (i < 4 && !over) K[i++]!.set(h.c.x, h.c.y, TILE.on ? 1.7 : 5.5, 0.35 * smooth(0.3, 1, k)); }
      if (show > 0.004) { L.set(p.row, { x: h.c.x, y: h.c.y, ext: p.ext, size, turn: spin, round, r: R, k, age: p.t, c, n, show, line, out: h.out ? 1 : 0, ghost: h.ghost && !h.theirs ? 1 : 0, seed: p.seed }); top = Math.max(top, p.row + 1); } else L.drop(p.row);
      p.t += gt; if (over) p.done += gt; if (!p.seen || p.done > (h.out ? 0.9 : 0.35)) { L.drop(p.row); this.rows.push(p.row); this.pits.delete(id); }
    }
    // somebody has closed round you: it snaps shut
    for (let j = this.traps.length - 1; j >= 0; j--) { const q = this.traps[j]!, k = clamp(q.t / 0.42); q.t += gt; if (k >= 1) { L.drop(q.row); this.rows.push(q.row); this.traps.splice(j, 1); continue; } L.set(q.row, { x: q.x, y: q.y, ext: q.ext, size: 1 - 0.93 * k * k, turn: 1.1 * k * k, round: 0.7 * k, r: q.r, k: 0.35 + 0.6 * k, age: q.t, c: [0.16, 0.30, 0.95], n: 3, show: 1 - smooth(0.6, 1, k), line: 1.3, out: 0, ghost: 0, seed: 3 }); top = Math.max(top, q.row + 1); }
    for (; i < 4; i++) K[i]!.w = 0; L.finish(top, this.strand, L.u.uChord.value.x > 0.01);
  }

  /** stars you have made lie far behind; at the end they come home */
  private stars(v: View, o: number): void {
    const J = this.heaven.b; J.begin(); const n = v.stars.length, away = 1 - smooth(0.3, 0.9, o), W = this.wellK > 0.01, cx = (W ? this.wellAt.x : this.me.x) * away, cy = (W ? this.wellAt.y : this.me.y) * away; const far = this.grows ? Math.pow(46, smooth(0.46, 0.97, o)) : 1; let got = 0; this.heaven.u.uFar.value = far;
    if (far > 4) { const t = this.frame.uTime.value, g = smooth(0.72, 0.96, o); this.glints.b.set(0, cx, cy, 0.062, G.spark).set(1, 1, 0.86, 0.62, 2.3 * g * (0.86 + 0.14 * Math.sin(t * 1.3))).set(2, 0, 0, 0, 0).next(); }
    v.stars.forEach((s, i) => {
      const x0 = s.pos.x - this.lx * 0.05, y0 = s.pos.y - this.ly * 0.05, d0 = (0.35 * i) / Math.max(n, 1), e = smooth(d0, d0 + 0.4, o), k = 1 - e * e, a = e * 4.4, dx = ((x0 - cx) * k) / far, dy = ((y0 - cy) * k) / far, x = cx + dx * Math.cos(a) - dy * Math.sin(a), y = cy + dx * Math.sin(a) + dy * Math.cos(a), c = hue3(s.hue, 0.7);
      const birth = smooth(0.1, 0.6, s.age), glow = birth * (0.05 + 1.6 * Math.exp(-s.age * 1.6)) * (1 + 28 * e) * (1 - smooth(0.92, 1, e)) * (0.9 + 0.1 * Math.sin(this.frame.uTime.value * 1.7 + i * 2)), size = (0.027 + 0.0035 * Math.min(s.n, 14)) * (1 + 0.8 * Math.exp(-s.age * 2)) * (1 + 0.6 * e);
      J.set(0, x, y, size, 0).set(1, c[0], c[1], c[2], glow).next(); got += e / Math.max(n, 1);
    });
    // … and everybody you have become unfolds once more, a wheel of lights, and falls into one
    if (o > 0 && v.phase !== 'title') { const N = v.beads.length, out = smooth(0, 0.26, o); for (let i = 0; i < N; i++) { const b = v.beads[i]!, q = (i + 0.5) / N, d0 = 0.30 + 0.32 * (1 - q), e = smooth(d0, d0 + 0.3, o), j1 = Math.abs(Math.sin(i * 12.9898) * 43758.5) % 1, j2 = Math.abs(Math.sin(i * 78.233) * 12543.3) % 1, rad = (0.45 + 4.4 * Math.pow(q, 0.75) + 0.5 * (j1 - 0.5)) * out * (1 - e * e) / far, a = (i & 1) * Math.PI - 1.9 * Math.log(0.35 + 4.4 * q) + (j2 - 0.5) * 1.1 + (o * 8) / (0.8 + q) + e * 3, px = Math.cos(a) * rad, py = Math.sin(a) * rad * 0.5, c = hue3(b.hue, 0.75); J.set(0, cx + px * 0.913 - py * 0.408, cy + px * 0.408 + py * 0.913, (0.022 + 0.026 * j1 * j1) * (1 + 0.6 * e), 0).set(1, c[0], c[1], c[2], out * 1.8 * (1 + e) * (1 - smooth(0.94, 1, e))).next(); } }
    J.end(this.heaven.jewels); this.heaven.open(o > 0); this.heaven.u.uSun.value.set(cx, cy, smooth(0.38, 1, o), Math.max(smooth(0, 0.25, o) * 0.8, got) * smooth(0, 0.1, o));
  }

  /** the nearest ten bend the sky */
  private lens(v: View): void {
    const U = this.sky.u.uBend.value, best = this.nearest; best.length = 0;
    for (const b of v.bodies) { if (b.kind === 'sleeper' || b.gift || b.falling >= 0) continue; const d = Math.hypot(nearX(b.pos.x - this.me.x), nearY(b.pos.y - this.me.y)); let i = best.length; while (i > 0 && best[i - 1]!.d > d) i--; if (i < 10) { best.splice(i, 0, { b, d }); if (best.length > 10) best.pop(); } }
    for (let i = 0; i < 10; i++) { const q = best[i]; if (!q) { U[i]!.z = 0; continue; } const r = SIZE[q.b.kind] * (q.b.size ?? 1); U[i]!.set(q.b.pos.x, q.b.pos.y, (r > 0.5 ? 0.525 + (r - 0.5) * 1.1 : r * r * 2.1) * q.b.born * (this.mem.get(q.b.id)?.seenK ?? 1) * (1 - smooth(0.05, 0.4, this.one)) * (1 - this.overK), 0); }
  }
  private nearest: { b: Body; d: number }[] = [];

  private draw(): void { if (this.tileK > 0) this.echo.draw(this.gl, this.me.x, this.me.y, this.strand.len); if (this.nightK > 0.001) this.night.draw(this.gl, this.cam, this.nightLine, 1); this.loops.draw(this.gl, this.cam); this.sky.update(this.gl); this.gl.setRenderTarget(this.hdr); this.gl.render(this.scene, this.cam); this.post.render(this.gl, this.hdr, null, this.hdr.width, this.hdr.height); }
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
