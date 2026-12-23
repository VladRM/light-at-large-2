import { BEATS, BPM, SAMPLE_HZ } from './types.ts';
import type { GameEvent, Phase, Vec, View } from './types.ts';
import { Bot, type Skill } from './bot.ts';
import { CHAMBERS, KNOT, LESSONS, PAIR_AT, roseFlight, ROSETTE_AT } from './chambers.ts';
import { clamp, smooth } from './path.ts';
import { reverseLife, SAMPLES, Sim, TICKS, TPB, type CoreLife, type SimOptions } from './sim.ts';
import { inWords, TEXT } from './texts.ts';

const BPS = BPM / 60;
const MAX_LIGHTS = 24;
/** Finale, in seconds. */
const FIN = { fly: 12.2, tilt: 17.2, unfold: [18, 26.5], galaxy: [27.5, 34.5], far: [35.5, 44.5], end: 49.5 } as const;
/** Seconds in which time runs back, and in which it then stands still. */
const BACK = 1.6, STILL = 1.6;

/** The other, as authored: rings the rose rings on the beat. */
export function roseLife(): CoreLife {
  const path = new Float32Array(SAMPLES * 2);
  for (let i = 0; i < SAMPLES; i++) {
    const p = roseFlight((i / SAMPLE_HZ) * BPS);
    path[i * 2] = p.x; path[i * 2 + 1] = p.y;
  }
  const rung = new Map<number, number>(), rides = new Map<number, number[]>();
  const chains = new Map<number, number>();
  for (const s of CHAMBERS[3].seeds) if (s.rose) {
    rung.set(s.id, s.beat);
    if (s.kind === 'star') chains.set(s.id, chains.size + 1);
  }
  return { path, hue: -1, rung, rides, chains, chamber: 3 };
}

const knots = new Set(CHAMBERS[3].seeds.filter((s) => s.kind === 'shade').map((s) => s.id));
/** In V the shades drift between them and you: they are yours to cut again. */
const withoutKnots = (l: CoreLife): CoreLife => ({ ...l, rung: new Map([...l.rung].filter(([id]) => !knots.has(id))) });

export function lessonSim(c: number): Sim {
  const l = LESSONS[c];
  return new Sim({ chamber: c, seeds: l.seeds, threads: l.threads, lesson: true });
}

export function chamberSim(c: number, lifesOfFour: CoreLife[] = []): Sim {
  const ch = CHAMBERS[c];
  const opt: SimOptions = { chamber: c, seeds: ch.seeds, threads: ch.threads, layers: ch.layers, layerOf: (id) => ch.layerOf.get(id) ?? 0 };
  if (c === 0) { opt.openAt = ROSETTE_AT; opt.first = true; }
  if (c === 3) opt.rose = roseLife();
  if (c === 4) {
    opt.lives = lifesOfFour.map((l) => reverseLife(withoutKnots(l), CHAMBERS[3].seeds));
    opt.hub = lifesOfFour.length;
    opt.hue = () => -1;
  }
  return new Sim(opt);
}

/** Lives for a chamber nobody has flown yet. */
export function solve(c: number, lifesOfFour: CoreLife[] = [], skill: Skill = 'ok', seed = 5): CoreLife[] {
  const sim = chamberSim(c, lifesOfFour), bot = new Bot(skill, seed);
  const from = sim.lives.length;
  for (let i = 0; i < TICKS * 12 && sim.writing; i++) {
    const t = bot.update(sim, 1 / 120);
    sim.setTarget(t.x, t.y);
    if (bot.tap) { sim.press(); sim.release(); }
    sim.advance(1 / 120);
  }
  return sim.lives.slice(from);
}

export interface Tally { chamber: number; lit: number; all: number; chain: number; lives: number }
interface Line { text: string; hold: number; at: number }

export class Game {
  readonly view: View;
  sim: Sim;
  paused = false;
  /** what to be proud of, while a chamber is being shown; the ui draws it */
  tally: Tally | null = null;
  /** rounds and seconds spent per chamber, for tests and tuning */
  readonly log: { chamber: number; rounds: number; lives: number; seconds: number }[] = [];

