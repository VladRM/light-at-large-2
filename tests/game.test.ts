import { beforeAll, describe, expect, test } from 'vitest';
import { CHAMBERS, LESSONS, reverseSeeds, roseFlight } from '../src/core/chambers.ts';
import { chamberSim, Game, lessonSim, solve } from '../src/core/game.ts';
import { FEEL, HZ, isDeep, LEAP, LIMIT, reverseLife, SAMPLES, Sim, TICKS, TPB } from '../src/core/sim.ts';
import { inWords } from '../src/core/texts.ts';
import type { GameEvent, Seed } from '../src/core/types.ts';
import { BEATS, FIELD } from '../src/core/types.ts';
import { measure, type Numbers } from './metrics.ts';
import { playThrough } from './play.ts';

const SEEDS = Array.from({ length: 24 }, (_, i) => 101 + i * 37);
type Run = ReturnType<typeof playThrough>;
let ok: Run[], clumsy: Run[];
beforeAll(() => {
  ok = SEEDS.map((s) => playThrough('ok', s));
  clumsy = SEEDS.map((s) => playThrough('clumsy', s));
}, 60000);

const rounds = (runs: Run[], c: number) => runs.map((r) => r.rounds[c]).sort((a, b) => a - b);
const most = (xs: number[], lo: number, hi: number) => xs.filter((x) => x >= lo && x <= hi).length / xs.length;

describe('chambers', () => {
  test('are playable data', () => {
    for (const c of [...CHAMBERS, ...Object.values(LESSONS)]) for (const s of c.seeds) {
      expect(s.beat).toBeGreaterThanOrEqual(0);
      expect(s.beat + s.span).toBeLessThanOrEqual(BEATS);
      expect([0, 1, 2, 4, 5]).toContain(((s.note % 7) + 7) % 7);
      if (s.kind !== 'shade') for (const p of s.path) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(FIELD.x - 1);
        expect(p.y).toBeGreaterThan(-3.6);   // the story is written below
        expect(p.y).toBeLessThan(3.9);
      }
    }
  });

  test('II cannot be done alone, whatever the hand', () => {
    // even leaving one ring at full speed at the instant it closes, the other is out of reach
    for (const pair of [LESSONS[1].seeds]) for (const leaping of [0, 1, 30, 60]) {
    const [a, b] = pair, dir = Math.sign(b.path[0].x - a.path[0].x);
    for (const off of [0, 0.5, 1, FEEL.magnet - 0.01]) {
      const s = new Sim({ chamber: 1, seeds: [a, b], pos: { x: a.path[0].x + dir * off, y: a.path[0].y }, vel: { x: dir * FEEL.speed, y: 0 }, lesson: true, tick: a.beat * TPB - 1 });
      s.setTarget(b.path[0].x, b.path[0].y);
      while (s.tick < (b.beat + b.span) * TPB + 1) { if (leaping && s.tick % leaping === 0) s.press(); s.step(); }
      expect(s.done).toBeLessThan(2);
    }
    }
  });

  test('par of an ordinary player', () => {
    [[1, 2], [2, 5], [3, 6], [1, 3], [1, 3]].forEach(([lo, hi], c) => {
      expect(most(rounds(ok, c), lo, hi), `chamber ${c + 1}`).toBeGreaterThanOrEqual(0.95);
    });
    expect(most(rounds(ok, 0), 1, 1)).toBeGreaterThan(0.5);
  });

  test('a clumsy player always arrives', () => {
    for (const r of clumsy) {
      expect(r.g.view.phase).toBe('end');
      expect(Math.max(...r.rounds)).toBeLessThanOrEqual(6);
    }
  });

  test('a player who does nothing is never failed', () => {
    const g = new Game(1);
    g.click();
    for (let i = 0; i < 60 * 60; i++) g.update(1 / 60);
    expect(g.view.phase).toBe('play');
    expect(g.view.round).toBeGreaterThan(3);
  });
});

