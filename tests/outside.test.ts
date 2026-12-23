import { describe, expect, test } from 'vitest';
import { Bot } from '../src/outside/bot.ts';
import { FEEL, FIRST, Game, LAST, LATER } from '../src/outside/game.ts';
import { area, centre, crosses, dist, inside } from '../src/outside/geometry.ts';
import { type Body, type GameEvent, type Gift, type Vec, type View } from '../src/outside/types.ts';

const DT = 1 / 60;
type Ev<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;
const of = <T extends GameEvent['type']>(e: GameEvent[], type: T) => e.filter((x) => x.type === type) as Ev<T>[];

function make(act = 0, seed = 1, known?: Partial<Game['known']>) {
  const g = new Game(act, seed, known), events: GameEvent[] = [];
  g.on((e) => events.push(e));
  return { g, events };
}
/** steps until `done`; false if `seconds` went by first */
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
const park = (bodies: Body[]) => bodies.forEach((b, i) => hold(b, i % 2 ? 8 : -8, -4 + Math.floor(i / 2) * 1.2));

/** in play, gifts taken away, a whole first group on the field, frozen */
function arena(act: number, n: number, seed = 1) {
  const r = make(act, seed), v = r.g.view;
  r.g.act(); v.gifts.length = 0;
  expect(until(r.g, () => v.bodies.length >= n && v.bodies.every((b) => b.born >= 1), 20, safe(r.g))).toBe(true);
  return r;
}
/** an empty click wipes the line */
function clearLine(g: Game) {
  fly(g, [{ x: g.view.target.x, y: g.view.target.y + 0.01 }]);
  wait(g, 1, safe(g));
  if (g.view.chord.ready) g.act();
  wait(g, 1, safe(g));
}

describe('geometry', () => {
  const L: Vec[] = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 4 }, { x: 0, y: 4 }];
  test('inside: concave, either winding', () => {
    for (const p of [L, [...L].reverse()]) {
      expect(inside({ x: 0.5, y: 3 }, p)).toBe(true);
      expect(inside({ x: 3, y: 0.5 }, p)).toBe(true);
      expect(inside({ x: 3, y: 3 }, p)).toBe(false);
      expect(inside({ x: -1, y: 0.5 }, p)).toBe(false);
    }
  });
  test('area is signed; crosses', () => {
    expect(Math.abs(area(L))).toBeCloseTo(7);
    expect(area([...L].reverse())).toBeCloseTo(-area(L));
    expect(crosses({ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }, { x: 2, y: 0 })).toBe(true);
    expect(crosses({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBe(false);
    expect(crosses({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 3, y: 0 }, { x: 0, y: 3 })).toBe(false);
  });
  test('centre lies inside', () => {
    const U: Vec[] = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }, { x: 4, y: 5 }, { x: 4, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 5 }, { x: 0, y: 5 }];
    for (const p of [L, [...L].reverse(), circle({ x: 2, y: 1 }, 1, 1), U]) expect(inside(centre(p), p), JSON.stringify(p.slice(0, 8))).toBe(true);
  });
});

describe('start and pause', () => {
  test('title moves, act starts play', () => {
    const { g } = make(), v = g.view;
    expect(v.phase).toBe('title');
    const head = { ...v.head.pos }, body = { ...v.bodies[0]!.pos };
    wait(g, 1);
    expect(dist(head, v.head.pos)).toBeGreaterThan(0.3);
    expect(dist(body, v.bodies[0]!.pos)).toBeGreaterThan(0.05);
    g.act();
    expect(v.phase).toBe('play');
  });
  test('pause freezes everything; again gives a clean title', () => {
    const { g, events } = make(2, 3), v = g.view;
    g.act(); wait(g, 2, safe(g));
    g.pause(true);
    const before = JSON.stringify(v), n = events.length;
    wait(g, 3); g.act(); wait(g, 1);
    expect(JSON.stringify(v)).toBe(before);
    expect(events.length).toBe(n);
    g.pause(false); g.again();
    expect([v.phase, v.you, v.beads.length, v.loose.length, v.hollows.length, v.stars.length, v.gifts.length, v.full, v.one, v.choosing, v.bodies.length]).toEqual(['title', 1, 0, 0, 0, 0, 0, 0, 0, false, 3]);
    g.act(); expect(v.phase).toBe('play');
  });
});

