import { describe, expect, test } from 'vitest';
import { Bot } from '../src/outside/bot.ts';
import { Game, MIRROR } from '../src/outside/game.ts';
import { LEVELS, musicOf } from '../src/outside/levels.ts';
import { dist } from '../src/outside/geometry.ts';
import type { Body, GameEvent, Vec } from '../src/outside/types.ts';

const DT = 1 / 60, LEVEL = 6;
type Close = Extract<GameEvent, { type: 'close' }>;
/** in play with exactly these, kept where they are; no more come */
function arena(places: Vec[], kind: Body['kind'] = 'kin') {
  const g = new Game(0, 1, { lesson: true }, LEVEL), v = g.view, events: GameEvent[] = [];
  g.act(); g.update(DT);
  const x = g as unknown as { add(kind: string, x: number, y: number, born: number): Body; groups(): void; path: Vec[] };
  v.bodies = []; x.groups = () => {}; for (const p of places) { const b = x.add(kind, p.x, p.y, 1); b.stun = 1e9; }
  g.on((e) => events.push(e));
  const step = () => { v.safe = 5; g.update(DT); };
  /** the pointer along these points */
  const fly = (points: Vec[], speed = 5) => { for (const p of points) { let q = { ...v.target }; while (dist(q, p) > 1e-6) { const k = Math.min(1, (speed * DT) / dist(q, p)); q = { x: q.x + (p.x - q.x) * k, y: q.y + (p.y - q.y) * k }; g.setTarget(q.x, q.y); step(); } } };
  const wait = (s: number) => { for (let t = 0; t < s; t += DT) step(); };
  /** there, with no line yet */
  const from = (p: Vec) => { fly([p], 9); wait(0.6); x.path = []; step(); events.length = 0; };
  const closes = () => (events.filter((e) => e.type === 'close') as Close[]).map((e) => e.hollow);
  return { g, v, events, fly, wait, from, closes };
}
const arc = (c: Vec, r: number, a0: number, a1: number): Vec[] => Array.from({ length: 41 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / 40; return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r }; });

