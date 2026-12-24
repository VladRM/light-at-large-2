import { describe, expect, test } from 'vitest';
import { CALM, DARK, GIANT, Game, GROW, LAST } from '../src/outside/game.ts';
import { crosses, dist } from '../src/outside/geometry.ts';
import { levelAt } from '../src/outside/levels.ts';
import { SIZE, type Body, type GameEvent, type Vec } from '../src/outside/types.ts';

const DT = 1 / 60;
const EDGE = 4, STILL = 5, DARKL = 8, LARGER = 7;
type Ev<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;
const of = <T extends GameEvent['type']>(e: GameEvent[], type: T) => e.filter((x) => x.type === type) as Ev<T>[];

function make(level: number, act = 0, seed = 1) {
  const g = new Game(act, seed, { lesson: true }, level), events: GameEvent[] = [];
  g.on((e) => events.push(e));
  return { g, events };
}
function until(g: Game, done: () => boolean, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += DT) { if (done()) return true; each?.(); g.update(DT); }
  return done();
}
const wait = (g: Game, seconds: number, each?: () => void) => { until(g, () => false, seconds, each); };
const safe = (g: Game) => () => { g.view.safe = 5; };
/** moves the pointer (in 'dark': the will) along these points at an even pace */
function fly(g: Game, points: Vec[], speed = 5, each: () => void = safe(g)) {
  for (const p of points) {
    let q = { ...g.view.target };
    while (dist(q, p) > 1e-6) {
      const k = Math.min(1, (speed * DT) / dist(q, p)); q = { x: q.x + (p.x - q.x) * k, y: q.y + (p.y - q.y) * k };
      each(); g.setTarget(q.x, q.y); g.update(DT);
    }
  }
}
const circle = (c: Vec, r: number, turns: number, from = 0) =>
  Array.from({ length: Math.ceil(turns * 36) + 1 }, (_, i) => { const a = from + (i / 36) * Math.PI * 2; return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r }; });
/** keeps a body where it is, harmless */
function hold(b: Body, x = b.pos.x, y = b.pos.y) { b.pos.x = x; b.pos.y = y; b.vel.x = b.vel.y = 0; b.born = 1; b.stun = 1e9; }
const inner = (g: Game) => g as unknown as { queue: unknown[]; pending: number; grew: number };
/** in play, gifts taken away, the first group (in 'scale': a few) arrived */
function arena(level: number, act: number, seed = 1) {
  const r = make(level, act, seed), v = r.g.view;
  r.g.act(); v.gifts.length = 0;
  // in 'still' nobody arrives while you rest
  const each = () => { v.safe = 5; if (level === STILL) r.g.setTarget(3 * Math.cos(v.time * 3), 3 * Math.sin(v.time * 3)); };
  expect(until(r.g, () => !inner(r.g).queue.length && v.bodies.length >= (level === LARGER ? 4 : 2) && v.bodies.every((b) => b.born >= 1), 30, each)).toBe(true);
  return r;
}
/** an empty click wipes the line */
function clearLine(g: Game) {
  fly(g, [{ x: g.view.target.x, y: g.view.target.y + 0.01 }]);
  wait(g, 1, safe(g));
  if (g.view.chord.ready) g.act();
  wait(g, 1, safe(g));
}
/** a body put on your head (in 'dark': on the light's) */
function bite(g: Game, b: Body) { (g as unknown as { path: unknown[] }).path = []; /* no loop closes on it first */ const h = g.view.head.pos; hold(b, h.x, h.y); b.stun = 0; g.view.safe = 0; g.view.blaze = 0; g.update(DT); }

/** No Edge, act 3 (a line long enough for every way round): you at `from` with an empty line, everybody at `far` */
function edgeAt(from: Vec, far: Vec) {
  const r = arena(EDGE, 3), g = r.g, v = g.view;
  const away = () => v.bodies.forEach((b) => { b.mate = -1; hold(b, far.x, far.y); });
  away(); fly(g, [from], 9); clearLine(g); away(); r.events.length = 0;
  return { ...r, away };
}
const WAYS = [
  { name: 'up', from: { x: 0, y: -4.2 }, to: { x: 0, y: 4.6 }, way: { x: 0, y: 7.2 }, near: { x: 0.5, y: -1 }, far: { x: 6, y: 0 } },
  { name: 'right', from: { x: -7, y: 0 }, to: { x: 7, y: 0 }, way: { x: 12, y: 0 }, near: { x: -1, y: 0.5 }, far: { x: 0, y: 3.6 } },
  { name: 'diagonally', from: { x: -8, y: -4.8 }, to: { x: 8, y: 4.8 }, way: { x: 12, y: 7.2 }, near: { x: -0.26, y: 0.43 }, far: { x: -1.6, y: 2.66 } },
];