describe('loops', () => {
  test.each([['a circle', 0.8], ['the circle drawn as the hint', 1]] as const)('the first lesson, no click: %s closes by itself', (_, size) => {
    for (const seed of [1, 2, 3, 4]) {
      const { g, events } = make(0, seed), v = g.view;
      g.act(); expect(until(g, () => !!v.hint && v.bodies.length === 1 && v.bodies[0]!.born >= 1, 5)).toBe(true);
      const c = { ...v.hint!.pos }, radius = v.hint!.r * size;
      fly(g, circle(c, radius, 1.3, Math.atan2(v.head.pos.y - c.y, v.head.pos.x - c.x)), 5, () => {});
      wait(g, 1.5);
      expect(of(events, 'snap')).toHaveLength(0);
      expect(of(events, 'catch'), `seed ${seed}`).toHaveLength(1);
      expect(of(events, 'gather')).toHaveLength(1);
      expect(v.you).toBe(2);
    }
  });
  test('a click joins the ends and takes exactly the held', () => {
    const { g, events } = arena(1, 4), v = g.view, them = [...v.bodies];
    park(them);
    fly(g, [{ x: 1.6, y: 0 }]); clearLine(g);
    hold(them[0]!, 0, 0); hold(them[1]!, 0.3, 0.3);
    fly(g, circle({ x: 0, y: 0 }, 1.6, 0.75));
    wait(g, 0.6, safe(g));
    const held = v.bodies.filter((b) => b.held).map((b) => b.id).sort();
    expect(held).toEqual([them[0]!.id, them[1]!.id].sort());
    expect(v.chord.count).toBe(2);
    events.length = 0; g.act(); wait(g, 2, safe(g));
    expect(of(events, 'catch')).toHaveLength(2);
    expect(held.every((id) => !v.bodies.some((b) => b.id === id))).toBe(true);
    expect(them.slice(2).every((b) => v.bodies.includes(b))).toBe(true);
  });
  test('a pair is only taken together', () => {
    for (const both of [false, true]) {
      const { g, events } = arena(3, 4), v = g.view, a = v.bodies.find((b) => b.mate >= 0)!, b = v.bodies.find((q) => q.id === a.mate)!;
      park(v.bodies);
      fly(g, [{ x: 1.6, y: 0 }]); clearLine(g);
      hold(a, 0, 0); if (both) hold(b, 0.4, 0.2);
      events.length = 0;
      fly(g, circle({ x: 0, y: 0 }, 1.6, 1.25));
      wait(g, 2, safe(g));
      expect(of(events, 'catch')).toHaveLength(both ? 2 : 0);
      if (both) continue;
      // one of the two is not a loop; a click across them says why nothing happened
      g.act(); wait(g, 1, safe(g));
      expect(of(events, 'catch')).toHaveLength(0);
      expect(of(events, 'pair').length).toBeGreaterThan(0);
    }
  });

  test('a line across itself with nobody inside is not a loop', () => {
    const { g, events } = arena(1, 4), v = g.view;
    park(v.bodies); fly(g, [{ x: 1, y: 0 }]); clearLine(g);
    events.length = 0;
    fly(g, circle({ x: 0, y: 0 }, 1, 1.3));
    expect(of(events, 'close')).toHaveLength(0);
    expect(v.lineLen).toBeGreaterThan(2 * Math.PI);
  });
  test('an empty click spends the line', () => {
    const { g, events } = arena(1, 4), v = g.view;
    park(v.bodies); fly(g, [{ x: 1, y: 0 }]); clearLine(g);
    fly(g, circle({ x: 0, y: 0 }, 1, 0.75)); wait(g, 0.5, safe(g));
    events.length = 0; g.act(); wait(g, 0.6, safe(g));
    expect(of(events, 'close').map((e) => e.hollow.total)).toEqual([0]);
    expect(v.lineLen).toBeLessThan(0.3);
  });
  test('full: a click round nobody takes everybody outside, crossing does not', () => {
    const { g, events } = arena(2, 12), v = g.view, n = v.bodies.length;
    expect(v.full).toBe(1);
    for (const b of v.bodies) hold(b);
    events.length = 0;
    fly(g, circle({ x: 0, y: 0 }, 0.9, 1.3));
    wait(g, 1, safe(g));
    expect(of(events, 'close')).toHaveLength(0);
    expect(v.full).toBe(1);
    g.act(); wait(g, 3, safe(g));
    const out = of(events, 'close').filter((e) => e.hollow.out);
    expect(out).toHaveLength(1);
    expect(out[0]!.hollow.total).toBe(n);
    expect(of(events, 'catch')).toHaveLength(n);
    expect(v.full).toBe(0);
  });
});

