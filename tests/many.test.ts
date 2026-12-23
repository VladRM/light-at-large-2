import { beforeAll, describe, expect, test } from 'vitest';
import { Bot, type Style } from '../src/many/bot.ts';
import { Game, LAST, MOVES } from '../src/many/game.ts';
import { FIELD, type GameEvent, type View } from '../src/many/types.ts';

const DT = 1 / 60;

function make(startAt = 0, seed = 1) {
  const g = new Game(startAt, seed), events: GameEvent[] = [];
  g.on((e) => events.push(e));
  return { g, events };
}
function started(startAt = 0, seed = 1) { const r = make(startAt, seed); r.g.act(); return r; }
/** steps until `done`; false if `seconds` of play went by first */
function until(g: Game, done: () => boolean, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += DT) { if (done()) return true; each?.(); g.update(DT); }
  return done();
}
function finite(x: unknown, path = 'view'): string | null {
  if (typeof x === 'number') return Number.isFinite(x) ? null : path;
  if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) { const bad = finite(v, `${path}.${k}`); if (bad) return bad; }
  return null;
}

type Ev<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;
const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e) => e.type === type) as Ev<T>[];
const coming = (g: Game) => (g as unknown as { queue: unknown[] }).queue.length;
const others = (g: Game) => g.view.bodies.filter((b) => b.id !== g.view.me && b.falling < 0);
const hunters = (g: Game) => coming(g) + others(g).length;

/** a group, all of it arrived, held still so that it can be put where a test wants it */
function group(movement = 1) {
  const r = started(movement);
  expect(until(r.g, () => coming(r.g) === 0, 20, () => { r.g.view.safe = 5; })).toBe(true);
  r.events.length = 0;
  return { ...r, them: others(r.g) };
}
/** you in the middle, the hunters at these places; the ring is brought up to date */
function place(g: Game, spots: [number, number][], you: [number, number] | null = [0, 0]) {
  if (you) { g.you.pos = { x: you[0], y: you[1] }; g.you.vel = { x: 0, y: 0 }; g.setTarget(...you); }
  others(g).forEach((b, i) => { const [x, y] = spots[i]!; b.pos = { x, y }; b.vel = { x: 0, y: 0 }; b.born = 1; b.stun = 30; });
  g.view.safe = 5;
  g.update(DT);
}
function leapTo(g: Game, id: number) {
  const to = g.view.bodies.find((b) => b.id === id)!;
  g.setTarget(to.pos.x, to.pos.y); g.act();
  expect(g.view.me).toBe(id);
}
const settleDown = (g: Game, seconds = 2) => until(g, () => false, seconds, () => { g.view.safe = 5; });

interface Run { g: Game; events: GameEvent[]; faults: string[]; seen: Set<number>; seconds: number }
/** a bot plays; what must always hold is checked after every frame. `twice`: a second leap right after each one */
function play(style: Style, seed: number, startAt: number, seconds: number, twice = false): Run {
  const { g, events } = make(startAt, seed), bot = new Bot(style, seed), v: View = g.view;
  const faults = new Set<string>(), seen = new Set<number>();
  let cleared = 0, inGroup = 0, t = 0;
  g.on((e) => {
    if (e.type === 'hurt' && v.movement === LAST) faults.add('hurt in the last movement');
    if (e.type === 'wave') { inGroup = 0; if (e.index !== cleared) faults.add(`group ${e.index} after ${cleared} clears`); }
    if (e.type === 'star' && e.clear) { cleared++; if (++inGroup > 1) faults.add('a group cleared twice'); }
  });
  let frame = 0;
  for (; t < seconds; t += DT, frame++) {
    const n = events.length, leaps = v.leaps, petals = v.petals, movement = v.movement, wave = v.wave;
    bot.update(g, DT); if (twice && v.leaps > leaps) g.act(); g.update(DT);
    if (v.phase === 'end') break;
    const fresh = events.slice(n);
    if (!Number.isInteger(v.petals) || v.petals < 0 || v.petals > 3) faults.add(`petals ${v.petals}`);
    if (v.wave - wave > 1 || v.wave !== cleared) faults.add(`wave ${wave} -> ${v.wave}, ${cleared} clears`);
    if (movement === LAST && v.petals < petals) faults.add('petal lost in the last movement');
    const you = v.bodies.find((b) => b.id === v.me);
    if (!you) faults.add('you are not among the bodies');
    else if (v.phase !== 'title' && (Math.abs(you.pos.x) > FIELD.x || Math.abs(you.pos.y) > FIELD.y)) faults.add(`left the field at ${you.pos.x},${you.pos.y}`);
    if (frame % 15 === 0) { const bad = finite(v); if (bad) faults.add(`not finite: ${bad}`); }
    seen.add(v.movement);
    // on the frame a group or a movement begins the ring still describes what was before
    if (!you || v.phase !== 'play' || v.one > 0 || fresh.some((e) => e.type === 'wave' || e.type === 'movement' || e.type === 'phase')) continue;
    const r = v.ring, all = hunters(g);
    if (v.movement !== LAST) {
      if (r.want !== Math.max(1, all - 1)) faults.add(`want ${r.want} with ${all} hunters`);
      if (r.ready && (r.count !== r.want || r.target < 0)) faults.add(`ready with ${r.count}/${r.want}, target ${r.target}`);
      if (r.trapped && r.count !== all) faults.add(`trapped with ${r.count}/${all} inside`);
      if (!r.trapped && all > 0 && r.count === all && !v.hollows.some((h) => h.state === 0)) faults.add('all inside, not trapped');
    }
    if (r.target >= 0) {
      const to = v.bodies.find((b) => b.id === r.target);
      if (!to) faults.add('target does not exist');
      else {
        if (to.id === v.me) faults.add('target is you');
        if (to.falling >= 0) faults.add('target is falling');
        if (v.movement !== LAST && (to.held || Math.hypot(to.pos.x - you.pos.x, to.pos.y - you.pos.y) < r.r - 1e-9)) faults.add(`target inside the ring, movement ${v.movement}`);
      }
    }
  }
  return { g, events, faults: [...faults], seen, seconds: t };
}

