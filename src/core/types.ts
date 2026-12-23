/** Contract shared by core, render, audio and ui. Change only through the orchestrator. */

export interface Vec { x: number; y: number }

/** Field: x -9..9, y -5..5 (y up), the pupil is a disc of radius PUPIL at 0,0. */
export const FIELD = { x: 9, y: 5 } as const;
export const PUPIL = 0.85;
export const BPM = 96;
export const BEATS = 16;
export const ROUND = (BEATS * 60) / BPM; // 10 s
export const SAMPLE_HZ = 60; // recorded path rate
export const RING_R = 0.62; // visual radius; touch radius lives in the core and is more generous

/** star: small, many, touched or leapt to, no timing needed. shade: a dark thing that moves along its path and swallows
 *  stars; touching it hurts you; a thread cuts it. */
export type SeedKind = 'spark' | 'arc' | 'knot' | 'star' | 'shade';

export interface Seed {
  id: number;
  kind: SeedKind;
  /** Beat (0..16) at which the ring closes; an arc starts moving then. */
  beat: number;
  /** Beats after closing during which it can still be rung (arc: travel time). */
  span: number;
  /** spark/knot: one point. arc: control points of a Catmull–Rom path. */
  path: Vec[];
  /** Scale degree, 0 = tonic, may exceed 7 or be negative. */
  note: number;
  /** Rose seeds belong to the other light. */
  rose?: boolean;
}

/** A finished life: positions at SAMPLE_HZ over one round (length ROUND*SAMPLE_HZ+1), x,y interleaved. */
export interface Life {
  path: Float32Array;
  /** index into the life palette; -1 = rose (the other) */
  hue: number;
  /** seed id -> beat at which this life rang it (knots: owned by the later life of the thread) */
  rung: Map<number, number>;
  chamber: number;
}

export interface LightView {
  pos: Vec; vel: Vec;
  hue: number; // -2 = you (white), -1 = rose, 0.. = echo palette
  /** 0..1 fades in at birth / out at death */
  alpha: number;
  /** 0..1 how much this light matters right now. Echoes rest near 0 (a quiet small star) and rise about a beat
   *  before they ring something or while a thread they hold is needed. You: always 1. */
  focus: number;
  /** 0..1 while leaping (1 at launch), and 0..1 while dazed after a shade */
  leap: number;
  daze: number;
}

export interface SeedView {
  seed: Seed;
  pos: Vec;            // current (arcs move)
  /** 0 = far from closing … 1 = closes now. Negative = not visible yet. */
  approach: number;
  open: boolean;       // can be rung now
  rungBy: number | null;  // hue of the light which rang it in this round
  rungAge: number;     // seconds since rung this round, or -1
  owner: number | null;   // hue of the life that owns it from an earlier round
  ride: number;        // arcs: 0..1 of the travel ridden successfully
  missedAge: number;   // seconds since the window closed unrung, or -1
}

export interface Thread { a: number; b: number; energy: number } // indices in lights; energy 0..1 after a pluck

export type Phase = 'title' | 'play' | 'perform' | 'between' | 'finale' | 'end';

/** Everything the renderer and the ui need; mutated in place each frame, never reallocated wholesale. */
export interface View {
  phase: Phase;
  chamber: number;       // 0..5
  time: number;          // seconds since start (monotonic, for shaders)
  beat: number;          // position in the round, 0..16. In chamber V it counts 0..16 while the world is reversed.
  reversed: boolean;
  round: number;         // rounds played in this chamber, from 0
  lights: LightView[];   // echoes in order of life, then rose if any, then YOU last
  threads: Thread[];
  seeds: SeedView[];
  /** Finished lives of the current chamber (perform/tower), and in the finale of the whole game, in order. */
  lives: Life[];
  allLives: Life[];
  /** 0 normally; 0..1 while time visibly runs back to the start of the round (chamber II lesson) */
  rewind: number;
  /** short name tag that follows a light, e.g. "you, twelve seconds ago"; the ui draws it with toScreen */
  tag: { light: number; text: string; alpha: number } | null;
  /** what a leap would reach now: position and seed id, or a light (echo) index; null = nothing in reach */
  aim: { pos: Vec; seed: number | null; light: number | null } | null;
  /** 0..1, 1 = a leap is ready */
  charge: number;
  /** hits in a row without falling out of the flow; 0 when broken */
  chain: number;
  /** 0..1 warmth of the flow, decays; the picture and the music swell with it */
  flow: number;
  /** layer of the chamber now being opened, from 0 */
  layer: number;
  target: Vec;           // where the pointer asks the light to go
  /** 0..1 progress of the current phase when it has a fixed length (perform, between, finale) */
  phaseT: number;
  /** 0 = flat top view, 1 = time shown as depth */
  tilt: number;
  /** finale: 0 = rosette, 1 = line completely unfolded */
  unfold: number;
  /** finale: 0 = one long line, 1 = the line has wound itself into a galaxy */
  galaxy: number;
  /** finale, after galaxy: 0 = our galaxy fills the picture, 1 = it is one light among countless others */
  far: number;
  done: number; total: number; // seeds
}

export type GameEvent =
  | { type: 'ring'; seed: Seed; pos: Vec; hue: number; beat: number; echo: boolean; by: number }
  | { type: 'ride'; seed: Seed; pos: Vec; hue: number; step: number; echo: boolean }
  | { type: 'miss'; seed: Seed; pos: Vec }
  | { type: 'mote'; pos: Vec; index: number }
  | { type: 'round'; round: number; lives: number } // time comes round again
  | { type: 'complete'; chamber: number }           // last seed rung
  | { type: 'chamber'; chamber: number }            // a chamber begins
  | { type: 'phase'; phase: Phase }
  | { type: 'text'; text: string; hold: number }    // seconds
  | { type: 'rewind'; seconds: number }             // time runs back to beat 0 in this many seconds
  | { type: 'leap'; from: Vec; to: Vec; hit: boolean; offSelf: boolean }
  | { type: 'star'; seed: Seed; pos: Vec; hue: number; beat: number; echo: boolean; chain: number }
  | { type: 'cut'; seed: Seed; pos: Vec; echo: boolean }   // a thread cut a shade
  | { type: 'hurt'; pos: Vec }                              // a shade was touched: chain lost, no other penalty
  | { type: 'layer'; layer: number }                        // the chamber opens further
  | { type: 'pause'; on: boolean };

export interface RendererLike {
  resize(w: number, h: number): void;
  render(view: View, dt: number): void;
  onEvent(e: GameEvent): void;
  /** css pixel -> field coordinates */
  toField(px: number, py: number): Vec;
  /** field coordinates -> css pixel */
  toScreen(p: Vec): Vec;
  /** PNG blob of the finale picture, without text */
  snapshot(): Promise<Blob>;
}

export interface AudioLike {
  /** call from a user gesture */
  start(): Promise<void>;
  /** each frame: keep the score in step with view.beat / chamber / lives */
  update(view: View, dt: number): void;
  onEvent(e: GameEvent): void;
  setMuted(m: boolean): void;
}