/** a wall at x = 0 between the hunters on the left and you on the right */
function wall(g: Game) {
  fly(g, [{ x: 0, y: -2.2 }]); clearLine(g);
  fly(g, [{ x: 0, y: 2.2 }, { x: 2, y: 2.2 }, { x: 2, y: 0 }]);
}

describe('the line', () => {
  test('no kin gets through a standing line without a cut', () => {
    const { g, events } = arena(1, 4), v = g.view, them = [...v.bodies];
    park(them); wall(g);
    them.forEach((b, i) => { hold(b, -0.7 - (i % 2) * 0.6, -0.6 + i * 0.4); b.stun = 0; });
    let through = 0;
    for (let t = 0; t < 8; t += DT) {
      const was = them.map((b) => ({ ...b.pos }));
      v.safe = 5; g.update(DT);
      them.forEach((b, k) => { for (let i = 4; i < v.line.length - 1; i++) if (crosses(was[k]!, b.pos, v.line[i]!, v.line[i + 1]!)) through++; });
    }
    expect(of(events, 'cut')).toHaveLength(0);
    expect(through).toBe(0);
  });
  test('a heavy one finally breaks it', () => {
    const { g, events } = arena(1, 4), v = g.view, b = v.bodies[0]!;
    park(v.bodies); wall(g);
    events.length = 0;
    b.kind = 'heavy'; hold(b, -1, 0); b.stun = 0;
    expect(until(g, () => of(events, 'cut').length > 0, 20, safe(g))).toBe(true);
  });
  test('a swift one cuts it', () => {
    const { g, events } = arena(1, 4), v = g.view, b = v.bodies[0]!;
    park(v.bodies); wall(g);
    events.length = 0;
    b.kind = 'swift'; hold(b, -4, 0); b.stun = 0;
    expect(until(g, () => of(events, 'cut').length > 0, 30, safe(g))).toBe(true);
    expect(of(events, 'dart').length).toBeGreaterThan(0);
    const lost = of(events, 'cut')[0]!.lost;
    expect(sum(v)).toBe(lost);
  });
});

/** beads lying about */
const sum = (v: View) => v.loose.reduce((s, l) => s + l.n, 0);
/** a kin put on your head */
function bite(g: Game, b: Body) { hold(b, g.view.head.pos.x, g.view.head.pos.y); b.stun = 0; g.view.safe = 0; g.view.blaze = 0; g.update(DT); }

/** `n` frozen kin in the middle, `gifts` yours, one loop round them; whoever else there is stays parked far off */
function take(n: number, gifts: Gift[] = [], act = 4, before?: (g: Game) => void) {
  const r = arena(act, n < 5 ? 4 : n), v = r.g.view, them = v.bodies.slice(0, n);
  for (const b of v.bodies) { b.kind = 'kin'; b.worth = 1; b.mate = -1; }
  park(v.bodies); fly(r.g, [{ x: 1.6, y: 0 }]); clearLine(r.g);
  them.forEach((b, i) => hold(b, Math.cos(i) * 0.4, Math.sin(i) * 0.4));
  v.gifts.push(...gifts); before?.(r.g); r.events.length = 0;
  const you = v.you;
  fly(r.g, circle({ x: 0, y: 0 }, 1.6, 1.15));
  expect(until(r.g, () => v.hollows.every((h) => h.state !== 0), 3, safe(r.g))).toBe(true);
  return { ...r, gained: v.you - you };
}

