import { describe, expect, test } from 'vitest';
import { Bot, type Style } from '../src/outside/bot.ts';
import { Game } from '../src/outside/game.ts';
import { dist } from '../src/outside/geometry.ts';
import { FIELD, type GameEvent, type Gift, type Hollow } from '../src/outside/types.ts';

const DT = 1 / 60;

/** a bot plays a whole run; what must always hold is checked after every frame */
function play(style: Style, seed: number) {
  const g = new Game(0, seed), bot = new Bot(style, seed), v = g.view, events: GameEvent[] = [], closed: Hollow[] = [], offers: Gift[][] = [];
  const faults = new Map<string, string>();
  /** the first time each kind of fault is seen */
  let t = 0;
  const fault = (kind: string, detail = '') => { if (!faults.has(kind)) faults.set(kind, `${kind} ${detail} at ${t.toFixed(1)}s`); };
  g.on((e) => { events.push(e); if (e.type === 'close') closed.push(e.hollow); });
  for (let frame = 0; t < 420 && v.phase !== 'end' && v.phase !== 'over'; t += DT, frame++) {
    const n = events.length, you = v.you, reach = v.reach;
    bot.update(g, DT); g.update(DT);
    const now = events.slice(n);
    for (const e of now) {
      if (e.type === 'offer') offers.push(v.bodies.flatMap((b) => (b.gift ? [b.gift] : [])));
      if (e.type === 'gift' && v.bodies.some((b) => b.gift && b.falling < 0)) fault('the other gifts did not leave');
    }
    if (v.you < you && !now.some((e) => e.type === 'hurt' || e.type === 'cut')) fault('you dropped', `${you} -> ${v.you}`);
    if (new Set(v.gifts).size !== v.gifts.length || v.gifts.some((x) => !x)) fault('gifts', `[${v.gifts}]`);
    if (v.lives < 0 || v.lives > v.most) fault('lives', `${v.lives}/${v.most}`);
    if (v.phase !== 'play') continue;
    if (Math.abs(v.head.pos.x) > FIELD.x + 1e-9 || Math.abs(v.head.pos.y) > FIELD.y + 1e-9) fault('head left the field');
    for (const b of v.bodies) if (!(Math.abs(b.pos.x) < FIELD.x + 1.5 && Math.abs(b.pos.y) < FIELD.y + 1.5)) fault(`${b.kind} far outside`, `${b.pos.x.toFixed(1)},${b.pos.y.toFixed(1)}`);
    let len = 0; for (let i = 1; i < v.line.length; i++) len += dist(v.line[i - 1]!, v.line[i]!);
    if (len > Math.max(reach, v.reach) + 0.01) fault('line longer than reach', `${len.toFixed(2)} > ${v.reach.toFixed(2)}`);
    if (frame % 20 === 0) JSON.stringify(v, (k, x) => { if (typeof x === 'number' && !Number.isFinite(x)) fault('not finite', k); return x; });
  }
  return { g, events, faults: [...faults.values()], seconds: t, closed, offers };
}

describe('whole runs', () => {
  for (const style of ['plain', 'slow', 'mash', 'small'] as const) for (const seed of [1, 2, 3, 4, 5, 6]) {
    test(`${style}, seed ${seed}`, () => {
      const r = play(style, seed), v = r.g.view;
      expect(r.faults).toEqual([]);
      expect(['over', 'end'], `still in ${v.phase}, act ${v.act}, after ${r.seconds.toFixed(0)}s`).toContain(v.phase);
      for (const h of r.closed) if (h.state !== 0) expect(h.caught).toBe(h.total);
      for (const o of r.offers) expect([o.length, new Set(o).size]).toEqual([3, 3]);
      if (v.phase !== 'end') return;
      expect(v.gifts).toHaveLength(5);
      // the fifth is in the middle of act 4, which then goes on
      const fifth = r.events.map((e) => e.type).lastIndexOf('gift'), before = r.events.slice(0, fifth).filter((e) => e.type === 'act'), after = r.events.slice(fifth), next = after.findIndex((e) => e.type === 'act');
      expect(before.at(-1)).toEqual({ type: 'act', index: 4 });
      expect(after.slice(0, next).filter((e) => e.type === 'spawn').length).toBeGreaterThan(0);
    });
  }
});