describe('many: beginning', () => {
  test('the title becomes play on act, and you are still there', () => {
    const { g, events } = make();
    until(g, () => false, 1);
    expect(g.view.phase).toBe('title');
    const me = g.view.me;
    g.act();
    expect(g.view.phase).toBe('play');
    expect(g.view.me).toBe(me);
    expect(g.you).toBeDefined();
    expect(events).toContainEqual({ type: 'phase', phase: 'play' });
    expect(events).toContainEqual({ type: 'movement', index: 0 });
  });

  test('the lesson can be finished', () => {
    for (const seed of [1, 2, 3]) {
      const { g } = make(0, seed), bot = new Bot('plain', seed);
      expect(until(g, () => g.view.movement === 1, 90, () => bot.update(g, DT)), `seed ${seed}`).toBe(true);
    }
  });
});

describe('many: leaping', () => {
  test('makes you the target, with its hue, and is counted', () => {
    const { g, events } = started();
    until(g, () => false, 1);
    const old = g.view.me, to = g.view.bodies.find((b) => b.id === g.view.ring.target)!;
    expect(to).toBeDefined();
    const { id, hue } = to;
    g.act();
    expect(g.view.me).toBe(id);
    expect(g.view.me).not.toBe(old);
    expect(g.you.hue).toBe(hue);
    expect(g.view.leaps).toBe(1);
    expect(events.find((e) => e.type === 'leap')).toMatchObject({ hue });
  });

  test('with one or more held makes a star of exactly the bodies caught, which are gone', () => {
    for (const held of [1, 2]) {
      const { g, events, them } = group();
      place(g, [[0.8, 0], held > 1 ? [-0.8, 0] : [-6, 3], [6, 0], [6, -3]]);
      expect(g.view.ring.count).toBe(held);
      leapTo(g, them[2]!.id);
      expect(until(g, () => of(events, 'star').length > 0, 5)).toBe(true);
      const star = of(events, 'star')[0]!;
      expect(star).toMatchObject({ n: held, clear: false, perfect: false });
      expect(of(events, 'catch').map((e) => e.n)).toEqual(Array.from({ length: held }, (_, i) => i + 1));
      expect(g.view.bodies.filter((b) => them.slice(0, held).includes(b))).toEqual([]);
      expect(of(events, 'fail')).toEqual([]);
    }
  });

  test('with nobody held fails, and the body you left comes back as a hunter', () => {
    const { g, events, them } = group();
    place(g, [[4, 0], [-6, 3], [6, -3], [-6, -3]]);
    expect(g.view.ring.count).toBe(0);
    const left = g.you.hue;
    leapTo(g, them[0]!.id);
    settleDown(g);
    expect(of(events, 'fail')).toHaveLength(1);
    expect(of(events, 'star')).toEqual([]);
    const woken = others(g).find((b) => b.hue === left)!;
    expect(woken).toBeDefined();
    expect(woken.kind).not.toBe('sleeper');
    expect(hunters(g)).toBe(4);
  });
});