describe('the mirror', () => {
  test('half a circle round the middle closes the whole circle, once', () => {
    const { v, from, fly, wait, closes, events } = arena([{ x: 0.5, y: 1 }, { x: -0.4, y: -1.1 }]);
    from({ x: 2.6, y: 0 }); fly(arc({ x: 0, y: 0 }, 2.6, 0, Math.PI * 0.8)); expect(closes()).toHaveLength(0);
    expect(v.join!.count).toBe(2); expect(v.join!.gap).toBeGreaterThan(0.5); expect(v.join!.gap).toBeLessThan(2.6);
    fly(arc({ x: 0, y: 0 }, 2.6, Math.PI * 0.8, Math.PI * 1.03)); wait(0.1);
    const [h, ...more] = closes(); expect(more).toHaveLength(0); expect(h!.joined).toBe(true); expect(h!.total).toBe(2);
    expect(h!.r).toBeGreaterThan(2.3); expect(h!.r).toBeLessThan(2.8); expect(Math.hypot(h!.c.x, h!.c.y)).toBeLessThan(0.05);
    for (const p of h!.poly) expect(Math.min(...h!.poly.map((q) => Math.hypot(p.x + q.x, p.y + q.y)))).toBeLessThan(0.25);
    wait(1.5); expect(v.bodies).toHaveLength(0); expect(events.filter((e) => e.type === 'gather')).toHaveLength(1);
  });
  test('the line has no gap after the halves joined', () => {
    const { v, from, fly } = arena([{ x: 0, y: 0.5 }]); from({ x: 4, y: -2.4 }); fly([{ x: 2.6, y: 0 }]); fly(arc({ x: 0, y: 0 }, 2.6, 0, Math.PI * 1.03));
    expect(v.line.length).toBeGreaterThan(8); for (let i = 1; i < v.line.length; i++) expect(dist(v.line[i - 1]!, v.line[i]!)).toBeLessThan(0.6);
  });
  test('an ordinary loop catches on both sides', () => {
    const { v, from, fly, wait, closes } = arena([{ x: 4, y: 1 }, { x: -4, y: -1 }]); from({ x: 5.1, y: 1 }); fly(arc({ x: 4, y: 1 }, 1.1, 0, Math.PI * 2.1));
    expect(closes().map((h) => [h.total, !!h.joined])).toEqual([[1, false], [1, false]]); wait(1); expect(v.bodies).toHaveLength(0);
  });
  test('whoever is in both loops counts once', () => {
    const { v, from, fly, wait } = arena([{ x: 0, y: 0 }]); from({ x: 1.6, y: 0.2 }); fly(arc({ x: 0.5, y: 0.2 }, 1.1, 0, Math.PI * 2.1)); wait(1);
    expect(v.bodies).toHaveLength(0); expect(v.you).toBe(2);
  });
  test('a click closes the chord on both lines', () => {
    const { g, v, from, fly, wait } = arena([{ x: 4.2, y: 1 }, { x: -4.2, y: -1 }]); from({ x: 5.4, y: 1 }); fly(arc({ x: 4.2, y: 1 }, 1.2, 0, Math.PI * 1.4)); wait(0.8);
    expect(v.chord.count).toBe(2); g.act(); wait(1.2); expect(v.bodies).toHaveLength(0);
  });
  test('where the two lights meet nothing closes and nothing hurts', () => {
    const { g, v, from, fly, events } = arena([{ x: 0, y: 1 }, { x: 0.3, y: -1 }]), spots = [[4, 0], [-4, 0.4], [4, 0.9], [-4, -0.5], [3, 3], [-3, -3]] as const; from({ x: 4, y: 0 });
    // through the middle, slightly bent, again and again, each time with a new line
    for (const [x, y] of spots) { (g as unknown as { path: Vec[] }).path = []; const h = { ...v.head.pos }; fly([{ x: h.x * 0.1 + 0.15, y: h.y * 0.1 + 0.2 }, { x, y }], 7); }
    expect(events.filter((e) => e.type === 'hurt' || (e.type === 'close' && e.hollow.joined))).toHaveLength(0); expect(v.lives).toBe(3); expect(MIRROR.clear).toBeGreaterThan(0.5);
  });
  test('a dark one which touches the twin costs a light', () => {
    const { g, v, from, events } = arena([{ x: -4, y: 1.5 }]); from({ x: 4, y: 1 }); const b = v.bodies[0]!; b.pos = { x: -v.head.pos.x, y: -v.head.pos.y }; b.stun = 0; v.safe = 0; g.update(DT);
    const h = events.find((e) => e.type === 'hurt') as Extract<GameEvent, { type: 'hurt' }>; expect(h.pos.x).toBeLessThan(-3); expect(v.lives).toBe(2);
  });
  test('nobody crosses the line of the twin', () => {
    const { g, v, from, fly } = arena([{ x: -4, y: -3.4 }]); from({ x: 6.5, y: 2 }); fly([{ x: 1.5, y: 2 }], 8); const b = v.bodies[0]!; let top = -9; // the twin's line lies at y -2, from x -6.5 to -1.5
    for (let i = 0; i < 60; i++) { b.stun = 1e9; b.pos.x = -4; b.pos.y += 0.05; v.safe = 5; g.update(DT); top = Math.max(top, b.pos.y); } expect(top).toBeLessThan(-2);
  });
  test('three rounds, each announced and unlike the one before; no gifts, nobody inside out', () => {
    const W = LEVELS[LEVEL]!.acts.map((a) => a.waves.join('')); expect(W).toHaveLength(3); expect(W[0]).not.toMatch(/[shpO]/); expect(W[1]).toMatch(/s/); expect(W[1]).toMatch(/p/); expect(W[1]).not.toMatch(/h/); expect(W[2]).toMatch(/h/); expect(W[2]).toMatch(/O/);
    let ended = 0; for (let seed = 1; seed <= 4; seed++) {
      const g = new Game(0, seed, { lesson: true }, LEVEL), v = g.view, bot = new Bot('good', seed), acts: number[] = [], said: string[] = [], seen: string[] = []; g.on((e) => { seen.push(e.type); if (e.type === 'act') acts.push(e.index); if (e.type === 'text') said.push(e.text); if (e.type === 'last') expect(v.act).toBe(2); });
      let most = 0; for (let t = 0; t < 300 && v.phase !== 'end' && v.phase !== 'over'; t += DT) { bot.update(g, DT); g.update(DT); most = Math.max(most, v.bodies.length); }
      expect(most).toBeLessThan(18); expect(seen).not.toContain('offer'); expect(seen).not.toContain('full'); if (v.phase !== 'end') continue; ended++; expect(acts).toEqual([0, 1, 2]); expect(said.filter((s) => /^Round [23] of 3/.test(s))).toHaveLength(2);
    } expect(ended).toBeGreaterThan(1);
  }, 60_000);
  test('its music climbs from round to round', () => { expect([0, 1, 2].map((a) => musicOf(LEVEL, a))).toEqual([0, 2, 4]); expect([0, 3, 5].map((a) => musicOf(2, a))).toEqual([0, 3, 5]); });
  test('it may begin at a later round, still without gifts', () => { const g = new Game(1, 1, { lesson: true }, LEVEL), v = g.view; g.act(); g.update(DT); expect([v.act, v.gifts.length]).toEqual([1, 0]); });
  test('won, it opens Larger and goes on to it; no gifts', () => {
    let won = 0; for (let seed = 1; seed <= 6; seed++) {
      const g = new Game(3, seed, { lesson: true, open: LEVEL }, LEVEL), v = g.view, bot = new Bot('good', seed), gifts = [...g.known.gifts], kinds: string[] = []; g.on((e) => kinds.push(e.type)); let t = 0;
      for (; t < 300 && v.phase !== 'end' && v.phase !== 'over'; t += DT) { bot.update(g, DT); g.update(DT); expect(Math.abs(v.head.pos.x)).toBeLessThanOrEqual(9); }
      expect(['end', 'over']).toContain(v.phase); expect(g.known.gifts).toEqual(gifts); expect(g.known.open).toBe(v.phase === 'end' ? LEVEL + 1 : LEVEL); expect(kinds.filter((k) => k === 'open')).toHaveLength(v.phase === 'end' ? 1 : 0); expect(kinds).not.toContain('offer'); expect(kinds).not.toContain('full'); if (v.phase !== 'end') continue; won++;
      for (let k = 0; k < 6; k += DT) g.update(DT); g.act(); expect([v.phase, v.level, v.act, v.you]).toEqual(['play', LEVEL + 1, 0, 1]);
    } expect(won).toBeGreaterThan(2);
  }, 60_000);
  test('it is the level after Still, and keeps its best apart from the one The Dark had there', () => { expect(LEVELS[LEVEL]!.twist).toBe('mirror'); expect(LEVELS[LEVEL]!.key).toBe('mirror'); });
  test('it begins with its first group, whatever act was asked for or played before', () => {
    for (const play of [false, true]) { const g = new Game(3, 1, { lesson: true }, play ? 5 : LEVEL), v = g.view; g.act(); if (play) g.play(LEVEL); g.update(DT); expect([v.phase, v.twist, v.act, v.bodies.length]).toEqual(['play', 'mirror', 0, 3]); }
  });
});