describe('No Edge', () => {
  test('a loop round any copy of a body catches it', () => {
    const { g, events } = edgeAt({ x: 7.6, y: 0 }, { x: 0, y: 3.6 }), v = g.view, b = v.bodies[0]!;
    hold(b, -6, 0); // its copy one tile to the right is at (6, 0)
    fly(g, circle({ x: 6, y: 0 }, 1.6, 1.15));
    wait(g, 2, safe(g));
    expect(of(events, 'catch')).toHaveLength(1);
    expect(v.bodies).not.toContain(b);
  });
  test('dark ones and pieces are kept at the copy nearest to you', () => {
    const { g } = arena(EDGE, 3), v = g.view, t = v.tile!;
    for (const b of v.bodies) { b.mate = -1; b.pos.x += 3 * t.x; b.pos.y -= 2 * t.y; }
    bite(g, v.bodies[0]!);
    expect(v.loose.length).toBeGreaterThan(0);
    for (let i = 0; i < 600; i++) {
      v.safe = 5; g.setTarget(9 * Math.cos(i / 60), 5 * Math.sin(i / 45)); g.update(DT);
      for (const o of [...v.bodies.filter((b) => b.falling < 0), ...v.loose]) {
        expect(Math.abs(o.pos.x - v.head.pos.x)).toBeLessThan(t.x / 2 + 0.3);
        expect(Math.abs(o.pos.y - v.head.pos.y)).toBeLessThan(t.y / 2 + 0.3);
      }
    }
  });
  test('nobody crosses a copy of your line', () => {
    const { g, events } = edgeAt({ x: -5, y: -2 }, { x: 0, y: 1.5 }), v = g.view, t = v.tile!;
    fly(g, [{ x: 5, y: -2 }, { x: 5, y: 2 }], 9);
    // the copy of your line one tile up lies above you: they start just beyond it
    const them = v.bodies.slice(0, 4); them.forEach((b, i) => { hold(b, i, t.y - 2 + 0.4); b.stun = 0; });
    let through = 0, pressed = 0;
    for (let i = 0; i < 240; i++) {
      const was = them.map((b) => ({ ...b.pos }));
      v.safe = 5; g.update(DT);
      them.forEach((b, k) => {
        if (dist(was[k]!, b.pos) > 1) return; // moved to another copy
        for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let j = 4; j < v.line.length - 1; j++) {
          const p = { x: v.line[j]!.x + x * t.x, y: v.line[j]!.y + y * t.y }, q = { x: v.line[j + 1]!.x + x * t.x, y: v.line[j + 1]!.y + y * t.y };
          if (crosses(was[k]!, b.pos, p, q)) through++;
          if ((x || y) && dist(b.pos, p) < 0.4) pressed++;
        }
      });
    }
    expect(of(events, 'cut')).toHaveLength(0);
    expect(pressed).toBeGreaterThan(0);
    expect(through).toBe(0);
  });
  test.each(WAYS)('straight on $name you meet yourself', ({ from, to, way, near, far }) => {
    const { g, events, away } = edgeAt(from, far), v = g.view, [a, b] = v.bodies as [Body, Body];
    away(); hold(a, near.x, near.y);
    let spent = -1;
    fly(g, [to], 9, () => { safe(g)(); if (spent < 0 && of(events, 'round').length) spent = v.lineLen; });
    wait(g, 2, safe(g));
    const round = of(events, 'round');
    expect(round).toHaveLength(1);
    expect(round[0]!.way.x).toBeCloseTo(way.x); expect(round[0]!.way.y).toBeCloseTo(way.y);
    expect(spent).toBeLessThan(1);
    expect(of(events, 'catch')).toHaveLength(1);
    expect(v.bodies).not.toContain(a);
    expect(v.bodies).toContain(b);
  });
  test.each(WAYS)('with nobody near, straight on $name does nothing', ({ from, to, far }) => {
    const { g, events } = edgeAt(from, far), v = g.view;
    fly(g, [to], 9);
    expect(of(events, 'round')).toHaveLength(0);
    expect(v.lineLen).toBeGreaterThan(8);
  });
  test('the last act: an ordinary loop does not finish it, going round the world does', () => {
    const { g, events } = make(EDGE, LAST), v = g.view;
    g.act(); v.gifts.length = 0;
    fly(g, circle({ x: 3, y: 0 }, 1.5, 1.4), 6);
    if (v.chord.ready) g.act();
    wait(g, 1);
    expect(v.one).toBe(0);
    fly(g, [{ x: 0, y: -4.5 }, { x: 0, y: 5.5 }], 9);
    expect(of(events, 'round').length).toBe(1);
    expect(v.one).toBeGreaterThan(0);
  });
  test('you can fly as far as game.field', () => {
    const { g } = make(EDGE), v = g.view;
    g.act(); g.setTarget(99, 99); wait(g, 4, safe(g));
    expect(v.head.pos.x).toBeCloseTo(g.field.x, 1);
    expect(v.head.pos.y).toBeCloseTo(g.field.y, 1);
  });
});