  private listeners: ((e: GameEvent) => void)[] = [];
  private flown: CoreLife[][] = [[], [], [], [], [], []];
  private want: Vec = { x: 0, y: 0 };
  private wantAt: Vec | null = null;
  private lines: Line[] = [];
  private quietUntil = 0;
  private phaseTime = 0;
  private chamberTime = 0;
  private clicked = -9;
  private from = 0; private until = 0;   // absolute beats of a performance or breath
  private timed = 0;                     // length of a breath in seconds, when no beat is running
  private next = 0;
  private flipAt = -1;
  private forward = false;
  private wrapped = false;
  /** a chamber's first step: one new thing, alone */
  private lesson = false;
  private nextLesson = false;
  private learnt: CoreLife[][] = [[], [], [], [], [], []];
  private stillUntil = -1;       // time stands still after running back
  private lessonDone = -1;       // when both were there
  private repeats = 0;
  private hint = { at: 0, from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, step: 99, wait: 0 };
  private tag = { light: 0, text: '', alpha: 0 };
  private tagged = false;

  constructor(readonly startChamber = 0) {
    this.sim = this.rest();
    this.view = {
      phase: 'title', chamber: 0, time: 0, beat: 0, reversed: false, round: 0,
      lights: this.sim.lights, threads: this.sim.threads, seeds: this.sim.seeds, lives: this.sim.lives, allLives: [],
      target: { x: 0, y: 0 }, phaseT: 0, tilt: 0, unfold: 0, galaxy: 0, far: 0, rewind: 0, tag: null, done: 0, total: 0,
      aim: null, charge: 1, chain: 0, flow: 0, layer: 0,
    };
  }

  on(f: (e: GameEvent) => void) { this.listeners.push(f); }
  private emit = (e: GameEvent) => { for (const f of this.listeners) f(e); };

  /** An empty field in which the light may already be moved. */
  private rest(): Sim {
    const s = new Sim({ chamber: 0, seeds: [], record: false, pos: this.sim?.pos, vel: this.sim?.vel });
    s.hold = true;
    return s;
  }

  setTarget(x: number, y: number) { this.want.x = x; this.want.y = y; }
  get pos(): Vec { return this.sim.pos; }
  get vel(): Vec { return this.sim.vel; }

  // ---- phases

  private phase(p: Phase) {
    this.view.phase = p; this.phaseTime = 0; this.view.phaseT = 0;
    this.emit({ type: 'phase', phase: p });
  }

  /** The button goes down: a leap. The title, a performance and the end listen to it in their own way. */
  click() {
    if (this.paused) return;
    const p = this.view.phase, busy = this.view.time - this.clicked < 0.7; // still leaping, not asking to go on
    this.clicked = this.view.time;
    if (p === 'play' || (p === 'finale' && this.view.tilt === 0)) this.sim.press();
    else if (p === 'title') this.goto(this.startChamber, 3);
    else if (p === 'perform' && this.phaseTime > 2 && !busy) this.breathe();
    else if (p === 'end' && this.phaseTime > 4.6) this.title();
  }

  /** The button comes up again. */
  release() { this.sim.release(); }

  title() {
    this.tally = null;
    this.sim = this.rest();
    this.flown = [[], [], [], [], [], []]; this.learnt = [[], [], [], [], [], []];
    this.lesson = this.tagged = false;
    this.lines = []; this.quietUntil = 0;
    Object.assign(this.view, { chamber: 0, tilt: 0, unfold: 0, galaxy: 0, far: 0, rewind: 0, tag: null, reversed: false });
    this.gather(); this.bind();
    this.phase('title');
  }

  /** Go to a chamber through a short breath. */
  goto(c: number, seconds = 1.8, lesson = c in LESSONS) {
    if (this.paused) this.pause(false);
    this.next = clamp(c, 0, 5); this.tally = null;
    this.lines = []; this.quietUntil = Math.min(this.quietUntil, this.view.time);
    for (let i = this.next; i < 6; i++) { this.flown[i] = []; if (i > this.next || lesson || !(i in LESSONS)) this.learnt[i] = []; }
    this.nextLesson = lesson; this.tagged = false; this.lesson = false;
    this.gather();
    this.sim = this.rest();
    Object.assign(this.view, { chamber: this.next, unfold: 0, galaxy: 0, far: 0, rewind: 0, tag: null, reversed: false });
    this.bind();
    this.timed = seconds;
    this.phase('between');
    if (this.next === 0) this.say(TEXT.one.light, 2.7, 0.1);
  }
  restart() { if (this.view.phase !== 'title' && this.view.phase !== 'end') this.view.phase === 'between' ? this.goto(this.next, 1.8, this.nextLesson)
    : this.goto(this.view.chamber, 1.8, this.lesson); }

