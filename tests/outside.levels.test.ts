import { describe, expect, test } from 'vitest';
import { Bot } from '../src/outside/bot.ts';
import { Game, LAST } from '../src/outside/game.ts';
import { LEVELS, TRIED, levelAt, scoreOf } from '../src/outside/levels.ts';
import { dist } from '../src/outside/geometry.ts';
import type { Body, GameEvent, Vec } from '../src/outside/types.ts';

const DT = 1 / 60, DARK = LEVELS.length;
type Ev<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;
const of = <T extends GameEvent['type']>(e: GameEvent[], type: T) => e.filter((x) => x.type === type) as Ev<T>[];

function make(level = 0, act = 0, seed = 1, lesson = true) {
  const g = new Game(act, seed, { lesson }, level), events: GameEvent[] = [];
  g.on((e) => events.push(e));
  return { g, events };
}
function until(g: Game, done: () => boolean, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += DT) { if (done()) return true; each?.(); g.update(DT); }
  return done();
}
const wait = (g: Game, seconds: number, each?: () => void) => { until(g, () => false, seconds, each); };
const safe = (g: Game) => () => { g.view.safe = 5; };
/** moves the pointer along these points at an even pace */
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
const park = (bodies: Body[]) => bodies.forEach((b, i) => hold(b, i % 2 ? 8 : -8, -4 + Math.floor(i / 2) * 1.1));
const queue = (g: Game) => (g as unknown as { queue: { kind: string; pair: boolean }[] }).queue;

/** in play, gifts taken away, a whole first group on the field */
function arena(level: number, act: number, seed = 1) {
  const r = make(level, act, seed), v = r.g.view;
  r.g.act(); v.gifts.length = 0;
  expect(until(r.g, () => !queue(r.g).length && v.bodies.every((b) => b.born >= 1), 20, safe(r.g))).toBe(true);
  return r;
}
/** an empty click wipes the line */
function clearLine(g: Game) {
  fly(g, [{ x: g.view.target.x, y: g.view.target.y + 0.01 }]);
  wait(g, 1, safe(g));
  if (g.view.chord.ready) g.act();
  wait(g, 1, safe(g));
}
/** the last loop of a level, flown */
function win(level: number, seed = 1, known?: number) {
  const r = make(level, LAST, seed), g = r.g, v = g.view;
  if (known !== undefined) g.known.open = known;
  g.act(); v.gifts.length = 0;
  // the wild levels each end their own way
  if (level === 4) { wait(g, 1); fly(g, [{ x: 0, y: -4 }], 9); clearLine(g); fly(g, [{ x: 0, y: 6 }], 9); }
  else if (level === 5) wait(g, 8);
  else if (level === 6) { const x = g as unknown as { waveIn: number }; v.act = LEVELS[6]!.acts.length - 1; x.waveIn = LEVELS[6]!.acts[v.act]!.waves.length - 1; v.bodies = []; } // the last group of its last round, all taken
  else if (level === DARK) { g.setTarget(0, 0); until(g, () => v.one > 0, 60); }
  if ((level >= 4 && level <= 6) || level === DARK) { expect(until(g, () => v.phase === 'end', 12), `level ${level} not won: one ${v.one}`).toBe(true); return r; }
  let c: Vec = { x: 0, y: 0 }, radius = level === 2 ? 2.5 : level === 7 ? 3.2 : 1.5;
  if (level === 3) { wait(g, 12); c = { ...v.bodies.find((b) => b.kind === 'other')!.pos }; radius = 1.3; }
  fly(g, circle(c, radius, 1.25), 6);
  expect(until(g, () => v.phase === 'end', 12), `level ${level} not won: one ${v.one}`).toBe(true);
  return r;
}
/** the run is lost at once */
function lose(g: Game) {
  const v = g.view;
  expect(until(g, () => v.bodies.some((b) => b.kind === 'kin' && b.born >= 1 && b.falling < 0), 30, safe(g))).toBe(true);
  const b = v.bodies.find((q) => q.kind === 'kin' && q.born >= 1 && q.falling < 0)!;
  v.lives = 1; v.breaths = 0; v.blaze = 0; hold(b, v.head.pos.x, v.head.pos.y); b.stun = 0; v.safe = 0; g.update(DT);
  expect(v.phase).toBe('over');
}

