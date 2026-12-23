import { FIELD, SIZE } from './types.ts';
import type { Game } from './game.ts';
/** patient waits for gold; plain takes half; clumsy is late and slow; panic leaps as soon as anybody is near; still never flies */
export type Style = 'patient' | 'plain' | 'clumsy' | 'panic' | 'still';
/** Plays like somebody, to measure the game and to take pictures. */
export class Bot {
  private wait = 0; private t = 0; private n = 0; private px = 0; private py = 0; private plan = 0;
  constructor(readonly style: Style = 'plain', seed = 1) { this.n = seed * 9301; }
  private r() { this.n = (this.n * 1664525 + 1013904223) >>> 0; return this.n / 4294967296; }
  update(g: Game, dt: number) {
    const v = g.view; this.t += dt; if (v.phase === 'title') { g.act(); return; } if (v.phase !== 'play' || v.one > 0) return;
    const y = g.you, s = this.style; let ax = 0, ay = 0, gap = 9, cx = 0, cy = 0, m = 0;
    for (const b of v.bodies) { if (b === y || b.kind === 'sleeper' || b.falling >= 0) continue; const dx = y.pos.x - b.pos.x, dy = y.pos.y - b.pos.y, d = Math.hypot(dx, dy) || 1, w = 1 / (d * d + 0.2); ax += (dx / d) * w; ay += (dy / d) * w; cx += b.pos.x; cy += b.pos.y; m++; gap = Math.min(gap, d - SIZE[b.kind] - SIZE[y.kind]); if (b.dart || b.tell > 0.6) { const q = b.aim.x * dy - b.aim.y * dx; ax += -b.aim.y * Math.sign(q || 1) * 0.8; ay += b.aim.x * Math.sign(q || 1) * 0.8; } }
    if (v.movement === 5) { g.setTarget(v.phaseT > 14 ? y.pos.x : y.pos.x * 0.5 + 3 * Math.cos(this.t), 2 * Math.sin(this.t)); return; }
    // away from them, but not further than needed; never into a corner
    const fear = s === 'patient' ? 0.7 : s === 'clumsy' ? 0.6 : 1.2; let k = gap < fear ? 3 : gap < 2 ? 0.9 : -0.6; const l = Math.hypot(ax, ay) || 1; let gx = (ax / l) * k, gy = (ay / l) * k;
    gx -= (y.pos.x / FIELD.x) ** 3 * 3.4; gy -= (y.pos.y / FIELD.y) ** 3 * 3.4; if (s === 'still') gx = gy = 0;
    this.plan -= dt; if (this.plan <= 0) { this.plan = s === 'clumsy' ? 0.28 : 0.1; this.px = y.pos.x + gx; this.py = y.pos.y + gy; }
    g.setTarget(this.px, this.py);
    const c = v.ring.count, w = v.ring.want, tight = gap < 0.25 && c > 0 && v.petals > 1; const go = v.ring.ready || (s === 'panic' && (c > 0 || gap < 1)) || (s === 'plain' && c >= 2 && c >= w * 0.5 && v.petals > 1 && (tight || this.r() < dt * 0.8)) || (s === 'clumsy' && c > 0 && (tight || this.r() < dt * 0.5)) || (s === 'still' && c >= w * 0.5);
    if (go && v.ring.target >= 0) this.wait += dt; else this.wait = 0;
    if (this.wait > (s === 'clumsy' ? 0.3 : 0.16)) { // the farthest from the pack
      this.wait = 0; let best = null as null | (typeof v.bodies)[number], bd = -1; for (const b of v.bodies) { if (b === y || b.held || b.falling >= 0 || b.born < 0.6) continue; const d = m ? Math.hypot(b.pos.x - cx / m, b.pos.y - cy / m) : 1; if (d > bd) { bd = d; best = b; } }
      if (best) { g.setTarget(best.pos.x, best.pos.y); g.act(); }
    }
  }
}