describe('a new game and what is known', () => {
  test('without the lesson: the sleeper and the hint', () => {
    const { g } = make(0, 1), v = g.view;
    g.act(); wait(g, 1);
    expect(v.bodies.map((b) => b.kind)).toEqual(['sleeper']);
    expect(v.hint).not.toBeNull();
  });
  test('with it: straight into a group', () => {
    const { g } = make(0, 1, { lesson: true }), v = g.view;
    g.act(); wait(g, 1.5, safe(g));
    expect(v.hint).toBeNull();
    expect(v.bodies.length).toBeGreaterThan(1);
    expect(v.bodies.every((b) => b.kind !== 'sleeper')).toBe(true);
  });
  test('in the lesson sky a touch never costs a light', () => {
    const { g, events } = make(0, 1), v = g.view, bot = new Bot('plain', 1);
    expect(until(g, () => v.phase === 'play' && v.bodies.some((b) => b.kind === 'kin' && b.born >= 1 && b.falling < 0), 60, () => { v.safe = 5; bot.update(g, DT); })).toBe(true);
    expect(v.act).toBe(0);
    for (let i = 0; i < 5; i++) { bite(g, v.bodies.find((b) => b.kind === 'kin')!); }
    expect(of(events, 'hurt').length).toBeGreaterThan(0);
    expect([v.lives, v.phase]).toEqual([FEEL.lives, 'play']);
  });
});

describe('lost and found', () => {
  test('a touch breaks the whole line: one light, a few pieces; flying over one gives it back', () => {
    const { g, events } = arena(1, 4), v = g.view, you = v.you;
    park(v.bodies); fly(g, [{ x: 0, y: 0 }]);
    bite(g, v.bodies[0]!); park([v.bodies[0]!]);
    expect(of(events, 'hurt')[0]!.lost).toBe(you - 1);
    expect([v.lives, v.you, v.beads.length]).toEqual([FEEL.lives - 1, 1, 0]);
    expect(v.loose.length).toBeLessThanOrEqual(FEEL.pieces);
    expect(sum(v)).toBe(you - 1);
    wait(g, 0.6, safe(g));
    for (let i = 0; i < 20 && !of(events, 'pick').length && v.loose[0]; i++) fly(g, [{ ...v.loose[0].pos }], 9);
    const picks = of(events, 'pick');
    expect(picks.length).toBeGreaterThan(0);
    expect(v.you).toBe(1 + picks.reduce((s, p) => s + p.n, 0));
    expect(v.you - 1 + sum(v)).toBe(you - 1);
  });
  test('breaking and picking up neither makes nor loses a bead, above 90 too', () => {
    const { g, events } = take(2, [], 4, (g) => { for (const b of g.view.bodies.slice(0, 2)) b.worth = 70; }), v = g.view, you = v.you;
    expect(you).toBeGreaterThan(141);
    wait(g, 4, safe(g));
    for (let round = 0; round < 2; round++) {
      v.lives = 3; bite(g, v.bodies[0]!); park([v.bodies[0]!]);
      expect(of(events, 'hurt')[round]!.lost).toBe(you - 1);
      expect(sum(v)).toBe(you - 1);
      wait(g, 0.6, safe(g));
      for (const l of v.loose) { l.pos = { x: v.head.pos.x + 0.05, y: v.head.pos.y }; l.vel = { x: 0, y: 0 }; }
      wait(g, 0.1, safe(g));
      expect([v.loose.length, v.you]).toEqual([0, you]);
    }
  });
  test('a forgotten piece hunts you, and looping it gives it back', () => {
    const { g, events } = arena(1, 4), v = g.view, you = v.you;
    park(v.bodies); fly(g, [{ x: 0, y: 0 }]);
    bite(g, v.bodies[0]!); park([v.bodies[0]!]);
    const n = v.loose.length;
    fly(g, [{ x: 0, y: 4.9 }]); wait(g, FEEL.loose + 2, safe(g));
    const gone = v.bodies.filter((b) => b.was), lying = of(events, 'pick').reduce((s, p) => s + p.n, 0);
    expect(v.loose).toHaveLength(0);
    expect(of(events, 'forget')).toHaveLength(gone.length);
    expect(gone.length + of(events, 'pick').length).toBe(n);
    expect(gone.reduce((s, b) => s + b.worth, 0) + lying).toBe(you - 1);
    expect(gone.length).toBeGreaterThan(0);
    park(v.bodies); fly(g, [{ x: 1.4, y: 0 }]); clearLine(g);
    const one = gone[0]!, had = v.you; hold(one, 0, 0);
    fly(g, circle({ x: 0, y: 0 }, 1.4, 1.15)); wait(g, 2, safe(g));
    expect(v.bodies).not.toContain(one);
    expect(v.you - had).toBeGreaterThanOrEqual(one.worth);
  });
});