  pause(on = !this.paused) {
    if (on && (this.view.phase === 'title' || this.view.phase === 'end')) return;
    if (on === this.paused) return;
    this.paused = on;
    this.emit({ type: 'pause', on });
  }

  private begin(c: number) {
    this.tally = null;
    this.lines = this.lines.filter((l) => l.at < this.view.time + 1);
    this.forward = false; this.flipAt = -1; this.wrapped = false;
    this.chamberTime = 0; this.wantAt = { ...this.want };
    Object.assign(this.view, { chamber: c, tilt: 0, unfold: 0, galaxy: 0, far: 0, rewind: 0, tag: null, reversed: c === 4 });
    this.lesson = this.nextLesson; this.nextLesson = false; this.lessonDone = -1; this.stillUntil = -1; this.repeats = 0; this.tagged = false;
    this.hint.step = 99;
    if (c === 5) { this.beginFinale(); return; }
    if (c === 4 && !this.flown[3].length) { this.flown[3] = solve(3); this.gather(); }
    const pos = this.sim.pos, vel = this.sim.vel;
    this.sim = this.lesson ? lessonSim(c) : chamberSim(c, this.flown[3]);
    // born in the pupil: the breath has brought the light there
    if (Math.hypot(pos.x, pos.y) < 1) { Object.assign(this.sim.pos, pos); Object.assign(this.sim.vel, vel); }
    if (c === 0) { this.sim.hold = true; this.quietUntil = this.view.time; this.say(TEXT.one.leap, 6, 0, true); }
    this.sim.onEvent = this.heard;
    this.bind();
    this.phase('play');
    this.emit({ type: 'chamber', chamber: c });
    if (c === 1 && this.lesson) this.say(TEXT.two.rings, 3.6, 0.6);
    if (c === 3) { this.say(TEXT.four.else, 2.8, 0.4); this.say(TEXT.four.rule, 3.6, 4); this.say(TEXT.four.know, 3.4, 8.4); }
    if (c === 4) { this.say(TEXT.five.same, 3, 0.2); this.say(TEXT.five.rule, 3.6, 4); this.say(TEXT.five.you, 3.2, 8.4); }
  }

  private beginFinale() {
    for (let i = 0; i < 5; i++) if (!this.flown[i].length) this.flown[i] = solve(i, this.flown[3], 'ok', 5 + i);
    this.gather();
    const all = this.view.allLives as CoreLife[];
    const n = Math.min(MAX_LIGHTS - 1, all.length);
    const cast = Array.from({ length: n }, (_, i) => all[Math.floor((i * all.length) / n)]);
    // everyone sings, thinned so that it stays a murmur: one voice each half beat, two on the beat
    const chorus: SimOptions['chorus'] = [];
    const room = new Map<number, number>();
    cast.forEach((l, light) => {
      for (const [id, b] of l.rung) {
        const s = CHAMBERS[l.chamber].seeds.find((q) => q.id === id);
        const slot = Math.round(b * 2) % (BEATS * 2), used = room.get(slot) ?? 0;
        if (!s || slot === 0 || used >= (slot % 2 ? 1 : 2) || (light + slot) % 3 === 1) continue;
        room.set(slot, used + 1);
        chorus.push({ tick: Math.round((slot * TPB) / 2), seed: s, light });
      }
    });
    this.sim = new Sim({ chamber: 5, seeds: [], threads: true, lives: cast, chorus, pos: this.sim.pos, vel: this.sim.vel });
    this.sim.onEvent = this.heard;
    this.bind();
    this.phase('finale');
    this.emit({ type: 'chamber', chamber: 5 });
    this.say(TEXT.six.everyone, 4.5, 1);
    this.say(TEXT.six.line, 5.5, FIN.unfold[0] + 1);
    this.say(() => TEXT.six.took(inWords(this.view.allLives.length)), 5, FIN.galaxy[0] + 0.8);
    this.say(TEXT.six.one, 9, FIN.far[1] - 1.2);
  }

  private bind() {
    const v = this.view, s = this.sim;
    v.lights = s.lights; v.threads = s.threads; v.seeds = s.seeds;
    v.lives = v.chamber === 5 ? v.allLives : s.lives;
  }

  /** all the lives of the game, one after another, in place */
  private gather() {
    const a = this.view.allLives;
    a.length = 0;
    this.flown.forEach((f, i) => a.push(...this.learnt[i], ...f));
  }

