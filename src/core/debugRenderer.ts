import type { GameEvent, RendererLike, Vec, View } from './types.ts';
import { FIELD, PUPIL, RING_R } from './types.ts';

const HUES = ['#7dffcf', '#59d8ff', '#6f9bff', '#a78bff', '#d58cff'];
const color = (h: number) => (h === -2 ? '#ffffff' : h === -1 ? '#ff8fb0' : HUES[h % 5]);

/** A plain drawing of the rules, for tuning and as a fallback without WebGL. */
export class DebugRenderer implements RendererLike {
  private g: CanvasRenderingContext2D;
  private w = 1; private h = 1; private s = 1; private dpr = 1;
  private flashes: { p: Vec; c: string; t: number; r: number }[] = [];
  constructor(private canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d')!; }
  resize(w: number, h: number) {
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.w = w; this.h = h; this.canvas.width = w * this.dpr; this.canvas.height = h * this.dpr;
    this.s = Math.min(w / (FIELD.x * 2 + 0.6), h / (FIELD.y * 2 + 0.6));
  }
  toField(px: number, py: number): Vec { return { x: (px - this.w / 2) / this.s, y: (this.h / 2 - py) / this.s }; }
  toScreen(p: Vec): Vec { return { x: this.w / 2 + p.x * this.s, y: this.h / 2 - p.y * this.s }; }
  onEvent(e: GameEvent) {
    if (e.type === 'ring') this.flashes.push({ p: e.pos, c: color(e.hue), t: 0, r: e.echo ? 1 : 1.6 });
    if (e.type === 'star' || e.type === 'cut') this.flashes.push({ p: e.pos, c: e.type === 'cut' ? '#cfe6ff' : color(e.hue), t: 0.3, r: e.echo ? 0.3 : 0.8 });
    if (e.type === 'hurt') this.flashes.push({ p: e.pos, c: '#ff5050', t: 0, r: 1 });
    if (e.type === 'mote') this.flashes.push({ p: e.pos, c: '#fff', t: 0.3, r: 0.3 });
  }
  snapshot(): Promise<Blob> { return new Promise((ok, no) => this.canvas.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))))); }
  render(v: View, dt: number) {
    const g = this.g, s = this.s;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.globalAlpha = 1; g.fillStyle = '#05060c'; g.fillRect(0, 0, this.w, this.h);
    g.translate(this.w / 2, this.h / 2); g.scale(s, -s);
    const ring = (p: Vec, r: number, c: string, a: number, w = 0.03) => { g.globalAlpha = Math.max(0, Math.min(1, a)); g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(p.x, p.y, Math.max(0, r), 0, 7); g.stroke(); };
    ring({ x: 0, y: 0 }, PUPIL, '#fff1d0', 0.7);
    const line = (path: Float32Array, c: string, a: number, dz: number) => {
      g.globalAlpha = a; g.strokeStyle = c; g.lineWidth = 0.025; g.beginPath();
      for (let i = 0; i < path.length; i += 8) g.lineTo(path[i] * (1 - 0.3 * v.tilt), path[i + 1] * (1 - 0.6 * v.tilt) + dz + (i / path.length) * 0.8 * v.tilt);
      g.stroke();
    };
    const all = v.phase === 'finale' || v.phase === 'end' ? v.allLives : v.lives;
    all.forEach((l, i) => line(l.path, color(l.hue), 0.14 + 0.5 * v.tilt, v.tilt * (i - all.length / 2) * 0.5));
    for (const q of v.seeds) {
      if (q.approach < 0) continue;
      const base = q.owner !== null ? color(q.owner) : q.seed.rose ? '#ff8fb0' : q.seed.kind === 'knot' ? '#8a90b8' : '#ffd27a';
      const dim = (q.owner !== null ? 0.3 : 1) * (q.rungAge >= 0 ? Math.max(0.12, 1 - q.rungAge) : q.missedAge >= 0 ? Math.max(0, 0.4 - q.missedAge) : 1) * Math.min(1, q.approach * 3);
      if (q.seed.kind === 'arc') {
        g.globalAlpha = dim * 0.35; g.strokeStyle = base; g.lineWidth = 0.02; g.beginPath();
        for (const p of q.seed.path) g.lineTo(p.x, p.y);
        g.stroke();
      }
      if (q.seed.kind === 'star' || q.seed.kind === 'shade') {
        const shade = q.seed.kind === 'shade', far = !shade && q.seed.span === 0;
        if (q.rungAge > 0.4 || q.missedAge > 0.4) continue;
        g.globalAlpha = dim * (far && !q.open ? 0.5 : 1); g.fillStyle = shade ? '#40304a' : far ? '#9fd0ff' : base;
        g.beginPath(); g.arc(q.pos.x, q.pos.y, shade ? 0.34 : q.owner !== null ? 0.07 : 0.12, 0, 7); g.fill();
        if (far || shade) ring(q.pos, shade ? 0.36 : 0.24, shade ? '#a06a90' : '#9fd0ff', dim * 0.8, 0.02);
        continue;
      }
      if (q.seed.kind === 'knot') { g.globalAlpha = dim * (q.open ? 1 : 0.5); g.fillStyle = base; g.beginPath(); g.arc(q.pos.x, q.pos.y, 0.16, 0, 7); g.fill(); continue; }
      ring(q.pos, RING_R, base, dim, q.open ? 0.09 : 0.04);
      if (!q.open && q.rungAge < 0 && q.missedAge < 0) ring(q.pos, RING_R + (1 - q.approach) * 1.6, base, dim * 0.5, 0.02);
    }
    for (const t of v.threads) {
      const a = v.lights[t.a], b = v.lights[t.b];
      if (!a || !b) continue;
      g.globalAlpha = (0.3 + 0.7 * t.energy) * Math.min(a.alpha, b.alpha); g.strokeStyle = '#cfe6ff'; g.lineWidth = 0.02 + 0.05 * t.energy;
      g.beginPath(); g.moveTo(a.pos.x, a.pos.y); g.lineTo(b.pos.x, b.pos.y); g.stroke();
    }
    for (const l of v.lights) { g.globalAlpha = l.alpha * (0.25 + 0.75 * l.focus); g.fillStyle = color(l.hue); g.beginPath(); g.arc(l.pos.x, l.pos.y, l.hue === -2 ? 0.2 : 0.15, 0, 7); g.fill(); }
    if (v.aim) ring(v.aim.pos, 0.38, '#ffffff', 0.25 + 0.6 * v.charge, 0.03);
    if (v.chain > 1) { g.save(); g.scale(1, -1); g.globalAlpha = 0.4 + 0.6 * v.flow; g.fillStyle = '#fff'; g.font = '0.5px sans-serif'; g.fillText(`${v.chain}  layer ${v.layer}`, -8.6, -4.4); g.restore(); }
    for (const f of this.flashes) { f.t += dt; ring(f.p, RING_R + f.t * f.r * 2, f.c, 1 - f.t * 1.6, 0.05); }
    this.flashes = this.flashes.filter((f) => f.t < 0.7);
  }
}
