import { describe, expect, test } from 'vitest';
import { Bot, type Style } from '../src/outside/bot.ts';
import { Game } from '../src/outside/game.ts';
import { levelAt } from '../src/outside/levels.ts';
import { FIELD, SIZE, type Vec } from '../src/outside/types.ts';

const DT = 1 / 60;

/** shared by outside.wild.runs.*.test.ts, one file a level so that they run side by side
 * a bot plays a whole run of one level; what must always hold is checked after every frame */
function play(level: number, style: Style, seed: number) {
  const g = new Game(0, seed, { lesson: true }, level), bot = new Bot(style, seed), v = g.view;
  const faults = new Map<string, string>();
  let t = 0, scale = 0;
  /** the first time each kind of fault is seen */
  const fault = (kind: string, detail = '') => { if (!faults.has(kind)) faults.set(kind, `${kind} ${detail} at ${t.toFixed(2)}s act ${v.act}`); };
  const at = (p: Vec) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  g.on((e) => {
    if (e.type !== 'offer') return;
    if (v.twist === 'dark') fault('a gift offered in the dark');
    if (v.twist === 'scale' && v.bodies.some((b) => !b.gift && b.falling < 0)) fault('an act ended with somebody left');
  });
  for (let frame = 0; t < 420 && v.phase !== 'end' && v.phase !== 'over'; t += DT, frame++) {
    bot.update(g, DT); g.update(DT);
    const F = g.field;
    if (Math.abs(v.head.pos.x) > F.x + 1e-9 || Math.abs(v.head.pos.y) > F.y + 1e-9) fault('head outside game.field', at(v.head.pos));
    for (const b of v.bodies) {
      if (!(b.size > 0)) fault('size not positive', `${b.size}`);
      if (b.falling >= 0 || b.gift) continue; // gifts lie where they were put down, and are drawn and caught in any copy
      const r = SIZE[b.kind] * b.size;
      if (v.tile) { if (Math.abs(b.pos.x - v.head.pos.x) > v.tile.x || Math.abs(b.pos.y - v.head.pos.y) > v.tile.y) fault(`${b.kind} more than a tile away`, `${at(b.pos)} head ${at(v.head.pos)}`); }
      else if (Math.abs(b.pos.x) > FIELD.x + r + 2 || Math.abs(b.pos.y) > FIELD.y + r + 2) fault(`${b.kind} far outside`, `${at(b.pos)} size ${b.size.toFixed(2)}`);
    }
    if (level === 7) { if (v.scale < 0 || v.scale > 6) fault('scale out of range', `${v.scale}`); if (Math.floor(v.scale + 1e-9) < Math.floor(scale + 1e-9) && v.phase === 'play') fault('scale fell back an act', `${scale} -> ${v.scale}`); scale = v.scale; }
    if (frame % 30 === 0) JSON.stringify(v, (k, x) => { if (typeof x === 'number' && !Number.isFinite(x)) fault('not finite', k); return x; });
  }
  if (v.phase !== 'end' && v.phase !== 'over') fault('still running', `${v.phase}, ${v.bodies.length} bodies, one ${v.one}`);
  return { faults: [...faults.values()], won: v.phase === 'end' };
}

export const runs = (level: number) => describe('whole runs', () => {
  for (const style of ['good', 'plain', 'slow'] as const) {
    test(`${levelAt(level).name}, ${style}, 8 seeds`, () => {
      const bad: string[] = [];
      for (let seed = 1; seed <= 8; seed++) for (const f of play(level, style, seed).faults) bad.push(`seed ${seed}: ${f}`);
      expect(bad).toEqual([]);
    }, 120_000);
  }
});
