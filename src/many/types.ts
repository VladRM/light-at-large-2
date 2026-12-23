export interface Vec { x: number; y: number }
/** half extents of the field; bodies may spawn a little outside */
export const FIELD = { x: 9, y: 5 };

export type Kind = 'kin' | 'heavy' | 'swift' | 'sleeper';
export const SIZE: Record<Kind, number> = { kin: 0.26, heavy: 0.46, swift: 0.2, sleeper: 0.26 };

export interface Body {
  id: number; kind: Kind; pos: Vec; vel: Vec;
  /** its own hidden hue 0..1 (HSV style), seen when it is you, inside the ring, or falling */
  hue: number;
  /** 0..1 fading in at birth; a body below 1 cannot hurt */
  born: number;
  /** seconds it is still thrown back and harmless */
  stun: number;
  /** inside your ring now, would be caught */
  held: boolean;
  /** hollow id it is falling into, or -1 */
  falling: number;
  /** swift: 0..1 while it aims, 0 otherwise; `aim` is the unit direction */
  tell: number; aim: Vec; dart: boolean;
}
export interface Hollow { id: number; pos: Vec; r: number; age: number; life: number; caught: number; hue: number; /** 0 open, 1 star, 2 failed */ state: 0 | 1 | 2 }
/** Stars you have made, in the order of making. They stay where they were born, far behind the field. */
export interface Star { pos: Vec; n: number; hue: number; age: number }

export type Phase = 'title' | 'play' | 'down' | 'end';
export interface View {
  phase: Phase; time: number; /** seconds in this phase */ phaseT: number;
  /** speed of time 0..1 */ slow: number;
  movement: number; /** groups met so far, and hunters of this one: gone, all */ wave: number; got: number; goal: number; /** hunters left */ left: number;
  /** you: the one body of `bodies` with id === me */ me: number;
  bodies: Body[]; hollows: Hollow[]; stars: Star[];
  ring: { r: number; count: number; /** id of the body a click would make you, or -1 */ target: number; ready: boolean; /** how many must be inside so that one leap ends the group: all but one */ want: number; /** all are inside: there is no way out */ trapped: boolean };
  target: Vec;
  petals: number; safe: number; chain: number; /** all leaps of this game, and groups ended in a single one */ leaps: number; perfect: number;
  /** 0..1 how near the nearest hunter is; for tension */ danger: number;
  /** 0..1 the last union */ one: number;
}
export type GameEvent =
  | { type: 'phase'; phase: Phase }
  | { type: 'movement'; index: number }
  | { type: 'wave'; index: number; count: number }
  | { type: 'text'; text: string; hold: number }
  | { type: 'leap'; from: Vec; to: Vec; hue: number; kind: Kind; held: number; close: number }
  | { type: 'catch'; pos: Vec; hollow: number; n: number; hue: number }     // one more has fallen in, n so far
  | { type: 'star'; pos: Vec; n: number; hue: number; chain: number; /** the group is gone; in one single leap */ clear: boolean; perfect: boolean }
  | { type: 'fail'; pos: Vec; n: number }
  | { type: 'hurt'; pos: Vec; petals: number }
  | { type: 'heal' }
  | { type: 'enter'; count: number; ready: boolean }                                         // one more is in the ring
  | { type: 'tell'; pos: Vec } | { type: 'dart'; pos: Vec }
  | { type: 'spawn'; pos: Vec; kind: Kind }
  | { type: 'touch'; pos: Vec }                                              // the last union begins
  | { type: 'pause'; on: boolean };
export interface RendererLike { resize(w: number, h: number): void; render(v: View, dt: number): void; onEvent(e: GameEvent): void; toField(px: number, py: number): Vec; toScreen(p: Vec): Vec }
export interface AudioLike { start(): Promise<void>; update(v: View, dt: number): void; onEvent(e: GameEvent): void; setMuted(m: boolean): void }