describe('Still', () => {
  test('at rest the world all but stands still; moving brings it back', () => {
    const { g } = arena(STILL, 1), v = g.view, b = v.bodies[0]!;
    for (const o of v.bodies) hold(o, -8, 4);
    fly(g, [{ x: 4, y: -4 }], 9); wait(g, 1, safe(g));
    const way = (step: (i: number) => void) => { hold(b, -5, 0); b.stun = 0; let d = 0; for (let i = 0; i < 48; i++) { const p = { ...b.pos }; step(i); v.safe = 5; g.update(DT); d += dist(p, b.pos); } return d; };
    const rest = way(() => {}), moving = way((i) => g.setTarget(4, -4 + (i + 1) * 0.16));
    expect(moving).toBeGreaterThan(1.5);
    expect(rest).toBeLessThan(moving / 10);
  });
  test('flying back along your line turns everybody back, and nothing hurts', () => {
    const { g, events } = arena(STILL, 1), v = g.view;
    for (const o of v.bodies) hold(o, -8, 4);
    fly(g, [{ x: -6, y: -3 }], 9); clearLine(g);
    fly(g, [{ x: 0, y: -3 }], 8);
    v.bodies.forEach((b, i) => { hold(b, -5 + i * 2.2, 4); b.stun = 0; });
    fly(g, [{ x: 0, y: 1 }], 8);
    wait(g, 0.3, safe(g));
    const then = new Map(v.bodies.map((b) => [b.id, { ...b.pos }]));
    fly(g, [{ x: 4, y: 1 }], 8);
    const moved = Math.max(...v.bodies.map((b) => dist(b.pos, then.get(b.id) ?? b.pos)));
    expect(moved).toBeGreaterThan(1);
    expect(of(events, 'rewind')).toHaveLength(0);
    const lives = v.lives;
    fly(g, [{ x: 0, y: 1 }], 8, () => { v.safe = v.back > 0.9 ? 0 : 5; });
    wait(g, 0.4, safe(g));
    expect(of(events, 'rewind').map((e) => e.on)).toEqual([true, false]);
    for (const b of v.bodies) if (then.has(b.id)) expect(dist(b.pos, then.get(b.id)!)).toBeLessThan(0.45);
    expect([v.lives, of(events, 'hurt').length]).toEqual([lives, 0]);
  });
  test('crossing your line or drawing a small circle never turns time back', () => {
    const { g, events } = arena(STILL, 1), v = g.view;
    for (const o of v.bodies) hold(o, -8, 4);
    fly(g, [{ x: -3, y: 0 }], 9); clearLine(g);
    fly(g, [{ x: 3, y: 0 }, { x: 3, y: 2 }, { x: 1, y: 2 }, { x: 1, y: -2 }, { x: -1, y: -2 }, { x: -2, y: 0 }, { x: 3, y: 1 }], 7); // across itself
    // clockwise, entered going down: a turn straight back would be flying back along the line
    for (const r of [0.5, 0.9]) fly(g, circle({ x: 5, y: -2 }, r, 3).map((p) => ({ x: p.x, y: -4 - p.y })), 6);
    expect(of(events, 'rewind')).toHaveLength(0);
  });
  test('the last act: be still for about 2.5 s', () => {
    const { g } = make(STILL, LAST), v = g.view;
    g.act(); v.gifts.length = 0;
    wait(g, 6, () => g.setTarget(4 * Math.cos(v.time * 3), 3 * Math.sin(v.time * 3)));
    expect(v.one).toBe(0);
    let t = 0;
    g.setTarget(v.head.pos.x, v.head.pos.y);
    expect(until(g, () => v.one > 0, 6, () => { t += DT; })).toBe(true);
    expect(t).toBeGreaterThan(2);
    expect(t).toBeLessThan(3.6);
  });
});