describe('many: groups', () => {
  test('there are ten closed groups: nobody else comes', () => {
    expect(MOVES.flatMap((m) => m.waves)).toHaveLength(10);
    const { g, events, them } = group();
    settleDown(g, 20);
    expect(of(events, 'spawn')).toEqual([]);
    expect(others(g)).toHaveLength(them.length);
  });

  test('one leap for the whole group is perfect, and clears it once', () => {
    const { g, events, them } = group();
    place(g, [[0.8, 0], [-0.8, 0], [0, 0.8], [6, 0]]);
    expect(g.view.ring).toMatchObject({ count: 3, want: 3, ready: true, trapped: false, target: them[3]!.id });
    const wave = g.view.wave;
    leapTo(g, them[3]!.id);
    settleDown(g, 0.8);
    expect(of(events, 'star')).toMatchObject([{ n: 3, clear: true, perfect: true }]);
    expect(g.view.wave).toBe(wave + 1);
    expect(g.view.perfect).toBe(1);
    expect(until(g, () => of(events, 'wave').length > 0, 10)).toBe(true);
    expect(g.view.petals).toBe(3);
  });

  test('two quick leaps clear a group once, and not perfectly', () => {
    const { g, events, them } = group();
    place(g, [[0.8, 0], [6, 0], [6, 1], [-6, 0]]);
    const wave = g.view.wave;
    leapTo(g, them[1]!.id);
    leapTo(g, them[3]!.id);
    expect(g.view.petals).toBe(1);
    settleDown(g, 1);
    expect(of(events, 'star').map((e) => [e.clear, e.perfect])).toEqual([[false, false], [true, false]]);
    expect(g.view.wave).toBe(wave + 1);
    expect(g.view.perfect).toBe(0);
  });

  test('all inside is a trap', () => {
    const { g } = group();
    place(g, [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]);
    expect(g.view.ring).toMatchObject({ count: 4, trapped: true, ready: false, target: -1 });
  });

  test('when exactly one hunter is left, two more come', () => {
    const { g, events, them } = group();
    place(g, [[0.8, 0], [-0.8, 0], [0, 0.8], [6, 0]]);
    others(g).find((b) => b.id === them[2]!.id)!.pos = { x: -6, y: 0 };
    g.update(DT);
    expect(g.view.ring.count).toBe(2);
    leapTo(g, them[3]!.id);
    settleDown(g);
    expect(of(events, 'star')).toMatchObject([{ n: 2, clear: false }]);
    expect(of(events, 'spawn')).toHaveLength(2);
    expect(hunters(g)).toBe(3);
    expect(g.view).toMatchObject({ left: 3, goal: 6, wave: 0 });
  });
});

describe('many: petals', () => {
  test('in the first movement a leap costs nothing, later one petal', () => {
    for (const movement of [0, 1]) {
      const { g } = started(movement);
      until(g, () => false, 1);
      g.act();
      expect(g.view.leaps).toBe(1);
      expect(g.view.petals).toBe(movement === 0 ? 3 : 2);
    }
  });

  test('a touch costs one petal and gives safety', () => {
    const { g, events } = started(1);
    expect(until(g, () => events.some((e) => e.type === 'hurt'), 60)).toBe(true);
    expect(g.view.petals).toBe(2);
    expect(g.view.safe).toBeGreaterThan(0.5);
    until(g, () => false, 0.5);
    expect(g.view.petals).toBe(2);
    expect(of(events, 'hurt')).toHaveLength(1);
  });

  test('with no petals and the group not cleared you go down, and the same group comes again', () => {
    for (const movement of [1, 2, 3, 4]) {
      const { g, events } = started(movement), first = of(events, 'wave')[0]!;
      expect(until(g, () => g.view.phase === 'down', 120), `movement ${movement}`).toBe(true);
      expect(g.view.petals).toBe(0);
      expect(of(events, 'hurt').map((e) => e.petals)).toEqual([2, 1, 0]);
      expect(until(g, () => g.view.phase === 'play', 10)).toBe(true);
      expect(g.view).toMatchObject({ movement, wave: 0, got: 0, petals: 3 });
      expect(of(events, 'wave')).toEqual([first, first]);
      expect(g.you).toBeDefined();
    }
  });

  test('the last petal spent without clearing is down', () => {
    const { g, events, them } = group();
    place(g, [[4, 0], [-6, 3], [6, -3], [-6, -3]]);
    g.view.petals = 1;
    leapTo(g, them[0]!.id);
    expect(g.view.petals).toBe(0);
    expect(until(g, () => g.view.phase === 'down', 2, () => { g.view.safe = 5; })).toBe(true);
    expect(of(events, 'phase')).toHaveLength(1);
  });

  // FAULT: collapse() calls down(), and the touch loop later in the same step() does not look at the phase
  test('one fall is one down (still bot, seed 13, from movement 2)', () => {
    const { g } = make(2, 13), bot = new Bot('still', 13);
    let falls = 0;
    g.on((e) => { if (e.type === 'phase') falls = e.phase === 'down' ? falls + 1 : 0; });
    expect(until(g, () => falls > 1, 120, () => bot.update(g, DT))).toBe(false);
  });

  // FAULT: retry() in the pause after a clear repeats the group and keeps the count of clears
  test('beginning again right after a clear does not count that group twice', () => {
    const { g, events, them } = group();
    place(g, [[0.8, 0], [-0.8, 0], [0, 0.8], [6, 0]]);
    leapTo(g, them[3]!.id);
    settleDown(g, 0.8);
    g.retry();
    place(g, []);
    expect(until(g, () => coming(g) === 0, 20, () => { g.view.safe = 5; })).toBe(true);
    const again = others(g);
    place(g, [[0.8, 0], [-0.8, 0], [0, 0.8], [6, 0], [6, 1], [6, 2]].slice(0, again.length) as [number, number][]);
    if (again.length === 4) { leapTo(g, again[3]!.id); settleDown(g, 0.8); }
    expect(of(events, 'star').filter((e) => e.clear)).toHaveLength(1);
  });
});

