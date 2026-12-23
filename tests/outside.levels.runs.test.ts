import { describe, expect, test } from 'vitest';
import { Bot, type Style } from '../src/outside/bot.ts';
import { Game } from '../src/outside/game.ts';
import { dist } from '../src/outside/geometry.ts';
import { LEVELS } from '../src/outside/levels.ts';
import { FIELD, type Vec } from '../src/outside/types.ts';

const DT = 1 / 60;

/** a bot plays a whole run of one level; what must always hold is checked after every frame */
function play(level: number, style: Style, seed: number) {
  const g = new Game(0, seed, { lesson: true }, level), bot = new Bot(style, seed), v = g.view;
  const faults = new Map<string, string>();
  let t = 0;
  /** the first time each kind of fault is seen */
  const fault = (kind: string, detail = '') => { if (!faults.has(kind)) faults.set(kind, `${kind} ${detail} at ${t.toFixed(2)}s act ${v.act}`); };
  const within = (p: Vec, m: number) => Math.abs(p.x) <= FIELD.x + m && Math.abs(p.y) <= FIELD.y + m;
  const at = (p: Vec) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  for (let frame = 0; t < 420 && v.phase !== 'end' && v.phase !== 'over'; t += DT, frame++) {
    bot.update(g, DT); g.update(DT);
    const ids = v.bodies.filter((b) => b.kind === 'other').map((b) => b.id).sort().join(), mine = v.others.map((o) => o.id).sort().join();
    if (ids !== mine) fault('others do not match', `bodies [${ids}] others [${mine}]`);
    if (v.others.length > (v.act < 3 ? 1 : 2)) fault('too many Others', `${v.others.length}`);
    if (!within(v.head.pos, 1e-9)) fault('head left the field', at(v.head.pos));
    // the falling are on their way into a loop; one still arriving has nothing yet to hold it at the edge
    for (const b of v.bodies) if (b.falling < 0 && !within(b.pos, b.born < 1 ? 2 : 1.5)) fault(`${b.kind} far outside`, `${at(b.pos)} dart ${b.dart}`);
    for (const l of v.loose) if (!within(l.pos, 1e-9)) fault('loose outside', at(l.pos));
    for (const o of v.others) for (const p of o.line) if (!within(p, 0.01)) fault("an Other's line outside", at(p));
    const w = v.well;
    if (w && v.phase === 'play' && v.one === 0) {
      const inWell = (p: Vec) => dist(p, w.pos) < w.r - 0.03, how = (p: Vec) => `${(w.r - dist(p, w.pos)).toFixed(2)} deep, r ${w.r.toFixed(2)}`;
      if (inWell(v.head.pos)) fault('head inside the well', how(v.head.pos));
      for (const p of v.line) if (inWell(p)) fault('line inside the well', how(p));
      for (const l of v.loose) if (inWell(l.pos)) fault('loose inside the well', how(l.pos));
      for (const b of v.bodies) if (b.falling < 0 && inWell(b.pos)) fault(`${b.gift ? 'gift' : b.kind} inside the well`, `${how(b.pos)} dart ${b.dart}`);
    }
    if (frame % 30 === 0) JSON.stringify(v, (k, x) => { if (typeof x === 'number' && !Number.isFinite(x)) fault('not finite', k); return x; });
  }
  if (v.phase !== 'end' && v.phase !== 'over') fault('still running', `${v.phase}, ${v.bodies.length} bodies`);
  return [...faults.values()];
}

describe('whole runs', () => {
  for (const level of [1, 2, 3]) for (const style of ['good', 'plain', 'slow'] as const) {
    test(`${LEVELS[level]!.name}, ${style}, 12 seeds`, () => {
      const bad: string[] = [];
      for (let seed = 1; seed <= 12; seed++) for (const f of play(level, style, seed)) bad.push(`seed ${seed}: ${f}`);
      expect(bad).toEqual([]);
    }, 60_000);
  }
});
