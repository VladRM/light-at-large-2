import type { Skill } from '../src/core/bot.ts';
import { LEAP } from '../src/core/sim.ts';
import { playThrough } from './play.ts';

export interface Numbers { rounds: number; layers: number; hits: number; flow: number; gap: number; choice: number; chain: number; lit: number; cuts: number; hurts: number; deep: number; whiffs: number; leaps: number; leapt: number; seconds: number }

/** What a chamber feels like, in numbers: one row per chamber. */
export function measure(skill: Skill, seed: number, start = 0, end = 5, drift = false): Numbers[] {
  const out: Numbers[] = [];
  let n: Numbers, at = -1, empty = 0, some = 0, two = 0, hitAt: number[] = [], told = false;
  playThrough(skill, seed, start, 1500, end, (g) => {
    if (!told) {
      told = true;
      g.on((e) => {
        if (g.view.phase !== 'play' || g.view.chamber !== at || g.view.seeds[0]?.seed.id >= 100) return;
        if ((e.type === 'star' || e.type === 'ring' || e.type === 'cut') && !e.echo) {
          n.hits++; hitAt.push(g.view.time);
          if (e.type === 'cut') n.cuts++;
          if (e.type === 'star' && e.seed.span === 0) n.deep++;
        }
        if (e.type === 'hurt') n.hurts++;
        if (e.type === 'leap') { n.leaps++; if (!e.hit) n.whiffs++; }
      });
    }
    const v = g.view;
    if (v.phase !== 'play' || v.seeds[0]?.seed.id >= 100) { empty = 0; return; }
    if (at !== v.chamber) {
      at = v.chamber; empty = some = two = 0; hitAt = [];
      n = { rounds: 0, layers: 0, hits: 0, flow: 0, gap: 0, choice: 0, chain: 0, lit: 0, cuts: 0, hurts: 0, deep: 0, whiffs: 0, leaps: 0, leapt: 0, seconds: 0 };
      out.push(n);
    }
    if (g.sim.hold) return;
    n.seconds += 1 / 60;
    const me = v.lights[v.lights.length - 1].pos, near = (p: { x: number; y: number }) => Math.hypot(p.x - me.x, p.y - me.y);
    let c = 0, far = false;
    for (const s of v.seeds) {
      if (s.owner !== null || s.rungBy !== null || s.missedAge >= 0 || s.approach < 0) continue;
      const deep = s.seed.kind === 'star' && s.seed.span === 0;
      if (deep) far = true;
      if (s.seed.kind === 'star' && s.open && near(s.pos) < (deep ? LEAP.sling : LEAP.reach)) c++;
      if (s.seed.kind === 'spark' && near(s.pos) < LEAP.reach && v.beat > s.seed.beat - 1.5) c++;
      if (s.seed.kind === 'shade' && near(s.pos) < LEAP.reach) c++;
    }
    // an echo is a sensible target while a far star waits
    if (far) c += v.lights.slice(0, -1).filter((l) => near(l.pos) < LEAP.reach).length;
    if (c) { some++; empty = 0; } else empty += 1 / 60;
    if (c > 1) two++;
    n.gap = Math.max(n.gap, empty); n.choice = two / Math.max(1, some); n.layers = v.layer + 1; n.rounds = v.round + 1;
    n.chain = g.sim.best;
    const [a, b] = g.sim.stars(); n.lit = a / b;
    // in flow: only the time between hits that follow within 1.2 s counts
    let t = 0, k = 0;
    for (let i = 1; i < hitAt.length; i++) if (hitAt[i] - hitAt[i - 1] < 1.2) { t += hitAt[i] - hitAt[i - 1]; k++; }
    n.flow = t ? k / t : 0;
    n.leapt = g.sim.tally.leapt / Math.max(1, g.sim.tally.all);
  }, drift);
  return out;
}
