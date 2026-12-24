import { FIELD, SIZE, YOU, type Body, type GameEvent, type Gift, type Hollow, type Kind, type Vec, type View } from './types.ts';
import { area, centre, clamp, crosses, dist, grown, inside, thin } from './geometry.ts';
import { LEVELS, SCALES, levelAt, type Act } from './levels.ts';
import { RIVAL, Rival } from './other.ts';
import { Bot } from './bot.ts';

/** Everything there is to tune. */
export const FEEL = {
  speed: 10.5, pull: 10, grip: 24,             // your flight: top speed, how hard the pointer pulls, how firmly you obey
  reach: 9, perBead: 0.24, most: 38,           // length of the line: alone, for every bead, at most
  step: 0.12, spacing: 0.42,
  snap: 40, wait: 0.75,                        // speed of the far end after a click; pause after an empty click
  least: 0.55,                                 // smallest area which counts as a loop
  kind: 0.34,                                  // with somebody inside, coming this near your own line is enough
  loose: 3.8, grab: 0.9, pieces: 7,            // a broken line: seconds it remembers you; how near to pick up; into how many pieces
  lives: 3, heal: 7,                           // touches you can take; a loop of so many gives one back
  bonus: 6,                                    // n at once are worth n + n*n/bonus
  blaze: { from: 3, base: 0.6, per: 0.2, most: 2.6, speed: 1.15 }, // after a loop of so many you burn, seconds
  gasp: 2.7, firstGasp: 3.8,                   // the last breath, seconds; longer the first time you see it
  streak: 3.2,                                 // seconds to keep a chain
  fill: 28,                                    // how many to be full
  breath: { slow: 0.3, time: 0.8, refill: 0.3 }, // time slows by itself just before a touch
};
export const ACTS: Act[] = LEVELS[0]!.acts;
/** the first group for somebody who knows how it goes */
const AGAIN = ['kkk', 'kkkkk'];
export const LAST = ACTS.length - 1;
export const GIFTS: Record<Gift, { name: string; line: string }> = {
  long: { name: 'Far', line: 'a longer line' }, quick: { name: 'Swift', line: 'fly faster' }, echo: { name: 'Echo', line: 'every loop closes twice' },
  kindle: { name: 'Kindle', line: 'the caught take their neighbours' }, hold: { name: 'Hold', line: 'your line holds who touches it' },
  elsewhere: { name: 'Elsewhere', line: 'you are also on the other side' }, mend: { name: 'Mend', line: 'all your lights, and one more' },
  tide: { name: 'Tide', line: 'a closed loop draws the others near' }, sun: { name: 'Sun', line: 'you burn sooner and longer' }, spark: { name: 'Spark', line: 'three at once send out a light for one more' },
  thorn: { name: 'Thorn', line: 'who leans on your line becomes you' }, many: { name: 'Many', line: 'four or more at once count twice' },
};

/** in every sky from the first run on; the others join one by one, a new one after each run */
export const FIRST: Gift[] = ['long', 'echo', 'kindle', 'spark', 'tide', 'sun', 'elsewhere'];
export const LATER: Gift[] = ['thorn', 'many', 'quick', 'hold', 'mend'];

interface Mind { leap: number; prick: number; pace: number; flank: number; timer: number; at: number; stuck: number; lastCut: number }

/** 'dark': you are all the dark ones. 'scale': you grow. */
export const DARK = { leap: 0.3, dash: 12, wait: 1.5, tired: 0.35, bite: 1.9, apart: 0.5,
  halt: 3.2, clear: 2.6 };                       // between rounds: seconds the light stands still, and how much room it is given
const LIVES = ['no lives', 'one life', 'two lives', 'three lives', 'four lives', 'five lives'];
export const GROW = { /** how much to grow, by scale */ act: [4, 4.4, 5.4, 8.4, 12], dust: 0.045, one: 0.085, giant: 0.45, many: 0.006, /** what a touch costs, by scale */ hurt: [0.3, 0.3, 0.4, 0.6, 0.8], /** seconds with nothing but dust after a leap: look round first */ settle: 3, /** how far through a size the sharp ones come, by scale, and with how many a ring closes in after a third of it (a light comes back at each third) */ sharp: [2, 0.6, 0.35, 0.1, 0], ring: [8, 0, 0, 9, 0], rate: 1.1, leave: 3.2, small: 0.6, large: 1.7 };
/** 'scale': what giants do, by scale. They aim (`tell` seconds), hurl themselves at where you were, over your line, and lie dazed (`daze`): then go round them. `rest` between two; `twice`: once more at once; `shed`: how many smaller ones come off where they land */
export const GIANT = { /** how far through a size the first and the second come, by scale */ from: [2, 0.25, 0.15, 0.1, 0], second: [2, 2, 2, 0.45, 0.3], rest: [9, 6.2, 4.6, 3.4, 2.7], tell: [1, 1, 0.95, 0.88, 0.8], speed: 14, time: 0.62, daze: 1.7, twice: [0, 0, 0, 0, 0.7], shed: [0, 0, 2, 2, 2] };

/** 'mirror': your line is there twice, so it is longer alone and grows less. `clear`: a joined shape goes round the middle at least this far out, so that nothing closes where your two lights meet.
 * `show`: from this near you are shown how the lines would join. The next group comes when at most `few` are left; loops of `heal` give a light back. */
export const MIRROR = { reach: 12, perBead: 0.1, most: 19, clear: 0.8, long: 2.8, show: 5, few: 1, heal: 4, inner: 0.78,
  near: 1.7, late: 10 };                         // most dark ones are torn between your two lights and gather in the middle, until one is this near (nearer still while they come in from the edge), or the group has been here for so many seconds

/** 'still': the world may stand for `time` seconds in all, then it runs on at `run` of its pace (`turn`: seconds until it does) until `back` of your stillness has come back.
 * One taken gives `one` + `many`, three about all of it; one burnt, or taken without a loop, `touch`; a second of flight `fly`. Flying back along your line costs `rewind` of what standing costs, more if you dawdle. */
export const CALM = { time: 3, one: 0.2, many: 0.045, touch: 0.1, fly: 0.05, back: 0.4, turn: 0.5, run: 0.9, rewind: 0.2, low: 0.28 };

/** a point of your line; in 'still' it remembers where everybody was */
type Past = Vec & { was?: Map<number, [number, number, number]> };

export class Game {
  readonly view: View; paused = false;
  private subs: ((e: GameEvent) => void)[] = [];
  private minds = new Map<number, Mind>(); private ids = 1; private seed: number; private acc = 0;
  private path: Past[] = [];                                   // fixed points behind the head, newest first
  private ease: number[] = []; private extra = 0;             // how firmly each bead sits on the line; beads beyond those shown
  private queue: { kind: Kind; pair: boolean }[] = []; private spawnIn = 0; private waveIn = 0; private waveT = 0; private rest = -1;
  private falls = new Map<number, { next: number; taken: number; raw: number; theirs: number }>(); private echoes: { t: number; poly: Vec[] }[] = [];
  private breath = FEEL.breath.time; private hush = 0; private lastGather = -99; private near = 0; private wasCount = 0; private tick = 0; private empty = 0;
  private lesson = 0; private bag: Gift[] = []; private said = new Set<string>(); private lines: { at: number; text: string; hold: number }[] = []; private snapped = new Set<number>(); private offered = 0; private pairAt = -9;

  private gaspOf = 1; private burned = 0; private between = false;
  /** what stays from run to run */
  known: { lesson: boolean; gifts: Gift[]; newest: Gift | null; /** the highest level you may play */ open: number } = { lesson: false, gifts: [...FIRST], newest: null, open: 0 };
  private rivals = new Map<number, Rival>(); private sway = 0; private idle = 0; private spot: Vec = { x: 0, y: 0 };
  private ways: Vec[] = [{ x: 0, y: 0 }]; private box = { x0: -99, x1: 99, y0: -99, y1: 99 }; private still = 0; private turned = false; private worn = 0; private faint = false;
  private pilot: Bot | null = null; private turn = 0; private hint = 0; private grew = 0; private pending = 0; private leaving = false; private breedIn = 0; private thirds = 0; private deaf = 0;

  constructor(private startAt = 0, seed = 1, known?: Partial<Game['known']>, public level = 0) {
    if (known) this.known = { ...this.known, ...known, gifts: [...new Set([...FIRST, ...(known.gifts ?? [])])] };
    this.seed = seed * 7919 + 11;
    this.view = { phase: 'title', time: 0, phaseT: 0, slow: 1, act: startAt, choosing: false, head: { pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, hue: 0.12 }, line: [], lineLen: 0, reach: FEEL.reach, beads: [], loose: [], bodies: [], hollows: [], stars: [], chord: { ready: false, wait: 1, count: 0, fly: -1 }, you: 1, best: 0, full: 0, safe: 0, chain: 0, danger: 0, gifts: [], hint: null, target: { x: 0, y: 0 }, one: 0, blaze: 0, blazeOf: 1, breath: 0, breaths: 1, lives: FEEL.lives, most: FEEL.lives, top: 1, sparks: [], level, twist: levelAt(level).twist, sight: { head: 0, line: 0 }, flares: [], well: null, others: [], zoom: 1, tile: null, flow: 1, back: 0, calm: 1, spent: false, will: null, scale: 0, halt: 0 };
    this.title();
  }
  on(f: (e: GameEvent) => void) { this.subs.push(f); }
  private emit(e: GameEvent) { for (const f of this.subs) f(e); }
  private rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  /** the colours of this sky: gold, rose, violet, ice. No green. */
  private tint() { const r = this.rnd(), q = this.rnd(); return r < 0.34 ? 0.055 + q * 0.075 : r < 0.56 ? 0.9 + q * 0.07 : r < 0.76 ? 0.7 + q * 0.08 : 0.52 + q * 0.09; }
  private say(text: string, hold = 3.2, wait = 0) { this.lines.push({ at: this.view.time + wait, text, hold }); }
  private once(text: string, hold?: number, wait?: number) { if (this.twin && !levelAt(this.level).first.includes(text)) return; if (!this.said.has(text)) { this.said.add(text); this.say(text, hold, wait); } }
  /** 'mirror': you are also at (-x, -y) */
  private get twin() { return this.view.twist === 'mirror'; }
  /** which of your two lights is nearer: 1 the head, -1 the twin */
  private side(p: Vec) { const h = this.view.head.pos; return this.twin && Math.hypot(p.x + h.x, p.y + h.y) < Math.hypot(p.x - h.x, p.y - h.y) ? -1 : 1; }
  has(g: Gift) { return this.view.gifts.includes(g); }
  get alive() { return this.queue.length + this.view.bodies.reduce((s, b) => s + (b.falling < 0 && !b.gift ? 1 : 0), 0); }