describe('echoes', () => {
  test('do again exactly what they did, on the same beat, and nothing is ever lost', () => {
    for (const r of [...ok.slice(0, 6), ...clumsy.slice(0, 6)]) {
      let chamber = -1, before = 0, own = new Map<number, number>(), again = new Map<number, number>(), checked = 0;
      for (const { e } of r.events) {
        if (e.type === 'chamber') { before = 0; chamber = e.chamber; own = new Map(); again = new Map(); }
        if (chamber < 0 || chamber > 2) continue;
        if (e.type === 'ring' || e.type === 'star' || e.type === 'cut') {
          const when = Math.round((e.type === 'ring' || e.type === 'star' ? e.beat : 0) * TPB);
          if (e.echo) {
            expect(when).toBe(own.get(e.seed.id));
            expect(again.has(e.seed.id)).toBe(false);
            again.set(e.seed.id, when);
          } else { expect(own.has(e.seed.id)).toBe(false); own.set(e.seed.id, when); }
        }
        if (e.type === 'round') {
          if (e.round > 1) { expect(again.size).toBe(before); checked++; }
          again = new Map();
          before = own.size;
        }
      }
      expect(checked).toBeGreaterThan(0);
    }
  });

  test('all the lives of a chamber are one line without a gap', () => {
    for (const r of [...ok, ...clumsy]) {
      const all = r.g.view.allLives;
      let joints = 0;
      for (let i = 1; i < all.length; i++) {
        const a = all[i - 1], b = all[i];
        // a lesson and its chamber are two breaths: the second begins in the pupil
        const lesson = (l: typeof a) => [...l.rung.keys()].some((k) => k >= 100);
        if (a.chamber !== b.chamber || lesson(a) !== lesson(b)) continue;
        joints++;
        expect(Math.hypot(b.path[0] - a.path[(SAMPLES - 1) * 2], b.path[1] - a.path[(SAMPLES - 1) * 2 + 1])).toBeLessThan(0.01);
      }
      expect(joints).toBeGreaterThan(0);
    }
  });

  test('the first life of a chamber is born in the pupil', () => {
    const seen = new Set<number>();
    for (const l of ok[0].g.view.allLives) {
      if (seen.has(l.chamber)) continue;
      seen.add(l.chamber);
      expect(Math.hypot(l.path[0], l.path[1])).toBeLessThan(l.chamber ? 0.4 : 1.6);
    }
    expect(seen.size).toBe(6);
  });

  test('you fly on across the turn of the round, seen frame by frame', () => {
    const g = new Game(3);
    let x = 0, y = 0, turned = 0, worst = 0;
    g.on((e) => { if (e.type === 'round') turned++; });
    g.click();
    for (let i = 0; i < 60 * 40; i++) {
      const t = i / 60;
      g.setTarget(6 * Math.sin(t * 1.3), 3 * Math.cos(t * 1.7));
      g.update(1 / 60 + (i % 3) * 0.0011);
      const p = g.view.lights[g.view.lights.length - 1].pos;
      if (i > 0) worst = Math.max(worst, Math.hypot(p.x - x, p.y - y));
      x = p.x; y = p.y;
    }
    expect(turned).toBeGreaterThanOrEqual(3);
    expect(worst).toBeLessThan(FEEL.speed / 40);
  });
});