describe('levels', () => {
  test.each(LEVELS.map((_, n) => n))('winning level %i opens the next one, once', (n) => {
    const { g, events } = win(n);
    const last = n === LEVELS.length - 1;
    expect(of(events, 'open').map((e) => e.index)).toEqual(last ? [] : [n + 1]);
    expect(g.known.open).toBe(last ? 0 : n + 1);
    if (!last) expect(of(win(n, 2, n + 1).events, 'open')).toHaveLength(0);
  });
  test('the seventh is The Mirror; The Dark is only a trial, opens nothing and begins again after its end', () => {
    expect(LEVELS.map((l) => l.name)).toEqual(['First Light', 'Night', 'The Well', 'The Other', 'No Edge', 'Still', 'The Mirror', 'Larger']);
    expect([levelAt(DARK).name, TRIED]).toEqual(['The Dark', DARK]);
    const { g, events } = win(DARK), v = g.view; expect(of(events, 'open')).toHaveLength(0); expect(g.known.open).toBe(0);
    wait(g, 5.5); g.act(); expect([v.phase, v.level, v.twist]).toEqual(['play', DARK, 'dark']);
  });
  test('the sound goes with the level, not with its place', () => { expect(LEVELS.map((_, n) => scoreOf(n))).toEqual([0, 1, 2, 3, 4, 5, 0, 7]); expect(scoreOf(DARK)).toBe(6); });
  test('losing opens nothing', () => {
    for (const n of [0, 1, 2, 3]) {
      const { g, events } = make(n, 1); g.act(); lose(g);
      expect([of(events, 'open').length, g.known.open]).toEqual([0, 0]);
    }
  });
  test('on the title play only chooses', () => {
    const { g, events } = make(), v = g.view;
    g.play(2);
    expect([v.phase, v.level, v.twist]).toEqual(['title', 2, 'well']);
    expect(of(events, 'level').map((e) => e.index)).toEqual([2]);
    expect(of(events, 'phase')).toHaveLength(0);
    g.act();
    expect([v.phase, v.level, v.act]).toEqual(['play', 2, 0]);
  });
  test('during a run play starts that level at once, from the first act', () => {
    for (const paused of [false, true]) {
      const { g, events } = make(0, 2), v = g.view;
      g.act(); wait(g, 2, safe(g)); if (paused) g.pause(true);
      events.length = 0; g.play(1);
      expect([v.phase, v.level, v.twist, v.act, v.you, v.gifts.length, g.paused]).toEqual(['play', 1, 'night', 0, 1, 0, false]);
      expect(of(events, 'level').map((e) => e.index)).toEqual([1]);
    }
  });
  test('out of range stays in range', () => {
    const { g } = make(), v = g.view;
    for (const [asked, got] of [[99, LEVELS.length - 1], [-1, 0]] as const) {
      g.play(asked); expect([v.level, v.twist]).toEqual([got, LEVELS[got]!.twist]);
    }
    g.act();
    g.play(99); wait(g, 1); expect(v.level).toBe(LEVELS.length - 1);
    g.play(-1); wait(g, 1); expect(v.level).toBe(0);
  });
  test('act after a won ending goes on to the next level', () => {
    const top = LEVELS.length - 1;
    for (let n = 0; n < top; n++) {
      const { g } = win(n), v = g.view;
      wait(g, 5.5); g.act();
      expect([v.phase, v.level, v.act, v.one]).toEqual(['play', n + 1, 0, 0]);
    }
  });
  test('after the last level a click goes to the title, and starts nothing by itself', () => {
    const top = LEVELS.length - 1, { g, events } = win(top), v = g.view; wait(g, 4); g.act(); expect(v.phase).toBe('end'); wait(g, 1.5); events.length = 0; g.known.open = top; g.act();
    expect([v.phase, v.level, v.twist, v.act, v.one, v.scale, v.you, v.gifts.length, v.stars.length]).toEqual(['title', 0, 'none', 0, 0, 0, 1, 0, 0]); expect(of(events, 'phase').map((e) => e.phase)).toEqual(['title']); expect(of(events, 'level').map((e) => e.index)).toEqual([0]);
    g.act(); wait(g, 0.3); g.act(); expect(v.phase).toBe('title'); wait(g, 0.5); // the same click, or a double one
    for (const n of [0, 3, top]) { g.play(n); expect([v.phase, v.level]).toEqual(['title', n]); } g.act(); expect([v.phase, v.level, v.act, v.lives]).toEqual(['play', top, 0, 3]); wait(g, 2, safe(g)); expect(v.bodies.length).toBeGreaterThan(0);
    lose(g); wait(g, 1); g.act(); expect([v.phase, v.level]).toEqual(['play', top]); // a lost one still begins again at once
  });
  test('after a lost run the same level begins again', () => {
    for (const n of [0, 1, 2, 3]) {
      const { g } = make(n, 1), v = g.view; g.act(); lose(g);
      wait(g, 1.2); g.act();
      expect([v.phase, v.level, v.act, v.lives]).toEqual(['play', n, 1, v.most]);
    }
  });
});

