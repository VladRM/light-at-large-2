export interface Vec { x: number; y: number }
/** half extents of the field; bodies may come from a little outside */
export const FIELD = { x: 9, y: 5 };

export type Kind = 'kin' | 'heavy' | 'swift' | 'sleeper' | 'other';
export const SIZE: Record<Kind, number> = { kin: 0.26, heavy: 0.5, swift: 0.2, sleeper: 0.26, other: 0.24 };
/** what is different in this level: none | night (you see only by your own light) | well (a dark sun bends everything) | other (somebody else draws a line and goes round you)
 * edge (the sky has no edge: it repeats, you see yourself several times) | still (time runs only while you move, and backwards along your own line) | dark (you are all the dark ones; the light is flown by the game) | scale (whom you take makes you larger: the world shrinks round you) | mirror (you are two lights at once: `head` and a twin at (-x, -y), with a line each) */
export type Twist = 'none' | 'night' | 'well' | 'other' | 'edge' | 'still' | 'dark' | 'scale' | 'mirror';
export const YOU = 0.2;
export type Gift = 'long' | 'quick' | 'echo' | 'kindle' | 'hold' | 'elsewhere' | 'mend' | 'tide' | 'sun' | 'spark' | 'thorn' | 'many';

export interface Body {
  id: number; kind: Kind; pos: Vec; vel: Vec;
  /** its own hidden hue 0..1, seen when held or falling */ hue: number;
  /** 0..1 fading in; below 1 it cannot hurt */ born: number;
  /** seconds it is still harmless (thrown back, or a swift after its dart) */ stun: number;
  /** a click would take it now */ held: boolean;
  /** id of the hollow it falls into, or -1 */ falling: number;
  /** swift: 0..1 while it aims; unit direction */ tell: number; aim: Vec; dart: boolean;
  /** id of the other of a pair, or -1 */ mate: number;
  /** leaning on your line right now 0..1 (heavy: at 1 the line gives) */ lean: number;
  /** a gift to choose */ gift: Gift | null;
  /** how many beads it is worth */ worth: number;
  /** it was you: a piece of your line that has forgotten; keeps a small ember of its hue */ was: boolean;
  /** 0..1 how well you see it: 1 everywhere but at night */ seen: number;
  /** times SIZE[kind]; 1 everywhere but in 'scale', there 0.2 (dust: harmless, you take it in passing) .. 6 (larger than anything you can go round yet) and shrinking while you grow */ size: number;
}
/** one of those you have become; sits on the line */
export interface Bead { pos: Vec; hue: number; /** seconds since it joined */ age: number }
/** A piece of you that has come off. It still remembers you (`life` 1..0): fly over it and it is you again. At 0 it goes dark and hunts you (event 'forget', then a Body with `was`). At most 7 at once per hit; bigger `n`, bigger light. */
export interface Loose { id: number; pos: Vec; vel: Vec; hue: number; /** 1..0 */ life: number; /** beads in it */ n: number }
/** gift 'spark': a small light which flies out of a loop by itself and takes one more */
export interface Spark { id: number; pos: Vec; vel: Vec; hue: number; age: number }
/** A closed loop. Points of `poly` in order, at most 96. `out`: turned inside out, it takes everybody outside. */
export interface Hollow { id: number; poly: Vec[]; c: Vec; /** radius of a circle with the same area */ r: number; age: number; life: number; caught: number; /** how many it will take */ total: number; hue: number; state: 0 | 1 | 2; /** 0 open, 1 done with somebody, 2 done, nobody */ out: boolean; /** closed by the mirrored you or as an echo */ ghost: boolean; /** closed by an Other: those inside become its beads, no 'gather' */ theirs: boolean; /** mirror: your two lines joined into this one shape round the middle */ joined?: boolean }
/** Kind 'other': one like you, with a head (its Body, same `id`) and a line of its own. It goes round dark ones (they become its beads) and round you.
 * `tell` 0..1: you (or its prey) are inside and it is about to close; at 1 its far end rushes to its head (`fly` 0..1, else -1); whoever is inside then is taken: you lose a light.
 * Flying through its line cuts it. `rings` how often you still have to go round it; the last time it becomes you. */
