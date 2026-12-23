import type { Vec } from './types.ts';
import { FIELD } from './types.ts';
import { clamp } from './path.ts';

export interface InputHost {
  toField(px: number, py: number): Vec;
  pos(): Vec;
  vel(): Vec;
  /** half extents you may point at, if not FIELD */ field?(): Vec;
  setTarget(x: number, y: number): void;
  act(): void;                                    // click, tap, space: down
  let(): void;                                    // and up again
  key(k: 'pause' | 'mute' | 'restart'): void;
  /** any first gesture, for the sound */
  wake(): void;
}

const DIRS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
/** how far ahead of the light keys and stick pull: far enough for top speed */
const AHEAD = 3.4;

export class Input {
  enabled = true;
  private px = 0; private py = 0;
  private lift = 0;                 // a finger must not cover the light
  private mode: 'none' | 'pointer' | 'steer' = 'none';
  private held = new Set<string>();
  private dir: Vec = { x: 0, y: 0 };
  private resting = true;
  private padWas = false;

  constructor(private host: InputHost, private el: HTMLElement) {
    addEventListener('pointermove', this.move, { passive: true });
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      host.wake();
      this.move(e);
      host.act();
    });
    for (const up of ['pointerup', 'pointercancel'] as const) addEventListener(up, (e) => { if (e.isPrimary) host.let(); });
    addEventListener('pointerdown', () => host.wake(), { passive: true });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (DIRS[e.code]) {
        host.wake();
        if (this.enabled) { this.held.add(e.code); this.mode = 'steer'; e.preventDefault(); }
        return;
      }
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') host.key('pause');
      else if (e.code === 'KeyM') host.key('mute');
      else if (e.code === 'KeyR') host.key('restart');
      else if ((e.code === 'Enter' || e.code === 'Space') && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); host.wake(); host.act(); }
    });
    addEventListener('keyup', (e) => { this.held.delete(e.code); if (e.code === 'Space' || e.code === 'Enter') host.let(); });
    addEventListener('blur', () => { this.held.clear(); host.let(); });
  }

  private move = (e: PointerEvent) => {
    if (e.pointerType === 'touch' && !e.isPrimary) return;
    if (document.pointerLockElement) { this.px = clamp(this.px + e.movementX, 0, innerWidth); this.py = clamp(this.py + e.movementY, 0, innerHeight); }   // the mouse is kept inside: only its steps count
    else { this.px = e.clientX; this.py = e.clientY; }
    this.lift = e.pointerType === 'touch' ? Math.min(56, innerHeight * 0.08) : 0;
    this.mode = 'pointer';
  };

  /** Each frame, before the game moves. */
  update(dt: number) {
    if (!this.enabled) { this.held.clear(); return; }
    let x = 0, y = 0;
    for (const k of this.held) { x += DIRS[k][0]; y += DIRS[k][1]; }
    const pad = navigator.getGamepads?.().find((g) => g?.connected);
    if (pad) {
      const gx = pad.axes[0] ?? 0, gy = -(pad.axes[1] ?? 0), m = Math.hypot(gx, gy);
      if (m > 0.16) { const k = Math.min(1, (m - 0.16) / 0.8) / m; x += gx * k; y += gy * k; this.mode = 'steer'; }
      const b = !!pad.buttons[0]?.pressed;
      if (b && !this.padWas) { this.host.wake(); this.host.act(); }
      if (!b && this.padWas) this.host.let();
      this.padWas = b;
    }
    if (this.mode === 'pointer') {
      const p = this.host.toField(this.px, this.py - this.lift);
      if (Number.isFinite(p.x) && Number.isFinite(p.y)) { const F = this.host.field?.() ?? FIELD; this.host.setTarget(clamp(p.x, -F.x, F.x), clamp(p.y, -F.y, F.y)); }
      return;
    }
    if (this.mode !== 'steer') return;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    const k = 1 - Math.exp(-dt * 24);   // keys turn like a wrist, not like a switch
    this.dir.x += (x - this.dir.x) * k; this.dir.y += (y - this.dir.y) * k;
    const p = this.host.pos();
    if (m > 0.02) {
      this.resting = false;
      const F = this.host.field?.() ?? FIELD; this.host.setTarget(clamp(p.x + this.dir.x * AHEAD, -F.x, F.x), clamp(p.y + this.dir.y * AHEAD, -F.y, F.y));
    } else if (!this.resting) {
      this.resting = true;
      this.dir.x = this.dir.y = 0;
      const v = this.host.vel();
      this.host.setTarget(p.x + v.x * 0.035, p.y + v.y * 0.035);
    }
  }
}