/** your last light is put out; a second kin stays near, to be gone round or not */
function lastLight() {
  const r = arena(1, 4), g = r.g, v = g.view;
  park(v.bodies); fly(g, [{ x: 0, y: 0 }]); clearLine(g);
  hold(v.bodies[1]!, 2, 0);
  v.lives = 1; bite(g, v.bodies[0]!); park([v.bodies[0]!]);
  return { ...r, near: v.bodies[1]! };
}

describe('the last breath', () => {
  test('doing nothing: over, when the breath is out', () => {
    const { g } = lastLight(), v = g.view;
    expect([v.phase, v.lives]).toEqual(['down', 0]);
    expect(v.breath).toBeGreaterThan(0.95);
    wait(g, 1);
    expect(v.breath).toBeGreaterThan(0);
    expect(v.breath).toBeLessThan(0.95);
    expect(until(g, () => v.phase !== 'down', 10)).toBe(true);
    expect([v.phase, v.breath]).toEqual(['over', 0]);
  });
  test('a loop round somebody saves, once a run', () => {
    const { g, events } = lastLight(), v = g.view;
    fly(g, circle({ x: 2, y: 0 }, 1.1, 1.2, Math.PI), 8, () => {});
    expect(until(g, () => v.phase !== 'down', 3)).toBe(true);
    expect([v.phase, v.lives, of(events, 'saved').length]).toEqual(['play', 1, 1]);
    expect(v.blaze).toBeGreaterThan(0);
    park(v.bodies); wait(g, 6, safe(g));
    events.length = 0; bite(g, v.bodies[0]!);
    expect(v.phase).toBe('over');
    expect(of(events, 'phase').map((e) => e.phase)).toEqual(['over']);
  });
});

describe('blaze', () => {
  test('comes from a loop of enough, not from fewer', () => {
    expect(take(FEEL.blaze.from).g.view.blaze).toBeGreaterThan(0);
    const few = take(FEEL.blaze.from - 1);
    expect(of(few.events, 'blaze')).toHaveLength(0);
    expect(few.g.view.blaze).toBe(0);
  });
  test('ablaze a touch takes the body and costs nothing; it runs out, with a grace', () => {
    const { g, events } = take(FEEL.blaze.from), v = g.view, b = v.bodies[0]!, you = v.you, lives = v.lives;
    events.length = 0; hold(b, v.head.pos.x, v.head.pos.y); b.stun = 0; v.safe = 0; g.update(DT);
    expect([of(events, 'burn').length, of(events, 'hurt').length, v.lives]).toEqual([1, 0, lives]);
    expect(v.bodies).not.toContain(b);
    expect(v.you).toBeGreaterThan(you);
    park(v.bodies); v.safe = 0;
    expect(until(g, () => v.blaze === 0, 10)).toBe(true);
    expect(v.safe).toBeGreaterThan(0);
  });
});

describe('lights', () => {
  test('a big loop gives one back, never above most', () => {
    for (const [n, before, after] of [[FEEL.heal, 1, 2], [FEEL.heal - 1, 1, 1], [FEEL.heal, FEEL.lives, FEEL.lives]] as const) {
      const r = take(n, [], 4, (g) => { g.view.lives = before; });
      expect(r.g.view.lives, `${n} taken at ${before} lights`).toBe(after);
      expect(of(r.events, 'heal')).toHaveLength(after - before);
    }
  });
  test('mend: all your lights, and one more', () => {
    const { g } = take(1, [], 1, (g) => { g.view.lives = 1; g.view.bodies[0]!.gift = 'mend'; g.view.bodies[0]!.worth = 0; }), v = g.view;
    expect(v.gifts).toEqual(['mend']);
    expect([v.lives, v.most]).toEqual([FEEL.lives + 1, FEEL.lives + 1]);
  });
});