  private heard = (e: GameEvent) => {
    const c = this.view.chamber, p = this.view.phase;
    if (p === 'between' || p === 'end' || (p === 'finale' && this.view.galaxy > 0.5)) return; // the last picture is still
    if (this.lesson) { this.heardLesson(e); return; }
    if (e.type === 'round') {
      this.wrapped = true;
      if (!this.forward) this.keep();
      this.emit(e);
      if (p === 'play') {
        if (c === 1 && e.round === 1) this.say(TEXT.two.there, 3.6, 0.5);
        if (c === 4 && e.round === 1) this.say(TEXT.five.count, 3.4, 0.5);
      }
      return;
    }
    this.emit(e);
    if (e.type === 'layer' && c === 1 && e.layer === 1) this.say(TEXT.two.off, 4.6, 0.4, true);
    if (e.type === 'layer' && c === 0) this.say(TEXT.one.ring, 3, 0.2);
    if (e.type === 'complete') this.perform();
  };

  private keep() {
    const c = this.view.chamber;
    if (c === 5) { if (!this.flown[5].length) { this.flown[5] = this.sim.lives.slice(-1); this.gather(); } return; }
    if (this.lesson) this.learnt[c] = this.sim.lives.slice();
    else this.flown[c] = this.sim.lives.slice(c === 4 ? this.flown[3].length : 0);
    this.gather();
  }

  private abs() { return this.sim.round * BEATS + this.sim.beat; }

  private perform() {
    const c = this.view.chamber, b = this.abs(), wrap = (this.sim.round + 1) * BEATS;
    this.log.push({ chamber: c, rounds: this.sim.round + (this.sim.writing ? 1 : 0), lives: this.sim.lives.length + (this.sim.writing ? 1 : 0) - (c === 4 ? this.flown[3].length : 0), seconds: this.chamberTime });
    this.wrapped = false;
    this.from = b;
    const bar = (x: number) => Math.ceil(x / 4 - 1e-6) * 4;
    this.until = c === 0 ? bar(wrap + 6) : c === 3 ? wrap : bar(Math.max(b + 12, wrap + 6));
    if (c === 4) { this.flipAt = Math.ceil(b / 2 + 0.2) * 2; this.until = this.flipAt + BEATS; }
    const [lit, all] = this.sim.stars();
    this.tally = { chamber: c, lit, all, chain: this.sim.best, lives: this.log[this.log.length - 1].lives };
    this.phase('perform');
    this.lines = [];
    if (c === 0) this.say(TEXT.one.done, 4.2, 0.3 + (this.sim.writing ? (wrap - b) / BPS : 0));
    const done = [null, null, TEXT.three.done, TEXT.four.done, TEXT.five.done][c];
    if (done) this.say(done, 4.6, c === 4 ? 2.6 : 0.7, true);
  }

  /** Chamber V, done: time turns round, and the rose light is seen to be your own flight. */
  private flip() {
    const old = this.sim, wrapped = this.wrapped;
    if (!wrapped) {
      const e = roseFlight(0);
      old.finishLife(e.x, e.y);
      this.keep();
    }
    const tick = wrapped ? old.tick : TICKS - old.tick;
    const mine = old.lives.slice(this.flown[3].length).map((l) => reverseLife(l, CHAMBERS[4].seeds));
    this.sim = new Sim({
      chamber: 4, seeds: CHAMBERS[3].seeds, threads: true, hub: this.flown[3].length, record: false,
      lives: [...this.flown[3].map(withoutKnots), ...mine], pos: old.pos, vel: old.vel, tick,
    });
    this.sim.onEvent = this.heard;
    this.forward = true; this.flipAt = -1;
    this.view.reversed = false;
    this.bind();
    this.from = this.abs();
    // everything is heard once: to the end of the round, or once around if time turned midway
    this.until = this.from <= 2.01 ? BEATS : Math.ceil((this.from + BEATS) / 4 - 0.02) * 4;
  }

  private breathe() {
    const c = this.view.chamber;
    if (this.sim.writing) { this.sim.finishLife(0, 0); if (!this.forward) this.keep(); }
    this.next = this.lesson ? c : c + 1;
    this.nextLesson = !this.lesson && this.next in LESSONS;
    this.timed = 0;
    const b = this.abs();
    this.from = b;
    this.until = Math.ceil((b + (c === 3 ? 7 : 3)) / 4 - 1e-6) * 4;
    this.phase('between');
  }

  // ---- the lessons of II and III