describe('many: whole runs', () => {
  let runs: Run[];
  beforeAll(() => { runs = [1, 2, 3].map((seed) => play('plain', seed, 0, 600)); }, 30000);

  test('a plain player gets from the lesson to the one', () => {
    runs.forEach((r, i) => {
      expect(r.g.view.phase, `seed ${i + 1}, movement ${r.g.view.movement}, ${r.seconds.toFixed(0)} s`).toBe('end');
      expect(r.g.view.one).toBe(1);
      expect([...r.seen]).toEqual([0, 1, 2, 3, 4, 5]);
      expect(r.g.view.wave).toBe(10);
      expect(r.g.view.leaps).toBe(of(r.events, 'leap').length);
    });
  });

  test('and nothing impossible happens on the way', () => {
    runs.forEach((r, i) => expect(r.faults, `seed ${i + 1}`).toEqual([]));
  });

  test('other players, from any movement, also leaping twice in a row, stay within the rules', () => {
    for (let m = 0; m <= LAST; m++) {
      expect(play('clumsy', 11 + m, m, 60).faults, `clumsy from ${m}`).toEqual([]);
      expect(play('panic', 21 + m, m, 40, true).faults, `panic from ${m}`).toEqual([]);
      expect(play('patient', 31 + m, m, 30).faults, `patient from ${m}`).toEqual([]);
    }
  });

  test('the last movement: leaps are free, a touch ends the game', () => {
    for (const style of ['plain', 'clumsy', 'panic', 'still'] as Style[]) {
      const r = play(style, 5, LAST, 60);
      expect(r.faults, style).toEqual([]);
      expect(r.g.view.petals, style).toBe(3);
      expect(of(r.events, 'hurt'), style).toEqual([]);
      expect(r.g.view, style).toMatchObject({ phase: 'end', one: 1 });
    }
    const { g } = started(LAST);
    until(g, () => false, 1);
    g.act();
    expect(g.view).toMatchObject({ leaps: 1, petals: 3 });
  });
});

describe('many: pause and again', () => {
  test('pause freezes everything', () => {
    const { g, events } = started(1), bot = new Bot('plain', 2);
    until(g, () => false, 4, () => bot.update(g, DT));
    g.pause(true);
    events.length = 0;
    const before = structuredClone(g.view);
    until(g, () => false, 5, () => g.act());
    expect(g.view).toEqual(before);
    expect(events).toEqual([]);
    g.pause(false);
    until(g, () => false, 0.2);
    expect(g.view.time).toBeGreaterThan(before.time);
  });

  test('again gives a clean title, from which you can play', () => {
    const { g } = play('plain', 3, 0, 60);
    g.pause(true);
    expect(g.view.stars.length).toBeGreaterThan(0);
    g.again();
    expect(g.view).toMatchObject({ phase: 'title', phaseT: 0, movement: 0, got: 0, petals: 3, left: 0, wave: 0, leaps: 0, perfect: 0, chain: 0, one: 0, hollows: [], stars: [] });
    expect(g.paused).toBe(false);
    expect(g.view.bodies).toHaveLength(8);
    expect(g.view.bodies.every((b) => b.falling < 0 && !b.held && !b.dart && b.tell === 0 && b.stun === 0)).toBe(true);
    expect(g.you).toBeDefined();
    g.act();
    expect(g.view.phase).toBe('play');
  });
});