describe('night', () => {
  test('seen: not far away, near the head, near the line', () => {
    const { g } = arena(1, 1), v = g.view, [far, byHead, byLine] = v.bodies as [Body, Body, Body];
    park(v.bodies); fly(g, [{ x: -5, y: 2 }], 9); clearLine(g);
    fly(g, [{ x: 3, y: 2 }], 9);
    hold(far, -3, -4.2); hold(byHead, 3, 3.2); hold(byLine, -3.5, 2.8);
    wait(g, 0.6, safe(g));
    expect(far.seen).toBeLessThan(0.05);
    expect(byHead.seen).toBeGreaterThan(0.95);
    expect(byLine.held).toBe(false);
    expect(byLine.seen).toBeGreaterThan(0.95);
  });
  test('a loop with somebody lights a flare which is soon gone', () => {
    const { g, events } = arena(1, 4), v = g.view;
    for (const b of v.bodies) { b.kind = 'kin'; b.worth = 1; b.mate = -1; }
    park(v.bodies); fly(g, [{ x: 1.6, y: 0 }]); clearLine(g);
    const them = v.bodies.slice(0, 7), observer = v.bodies[7]!;
    them.forEach((b, i) => hold(b, Math.cos(i) * 0.5, Math.sin(i) * 0.5)); hold(observer, -5.2, 0);
    wait(g, 1, safe(g));
    expect([v.flares.length, observer.seen < 0.05]).toEqual([0, true]);
    fly(g, circle({ x: 0, y: 0 }, 1.6, 1.15), 6);
    expect(until(g, () => of(events, 'gather').length > 0, 3, safe(g))).toBe(true);
    wait(g, 0.3, safe(g));
    expect(v.flares.length).toBe(1);
    expect(observer.seen).toBeGreaterThan(0.8);
    wait(g, 1.9, safe(g));
    expect(v.flares).toHaveLength(0);
    wait(g, 1.5, safe(g));
    expect(observer.seen).toBeLessThan(0.1);
  });
  test('gifts are always seen', () => {
    const { g } = arena(1, 1), v = g.view, b = v.bodies[0]!;
    park(v.bodies); fly(g, [{ x: 0, y: 0 }]); clearLine(g);
    hold(b, -8, -4); b.gift = 'long'; wait(g, 0.6, safe(g));
    expect(b.seen).toBeGreaterThan(0.95);
  });
  test('by day everybody is seen', () => {
    for (const n of [0, 2, 3]) {
      const { g } = make(n, 2); g.act();
      for (let i = 0; i < 180; i++) { g.view.safe = 5; g.update(DT); expect(g.view.bodies.every((b) => b.seen === 1), `level ${n}`).toBe(true); }
    }
  });
});

/** the Well, grown and pulling, the group parked, you to the right of it */
function atWell() {
  const r = arena(2, 1), g = r.g;
  park(g.view.bodies); fly(g, [{ x: 3, y: 0 }]); wait(g, 3, safe(g));
  park(g.view.bodies); r.events.length = 0;
  return r;
}