  private heardLesson(e: GameEvent) {
    const two = this.view.chamber === 1;
    if (e.type === 'round') {
      this.keep();
      this.emit(e);
      if (this.lessonDone >= 0) return;
      // time stands still a moment: here you are, and there you are too
      this.sim.hold = true; this.stillUntil = this.view.time + STILL;
      if (!this.sim.lives.length) return;
      if (two) { this.say(this.repeats ? TEXT.two.same : TEXT.two.you, 4.2, 0.2); this.tagged = true; }
      else if (!this.repeats) { this.say(TEXT.three.between, 2.9, 0); this.say(TEXT.three.dark, 4.6, 3.7); }
      else this.say(TEXT.three.past, 4.6, 0.2);
      this.repeats++;
      return;
    }
    this.emit(e);
    if (e.type === 'complete') {
      this.lessonDone = this.view.time;
      this.lines = [];
      if (two) this.say(TEXT.two.done, 4.2, 0.9);
    }
  }

  private teach(dt: number) {
    const s = this.sim, v = this.view, two = v.chamber === 1;
    if (this.stillUntil >= 0) {
      s.setTarget(s.pos.x, s.pos.y);
      if (v.time >= this.stillUntil) { this.stillUntil = -1; s.hold = false; }
    } else if (this.lessonDone >= 0) {
      if (v.time - this.lessonDone > (two ? 5.2 : 3.4)) { this.breathe(); return; }
    } else if (!s.rewinding) {
      const did = s.seeds.some((q) => q.rungAge >= 0.9 && q.rungBy === -2);
      const over = s.seeds.every((q) => q.rungBy !== null || q.missedAge > 0.45 || q.seed.kind === 'shade' && !s.lives.length);
      const fresh = s.seeds.some((q) => q.rungBy === -2 && q.rungAge < 0.9);
      if (over && !fresh && (did || s.seeds.some((q) => q.missedAge >= 0))) {
        const first = !s.lives.length;
        if (first && (two || !did)) this.say(did ? TEXT.two.back : two ? TEXT.two.nothing : TEXT.one.ring, did ? 2.7 : 3.2, 0, true);
        s.rewind(BACK);
      }
      this.point(dt);
    }
    if (s.rewinding) s.setTarget(s.pos.x, s.pos.y);
  }

  /** If they set out for the ring they already have, a soft trace of light runs to where they are needed. */
  private point(dt: number) {
    const s = this.sim, h = this.hint, two = this.view.chamber === 1;
    if (h.step < 11) {
      if ((h.wait -= dt) <= 0) {
        h.wait = 0.075;
        const u = smooth(h.step / 10);
        this.emit({ type: 'mote', pos: { x: h.from.x + (h.to.x - h.from.x) * u, y: h.from.y + (h.to.y - h.from.y) * u }, index: h.step });
        h.step++;
      }
      return;
    }
    if (!s.lives.length || this.view.time < h.at) return;
    let to: Vec | null = null;
    if (two) {
      const other = s.seeds.find((q) => q.owner === null && q.rungBy === null && q.missedAge < 0);
      if (other && s.beat > 1.6 && s.beat < PAIR_AT && Math.sign(s.pos.x) !== Math.sign(other.pos.x) && Math.abs(s.pos.x) > 1.2) to = other.pos;
    } else {
      const k = s.seeds.find((q) => q.seed.kind === 'shade');
      if (k && k.rungBy === null && k.missedAge < 0 && s.beat > 6) {
        const a = s.lights[0].pos, d = Math.hypot(KNOT.x - a.x, KNOT.y - a.y) || 1;
        to = { x: KNOT.x + ((KNOT.x - a.x) / d) * 3.6, y: KNOT.y + ((KNOT.y - a.y) / d) * 3.6 };
      }
    }
    if (!to) return;
    h.from = { ...s.pos }; h.to = { ...to }; h.step = 0; h.wait = 0; h.at = this.view.time + 2;
  }

  // ---- text

  private say(text: string | (() => string), hold: number, delay: number, clear = false) {
    if (clear) this.lines = [];
    this.lines.push({ get text() { return typeof text === 'string' ? text : text(); }, hold, at: this.view.time + delay });
  }
  private speak() {
    const l = this.lines[0], t = this.view.time;
    if (!l || t < l.at || t < this.quietUntil) return;
    this.lines.shift();
    this.quietUntil = t + l.hold + 0.8;
    this.emit({ type: 'text', text: l.text, hold: l.hold });
  }

  // ---- each frame