describe('the hand', () => {
  test('goes there and stops: under 3% overshoot, settled within a quarter second', () => {
    for (const far of [2, 6, 12]) {
      const s = new Sim({ chamber: 0, seeds: [], record: false, pos: { x: -6, y: 0 } });
      s.setTarget(-6 + far, 0);
      let most = 0, arrived = -1, moving = 0, peak = 0;
      for (let i = 0; i < HZ * 3; i++) {
        s.step();
        const p = s.pos.x + 6;
        most = Math.max(most, p); peak = Math.max(peak, s.vel.x);
        if (arrived < 0 && p > far - 0.3) arrived = i;
        if (Math.abs(p - far) > 0.02) moving = i;
      }
      expect(most / far - 1).toBeLessThan(0.03);
      expect((moving - arrived) / HZ).toBeLessThan(0.25);
      expect(peak).toBeLessThanOrEqual(FEEL.speed);
      expect(Math.hypot(s.vel.x, s.vel.y)).toBeLessThan(1e-3);
    }
  });
  test('follows a circle closely', () => {
    const s = new Sim({ chamber: 0, seeds: [], record: false });
    let lag = 0;
    for (let i = 0; i < HZ * 5; i++) {
      const a = (i / HZ) * 2;
      s.setTarget(2.5 * Math.cos(a), 2.5 * Math.sin(a));
      s.step();
      if (i > HZ * 2) lag = Math.max(lag, Math.hypot(s.pos.x - s.target.x, s.pos.y - s.target.y) / 5);
    }
    expect(lag).toBeLessThan(0.1); // seconds behind the hand
  });
  test('a moving ring helps only a hand that goes with it', () => {
    const arc: Seed = { id: 0, kind: 'arc', beat: 4, span: 4, note: 0, path: [{ x: 2.9, y: -2.9 }, { x: 5, y: -0.8 }, { x: 4.3, y: 2 }, { x: 1.4, y: 3.3 }, { x: -1.7, y: 2.8 }] };
    const s = new Sim({ chamber: 0, seeds: [arc], pos: arc.path[0], tick: arc.beat * TPB - 60 });
    s.setTarget(arc.path[0].x, arc.path[0].y);
    for (let i = 0; i < 60 + TPB * 2; i++) s.step();
    expect(Math.hypot(s.pos.x - arc.path[0].x, s.pos.y - arc.path[0].y)).toBeLessThan(0.12);
  });
  test('its curvature has no corners, even when the wish jumps', () => {
    const s = new Sim({ chamber: 0, seeds: [], record: false });
    let v = { ...s.vel }, a = 0, first = true, worst = 0;
    for (let i = 0; i < HZ * 4; i++) {
      if (i % 60 === 0) s.setTarget(i % 120 ? -6 : 6, i % 180 ? 3 : -3);
      s.step();
      const now = (s.vel.x - v.x) * HZ;
      if (!first) worst = Math.max(worst, Math.abs(now - a));
      first = false; a = now; v = { ...s.vel };
    }
    expect(worst).toBeLessThan(450); // acceleration builds over a few ticks; without easing it would jump by about 850
  });
  test('a run is the same run every time', () => {
    const again = playThrough('ok', SEEDS[0]);
    expect(again.rounds).toEqual(ok[0].rounds);
    expect(again.g.view.allLives[2].path).toEqual(ok[0].g.view.allLives[2].path);
  });
});