  // ---------------------------------------------------------------- phases
  private phase(p: View['phase']) { this.view.phase = p; this.view.phaseT = 0; this.emit({ type: 'phase', phase: p }); }
  private title() { this.reset(); this.phase('title'); }
  private reset() {
    const v = this.view; if (this.startAt >= this.acts.length) this.startAt = 0; /* 'mirror' has only three rounds */ v.bodies = []; v.beads = []; this.ease = []; this.extra = 0; v.loose = []; v.hollows = []; v.stars = []; v.gifts = []; v.one = 0; v.full = 0; v.act = this.startAt; v.choosing = false; v.chain = 0; v.slow = 1; v.safe = 0; v.danger = 0; v.hint = null; v.you = 1; v.chord.count = 0; v.chord.fly = -1; v.chord.wait = 1; v.chord.ready = false; v.join = null;
    this.minds.clear(); this.falls.clear(); this.echoes = []; this.queue = []; this.lines = []; this.rivals.clear(); v.others = []; v.flares = []; v.well = null; this.sway = 0; v.level = this.level; v.twist = levelAt(this.level).twist; v.sight.head = v.sight.line = 0; v.flow = 1; v.back = 0; this.still = 0; this.turned = false; v.calm = 1; v.spent = false; this.worn = 0; this.faint = false; v.will = v.twist === 'dark' ? { pos: { x: -4, y: 0 }, ready: 1, burst: 0 } : null; this.pilot = null; v.halt = 0; this.grew = this.pending = 0; this.leaving = false; this.breedIn = 0.4; v.scale = 0; this.world(); this.path = []; this.rest = -1; v.blaze = 0; v.breath = 0; v.breaths = 1; v.lives = v.most = FEEL.lives; v.top = 1; v.sparks = []; this.burned = 0; this.between = false; this.hush = 0; this.near = 0; this.lesson = 0; this.paused = false; this.lastGather = -99; this.offered = 0; this.breath = FEEL.breath.time;
    this.bag = this.known.gifts.map((g) => [g === this.known.newest ? -1 : this.rnd(), g] as const).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
    v.head.pos.x = 2.1; v.head.pos.y = 0; v.head.vel.x = v.head.vel.y = 0; for (let i = 0; i < 3; i++) this.add('kin', Math.cos(i * 2.094) * 0.62, Math.sin(i * 2.094) * 0.62, 1);
  }
  /** the shape of the sky: 'edge' has none, it repeats */
  private world() { const v = this.view, edge = v.twist === 'edge'; v.zoom = edge ? 1.3 : 1; v.tile = edge ? { x: 12, y: 7.2 } : null; this.ways = [{ x: 0, y: 0 }]; if (v.tile) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i || j) this.ways.push({ x: i * v.tile.x, y: j * v.tile.y }); }
  /** how far you may fly from the middle */
  get field() { return { x: FIELD.x * this.view.zoom, y: FIELD.y * this.view.zoom }; }
  /** the copy which is nearest to `to` */
  private wrap(p: Vec, to: Vec) { const t = this.view.tile; if (!t) return; p.x -= t.x * Math.round((p.x - to.x) / t.x); p.y -= t.y * Math.round((p.y - to.y) / t.y); }
  /** the way to the copy of it that is inside, or null */
  private within(p: Vec, poly: Vec[]): Vec | null { for (const w of this.ways) if (inside(w.x || w.y ? { x: p.x + w.x, y: p.y + w.y } : p, poly)) return w; return null; }
  private begin(act: number) {
    const v = this.view; v.act = act; v.phaseT = 0; this.waveIn = 0; this.emit({ type: 'act', index: act }); v.calm = 1; v.spent = false; const say = this.acts[act]?.say; if (say) { this.lines = []; this.say(say, 3, 0.2); } if (this.twin && act > this.startAt) this.mend(); if (v.twist === 'still' && act === 1) this.once('Fly back along your line, and it runs back.', 3.4, 0.4); if (v.twist === 'dark') { this.lit(act); return; } if (v.twist === 'scale') { this.grew = this.pending = 0; this.leaving = false; this.breedIn = 0.5; this.thirds = 0; this.waveT = 0; v.scale = act; if (act > 0 && act < LAST && act === this.startAt) this.grown(act, 0.2); if (act > this.startAt) this.mend(); }
    if (act >= LAST) { this.queue = []; const [a, b] = levelAt(this.level).last; this.say(a!, 2.4, 0.8); this.say(b!, 60, 3); if (v.twist === 'other') { const o = this.rival(clamp(-v.head.pos.x, -5, 5), clamp(-v.head.pos.y, -2.5, 2.5), 1); o.calm = true; } if (v.twist === 'scale') this.largest(); return; } if (v.twist !== 'scale') this.wave();
  }
  private get acts() { return levelAt(this.level).acts; }
  private get novice() { return this.level === 0 && !this.known.lesson; }
  private get waves() { return this.level === 0 && this.view.act === 0 && this.known.lesson ? AGAIN : this.acts[this.view.act]!.waves; }
  private get learning() { return this.novice && this.view.act === 0 && this.waveIn === 0; }
  private wave() {
    const v = this.view, w = this.waves[this.waveIn]!, y = v.head.pos; this.waveT = 0; this.spawnIn = 0.35; if (w === '*') { this.between = true; this.offer(); return; }
    for (const c of w) {
      if (c === 'o' || c === 'O') { // a ring closes in, and you are full
        const n = v.tile || this.twin ? (c === 'O' ? 11 : 8) : c === 'O' ? 16 : 12, a0 = this.rnd() * 6.28, mid = this.twin ? 0 : 0.5; if (v.tile) for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.2832, b = this.add('kin', y.x + Math.cos(a) * 5.4, y.y + Math.sin(a) * 3.3); const m = this.minds.get(b.id)!; m.pace = 0.42; m.flank = 0; this.emit({ type: 'spawn', pos: { ...b.pos }, kind: 'kin' }); } else for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.2832, b = this.add('kin', clamp(y.x * mid + Math.cos(a) * 6.6, -FIELD.x, FIELD.x), clamp(y.y * mid + Math.sin(a) * 4.7, -FIELD.y, FIELD.y)); const m = this.minds.get(b.id)!; m.pace = 0.42; m.flank = 0; this.emit({ type: 'spawn', pos: { ...b.pos }, kind: 'kin' }); }
        if (c === 'o' && v.full < 1 && !this.twin) { v.full = 1; this.emit({ type: 'full' }); } this.once('They are all round you.', 2.2, 0.2); if (c === 'o') this.once('Click with nobody inside.', 6, 2.2); continue;
      }
      this.queue.push({ kind: c === 'X' ? 'other' : c === 's' ? 'swift' : c === 'h' ? 'heavy' : c === 'z' ? 'sleeper' : 'kin', pair: c === 'p' });
    }
    if (this.twin) { if (this.waveIn === 0 && v.act === 0) { this.queue = []; for (let i = 0; i < w.length; i++) { const a = 1.57 + (i / w.length) * 6.2832; this.add('sleeper', Math.cos(a) * 0.8, Math.sin(a) * 0.8); } v.hint = { pos: { x: 0, y: 0 }, r: 2.4, a: 0 }; } else v.hint = null; return; }
    if (this.learning) { this.queue = []; const s = this.add('sleeper', clamp(y.x + (y.x > 0 ? -3 : 3), -6, 6), clamp(y.y * 0.3, -2, 2)); v.hint = { pos: s.pos, r: 1.05, a: 0 }; this.once('Go round it.', 30, 0.3); }
    if (v.act === 0 && this.waveIn === 1) this.once('These want you too.', 3, 0.3);
    if (this.level === 0 && v.act === 1 && this.waveIn === 0) this.once('Three touches, and it is over.', 3.4, 0.4);
    if (w.includes('X')) { this.once('Somebody goes round you.', 2.8, 0.6); this.once('Get out before it closes, or cut its line.', 4, 3); } if (w.includes('s')) this.once('The sharp ones aim at your line.', 3.4, 0.4); if (w.includes('p')) this.once('Two on one thread go together.', 3.4, 0.4); if (w.includes('h')) this.once('The heavy ones break the line, in time.', 3.4, 0.4);
  }
  private offer() {
    const v = this.view; v.choosing = true; v.blaze = 0; this.offered = v.time; this.emit({ type: 'offer' }); this.once('Go round the one you want to be.', 5, 0.3);
    for (const x of [-4.6, 0, 4.6]) { const g = this.bag.shift(); if (!g) break; const b = this.add('sleeper', x, x === 0 && v.well ? 3.1 : 0.6); b.gift = g; b.hue = 0.12; b.worth = 0; }
  }
  private take(b: Body) {
    const v = this.view; v.gifts.push(b.gift!); v.choosing = false; if (b.gift === 'mend') v.lives = ++v.most; this.emit({ type: 'gift', gift: b.gift!, pos: { ...b.pos } }); this.say(GIFTS[b.gift!].name + ': ' + GIFTS[b.gift!].line + '.', 3);
    for (const o of v.bodies) if (o.gift && o !== b) this.bag.push(o.gift); v.bodies = v.bodies.filter((o) => !o.gift || o === b); this.rest = 1.1;
  }
  /** the last of your lights is out: time all but stops; go round somebody or it is over */
  private gasp() {
    const v = this.view; if (v.breaths <= 0) { this.over(); return; } v.breaths--; v.breath = 1; this.gaspOf = this.said.has('gasp') ? FEEL.gasp : FEEL.firstGasp; this.said.add('gasp'); v.chord.fly = -1; v.chord.wait = 1; this.lines = []; for (const b of v.bodies) { b.vel.x = b.vel.y = 0; b.tell = 0; b.dart = false; }
    this.phase('down'); this.say('Go round somebody.', 3, 0);
  }
  private over() { const v = this.view; v.breath = 0; v.blaze = 0; v.chord.fly = -1; v.choosing = false; this.lines = []; this.phase('over'); this.learnt(); }
  /** every run past the first sky brings one more gift */
  private learnt() { if (this.view.will || this.twin) return; if (this.view.act < 1) return; const g = LATER.find((q) => !this.known.gifts.includes(q)) ?? null; this.known.newest = g; if (g) { this.known.gifts.push(g); this.emit({ type: 'unlock', gift: g }); } }
  /** a run is won: the next level opens */
  private won() { const n = this.level + 1; if (n >= LEVELS.length || this.known.open >= n) return; this.known.open = n; this.emit({ type: 'open', index: n }); }
  /** play another level: on the title it is only chosen, otherwise it begins at once */
  play(level: number) { this.level = clamp(Math.floor(level), 0, LEVELS.length - 1); this.startAt = 0; this.emit({ type: 'level', index: this.level }); if (this.view.phase === 'title') { this.view.level = this.level; this.view.twist = levelAt(this.level).twist; } else this.retry(); }
  /** the last level is won: back to the title, with every level to choose from. The click which brought you there starts nothing */
  private home() { this.level = 0; this.startAt = 0; this.title(); this.deaf = this.view.time + 0.6; this.emit({ type: 'level', index: 0 }); }
  get settled() { return this.view.time >= this.deaf; }
  /** a new run, at once */
  retry() { if (this.view.phase === 'title') return; this.pause(false); this.reset(); this.start(); }
  again() { this.title(); }
  pause(on = !this.paused) { if (this.view.phase === 'title') on = false; if (on !== this.paused) { this.paused = on; if (!on) this.view.safe = Math.max(this.view.safe, 0.7); this.emit({ type: 'pause', on }); } }
  setTarget(x: number, y: number) { this.aim(this.view.will && this.view.phase !== 'title' ? this.view.will.pos : this.view.target, x, y); }
  private aim(t: Vec, x: number, y: number) { const F = this.field; t.x = clamp(x, -F.x, F.x); t.y = clamp(y, -F.y, F.y); }

  /** click: your two ends meet */
  act() {
    const v = this.view; if (this.paused) return;
    if (v.phase === 'title') { if (this.settled) this.start(); return; } if (v.phase === 'end' && v.phaseT > 5 && this.level === LEVELS.length - 1) { this.home(); return; } if ((v.phase === 'over' && v.phaseT > 0.8) || (v.phase === 'end' && v.phaseT > 5)) { if (v.phase === 'end' && this.level + 1 < LEVELS.length) this.play(this.level + 1); else this.retry(); return; }
    if ((v.phase !== 'play' && v.phase !== 'down') || v.one > 0) return; if (v.will) { this.leapApart(); return; }
    this.join();
  }
  private join() {
    const v = this.view; if (v.one > 0 || !v.chord.ready) return;
    v.chord.fly = 0; v.chord.ready = false; this.snapped = new Set(v.bodies.filter((b) => b.held).map((b) => b.id)); const end = v.line[v.line.length - 1]!; this.emit({ type: 'snap', from: { ...end }, to: { ...v.head.pos }, count: v.chord.count });
  }

  private start() {
    const v = this.view; v.bodies = []; this.minds.clear(); this.path = []; v.safe = 1; this.phase('play'); if (this.level > 0) levelAt(this.level).first.forEach((t, i) => this.once(t, 3, 0.4 + i * 3)); for (let i = 0; i < v.act && v.twist !== 'dark'; i++) { const g = this.twin ? null : this.bag.shift(); if (g) v.gifts.push(g); for (let k = 0; k < 9; k++) this.bead(v.head.pos, this.tint()); } this.begin(this.startAt);
  }

  // ---------------------------------------------------------------- bodies
  private add(kind: Kind, x: number, y: number, born = 0): Body {
    const b: Body = { id: this.ids++, kind, pos: { x, y }, vel: { x: 0, y: 0 }, hue: this.tint(), born, stun: 0, held: false, falling: -1, tell: 0, aim: { x: 1, y: 0 }, dart: false, mate: -1, lean: 0, gift: null, worth: kind === 'heavy' ? 4 : 1, was: false, seen: this.view.twist === 'night' ? 0 : 1, size: 1 };
    this.view.bodies.push(b); this.minds.set(b.id, { pace: 0.82 + this.rnd() * 0.36, flank: (this.rnd() - 0.5) * 2, timer: 1 + this.rnd() * 1.4, at: 0.5, stuck: 0, lastCut: 0, prick: 0, leap: 0 }); return b;
  }
  private spawn(dt: number) {
    if (!this.queue.length || (this.spawnIn -= dt) > 0) return; const q = this.queue.shift()!, y = this.view.head.pos; if (q.kind === 'other' && this.view.others.length >= (this.view.act < 3 ? 1 : 2)) q.kind = this.view.act < 3 ? 'kin' : 'heavy'; // one at a time until you know them
    this.spawnIn = 0.16; let p = { x: 0, y: 0 };
    for (let i = 0; i < 14; i++) { const a = this.rnd() * 2 - 1, s = this.rnd(); p = s < 0.32 ? { x: -FIELD.x - 0.3, y: a * FIELD.y } : s < 0.64 ? { x: FIELD.x + 0.3, y: a * FIELD.y } : { x: a * FIELD.x, y: (s < 0.82 ? 1 : -1) * (FIELD.y + 0.3) }; if (dist(p, y) > 4.5 && (!this.twin || Math.hypot(p.x + y.x, p.y + y.y) > 4.5)) break; }
    if (this.view.tile) for (let i = 0; i < 14; i++) { p = { x: y.x + (this.rnd() - 0.5) * this.view.tile.x, y: y.y + (this.rnd() - 0.5) * this.view.tile.y }; if (dist(p, y) > 3.1) break; } // no outside to come from: out of the dark between
    if (q.kind === 'other') { this.rival(clamp(p.x, -FIELD.x + 0.4, FIELD.x - 0.4), clamp(p.y, -FIELD.y + 0.4, FIELD.y - 0.4), RIVAL.rings + (this.view.act >= 3 ? 1 : 0)); return; }
    const inner = this.twin && q.kind === 'kin' && Math.hypot(y.x, y.y) > 2.2 && (q.pair || this.rnd() < MIRROR.inner); if (inner) p = this.nook(this.ids); // out of the middle, between your two lights
    const b = this.add(q.kind, p.x, p.y); if (this.twin) this.minds.get(b.id)!.flank *= inner ? 0.5 : 1; this.emit({ type: 'spawn', pos: { ...b.pos }, kind: q.kind });
    if (q.pair) { const c = this.add('kin', p.x + (p.x > 0 ? -0.9 : 0.9), p.y + (p.y > 0 ? -0.9 : 0.9)); b.mate = c.id; c.mate = b.id; this.minds.get(b.id)!.flank = 1; this.minds.get(c.id)!.flank = -1; }
  }
  /** 'mirror': where in the middle this one waits */
  private nook(id: number): Vec { const a = id * 2.4, r = 0.4 + 0.9 * ((id * 0.618) % 1); return { x: Math.cos(a) * r, y: Math.sin(a) * r }; }
  private rival(x: number, y: number, rings: number) { const b = this.add('other', x, y); b.hue = 0.58 + this.rnd() * 0.16; b.worth = 6; const o = new Rival(b.id, b.hue, rings); this.rivals.set(b.id, o); this.view.others.push(o.o); this.emit({ type: 'spawn', pos: { ...b.pos }, kind: 'other' }); return o; }
  private gone(id: number) { this.rivals.delete(id); this.view.others = this.view.others.filter((o) => o.id !== id); }
  /** an Other lives */
  private think(b: Body, dt: number) {
    const v = this.view, o = this.rivals.get(b.id)!, out = o.step(b, { head: v.head.pos, vel: v.head.vel, safe: v.safe > 0 || v.blaze > 0 || v.phase !== 'play', bodies: v.bodies, rnd: () => this.rnd(), hurry: (0.88 + 0.06 * v.act) * (v.blaze > 0.2 ? 0.7 : 1) * (this.alive <= this.rivals.size ? 0.72 : 1) }, dt); b.tell = o.o.tell; b.worth = 6 + o.o.beads;
    if (out === 'circle') this.emit({ type: 'circle', pos: { ...b.pos }, id: b.id });
    else if (out) {
      const got = v.bodies.filter((q) => o.prey(q) && inside(q.pos, out)); if (got.length) this.hollow(out, got, false, false, b.id); if (v.safe <= 0 && v.blaze <= 0 && v.phase === 'play' && inside(v.head.pos, out)) { if (!got.length) this.hollow(out, [], false, false, b.id); this.emit({ type: 'circled', pos: { ...v.head.pos }, poly: thin(out, 96) }); this.hit(); }
    }
  }
  /** you went round it: it loses a ring and all it had, and is somewhere else. True: that was not its last ring. */
  private unring(b: Body): boolean {
    const o = this.rivals.get(b.id); if (!o || o.o.rings <= 1) return false; const v = this.view, gain = 3 + o.o.beads, at = { ...b.pos }; o.o.rings--; for (let k = 0; k < gain; k++) this.bead(b.pos, k % 2 ? this.tint() : b.hue); o.o.beads = 0; o.drop(); this.fill(3);
    this.emit({ type: 'ring', pos: at, left: o.o.rings, hue: b.hue }); v.chain++; this.lastGather = v.time; this.waveT = Math.min(this.waveT, 14); this.emit({ type: 'gather', pos: at, n: 3, gain, chain: v.chain, hue: b.hue, out: false }); if (v.phase === 'down') this.save(at, 3);
    b.pos.x = clamp(v.head.pos.x > 0 ? -6 + this.rnd() * 2 : 6 - this.rnd() * 2, -FIELD.x + 1, FIELD.x - 1); b.pos.y = (this.rnd() * 2 - 1) * 3.4; b.vel.x = b.vel.y = 0; b.born = 0; b.stun = 1; b.held = false; b.seen = v.twist === 'night' ? 0 : 1; return true;
  }
  /** your flight goes through its line: cut */
  private slices(from: Vec) {
    const v = this.view, h = v.head.pos; for (const [id, o] of this.rivals) { const L = o.o.line; for (let i = 5; i < L.length - 1; i++) if (crosses(from, h, L[i]!, L[i + 1]!)) {
      const lost = Math.min(o.o.beads, Math.ceil(o.o.beads * (1 - i / L.length))), k = Math.min(4, lost), at = { ...L[i]! }; o.o.beads -= lost; for (let q = 0; q < k; q++) { const a = this.rnd() * 6.28; v.loose.push({ id: this.ids++, pos: { ...at }, vel: { x: Math.cos(a) * 1.6, y: Math.sin(a) * 1.6 }, hue: this.tint(), life: 1, n: Math.floor((lost * (q + 1)) / k) - Math.floor((lost * q) / k) }); }
      o.slice(i); const b = v.bodies.find((q) => q.id === id); if (b && !o.calm) b.stun = Math.max(b.stun, 0.35); this.emit({ type: 'slice', pos: at, lost, hue: o.o.hue }); break;
    } }
  }
  // ---------------------------------------------------------------- the well and the night
  /** its radius as it is now */
  private big(b: Body) { return SIZE[b.kind] * b.size; }
  /** how the dark sun draws at a place, units a second */
  private draws(p: Vec): Vec { const w = this.view.well; if (!w) return { x: 0, y: 0 }; const x = w.pos.x - p.x, y = w.pos.y - p.y, d = Math.hypot(x, y) || 1, g = Math.max(0, 3.6 * (1 / Math.max(d, 0.7) - 1 / 6.5)) * (w.r / 0.65) * w.pull; return { x: (x / d) * g, y: (y / d) * g }; }
  private bend(dt: number, real: number) {
    const v = this.view; if (v.twist === 'night') {
      const S = v.sight, k = 1 - Math.exp(-real * 5); S.head += ((v.blaze > 0 ? 4.4 : 2.7) - S.head) * k; S.line += (1 - S.line) * k; for (const f of v.flares) f.life -= real / 1.7; v.flares = v.flares.filter((f) => f.life > 0);
      for (const b of v.bodies) { let t = b.gift || b.falling >= 0 || b.held ? 1 : clamp((S.head + 0.5 - dist(b.pos, v.head.pos)) / 0.6); if (t < 1) for (let i = 0; i < v.line.length && t < 1; i += 4) t = Math.max(t, clamp((S.line + 0.35 - dist(b.pos, v.line[i]!)) / 0.5)); for (const f of v.flares) t = Math.max(t, clamp((f.r - dist(b.pos, f.pos)) / 0.8) * clamp(f.life * 2.5)); if (b.tell > 0 || b.dart) t = Math.max(t, 0.5); b.seen += (t - b.seen) * (1 - Math.exp(-real * (t > b.seen ? 14 : 3.5))); }
      return;
    }
    if (v.twist !== 'well') return; if (!v.well) v.well = { pos: { x: 0, y: 0 }, r: 0.1, pull: 0 }; const w = v.well, k = 1 - Math.exp(-real * 1.6), calm = v.choosing || this.rest >= 0 || v.act >= LAST; w.r += ([0.55, 0.6, 0.68, 0.76, 0.85, 0.72][v.act]! - w.r) * k; w.pull += ((v.choosing || this.rest >= 0 ? 0.2 : v.phase === 'down' ? 0.3 : Math.min(1, 0.7 + 0.08 * v.act)) - w.pull) * k;
    this.sway += ((calm ? 0 : v.act >= 3 ? 1 : 0) - this.sway) * k; w.pos.x = Math.sin(v.time * 0.27) * 2.6 * this.sway; w.pos.y = Math.sin(v.time * 0.39) * 1.1 * this.sway;
    if (v.act < LAST) for (let i = 2; i < this.path.length; i++) { const p = this.path[i]!, g = this.draws(p); p.x += g.x * 0.14 * dt; p.y += g.y * 0.14 * dt; } // your line sags and lies round it, never in it
    for (const l of v.loose) { const g = this.draws(l.pos); l.pos.x += g.x * dt; l.pos.y += g.y * dt; if (dist(l.pos, w.pos) < w.r + 0.1) { const a = Math.atan2(l.pos.y - w.pos.y, l.pos.x - w.pos.x); l.pos.x = w.pos.x + Math.cos(a) * (w.r + 0.5); l.pos.y = w.pos.y + Math.sin(a) * (w.r + 0.5); l.life = 0; } }
  }
  // ---------------------------------------------------------------- the dark: you are all of them, the game flies the light
  private lit(act: number) {
    const v = this.view, L = this.acts[act]!.light!, want = this.acts[act]!.waves[0]!, have = v.bodies.filter((b) => b.falling < 0).length; v.lives = v.most = L.lives; v.breaths = 0; v.safe = 2.2; v.blaze = 0; this.rest = -1; this.spawnIn = 0.2; this.queue = [...want].slice(have).map((c) => ({ kind: c === 'h' ? 'heavy' as const : 'kin' as const, pair: false }));
    if (act >= LAST) { this.pilot = null; this.turn = Math.atan2(v.head.pos.y, v.head.pos.x); const [a, b] = levelAt(this.level).last; this.say(a!, 2.4, 0.8); this.say(b!, 60, 3); return; } this.pilot = new Bot(L.style, Math.floor(this.rnd() * 9999)); this.pilot.light = true; this.pilot.wary = L.wary; this.announce(act, L.lives);
  }
  /** a new round: the light stands still while you are told which one it is; what else was to be said comes after */
  private announce(act: number, lives: number) {
    const v = this.view; v.halt = DARK.halt; v.safe = DARK.halt + 1.2; this.path = []; v.chord.fly = -1; if (act) this.lines = []; else for (const l of this.lines) l.at += DARK.halt; this.lines.unshift({ at: v.time, text: `Light ${act + 1} of ${LAST}. It has ${LIVES[lives]}${act ? ' now' : ''}.`, hold: DARK.halt });
  }
  /** the light as one more player: it sees what you once saw */
  private steer(dt: number) {
    const v = this.view, t = v.target; if (v.act >= LAST) { this.turn += dt * 1.25; t.x = Math.cos(this.turn + 0.5) * 1.95; t.y = Math.sin(this.turn + 0.5) * 1.95; return; } if (this.rest >= 0 || !this.pilot) return;
    if (v.halt > 0) { t.x = v.head.pos.x; t.y = v.head.pos.y; return; }
    const game = this, hand = { view: v, act: () => game.join(), setTarget: (x: number, y: number) => game.aim(t, x, y) }; this.pilot.update(hand as unknown as Game, dt);
  }
  /** your click: all of you leap apart, and in a leap no line holds you */
  private leapApart() {
    const v = this.view, w = v.will!; if (w.ready < 1 || v.act >= LAST || this.rest >= 0) return; w.ready = 0; w.burst = 1; const all = v.bodies.filter((b) => b.falling < 0), c = { x: 0, y: 0 }; for (const b of all) { c.x += b.pos.x / all.length; c.y += b.pos.y / all.length; }
    for (const b of all) { let x = b.pos.x - c.x, y = b.pos.y - c.y; const l = Math.hypot(x, y); if (l < 0.25) { const a = this.rnd() * 6.28; x = Math.cos(a); y = Math.sin(a); } else { x /= l; y /= l; } const hx = b.pos.x - v.head.pos.x, hy = b.pos.y - v.head.pos.y, hl = Math.hypot(hx, hy) || 1; if (b.held) { x += (hx / hl) * 0.8; y += (hy / hl) * 0.8; } const q = Math.hypot(x, y) || 1; b.vel.x = (x / q) * DARK.dash; b.vel.y = (y / q) * DARK.dash; this.minds.get(b.id)!.leap = DARK.leap; }
    this.hint = 2; this.emit({ type: 'scatter', pos: c });
  }
  /** one of all you are, on its way to where you pull */
  private pull(b: Body, m: Mind, dt: number) {
    const v = this.view, h = v.head.pos, w = v.will!, a = this.acts[v.act]!; if (m.leap > 0) { m.leap -= dt; b.stun = DARK.tired; const f = Math.exp(-dt * 1.5); b.vel.x *= f; b.vel.y *= f; b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; this.keep(b, dt); return; }
    if (b.stun > 0) { b.stun -= dt; const f = Math.exp(-dt * 3.4); b.vel.x *= f; b.vel.y *= f; }
    else {
      const calm = v.act >= LAST, toHead = dist(b.pos, h), bite = !calm && v.blaze <= 0 && toHead < DARK.bite && dist(w.pos, h) < 3, T = bite ? h : w.pos; let x = T.x - b.pos.x, y = T.y - b.pos.y; const d = Math.hypot(x, y) || 1, sp = a.speed * m.pace * (b.kind === 'heavy' ? 0.75 : 1) * Math.min(1, d / 0.5); x /= d; y /= d;
      for (const o of v.bodies) { if (o === b || o.falling >= 0) continue; const ox = b.pos.x - o.pos.x, oy = b.pos.y - o.pos.y, q = Math.hypot(ox, oy) || 0.01, r = this.big(b) + this.big(o) + (calm ? 0.05 : DARK.apart); if (q < r) { const f = (1 - q / r) * 2.4; x += (ox / q) * f; y += (oy / q) * f; } }
      if (v.halt > 0 && toHead < DARK.clear) { const f = 3 * (1 - toHead / DARK.clear) + 0.5; x += ((b.pos.x - h.x) / (toHead || 1)) * f; y += ((b.pos.y - h.y) / (toHead || 1)) * f; }
      const l = Math.max(1, Math.hypot(x, y)), ex = (x / l) * sp - b.vel.x, ey = (y / l) * sp - b.vel.y, e = Math.hypot(ex, ey), s = Math.min(1, (26 * dt) / (e || 1)); b.vel.x += ex * s; b.vel.y += ey * s;
    }
    b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; this.keep(b, dt); if (v.act < LAST) this.fence(b, m, dt);
  }
  /** the last of its lights is out: who touched it lights up and is the next */
  private pass(b: Body) {
    const v = this.view, h = v.head; this.scatter(0, 5, 14); for (const l of v.loose) l.life = Math.min(l.life, 0.35); v.bodies.splice(v.bodies.indexOf(b), 1); this.minds.delete(b.id); h.pos = { x: clamp(b.pos.x, -FIELD.x, FIELD.x), y: clamp(b.pos.y, -FIELD.y, FIELD.y) }; h.vel = { x: 0, y: 0 }; v.target = { ...h.pos }; h.hue = b.hue; this.path = []; v.chord.fly = -1; v.blaze = 0; v.safe = 9; for (const o of v.hollows) o.state = o.state === 0 ? 2 : o.state; for (const o of v.bodies) if (o.falling >= 0) o.falling = -1; this.falls.clear();
    this.shock(h.pos, 6, 9, 1.2); this.emit({ type: 'passed', pos: { ...b.pos }, hue: b.hue, left: LAST - 1 - v.act }); this.lines = []; this.once('Whoever touches it is the light.', 3, 0.5); this.hush = 0.5; this.rest = 2.8; this.count(); this.draw();
  }
  // ---------------------------------------------------------------- larger and larger
  private swell(by: number, tell = true) { if (this.leaving && by < 3) return; this.pending += by; if (tell && Math.abs(by) > 0.15) this.emit({ type: 'swell', pos: { ...this.view.head.pos }, by }); }
  /** you grow, so the world shrinks round you */
  private shrink(real: number) {
    const v = this.view, h = v.head.pos, most = real * (this.leaving ? GROW.leave : GROW.rate), g = clamp(this.pending, -most, most); if (!g) return; this.pending -= g; this.grew = Math.max(0, this.grew + g); const f = 2 ** -g, to = (p: Vec) => { p.x = h.x + (p.x - h.x) * f; p.y = h.y + (p.y - h.y) * f; };
    for (const b of v.bodies) if (!b.gift) { to(b.pos); const z = b.size; b.size *= f; if (g < 0) { /* smaller again: dust stays dust, and only giants are giants, or a touch would fill the sky */ const top = z < GROW.small ? GROW.small - 0.02 : b.kind === 'heavy' ? 4.4 : GROW.large - 0.1; b.size = Math.max(z, Math.min(b.size, top)); const r = SIZE[b.kind] * b.size + 1.2; b.pos.x = clamp(b.pos.x, -FIELD.x - r, FIELD.x + r); b.pos.y = clamp(b.pos.y, -FIELD.y - r, FIELD.y + r); } } for (const p of this.path) to(p); for (const l of v.loose) to(l.pos); for (const o of v.sparks) to(o.pos); for (const o of v.stars) to(o.pos); for (const o of v.hollows) { to(o.c); o.r *= f; for (const p of o.poly) to(p); }
    for (const b of [...v.bodies]) if (!b.gift && b.falling < 0 && b.size < 0.17) { v.bodies.splice(v.bodies.indexOf(b), 1); this.minds.delete(b.id); } if (v.act < LAST) v.scale = v.act + (this.leaving ? 1 - 0.02 * clamp(this.pending / 4) : 0.98 * clamp(this.grew / GROW.act[v.act]!));
  }
  private grown(act: number, wait: number) { this.say(`You are ${SCALES[act]!.name}.`, 2.6, wait); }
  /** dust, your equals, and giants: they keep coming until you have outgrown them */
  private breed(dt: number) {
    const v = this.view; if (this.leaving || v.choosing || v.act >= LAST || this.rest >= 0 || (this.breedIn -= dt) > 0) return; if (this.grew >= GROW.act[v.act]!) { this.leaving = true; this.pending = 0; this.swell(4.6); this.lines = []; if (v.act + 1 < LAST) this.grown(v.act + 1, 4.6 / GROW.leave); for (const l of v.loose) l.life = Math.min(l.life, 0.2); return; }
    let small = 0, mid = 0, large = 0; for (const b of v.bodies) { if (b.falling >= 0) continue; if (b.size < GROW.small) small++; else if (b.size < GROW.large) mid++; else large++; } const a = v.act, part = clamp(this.grew / GROW.act[a]!), t = v.phaseT - (a > this.startAt ? GROW.settle : 0), r = this.rnd(); if (part > (this.thirds + 1) / 3 && this.thirds < 2) { this.thirds++; this.mend(); if (this.thirds === 1) this.surround(GROW.ring[a]!); } let kind: Kind = 'kin', size = 0;
    if (t > 0 && mid < (t < 7 ? 3 : 3.6 + 1.8 * part) + a * 1.2) { size = 0.8 + r * 0.55; if (part > GROW.sharp[a]! && this.rnd() < 0.16) { kind = 'swift'; this.once('The sharp ones aim at your line.', 3.4, 0.4); } } else if (large < (part < GIANT.second[a]! ? 1 : 2) && part >= GIANT.from[a]! && t > 4) { kind = 'heavy'; size = 2.3 + r * (1.2 + a * 0.25); } else if (small < 5 + a) size = 0.3 + r * 0.24; this.breedIn = size ? 0.22 : 0.4; if (!size) return;
    const R = SIZE[kind] * size, h = v.head.pos; let p = { x: 0, y: 0 }; for (let i = 0; i < 14; i++) { const q = this.rnd() * 2 - 1, e = this.rnd(); p = e < 0.32 ? { x: -FIELD.x - 0.3 - R, y: q * FIELD.y } : e < 0.64 ? { x: FIELD.x + 0.3 + R, y: q * FIELD.y } : { x: q * FIELD.x, y: (e < 0.82 ? 1 : -1) * (FIELD.y + 0.3 + R) }; if (dist(p, h) > 4.5 + R) break; }
    if (size < GROW.small) { p = { x: (this.rnd() * 2 - 1) * FIELD.x, y: (this.rnd() * 2 - 1) * FIELD.y }; } const b = this.add(kind, p.x, p.y); b.size = size; if (kind === 'heavy') { b.worth = 9; this.once('Too large. Not for long.', 2.8, 1); } this.emit({ type: 'spawn', pos: { ...b.pos }, kind });
  }
  /** 'scale', last act: the only one left */
  private largest() { const b = this.add('heavy', 0, 0); b.size = 4.4; b.worth = 30; }
  /** a light comes back */
  private mend() { const v = this.view; if (v.lives < v.most) { v.lives++; this.emit({ type: 'heal', pos: { ...v.head.pos }, lives: v.lives }); } }
  /** they all come at once, slowly, from every side */
  private surround(n: number) {
    const h = this.view.head.pos, a0 = this.rnd() * 6.28; if (!n) return; this.once('They are all round you.', 2.2, 0.2);
    for (let i = 0; i < n; i++) { const q = a0 + (i / n) * 6.2832, b = this.add('kin', clamp(h.x * 0.5 + Math.cos(q) * 6.6, -FIELD.x, FIELD.x), clamp(h.y * 0.5 + Math.sin(q) * 4.7, -FIELD.y, FIELD.y)), m = this.minds.get(b.id)!; b.size = 0.9 + 0.2 * this.rnd(); m.pace = 0.42; m.flank = 0; this.emit({ type: 'spawn', pos: { ...b.pos }, kind: 'kin' }); }
  }
  /** a giant aims, hurls itself over your line, and lies dazed; true while it does */
  private loom(b: Body, m: Mind, dt: number): boolean {
    const v = this.view, h = v.head.pos, a = v.act, at = () => { const l = dist(h, b.pos) || 1; b.aim.x = (h.x - b.pos.x) / l; b.aim.y = (h.y - b.pos.y) / l; }; if (b.stun > 0) { b.tell = 0; b.dart = false; return false; }
    if (b.dart) {
      m.timer -= dt; b.vel.x = b.aim.x * GIANT.speed; b.vel.y = b.aim.y * GIANT.speed; b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; const R = this.big(b), i = m.lastCut ? -1 : v.line.findIndex((p, k) => k > 8 && dist(p, b.pos) < R * 0.8), held = i > 0 && this.has('hold'); if (i > 0 && !held) { m.lastCut = 1; this.cut(i); }
      if (m.timer > 0 && !held && Math.abs(b.pos.x) < FIELD.x - 0.5 && Math.abs(b.pos.y) < FIELD.y - 0.5) return true;
      b.dart = false; b.vel.x *= 0.2; b.vel.y *= 0.2; if (!held && m.at < 1 && this.rnd() < GIANT.twice[a]!) { m.at = 1; b.tell = 0.3; at(); this.emit({ type: 'tell', pos: { ...b.pos } }); return true; } m.at = 0; b.stun = GIANT.daze; m.timer = GIANT.rest[a]! * (0.8 + 0.4 * this.rnd()); this.shed(b); this.once('Dazed. Go round it now.', 2.6); return true;
    }
    if (b.tell > 0) { b.tell = Math.min(1, b.tell + dt / GIANT.tell[a]!); if (b.tell < 0.62) at(); const f = Math.exp(-dt * 6); b.vel.x *= f; b.vel.y *= f; b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; if (b.tell >= 1) { b.tell = 0; b.dart = true; m.timer = GIANT.time; m.lastCut = 0; this.emit({ type: 'dart', pos: { ...b.pos } }); } return true; }
    if ((m.timer -= dt) > 0 || this.leaving || b.born < 1 || v.safe > 0 || Math.abs(b.pos.x) > FIELD.x || Math.abs(b.pos.y) > FIELD.y || v.bodies.some((o) => o !== b && o.kind === 'heavy' && (o.tell > 0 || o.dart))) return false;
    b.tell = 0.01; m.at = 0; at(); this.emit({ type: 'tell', pos: { ...b.pos } }); this.once('It aims at you. Step aside.', 2.6); return true;
  }
  /** smaller ones come off a giant where it lands: from a star they are sharp */
  private shed(b: Body) {
    const v = this.view, n = GIANT.shed[v.act]!; if (!n || v.bodies.filter((o) => o.falling < 0 && o.size >= GROW.small && o.size < GROW.large).length > 6 + v.act) return; const a0 = this.rnd() * 6.28, R = this.big(b);
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.2832, x = Math.cos(a), y = Math.sin(a), kind: Kind = v.act === 3 && !i ? 'swift' : 'kin', o = this.add(kind, clamp(b.pos.x + x * R, -FIELD.x, FIELD.x), clamp(b.pos.y + y * R, -FIELD.y, FIELD.y)); o.size = 0.85 + 0.3 * this.rnd(); o.hue = b.hue; o.vel.x = x * 6; o.vel.y = y * 6; o.stun = 0.6; this.emit({ type: 'spawn', pos: { ...o.pos }, kind }); }
    b.size = Math.max(GROW.large + 0.05, b.size * 0.92);
  }
  private hunt(b: Body, dt: number) {
    const v0 = this.view;
    if (b.kind === 'other') { this.think(b, dt); this.keep(b, dt); if (!this.rivals.get(b.id)?.calm) this.fence(b, this.minds.get(b.id)!, dt); return; }
    if (v0.tile) { const mate = b.mate >= 0 && b.mate < b.id ? v0.bodies.find((q) => q.id === b.mate) : undefined; this.wrap(b.pos, mate ? mate.pos : v0.head.pos); }
    const v = v0, m = this.minds.get(b.id)!, at = this.side(b.pos), h = at > 0 ? v.head.pos : { x: -v.head.pos.x, y: -v.head.pos.y }, dx = h.x - b.pos.x, dy = h.y - b.pos.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d; let sp = this.acts[v.act]!.speed * m.pace * (1 + 0.3 * clamp((this.waveT - 8) / 20) + 2 * clamp((this.waveT - 22) / 30)), ac = 11, ax = 0, ay = 0;
    if (b.gift) { b.pos.y += Math.sin(v.time * 1.4 + b.id) * 0.0012; return; }
    if (v.will) { this.pull(b, m, dt); return; }
    if (v.twist === 'scale') { if (v.act >= LAST) return; if (b.size < GROW.small) { b.vel.x = Math.cos(b.id * 2.4 + v.time * 0.3) * 0.35; b.vel.y = Math.sin(b.id * 1.7 + v.time * 0.24) * 0.35; b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; this.keep(b, dt); return; } if (b.size > GROW.large) { if (this.loom(b, m, dt)) return; sp *= 0.8; } else if (b.kind === 'heavy') { b.tell = 0; b.dart = false; } }
    if (b.kind === 'sleeper') { b.pos.x += Math.cos(v.time * 0.5) * 0.12 * dt; b.pos.y += Math.sin(v.time * 0.7) * 0.12 * dt; return; }
    if (b.stun > 0) { b.stun -= dt; const f = Math.exp(-dt * 3.4); b.vel.x *= f; b.vel.y *= f; }
    else {
      const wide = clamp((d - 1.4) / 4), side = m.flank * 0.8 * wide, afraid = v.blaze > 0.2 && !b.dart && d < 5 && b.size <= GROW.large; ax = ux - uy * side; ay = uy + ux * side; if (this.twin && b.kind !== 'swift' && (m.flank < 0.55 || b.mate >= 0) && d > (Math.hypot(b.pos.x, b.pos.y) > 3.6 ? 1.2 : MIRROR.near) + 8 * clamp((this.waveT - MIRROR.late) / 10)) { const e = this.nook(b.id), x = e.x - b.pos.x, y = e.y - b.pos.y, l = Math.max(0.6, Math.hypot(x, y)); ax = x / l; ay = y / l; } if (afraid) { ax = -ux; ay = -uy; sp *= 0.6; b.tell = 0; }
      if (b.kind === 'heavy') { sp *= 0.62; ac = 4; }
      if (b.kind === 'swift') {
        m.timer -= dt;
        if (b.dart) { if (m.timer <= 0 || (!v.tile && m.timer < 0.45 && (Math.abs(b.pos.x) > FIELD.x - 0.4 || Math.abs(b.pos.y) > FIELD.y - 0.4))) { b.dart = false; b.vel.x *= 0.25; b.vel.y *= 0.25; b.stun = 2; m.timer = 2.2 + this.rnd() * 1.2; } else { const ox = b.pos.x, oy = b.pos.y; b.vel.x = b.aim.x * 15; b.vel.y = b.aim.y * 15; b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; if (m.lastCut === 0) this.slash({ x: ox, y: oy }, b.pos, m); if (this.off(b)) { b.dart = false; b.vel.x = b.vel.y = 0; b.stun = 2.6; m.timer = 2.6; } return; } } // lured into the dark sun: dazed
        else if (b.tell > 0) { const q = v.line[Math.floor(v.line.length * m.at)], t = q ? { x: q.x * at, y: q.y * at } : h; b.tell = Math.min(1, b.tell + dt / 0.85); if (b.tell < 0.6) { const l = dist(t, b.pos) || 1; b.aim.x = (t.x - b.pos.x) / l; b.aim.y = (t.y - b.pos.y) / l; } sp = 0; ac = 16; if (b.tell >= 1) { b.tell = 0; b.dart = true; m.timer = 0.55; m.lastCut = 0; this.emit({ type: 'dart', pos: { ...b.pos } }); return; } }
        else { if (d < 3.4) { ax -= ux * 1.7; ay -= uy * 1.7; } if (m.timer <= 0 && !afraid && b.born >= 1 && v.lineLen > 3.5 && (v.tile || Math.abs(b.pos.x) < FIELD.x)) { b.tell = 0.01; m.at = 0.3 + this.rnd() * 0.45; this.emit({ type: 'tell', pos: { ...b.pos } }); } }
      }
      for (const o of v.bodies) { if (o === b || o.falling >= 0) continue; const ox = b.pos.x - o.pos.x, oy = b.pos.y - o.pos.y, q = Math.hypot(ox, oy) || 0.01, w = this.big(b) + this.big(o) + 0.16; if (q < w) { const f = (1 - q / w) * 3; ax += (ox / q) * f; ay += (oy / q) * f; } }
      if (b.mate >= 0) { const o = v.bodies.find((q) => q.id === b.mate); if (o) { const ox = o.pos.x - b.pos.x, oy = o.pos.y - b.pos.y, q = Math.hypot(ox, oy) || 1, f = q > 2.6 ? 1.6 : q < 1.3 ? -0.8 : 0; ax += (ox / q) * f; ay += (oy / q) * f; } }
      const l = Math.max(1, Math.hypot(ax, ay)), ex = (ax / l) * sp - b.vel.x, ey = (ay / l) * sp - b.vel.y, e = Math.hypot(ex, ey), s = Math.min(1, (ac * dt) / (e || 1)); b.vel.x += ex * s; b.vel.y += ey * s;
    }
    if (m.stuck > 0) { m.stuck -= dt; b.vel.x = b.vel.y = 0; }
    if (v.well && !b.gift) { const g = this.draws(b.pos), w = v.well; b.pos.x += (g.x * 0.5 - g.y * 0.7) * dt; b.pos.y += (g.y * 0.5 + g.x * 0.7) * dt; } // they swing round it, never in
    b.pos.x += b.vel.x * dt; b.pos.y += b.vel.y * dt; this.keep(b, dt); this.fence(b, m, dt); this.off(b);
  }
  /** nobody crosses the line you have drawn; the heavy ones lean on it until it gives */
  private fence(b: Body, m: Mind, dt: number) {
    if (this.twin) { // two lines: the nearer one holds it
      let near = 1e9, turn = false; for (let i = 4; i < this.view.line.length; i++) { const p = this.view.line[i]!, a = Math.hypot(b.pos.x - p.x, b.pos.y - p.y), c = Math.hypot(b.pos.x + p.x, b.pos.y + p.y); if (a < near) { near = a; turn = false; } if (c < near) { near = c; turn = true; } }
      if (turn) { b.pos.x *= -1; b.pos.y *= -1; this.wall(b, m, dt); b.pos.x *= -1; b.pos.y *= -1; return; }
    }
    this.wall(b, m, dt);
  }
  private wall(b: Body, m: Mind, dt: number) {
    const L = this.view.line, w = this.big(b) + 0.05, B = this.box; let best = w, at = -1, way = this.ways[0]!; for (const q of this.ways) { const bx = b.pos.x + q.x, by = b.pos.y + q.y; if (bx < B.x0 - w || bx > B.x1 + w || by < B.y0 - w || by > B.y1 + w) continue; for (let i = 4; i < L.length; i++) { const p = L[i]!, x = bx - p.x; if (x > w || x < -w) continue; const y = by - p.y, d = Math.hypot(x, y); if (d < best) { best = d; at = i; way = q; } } }
    if (at < 0) { b.lean = Math.max(0, b.lean - dt * 2); m.prick = Math.max(0, m.prick - dt); return; }
    const p = way.x || way.y ? { x: L[at]!.x - way.x, y: L[at]!.y - way.y } : L[at]!, d = best || 0.01; b.pos.x = p.x + ((b.pos.x - p.x) / d) * w; b.pos.y = p.y + ((b.pos.y - p.y) / d) * w; if (!this.view.tile && b.born >= 1 && (Math.abs(b.pos.x) > FIELD.x - 0.3 || Math.abs(b.pos.y) > FIELD.y - 0.3)) { b.pos.x = clamp(2 * p.x - b.pos.x, -FIELD.x + 0.3, FIELD.x - 0.3); b.pos.y = clamp(2 * p.y - b.pos.y, -FIELD.y + 0.3, FIELD.y - 0.3); } // never pushed out over the edge: it slips under the line
    if (this.has('hold')) m.stuck = 0.5;
    if (this.has('thorn') && b.born >= 1 && (m.prick += dt) > 0.75) { this.emit({ type: 'thorn', pos: { ...p }, hue: b.hue }); this.grasp(b); return; }
    if (b.kind === 'heavy' && !this.has('hold')) { b.lean += dt / 1.3; if (b.lean >= 1) { b.lean = 0; this.cut(at); } } else b.lean = Math.min(0.5, b.lean + dt * 3);
  }
  /** nobody hides at the edge, where you could not go round them; but at the edge you are not safe either */
  /** your line lies round the dark sun, never across it */
  private rim(w: { pos: Vec; r: number }) {
    const P = this.path, e = w.r + 0.08, c = w.pos; for (const p of P) { const x = p.x - c.x, y = p.y - c.y, q = Math.hypot(x, y) || 0.01; if (q < e) { p.x = c.x + (x / q) * e; p.y = c.y + (y / q) * e; } }
    for (let i = P.length - 2; i >= 0; i--) { const a = P[i]!, b = P[i + 1]!; if (dist(a, b) < 0.3 || dist(a, c) > e + 0.3 || dist(b, c) > e + 0.3) continue; const s = Math.atan2(a.y - c.y, a.x - c.x); let d = Math.atan2(b.y - c.y, b.x - c.x) - s; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; const n = Math.floor((Math.abs(d) * e) / 0.15); if (n > 1) P.splice(i + 1, 0, ...Array.from({ length: n - 1 }, (_, k) => ({ x: c.x + Math.cos(s + (d * (k + 1)) / n) * e, y: c.y + Math.sin(s + (d * (k + 1)) / n) * e }))); }
  }
  /** out of the dark sun; true if it was in */
  private off(b: Body) { const w = this.view.well; if (!w || b.gift) return false; const x = b.pos.x - w.pos.x, y = b.pos.y - w.pos.y, q = Math.hypot(x, y) || 1, e = w.r + this.big(b) + 0.1; if (q >= e) return false; b.pos.x = w.pos.x + (x / q) * e; b.pos.y = w.pos.y + (y / q) * e; return true; }
  private keep(b: Body, dt: number) { if (b.born < 1 || this.view.tile) return; const h = this.view.head.pos, near = (q: number, w: number, F: number) => F - ((this.twin || q * w > 0) && Math.abs(q) > F - 1.3 ? 0.1 : 0.8), X = near(h.x, b.pos.x, FIELD.x), Y = near(h.y, b.pos.y, FIELD.y), k = 1 - Math.exp(-dt * 9); if (Math.abs(b.pos.x) > X) b.pos.x += (Math.sign(b.pos.x) * X - b.pos.x) * k; if (Math.abs(b.pos.y) > Y) b.pos.y += (Math.sign(b.pos.y) * Y - b.pos.y) * k; b.pos.x = clamp(b.pos.x, -FIELD.x - 0.3, FIELD.x + 0.3); b.pos.y = clamp(b.pos.y, -FIELD.y - 0.3, FIELD.y + 0.3); }
  private slash(a: Vec, b: Vec, m: Mind, flip = false) { const L = this.view.line; for (const w of this.ways) for (let i = 6; i < L.length - 1; i++) if (crosses(w.x || w.y ? { x: a.x + w.x, y: a.y + w.y } : a, w.x || w.y ? { x: b.x + w.x, y: b.y + w.y } : b, L[i]!, L[i + 1]!)) { m.lastCut = 1; this.cut(i, flip); return; } if (this.twin && !flip) this.slash({ x: -a.x, y: -a.y }, { x: -b.x, y: -b.y }, m, true); }
  private cut(i: number, flip = false) {
    const v = this.view, at = flip ? { x: -v.line[i]!.x, y: -v.line[i]!.y } : { ...v.line[i]! }, keep = Math.floor((i * FEEL.step) / this.space()); this.path.length = Math.min(this.path.length, i); const lost = keep < v.beads.length ? this.scatter(keep, 2.2, 4) : 0;
    v.chord.fly = -1; this.emit({ type: 'cut', pos: at, lost }); this.count();
  }
  /** all beads beyond the first `keep` fly off, in at most `most` pieces */
  private scatter(keep: number, sp: number, most: number): number {
    const v = this.view, had = v.beads.length, off = v.beads.splice(keep), far = Math.round((this.extra * off.length) / Math.max(1, had)), all = off.length + far, k = Math.min(most, off.length), a0 = this.rnd() * 6.28; this.extra -= far; this.ease.length = v.beads.length;
    for (let i = 0; i < k; i++) { const q = off[Math.floor(((i + 0.5) * off.length) / k)]!, w = this.twin && i % 2 ? -1 : 1 /* half of them from the twin's line */, a = a0 + (i / k) * 6.2832 + (this.rnd() - 0.5) * 0.6, f = sp * (0.75 + this.rnd() * 0.5); v.loose.push({ id: this.ids++, pos: { x: q.pos.x * w, y: q.pos.y * w }, vel: { x: Math.cos(a) * f, y: Math.sin(a) * f }, hue: q.hue, life: 1, n: Math.floor((all * (i + 1)) / k) - Math.floor((all * i) / k) }); }
    return all;
  }
  /** one becomes you without a loop */
  private grasp(b: Body, more = 0, quiet = false) {
    if (b.kind === 'other' && this.unring(b)) return; if (b.kind === 'other') this.gone(b.id);
    const v = this.view, i = v.bodies.indexOf(b); if (i < 0) return; v.bodies.splice(i, 1); this.minds.delete(b.id); for (const o of v.bodies) if (o.mate === b.id) o.mate = -1; for (let k = 0; k < b.worth + more; k++) this.bead(b.pos, b.hue); this.fill(b.kind === 'heavy' ? 4 : 1); this.lull(CALM.touch);
    if (!quiet) this.emit({ type: 'catch', pos: { ...b.pos }, at: { ...b.pos }, n: 1, hue: b.hue, kind: b.kind });
  }
  private fill(n: number) { const v = this.view; if (v.act < 2 || v.full >= 1 || v.will || this.twin) return; v.full = Math.min(1, v.full + n / FEEL.fill); if (v.full >= 1) { this.emit({ type: 'full' }); this.once('Full. Click with nobody inside, and everyone outside is you.', 4.5); } }
  private ignite(n: number, pos: Vec, least = 0) {
    const v = this.view, B = FEEL.blaze, sun = this.has('sun'); if ((n < B.from - (sun ? 1 : 0) && !least) || v.act >= LAST) return; const t = Math.max(least, Math.min(B.most, B.base + B.per * n) * (sun ? 1.6 : 1)) * (v.will ? 0.6 : 1); if (v.blaze <= 0) this.burned = 0; if (t <= v.blaze) return; v.blaze = v.blazeOf = t; this.emit({ type: 'blaze', pos: { ...pos }, time: t }); this.once(v.will ? 'It is burning. Keep away.' : 'You are burning. Touch them.', 2.6);
  }
  private shock(p: Vec, reach: number, k: number, stun: number) { for (const b of this.view.bodies) { if (b.falling >= 0 || b.gift) continue; const dx = b.pos.x - p.x, dy = b.pos.y - p.y, d = Math.hypot(dx, dy) || 1; if (d < reach) { const f = k * (1.15 - d / reach); b.vel.x = (dx / d) * f; b.vel.y = (dy / d) * f; b.stun = Math.max(b.stun, stun); b.tell = 0; b.dart = false; } } }

  // ---------------------------------------------------------------- the line
  private count() { const v = this.view, n = v.beads.length + this.extra; v.you = v.will && v.phase !== 'title' ? v.bodies.reduce((q, b) => q + (b.falling < 0 ? 1 : 0), 0) : 1 + n; v.top = Math.max(v.top, v.you); v.reach = this.twin ? Math.min(MIRROR.most, MIRROR.reach + MIRROR.perBead * n) : Math.min(FEEL.most, FEEL.reach + FEEL.perBead * n) * (this.has('long') ? 1.4 : 1) + (this.learning && v.phase === 'play' ? 2 : 0) + (v.act >= LAST && v.phase === 'play' ? 5 : 0); if (v.twist === 'scale' && v.act >= LAST) v.reach = Math.max(v.reach, 40); /* it is large: a wide circle round it must close too */ }
  private bead(p: Vec, hue: number) { const v = this.view; if (v.beads.length >= 90) this.extra++; else { v.beads.push({ pos: { ...p }, hue, age: 0 }); this.ease.push(0); } this.count(); }
  private space() { const v = this.view; return Math.min(FEEL.spacing, Math.max(0.02, (v.lineLen - 0.25) / Math.max(1, v.beads.length))); }
  private draw() { // the line as it is now, exactly as long as it may be
    const v = this.view, L = v.line, P = this.path, h = v.head.pos; let n = 0, len = 0; const put = (x: number, y: number) => { const q = L[n]; if (q) { q.x = x; q.y = y; } else L.push({ x, y }); n++; }; put(h.x, h.y); let px = h.x, py = h.y;
    for (let i = 0; i < P.length; i++) { const p = P[i]!, d = Math.hypot(p.x - px, p.y - py); if (len + d > v.reach) { const k = (v.reach - len) / (d || 1); put(px + (p.x - px) * k, py + (p.y - py) * k); len = v.reach; P.length = Math.min(P.length, i + 2); break; } put(p.x, p.y); len += d; px = p.x; py = p.y; }
    L.length = n; v.lineLen = len; if (v.tile) { const B = this.box; B.x0 = B.y0 = 1e9; B.x1 = B.y1 = -1e9; for (const q of L) { B.x0 = Math.min(B.x0, q.x); B.x1 = Math.max(B.x1, q.x); B.y0 = Math.min(B.y0, q.y); B.y1 = Math.max(B.y1, q.y); } }
  }
  private seat(dt: number) { // beads on their places
    const v = this.view, L = v.line, s = this.space(); let i = 0, len = 0; for (let k = 0; k < v.beads.length; k++) {
      const want = (k + 1) * s; while (i < L.length - 2) { const d = dist(L[i]!, L[i + 1]!); if (len + d >= want) break; len += d; i++; } const a = L[i]!, b = L[Math.min(i + 1, L.length - 1)]!, d = dist(a, b) || 1, f = clamp((want - len) / d), x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f, q = v.beads[k]!;
      q.age += dt; const e = (this.ease[k] = Math.min(1, this.ease[k]! + dt * 1.8)), g = e >= 1 ? 1 : 1 - Math.exp(-dt * (5 + 70 * e * e)); q.pos.x += (x - q.pos.x) * g; q.pos.y += (y - q.pos.y) * g;
    }
  }
  /** 'mirror': your line up to its i-th point, and its image: one closed shape round the middle */
  private whole(i: number) { const p = this.view.line.slice(0, i + 1).map((q) => ({ x: q.x, y: q.y })); return [...p, ...this.mirror(p)]; }
  /** 'mirror': has your head reached the twin's line? What you flew since the opposite place is one half, its image the other. */
  private meets(from: Vec): boolean {
    const v = this.view, L = v.line, h = v.head.pos; if (Math.hypot(h.x, h.y) < MIRROR.clear) return false; let len = 0; for (let i = 1; i < L.length; i++) {
      const b = L[i]!, n = L[i + 1]; if (Math.hypot(b.x, b.y) < MIRROR.clear) return false; len += dist(L[i - 1]!, b); if (len < MIRROR.long) continue;
      if (Math.hypot(b.x + h.x, b.y + h.y) >= FEEL.kind && !(n && crosses(from, h, { x: -b.x, y: -b.y }, { x: -n.x, y: -n.y }))) continue; const poly = this.whole(i); if (!inside({ x: 0, y: 0 }, poly) || !this.holds(poly)) continue;
      this.path = this.mirror(this.path.slice(i)); /* what is left of the twin's line now hangs behind you, and yours behind the twin */ this.draw(); this.close(poly, false, false, true); return true;
    }
    return false;
  }
  /** the same, not yet there: how far is it? */
  private nearly() {
    const v = this.view, L = v.line, h = v.head.pos; v.join = null; if (!this.twin || v.chord.fly >= 0 || Math.hypot(h.x, h.y) < MIRROR.clear) return; let len = 0, at = -1, gap = MIRROR.show; for (let i = 1; i < L.length; i++) { const b = L[i]!; if (Math.hypot(b.x, b.y) < MIRROR.clear) break; len += dist(L[i - 1]!, b); if (len < MIRROR.long) continue; const d = Math.hypot(b.x + h.x, b.y + h.y); if (d < gap) { gap = d; at = i; } }
    if (at < 0) return; const poly = this.whole(at); if (inside({ x: 0, y: 0 }, poly)) v.join = { at: { x: -L[at]!.x, y: -L[at]!.y }, gap, count: this.taken([poly]).length };
  }
  private crossing(from: Vec) { // have you come back to yourself? Round the dark sun, which draws your line in, close by is enough
    if (this.twin && this.meets(from)) return; const v = this.view, L = v.line, h = v.head.pos; let s = 0, len = 0; for (let i = 1; i < L.length; i++) {
      const a = L[i - 1]!, b = L[i]!; s += a.x * b.y - b.x * a.y; len += dist(a, b); if (len < 1.5) continue; const gap = Math.hypot(b.x - h.x, b.y - h.y), ring = !!v.well && len > v.well.r * 5 && gap < 0.75 + 0.45 * this.sway, near = ring || (len > 2.2 && gap < (v.act === LAST ? (v.twist === 'other' || v.will || v.twist === 'scale' ? 0.35 : 0.17) : this.learning ? FEEL.kind * 1.5 : FEEL.kind)); if (!near && !(i + 1 < L.length && crosses(from, h, b, L[i + 1]!))) continue;
      if (Math.abs(s + b.x * h.y - h.x * b.y) / 2 < FEEL.least) continue; const poly = L.slice(0, i + 1).map((q) => ({ x: q.x, y: q.y })); if (ring && gap >= FEEL.kind && !inside(v.well!.pos, poly)) continue; if (v.act !== LAST ? !this.holds(poly) : !this.final(poly)) continue; this.path.splice(0, i); this.close(poly, false); return;
    }
    if (v.tile) this.meet(from);
  }
  /** where the sky repeats: have you flown once round the world and met yourself? Everybody close to that line falls. */
  private meet(from: Vec) {
    const v = this.view, L = v.line, h = v.head.pos; if (v.choosing || this.rest >= 0) return; let len = 0; for (let i = 1; i < L.length - 1; i++) {
      len += dist(L[i - 1]!, L[i]!); if (len < 6) continue; for (const w of this.ways) { if (!w.x && !w.y) continue; const b = { x: L[i]!.x + w.x, y: L[i]!.y + w.y }; if (Math.hypot(b.x - h.x, b.y - h.y) > 0.3 && !crosses(from, h, b, { x: L[i + 1]!.x + w.x, y: L[i + 1]!.y + w.y })) continue;
        const line = L.slice(0, i + 1).map((q) => ({ x: q.x, y: q.y })), wide = 0.95, near = (p: Vec) => this.ways.some((q) => line.some((o) => Math.abs(p.x + q.x - o.x) < wide && Math.hypot(p.x + q.x - o.x, p.y + q.y - o.y) < wide));
        if (v.act >= LAST) { this.emit({ type: 'round', pos: { ...h }, way: { ...w }, line: thin(line, 96) }); this.lines = []; v.one = 1e-4; v.hint = null; this.emit({ type: 'last', pos: { ...h } }); return; }
        let set = v.bodies.filter((q) => q.falling < 0 && q.born > 0.25 && near(q.pos)); set = set.filter((q) => q.mate < 0 || set.some((o) => o.id === q.mate) || !v.bodies.some((o) => o.id === q.mate && o.falling < 0)); if (!set.length) return;
        const side = (k: number) => line.filter((_, j) => j % 3 === 0).map((q, j, A) => { const a = A[Math.max(0, j - 1)]!, c = A[Math.min(A.length - 1, j + 1)]!, l = dist(a, c) || 1; return { x: q.x - ((c.y - a.y) / l) * wide * k, y: q.y + ((c.x - a.x) / l) * wide * k }; });
        this.emit({ type: 'round', pos: { ...h }, way: { ...w }, line: thin(line, 96) }); this.once('You went round the world.', 2.8, 0.2); for (const l of [...v.loose]) if (near(l.pos)) this.pick(l); this.path = []; this.hollow([...side(1), ...side(-1).reverse()], set, false, false); return; }
    }
  }
  /** the last loop of a level: round nobody, round the well, round the Other */
  private final(poly: Vec[]) { const v = this.view; if (v.twist === 'edge' || v.twist === 'still' || Math.abs(area(poly)) <= 1.2) return false; if (v.twist === 'well') return !!v.well && inside(v.well.pos, poly); if (v.will) { const all = v.bodies.filter((b) => b.falling < 0); return all.length > 0 && !this.queue.length && all.every((b) => inside(b.pos, poly)); } if (v.twist === 'scale') return v.bodies.some((b) => inside(b.pos, poly)); if (v.twist === 'other' && this.rivals.size) return v.bodies.some((b) => b.kind === 'other' && inside(b.pos, poly)); return true; }
  private save(c: Vec, n: number) { const v = this.view; v.breath = 0; v.lives = 1; this.phase('play'); v.safe = 1.6; this.lines = []; this.emit({ type: 'saved', pos: { ...c } }); this.shock(c, 5, 8, 0.9); this.ignite(n, v.head.pos, 2); }
  /** every loop is there twice: the gift 'elsewhere', or 'mirror' */
  private get twice() { return (this.twin || this.has('elsewhere')) && !this.view.choosing; }
  /** a line across itself with nobody inside is not a loop */
  private holds(poly: Vec[]) { const v = this.view, polys = this.twice ? [poly, this.mirror(poly)] : [poly]; return v.loose.some((l) => l.life < 0.9 && polys.some((p) => this.within(l.pos, p))) || this.taken(polys).length > 0; }
  private taken(polys: Vec[][], also?: Set<number>): Body[] {
    const v = this.view, set = v.bodies.filter((b) => b.falling < 0 && b.born > 0.25 && (also?.has(b.id) || polys.some((p) => this.within(b.pos, p))));
    if (this.has('kindle')) for (let i = 0; i < set.length; i++) { if (set[i]!.gift) continue; for (const o of v.bodies) if (!o.gift && o.falling < 0 && !set.includes(o) && dist(o.pos, set[i]!.pos) < 1.5) set.push(o); }
    return set.filter((b) => b.mate < 0 || set.some((o) => o.id === b.mate) || !v.bodies.some((o) => o.id === b.mate && o.falling < 0));
  }
  private mirror(p: Vec[]) { return p.map((q) => ({ x: -q.x, y: -q.y })); }
  /** a loop is closed: who is in it falls */
  private close(poly: Vec[], clicked: boolean, ghost = false, joined = false) {
    const v = this.view, twin = this.twice && !ghost && !joined, polys = twin ? [poly, this.mirror(poly)] : [poly]; for (let k = 0; k < this.ease.length; k++) this.ease[k] = 0;
    if (v.act === LAST) { if (!ghost && this.final(poly)) { const o = v.bodies.find((b) => b.kind === 'other'); if (o) this.grasp(o); this.hollow(poly, v.will || v.twist === 'scale' ? v.bodies.filter((b) => b.falling < 0) : [], false, false); if (v.twist === 'scale') this.leaving = true; this.lines = []; v.one = 1e-4; v.hint = null; this.emit({ type: 'last', pos: centre(poly) }); } return; }
    let set = this.taken(polys, clicked ? this.snapped : undefined); const gift = set.find((b) => b.gift); if (gift) { this.take(gift); set = [gift]; } const all = set.length; set = set.filter((b) => b.kind !== 'other' || !this.unring(b));
    for (const l of [...v.loose]) if (polys.some((p) => this.within(l.pos, p))) this.pick(l);
    for (const b of v.bodies) if (b.mate >= 0 && !set.includes(b) && b.falling < 0 && polys.some((p) => this.within(b.pos, p)) && v.time - this.pairAt > 0.8) { const o = v.bodies.find((q) => q.id === b.mate); if (o) { this.pairAt = v.time; this.emit({ type: 'pair', a: { ...b.pos }, b: { ...o.pos } }); } }
    if (!set.length && all) { this.hollow(poly, [], false, ghost); return; }
    if (!set.length) {
      const rest = v.bodies.filter((b) => b.falling < 0 && !b.gift); if (v.full >= 1 && rest.length && !ghost) { v.full = 0; const most = rest.filter((b) => b.kind !== 'other' || !this.unring(b)); this.hollow(poly, most, true, false); this.once('There is no outside.', 2.6, 0.9); this.hush = 0.2; this.empty = 0; return; }
      if (!ghost) { this.hollow(poly, [], false, false); if (twin && this.twin) this.hollow(polys[1]!, [], false, false); if (clicked) { v.chord.wait = v.phase === 'down' ? 0.5 : 0; this.empty++; } } return;
    }
    this.empty = 0; const own = twin ? set.filter((b) => this.within(b.pos, poly) || !this.within(b.pos, polys[1]!)) : set, other = set.filter((b) => !own.includes(b)); if (own.length || this.twin) this.hollow(poly, own, false, ghost, 0, joined); if (other.length || (twin && this.twin)) this.hollow(polys[1]!, other, false, !this.twin); if (joined) v.hint = null;
    if (this.has('echo') && !ghost && !gift) this.echoes.push({ t: 0.5, poly: grown(poly, centre(poly), 1.45) });
  }
  private hollow(poly: Vec[], set: Body[], out: boolean, ghost: boolean, theirs = 0, joined = false) {
    const v = this.view, h: Hollow = { id: this.ids++, poly: thin(poly, 96), c: centre(poly), r: Math.sqrt(Math.abs(area(poly)) / Math.PI), age: 0, life: set.length ? (out ? 1.05 : 0.24 + 0.022 * set.length) : 0.3, caught: 0, total: set.length, hue: set[0]?.hue ?? v.head.hue, state: 0, out, ghost, theirs: theirs > 0, joined };
    v.hollows.push(h); this.falls.set(h.id, { next: out ? 0.45 : 0.07, taken: 0, raw: 0, theirs }); for (const b of set) { if (v.tile) { const w = this.within(b.pos, poly); if (w) { b.pos.x += w.x; b.pos.y += w.y; } else this.wrap(b.pos, h.c); } b.falling = h.id; b.held = false; b.tell = 0; b.dart = false; b.lean = 0; } this.emit({ type: 'close', hollow: h });
  }
  private collapse(dt: number) {
    const v = this.view; for (const h of v.hollows) {
      h.age += dt; if (h.state !== 0) continue; const f = this.falls.get(h.id)!, set = v.bodies.filter((b) => b.falling === h.id).sort((a, b) => dist(a.pos, h.c) - dist(b.pos, h.c));
      for (const b of set) { const dx = h.c.x - b.pos.x, dy = h.c.y - b.pos.y, d = Math.hypot(dx, dy) || 0.01, sp = h.out ? 0.5 + 30 * h.age * h.age + d * 1.4 * h.age : 3 + 46 * h.age + d * 2, sw = h.out ? 0.5 : 0.75; b.vel.x = ((dx - dy * sw) / d) * sp; b.vel.y = ((dy + dx * sw) / d) * sp; const s = Math.min(1, d / (sp * dt + 1e-6)); b.pos.x += b.vel.x * dt * s; b.pos.y += b.vel.y * dt * s; }
      let k = 4; while (set.length && k-- && h.age >= f.next && (dist(set[0]!.pos, h.c) < 0.6 || h.age > h.life)) {
        const b = set.shift()!; v.bodies.splice(v.bodies.indexOf(b), 1); this.minds.delete(b.id); h.caught++; if (b.kind === 'other') this.gone(b.id); const w = b.worth; f.raw += w; f.taken += b.gift ? 0 : b.kind === 'heavy' || b.kind === 'other' ? 4 : 1; if (v.twist === 'scale' && !b.gift) this.swell(b.size > GROW.large ? GROW.giant : b.size < GROW.small ? GROW.dust : GROW.one * b.size, b.size > GROW.large); if (h.theirs) continue; f.next += h.out ? 0.035 : 0.03; h.hue = b.hue; for (let i = 0; i < w; i++) this.bead(h.c, b.hue);
        this.emit({ type: 'catch', pos: { ...b.pos }, at: { ...h.c }, n: h.caught, hue: b.hue, kind: b.kind });
      }
      if (h.age >= h.life && !set.length) {
        h.age = 0; if (!h.total) { h.state = 2; continue; } h.state = 1; if (!f.taken) continue; if (h.theirs) { const o = this.rivals.get(f.theirs); if (o) o.o.beads += f.raw; this.emit({ type: 'steal', pos: { ...h.c }, n: f.taken, hue: h.hue }); continue; } const n = f.taken, bonus = Math.min(40, Math.floor((n * n) / FEEL.bonus)), more = this.has('many') && n >= 4 ? bonus * 2 + n : bonus; for (let i = 0; i < more; i++) this.bead(h.c, i % 2 ? this.tint() : h.hue);
        if (n > 0) this.waveT = Math.min(this.waveT, 14); this.lull(CALM.one * n + CALM.many * n * n); if (v.twist === 'scale') this.swell(Math.min(0.5, n * n * GROW.many)); v.chain = v.time - this.lastGather < FEEL.streak ? v.chain + 1 : 1; this.lastGather = v.time; if (n >= 3) v.stars.push({ pos: { ...h.c }, n, hue: h.hue, age: 0 }); if (!h.out) this.fill(n);
        this.emit({ type: 'gather', pos: { ...h.c }, n, gain: f.raw + more, chain: v.chain, hue: h.hue, out: h.out }); if (v.twist === 'night') v.flares.push({ pos: { ...h.c }, r: h.out ? 14 : Math.min(8, 2.8 + 0.5 * n), life: 1 }); if (v.phase === 'down') this.save(h.c, n); else if (v.phase === 'play') this.ignite(n, v.head.pos);
        if (n >= (this.twin ? MIRROR.heal : FEEL.heal) && !h.out && !v.will && v.lives < v.most) { v.lives++; this.emit({ type: 'heal', pos: { ...v.head.pos }, lives: v.lives }); }
        if (this.has('spark') && n >= 3) for (let i = 0; i < Math.min(4, 1 + Math.floor((n - 3) / 2)); i++) { const a = this.rnd() * 6.28; v.sparks.push({ id: this.ids++, pos: { ...h.c }, vel: { x: Math.cos(a) * 7, y: Math.sin(a) * 7 }, hue: h.hue, age: 0 }); this.emit({ type: 'spark', from: { ...h.c }, hue: h.hue }); }
        if (n >= 5) { this.hush = Math.max(this.hush, 0.05); if (!this.has('tide')) this.shock(h.c, 3.5, 7, 0.5); } if (this.has('tide')) for (const b of v.bodies) { if (b.falling >= 0 || b.gift) continue; const dx = h.c.x - b.pos.x, dy = h.c.y - b.pos.y, d = Math.hypot(dx, dy) || 1; if (d < 7 && d > 0.8) { const q = 1.7 * (d - 0.6); b.vel.x = (dx / d) * q; b.vel.y = (dy / d) * q; b.stun = Math.max(b.stun, 1.1); b.tell = 0; b.dart = false; } }
        if (this.learning) { v.hint = null; this.lines = []; this.once('What you go round becomes you.', 3.2, 0.1); }
      }
    }
    v.hollows = v.hollows.filter((h) => h.state === 0 || h.age < 1.6 || (this.falls.delete(h.id), false));
    for (const e of [...this.echoes]) if ((e.t -= dt) <= 0) { this.echoes.splice(this.echoes.indexOf(e), 1); this.close(e.poly, false, true); }
  }
  private pick(l: View['loose'][number]) { const v = this.view, i = v.loose.indexOf(l); if (i < 0) return; v.loose.splice(i, 1); for (let k = 0; k < l.n; k++) this.bead(l.pos, l.hue); this.emit({ type: 'pick', pos: { ...l.pos }, hue: l.hue, n: l.n }); }

  // ---------------------------------------------------------------- time
  update(dt: number) { if (this.paused) return; this.acc += Math.min(dt, 0.1); while (this.acc >= 1 / 120) { this.acc -= 1 / 120; this.step(1 / 120); } }
  private step(real: number) {
    const v = this.view, h = v.head; v.time += real; v.phaseT += real; for (const s of v.stars) s.age += real;
    if (this.lines.length && v.time >= this.lines[0]!.at) { const l = this.lines.shift()!; this.emit({ type: 'text', text: l.text, hold: l.hold }); if (this.lines[0]) this.lines[0].at = Math.max(this.lines[0].at, v.time + Math.min(l.hold, 2.2)); }
    if (v.phase === 'title') { const a = v.time * 1.5, R = 2.0; h.vel.x = -Math.sin(a) * R * 1.5; h.vel.y = Math.cos(a) * R * 1.5; h.pos.x = Math.cos(a) * R; h.pos.y = Math.sin(a) * R; this.lay(); v.reach = 9.5; this.draw(); for (const b of v.bodies) { const q = Math.atan2(b.pos.y, b.pos.x) - real * 0.5; b.pos.x = Math.cos(q) * 0.62; b.pos.y = Math.sin(q) * 0.62; } return; }
    if (v.one > 0) { v.one = Math.min(1, v.one + real / 7); if (v.twist === 'scale') v.scale = 5 + v.one; v.flow = 1; v.back = 0; const f = Math.exp(-real * 1.2); h.pos.x *= f; h.pos.y *= f; v.slow = 1; this.path = []; this.draw(); this.seat(real); this.collapse(real); if (v.one >= 1 && v.phase !== 'end') { this.phase('end'); this.won(); this.learnt(); this.say(levelAt(this.level).end, 6, 0.6); } return; }
    if (v.phase === 'end') return;
    if (v.phase === 'over') { v.slow += (0.08 - v.slow) * (1 - Math.exp(-real * 9)); const q = real * v.slow; this.collapse(real); this.path.length = Math.max(0, Math.min(this.path.length, Math.floor(this.path.length * (1 - real * 2)))); this.draw(); for (const b of v.bodies) if (b.falling < 0) { b.pos.x += b.vel.x * q; b.pos.y += b.vel.y * q; } return; }
    const last = v.phase === 'down'; if (last && !v.hollows.some((q) => q.state === 0 && q.total > 0) && (v.breath -= real / this.gaspOf) <= 0) { this.over(); return; }

    // how fast time runs
    let want = 1, soon = false; for (const b of v.bodies) { if (b.kind === 'sleeper' || b.falling >= 0 || b.stun > 0 || b.born < 1) continue; const w = this.side(b.pos), dx = h.pos.x * w - b.pos.x, dy = h.pos.y * w - b.pos.y, d = Math.hypot(dx, dy) || 1, gap = d - this.big(b) - YOU, c = ((b.vel.x - h.vel.x * w) * dx + (b.vel.y - h.vel.y * w) * dy) / d; if (gap < 0.1 || (c > 0.5 && gap / c < 0.09)) soon = true; }
    if (last) want = 0.1; else if (soon && v.safe <= 0 && v.blaze <= 0 && this.breath > 0) { want = v.will ? 0.5 : FEEL.breath.slow; this.breath -= real; } else if (!soon) this.breath = Math.min(FEEL.breath.time, this.breath + FEEL.breath.refill * real);
    if (v.act === 0 && this.novice && this.waveIn > 0 && this.lesson < 2) { if (v.chord.ready && v.chord.count > 0 && v.lineLen > 3) { want = 0.05; if (this.lesson === 0) { this.lesson = 1; this.lines = []; this.say('Click. Your two ends meet.', 60); } } else if (this.lesson === 1 && v.chord.fly >= 0) this.lesson = 2; }
    if (v.will) { v.will.ready = Math.min(1, v.will.ready + (real * v.slow) / DARK.wait); v.will.burst = Math.max(0, v.will.burst - real * 2.5); v.halt = Math.max(0, v.halt - real); if (this.hint < 2 && v.act < LAST && v.chord.count >= 2 && v.will.ready >= 1 && (this.hint || !this.lines.length)) { if (!this.hint) this.say('Click. Leap apart.', 4); this.hint += real / 4; if (this.hint < 1) want = 0.05; else this.hint = 2; } }
    if (this.hush > 0) { this.hush -= real; want = 0.12; } if (v.twist === 'still') { const sp = Math.hypot(h.vel.x, h.vel.y), go = clamp((sp - 0.4) / 6), floor = this.tire(real, go); v.flow += (Math.max(floor, go) - v.flow) * (1 - Math.exp(-real * 20)); want = Math.min(want, v.flow); } v.slow += (want - v.slow) * (1 - Math.exp(-real * (want < v.slow ? 34 : 14))); const past = this.returns(real), dt = past ? 0 : real * v.slow, mine = last ? real * 0.9 : v.twist === 'still' ? real : dt; this.waveT += dt; if (v.will) this.steer(dt); if (v.twist === 'scale') { this.shrink(real); this.breed(dt); }

    // you
    const F = this.field, from = { x: h.pos.x, y: h.pos.y }, top = FEEL.speed * (v.will ? this.acts[v.act]!.light!.speed : 1) * (this.has('quick') ? 1.28 : 1) * (v.blaze > 0 ? FEEL.blaze.speed : 1), tx = (v.target.x - h.pos.x) * FEEL.pull, ty = (v.target.y - h.pos.y) * FEEL.pull, tl = Math.hypot(tx, ty), c = tl > top ? top / tl : 1, k = 1 - Math.exp(-mine * FEEL.grip);
    h.vel.x += (tx * c - h.vel.x) * k; h.vel.y += (ty * c - h.vel.y) * k; h.pos.x = clamp(h.pos.x + h.vel.x * mine, -F.x, F.x); h.pos.y = clamp(h.pos.y + h.vel.y * mine, -F.y, F.y); if (v.blaze > 0 && (v.blaze -= dt) <= 0) { v.blaze = 0; v.safe = Math.max(v.safe, 0.35); } v.safe = Math.max(0, v.safe - dt);
    if (v.well) { // it draws you, and its edge is a wall that burns
      const g = this.draws(h.pos), w = v.well; h.pos.x += g.x * mine; h.pos.y += g.y * mine; const x = h.pos.x - w.pos.x, y = h.pos.y - w.pos.y, q = Math.hypot(x, y) || 0.01, e = w.r + 0.14; if (q < e) { h.pos.x = w.pos.x + (x / q) * e; h.pos.y = w.pos.y + (y / q) * e; if (v.phase === 'play' && v.safe <= 0 && w.pull > 0.5 && v.act < LAST) { this.emit({ type: 'fall', pos: { ...h.pos } }); this.hit(); if ((v.phase as string) !== 'play') return; h.pos.x = w.pos.x + (x / q) * (w.r + 1.2); h.pos.y = w.pos.y + (y / q) * (w.r + 1.2); this.path = []; } }
    }
    if (dist(h.pos, this.spot) > 1.1 || v.act >= LAST || v.choosing || this.learning || v.phase !== 'play') { this.spot = { ...h.pos }; this.idle = 0; } else if ((this.idle += dt) > 2.5 && this.path.length > 4) this.path.length = Math.max(4, Math.floor(this.path.length * (1 - dt * 0.7))); // a line at rest draws in: no wall to hide behind
    this.bend(dt, real); if (!past) this.lay(); if (v.well) this.rim(v.well); this.draw(); if (!last) this.slices(from); if (!past) this.crossing(from); this.draw();
    if (v.twist === 'still' && v.act >= LAST) { this.still = Math.hypot(h.vel.x, h.vel.y) < 0.7 ? this.still + real : 0; if (this.still > 2.4 && v.phaseT > 5) { this.lines = []; v.one = 1e-4; this.emit({ type: 'last', pos: { ...h.pos } }); return; } }

    if (!past) for (const b of [...v.bodies]) { b.born = Math.min(1, b.born + dt / 0.6); if (b.falling < 0) this.hunt(b, dt); if (v.phase !== 'play' && v.phase !== 'down') return; if (!last && (v.phase as string) === 'down') return; }
    if (v.hint) v.hint.a = Math.min(1, v.hint.a + real * 0.8);
    this.chord(mine); this.collapse(last || v.twist === 'still' ? real : dt); /* a loop you have closed never waits for you to fly on */ if (last) { this.seat(real); this.count(); return; } this.spawn(dt); this.seat(dt); this.drift(dt); if (v.well) for (const l of v.loose) { const w = v.well, x = l.pos.x - w.pos.x, y = l.pos.y - w.pos.y, q = Math.hypot(x, y) || 0.01; if (q < w.r + 0.1) { l.pos.x = w.pos.x + (x / q) * (w.r + 0.1); l.pos.y = w.pos.y + (y / q) * (w.r + 0.1); } } this.fly(dt);
    if (v.time - this.lastGather > FEEL.streak) v.chain = 0; if (!past) this.touch(); if ((v.phase as string) !== 'play') return; this.flow(real); this.count();
  }
  /** 'still': what you have of stillness, spent in real time by as much as you slow the world. How slow time may be now. */
  private tire(real: number, go: number): number {
    const v = this.view, last = v.phase === 'down', free = v.choosing || this.rest >= 0 || v.act >= LAST;
    if (free) { v.calm = Math.min(1, v.calm + real); v.spent = false; } // nobody to wait for: it comes back by itself
    else if (!last && v.bodies.some((b) => b.falling < 0)) {
      const cost = this.turned ? Math.max(CALM.rewind, 1 - go) : 1 - Math.max(v.flow, go), was = v.calm; v.calm = clamp(v.calm - (real * cost) / CALM.time + (this.turned ? 0 : real * go * CALM.fly)); if (v.calm > 0.5) this.faint = false;
      if (!v.spent && v.calm <= 0) { v.spent = true; this.emit({ type: 'calm', now: 'out' }); this.once('Now time runs without you.', 2.6); } else if (!this.faint && was > v.calm && v.calm < CALM.low && !v.spent) { this.faint = true; this.emit({ type: 'calm', now: 'low' }); }
    }
    this.rouse(); this.worn = clamp(this.worn + ((v.spent && !last ? 1 : -1) * real) / CALM.turn); const w = this.worn; return 0.015 + (CALM.run - 0.015) * w * w * (3 - 2 * w);
  }
  /** enough has come back: stopping works again */
  private rouse() { const v = this.view; if (v.spent && v.calm >= CALM.back) { v.spent = false; this.emit({ type: 'calm', now: v.calm >= 1 ? 'full' : 'back' }); } }
  /** somebody is you now: that gives stillness back */
  private lull(by: number) { const v = this.view; if (v.twist !== 'still' || v.act >= LAST) return; const was = v.calm, spent = v.spent; v.calm = Math.min(1, v.calm + by); this.rouse(); if (v.calm >= 1 && was < 0.75 && !spent) this.emit({ type: 'calm', now: 'full' }); }
  /** 'still': you fly back along your own line, and everybody goes back to where they were */
  private returns(real: number): boolean {
    const v = this.view, h = v.head, P = this.path; if (v.twist !== 'still') return false; let on = false; if (v.phase === 'play' && v.act < LAST && !v.choosing && v.chord.fly < 0 && P.length > 8) {
      const q = P[4]!, dx = q.x - h.pos.x, dy = q.y - h.pos.y, d = Math.hypot(dx, dy) || 1, sp = Math.hypot(h.vel.x, h.vel.y); on = sp > (v.spent ? (this.turned ? 3 : 4) : 1.5) && d < 1 && (dx * h.vel.x + dy * h.vel.y) / (d * sp) > (this.turned ? 0.3 : 0.86);
    }
    if (on !== this.turned) { this.turned = on; this.emit({ type: 'rewind', on }); } v.back += ((on ? 1 : 0) - v.back) * (1 - Math.exp(-real * 16)); if (!on) return false;
    let k = 0, best = 1e9; for (let i = 0; i < Math.min(12, P.length); i++) { const d = dist(P[i]!, h.pos); if (d < best) { best = d; k = i; } } if (k) P.splice(0, k); const was = P[0]!.was, f = 1 - Math.exp(-real * 22);
    if (was) for (const b of v.bodies) { if (b.falling >= 0) continue; const w = was.get(b.id); b.dart = false; if (!w) { b.born = Math.max(0.05, b.born - real * 2); continue; } const x = (w[0] - b.pos.x) * f, y = (w[1] - b.pos.y) * f; b.pos.x += x; b.pos.y += y; b.vel.x = x / real; b.vel.y = y / real; const l = Math.hypot(b.vel.x, b.vel.y); if (l > 9) { b.vel.x *= 9 / l; b.vel.y *= 9 / l; } b.tell += (w[2] - b.tell) * f; }
    return true;
  }
  private snap() { const m: Past['was'] = new Map(); for (const b of this.view.bodies) if (b.falling < 0) m!.set(b.id, [b.pos.x, b.pos.y, b.tell]); return m; }
  private lay() { if (this.view.twist === 'still') { const n = this.path.length; this.trace(); if (this.path.length > n) { const was = this.snap(); for (let i = 0; i < this.path.length - n; i++) this.path[i]!.was = was; } return; } this.trace(); }
  private trace() { const h = this.view.head.pos, p = this.path[0]; if (!p) { this.path.unshift({ x: h.x, y: h.y }); return; } const d = dist(h, p); if (d >= FEEL.step) { const n = Math.floor(d / FEEL.step); for (let i = 1; i <= n; i++) this.path.unshift({ x: p.x + ((h.x - p.x) * i * FEEL.step) / d, y: p.y + ((h.y - p.y) * i * FEEL.step) / d }); } }
  private chord(dt: number) {
    const v = this.view, c = v.chord; c.wait = Math.min(1, c.wait + dt / FEEL.wait);
    if (c.fly >= 0) { const end = v.line[v.line.length - 1]!, d = dist(end, v.head.pos); c.fly += dt / clamp(d / FEEL.snap, 0.05, 0.2); if (c.fly >= 1) { c.fly = -1; const poly = v.line.map((q) => ({ x: q.x, y: q.y })); this.path = []; this.draw(); this.close(poly, true); this.snapped.clear(); } return; }
    c.ready = c.wait >= 1 && v.lineLen > 2; if (this.tick++ % 3) return; this.nearly(); const polys = v.lineLen > 2 ? (this.twice ? [v.line, this.mirror(v.line)] : [v.line]) : [], set = polys.length ? this.taken(polys) : []; for (const b of v.bodies) b.held = set.includes(b); c.count = set.length;
    if (c.count > this.wasCount) this.emit({ type: 'enter', count: c.count, pos: { ...set[set.length - 1]!.pos } }); this.wasCount = c.count;
  }
  private drift(dt: number) {
    const v = this.view, h = v.head.pos, mend = false; for (const l of [...v.loose]) {
      l.life -= dt / (FEEL.loose * (mend ? 2 : 1)); const w = this.side(l.pos), f = Math.exp(-dt * 1.4), dx = h.x * w - l.pos.x, dy = h.y * w - l.pos.y, d = Math.hypot(dx, dy) || 1e-6, old = l.life < 0.9; l.vel.x *= f; l.vel.y *= f;
      if (old && (mend || d < FEEL.grab * 1.8)) { const g = mend ? 16 : 26; l.vel.x += (dx / d) * g * dt; l.vel.y += (dy / d) * g * dt; } l.pos.x += l.vel.x * dt; l.pos.y += l.vel.y * dt; if (v.tile) this.wrap(l.pos, h); else { l.pos.x = clamp(l.pos.x, -FIELD.x, FIELD.x); l.pos.y = clamp(l.pos.y, -FIELD.y, FIELD.y); }
      if (old && d < FEEL.grab * 0.6) this.pick(l); else if (l.life <= 0) { v.loose.splice(v.loose.indexOf(l), 1); const b = this.add('kin', l.pos.x, l.pos.y, 0.3); b.was = true; b.hue = l.hue; b.worth = l.n; b.stun = 0.5; this.emit({ type: 'forget', pos: { ...l.pos }, hue: l.hue }); this.once(v.will ? 'What it loses is you again.' : 'What you lose forgets you.', 3); }
    }
  }
  /** small lights which look for one more; the last one of a level is not for them, only for your loop */
  private fly(dt: number) {
    const v = this.view; for (const s of [...v.sparks]) {
      s.age += dt; let to: Body | null = null, best = 1e9; if (v.act < LAST) for (const b of v.bodies) { if (b.falling >= 0 || b.gift || b.born < 0.6) continue; const d = dist(b.pos, s.pos); if (d < best) { best = d; to = b; } }
      if (to && s.age > 0.18) { const k = 1 - Math.exp(-dt * 9), dx = to.pos.x - s.pos.x, dy = to.pos.y - s.pos.y, d = best || 1; s.vel.x += ((dx / d) * 13 - s.vel.x) * k; s.vel.y += ((dy / d) * 13 - s.vel.y) * k; } else { const f = Math.exp(-dt * 2); s.vel.x *= f; s.vel.y *= f; }
      s.pos.x += s.vel.x * dt; s.pos.y += s.vel.y * dt; if (to && best < 0.4) { this.grasp(to); v.sparks.splice(v.sparks.indexOf(s), 1); } else if (s.age > 3) v.sparks.splice(v.sparks.indexOf(s), 1);
    }
  }
  /** something has you: a light goes out and the whole line breaks */
  private hit(by?: Body) {
    const v = this.view, w = by ? this.side(by.pos) : 1, h = w > 0 ? v.head.pos : { x: -v.head.pos.x, y: -v.head.pos.y }; v.chain = 0; v.chord.fly = -1; this.path = []; this.breath = FEEL.breath.time; if (v.act > 0 || !this.novice) v.lives--; if (v.will && by && v.lives <= 0) { this.emit({ type: 'hurt', pos: { ...h }, lost: v.beads.length }); this.pass(by); return; } if (v.twist === 'scale') this.swell(-Math.min(GROW.hurt[v.act] ?? 0, this.grew));
    if (v.lives <= 0) { const all = this.scatter(0, 4, FEEL.pieces); this.count(); this.draw(); this.emit({ type: 'hurt', pos: { ...h }, lost: all }); this.gasp(); return; }
    const lost = this.scatter(0, 6, FEEL.pieces); this.count(); this.draw(); v.safe = 1.8; this.emit({ type: 'hurt', pos: { ...h }, lost }); this.shock(h, 4, 10, 1); if (this.twin) this.shock({ x: -h.x, y: -h.y }, 4, 10, 1);
  }
  private gap(b: Body, h: Vec) { const t = this.view.tile; let x = b.pos.x - h.x, y = b.pos.y - h.y; if (t) { x -= t.x * Math.round(x / t.x); y -= t.y * Math.round(y / t.y); } return Math.hypot(x, y); }
  private touch() {
    const v = this.view, h = v.head.pos; let gap = 9; for (const b of [...v.bodies]) {
      if (b.falling >= 0 || b.gift || b.born < 0.4 || this.rivals.get(b.id)?.calm || ((v.will || v.twist === 'scale') && v.act >= LAST)) continue; const g = (this.side(b.pos) > 0 ? this.gap(b, h) : Math.hypot(b.pos.x + h.x, b.pos.y + h.y)) - this.big(b) - YOU;
      if (v.twist === 'scale' && b.size < GROW.small) { if (g < 0.2) { this.emit({ type: 'dust', pos: { ...b.pos }, hue: b.hue }); this.swell(GROW.dust); v.bodies.splice(v.bodies.indexOf(b), 1); this.minds.delete(b.id); if (this.rnd() < 0.34) this.bead(b.pos, b.hue); } continue; }
      if (v.blaze > 0 && !this.learning && b.size <= GROW.large) { if (g > 0.14) continue; const more = Math.min(3, this.burned++); this.emit({ type: 'burn', pos: { ...b.pos }, n: this.burned, gain: b.worth + more, hue: b.hue, kind: b.kind }); if (v.twist === 'scale') this.swell(GROW.one * b.size, false); this.grasp(b, more, true); v.blaze = Math.min(v.blazeOf, v.blaze + 0.08); this.lastGather = v.time; this.hush = Math.max(this.hush, 0.025); continue; }
      if (b.kind === 'sleeper' || b.stun > 0) continue; gap = Math.min(gap, g); if (g > -0.13 || b.born < 1 || v.safe > 0 || v.blaze > 0) continue;
      this.hit(b); if (v.will && this.rest < 0) for (let i = 0; i < 2; i++) this.queue.push({ kind: 'kin', pair: false }); if ((v.phase as string) !== 'play') return; break;
    }
    this.near = clamp((1.3 - gap) / 1.1); v.danger += (this.near - v.danger) * 0.06;
  }
  /** 'mirror': three rounds; the next group comes when hardly anybody is left, with nobody left the next round, and after the last it is won */
  private groups(real: number) {
    const v = this.view; if (this.rest >= 0) { if ((this.rest -= real) < 0) { if (v.act < this.acts.length - 1) { this.begin(v.act + 1); return; } this.lines = []; v.join = null; v.blaze = 0; v.one = 1e-4; this.emit({ type: 'last', pos: { x: 0, y: 0 } }); } return; }
    if (v.hollows.some((q) => q.state === 0) || v.loose.length) return; const final = this.waveIn >= this.waves.length - 1; if (final && !this.alive) this.rest = v.act < this.acts.length - 1 ? 1.6 : 1.1; else if (!final && this.alive <= (this.waveIn ? MIRROR.few : 0)) { this.waveIn++; this.wave(); }
  }
  /** groups, gifts, acts */
  private flow(real: number) {
    if (this.twin) { this.groups(real); return; } const v = this.view; if (v.act >= LAST) { if (v.twist === 'scale' && !v.bodies.length) this.largest(); /* never nothing to go round */ return; } if (v.will) { if (this.rest >= 0) { if ((this.rest -= real) < 0) this.begin(v.act + 1); } else if (!this.alive && !v.loose.length) this.over(); return; } if (v.choosing) { const gone = v.time - this.offered; if (gone > 14 && !v.hint) { const b = v.bodies.find((q) => q.gift); if (b) v.hint = { pos: b.pos, r: 1.05, a: 0 }; } return; } if (v.hint && v.act > 0) v.hint = null;
    if (this.rest >= 0) { if ((this.rest -= real) < 0) { if (this.between) { this.between = false; this.waveIn++; this.wave(); } else { if (v.act === 0) this.known.lesson = true; this.begin(v.act + 1); } } return; }
    if (v.twist === 'scale') { if (!this.leaving || this.pending > 0.05) return; if (v.bodies.some((b) => !b.gift && b.falling < 0)) { this.pending = 1.5; return; } } const left = this.alive, W = this.waves, final = this.waveIn >= W.length - 1, busy = v.hollows.some((q) => q.state === 0) || v.loose.length > 0, gift = W[this.waveIn + 1] === '*';
    if (!final && (left === 0 || (left <= 2 && v.act > 0 && !gift)) && !busy) { this.waveIn++; this.wave(); } else if (final && left === 0 && !busy) { if (v.act < LAST - 1) this.offer(); else { this.rest = 1.1; } }
  }
}