describe('the well', () => {
  test('touching it costs one light: fall, hurt, and you are outside it', () => {
    const { g, events } = atWell(), v = g.view, lives = v.lives;
    v.safe = 0; g.setTarget(0, 0);
    expect(until(g, () => v.lives < lives, 4)).toBe(true);
    expect(v.lives).toBe(lives - 1);
    expect(events.filter((e) => e.type === 'fall' || e.type === 'hurt').map((e) => e.type)).toEqual(['fall', 'hurt']);
    expect(dist(v.head.pos, v.well!.pos)).toBeGreaterThan(v.well!.r + 0.5);
    g.setTarget(5, 0); wait(g, 3);
    expect(v.lives).toBe(lives - 1);
  });
  test('nothing happens while safe, and you never get inside', () => {
    const { g, events } = atWell(), v = g.view, lives = v.lives;
    g.setTarget(0, 0);
    wait(g, 3, () => { v.safe = 5; });
    expect(of(events, 'fall')).toHaveLength(0);
    expect(v.lives).toBe(lives);
    expect(dist(v.head.pos, v.well!.pos)).toBeGreaterThanOrEqual(v.well!.r);
  });
  test('it pulls weakly while you choose a gift', () => {
    const { g, events } = make(2), v = g.view, bot = new Bot('good', 1);
    expect(until(g, () => v.choosing, 120, () => { v.safe = 5; bot.update(g, DT); })).toBe(true);
    wait(g, 3, safe(g));
    expect(v.well!.pull).toBeGreaterThan(0);
    expect(v.well!.pull).toBeLessThan(0.5);
    const lives = v.lives; events.length = 0; v.safe = 0; g.setTarget(v.well!.pos.x, v.well!.pos.y); wait(g, 2);
    expect([of(events, 'fall').length, v.lives]).toEqual([0, lives]);
  });
  test('in the last act only a loop round the well finishes', () => {
    const { g, events } = make(2, LAST), v = g.view;
    g.act(); v.gifts.length = 0;
    fly(g, circle({ x: 5.5, y: 2 }, 1.3, 1.3), 6, () => {});
    expect([v.one, of(events, 'last').length]).toEqual([0, 0]);
    fly(g, circle({ x: 0, y: 0 }, 2.5, 1.2), 6, () => {}); // a plain circle is enough
    expect(of(events, 'last')).toHaveLength(1);
  });
});

/** level 3 with one Other; the dark ones parked far off */
function withOther(seed = 1) {
  const r = make(3, 1, seed), g = r.g, v = g.view;
  g.act(); v.gifts.length = 0;
  expect(until(g, () => !queue(g).length && v.bodies.every((b) => b.born >= 1), 20, safe(g))).toBe(true);
  const b = v.bodies.find((q) => q.kind === 'other')!, o = v.others[0]!;
  const others = () => park(v.bodies.filter((q) => q.id !== b.id));
  others(); r.events.length = 0;
  return { ...r, b, o, others };
}