describe('Still: stillness is spent and earned', () => {
  /** in play, everybody far off and harmless, nobody else comes, your stillness whole */
  function quiet(act = 1) { const r = arena(STILL, act), v = r.g.view; Object.assign(r.g, { flow: () => {}, queue: [] }); for (const o of v.bodies) hold(o, -8, 4); fly(r.g, [{ x: 4, y: -3 }], 9); clearLine(r.g); wait(r.g, 0.5, safe(r.g)); v.calm = 1; v.spent = false; wait(r.g, 0.6, () => { v.safe = 5; v.calm = 1; }); r.events.length = 0; return r; }
  const calls = (e: GameEvent[]) => of(e, 'calm').map((q) => q.now);
  /** seconds until it is spent */
  const spend = (g: Game, each: () => void = safe(g)) => { let t = 0; expect(until(g, () => g.view.spent, 30, () => { t += DT; each(); })).toBe(true); return t; };
  test('about three seconds of rest, then time runs on by itself, without a jolt', () => {
    const { g, events } = quiet(), v = g.view, t = spend(g); expect(t).toBeGreaterThan(2.7); expect(t).toBeLessThan(3.4); expect(calls(events)).toEqual(['low', 'out']); expect(v.flow).toBeLessThan(0.1);
    let last = v.flow, most = 0, half = 0; for (let q = 0; q < 1; q += DT) { v.safe = 5; g.update(DT); most = Math.max(most, v.flow - last); last = v.flow; if (v.flow < 0.45) half += DT; }
    expect(v.flow).toBeGreaterThan(0.85); expect(most).toBeLessThan(0.08); expect(half).toBeGreaterThan(0.15); expect(half).toBeLessThan(0.5);
    wait(g, 3, safe(g)); expect([v.calm, v.spent]).toEqual([0, true]); // resting gives nothing back
  });
  test('creeping spends as much as it slows the world', () => {
    const { g } = quiet(), v = g.view; let won = 0; const a = { t: 0 }; g.setTarget(4, -3); const t = spend(g, () => { v.safe = 5; for (const o of v.bodies) hold(o, -8, 4); a.t += DT; won += DT * (1 - v.flow); g.setTarget(4 + 1.4 * Math.cos(a.t * 1.6), -3 + 1.4 * Math.sin(a.t * 1.6)); });
    expect(t).toBeGreaterThan(3.2); expect(won).toBeLessThan(CALM.time * 1.25); // whatever way it is spent, the world waits for no more than that
  });
  test('loops give it back: one a little, three all of it', () => {
    for (const [n, low, high] of [[1, 0.2, 0.45], [2, 0.5, 0.8], [3, 0.95, 1]] as const) {
      const { g, events } = quiet(), v = g.view, x = g as unknown as { collapse(dt: number): void; hollow(poly: Vec[], set: Body[], out: boolean, ghost: boolean): void }; v.bodies.slice(0, n).forEach((b, i) => { b.mate = -1; hold(b, 6 + i * 0.1, 3); });
      v.calm = 0; v.spent = true; x.hollow(circle({ x: 6, y: 3 }, 1, 1), v.bodies.slice(0, n), false, false); for (let i = 0; i < 120; i++) x.collapse(DT);
      expect(v.calm).toBeGreaterThanOrEqual(low); expect(v.calm).toBeLessThanOrEqual(high); expect(v.spent).toBe(v.calm < CALM.back); expect(calls(events)).toEqual(n === 1 ? [] : [n === 3 ? 'full' : 'back']);
    }
  });
  test('once spent, stopping works again only when enough has come back; flying brings it slowly', () => {
    const { g } = quiet(), v = g.view; spend(g); wait(g, 0.8, safe(g)); v.calm = CALM.back - 0.05; wait(g, 0.5, safe(g)); expect(v.spent).toBe(true); expect(v.flow).toBeGreaterThan(0.85);
    v.calm = 0; let t = 0; const swing = () => { v.safe = 5; t += DT; for (const o of v.bodies) hold(o, -8, 4); g.setTarget(4 + 3 * Math.cos(t * 3), 3 * Math.sin(t * 3)); }; wait(g, 3, swing); expect(v.calm).toBeGreaterThan(0.08); expect(v.calm).toBeLessThan(0.2);
    expect(until(g, () => !v.spent, 12, swing)).toBe(true); g.setTarget(v.head.pos.x, v.head.pos.y); wait(g, 0.7, safe(g)); expect(v.flow).toBeLessThan(0.1);
  });
  test('nothing is spent while you choose, between rounds, in the last breath and in the last act; every act begins with all of it', () => {
    const { g } = quiet(), v = g.view, x = g as unknown as { rest: number; begin(act: number): void };
    v.calm = 0.5; x.rest = 99; wait(g, 1, safe(g)); expect(v.calm).toBe(1); x.rest = -1;
    v.calm = 0.5; v.choosing = true; wait(g, 1, safe(g)); expect(v.calm).toBe(1); v.choosing = false;
    v.calm = 0.5; v.phase = 'down'; v.breath = 1; wait(g, 1); expect(v.phase).toBe('down'); expect(v.calm).toBe(0.5); v.phase = 'play'; v.breath = 0;
    v.calm = 0; v.spent = true; x.begin(2); expect([v.calm, v.spent]).toEqual([1, false]);
    const last = make(STILL, LAST); last.g.act(); wait(last.g, 2); expect(last.g.view.calm).toBe(1);
  });
  test('flying back works without any stillness, dawdling there does not', () => {
    const { g, events } = quiet(), v = g.view; fly(g, [{ x: -4, y: -3 }], 9); v.calm = 0; v.spent = true; const none = () => { v.safe = 5; v.calm = 0; v.spent = true; };
    fly(g, [{ x: -1, y: -3 }], 9, none); expect(of(events, 'rewind').map((e) => e.on)).toEqual([true]);
    fly(g, [{ x: 1, y: -3 }], 2, none); expect(v.back).toBeLessThan(0.1); expect(of(events, 'rewind').at(-1)!.on).toBe(false);
  });
  test('dawdling on the way back spends it like standing', () => {
    const { g } = quiet(), v = g.view; fly(g, [{ x: -4, y: -3 }], 9); v.calm = 1; fly(g, [{ x: -1, y: -3 }], 2); expect(v.calm).toBeLessThan(0.75);
  });
});