describe('the leap', () => {
  const star = (id: number, x: number, y: number, span = 8): Seed => ({ id, kind: 'star', beat: 0, span, path: [{ x, y }], note: 0 });
  const make = (seeds: Seed[], more: object = {}) => {
    const s = new Sim({ chamber: 1, seeds, tick: 60, ...more }), events: GameEvent[] = [];
    s.onEvent = (e) => events.push(e);
    s.step(); for (let i = 0; i < 40; i++) s.step();
    return { s, events, run: (n: number) => { for (let i = 0; i < n; i++) s.step(); }, of: (t: string) => events.filter((e) => e.type === t) };
  };
  const press = (s: Sim) => { s.press(); s.release(); };

  test('goes to the star it shows, fast, and is ready again at once', () => {
    const { s, run, of } = make([star(1, 4.5, 0.8), star(2, 4.6, -3)]);
    s.setTarget(0.6, 0.05); run(12);
    expect(s.aim?.seed).toBe(1);
    press(s); run(1);
    const [leap] = of('leap');
    expect(leap).toMatchObject({ hit: true, offSelf: false });
    run(Math.round(0.14 * HZ));
    expect(of('star')).toHaveLength(1);
    expect(s.charge).toBe(1);
    expect(s.chain).toBe(1);
  });
  test('into nothing it is short, and must be waited for', () => {
    const { s, run, of } = make([]);
    s.setTarget(8, 0); press(s); run(1);
    expect(of('leap')[0]).toMatchObject({ hit: false });
    run(20); press(s); run(2);
    expect(of('leap')).toHaveLength(1);
    run(Math.round(LEAP.recharge * HZ)); press(s); run(2);
    expect(of('leap')).toHaveLength(2);
  });
  test('holding the button goes on by itself, on the half beat', () => {
    const { s, run, of } = make([star(1, 2.5, 0), star(2, 5, 0), star(3, 7.5, 0)]);
    s.setTarget(8, 0); s.press(); run(3);
    s.setTarget(s.pos.x + 0.6, 0);
    for (let i = 0; i < 200; i++) { s.setTarget(s.pos.x + 0.6, 0); s.step(); }
    expect(of('leap').length).toBeGreaterThanOrEqual(3);
    expect(of('star').length).toBe(3);
  });
  test('one leap lights a whole run; the clock never stops for it', () => {
    const { s, run, of } = make([star(1, 2, 0), star(2, 3, 0), star(3, 4, 0)]);
    s.setTarget(4, 0); run(1);
    const t = s.tick; press(s); run(24);
    expect(s.tick - t).toBe(24);
    expect(of('star').map((e) => (e.type === 'star' ? e.chain : 0))).toEqual([1, 2, 3]);
  });
  test('a ring leapt into on the beat is perfect: three links', () => {
    const { s, run, of } = make([{ id: 1, kind: 'spark', beat: 4, span: 1, path: [{ x: 4, y: 0 }], note: 0 }]);
    s.setTarget(0.6, 0); while (s.tick < 4 * TPB - 24) run(1);
    press(s); run(1); s.setTarget(4, 0); run(40);
    expect(of('ring')).toHaveLength(1);
    expect(s.chain).toBe(3);
  });
  test('the first three leaps cannot fail, wherever the hand points', () => {
    for (let a = 0; a < 12; a++) {
      const s = chamberSim(0), hits: boolean[] = [];
      s.hold = true;
      s.onEvent = (e) => { if (e.type === 'leap') hits.push(e.hit); };
      for (let i = 0; i < 3; i++) {
        for (let k = 0; k < 30; k++) { s.setTarget(s.pos.x + 0.6 * Math.cos(a * 0.52), s.pos.y + 0.6 * Math.sin(a * 0.52)); s.advance(1 / HZ); }
        press(s); for (let k = 0; k < 24; k++) s.advance(1 / HZ);
      }
      expect(hits).toEqual([true, true, true]);
      for (let k = 0; k < 30; k++) s.advance(1 / HZ);
      expect(s.tally.leapt).toBeGreaterThanOrEqual(3);
    }
  });
  test('some stars only answer to a leap off yourself', () => {
    const deep: Seed = { id: 1, kind: 'star', beat: 0, span: 0, path: [{ x: 7.5, y: 0 }], note: 0 };
    expect(CHAMBERS[1].seeds.filter(isDeep).length).toBeGreaterThan(3);
    // alone: leap at it from everywhere, fly through it
    const alone = make([deep]);
    for (let i = 0; i < 400; i++) { alone.s.setTarget(7.5, 0); if (i % 20 === 0) press(alone.s); alone.run(1); }
    expect(alone.of('star')).toHaveLength(0);
    // with an echo in between: to yourself, then to the star
    const path = new Float32Array(SAMPLES * 2);
    for (let i = 0; i < SAMPLES; i++) path[i * 2] = 3;
    const two = make([deep], { lives: [{ path, hue: 0, rung: new Map(), rides: new Map(), chamber: 1 }] });
    two.s.setTarget(0.6, 0); two.run(12);
    expect(two.s.aim?.light).toBe(0);
    press(two.s); two.run(4); two.s.setTarget(8, 0); two.run(20);
    expect(two.s.aim?.seed).toBe(1);
    press(two.s); two.run(24);
    expect(two.of('leap')[1]).toMatchObject({ hit: true, offSelf: true });
    expect(two.of('star')).toHaveLength(1);
  });
});