describe('gifts, one by one', () => {
  test('taking a gift gives no blaze', () => {
    const { g, events } = take(1, ['sun'], 1, (g) => { g.view.bodies[0]!.gift = 'long'; g.view.bodies[0]!.worth = 0; });
    expect(of(events, 'gift')).toHaveLength(1);
    expect(of(events, 'blaze')).toHaveLength(0);
    expect(g.view.blaze).toBe(0);
  });
  test('tide: a closed loop draws the others near', () => {
    const at = (gifts: Gift[]) => { let b: Body; const { g } = take(1, gifts, 1, (g) => { b = g.view.bodies[2]!; hold(b, 4.5, 0); }); wait(g, 1, safe(g)); return dist(b!.pos, { x: 0, y: 0 }); };
    expect(at([])).toBeCloseTo(4.5, 0);
    expect(at(['tide'])).toBeLessThan(3.5);
  });
  test('sun: you burn sooner and longer', () => {
    expect(take(FEEL.blaze.from - 1, ['sun']).g.view.blaze).toBeGreaterThan(0);
    expect(take(FEEL.blaze.from, ['sun']).g.view.blazeOf).toBeGreaterThan(take(FEEL.blaze.from).g.view.blazeOf);
  });
  test('spark: three at once send out a light for one more', () => {
    for (const gifts of [[], ['spark']] as Gift[][]) {
      let fourth: Body;
      const { g, events } = take(3, gifts, 1, (g) => { fourth = g.view.bodies[3]!; }), v = g.view;
      wait(g, 3, safe(g));
      expect(of(events, 'spark').length).toBe(gifts.length ? 1 : 0);
      expect(v.bodies.includes(fourth!)).toBe(!gifts.length);
    }
  });
  test('thorn: who leans on your line becomes you', () => {
    const { g, events } = arena(1, 4), v = g.view, b = v.bodies[0]!;
    park(v.bodies); wall(g);
    v.gifts.push('thorn'); const you = v.you; hold(b, -0.8, 0); b.stun = 0;
    expect(until(g, () => !v.bodies.includes(b), 8, safe(g))).toBe(true);
    expect(of(events, 'thorn')).toHaveLength(1);
    expect(v.you).toBe(you + 1);
  });
  test('many: four or more at once count twice', () => {
    expect(take(4, ['many'], 1).gained).toBeGreaterThanOrEqual(take(4, [], 1).gained + 4);
    expect(take(3, ['many'], 1).gained).toBe(take(3, [], 1).gained);
  });
});

/** what a run that has just started must look like */
function fresh(g: Game, startAt: number, maxId: number) {
  const v = g.view;
  expect([v.phase, v.act, v.you, v.beads.length, v.lives, v.most, v.gifts.length]).toEqual(['play', startAt, 1 + 9 * startAt, 9 * startAt, FEEL.lives, FEEL.lives, startAt]);
  expect([v.loose.length, v.sparks.length, v.hollows.length, v.stars.length, v.blaze, v.breath, v.full, v.one, v.choosing]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, false]);
  expect(v.bodies.filter((b) => b.id <= maxId || b.gift || b.was)).toEqual([]);
}
const newest = (g: Game) => Math.max(0, ...g.view.bodies.map((b) => b.id));

describe('a run is over', () => {
  test('act after about a second starts a new one', () => {
    const { g } = lastLight(), v = g.view;
    expect(until(g, () => v.phase === 'over', 10)).toBe(true);
    wait(g, 0.2); g.act();
    expect(v.phase).toBe('over');
    wait(g, 1); const id = newest(g); g.act();
    fresh(g, 1, id);
  });
  test.each(['choosing', 'down', 'over', 'hollow open', 'last loop'] as const)('retry while %s starts clean', (when) => {
    let g: Game, startAt = 0;
    if (when === 'down' || when === 'over') { g = lastLight().g; startAt = 1; if (when === 'over') expect(until(g, () => g.view.phase === 'over', 10)).toBe(true); }
    else if (when === 'last loop') { g = make(LAST).g; startAt = LAST; g.act(); fly(g, circle({ x: 0, y: 0 }, 1.5, 1.2)); expect(g.view.one).toBeGreaterThan(0); }
    else {
      g = make().g; const bot = new Bot('plain', 1), v = g.view;
      expect(until(g, () => (when === 'choosing' ? v.choosing : v.hollows.some((h) => h.state === 0 && h.total > 0)), 200, () => bot.update(g, DT))).toBe(true);
    }
    const id = newest(g); g.retry();
    fresh(g, startAt, id);
    wait(g, 1.5, safe(g));
    expect(g.view.hollows).toHaveLength(0);
    expect(g.view.bodies.filter((b) => b.gift)).toHaveLength(0);
  });
});