/** The Dark: all eight of you out */
function dark(act = 0, seed = 1) {
  const r = make(DARKL, act, seed), g = r.g, v = g.view;
  g.act();
  expect(until(g, () => !inner(g).queue.length && v.bodies.every((b) => b.born >= 1) && v.halt <= 0, 20, safe(g))).toBe(true);
  r.events.length = 0;
  return r;
}
const free = (g: Game) => g.view.bodies.find((b) => b.falling < 0)!;
const all = (g: Game) => g.view.bodies.filter((b) => b.falling < 0).length + inner(g).queue.length;

describe('The Dark', () => {
  test('each round is announced, and the light stands still meanwhile', () => {
    const { g, events } = make(DARKL, 0), v = g.view, texts = () => of(events, 'text').map((e) => e.text);
    g.act(); wait(g, DT * 2);
    expect(texts()).toEqual(['Light 1 of 5. It has one life.']);
    const at = { ...v.head.pos };
    wait(g, DARK.halt - 0.2, () => g.setTarget(v.head.pos.x, v.head.pos.y)); // all of you on it
    expect([dist(at, v.head.pos), v.lives, of(events, 'hurt').length, of(events, 'passed').length]).toEqual([0, 1, 0, 0]);
    expect(texts()).toHaveLength(1);
    expect(until(g, () => v.act === 1, 30, () => g.setTarget(v.head.pos.x, v.head.pos.y))).toBe(true);
    wait(g, 1);
    expect(texts()).toContain('Light 2 of 5. It has two lives now.');
    expect([v.most, v.halt > 0]).toEqual([2, true]);
  });
  test('the lights have one to five lives', () => {
    expect(levelAt(DARKL).acts.slice(0, LAST).map((a) => a.light!.lives)).toEqual([1, 2, 3, 4, 5]);
  });
  test('you pull them; the light flies by itself', () => {
    const { g } = dark(), v = g.view, target = { ...v.target };
    g.setTarget(3, 2);
    expect(v.will!.pos).toEqual({ x: 3, y: 2 });
    expect(v.target).toEqual(target);
    let path = 0; for (let i = 0; i < 120; i++) { const p = { ...v.head.pos }; v.safe = 5; g.update(DT); path += dist(p, v.head.pos); }
    expect(path).toBeGreaterThan(2);
  });
  test('a click scatters, and again only after the wait', () => {
    const { g, events } = dark(), v = g.view;
    g.act();
    expect(of(events, 'scatter')).toHaveLength(1);
    expect(v.will!.ready).toBe(0);
    wait(g, DARK.wait * 0.5, safe(g)); g.act();
    expect(of(events, 'scatter')).toHaveLength(1);
    expect(until(g, () => v.will!.ready >= 1, 20, safe(g))).toBe(true);
    g.act();
    expect(of(events, 'scatter')).toHaveLength(2);
  });
  test('a leaping one cannot hurt', () => {
    const { g, events } = dark(), v = g.view, b = free(g), lives = v.lives;
    g.act(); wait(g, DT * 2);
    events.length = 0; b.pos = { ...v.head.pos }; b.vel = { x: 0, y: 0 }; v.safe = 0; v.blaze = 0; g.update(DT);
    expect([of(events, 'hurt').length, v.lives]).toEqual([0, lives]);
  });
  test('a leaping one crosses its line', () => {
    const { g } = dark(), v = g.view;
    wait(g, 2, safe(g));
    const i = Math.floor(v.line.length / 2), p = v.line[i]!, q = v.line[i + 1]!, l = dist(p, q), n = { x: -(q.y - p.y) / l, y: (q.x - p.x) / l };
    g.act();
    const b = free(g); b.pos = { x: (p.x + q.x) / 2 - n.x * 0.6, y: (p.y + q.y) / 2 - n.y * 0.6 }; b.vel = { x: n.x * DARK.dash, y: n.y * DARK.dash };
    let crossed = 0;
    for (let k = 0; k < 9; k++) { const was = { ...b.pos }; v.safe = 5; g.update(DT); for (let j = 4; j < v.line.length - 1; j++) if (crosses(was, b.pos, v.line[j]!, v.line[j + 1]!)) crossed++; }
    expect(crossed).toBeGreaterThan(0);
  });
  test('touching the light takes a life of it and brings two of you back', () => {
    const { g, events } = dark(1), v = g.view, lives = v.lives, you = all(g);
    bite(g, free(g));
    expect(of(events, 'hurt')).toHaveLength(1);
    expect(v.lives).toBe(lives - 1);
    expect(all(g)).toBe(you + 2);
  });
  test('at its last life the one who touched it is the light, and the next act begins', () => {
    const { g, events } = dark(), v = g.view, b = free(g);
    v.lives = 1; bite(g, b);
    expect(of(events, 'passed').map((e) => e.left)).toEqual([LAST - 1]);
    expect(dist(v.head.pos, of(events, 'passed')[0]!.pos)).toBeLessThan(0.1);
    expect(v.bodies).not.toContain(b);
    expect(until(g, () => v.act === 1, 6)).toBe(true);
  });
  test('five times over to the last act, with never a gift', () => {
    const { g, events } = make(DARKL, 0), v = g.view;
    g.act();
    for (let act = 0; act < LAST; act++) {
      expect(until(g, () => v.act === act && v.bodies.some((b) => b.born >= 1 && b.falling < 0), 20, safe(g))).toBe(true);
      v.lives = 1; bite(g, v.bodies.find((b) => b.born >= 1 && b.falling < 0)!);
      expect(of(events, 'passed')).toHaveLength(act + 1);
    }
    expect(until(g, () => v.act === LAST, 10)).toBe(true);
    wait(g, 3);
    expect([of(events, 'offer').length, v.gifts.length]).toEqual([0, 0]);
  });
  test('all of you taken and nothing loose: over', () => {
    const { g } = dark(), v = g.view;
    v.bodies.length = 0; wait(g, 0.1);
    expect(v.phase).toBe('over');
  });
  test('the last act ends when all of you are inside its circle, not before', () => {
    const { g } = dark(LAST), v = g.view, b = v.bodies[0]!;
    g.setTarget(0, 0); hold(b, -8, -4);
    wait(g, 20);
    expect(v.one).toBe(0);
    b.stun = 0;
    expect(until(g, () => v.one > 0, 30)).toBe(true);
  });
});