describe('the thread', () => {
  const shade = (id: number, x: number, y: number): Seed => ({ id, kind: 'shade', beat: 1, span: 8, path: [{ x, y }, { x, y }], note: id });
  test('there are no shades while there is no thread', () => {
    const s = chamberSim(2);
    s.layer = 2;
    let shown = 0;
    for (let i = 0; i < TICKS - 1; i++) { s.advance(1 / HZ); shown = Math.max(shown, s.seeds.filter((q) => q.seed.kind === 'shade' && q.approach >= 0).length); }
    expect(shown).toBe(0);
  });
  test('touching a shade dazes and breaks the chain, no more; a sweep cuts a flock one after another', () => {
    const path = new Float32Array(SAMPLES * 2);
    for (let i = 0; i < SAMPLES; i++) { path[i * 2] = -6; }
    const seeds = [shade(1, 0, 2), shade(2, 0.7, 2), shade(3, 1.4, 2), shade(4, 2.1, 2)];
    const s = new Sim({ chamber: 2, seeds, threads: true, pos: { x: 6, y: -3 }, lives: [{ path, hue: 0, rung: new Map(), rides: new Map(), chamber: 2 }] });
    const cuts: number[] = [];
    s.onEvent = (e) => { if (e.type === 'cut') cuts.push(s.tick); };
    s.setTarget(6, -3); while (s.beat < 2) s.step();
    expect(cuts).toHaveLength(0);
    s.setTarget(6, 4.6); for (let i = 0; i < HZ * 1.5; i++) s.step();
    expect(cuts).toHaveLength(4);
    for (let i = 1; i < 4; i++) expect(cuts[i] - cuts[i - 1]).toBeGreaterThanOrEqual(6);
    const h = new Sim({ chamber: 2, seeds: [shade(1, 2, 0)], threads: true, rose: { path, hue: -1, rung: new Map(), rides: new Map(), chamber: 2 }, pos: { x: 2, y: 1.5 } });
    let hurt = 0; h.onEvent = (e) => { if (e.type === 'hurt') hurt++; };
    h.chain = 5;
    h.setTarget(2, 0); while (h.beat < 3 && !hurt) h.step();
    expect(hurt).toBe(1); expect(h.chain).toBe(0);
  });
});

describe('the flow, in numbers', () => {
  const RUNS = SEEDS.slice(0, 14);
  const median = (rs: Numbers[], k: keyof Numbers) => rs.map((r) => r[k]).sort((a, b) => a - b)[rs.length >> 1];
  const col = (runs: Numbers[][], c: number) => runs.map((r) => r[c]);
  test('something to do every moment, something to choose, and the leap is worth it', () => {
    const good = RUNS.map((s) => measure('ok', s)), hand = RUNS.map((s) => measure('ok', s, 1, 5, true));
    for (let c = 0; c < 5; c++) {
      if (process.env.NUMBERS) { const g = col(good, c); console.log('N', c + 1, (Object.keys(g[0]) as (keyof Numbers)[]).map((k) => `${k} ${median(g, k).toFixed(1)}`).join(', '), 'pace', (g.reduce((a, r) => a + r.hits, 0) / g.reduce((a, r) => a + r.seconds, 0)).toFixed(2), 'drift', c ? (col(hand, c - 1).reduce((a, r) => a + r.hits, 0) / col(hand, c - 1).reduce((a, r) => a + r.seconds, 0)).toFixed(2) : '-'); }
      const g = col(good, c), pace = (rs: Numbers[]) => rs.reduce((a, r) => a + r.hits, 0) / rs.reduce((a, r) => a + r.seconds, 0);
      expect(pace(g), `hits a second, ${c + 1}`).toBeGreaterThan(1.3);
      expect(median(g, 'flow'), `hits in flow, ${c + 1}`).toBeGreaterThan(1.5);
      expect(median(g, 'choice'), `choice, ${c + 1}`).toBeGreaterThan(0.5);
      expect(median(g, 'gap'), `gap, ${c + 1}`).toBeLessThan(1.5);
      expect(median(g, 'chain'), `chain, ${c + 1}`).toBeGreaterThanOrEqual(7);
      if (c) expect(pace(g), `against drifting, ${c + 1}`).toBeGreaterThan(pace(col(hand, c - 1)) * 1.1);
    }
  });
});