describe('restart while paused', () => {
  test('says that the pause is over', () => {
    const { g, events } = make(1, 1);
    g.act(); g.pause(true); g.retry();
    expect(g.paused).toBe(false);
    expect(of(events, 'pause').at(-1)!.on).toBe(false);
  });
});

describe('from run to run', () => {
  /** every light and the last breath spent */
  const end = (g: Game) => { const v = g.view; v.lives = 1; v.breaths = 0; expect(until(g, () => v.bodies.some((b) => b.kind === 'kin' && b.born >= 1 && b.falling < 0), 20, safe(g))).toBe(true); bite(g, v.bodies.find((b) => b.kind === 'kin' && b.born >= 1 && b.falling < 0)!); expect(v.phase).toBe('over'); };
  test('a run that got past the first sky brings one more gift, offered first in the next', () => {
    const { g, events } = make(0, 1), v = g.view, bot = new Bot('plain', 1);
    expect(until(g, () => v.act === 1, 200, () => bot.update(g, DT))).toBe(true);
    expect(g.known.lesson).toBe(true);
    end(g);
    const gift = of(events, 'unlock')[0]!.gift;
    expect(LATER).toContain(gift);
    expect([g.known.newest, g.known.gifts.length]).toEqual([gift, FIRST.length + 1]);
    g.retry();
    expect(v.hint).toBeNull();
    const bot2 = new Bot('plain', 2);
    expect(until(g, () => v.choosing, 200, () => bot2.update(g, DT))).toBe(true);
    const offered = v.bodies.flatMap((b) => (b.gift ? [b.gift] : []));
    expect(offered).toHaveLength(3);
    expect(offered).toContain(gift);
  });
  test('nothing from the first sky; nothing more when all are known', () => {
    const early = make(0, 1, { lesson: true }); early.g.act(); end(early.g);
    expect(of(early.events, 'unlock')).toHaveLength(0);
    const all = make(1, 1, { lesson: true, gifts: [...FIRST, ...LATER], newest: 'mend' }); all.g.act(); end(all.g);
    expect(of(all.events, 'unlock')).toHaveLength(0);
    expect(all.g.known.newest).toBeNull();
  });
  test('fewer than three gifts when the bag is short', () => {
    const { g } = make(0, 1), v = g.view, bot = new Bot('plain', 1);
    g.act(); (g as unknown as { bag: Gift[] }).bag.splice(2);
    expect(until(g, () => v.choosing, 200, () => bot.update(g, DT))).toBe(true);
    expect(v.bodies.filter((b) => b.gift)).toHaveLength(2);
  });
});

describe('the first lesson, by many hands', () => {
  // one turn and a little more round the sleeper, no click: any size, speed, direction and some shaking
  for (const r of [0.75, 1.05, 1.3, 1.5]) for (const secs of [0.9, 1.6, 3]) for (const dir of [1, -1]) test(`circle of ${r} in ${secs} s, ${dir > 0 ? 'left' : 'right'}`, () => {
    const g = new Game(0, 2); g.act(); for (let i = 0; i < 40; i++) g.update(1 / 60);
    const c = { ...g.view.hint!.pos }, n = Math.round(secs * 60 * 1.12), a0 = Math.atan2(g.view.head.pos.y - c.y, g.view.head.pos.x - c.x);
    for (let i = 0; i < n + 40 && g.view.you === 1; i++) { const k = Math.min(i, n), a = a0 + (dir * k * Math.PI * 2) / (secs * 60), w = r * (1 + 0.08 * Math.sin(k * 0.21)); g.setTarget(c.x + Math.cos(a) * w, c.y + Math.sin(a) * w); g.update(1 / 60); }
    for (let i = 0; i < 60; i++) g.update(1 / 60);
    expect(g.view.you).toBeGreaterThan(1);
  });
});