describe('the Other', () => {
  test.each([[1, 1], [3, 2]] as const)('in act %i never more than %i at once', (act, most) => {
    const { g } = make(3, act), v = g.view;
    g.act(); wait(g, 3, safe(g));
    for (let i = 0; i < 4; i++) queue(g).push({ kind: 'other', pair: false });
    wait(g, 3, safe(g));
    expect(v.others).toHaveLength(most);
    expect(v.bodies.filter((q) => q.kind === 'other').map((q) => q.id).sort()).toEqual(v.others.map((o) => o.id).sort());
  });
  test.each([1, 2, 3, 4])('stay where you are and it goes round you (seed %i)', (seed) => {
    const { g, events } = withOther(seed), v = g.view, lives = v.lives;
    g.setTarget(0, 0); v.safe = 0;
    expect(until(g, () => of(events, 'circled').length > 0, 40)).toBe(true);
    const seq = events.filter((e) => e.type === 'circle' || e.type === 'circled' || e.type === 'hurt').map((e) => e.type);
    expect(seq.slice(-2)).toEqual(['circled', 'hurt']);
    expect(seq[0]).toBe('circle');
    expect(seq.filter((t) => t === 'hurt')).toHaveLength(1);
    expect(v.lives).toBe(lives - 1);
  });
  test.each([1, 2, 3, 4])('leave in time and you are saved (seed %i)', (seed) => {
    const { g, events, b } = withOther(seed), v = g.view, lives = v.lives;
    g.setTarget(0, 0); v.safe = 0;
    expect(until(g, () => of(events, 'circle').length > 0, 40)).toBe(true);
    g.setTarget(b.pos.x > 0 ? -8.5 : 8.5, b.pos.y > 0 ? -4.5 : 4.5);
    wait(g, 1.2);
    expect([of(events, 'circled').length, v.lives]).toEqual([0, lives]);
  });
  test.each([1, 2, 3, 4])('flying through its line cuts it; the beads lie loose (seed %i)', (seed) => {
    const { g, events, o } = withOther(seed), v = g.view;
    o.beads = 30; wait(g, 2, safe(g));
    let before = 0, loose = -1;
    g.on((e) => { if (e.type === 'slice' && loose < 0) { loose = v.loose.reduce((s, l) => s + l.n, 0); expect(before - o.beads).toBe(e.lost); } });
    expect(until(g, () => loose >= 0, 20, () => {
      v.safe = 5; before = o.beads = 30;
      const p = o.line[Math.floor(o.line.length / 3)]; if (p) g.setTarget(p.x + (p.x - v.head.pos.x), p.y + (p.y - v.head.pos.y));
    })).toBe(true);
    const lost = of(events, 'slice')[0]!.lost;
    expect(lost).toBeGreaterThan(0);
    expect(loose).toBe(lost);
  });
  test('go round it: one ring and its beads, it moves away; the last ring makes it yours', () => {
    const { g, events, b, o, others } = withOther(), v = g.view;
    const ready = () => { others(); fly(g, [{ x: 1.5, y: 0 }]); clearLine(g); others(); hold(b, 0, 0); wait(g, 2, safe(g)); };
    expect(o.rings).toBeGreaterThan(1);
    ready();
    const rings = o.rings;
    for (let left = rings - 1; left >= 1; left--) {
      if (left < rings - 1) ready();
      o.beads = 10; const you = v.you; events.length = 0;
      fly(g, circle({ x: 0, y: 0 }, 1.5, 1.15), 6);
      expect(of(events, 'ring').map((e) => e.left)).toEqual([left]);
      expect([o.rings, o.beads]).toEqual([left, 0]);
      expect(v.you - you).toBeGreaterThanOrEqual(10);
      expect(dist(b.pos, { x: 0, y: 0 })).toBeGreaterThan(2);
      expect(v.others).toHaveLength(1);
      expect(v.bodies).toContain(b);
    }
    ready(); events.length = 0;
    fly(g, circle({ x: 0, y: 0 }, 1.5, 1.15), 6); wait(g, 2, safe(g));
    expect(of(events, 'catch').map((e) => e.kind)).toContain('other');
    expect(v.others).toHaveLength(0);
    expect(v.bodies).not.toContain(b);
  });
  test('the calm one cannot hurt or be burnt, comes to rest, and a loop round it finishes', () => {
    const { g, events } = make(3, LAST), v = g.view;
    g.act(); v.gifts.length = 0; wait(g, 12);
    const b = v.bodies.find((q) => q.kind === 'other')!, lives = v.lives;
    expect(Math.hypot(b.vel.x, b.vel.y)).toBeLessThan(0.6);
    for (const blaze of [0, 3]) { v.safe = 0; v.blaze = blaze; b.pos.x = v.head.pos.x; b.pos.y = v.head.pos.y; wait(g, 0.2); }
    expect([v.lives, of(events, 'hurt').length, of(events, 'burn').length, v.others.length]).toEqual([lives, 0, 0, 1]);
    v.blaze = 0; wait(g, 1); b.pos.x = 0; b.pos.y = 0;
    fly(g, circle({ x: 0, y: 0 }, 1.5, 1.3), 6, () => {});
    expect(v.one).toBeGreaterThan(0);
    expect(v.others).toHaveLength(0);
  });
});

/** the length of a line flown from (-6,-3) to (1,-3), then left alone */
function rest(g: Game, prepare?: () => void) {
  const v = g.view;
  fly(g, [{ x: -6, y: -3 }], 9); fly(g, [{ x: 1, y: -3 }], 9); prepare?.();
  const full = v.lineLen;
  wait(g, 1.5, safe(g)); const early = v.lineLen;
  wait(g, 4, safe(g)); return { full, early, late: v.lineLen };
}

describe('a line at rest', () => {
  test('draws in after a while, and grows back when you move', () => {
    const { g } = arena(0, 1), v = g.view; park(v.bodies);
    const r = rest(g);
    expect(r.full).toBeGreaterThan(5);
    expect(r.early).toBeGreaterThan(r.full * 0.95);
    expect(r.late).toBeLessThan(r.full * 0.5);
    fly(g, [{ x: 7, y: -3 }, { x: 7, y: 2 }], 9);
    expect(v.lineLen).toBeGreaterThan(r.full * 0.85);
  });
  test('not in the last act', () => {
    const { g } = make(0, LAST); g.act();
    const r = rest(g);
    expect(r.late).toBeGreaterThan(r.full * 0.95);
  });
  test('not while choosing', () => {
    const { g } = arena(0, 1); park(g.view.bodies);
    const r = rest(g, () => { g.view.choosing = true; });
    expect(r.late).toBeGreaterThan(r.full * 0.95);
  });
  test('not in the lesson', () => {
    const { g } = make(0, 0, 1, false); g.act(); wait(g, 1);
    const r = rest(g);
    expect(g.view.act).toBe(0);
    expect(r.late).toBeGreaterThan(r.full * 0.95);
  });
});