  update(dt: number) {
    if (this.paused) return;
    const v = this.view;
    v.time += dt; this.phaseTime += dt;
    let sim = this.sim;
    const drawn = v.phase === 'between';
    if (drawn) sim.setTarget(0, 0); else sim.setTarget(this.want.x, this.want.y);
    if (v.phase === 'play') this.chamberTime += dt;

    if (this.lesson && v.phase === 'play') this.teach(dt);
    else if (sim.hold && v.phase === 'play') {
      // time waits for the first star
      if (this.wantAt && Math.hypot(this.want.x - this.wantAt.x, this.want.y - this.wantAt.y) < 0.35) sim.setTarget(0, 0);
      else this.wantAt = null;
      if (sim.done > 0) sim.hold = false;
      else if (!this.lines.length && v.time > this.quietUntil + 3) this.say(TEXT.one.leap, 6, 0);
    }
    sim.advance(dt);
    sim = this.sim;

    if (v.phase === 'perform') {
      if (v.chamber === 4 && !this.forward) { if (this.abs() >= this.flipAt) this.flip(); }
      else {
        const b = this.abs();
        v.phaseT = clamp((b - this.from) / (this.until - this.from), 0, 1);
        if (v.chamber !== 3) {
          const start = v.chamber === 4 ? this.from : (Math.floor(this.from / BEATS) + 1) * BEATS;
          v.tilt = smooth((b - start - 0.5) / 4) * smooth((this.until - b) / 3.5);
        }
        if (b >= this.until - 1e-6) this.breathe();
      }
    } else if (v.phase === 'between') {
      v.phaseT = this.timed > 0 ? clamp(this.phaseTime / this.timed, 0, 1) : clamp((this.abs() - this.from) / (this.until - this.from), 0, 1);
      v.tilt *= Math.exp(-dt * 4);
      if (v.phaseT >= 1) this.begin(this.next);
    } else if (v.phase === 'finale') {
      const t = this.phaseTime;
      v.phaseT = clamp(t / FIN.end, 0, 1);
      v.tilt = smooth((t - FIN.fly) / (FIN.tilt - FIN.fly));
      v.unfold = smooth((t - FIN.unfold[0]) / (FIN.unfold[1] - FIN.unfold[0]));
      v.galaxy = smooth((t - FIN.galaxy[0]) / (FIN.galaxy[1] - FIN.galaxy[0]));
      v.far = smooth((t - FIN.far[0]) / (FIN.far[1] - FIN.far[0]));
      if (t >= FIN.end) this.phase('end');
    }
    this.speak();
    this.show(dt);
  }

  private show(dt: number) {
    const v = this.view, s = this.sim;
    if (v.lights !== s.lights) this.bind();
    v.beat = s.viewBeat; v.round = s.round; v.rewind = s.rewinding;
    // the name stays until the lesson has been learnt
    const named = this.tagged && s.lives.length > 0 && v.phase === 'play' && (this.lessonDone < 0 || v.time - this.lessonDone < 2.2);
    this.tag.alpha = clamp(this.tag.alpha + (named ? 1 : -1) * dt * 1.8, 0, 1);
    this.tag.light = 0; this.tag.text = TEXT.two.tag;
    v.tag = this.tag.alpha > 0 && s.lives.length > 0 && this.lesson ? this.tag : null;
    if (v.tag) s.lights[0].focus = Math.max(s.lights[0].focus, 0.75 * smooth(this.tag.alpha));
    v.done = s.done; v.total = s.total;
    const free = v.phase === 'play' || (v.phase === 'finale' && v.tilt === 0);
    v.aim = free && !v.rewind ? s.aim : null; v.charge = s.charge; v.chain = s.chain; v.flow = s.flow;
    v.layer = v.phase === 'between' || this.lesson ? 0 : (s.layer > 9 ? v.layer : s.layer);
    v.target.x = s.target.x; v.target.y = s.target.y;
    const you = s.present;
    if (v.phase === 'between') {
      const out = 1 - smooth(v.phaseT * 1.8);
      for (const l of v.lights) if (l !== you) l.alpha *= out;
      you.alpha = 1 - 0.85 * smooth((v.phaseT - 0.75) * 4);
      for (const q of v.seeds) { q.open = false; if (q.rungAge < 0) q.approach = -1; }
      for (const t of v.threads) t.energy *= out;
    } else if (v.phase === 'play') you.alpha = 0.15 + 0.85 * smooth(this.phaseTime / 0.5);
    else you.alpha = 1;
  }
}
