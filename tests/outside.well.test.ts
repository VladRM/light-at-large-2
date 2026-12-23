import { describe, expect, test } from 'vitest';
import { Game } from '../src/outside/game.ts';
import type { Body } from '../src/outside/types.ts';

/** a hand that goes once round the dark sun, evenly or a little unevenly, and never cuts inwards on purpose */
function round(act: number, r: number, dir: number, speed: number, wobble: number) {
  const g = new Game(act, 5, { lesson: true }, 2), v = g.view, inner = g as unknown as { queue: unknown[]; waveT: number; add(k: string, x: number, y: number): Body; bead(p: unknown, hue: number): void };
  let shut = false; g.on((e) => { if ((e.type === 'close' && e.hollow.total > 0) || e.type === 'last') shut = true; }); g.act();
  const at = () => v.well?.pos ?? { x: 0, y: 0 };
  const step = (x: number, y: number) => {
    v.safe = 5; v.bodies.length = 0; inner.queue = []; inner.waveT = 0;
    if (act < 5) { for (let i = v.beads.length; i < 60; i++) inner.bead(v.head.pos, 0.1); const b = inner.add('kin', at().x + (v.well?.r ?? 0.5) + 0.45, at().y); b.born = 1; b.stun = 9; }
    g.setTarget(x, y); g.update(1 / 60);
  };
  for (let i = 0; i < 240; i++) step(at().x + r, at().y); shut = false;
  for (let a = 0; a < Math.PI * 2 * 1.15 && !shut; a += speed / r / 60) { const q = r + wobble * Math.sin(a * 2.3); step(at().x + Math.cos(a * dir) * q, at().y + Math.sin(a * dir) * q); }
  return shut;
}
describe('once round the dark sun closes, without a click', () => {
  for (const act of [1, 5]) for (const r of [1.6, 2, 2.6, 3.2]) test(`act ${act}, ${r} away`, () => {
    for (const dir of [1, -1]) for (const speed of [6, 10]) for (const wobble of [0, 0.15]) expect(round(act, r, dir, speed, wobble), `${dir} ${speed} ${wobble}`).toBe(true);
  });
});