describe('calm', () => {
  test('never more than three rings to go for; and each is seen in good time', () => {
    const early = new Map<string, number>();
    for (const [skill, seed] of [['ok', 5], ['ok', 77], ['clumsy', 8], ['clumsy', 31], ['clumsy', 90]] as const) {
      const shown = new Map<string, number>();
      playThrough(skill, seed, 0, 1500, 6, (g) => {
        const v = g.view;
        if (v.phase !== 'play' || v.rewind) return;
        const live = v.seeds.filter((s) => s.approach >= 0 && s.rungBy === null && s.missedAge < 0);
        const mine = live.filter((s) => s.owner === null && s.seed.kind === 'spark');
        expect(mine.length).toBeLessThanOrEqual(LIMIT.rings);
        for (const s of mine) {
          const k = `${v.chamber}:${v.round}:${s.seed.id}`;
          if (!shown.has(k)) { shown.set(k, v.beat); early.set(`${v.chamber}:${s.seed.id}`, Math.min(early.get(`${v.chamber}:${s.seed.id}`) ?? 99, s.seed.beat - v.beat)); }
        }
      });
    }
    for (const [k, b] of early) expect(b, k).toBeGreaterThanOrEqual(Math.min(1.4, CHAMBERS[+k[0]].seeds.concat(LESSONS[+k[0]]?.seeds ?? []).find((s) => s.id === +k.split(':')[1])!.beat));
  });
  test('echoes rest, rise before they act, and rest again', () => {
    const s = new Sim({ chamber: 1, seeds: [{ id: 0, kind: 'spark', beat: 6, span: 1, path: [{ x: 6, y: 2.2 }], note: 0 }, { id: 1, kind: 'spark', beat: 6, span: 1, path: [{ x: -6, y: -2.2 }], note: 0 }] });
    s.setTarget(6, 2.2);
    for (let i = 0; i < TICKS; i++) s.advance(1 / HZ);
    expect(s.lives).toHaveLength(1);
    const at = [...s.lives[0].rung.values()][0], f = (b: number) => { while (s.beat < b) s.advance(1 / HZ); return s.lights[0].focus; };
    expect(f(at - 1.4)).toBe(0);
    expect(f(at - 0.4)).toBeGreaterThan(0.5);
    expect(f(at)).toBeGreaterThan(0.95);
    expect(f(at + 1.2)).toBeLessThan(0.05);
    expect(s.lights.at(-1)!.focus).toBe(1);
  });
});