export interface Other { id: number; line: Vec[]; lineLen: number; hue: number; beads: number; rings: number; most: number; tell: number; fly: number; /** whom it goes round just now */ after: 'you' | 'them' }
/** the dark sun: `r` its edge (touching it costs a light), `pull` 0..1 how strongly it draws now */
export interface Well { pos: Vec; r: number; pull: number }
/** night: a loop lights up the dark for a moment, `life` 1..0 */
export interface Flare { pos: Vec; r: number; life: number }
export interface Star { pos: Vec; n: number; hue: number; age: number }

/** down: the last breath (you were touched with nothing on your line): `breath` runs 1..0, the world is nearly still, go round somebody or it is over. over: the run is lost. end: the run is won. */
export type Phase = 'title' | 'play' | 'down' | 'over' | 'end';
export interface View {
  phase: Phase; time: number; phaseT: number; /** speed of time 0..1 */ slow: number;
  /** 0 lesson, 1 pack, 2 sharp ones, 3 pairs and heavy ones, 4 the ring and the storm, 5 the last loop */ act: number;
  /** a choice of gifts is open */ choosing: boolean;
  head: { pos: Vec; vel: Vec; hue: number };
  /** the line, from the head back to its far end; points about 0.12 apart; may be empty */ line: Vec[]; lineLen: number; /** how long it can be */ reach: number;
  beads: Bead[]; loose: Loose[]; bodies: Body[]; hollows: Hollow[]; stars: Star[];
  /** the click: `ready` it may be used; `count` whom it would take; `fly` 0..1 while the far end rushes to the head, else -1 */
  chord: { ready: boolean; /** 0..1 until ready again */ wait: number; count: number; fly: number };
  /** how many you are: beads + 1 */ you: number; best: number;
  /** seconds you are still ablaze after a loop of three or more: you take whom you touch, they flee; `blazeOf` how long it was at its start */ blaze: number; blazeOf: number;
  /** 1..0 while the last breath runs, else 0; `breaths` how many you still have */ breath: number; breaths: number;
  /** Your lights: every touch puts one out; at 0 only the last breath is left. `most` how many you can have (3, or 4 with 'mend'). Only a loop of 7 or more brings one back (event 'heal'). */ lives: number; most: number;
  /** the most you were in this run */ top: number;
  sparks: Spark[];
  /** 0 First Light, 1 Night, 2 The Well, 3 The Other, 4 No Edge, 5 Still, 6 The Mirror, 7 Larger; 8 The Dark, only by address */ level: number; twist: Twist;
  /** night: how far you see round your head and along your line; 0 when it is not night */ sight: { head: number; line: number }; flares: Flare[];
  well: Well | null; others: Other[];
  /** how much more of the sky is seen: 1, or 1.3 in 'edge' (everything looks 1.3 times smaller). Also counts for toField and toScreen. */ zoom: number;
  /** edge: the sky repeats every tile.x, tile.y units. EVERYTHING (bodies, line, beads, loops, pieces, bursts) is also at pos + (i * tile.x, j * tile.y) for all whole i, j. Bodies are given at their place nearest to the head and may jump by a whole tile from one frame to the next. */ tile: Vec | null;
  /** still: how fast time runs because of your flight, 0..1 (contained in `slow`); 1 elsewhere. `back` 0..1: time is running backwards */ flow: number; back: number;
  /** still: how much stillness you have left, 0..1. Slowing the world spends it, taking somebody gives it back. `spent`: it ran out, and until enough has come back time runs on without you */ calm: number; spent: boolean;
  /** dark: YOU are all `bodies`; `head`, `line`, `beads`, `lives` are the light's, which hunts you as you once hunted. `will.pos` is where you pull them (the pointer), `ready` 0..1 until a click may scatter them again, `burst` 1..0 right after one. */ will: { pos: Vec; ready: number; burst: number } | null;
  /** dark: seconds left of the pause between rounds, while the light stands still; 0 in play */ halt: number;
  /** scale: how large you are, continuous 0..6; the whole part is the act: 0 dust, 1 stone, 2 moon, 3 star, 4 galaxy, 5 everything */ scale: number;
  full: number; safe: number; chain: number; danger: number;
  gifts: Gift[];
  /** mirror: how your two lines would join now, if nearly so. `at` the place on the twin's line your head has to reach, `gap` how far, `count` whom it would take */ join?: { at: Vec; gap: number; count: number } | null;
  /** lesson: a circle to fly, drawn as a hint; a is its strength 0..1 */ hint: { pos: Vec; r: number; a: number } | null;
  target: Vec;
  /** 0..1 the last loop */ one: number;
}
export type GameEvent =
  | { type: 'phase'; phase: Phase }
  | { type: 'act'; index: number }
  | { type: 'text'; text: string; hold: number }
  | { type: 'enter'; count: number; pos: Vec }                       // one more would be taken by a click now
  | { type: 'snap'; from: Vec; to: Vec; count: number }              // the click: far end starts to rush
  | { type: 'close'; hollow: Hollow }                                // a loop is closed (total 0: empty)
  | { type: 'catch'; pos: Vec; at: Vec; n: number; hue: number; kind: Kind } // one more is in; pos where it was, at where it went
  | { type: 'gather'; pos: Vec; n: number; gain: number; chain: number; hue: number; out: boolean } // the loop is done: the reward
  | { type: 'pair'; a: Vec; b: Vec }                                 // only one of two was inside: it stays
  | { type: 'cut'; pos: Vec; lost: number }
  | { type: 'hurt'; pos: Vec; lost: number }                         // touched: the WHOLE line breaks, all beads fly off as Loose
  | { type: 'pick'; pos: Vec; hue: number; n: number }
  | { type: 'forget'; pos: Vec; hue: number }                         // a lost piece goes dark
  | { type: 'blaze'; pos: Vec; time: number }                        // you catch fire (or burn on, longer)
  | { type: 'burn'; pos: Vec; n: number; gain: number; hue: number; kind: Kind } // ablaze you touched one: the n-th in this blaze
  | { type: 'spark'; from: Vec; hue: number }                        // one flies out; its hit is a 'catch' with n 1 and no 'gather'
  | { type: 'thorn'; pos: Vec; hue: number }                         // your line took one who leaned on it
  | { type: 'circle'; pos: Vec; id: number }                        // an Other has begun to close round YOU (tell starts)
  | { type: 'circled'; pos: Vec; poly: Vec[] }                      // it closed round you; a 'hurt' follows
  | { type: 'steal'; pos: Vec; n: number; hue: number }             // it took n dark ones for itself
  | { type: 'slice'; pos: Vec; lost: number; hue: number }          // you flew through its line: cut
  | { type: 'ring'; pos: Vec; left: number; hue: number }           // you went round it: it loses a ring and what it had
  | { type: 'fall'; pos: Vec }                                      // you touched the well; a 'hurt' follows
  | { type: 'round'; pos: Vec; way: Vec; line: Vec[] }              // edge: you met yourself: `line` runs once round the world, from pos back to pos - way. Everybody close to it falls: 'close'/'catch'/'gather' follow
  | { type: 'rewind'; on: boolean }                                 // still: time turns round / runs forward again
  | { type: 'calm'; now: 'low' | 'out' | 'back' | 'full' }            // still: stillness is nearly spent | is spent, time runs on | stopping works again | a loop has filled it
  | { type: 'scatter'; pos: Vec }                                   // dark: your click, all of you leap apart
  | { type: 'passed'; pos: Vec; hue: number; left: number }         // dark: the light went out, and the one of you who touched it lights up: it is the next light. (Every touch before is a 'hurt': here that is what you WANT.)
  | { type: 'dust'; pos: Vec; hue: number }                         // scale: one too small to matter became you in passing
  | { type: 'swell'; pos: Vec; by: number }                         // scale: you grow by 2^by (negative: a hit makes you smaller); the world shrinks round you during the next moments
  | { type: 'level'; index: number }                                // another level begins (or is chosen on the title)
  | { type: 'open'; index: number }                                 // a level may be played from now on
  | { type: 'heal'; pos: Vec; lives: number }                        // a light comes back
  | { type: 'saved'; pos: Vec }                                      // the last breath was enough
  | { type: 'full' }
  | { type: 'gift'; gift: Gift; pos: Vec }
  | { type: 'offer' }
  | { type: 'unlock'; gift: Gift }                                  // after a run: a new gift may be offered from now on
  | { type: 'tell'; pos: Vec } | { type: 'dart'; pos: Vec }
  | { type: 'spawn'; pos: Vec; kind: Kind }
  | { type: 'last'; pos: Vec }                                       // the last loop is closed: the end begins
  | { type: 'pause'; on: boolean };
export interface RendererLike { resize(w: number, h: number): void; render(v: View, dt: number): void; onEvent(e: GameEvent): void; toField(px: number, py: number): Vec; toScreen(p: Vec): Vec }
export interface AudioLike { start(): Promise<void>; update(v: View, dt: number): void; onEvent(e: GameEvent): void; setMuted(m: boolean): void }