/** Larger, everybody held still close round the middle, you at rest */
function larger(act = 1, seed = 1) {
  const r = arena(LARGER, act, seed), g = r.g, v = g.view;
  const them = v.bodies.slice(0, 4);
  v.bodies.forEach((b, i) => hold(b, -8, -4 + i));
  return { ...r, them };
}

describe('Larger', () => {
  test('you grow: sizes, distances and your line shrink round you by one factor', () => {
    const { g, them } = larger(), v = g.view;
    g.setTarget(3, 2); wait(g, 2, safe(g));
    them.forEach((b, i) => { hold(b, -2 + i, -2); b.size = 1; });
    wait(g, 0.2, safe(g));
    const h = { ...v.head.pos }, was = them.map((b) => ({ p: { ...b.pos }, size: b.size })), line = v.line.slice(2, 14).map((p) => ({ ...p })), scale = v.scale;
    inner(g).pending = 1;
    wait(g, 0.5, safe(g));
    const f = them[0]!.size / was[0]!.size;
    expect(f).toBeLessThan(0.8);
    expect(dist(h, v.head.pos)).toBeLessThan(0.02);
    them.forEach((b, i) => {
      expect(b.size / was[i]!.size).toBeCloseTo(f, 5);
      expect(b.pos.x - h.x).toBeCloseTo((was[i]!.p.x - h.x) * f, 1);
      expect(b.pos.y - h.y).toBeCloseTo((was[i]!.p.y - h.y) * f, 1);
    });
    line.forEach((p, i) => { const q = v.line[i + 2]!; expect(q.x - h.x).toBeCloseTo((p.x - h.x) * f, 1); expect(q.y - h.y).toBeCloseTo((p.y - h.y) * f, 1); });
    expect(v.scale).toBeGreaterThan(scale);
  });
  test('dust never hurts and is taken in passing', () => {
    for (const size of [0.3, 0.59]) {
      const { g, events, them } = larger(), v = g.view, lives = v.lives, b = them[0]!;
      events.length = 0; b.size = size; bite(g, b);
      expect([of(events, 'dust').length, of(events, 'hurt').length, v.lives]).toEqual([1, 0, lives]);
      expect(v.bodies).not.toContain(b);
    }
  });
  test('a giant hurts', () => {
    const { g, events, them } = larger(), v = g.view, lives = v.lives, b = them[0]!;
    events.length = 0; b.size = 3; b.kind = 'heavy'; bite(g, b);
    expect([of(events, 'hurt').length, v.lives]).toEqual([1, lives - 1]);
  });
  test('a giant is caught by a loop round it', () => {
    const { g, events, them } = larger(3), v = g.view, b = them[0]!;
    fly(g, [{ x: 2.3, y: 0 }], 9); clearLine(g);
    b.kind = 'heavy'; b.size = 3; b.worth = 9; hold(b, 0, 0);
    const alone = () => { safe(g)(); v.bodies = v.bodies.filter((o) => o === b); };
    fly(g, circle({ x: 0, y: 0 }, SIZE.heavy * b.size + 0.6, 1.4), 6, alone);
    wait(g, 2, alone);
    expect(of(events, 'catch').map((e) => e.kind)).toContain('heavy');
    expect(v.bodies).not.toContain(b);
  });
  test('a hit makes you smaller, never smaller than at the start of the act', () => {
    const { g, them } = larger(2), v = g.view, b = them[0]!;
    inner(g).pending = 2; wait(g, 3, safe(g));
    const grown = v.scale;
    expect(grown).toBeGreaterThan(2.2);
    let last = grown;
    for (let i = 0; i < 8 && inner(g).grew > 0.01; i++) {
      v.lives = 3; b.size = 1; bite(g, b); hold(b, -8, -4); wait(g, 2, safe(g));
      expect(v.scale).toBeGreaterThanOrEqual(2);
      expect(v.scale).toBeLessThanOrEqual(last + 0.05);
      last = v.scale;
    }
    expect(last).toBeLessThan(grown - 0.2);
    v.lives = 3; b.size = 1; bite(g, b); wait(g, 2, safe(g));
    expect(v.scale).toBeGreaterThanOrEqual(2);
  });
  /** one giant left of you, in reach, about to aim; nobody else */
  function aimed(act: number) {
    const r = larger(act), g = r.g, v = g.view, b = r.them[0]!; g.setTarget(4, 0); wait(g, 1.5, safe(g)); r.events.length = 0;
    b.kind = 'heavy'; b.size = 3; b.worth = 9; hold(b, -2, 0); b.stun = 0; v.bodies = [b]; v.safe = 0; v.lives = 3;
    (g as unknown as { minds: Map<number, { timer: number }> }).minds.get(b.id)!.timer = 0; (g as unknown as { breedIn: number }).breedIn = 99;
    return { ...r, b };
  }
  test('a giant aims, hurls itself at where you were, and lies dazed: harmless', () => {
    const { g, events, b } = aimed(1), v = g.view;
    expect(until(g, () => b.dart, 3)).toBe(true);
    expect(of(events, 'tell')).toHaveLength(1);
    expect(b.aim.x).toBeGreaterThan(0.95);
    g.setTarget(4, 4.5); // aside
    expect(until(g, () => !b.dart, 2)).toBe(true);
    expect(b.stun).toBeGreaterThan(1);
    expect(b.pos.x).toBeGreaterThan(1);
    expect(of(events, 'hurt')).toHaveLength(0);
    const lives = v.lives; g.setTarget(b.pos.x, b.pos.y); wait(g, 0.6);
    expect(v.lives).toBe(lives);
  });
  test('whoever stays where it aims is hurt', () => {
    const { g, events } = aimed(1);
    expect(until(g, () => of(events, 'hurt').length > 0, 4)).toBe(true);
  });
  test('smaller ones come off a giant where it lands, from the moon on; from a star one is sharp', () => {
    for (const [act, kinds] of [[1, []], [2, ['kin', 'kin']], [3, ['swift', 'kin']]] as const) {
      const { g, b } = aimed(act), v = g.view;
      expect(until(g, () => b.tell > 0, 1)).toBe(true); // it does not aim while nothing can touch you
      expect(until(g, () => b.dart, 3, safe(g))).toBe(true);
      expect(until(g, () => !b.dart, 2, safe(g))).toBe(true);
      expect(v.bodies.filter((o) => o !== b).map((o) => o.kind)).toEqual(kinds);
    }
  });
  test('smaller again after a hit: dust stays dust and nobody becomes a giant', () => {
    const { g, them } = larger(4), v = g.view;
    inner(g).pending = 2; wait(g, 3, safe(g));
    them[0]!.size = 0.5; them[1]!.size = 1.4; them.slice(0, 2).forEach((b, i) => { if (!v.bodies.includes(b)) v.bodies.push(b); hold(b, -8, i); });
    inner(g).pending = -1; wait(g, 1.5, safe(g));
    expect(them[0]!.size).toBeLessThan(GROW.small);
    expect(them[1]!.size).toBeGreaterThan(1.4);
    expect(them[1]!.size).toBeLessThan(GROW.large);
  });
  test('grown enough: everything goes, you choose a gift, and are larger', () => {
    const { g, events } = make(LARGER), v = g.view;
    g.act(); wait(g, 3, safe(g));
    let top = 0;
    inner(g).pending = GROW.act[0]!;
    expect(until(g, () => v.choosing, 20, () => { safe(g)(); top = Math.max(top, v.scale); })).toBe(true);
    expect(v.bodies.filter((b) => !b.gift)).toHaveLength(0);
    expect(v.bodies).toHaveLength(3);
    expect(of(events, 'offer')).toHaveLength(1);
    const gift = v.bodies[1]!;
    fly(g, circle(gift.pos, 1.3, 1.2), 6);
    expect(until(g, () => v.act === 1, 6, safe(g))).toBe(true);
    expect(v.scale).toBeGreaterThanOrEqual(1);
    expect(v.scale).toBeGreaterThanOrEqual(top);
    expect(v.scale).toBeLessThanOrEqual(6);
  });
  /** the bodies which could hurt you */
  const peers = (g: Game) => g.view.bodies.filter((b) => !b.gift && b.falling < 0 && b.size >= GROW.small).length;
  test('after a leap you can look round: only dust for a while; you are told what you are as the leap ends, before you choose', () => {
    const { g, events } = make(LARGER), v = g.view, x = g as unknown as { begin(act: number): void }; g.act(); wait(g, 3, safe(g)); inner(g).pending = GROW.act[0]!; const t = { said: 0, chose: 0 };
    expect(until(g, () => v.choosing, 20, () => { safe(g)(); if (!t.said && of(events, 'text').some((e) => e.text === 'You are a stone.')) t.said = v.scale; })).toBe(true); wait(g, 0.1, safe(g)); if (!t.said && of(events, 'text').some((e) => e.text === 'You are a stone.')) t.said = v.scale; expect(t.said).toBeGreaterThan(0.99);
    v.bodies = []; v.choosing = false; x.begin(1); for (let q = 0; q < GROW.settle - 0.1; q += DT) { safe(g)(); g.update(DT); expect(peers(g)).toBe(0); } wait(g, 3, safe(g)); expect(peers(g)).toBeGreaterThan(0); expect(of(events, 'text').filter((e) => e.text === 'You are a stone.')).toHaveLength(1);
  });
  test('at each third of a size a light comes back, and as dust and as a star a ring closes in', () => {
    for (const act of [0, 1, 3]) {
      const { g, events } = arena(LARGER, act), v = g.view; v.lives = 1; const at = () => events.filter((e) => e.type === 'heal').length, was = at(); inner(g).pending = GROW.act[act]! * 0.15 - inner(g).grew; wait(g, 3, () => { v.safe = 5; v.blaze = 0; }); expect(at()).toBe(was);
      const come = () => of(events, 'spawn').length, n = come(); inner(g).pending = GROW.act[act]! * 0.36 - inner(g).grew; wait(g, 2, safe(g)); expect(at()).toBe(was + 1); expect(v.lives).toBe(2); if (GROW.ring[act]) expect(come()).toBeGreaterThanOrEqual(n + GROW.ring[act]!);
      inner(g).pending = GROW.act[act]! * 0.72 - inner(g).grew; wait(g, 4, safe(g)); expect(at()).toBe(was + 2);
    }
  });
  test('giants come one after the other, not all at once', () => {
    const { g } = make(LARGER, 3), v = g.view, big = () => v.bodies.filter((b) => b.size > GROW.large && b.falling < 0).length; g.act(); wait(g, 7, () => { v.safe = 5; g.setTarget(v.head.pos.x, v.head.pos.y); }); const p = () => inner(g).grew / GROW.act[3]!;
    if (p() < GIANT.from[3]!) expect(big()).toBe(0); inner(g).pending = GROW.act[3]! * 0.25 - inner(g).grew; wait(g, 6, safe(g)); expect(p()).toBeLessThan(GIANT.second[3]!); expect(big()).toBeLessThanOrEqual(1); inner(g).pending = GROW.act[3]! * 0.7 - inner(g).grew; expect(until(g, () => big() === 2, 14, safe(g))).toBe(true);
  });
  test('the last loop round the giant wins', () => {
    const { g, events } = make(LARGER, LAST), v = g.view;
    g.act(); v.gifts.length = 0; wait(g, 1, safe(g));
    const giant = v.bodies.find((b) => b.kind === 'heavy')!;
    expect(giant.size * SIZE.heavy).toBeGreaterThan(1.5);
    fly(g, circle({ x: 5, y: 2.5 }, 1.2, 1.3), 6);
    expect(v.one).toBe(0);
    fly(g, circle({ x: 0, y: 0 }, 3.2, 1.25), 6, () => {});
    expect(of(events, 'last')).toHaveLength(1);
    expect(until(g, () => v.phase === 'end', 12, () => { expect(v.scale).toBeLessThanOrEqual(6); })).toBe(true);
  });
});

describe('the last one of a level is only for your loop', () => {
  for (const level of [LARGER, 3]) test(`${levelAt(level).name}: a spark left over does not take it`, () => {
    const { g } = make(level, LAST), v = g.view; g.act(); wait(g, 1); const b = v.bodies[0]!; expect(b).toBeTruthy();
    for (let i = 0; i < 4; i++) v.sparks.push({ id: 9000 + i, pos: { x: b.pos.x + 1, y: b.pos.y + i * 0.2 }, vel: { x: 0, y: 0 }, hue: 0.1, age: 0 });
    wait(g, 4, safe(g)); expect(v.bodies[0]).toBe(b); expect(v.sparks.length).toBe(0); expect(v.one).toBe(0);
  });
  test('Larger: were it ever gone, it comes back, and the level can be won', () => {
    const { g } = make(LARGER, LAST), v = g.view; g.act(); wait(g, 1); v.bodies = []; wait(g, 1); expect(v.bodies.length).toBe(1); expect(v.bodies[0]!.size).toBe(4.4);
    v.beads = []; fly(g, circle({ x: 0, y: 0 }, 4.7, 1.3), 9); expect(v.one).toBeGreaterThan(0); expect(until(g, () => v.phase === 'end', 12)).toBe(true);
  });
});