describe('the lessons', () => {
  const fly = (c: number, where: (g: Game) => [number, number], seconds: number) => {
    const g = new Game(c), events: GameEvent[] = [];
    g.on((e) => events.push(e));
    g.click();
    const rewinds: { beat: number; x: number; p: number }[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      g.setTarget(...where(g));
      g.update(1 / 60);
      if (g.view.rewind > 0) rewinds.push({ beat: g.view.beat, x: g.view.lights.at(-1)!.pos.x, p: g.view.rewind });
    }
    return { g, events, rewinds, said: events.flatMap((e) => (e.type === 'text' ? [e.text] : [])) };
  };
  test('II begins with one pair and nothing else', () => {
    const s = lessonSim(1);
    expect(s.seeds).toHaveLength(2);
    expect(s.seeds[0].seed.beat).toBe(s.seeds[1].seed.beat);
    expect(s.seeds[0].pos.x).toBe(-s.seeds[1].pos.x);
  });
  test('time runs back to beat 0 along the way you came, and you are already there', () => {
    const { g, events, rewinds, said } = fly(1, () => [6.8, 0], 11.6);
    expect(rewinds.length / 60).toBeCloseTo(1.6, 1);
    for (let i = 1; i < rewinds.length; i++) { expect(rewinds[i].beat).toBeLessThanOrEqual(rewinds[i - 1].beat); expect(rewinds[i].x).toBeLessThanOrEqual(rewinds[i - 1].x + 0.05); }
    expect(rewinds.at(-1)!.beat).toBeLessThan(0.05);
    expect(events.filter((e) => e.type === 'rewind')).toHaveLength(1);
    expect(g.view.lives).toHaveLength(1);
    expect(g.view.tag?.text).toBe('you, before');
    expect(g.view.tag?.light).toBe(0);
    expect(g.view.lights[0].focus).toBeGreaterThan(0.7);
    expect(said).toEqual(['Two rings. One of you.', 'Time runs back. What you did stays done.', 'That is you, going there again. Take the other one.']);
  });
  test('taking the other one completes it, and the chamber proper follows', () => {
    const { g, events, said } = fly(1, (q) => [q.view.lives.length ? -6.8 : 6.8, 0], 24);
    expect(events.filter((e) => e.type === 'complete')).toHaveLength(1);
    expect(said).toContain('Neither of you was waiting for the other.');
    expect(g.view.seeds.length).toBe(CHAMBERS[1].seeds.length);
    expect(g.view.tag).toBe(null);
  });
  test('going to the same ring again is pointed out, gently', () => {
    const { events, said, g } = fly(1, () => [6.8, 0], 24);
    expect(said).toContain('That one is already yours. The other one needs you.');
    expect(events.filter((e) => e.type === 'mote').length).toBeGreaterThan(8);
    expect(g.view.lives).toHaveLength(1);
  });
  test('doing nothing costs nothing', () => {
    const { g, said } = fly(1, () => [0, 0], 30);
    expect(said).toContain('Time runs back. Choose one, and be there.');
    expect(g.view.lives).toHaveLength(0);
    expect(g.view.phase).toBe('play');
  });
  test('III begins with one ring, then one shade that only the line can reach', () => {
    const { events, said, g } = fly(2, (q) => (q.view.lives.length ? [5, 2.2] : [-5.4, 2.5]), 25);
    expect(events.filter((e) => e.type === 'rewind')).toHaveLength(1);
    const rang = events.flatMap((e) => ((e.type === 'ring' || e.type === 'cut') && !e.echo ? [e.seed.kind] : []));
    expect(rang.slice(0, 2)).toEqual(['spark', 'shade']);
    expect(said.slice(0, 2)).toEqual(['Something runs between you and who you were.', 'Dark things put out the stars. Cut them with the line.']);
    expect(g.view.seeds.length).toBe(CHAMBERS[2].seeds.length);
  });
});

describe('the other side', () => {
  test('V is IV with time running back', () => {
    const four = CHAMBERS[3].seeds, five = CHAMBERS[4].seeds;
    expect(five.length).toBe(four.length);
    four.forEach((s, i) => {
      expect(five[i].id).toBe(s.id);
      expect(five[i].beat).toBe(BEATS - s.beat - s.span);
      expect(five[i].path).toEqual([...s.path].reverse());
    });
    expect(reverseSeeds(five)).toEqual(four);
    const lives = solve(3), sim = chamberSim(4, lives);
    lives.forEach((l, i) => {
      const r = sim.lives[i];
      for (const k of [0, 100, 300, 600]) { expect(r.path[k * 2]).toBe(l.path[(600 - k) * 2]); expect(r.path[k * 2 + 1]).toBe(l.path[(600 - k) * 2 + 1]); }
      const back = reverseLife(reverseLife(l, four), five).rung;
      expect(back.size).toBe(l.rung.size);
      for (const [id, b] of l.rung) expect(back.get(id)).toBeCloseTo(b, 9);
    });
    // what is left to you: the rose rings and the knots
    expect(sim.total).toBe(four.filter((s) => s.rose || s.kind === 'shade').length + four.filter((s) => !s.rose && s.kind !== 'shade' && !lives.some((l) => l.rung.has(s.id))).length);
  });
  test('the other enters from the edge and leaves through the pupil', () => {
    expect(Math.abs(roseFlight(0).x)).toBeGreaterThan(8);
    expect(Math.hypot(roseFlight(16).x, roseFlight(16).y)).toBeLessThan(0.01);
  });
  test('played forward, every rose ring is rung by the flights you just flew', () => {
    for (const { g, events: ev } of ok) {
    const from = ev.findIndex(({ e }) => e.type === 'complete' && e.chamber === 4);
    const upto = ev.findIndex(({ e }, i) => i > from && e.type === 'phase' && e.phase === 'between');
    const rose = ev.slice(from, upto).flatMap(({ e }) => ((e.type === 'ring' || e.type === 'star') && e.echo && e.seed.rose && e.hue === -1 ? [e.seed.id] : []));
    const flown = new Set(g.view.allLives.filter((l) => l.chamber === 4).flatMap((l) => [...l.rung.keys()]).filter((id) => CHAMBERS[3].seeds.find((q) => q.id === id)?.rose));
    expect(new Set(rose)).toEqual(flown);
    expect(flown.size).toBeGreaterThan(8);
    expect(g.view.allLives.filter((l) => l.chamber === 4).every((l) => l.hue === -1)).toBe(true);
    }
  });
});

describe('the story', () => {
  test('lines never overlap and can be read', () => {
    for (const r of [...ok, ...clumsy]) {
      let free = -1;
      for (const { t, e } of r.events) if (e.type === 'text') {
        expect(t).toBeGreaterThanOrEqual(free);
        expect(e.hold).toBeGreaterThanOrEqual(2.7);
        free = t + e.hold;
      }
    }
  });
  test('every line of the story is told, and the count is true', () => {
    for (const r of ok) {
      const said = r.events.flatMap(({ e }) => (e.type === 'text' ? [e.text] : []));
      expect(said).toContain(`It took ${inWords(r.g.view.allLives.length)} of you.`);
      const once = said.filter((l) => !l.startsWith('Time runs back.') && !l.startsWith('Be there')); // a lesson may be tried again
      expect(once.filter((l, i) => once.indexOf(l) !== i)).toEqual([]);
      expect(said.length).toBeGreaterThanOrEqual(18);
      expect(said.at(-1)).toBe('There is one of us.');
    }
  });
  test('any chamber can be entered on its own', () => {
    for (let c = 1; c < 6; c++) {
      const r = playThrough('ok', 9, c);
      expect(r.g.view.phase).toBe('end');
    }
  });
  test('pause stops time, the end returns to the title', () => {
    const { g } = playThrough('ok', 3, 5);
    for (let i = 0; i < 300; i++) g.update(1 / 60);
    expect(g.view.phase).toBe('end');
    expect([g.view.unfold, g.view.galaxy, g.view.far]).toEqual([1, 1, 1]);
    g.click();
    expect(g.view.phase).toBe('title');
    g.click();
    for (let i = 0; i < 300; i++) g.update(1 / 60);
    g.pause(true);
    const t = g.view.time;
    g.update(1);
    expect(g.view.time).toBe(t);
  });
});
